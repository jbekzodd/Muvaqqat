const { supabase } = require('../config/database');

/**
 * O'yinchilar — Telegram foydalanuvchisi bilan bog'langan.
 */

const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || "O'yinchi";

// Telegram foydalanuvchisini topadi yoki yaratadi; ismi o'zgargan bo'lsa yangilaydi
const ensurePlayer = async (tgUser) => {
  const name = fullName(tgUser).slice(0, 64);
  const username = tgUser.username || null;
  const { data: existing, error } = await supabase
    .from('players').select('*').eq('telegram_id', tgUser.id).maybeSingle();
  if (error) throw error;
  if (existing) {
    if (existing.name !== name || existing.username !== username) {
      const { data } = await supabase.from('players').update({ name, username }).eq('id', existing.id).select('*').single();
      return data || existing;
    }
    return existing;
  }
  const { data, error: insErr } = await supabase
    .from('players').insert({ telegram_id: tgUser.id, name, username }).select('*').single();
  if (insErr) throw insErr;
  return data;
};

const getPlayers = async (ids) => {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const { data, error } = await supabase.from('players').select('*').in('id', list);
  if (error) throw error;
  return new Map(data.map((p) => [p.id, p]));
};

const getPlayer = async (id) => (await getPlayers([id])).get(id) || null;

const publicPlayer = (p) => (p ? { id: p.id, name: p.name, username: p.username, rating: p.rating } : null);

const topPlayers = async (limit = 20) => {
  const { data, error } = await supabase
    .from('players').select('*').gt('games', 0).order('rating', { ascending: false }).limit(limit);
  if (error) throw error;
  return data;
};

// Elo: K=40 birinchi 20 o'yinda, keyin 20
const eloDelta = (ra, rb, scoreA, gamesA) => {
  const k = gamesA < 20 ? 40 : 20;
  return Math.round(k * (scoreA - 1 / (1 + 10 ** ((rb - ra) / 400))));
};

const applyRating = async (white, black, result) => {
  const sw = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 }[result];
  if (sw === undefined) return { white: null, black: null };
  const dw = eloDelta(white.rating, black.rating, sw, white.games);
  const db = eloDelta(black.rating, white.rating, 1 - sw, black.games);
  await Promise.all([
    supabase.from('players').update({ rating: white.rating + dw, games: white.games + 1 }).eq('id', white.id),
    supabase.from('players').update({ rating: black.rating + db, games: black.games + 1 }).eq('id', black.id)
  ]);
  return { white: dw, black: db };
};

module.exports = { ensurePlayer, getPlayer, getPlayers, publicPlayer, topPlayers, applyRating, fullName };
