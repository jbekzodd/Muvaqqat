const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * UMUMIY HAMYON: Play tangasi (players.coins) va Maktab tangasi (students.coins) birga ko'rinadi.
 * Ikkalasi bazada alohida turadi: skin faqat o'yin tangasiga olinadi, kitobga faqat dars tangasi almashadi.
 *
 * Peshqadamlar: haftada va oyda kim nechta tanga ISHLAGANI (sarflagani ayirilmaydi).
 * Play tangasining kunlik hisobi play_kv (ns: tangalog) da, maktabniki coin_log da turadi.
 */
const NS = 'tangalog';
const KEEP = 40; // kun
const TZ = 5 * 3600e3;
const SPENT = ['kitob']; // ishlangan emas, sarflangan
const dayOf = (t = Date.now()) => new Date(t + TZ).toISOString().slice(0, 10);

const starts = (now = Date.now()) => {
  const d = new Date(now + TZ); const dow = (d.getUTCDay() + 6) % 7;
  const y = d.getUTCFullYear(); const m = d.getUTCMonth(); const k = d.getUTCDate();
  return {
    w: { from: Date.UTC(y, m, k - dow) - TZ, ends: Date.UTC(y, m, k - dow + 7) - TZ },
    m: { from: Date.UTC(y, m, 1) - TZ, ends: Date.UTC(y, m + 1, 1) - TZ }
  };
};

// Bir o'yinchining yozuvlari navbat bilan: ikkitasi birdan kelsa ham yo'qolmaydi
const lines = new Map();
const note = (playerId, n) => {
  if (!playerId || !(n > 0)) return Promise.resolve();
  const job = (lines.get(playerId) || Promise.resolve()).then(async () => {
    const { data, error } = await supabase.from('play_kv').select('data').eq('ns', NS).eq('key', String(playerId)).maybeSingle();
    if (error) throw new Error(error.message);
    const d = { ...(data?.data?.d || {}) }; const k = dayOf(); d[k] = (d[k] || 0) + n;
    const keep = Object.fromEntries(Object.entries(d).sort().slice(-KEEP));
    const up = await supabase.from('play_kv').upsert({ ns: NS, key: String(playerId), data: { v: 1, d: keep }, updated_at: new Date().toISOString() });
    if (up.error) throw new Error(up.error.message);
  }).catch((e) => logger.warn(`Tanga hisobi: ${e.message}`));
  lines.set(playerId, job);
  job.finally(() => { if (lines.get(playerId) === job) lines.delete(playerId); });
  return job;
};

const all = async (make) => {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await make().range(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if ((data || []).length < 1000) return out;
  }
};
const chunks = async (ids, get) => {
  const out = [];
  for (let i = 0; i < ids.length; i += 200) { const { data, error } = await get(ids.slice(i, i + 200)); if (error) throw new Error(error.message); out.push(...(data || [])); }
  return out;
};

// Sof hisob: play — [{ key, data }], school — [{ tg, amount, reason, created_at }], players — players qatorlari
const tally = ({ play, school, players }, from) => {
  const sum = new Map(); const add = (id, n) => { if (id && n) sum.set(id, (sum.get(id) || 0) + n); };
  const since = dayOf(from);
  for (const r of play) for (const [d, n] of Object.entries(r.data?.d || {})) if (d >= since) add(String(r.key), Number(n) || 0);
  const byTg = new Map(players.map((p) => [String(p.telegram_id), String(p.id)]));
  for (const r of school) if (!SPENT.includes(r.reason) && new Date(r.created_at).getTime() >= from) add(byTg.get(String(r.tg)), Number(r.amount) || 0);
  const { isHidden } = require('./hidden');
  return players.filter((p) => !p.is_bot && !isHidden(p) && (sum.get(String(p.id)) || 0) > 0)
    .map((p) => ({ id: p.id, name: p.name, rating: p.rating, coins: sum.get(String(p.id)), ava: !!p.telegram_id, equip: p.equip || {} }))
    .sort((a, b) => b.coins - a.coins || (b.rating || 0) - (a.rating || 0));
};

let cache = { at: 0, data: null, loading: null };
const load = async () => {
  const s = starts(); const from = Math.min(s.w.from, s.m.from);
  const [play, log] = await Promise.all([
    all(() => supabase.from('play_kv').select('key,data').eq('ns', NS).order('key')),
    all(() => supabase.from('coin_log').select('id,student_id,amount,reason,created_at').gte('created_at', new Date(from).toISOString()).order('id'))
  ]);
  const studs = await chunks([...new Set(log.map((r) => r.student_id))], (ids) => supabase.from('students').select('id,telegram_id').in('id', ids));
  const tgOf = new Map(studs.map((x) => [x.id, x.telegram_id]));
  const cols = 'id,telegram_id,name,username,rating,is_bot,equip';
  const [a, b] = await Promise.all([
    chunks(play.map((r) => r.key), (ids) => supabase.from('players').select(cols).in('id', ids)),
    chunks([...new Set([...tgOf.values()].filter(Boolean))], (ids) => supabase.from('players').select(cols).in('telegram_id', ids))
  ]);
  const players = [...new Map([...a, ...b].map((p) => [p.id, p])).values()];
  const school = log.map((r) => ({ ...r, tg: tgOf.get(r.student_id) }));
  const one = (k) => ({ rows: tally({ play, school, players }, s[k].from), from: new Date(s[k].from).toISOString(), ends: new Date(s[k].ends).toISOString() });
  return { w: one('w'), m: one('m') };
};
const boards = async () => {
  if (cache.data && Date.now() - cache.at < 60e3) return cache.data;
  if (!cache.loading) cache.loading = load().then((d) => { cache = { at: Date.now(), data: d, loading: null }; return d; }).catch((e) => { cache.loading = null; throw e; });
  return cache.loading;
};
const placeIn = (rows, id) => { const i = (rows || []).findIndex((r) => r.id === id); return i < 0 ? null : { place: i + 1, coins: rows[i].coins }; };

// Haftaning eng ko'p tanga yig'gan uchtasi: oltin, kumush, bronza (sinxron, oxirgi jadvaldan)
const RINGS = ['oltin', 'kumush', 'bronza'];
let ringAt = 0;
const ringOf = (id) => {
  if (Date.now() - ringAt > 120e3) { ringAt = Date.now(); boards().catch(() => {}); }
  const p = placeIn(cache.data?.w.rows.slice(0, 3), id); return p ? RINGS[p.place - 1] : null;
};

/** Hamyon: { play, maktab, jami }. O'quvchi bo'lmasa maktab: null */
const wallet = async (p) => {
  const play = p?.coins ?? 0; let maktab = null;
  if (p?.telegram_id && !p.is_bot) {
    const { data } = await supabase.from('students').select('coins,status').eq('telegram_id', p.telegram_id).maybeSingle();
    if (data && (data.status || 'approved') === 'approved') maktab = data.coins || 0;
  }
  return { play, maktab, jami: play + (maktab || 0) };
};
/** Maktab tomoni uchun: shu Telegram hisobining Play tangasi (Play'ga kirmagan bo'lsa null) */
const playCoins = async (telegramId) => {
  if (!telegramId) return null;
  const { data } = await supabase.from('players').select('coins').eq('telegram_id', telegramId).maybeSingle();
  return data ? data.coins || 0 : null;
};

// Bosqich: nechta skin yig'ilganiga qarab
const STAGES = [[0, 'Yangi'], [1, "Yig'uvchi"], [3, 'Usta'], [6, 'Sardor'], [10, 'Vazir'], [15, 'Shoh']];
const stage = (owned = []) => {
  const { ITEMS } = require('./shop'); const have = ITEMS.filter((i) => owned.includes(i.id)).length;
  let i = 0; while (i + 1 < STAGES.length && have >= STAGES[i + 1][0]) i++;
  return { n: i + 1, of: STAGES.length, name: STAGES[i][1], have, total: ITEMS.length, next: STAGES[i + 1]?.[0] ?? null };
};
/** Profil oynasi uchun: hamyon, o'rinlar, skinlar, bosqich */
const card = async (p) => {
  if (!p || p.is_bot) return null;
  const { ITEMS } = require('./shop');
  const quiet = (x) => x.catch((e) => { logger.warn(`Profil: ${e.message}`); return null; });
  const [w, b, l] = await Promise.all([quiet(wallet(p)), quiet(boards()), quiet(require('./league').table())]);
  const li = (l?.rows || []).filter((r) => r.points > 0).findIndex((r) => r.id === p.id);
  return {
    coins: w, week: placeIn(b?.w.rows, p.id), month: placeIn(b?.m.rows, p.id), league: li < 0 ? null : { place: li + 1 },
    stage: stage(p.owned || []),
    skins: ITEMS.filter((i) => (p.owned || []).includes(i.id)).map((i) => ({ id: i.id, slot: i.slot, name: i.name, icon: i.icon || null, on: p.equip?.[i.slot] === i.id }))
  };
};

module.exports = { note, boards, placeIn, ringOf, wallet, playCoins, card, stage, starts, tally, dayOf };
