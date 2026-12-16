const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Reyting jadvallari: butun LIVO yoki bitta guruh bo'yicha,
 * hafta / oy / yil / hammasi. Ikki xil: eng yuqori reyting va eng ko'p o'sish.
 */

const PERIODS = {
  w: { days: 7, label: 'Hafta' },
  m: { days: 30, label: 'Oy' },
  y: { days: 365, label: 'Yil' },
  a: { days: null, label: 'Hammasi' }
};

// Guruhda ko'rilgan o'yinchini eslash (bir odam uchun 6 soatda bir marta yoziladi)
const recent = new Map();
const noteMember = async (chatId, tgId) => {
  const key = `${chatId}:${tgId}`;
  const now = Date.now();
  if (recent.get(key) > now - 6 * 3600e3) return;
  recent.set(key, now);
  if (recent.size > 20000) recent.delete(recent.keys().next().value);
  const { error } = await supabase.from('tg_group_members')
    .upsert({ chat_id: chatId, telegram_id: tgId, seen_at: new Date().toISOString() }, { onConflict: 'chat_id,telegram_id' });
  if (error) logger.warn(`Guruh a'zosi yozilmadi: ${error.message}`);
};

const groupTgIds = async (chatId) => {
  const { data, error } = await supabase.from('tg_group_members').select('telegram_id').eq('chat_id', chatId).limit(5000);
  if (error) throw error;
  return new Set(data.map((r) => Number(r.telegram_id)));
};

// Davr ichidagi reyting o'zgarishi: player_id -> { sum, games }
const gains = async (days) => {
  let q = supabase.from('games').select('white_id,black_id,white_delta,black_delta')
    .eq('status', 'finished').limit(20000);
  if (days) q = q.gte('finished_at', new Date(Date.now() - days * 86400e3).toISOString());
  const { data, error } = await q;
  if (error) throw error;
  const map = new Map();
  const add = (id, d) => {
    if (!id) return;
    const cur = map.get(id) || { sum: 0, games: 0 };
    cur.sum += Number(d) || 0; cur.games += 1;
    map.set(id, cur);
  };
  for (const g of data) { add(g.white_id, g.white_delta); add(g.black_id, g.black_delta); }
  return map;
};

const playersBy = async (ids) => {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('players')
    .select('id,name,username,rating,games,telegram_id,is_bot').in('id', ids.slice(0, 1000));
  if (error) throw error;
  return data.filter((p) => !p.is_bot);
};

/**
 * scope: 'all' | 'group'; kind: 'r' (reyting) | 'g' (o'sish); period: w|m|y|a
 * Qaytaradi: [{ name, value, games }]
 */
const board = async ({ scope, chatId, kind, period, limit = 10 }) => {
  const days = PERIODS[period]?.days ?? null;
  const inGroup = scope === 'group' ? await groupTgIds(chatId) : null;
  const keep = (p) => !require('./hidden').isHidden(p) && (!inGroup || inGroup.has(Number(p.telegram_id)));

  if (kind === 'r' && !days) {
    let q = supabase.from('players').select('id,name,username,rating,games,telegram_id').eq('is_bot', false).gt('games', 0)
      .order('rating', { ascending: false }).limit(inGroup ? 2000 : limit + 10);
    if (inGroup) q = q.in('telegram_id', [...inGroup].slice(0, 1000));
    const { data, error } = await q;
    if (error) throw error;
    return data.filter(keep).slice(0, limit).map((p) => ({ name: p.name, value: p.rating, games: p.games }));
  }

  const g = await gains(days);
  const ps = (await playersBy([...g.keys()])).filter(keep);
  const rows = ps.map((p) => ({ name: p.name, rating: p.rating, gain: g.get(p.id).sum, games: g.get(p.id).games }));
  if (kind === 'g') {
    return rows.filter((r) => r.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, limit)
      .map((r) => ({ name: r.name, value: r.gain, games: r.games }));
  }
  return rows.sort((a, b) => b.rating - a.rating).slice(0, limit).map((r) => ({ name: r.name, value: r.rating, games: r.games }));
};

module.exports = { PERIODS, noteMember, board };
