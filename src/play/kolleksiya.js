// Kolleksiya: masala yechish, g'alaba va ketma-ket kunlar uchun ochiladigan bezaklar.
// G'alabalar serverdagi o'yinlardan sanaladi. Masala va kunlar soni ilovada (shu qurilmada) saqlanadi.
const { supabase } = require('../config/database');
const shop = require('./shop');

const fail = (msg) => { const e = new Error(msg); e.expose = true; throw e; };

// Kolleksiya bezagi -> do'kondagi narsa (faqat shular hozir kiyiladi)
const REWARDS = {
  'doska-yongoq': { need: 'wins', n: 10, item: 'board-yongoq' },
  'knight-oltin': { need: 'wins', n: 100, item: 'knight-oltin' },
  'knight-livo': { need: 'wins', n: 25, item: 'knight-livo' },
  'nishon-olov': { need: 'streak', n: 7, item: 'badge-olov' },
  'king-olmos': { need: 'puzzles', n: 300, item: 'king-olmos' }
};

const num = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0; };

const wins = async (id) => {
  const { data, error } = await supabase.from('games').select('white_id,black_id,result')
    .or(`white_id.eq.${id},black_id.eq.${id}`).eq('status', 'finished').limit(5000);
  if (error) throw error;
  let w = 0;
  for (const g of data || []) {
    if ((g.white_id === id && g.result === '1-0') || (g.black_id === id && g.result === '0-1')) w++;
  }
  return w;
};

const stats = async (id, m = {}) => ({ wins: await wins(id), puzzles: num(m.puzzles), streak: num(m.streak) });

const wear = async (playerId, kolId, m = {}) => {
  const r = REWARDS[kolId];
  if (!r) fail('Bu bezak tez kunda ochiladi');
  const st = await stats(playerId, m);
  if ((st[r.need] || 0) < r.n) fail('Bu bezak hali ochilmagan');
  const it = shop.ITEMS.find((i) => i.id === r.item);
  const p = await shop.fresh(playerId);
  const owned = (p.owned || []).includes(it.id) ? p.owned : [...(p.owned || []), it.id];
  const { data, error } = await supabase.from('players')
    .update({ owned, equip: { ...(p.equip || {}), [it.slot]: it.id } }).eq('id', playerId).select('*');
  if (error) throw error;
  if (!data?.length) fail("Qayta urinib ko'ring");
  return data[0];
};

module.exports = { REWARDS, stats, wear, wins };
