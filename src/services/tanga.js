const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * TANGALAR: kim, nima uchun, nechta. Hamma tanga shu yerdan beriladi.
 *
 * Miqdorlar ustozniki (2026-12-29): dars 1, uy vazifa 1, mavzuni to'liq yechish 2, kuniga ko'pi bilan 10,
 * dars videosini oxirigacha ko'rish 2.
 * Musobaqa sovrinini ustoz botda qo'lda beradi, u kunlik chegaraga kirmaydi.
 *
 * Yangi jadval kerak emas: bir ishga ikki marta berilmasligi reminder_log kaliti bilan,
 * tarix coin_log bilan, bugun nechta masala yechilgani play_kv (ns: tanga) bilan saqlanadi.
 */

const DAY_MAX = Math.max(1, Number(process.env.COIN_DAY_MAX) || 10);
const AMOUNT = { dars: 1, vazifa: 1, alo: 1, mavzu: 2, video: 2, masala: 1 };
const PUZZLES_PER_COIN = 10;
const KNOWN = 0.75; // mavzu tangasi uchun: mashqlarning shuncha qismi javob ochilmasdan topilgan bo'lsin
const EXCELLENT = 0.9;
const PRIZES = { t: { name: 'Tuman', a: [3, 2, 1] }, v: { name: 'Viloyat', a: [6, 4, 2] } };
const FREE = ['musobaqa', 'bonus']; // kunlik chegaraga kirmaydiganlar

const RULES = [
  { icon: '🏫', text: 'Darsga qatnashsangiz', n: AMOUNT.dars },
  { icon: '📖', text: "Uy vazifani kitobda ishlab, javobini botga kiritsangiz", n: AMOUNT.vazifa },
  { icon: '⭐', text: "Uy vazifaning hamma mashqi to'g'ri bo'lsa, qo'shimcha", n: AMOUNT.alo },
  { icon: '🎯', text: "Bitta mavzuning hamma mashqini to'g'ri yechsangiz", n: AMOUNT.mavzu },
  { icon: '🎬', text: "Dars videosini oxirigacha ko'rsangiz", n: AMOUNT.video },
  { icon: '🧩', text: `${PUZZLES_PER_COIN} ta masalani yordamsiz to'g'ri yechsangiz`, n: AMOUNT.masala },
  { icon: '🏆', text: "Musobaqada 1, 2 yoki 3-o'rin olsangiz", n: `${PRIZES.t.a[2]}–${PRIZES.v.a[0]}` }
];

const dayOf = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
const midnight = () => new Date(`${dayOf()}T00:00:00+05:00`).toISOString();

// Bir o'quvchining tangalari navbat bilan: ikki ish birdan tugasa ham chegara buzilmaydi
const lines = new Map();
const inLine = (sid, fn) => {
  const job = (lines.get(sid) || Promise.resolve()).catch(() => {}).then(fn);
  lines.set(sid, job); job.catch(() => {}).finally(() => { if (lines.get(sid) === job) lines.delete(sid); });
  return job;
};

const today = async (sid) => {
  const { data, error } = await supabase.from('coin_log').select('amount, reason').eq('student_id', sid).gte('created_at', midnight());
  if (error) throw new Error(error.message);
  return (data || []).filter((r) => !FREE.includes(r.reason)).reduce((a, r) => a + Number(r.amount), 0);
};

// Qo'shish: o'qigan sonimiz o'zgarmagan bo'lsagina yoziladi, aks holda qayta o'qiymiz
const add = async (sid, n) => {
  for (let i = 0; i < 5; i++) {
    const { data, error } = await supabase.from('students').select('coins').eq('id', sid).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const coins = Math.max(0, (data.coins || 0) + n);
    const up = await supabase.from('students').update({ coins }).eq('id', sid).eq('coins', data.coins || 0).select('coins').maybeSingle();
    if (up.error) throw new Error(up.error.message);
    if (up.data) return up.data.coins;
  }
  throw new Error('tanga soni band');
};

/** Tanga berish. key: shu ishning o'zgarmas nomi (ikkinchi marta berilmaydi). Berilgan sonni qaytaradi, 0 — berilmadi. */
const give = (sid, key, reason, { amount = AMOUNT[reason], note = null } = {}) => inLine(sid, async () => {
  if (!sid || !(amount > 0)) return 0;
  const n = FREE.includes(reason) ? amount : Math.min(amount, DAY_MAX - await today(sid));
  if (n <= 0) return 0;
  const k = `tanga:${sid}:${key}`;
  const { error } = await supabase.from('reminder_log').insert({ key: k });
  if (error) { if (error.code === '23505') return 0; throw new Error(error.message); }
  try { if (await add(sid, n) === null) throw new Error("o'quvchi topilmadi"); }
  catch (e) { await supabase.from('reminder_log').delete().eq('key', k); throw e; }
  const log = await supabase.from('coin_log').insert({ student_id: sid, amount: n, reason, note });
  if (log.error) logger.warn(`Tanga tarixi yozilmadi: ${log.error.message}`);
  return n;
});
/** Xato berilganini qaytarib olish (ustoz davomatni tuzatganda yoki sovrinni bekor qilganda) */
const take = (sid, key, reason, { amount = AMOUNT[reason], note = null } = {}) => inLine(sid, async () => {
  const k = `tanga:${sid}:${key}`;
  const { data, error } = await supabase.from('reminder_log').select('key').eq('key', k).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return 0;
  const del = await supabase.from('reminder_log').delete().eq('key', k); if (del.error) throw new Error(del.error.message);
  await add(sid, -amount);
  await supabase.from('coin_log').insert({ student_id: sid, amount: -amount, reason, note });
  return amount;
});
// Tanga asosiy ishni to'xtatmasin: berilmay qolsa, faqat yozib qo'yiladi
const quiet = async (p) => { try { return await p; } catch (e) { logger.warn(`Tanga berilmadi: ${e.message}`); return 0; } };

// ---------------- Dars ----------------
const lessonKey = (groupId, day) => `dars:${groupId}:${day}`;
const lesson = (sid, group, day = dayOf()) => quiet(give(sid, lessonKey(group.id, day), 'dars', { note: group.name }));
/** Davomat saqlanganda: kelgan va kechikkanga tanga; "kelmadi"ga tuzatilsa, qaytarib olinadi */
const attendance = async (group, day, marks) => {
  let n = 0;
  for (const [sid, st] of Object.entries(marks || {})) {
    if (st === 'present' || st === 'late') n += await lesson(sid, group, day);
    else if (st === 'absent') await quiet(take(sid, lessonKey(group.id, day), 'dars', { note: `${group.name}: davomat tuzatildi` }));
  }
  return n;
};

// ---------------- Kitob: uy vazifa va to'liq mavzu ----------------
/** Bet tekshirilgandan keyin. Qaytaradi: [{ reason, n }] — hozir berilganlari */
const page = async (sid, id, bet) => {
  const out = []; if (!sid) return out;
  await quiet((async () => {
    const K = require('./kitoblar'); const G = require('./groups');
    const pid = `${id}:${Number(bet)}`; const got = await K.resultsOf(sid);
    // Uy vazifa: ustoz bergan mavzuning hamma beti topshirildi (har mashqqa javob bor, kamida yarmi to'g'ri)
    for (const w of await K.assigned(sid, (await G.groupsOfStudent(sid)).map((g) => g.id))) {
      if (!w.pages.includes(pid) || !w.pages.every((p) => got[p]?.ok.every((v, i) => v || got[p].ans?.[i]) && got[p].ok.filter(Boolean).length * 2 >= got[p].ok.length)) continue;
      const n = await give(sid, `vazifa:${w.topic}`, 'vazifa', { note: w.title }); if (n) out.push({ reason: 'vazifa', n });
      // A'lo: hammasi to'g'ri va deyarli hammasini javob ochilmasdan o'zi topgan
      const rs = w.pages.map((p) => got[p]); const total = rs.reduce((a, r) => a + r.ok.length, 0);
      if (!rs.every((r) => r.ok.every(Boolean)) || rs.reduce((a, r) => a + (r.hal ?? r.ok.length), 0) < total * EXCELLENT) continue;
      const m = await give(sid, `alo:${w.topic}`, 'alo', { note: w.title }); if (m) out.push({ reason: 'alo', n: m });
    }
    // To'liq mavzu: kitobdagi hamma beti to'g'ri
    const b = await K.get(id);
    for (const t of (b?.topics || []).filter((x) => x.pages.map(Number).includes(Number(bet)))) {
      const all = t.pages.map((p) => got[`${id}:${p}`]); if (!all.every((r) => r?.ok?.length && r.ok.every(Boolean))) continue;
      const total = all.reduce((a, r) => a + r.ok.length, 0); const own = all.reduce((a, r) => a + (r.hal ?? r.ok.length), 0); // eski yozuvlarda son yo'q: ishonamiz
      if (own < total * KNOWN) continue;
      const n = await give(sid, `mavzu:${id}:${t.no}`, 'mavzu', { note: `${b.short}: ${t.title}` }); if (n) out.push({ reason: 'mavzu', n });
    }
  })());
  return out;
};

// ---------------- Masalalar: har 10 tasiga 1 ----------------
const NS = 'tanga';
const KEEP = 15; // ota-ona hisoboti uchun oxirgi kunlar
const solvedOf = async (sid) => {
  const { data, error } = await supabase.from('play_kv').select('data').eq('ns', NS).eq('key', String(sid)).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.data?.pz ? data.data : { v: 1, pz: {}, n: 0 };
};
/** Yordamsiz yechilgan masala. n — jami (kundan kunga davom etadi: bugun 6, ertaga 4 bo'lsa ham tanga tushadi) */
const puzzle = async (sid, startedToday = Infinity) => {
  const n = await quiet(inLine(sid, async () => {
    const v = await solvedOf(sid); const d = dayOf();
    if ((v.pz[d] || 0) >= startedToday) return 0; // bir masalaga ikki marta natija yuborilsa, sanalmaydi
    const pz = Object.fromEntries(Object.entries({ ...v.pz, [d]: (v.pz[d] || 0) + 1 }).sort().slice(-KEEP));
    const next = { v: 1, pz, n: (v.n || 0) + 1 };
    const { error } = await supabase.from('play_kv').upsert({ ns: NS, key: String(sid), data: next, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return next.n;
  }));
  if (!n || n % PUZZLES_PER_COIN) return 0;
  return quiet(give(sid, `masala:${n}`, 'masala', { note: `${PUZZLES_PER_COIN} ta masala` }));
};

// ---------------- Dars videosi ----------------
const video = (sid, v) => quiet(give(sid, `video:${v.id}`, 'video', { note: v.title }));

// ---------------- Musobaqa sovrini: ustoz qo'lda beradi ----------------
const prizeOf = (level, place) => PRIZES[level]?.a[place - 1] || 0;
const prize = (sid, level, place, id) => {
  const amount = prizeOf(level, place); if (!amount) return Promise.resolve(0);
  return give(sid, `musobaqa:${id}`, 'musobaqa', { amount, note: `${PRIZES[level].name} musobaqasi, ${place}-o'rin` });
};
const unprize = (sid, level, place, id) => take(sid, `musobaqa:${id}`, 'musobaqa', { amount: prizeOf(level, place), note: 'Sovrin bekor qilindi' });

// ---------------- Ko'rsatish ----------------
const balance = async (sid) => { const { data } = await supabase.from('students').select('coins').eq('id', sid).maybeSingle(); return data?.coins || 0; };
const view = async (sid) => {
  const [got, s] = await Promise.all([sid ? quiet(today(sid)) : 0, sid ? quiet(solvedOf(sid)) : null]);
  return { rules: RULES, dayMax: DAY_MAX, today: got || 0, puzzles: { done: (s?.n || 0) % PUZZLES_PER_COIN, need: PUZZLES_PER_COIN } };
};
/** Shu oyda eng ko'p tanga yig'ganlar (sinov akkauntlarisiz) */
const monthTop = async (limit = 10) => {
  const since = new Date(`${dayOf().slice(0, 7)}-01T00:00:00+05:00`).toISOString(); const sum = new Map();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('coin_log').select('student_id, amount').gte('created_at', since).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data || []) sum.set(r.student_id, (sum.get(r.student_id) || 0) + Number(r.amount));
    if ((data || []).length < 1000) break;
  }
  const ids = [...sum].filter(([, n]) => n > 0).map(([id]) => id); if (!ids.length) return [];
  const { data, error } = await supabase.from('students').select('id, name, puzzle_rating').in('id', ids);
  if (error) throw new Error(error.message);
  const { isHiddenStudent } = require('../play/hidden');
  return (data || []).filter((s) => !isHiddenStudent(s)).map((s) => ({ ...s, coins: sum.get(s.id) }))
    .sort((a, b) => b.coins - a.coins || (b.puzzle_rating || 0) - (a.puzzle_rating || 0)).slice(0, limit);
};

module.exports = { give, take, lesson, attendance, page, puzzle, video, balance, prize, unprize, prizeOf, view, monthTop, solvedOf, today, dayOf, RULES, PRIZES, AMOUNT, DAY_MAX, PUZZLES_PER_COIN };
