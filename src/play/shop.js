const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Skinlar do'koni. Faqat LIVO tangalari bilan (haqiqiy pul yo'q).
 * Shoh, ferz va nishon hammaga ko'rinadi; doska rangi faqat egasiga.
 * Tangalar odam bilan o'yindan keladi: g'alaba 1 (kamida 20 yurish), aniqligi 90% dan yuqori o'yin 1,
 * kundalik ish 1. Hammasi bo'lib kuniga ko'pi bilan 3. Bot bilan o'yin tanga bermaydi.
 * Bir raqib bilan kuniga faqat bitta o'yin tanga beradi.
 */

const ITEMS = [
  { id: 'king-oltin', slot: 'king', name: 'Oltin shoh', price: 300 },
  { id: 'king-gul', slot: 'king', name: 'Gul shoh', price: 400 },
  { id: 'king-zumrad', slot: 'king', name: 'Zumrad shoh', price: 400 },
  { id: 'king-olmos', slot: 'king', name: 'Olmos shoh', price: 500 },
  { id: 'queen-oltin', slot: 'queen', name: 'Oltin ferz', price: 250 },
  { id: 'queen-gul', slot: 'queen', name: 'Gul ferz', price: 300 },
  { id: 'queen-zumrad', slot: 'queen', name: 'Zumrad ferz', price: 350 },
  { id: 'queen-olmos', slot: 'queen', name: 'Olmos ferz', price: 450 },
  { id: 'knight-oltin', slot: 'knight', name: 'Oltin ot', price: 300 },
  { id: 'knight-olmos', slot: 'knight', name: 'Olmos ot', price: 450 },
  { id: 'knight-livo', slot: 'knight', name: 'LIVO oti', price: 600 },
  { id: 'board-yongoq', slot: 'board', name: "Yong'oq doska", price: 150 },
  { id: 'board-muz', slot: 'board', name: 'Muz doska', price: 150 },
  { id: 'board-zumrad', slot: 'board', name: 'Zumrad doska', price: 200 },
  { id: 'board-tun', slot: 'board', name: 'Tungi doska', price: 200 },
  { id: 'badge-yulduz', slot: 'badge', name: 'Yulduz nishoni', price: 100, icon: '⭐' },
  { id: 'badge-olov', slot: 'badge', name: 'Olov nishoni', price: 100, icon: '🔥' },
  { id: 'badge-chaqmoq', slot: 'badge', name: 'Chaqmoq nishoni', price: 150, icon: '⚡' },
  { id: 'badge-toj', slot: 'badge', name: 'Toj nishoni', price: 250, icon: '👑' }
];
const byId = new Map(ITEMS.map((i) => [i.id, i]));
const SLOTS = ['king', 'queen', 'knight', 'board', 'badge'];
const REWARD = { win: 1, draw: 0, loss: 0 };
const DAILY_CAP = 3;
const ACC_MIN = 90; const ACC_MOVES = 15; // aniqlik mukofoti: 90% dan yuqori va kamida 15 ta baholangan yurish
const MIN_PLIES = 40; // 20 yurish

const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

// Boshqalarga ko'rinadigan bezaklar (doska emas)
const visible = (p) => {
  const e = p?.equip || {};
  const out = {};
  for (const s of ['king', 'queen', 'knight']) if (e[s] && byId.has(e[s])) out[s] = e[s].split('-')[1];
  if (e.badge && byId.has(e.badge)) out.badge = byId.get(e.badge).icon;
  return Object.keys(out).length ? out : null;
};

const state = (p) => ({
  coins: p.coins ?? 0, owned: p.owned || [], equip: p.equip || {},
  earnedToday: p.coins_day === today() ? p.coins_today : 0, dailyCap: DAILY_CAP, reward: REWARD
});

const fresh = async (id) => {
  const { data, error } = await supabase.from('players').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
};

const save = async (p, patch, expectCoins) => {
  let q = supabase.from('players').update(patch).eq('id', p.id);
  if (expectCoins !== undefined) q = q.eq('coins', expectCoins);
  const { data, error } = await q.select('*');
  if (error) throw error;
  if (!data?.length) fail("Qayta urinib ko'ring");
  return data[0];
};

const buy = async (playerId, itemId) => {
  const it = byId.get(itemId);
  if (!it) fail('Bunday narsa yo\'q');
  const p = await fresh(playerId);
  if ((p.owned || []).includes(it.id)) fail('Bu sizda allaqachon bor');
  if ((p.coins ?? 0) < it.price) fail(`Tanga yetmaydi: kerak ${it.price}, sizda ${p.coins ?? 0}`);
  const owned = [...(p.owned || []), it.id];
  const equip = { ...(p.equip || {}), [it.slot]: it.id };
  return save(p, { coins: p.coins - it.price, owned, equip }, p.coins);
};

const equip = async (playerId, slot, itemId) => {
  if (!SLOTS.includes(slot)) fail("Noto'g'ri joy");
  const p = await fresh(playerId);
  const e = { ...(p.equip || {}) };
  if (!itemId) delete e[slot];
  else {
    const it = byId.get(itemId);
    if (!it || it.slot !== slot) fail("Noto'g'ri narsa");
    if (!(p.owned || []).includes(itemId)) fail('Avval sotib oling');
    e[slot] = itemId;
  }
  return save(p, { equip: e });
};

// O'yin tugaganda odam o'yinchilarga tanga
const award = async (g) => {
  const got = [];
  if (!g.whiteId || !g.blackId || (g.moves?.length || 0) < MIN_PLIES || !g.result || g.result === '0-0') return got;
  const d = today();
  let both;
  try { both = await Promise.all([fresh(g.whiteId), fresh(g.blackId)]); } catch (e) { logger.warn(`Tanga: ${e.message}`); return got; }
  if (both.some((x) => !x || x.is_bot)) return got; // bot bilan o'yin tanga bermaydi
  // Bir juft o'yinchi kuniga faqat bir marta tanga oladi: bir xil raqib bilan qayta-qayta o'ynab tanga yig'ib bo'lmaydi.
  // Kalit reminder_log jadvaliga yoziladi (planTick bilan bir xil usul); bugun allaqachon bo'lsa, yozuv xato beradi.
  const pair = [g.whiteId, g.blackId].map(String).sort().join(':');
  const { error: pe } = await supabase.from('reminder_log').insert({ key: `coinpair:${pair}:${d}` });
  if (pe) return got;
  for (const [id, color] of [[g.whiteId, 'white'], [g.blackId, 'black']]) {
    try {
      const p = await fresh(id);
      if (!p) continue;
      const kind = g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === (color === 'white') ? 'win' : 'loss';
      const done = p.coins_day === d ? p.coins_today : 0;
      const add = Math.min(REWARD[kind], Math.max(0, DAILY_CAP - done));
      if (!add) continue;
      const n = await save(p, { coins: (p.coins ?? 0) + add, coins_day: d, coins_today: done + add }, p.coins);
      require('./hamyon').note(id, add);
      got.push({ playerId: id, add, coins: n.coins });
    } catch (e) { logger.warn(`Tanga: ${e.message}`); }
  }
  return got;
};

// Bitta tanga, umumiy kunlik chegara ichida. key takrorlansa berilmaydi
const giveOne = async (playerId, key) => {
  const d = today(); const p = await fresh(playerId); const done = p.coins_day === d ? p.coins_today : 0; if (done >= DAILY_CAP) return null;
  const { error } = await supabase.from('reminder_log').insert({ key }); if (error) return null;
  const n = await save(p, { coins: (p.coins ?? 0) + 1, coins_day: d, coins_today: done + 1 }, p.coins); require('./hamyon').note(playerId, 1);
  return { playerId, add: 1, coins: n.coins };
};
// Tahlil tayyor bo'lgach: juda aniq o'ynagan odamga
const accuracyBonus = (playerId, gameId, s) => (s && s.acc > ACC_MIN && (s.judged ?? 0) >= ACC_MOVES ? giveOne(playerId, `coinacc:${gameId}:${playerId}`) : Promise.resolve(null));
// Jarima: bor tangadan ko'pi olinmaydi. Qancha olinganini qaytaradi (qaytarib berish uchun)
const fine = async (playerId, n) => { const p = await fresh(playerId); const take = Math.min(n, p.coins ?? 0); if (take > 0) await save(p, { coins: p.coins - take }, p.coins); return Math.max(0, take); };
const refund = async (playerId, n) => { if (!(n > 0)) return; const p = await fresh(playerId); await save(p, { coins: (p.coins ?? 0) + n }, p.coins); };

// Kunlik reja (chek-list): har belgilangan ish uchun tanga, bir ish kuniga bir marta,
// kuniga ko'pi bilan PLAN_MAX ta. Takrorlanmasligi reminder_log jadvalidagi kalit bilan tekshiriladi.
const PLAN_COIN = 1;
const PLAN_MAX = 3;
const planTick = async (playerId, item) => {
  const id = String(item || '').replace(/[^\w-]/g, '').slice(0, 24);
  if (!id) return null;
  const d = today();
  const prefix = `plan:${playerId}:${d}:`;
  const { count } = await supabase.from('reminder_log').select('key', { count: 'exact', head: true }).like('key', `${prefix}%`);
  if ((count || 0) >= PLAN_MAX) return null;
  const { error } = await supabase.from('reminder_log').insert({ key: prefix + id });
  if (error) return null; // shu ish bugun allaqachon tanga olgan
  const p = await fresh(playerId);
  const done = p.coins_day === d ? p.coins_today : 0;
  if (done >= DAILY_CAP) return null; // kunlik chegara (o'yin va reja birga)
  const n = await save(p, { coins: (p.coins ?? 0) + PLAN_COIN, coins_day: d, coins_today: done + PLAN_COIN }, p.coins);
  require('./hamyon').note(playerId, PLAN_COIN);
  return { add: PLAN_COIN, coins: n.coins };
};

// Sovg'a qilish: o'zingizdagi skinni do'stingizga berish. Pul yo'q, sotish yo'q.
// Faqat do'stga, kuniga ko'pi bilan GIFT_MAX ta, har biri skin_gifts jadvaliga yoziladi (admin ko'radi).
const GIFT_MAX = 3;
const gift = async (fromId, toId, itemId) => {
  const it = byId.get(itemId);
  if (!it) fail("Bunday narsa yo'q");
  if (!toId || toId === fromId) fail("Kimga berishni tanlang");
  if (!(await require('./social').areFriends(fromId, toId))) fail("Faqat do'stingizga sovg'a qilish mumkin");
  const since = new Date(Date.now() - 86400e3).toISOString();
  const { count, error: ce } = await supabase.from('skin_gifts').select('id', { count: 'exact', head: true }).eq('from_id', fromId).gte('created_at', since);
  if (ce) { if (['42P01', 'PGRST205'].includes(ce.code)) fail("Bu bo'lim hali ishga tushmagan"); throw ce; }
  if ((count || 0) >= GIFT_MAX) fail(`Bir kunda ko'pi bilan ${GIFT_MAX} ta sovg'a qilish mumkin`);
  const [a, b] = await Promise.all([fresh(fromId), fresh(toId)]);
  if (!b || b.is_bot) fail("Bu o'yinchiga sovg'a qilib bo'lmaydi");
  if (!(a.owned || []).includes(it.id)) fail("Bu skin sizda yo'q");
  if ((b.owned || []).includes(it.id)) fail("Bu skin do'stingizda allaqachon bor");
  const eq = { ...(a.equip || {}) }; if (eq[it.slot] === it.id) delete eq[it.slot];
  // Yuboruvchidan olish (faqat hali o'zida bo'lsa)
  const { data: took, error: e1 } = await supabase.from('players')
    .update({ owned: (a.owned || []).filter((x) => x !== it.id), equip: eq })
    .eq('id', fromId).contains('owned', [it.id]).select('*');
  if (e1) throw e1;
  if (!took?.length) fail("Qayta urinib ko'ring");
  const { error: e2 } = await supabase.from('players').update({ owned: [...(b.owned || []), it.id] }).eq('id', toId);
  if (e2) {
    await supabase.from('players').update({ owned: a.owned, equip: a.equip }).eq('id', fromId);
    throw e2;
  }
  const { error: e3 } = await supabase.from('skin_gifts').insert({ from_id: fromId, to_id: toId, item_id: it.id });
  if (e3) logger.warn(`Sovg'a yozilmadi: ${e3.message}`);
  logger.info(`Sovg'a: ${a.name} -> ${b.name}: ${it.id}`);
  return { from: took[0], to: b, item: it };
};

module.exports = { ITEMS, SLOTS, visible, state, buy, equip, award, fresh, planTick, accuracyBonus, fine, refund, DAILY_CAP, REWARD, gift, GIFT_MAX };
