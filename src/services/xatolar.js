/**
 * "Xatolarim": o'quvchining o'z partiyalaridagi xatolardan masala.
 * Manba: LIVO Play, Lichess, Chess.com partiyalarining tahlili (server) va Maktabdagi tahlil sahifasi.
 * Har kimning ro'yxati faqat o'ziga ko'rinadi. Saqlanadi: mavjud play_kv jadvalida (ns: xatolar), yangi jadval kerak emas.
 * Bitta yozuv: { v, seed, items: [{ id, f, m, b, pv, r, a, z, s, d, o, p }], st: { id: { n, ok, due, done } }, won }
 *   f: xatodan oldingi pozitsiya, m: yurilgan yurish, b: eng yaxshisi, pv/r: davomi, a/z: oldingi va keyingi baho (oq uchun), p: oldingi yurish.
 */
const { Chess } = require('chess.js');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const I = require('./xatoIzoh');
const { winPct } = require('../../public/review/accuracy');

const NS = 'xatolar';
const CAP = 40; // bir kishida eng ko'pi (eskisi chiqib ketadi)
const PER_GAME = 3;
const DAY = 864e5;
const uci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const keyOf = (who) => (who?.telegram_id ? `t${who.telegram_id}` : who?.id ? `s${who.id}` : null);
const posKey = (fen) => fen.split(' ').slice(0, 2).join(' ');

// ---------------- Tanlash: qaysi xato yaxshi masala bo'ladi ----------------
const win = (cp, c) => (c === 'w' ? winPct(cp) : 100 - winPct(cp));
// Yutqazilgan joyda yoki yutib turib ham yutaverganda berilgan xato o'rgatmaydi
const worth = (a, z, c) => { const p = win(a, c); const q = win(z, c); return p - q >= 10 && p >= 30 && q <= 72; };
const pick = (record, color) => {
  const plies = record?.plies || []; const all = [];
  const c = new Chess(record.startFen || undefined); let prev = null;
  for (let i = 0; i < plies.length; i++) {
    const m = plies[i]; const fen = c.fen(); let mv;
    try { mv = c.move(m.san); } catch (_) { break; }
    if (m.color === color && !m.book && i >= 4 && ['mistake', 'blunder'].includes(m.cls) && m.best && m.best !== m.uci && worth(m.evalBefore, m.evalAfter, color)) {
      all.push({ ply: i, loss: win(m.evalBefore, color) - win(m.evalAfter, color), it: { id: `${record.gameId}-${i}`, f: fen, m: m.uci, b: m.best, pv: (m.pv || []).slice(0, 7), r: (m.pvR || []).slice(0, 7),
        a: m.evalBefore, z: m.evalAfter, s: record.source || 'livo', d: record.at || Date.now(), o: String(record.names?.[color === 'w' ? 'b' : 'w']?.name || '').slice(0, 24), p: prev ? { to: prev.to, captured: prev.captured, from: prev.from } : null } });
    }
    prev = mv;
  }
  const out = [];
  for (const x of all.sort((a, b) => b.loss - a.loss)) { if (out.length >= PER_GAME) break; if (out.every((y) => Math.abs(y.ply - x.ply) >= 4)) out.push(x); }
  return out.sort((a, b) => a.ply - b.ply).map((x) => x.it);
};

// ---------------- Saqlash ----------------
const mem = new Map(); const busy = new Map();
const empty = () => ({ v: 1, seed: false, items: [], st: {}, won: 0 });
const read = async (key) => {
  if (mem.has(key)) return mem.get(key);
  const { data, error } = await supabase.from('play_kv').select('data').eq('ns', NS).eq('key', key).maybeSingle();
  if (error) throw new Error(error.message); // o'qib bo'lmasa, bo'sh ro'yxat bilan ustidan yozib yubormaymiz
  const v = data?.data?.items ? data.data : empty();
  mem.set(key, v); if (mem.size > 300) mem.delete(mem.keys().next().value);
  return v;
};
const write = async (key, v) => {
  mem.set(key, v);
  const { error } = await supabase.from('play_kv').upsert({ ns: NS, key, data: v, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
};
// Bir kishining yozuvi ustida amallar navbat bilan bajariladi (ikki partiya birdan tugasa ham hech biri yo'qolmaydi)
const change = (key, fn) => {
  const run = (busy.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
    const v = structuredClone(await read(key)); const r = await fn(v);
    if (r !== false) { try { await write(key, v); } catch (e) { mem.delete(key); throw e; } }
    return v;
  });
  busy.set(key, run); run.catch(() => {}).finally(() => { if (busy.get(key) === run) busy.delete(key); });
  return run;
};
const merge = (v, items) => {
  const have = new Set(v.items.map((x) => posKey(x.f))); let n = 0;
  for (const it of items) { if (have.has(posKey(it.f))) continue; have.add(posKey(it.f)); v.items.push(it); n++; }
  // Ortiqchasi: avval yechilganlar, keyin eng eskilari chiqadi
  while (v.items.length > CAP) { const old = v.items.map((x, i) => ({ i, k: (v.st[x.id]?.done ? 0 : 1e15) + x.d })).sort((a, b) => a.k - b.k)[0].i; delete v.st[v.items[old].id]; v.items.splice(old, 1); }
  return n;
};

/** Partiya tahlili tayyor bo'lgach chaqiriladi. Xato bo'lsa, tahlilning o'ziga ta'sir qilmaydi. */
const fromAnalysis = async (who, record, color) => {
  const key = keyOf(who); if (!key) return 0;
  const items = pick(record, color); if (!items.length) return 0;
  let n = 0; await change(key, (v) => { n = merge(v, items); return n ? undefined : false; });
  if (n) soon(key);
  return n;
};

// Birinchi ochilishda oldin saqlangan tahlillardan ham yig'iladi
const seed = async (v, player) => {
  if (v.seed || !player?.id) return false;
  const store = require('../play/tahlil/store'); const found = [];
  for (const e of (await store.profile(player.id)).slice(-12)) { const r = await store.getAnalysis(e.gameId).catch(() => null); if (r) found.push(...pick(r, e.color)); }
  const ext = require('../play/tahlil/external').linksOf(player.id);
  const { data, error } = await supabase.from('play_analyses').select('game_id, data').contains('data', { full: [player.id] }).order('created_at', { ascending: false }).limit(12);
  if (error) throw new Error(error.message);
  for (const { data: r } of data || []) {
    const nick = r?.source && ext[r.source]?.user?.toLowerCase(); if (!nick) continue;
    const c = ['w', 'b'].find((k) => r.names?.[k]?.name?.toLowerCase() === nick); if (c) found.push(...pick(r, c));
  }
  merge(v, found.sort((a, b) => a.d - b.d)); v.seed = true; return true;
};

// ---------------- O'quvchiga ko'rinishi (hisobi xatoIzoh.js da, alohida jarayonda) ----------------
const isDue = (st, now) => !st || (!st.done && (st.due || 0) <= now);
const view = (it, st) => ({ id: it.id, fen: it.f, color: it.i.color, site: it.s, at: it.d, opponent: it.o || null, prev: it.p?.from ? [it.p.from, it.p.to] : null, played: it.m, playedSan: it.i.playedSan, best: it.b, bestSan: it.i.bestSan,
  line: it.pv, before: it.a, hint: it.i.hint, why: it.i.why, no: Number(it.f.split(' ')[5]) || 1, tries: st?.n || 0 });

// Izohlar bitta-bitta alohida jarayonda hisoblanadi va xatoning o'zi bilan saqlanadi (it.i), keyin qayta hisoblanmaydi
const making = new Map(); // key -> { run, got: Map(id -> izoh) }
const missing = (v) => v.items.filter((x) => !x.i && !v.st[x.id]?.done);
const prepare = (key) => {
  const old = making.get(key); if (old) return old;
  const job = { got: new Map() }; making.set(key, job);
  const save = () => { const part = new Map(job.got); return change(key, (v) => { let n = 0; for (const x of v.items) if (!x.i && part.has(x.id)) { x.i = part.get(x.id); n++; } return n ? undefined : false; }); };
  job.run = (async () => {
    const list = missing(await read(key)).sort((a, b) => b.d - a.d); let n = 0;
    for (const it of list) {
      let r; try { r = await I.compute(it); } catch (e) { logger.warn(`Xatolarim ${it.id}: ${e.message}`); if (/jarayon|uzoq/.test(e.message)) break; r = { bad: 1 }; } // buzuq pozitsiya qayta sanalmaydi
      job.got.set(it.id, r); if (++n % 5 === 0) await save();
    }
    if (n % 5) await save();
  })().catch((e) => logger.warn(`Xatolarim (izoh): ${e.message}`)).finally(() => making.delete(key));
  return job;
};
// Yangi xato tushgach izohi oldindan tayyorlab qo'yiladi: o'quvchi ochganda kutmaydi
const soon = (key) => { const t = setTimeout(() => { try { prepare(key); } catch (_) { /* ochganda tayyorlanadi */ } }, 3000); t.unref?.(); };

const WAIT = 3000; // birinchi ochilishda ko'pi bilan shuncha kutamiz, qolgani tayyor bo'lgach qo'shiladi
const list = async (who, player, now = Date.now()) => {
  const key = keyOf(who); if (!key) return { items: [], waiting: 0, won: 0, preparing: 0 };
  let v = await read(key);
  if (!v.seed && player) v = await change(key, (x) => seed(x, player)).catch((e) => { logger.warn(`Xatolarim (yig'ish): ${e.message}`); return v; });
  let got = new Map();
  if (missing(v).length) {
    const job = prepare(key); got = job.got; let t;
    await Promise.race([job.run, new Promise((ok) => { t = setTimeout(ok, WAIT); })]); clearTimeout(t);
    v = await read(key);
  }
  const due = v.items.filter((x) => isDue(v.st[x.id], now)).map((x) => ({ ...x, i: x.i || got.get(x.id) })).sort((a, b) => b.d - a.d);
  return { items: due.filter((x) => x.i && !x.i.bad).map((x) => view(x, v.st[x.id])), preparing: due.filter((x) => !x.i).length, waiting: v.items.filter((x) => !v.st[x.id]?.done && !isDue(v.st[x.id], now)).length, won: v.won || 0 };
};
/** Natija: o'zi yechsa tugadi; yordam bilan yechsa 3 kundan, yecha olmasa ertaga yana chiqadi. */
const result = async (who, body, now = Date.now()) => {
  const key = keyOf(who); const id = String(body?.id || ''); if (!key) return null; let ok = false;
  await change(key, (v) => {
    if (!v.items.some((x) => x.id === id)) return false; ok = true;
    const s = v.st[id] || { n: 0 }; const win_ = body.win === true; s.n += 1; s.ok = win_; if (!s.done && win_ && !body.hinted) { s.done = now; v.won = (v.won || 0) + 1; }
    if (!s.done) s.due = now + (win_ ? 3 : 1) * DAY - 36e5; v.st[id] = s;
  });
  return ok;
};
/** Maktabdagi tahlil sahifasidan kelgan xatolar: telefondan keladi, shuning uchun har biri doskada tekshiriladi. */
const fromPage = async (who, body) => {
  const key = keyOf(who); const game = String(body?.game || '').replace(/[^\w-]/g, '').slice(0, 40); if (!key || !game || !Array.isArray(body.items)) return 0;
  const site = ['livo', 'lichess', 'chesscom'].includes(body.site) ? body.site : 'livo'; const items = [];
  const line = (fen, l) => { const out = []; try { const c = new Chess(fen); for (const u of (Array.isArray(l) ? l : []).slice(0, 7)) { c.move(uci(String(u))); out.push(String(u)); } } catch (_) { /* shu yergacha */ } return out; };
  for (const x of body.items.slice(0, PER_GAME)) {
    try {
      const f = String(x.fen).slice(0, 100); const m = new Chess(f).move(uci(String(x.move))); new Chess(f).move(uci(String(x.best)));
      const a = Math.round(Number(x.before)); const z = Math.round(Number(x.after)); if (x.move === x.best || !(Math.abs(a) <= 10000 && Math.abs(z) <= 10000) || !worth(a, z, m.color)) continue;
      const p = /^[a-h][1-8]$/.test(x.prev?.to) && /^[a-h][1-8]$/.test(x.prev?.from) ? { from: x.prev.from, to: x.prev.to, captured: /^[pnbrq]$/.test(x.prev.captured) ? x.prev.captured : undefined } : null;
      items.push({ id: `${game}-${Number(x.ply) | 0}`, f, m: String(x.move).slice(0, 5), b: String(x.best).slice(0, 5), pv: line(f, x.pv), r: line(m.after, x.pvR), a, z, s: site, d: Math.min(Date.now(), Date.parse(body.at) || Date.now()), o: String(body.opponent || '').slice(0, 24), p });
    } catch (_) { /* noto'g'ri pozitsiya: o'tkazib yuboramiz */ }
  }
  let n = 0; if (items.length) await change(key, (v) => { n = merge(v, items); return n ? undefined : false; });
  if (n) soon(key);
  return n;
};

module.exports = { pick, fromAnalysis, fromPage, list, result, keyOf, _reset: () => { mem.clear(); busy.clear(); making.clear(); } };
