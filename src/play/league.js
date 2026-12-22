const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Haftalik liga: faqat odam bilan o'yinlar (bot bilan emas).
 * Ochko vaqt nazoratiga qarab: 1-2 daqiqa yutish 2 / durang 1; 3-5 daqiqa 3 / 1;
 * 10 daqiqa 5 / 2; 15+ daqiqa 6 / 3. Mag'lubiyat 0. Kamida 10 yurish.
 * Bir o'yinchiga kuniga ko'pi bilan 10 ta o'yin hisoblanadi. Hafta dushanbadan boshlanadi (Toshkent vaqti).
 */
const MIN_PLIES = 20;
const DAY_MAX = 10;
const pts = (base) => (base <= 120 ? [2, 1] : base <= 300 ? [3, 1] : base < 900 ? [5, 2] : [6, 3]);
const TZ = 5 * 3600e3;

const weekStart = (now = Date.now()) => {
  const t = new Date(now + TZ);
  const dow = (t.getUTCDay() + 6) % 7; // dushanba = 0
  const d = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - dow * 86400e3;
  return new Date(d - TZ);
};

// Sof hisob (test uchun alohida)
const tally = (rows, bots = new Set()) => {
  const per = new Map(); const day = new Map();
  const sorted = [...rows].sort((a, b) => String(a.finished_at).localeCompare(String(b.finished_at)));
  for (const g of sorted) {
    if (!g.white_id || !g.black_id || bots.has(g.white_id) || bots.has(g.black_id)) continue;
    if ((Array.isArray(g.moves) ? g.moves.length : 0) < MIN_PLIES) continue;
    if (!['1-0', '0-1', '1/2-1/2'].includes(g.result)) continue;
    const [w, d] = pts(Number(g.time_base) || 0);
    const dkey = new Date(new Date(g.finished_at).getTime() + TZ).toISOString().slice(0, 10);
    for (const [id, color] of [[g.white_id, 'w'], [g.black_id, 'b']]) {
      const k = `${id}:${dkey}`; const n = day.get(k) || 0;
      if (n >= DAY_MAX) continue;
      day.set(k, n + 1);
      const won = (g.result === '1-0' && color === 'w') || (g.result === '0-1' && color === 'b');
      const p = g.result === '1/2-1/2' ? d : won ? w : 0;
      const cur = per.get(id) || { points: 0, games: 0, wins: 0 };
      cur.points += p; cur.games += 1; if (won) cur.wins += 1;
      per.set(id, cur);
    }
  }
  return per;
};

let cache = { at: 0, data: null };
const table = async () => {
  if (cache.data && Date.now() - cache.at < 60e3) return cache.data;
  const from = weekStart();
  const { data, error } = await supabase.from('games')
    .select('white_id,black_id,result,time_base,moves,finished_at')
    .eq('status', 'finished').gte('finished_at', from.toISOString()).limit(5000);
  if (error) throw error;
  const ids = [...new Set(data.flatMap((g) => [g.white_id, g.black_id]).filter(Boolean))];
  let players = [];
  if (ids.length) {
    const r = await supabase.from('players').select('id,name,username,rating,is_bot').in('id', ids.slice(0, 1000));
    if (r.error) throw r.error;
    players = r.data;
  }
  const bots = new Set(players.filter((p) => p.is_bot).map((p) => p.id));
  const byId = new Map(players.map((p) => [p.id, p]));
  const per = tally(data, bots);
  const rows = [...per.entries()].map(([id, v]) => ({ id, name: byId.get(id)?.name || "O'yinchi", rating: byId.get(id)?.rating || null, ...v }))
    .filter((r) => (r.points > 0 || r.games > 0) && !require('./hidden').isHidden(byId.get(r.id)))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.games - b.games);
  const ends = new Date(from.getTime() + 7 * 86400e3);
  cache = { at: Date.now(), data: { rows, from: from.toISOString(), ends: ends.toISOString() } };
  logger.info?.(`Liga: ${rows.length} o'yinchi`);
  return cache.data;
};

// Haftaning eng zo'r o'yinchilari avatar atrofida aylanma halqa oladi: 1-o'rin oltin, 2 kumush, 3 bronza.
// Sinxron: oxirgi jadvaldan o'qiydi, eskirgan bo'lsa orqada yangilaydi (o'yin ochilishini kutdirmaydi).
const RINGS = ['oltin', 'kumush', 'bronza'];
let ringAt = 0;
const ringFromRows = (rows, id) => {
  const i = (rows || []).filter((r) => r.points > 0).slice(0, 3).findIndex((r) => r.id === id);
  return i >= 0 ? RINGS[i] : null;
};
const ringOf = (id) => {
  if (Date.now() - ringAt > 120e3) { ringAt = Date.now(); table().catch(() => {}); }
  return ringFromRows(cache.data?.rows, id);
};

module.exports = { table, tally, pts, weekStart, ringOf, ringFromRows, MIN_PLIES, DAY_MAX };
