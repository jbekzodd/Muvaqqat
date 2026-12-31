const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const F = require('../class/fen'); // 1-bosqichda taxtada shoh bo'lmasligi mumkin

/**
 * LIVO kitoblari: mavzular, guruhning yo'li va uyga vazifa.
 *
 *   Kitob    — studies jadvalida staff_id = 'livo:kitob' (javoblari bor, shuning uchun ochiq omborda turmaydi).
 *              Sinovda LIVO_KITOB_DIR papkasidan o'qiladi.
 *   Guruh    — play_kv 'dars'  / g:<guruh>  : qaysi mavzu ochildi (o), o'tildi (d), qaysi betlar kimga uyga vazifa (p, s).
 *   Vazifa   — play_kv 'betlar' / <o'quvchi>      : {"<kitob>:<bet>": necha marta topshirdi, natijasi}.
 *
 * Bet faqat ustoz tasdiqlagan o'quvchiga ochiladi: o'quvchi o'sha guruhda, mavzu "O'tildi" qilingan
 * va ustoz uni ro'yxatda belgilagan bo'lishi kerak. Javoblar kaliti telefonga yuborilmaydi, tekshirish serverda.
 *
 * Bosqichlar: b1..b4 (kitob id'sining boshi). Mavzular tartibi — kitobdagi bet tartibi.
 *
 * Mashq turlari (k): m — yurish, c — variant, s — bitta katak, t — xayolda yurish,
 *                    k — hamma katak (tartibsiz), p — kataklar ketma-ket (from dan boshlab).
 * Ekran uchun: flip — qora tomondan, nocoord — harf-raqamsiz, star — yulduzcha turgan kataklar.
 *
 * Kitobning yangi nashri: replaces — eski kitob id'si. Eski nashr ro'yxatda ko'rinmaydi, lekin undan berilgan uy vazifalar,
 * natijalar va qog'ozdagi QR kodlar o'z holicha ishlayveradi. Mavzudagi org — O'rganish bo'limidagi mavzu raqami.
 *
 * QR havolasi: https://t.me/<maktab boti>?start=bet_<kitob>_<bet>   masalan ...?start=bet_b2-plus_12
 */

const STAFF = 'livo:kitob';
const TTL = 10 * 60 * 1000;
const SHOW_AFTER = 3; // shuncha urinishdan keyin to'g'ri javob ko'rsatiladi
const ID = /^[a-z0-9-]{2,20}$/;
const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const db = () => require('../config/database').supabase;

// ---------------- Kitoblar ----------------
let cache = null; let at = 0; let loading = null;
const valid = (b) => b && b.livo === 'kitob' && ID.test(b.id) && Array.isArray(b.topics) && b.pages;
const read = async () => {
  const out = new Map(); const dir = process.env.LIVO_KITOB_DIR;
  if (dir) {
    for (const f of fs.readdirSync(dir).filter((x) => /\.json$/.test(x)).sort()) { const b = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if (valid(b)) out.set(b.id, order(b)); }
  } else {
    const { data, error } = await db().from('studies').select('data').eq('staff_id', STAFF);
    if (error) throw error;
    for (const r of data || []) if (valid(r.data)) out.set(r.data.id, order(r.data));
  }
  return new Map([...out].sort((a, b) => stageOf(a[1]) - stageOf(b[1]) || ORDER(a[0]) - ORDER(b[0]) || a[0].localeCompare(b[0])));
};
const stageOf = (b) => Number(String(b.stage || b.id).match(/^b(\d)/)?.[1]) || 9;
// Nazorat betlari ham kitobdagi o'z joyida tursin (masalan, 7-mavzudan keyin)
const order = (b) => ({ ...b, topics: [...b.topics].sort((x, y) => Math.min(...x.pages) - Math.min(...y.pages)) });
const ORDER = (id) => { const i = ['daftar', 'qoshimcha', 'plus', 'aralash', 'hisob'].findIndex((x) => id.endsWith(x)); return i < 0 ? 9 : i; };
const books = async () => {
  if (cache && Date.now() - at < TTL) return cache;
  loading = loading || read().then((m) => { cache = m; at = Date.now(); }).catch((e) => { logger.warn(`LIVO kitoblari o'qilmadi: ${e.message}`); if (!cache) throw e; at = Date.now() - TTL + 60000; }).finally(() => { loading = null; });
  try { await loading; } catch (_) { return new Map(); }
  return cache;
};
// Yangi nashri chiqmagan kitoblar
const current = (all) => { const old = new Set([...all.values()].map((b) => b.replaces).filter(Boolean)); return [...all.values()].filter((b) => !old.has(b.id)); };
const topicOf = (b, no) => b?.topics.find((t) => t.no === Number(no)) || null;
const get = async (id) => (await books()).get(String(id || '')) || null;

// Ish yurishning yozuvi: "♖" belgilar bilan, "Yurishni yozing", "Qora doiracha" kabi qog'oz gaplarsiz
const shortTask = (task, max = 190) => {
  let out = '';
  for (const s of String(task).match(/[^.!?]+[.!?]+/g) || [task]) if (!/doiracha|yozing|aylana ichiga|Javob qatori|1-yurish/i.test(s) && (out + s).length <= max) out += s;
  return out.trim();
};
// "1–6: ... 7–12: ..." bo'lsa, faqat shu mashqqa tegishli qismi
const taskFor = (task, i) => {
  const m = String(task).match(/^1–6: (.+?) 7–12: (.+)$/); if (!m) return task;
  const s = i < 6 ? m[1] : m[2]; return s[0].toUpperCase() + s.slice(1);
};
const sideOf = (fen) => (fen.split(' ')[1] === 'w' ? 'Oq' : 'Qora');

// Mashqning javobi studiyada qanday so'raladi
const studyAnswer = (x, say) => {
  if (x.k === 's' || x.k === 'k') return { ask: 'mark', answer: { text: say, squares: x.ok } };
  if (x.k === 'p') { const way = [x.from, ...x.ok[0].split(' ')]; return { ask: 'move', solo: true, answer: { text: say, moves: way.slice(1).map((q, i) => way[i] + q) } }; }
  if (x.k === 't') return { ask: 'text', answer: { text: say, keys: [say.split(/[\s(]/)[0]] } };
  if (x.k === 'c') return x.opts.length > 6 ? { ask: 'text', answer: { text: say || x.ok[0], keys: x.ok } } : { choices: x.opts, answer: { text: say || x.ok[0], keys: x.ok } };
  return { ask: 'move', answer: { text: say, moves: [x.ok[0]], also: x.ok.slice(1) } };
};

// Kitob mavzusi -> dars studiyasi: birinchi bob tushuntirish, keyin har mashq alohida bob
const topicStudy = (b, no) => {
  const t = topicOf(b, no); if (!t) fail('Bu mavzu topilmadi.', 404);
  const chapters = [];
  for (const n of t.intro || []) {
    const kids = []; let at2 = kids;
    if (n.moves) { const c = F.load(n.fen); n.moves.forEach((san, i) => { const m = c.move(san); const k = { uci: uci(m), kids: [], ...(i === n.moves.length - 1 ? { comment: n.say } : {}) }; at2.push(k); at2 = k.kids; }); }
    chapters.push({ title: n.title, group: n.group === n.title && t.intro.length > 1 ? 'Tushuntirish' : n.group, fen: n.fen, note: n.note, shapes: n.shapes || [], kids });
  }
  for (const bet of t.pages) {
    const p = b.pages[bet];
    p.ex.forEach((x, i) => {
      const say = String(x.say || '').slice(0, 600); const task = shortTask(taskFor(p.task, i));
      const star = [].concat(x.star || []); const shapes = [...[[x.last, 'blue'], [x.arrow, 'green']].filter(([m]) => m).map(([m, brush]) => ({ orig: m.slice(0, 2), dest: m.slice(2, 4), brush })), ...star.map((q) => ({ orig: q, brush: 'yellow' }))];
      chapters.push({
        title: String(i + 1), group: `${bet}-bet · ${p.title}`.slice(0, 60), fen: x.fen, note: [star.length ? 'Yulduzcha: sariq doira.' : '', p.note].filter(Boolean).join('\n'),
        ...(x.flip ? { orientation: 'black' } : {}), ...(x.nocoord ? { coords: false } : {}),
        task: `${x.top ? `${x.top}. ` : ''}${(x.k === 'm' || (x.k === 'c' && !x.top && F.isFull(x.fen))) && !/^(Oq|Qora) yuradi/.test(task) ? `${sideOf(x.fen)} yuradi. ` : ''}${x.first ? 'Birinchi yurishni toping. ' : ''}${task}`.replace(/([.?!])\. /g, '$1 ').slice(0, 200),
        ...(shapes.length ? { shapes } : {}), ...studyAnswer(x, say)
      });
    });
  }
  return { title: `${stageOf(b)}-bosqich · ${b.short} · ${t.title}`.slice(0, 80), topic: `${b.id}:${t.no}`, chapters: chapters.slice(0, 64) };
};

// ---------------- Saqlash: play_kv jadvali (yangi jadval kerak emas) ----------------
// Bazadan bir marta o'qiladi, keyin xotirada turadi. Yozilmay qolsa xato aytiladi: ustoz "saqlandi" deb o'ylab qolmasin.
const mem = new Map(); const locks = new Map();
const rows = async (ns, keys) => {
  const out = new Map(); const need = [];
  for (const k of new Set(keys.map(String))) { const m = mem.get(`${ns}/${k}`); if (m !== undefined) out.set(k, m); else need.push(k); }
  if (need.length) {
    const { data, error } = await db().from('play_kv').select('key,data').eq('ns', ns).in('key', need);
    if (error) throw error;
    const got = new Map((data || []).map((x) => [x.key, x.data]));
    for (const k of need) { const v = got.get(k) ?? null; mem.set(`${ns}/${k}`, v); out.set(k, v); }
  }
  return out;
};
const row = async (ns, k) => (await rows(ns, [k])).get(String(k)) ?? null;
const update = (ns, k, fn) => { // bir yozuvni ikki kishi birdan o'zgartirsa, navbat bilan
  const id = `${ns}/${k}`; const job = (locks.get(id) || Promise.resolve()).catch(() => {}).then(async () => {
    const val = fn(await row(ns, k)); if (val === undefined) return;
    const { error } = await db().from('play_kv').upsert({ ns, key: String(k), data: val, updated_at: new Date().toISOString() });
    if (error) { logger.warn(`Kitob yozuvi (${ns}): ${error.message}`); fail("Saqlanmadi. Birozdan keyin qayta urinib ko'ring.", 503); }
    mem.set(id, val);
  });
  locks.set(id, job); job.catch(() => {}).finally(() => { if (locks.get(id) === job) locks.delete(id); }); return job;
};

// ---------------- Guruhning yo'li ----------------
const NS = 'dars'; const HW = 'betlar';
const key = (id, no) => `${id}:${Number(no)}`;
const norm = (p) => (p && p.t ? p : { v: 1, t: {} });
const progress = async (groupId) => norm(await row(NS, `g:${groupId}`));
const setTopic = (groupId, k, fn) => update(NS, `g:${groupId}`, (v) => { const p = norm(v); return { ...p, last: k, t: { ...p.t, [k]: fn(p.t[k] || {}) } }; });

const opened = async (groupId, id, no) => {
  const b = await get(id); if (!topicOf(b, no)) fail('Bu mavzu topilmadi.', 404);
  await setTopic(groupId, key(id, no), (x) => ({ ...x, o: x.o || Date.now() }));
};

// Mavzu o'tildi: belgilangan betlar belgilangan o'quvchilarga uyga vazifa bo'lib ochiladi. Yangi qo'shilganlarni qaytaradi
const passed = async (groupId, { id, no, pages = [], students = [], members = [] }) => {
  const all = await books(); if (!topicOf(all.get(id), no)) fail('Bu mavzu topilmadi.', 404);
  const ok = new Set(members.map(String)); const s = [...new Set(students.map(String))].filter((x) => ok.has(x));
  const p = [...new Set(pages.map(String))].filter((x) => { const [bid, bet] = x.split(':'); return all.get(bid)?.pages[bet]; }).slice(0, 12);
  let old = {};
  await setTopic(groupId, key(id, no), (x) => { old = x; return { o: x.o || Date.now(), d: x.d || Date.now(), p, s }; });
  const before = old.d ? new Set((old.s || []).flatMap((x) => (old.p || []).map((y) => `${x}|${y}`))) : new Set();
  return s.map((sid) => ({ id: sid, pages: p.filter((y) => !before.has(`${sid}|${y}`)) })).filter((x) => x.pages.length);
};
const undo = (groupId, id, no) => setTopic(groupId, key(id, no), (x) => ({ o: x.o || Date.now() }));

// Kitobning keyingi mavzusi: kitob tartibida eng oxirgi o'tilganidan keyingisi
const nextOf = (b, p) => {
  const last = b.topics.reduce((a, t, i) => (p.t[key(b.id, t.no)]?.d ? i : a), -1);
  return b.topics[last + 1] || null;
};

// Mavzuga tegishli betlar: shu kitobniki va boshqa kitobdagi xuddi shu nomli mavzuniki
const pagesOf = (all, b, t) => {
  const out = [];
  for (const x of [b, ...current(all).filter((y) => y !== b && y.stage === b.stage)]) {
    const tt = x === b ? t : x.topics.find((y) => y.no === t.no && y.title === t.title);
    for (const bet of tt?.pages || []) out.push({ id: `${x.id}:${bet}`, book: x.short, bet, title: x.pages[bet].title, own: x === b });
  }
  return out;
};

const overview = async (groupId) => {
  const all = await books(); const p = groupId ? await progress(groupId) : { t: {} };
  return {
    last: p.last || null,
    books: current(all).map((b) => ({
      id: b.id, stage: stageOf(b), short: b.short, title: b.title, about: b.about || '', next: nextOf(b, p)?.no || null,
      topics: b.topics.map((t) => { const x = p.t[key(b.id, t.no)] || {}; return { no: t.no, title: t.title, n: t.pages.reduce((a, q) => a + b.pages[q].ex.length, 0), o: x.o || null, d: x.d || null, pages: x.p || null, students: x.s || null, all: pagesOf(all, b, t) }; })
    }))
  };
};

// ---------------- Uyga vazifa ----------------
const pk = (id, bet) => `${id}:${bet}`;
const mine = async (sid) => (await row(HW, sid)) || {};
const groupsWay = async (ids) => [...(await rows(NS, ids.map((g) => `g:${g}`))).values()].map(norm);

// O'quvchiga ochiq betlar: [{id, bet, book, title, topic, at, r}] eng yangisi birinchi
const homeworkOf = async (sid, groupIds) => {
  const all = await books(); const out = new Map(); if (!groupIds.length) return [];
  const res = await mine(sid);
  for (const g of await groupsWay(groupIds)) for (const [k, x] of Object.entries(g.t)) {
    if (!x.d || !(x.s || []).includes(String(sid))) continue;
    for (const pid of x.p || []) {
      const [id, bet] = pid.split(':'); const b = all.get(id); const p = b?.pages[bet]; if (!p) continue;
      const r = res[pid];
      if (!out.has(pid) || out.get(pid).at < x.d) out.set(pid, { id, bet: Number(bet), book: b.short, title: p.title, topic: k, n: p.ex.length, at: x.d, best: r?.best ?? null, tries: r?.tries || 0, done: r?.best === p.ex.length });
    }
  }
  return [...out.values()].sort((a, b) => b.at - a.at || a.bet - b.bet);
};
// O'rganish bo'limida ochiladigan mavzular: guruhda ochilgan yoki o'tilganlari
const openTopics = async (groupIds) => {
  const out = new Set(); if (!groupIds.length) return []; const all = await books();
  for (const g of await groupsWay(groupIds)) for (const [k, x] of Object.entries(g.t)) {
    const [id, no] = k.split(':'); if (!(x.o || x.d) || !/^b2n?-(?:daftar|plus|qoshimcha)$/.test(id)) continue;
    for (const n of [].concat(topicOf(all.get(id), no)?.org || no).map(Number)) if (n >= 1 && n <= 16) out.add(`t2_${n}`);
  }
  return [...out];
};

// Betni o'quvchi ko'radigan holda (javobsiz)
const pageView = async (id, bet, sid) => {
  const b = await get(id); const p = b?.pages[bet]; if (!p) fail('Bunday bet topilmadi.', 404);
  const r = sid ? (await mine(sid))[pk(id, bet)] : null;
  return {
    book: b.title, stage: stageOf(b), short: b.short, id: b.id, bet: p.bet, title: p.title, task: shortTask(p.task, 400), note: p.note,
    ex: p.ex.map((x, i) => ({
      fen: x.fen, k: x.k, ...Object.fromEntries(['opts', 'last', 'top', 'arrow', 'star', 'from', 'flip', 'nocoord'].filter((f) => x[f]).map((f) => [f, x[f]])), ...(x.first ? { first: 1 } : {}),
      ...(taskFor(p.task, i) !== p.task ? { task: shortTask(taskFor(p.task, i), 400) } : {}),
      ok: r ? !!r.ok[i] : null, a: r?.ans?.[i] || null, ...(r && reveal(r) ? { say: x.say } : {})
    })),
    ...(r ? { best: r.best, last: r.n, tries: r.tries } : { best: null, tries: 0 })
  };
};
// To'g'ri javob: hammasi topilganda yoki hamma mashqqa javob berilib, uch marta urinilgandan keyin
const reveal = (r) => r.ok.every(Boolean) || (r.tries >= SHOW_AFTER && r.ans.every((a, i) => a || r.ok[i]));

// Javob ochilmasdan oldin o'zi topganlari (mavzu tangasi shunga qaraydi). Eski yozuvlarda bu son yo'q
const halOf = (r) => r.hal ?? (r.tries <= SHOW_AFTER || !r.ok.every(Boolean) ? r.ok.filter(Boolean).length : r.ok.length);
const resultsOf = async (sid) => mine(sid);
// Ustoz shu o'quvchiga bergan uy vazifalar: har mavzuning betlari
const assigned = async (sid, groupIds) => {
  const all = await books(); const out = []; if (!groupIds.length) return out;
  const ways = await rows(NS, groupIds.map((g) => `g:${g}`));
  for (const [g, v] of ways) for (const [k, x] of Object.entries(norm(v).t)) {
    if (!x.d || !(x.s || []).includes(String(sid)) || !(x.p || []).length) continue;
    const [id, no] = k.split(':'); const b = all.get(id);
    out.push({ topic: `${g.slice(2)}:${k}`, pages: x.p, title: b ? `${b.short}: ${topicOf(b, no)?.title || ''}` : k });
  }
  return out;
};

// ---------------- Tekshirish ----------------
const ROLE = { shoh: 'k', farzin: 'q', ferz: 'q', rux: 'r', fil: 'b', ot: 'n', piyoda: 'p', king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
const SIGN = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };
const uci = (m) => m.from + m.to + (m.promotion || '');
// Yozilgan javob -> mumkin bo'lgan yurishlar (uci). Javob: {uci} yoki {text, role, from, to}
const candidates = (fen, a) => { // faqat qonuniy yurishlar
  if (!a) return [];
  const all = F.load(fen).moves({ verbose: true });
  if (a.uci) { const u = String(a.uci); return all.filter((m) => uci(m) === u || (u.length === 4 && m.promotion === 'q' && m.from + m.to === u)).map(uci); }
  let s = String(a.text || '').trim().replace(/[♔-♟]/g, (x) => SIGN[x] ?? x).replace(/^\d+\s*[.)]+\s*/, '').replace(/[+#=!?×:\s]/g, (x) => (/[×:]/.test(x) ? 'x' : '')).replace(/0/g, 'O').replace(/^Sh/i, 'K');
  if (s) { const hit = all.find((m) => m.san.replace(/[+#=]/g, '') === s || m.san.replace(/[+#=x]/g, '') === s.replace(/x/g, '')); if (hit) return [uci(hit)]; }
  const role = ROLE[String(a.role || '').toLowerCase()]; const to = /^[a-h][1-8]$/.test(a.to || '') ? a.to : (s.match(/[a-h][1-8]/g) || []).pop();
  if (!to) return [];
  const from = String(a.from || '');
  s = all.filter((m) => m.to === to && (!role || m.piece === role) && (!from || m.from.includes(from)) && (!m.promotion || m.promotion === 'q'));
  return s.map(uci);
};
const plain = (s) => String(s ?? '').replace(/[♔-♟]/g, (c) => SIGN[c] ?? c).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?<=.)x(?=[a-h])/, '');
const exact = (s) => String(s ?? '').replace(/[♔-♟]/g, (c) => SIGN[c] ?? c).replace(/[^a-zA-Z0-9+#-]/g, '');
const judge = (x, a) => {
  if (x.k === 't') return judge({ ...x, k: 'm', fen: x.at }, a);
  if (x.k === 'k' || x.k === 'p') {
    const t = String(a?.text || a?.uci || '').toLowerCase(); const got = t.match(/[a-h][1-8]/g) || [];
    if (x.k === 'p') return x.ok.includes((got[0] === x.from ? got.slice(1) : got).join(' '));
    if (!got.length) return Number(t.match(/^\s*(\d+)\s*(ta)?\s*$/)?.[1]) === x.ok.length; // qog'ozda faqat soni yoziladi
    const set = new Set(got); return set.size === x.ok.length && x.ok.every((q) => set.has(q));
  }
  if (x.k === 'c' && x.opts.some((o) => exact(o) === exact(a?.text))) return x.ok.some((o) => exact(o) === exact(a.text)); // "♘f7" va "♘f7+": belgisi ham muhim
  if (x.k === 'c') { const num = x.opts.every((o) => /^\d+$/.test(o)); const t = num ? (String(a?.text || '').match(/\d+/) || [''])[0] : plain(a?.text || a?.uci); return !!t && x.ok.some((o) => plain(o) === t); }
  if (x.k === 's') { const t = (String(a?.text || a?.uci || '').match(/[a-h][1-8]/g) || [a?.to]).pop(); return x.ok.includes(t); }
  // "Tahdid va himoya": ikkita javob yozilgan bo'lsa, oxirgisi (himoya) hisob
  if (x.two && a?.text && /[;,\n]|\s\S*[a-h][1-8]\S*\s+\S*[a-h][1-8]/.test(a.text)) a = { text: a.text.trim().split(/[;,\s]+/).pop() };
  const c = candidates(x.fen, a); return c.length > 0 && c.length <= 2 && c.some((u) => x.ok.includes(u));
};
/** answers: 12 ta javob (null — yozilmagan). keep: oldin to'g'ri bo'lganlari saqlansin */
const grade = async (sid, id, bet, answers, { via = 'telefon', save = true } = {}) => {
  const b = await get(id); const p = b?.pages[bet]; if (!p) fail('Bunday bet topilmadi.', 404);
  const list = Array.isArray(answers) ? answers.slice(0, p.ex.length) : [];
  const now = p.ex.map((x, i) => { try { return judge(x, list[i]); } catch (_) { return false; } });
  const old = sid ? (await mine(sid))[pk(id, bet)] : null; const ok = now.map((v, i) => v || !!old?.ok[i]);
  const ans = p.ex.map((x, i) => { if (old?.ok[i] && !now[i]) return old.ans[i]; const a = list[i]; if (!a) return old?.ans?.[i] || null; return x.k !== 'm' ? String(a.text || a.uci || '').slice(0, 120) : candidates(x.fen, a)[0] || String(a.text || '').slice(0, 20) || null; });
  const n = ok.filter(Boolean).length; const given = list.filter(Boolean).length;
  const r = { v: 1, n: now.filter(Boolean).length, best: Math.max(n, old?.best || 0), tries: (old?.tries || 0) + 1, hal: old && reveal(old) ? halOf(old) : n, ok, ans, ...(old?.t ? { t: old.t } : {}), at: Date.now(), via };
  if (sid && save && given) await update(HW, sid, (v) => ({ ...(v || {}), [pk(id, bet)]: r }));
  const coins = sid && save && given ? await require('./tanga').page(sid, id, bet) : [];
  return { ...r, coins, n, total: p.ex.length, given, now, full: n === p.ex.length, say: reveal(r) ? p.ex.map((x) => x.say) : null, tries: r.tries, left: Math.max(0, SHOW_AFTER - r.tries) };
};

/** Darsda: bitta mashqning javobi darrov tekshiriladi va saqlanadi, keyingi safar shu joydan davom etadi.
 *  t[i] — shu mashqqa darsda necha marta javob berdi. Uch marta xato bo'lsa, to'g'ri javob ochiladi. */
const one = async (sid, id, bet, i, a) => {
  const b = await get(id); const p = b?.pages[bet]; const x = p?.ex[i]; if (!x) fail('Bunday mashq topilmadi.', 404);
  let good = false; try { good = !!a && judge(x, a); } catch (_) { good = false; }
  let r = null;
  await update(HW, sid, (v) => {
    const old = v?.[pk(id, bet)]; const n = p.ex.length; const fill = (list, d) => Array.from({ length: n }, (_, k) => list?.[k] ?? d);
    const ok = fill(old?.ok, false).map(Boolean); const ans = fill(old?.ans, null); const t = fill(old?.t, 0);
    if (!ok[i]) { t[i] += 1; ok[i] = good; ans[i] = (x.k === 'm' && candidates(x.fen, a)[0]) || String(a?.text || a?.uci || '').slice(0, 120) || null; }
    const c = ok.filter(Boolean).length;
    r = { v: 1, n: c, best: Math.max(c, old?.best || 0), tries: old?.tries || 1, hal: ok.filter((v2, k) => v2 && t[k] <= SHOW_AFTER).length, ok, ans, t, at: Date.now(), via: 'dars' };
    return { ...(v || {}), [pk(id, bet)]: r };
  });
  // Tanga: betning hamma mashqiga javob berilgandan keyin hisoblanadi
  const coins = r.ok.every((v, k) => v || r.ans[k]) ? await require('./tanga').page(sid, id, bet) : [];
  return { coins, ok: good, done: r.ok[i], n: r.n, total: p.ex.length, tries: r.t[i], say: r.ok[i] || r.t[i] >= SHOW_AFTER ? x.say : null };
};
// Bir necha betda har o'quvchining holati: {sid: {bet: {ok[], t[]}}}
const stateOf = async (sids, pids) => {
  const got = sids.length ? await rows(HW, sids) : new Map();
  return Object.fromEntries(sids.map((s) => [s, Object.fromEntries(pids.map((p) => [p, { ok: got.get(String(s))?.[p]?.ok || [], t: got.get(String(s))?.[p]?.t || [] }]))]));
};

// Ustozga: mavzuning betlari bo'yicha har o'quvchining natijasi
const results = async (groupId, id, no, members) => {
  const all = await books(); const x = (await progress(groupId)).t[key(id, no)]; if (!x?.d) return { pages: [], rows: [] };
  const pages = (x.p || []).map((pid) => { const [bid, bet] = pid.split(':'); const b = all.get(bid); return b?.pages[bet] ? { id: pid, name: `${b.short} ${bet}-bet`, n: b.pages[bet].ex.length } : null; }).filter(Boolean);
  const who = members.filter((s) => (x.s || []).includes(String(s.id))); const got = who.length ? await rows(HW, who.map((s) => s.id)) : new Map();
  const list = who.map((s) => ({ id: s.id, name: s.name, r: pages.map((p) => { const v = got.get(String(s.id))?.[p.id]; return v ? { n: v.ok.filter(Boolean).length, tries: v.tries, at: v.at, bad: v.ok.map((o, i) => (o ? 0 : i + 1)).filter(Boolean) } : null; }) }));
  return { pages, rows: list };
};

const payload = (id, bet) => `bet_${id}_${bet}`;
// Kitob ichidagi varaq kodi bo'yicha: hw_m2_plus_p1, hw_m2_daftar_t3a
const SHORT = { plus: 'plus', qosh: 'qoshimcha', aral: 'aralash', hisob: 'hisob', daftar: 'daftar' };
const resolve = async (s) => {
  const p = readPayload(s); if (p) return p;
  const m = String(s || '').match(/^hw_m(\d)_([a-z]+)_([a-z0-9_]{1,12})$/); if (!m || !SHORT[m[2]]) return null;
  const all = await books(); const id = `b${m[1]}-${SHORT[m[2]]}`; const now = [...all.values()].filter((b) => b.replaces === id);
  for (const b of [...now, all.get(id)].filter(Boolean)) { const page = Object.values(b.pages).find((x) => x.kod === m[3]); if (page) return { id: b.id, bet: page.bet }; }
  return { id, bet: 0 };
};
const readPayload = (s) => { const m = String(s || '').match(/^bet_([a-z0-9-]{2,20})_(\d{1,3})$/); return m ? { id: m[1], bet: Number(m[2]) } : null; };
const _reset = () => { cache = null; at = 0; mem.clear(); locks.clear(); };

module.exports = { books, get, topicOf, topicStudy, progress, opened, passed, undo, overview, homeworkOf, assigned, resultsOf, openTopics, pageView, grade, one, stateOf, stageOf, judge, candidates, results, payload, readPayload, resolve, valid, STAFF, SHOW_AFTER, _reset };
