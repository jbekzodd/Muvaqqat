const { supabase } = require('../config/database');
const tiers = require('../services/tiers');

/**
 * O'yinchilar — Telegram foydalanuvchisi bilan bog'langan.
 */

const prof = () => require('./profil');
const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || "O'yinchi";

// Telegram foydalanuvchisini topadi yoki yaratadi; ismi o'zgargan bo'lsa yangilaydi
// Telegram'ning xizmat hisoblari: anonim admin (GroupAnonymousBot), kanal nomidan yozish, Telegram xabarlari
const ANON_IDS = new Set([1087968824, 136817688, 777000]);
const ensurePlayer = async (tgUser) => {
  if (ANON_IDS.has(Number(tgUser?.id))) {
    const e = new Error("Anonim hisob bilan o'ynab bo'lmaydi — o'z nomingiz bilan yozing"); e.expose = true; throw e;
  }
  const name = fullName(tgUser).slice(0, 64);
  const username = tgUser.username || null;
  const { data: existing, error } = await supabase
    .from('players').select('*').eq('telegram_id', tgUser.id).maybeSingle();
  if (error) throw error;
  if (existing) {
    // O'zi yozgan ismi bo'lsa, Telegramdagi ism uning ustiga yozilmaydi
    await prof().load([existing.id]);
    const keep = prof().peek(existing.id).ism ? existing.name : name;
    if (existing.name !== keep || existing.username !== username) {
      const { data } = await supabase.from('players').update({ name: keep, username }).eq('id', existing.id).select('*').single();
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
  refreshStudents();
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const { data, error } = await supabase.from('players').select('*').in('id', list);
  if (error) throw error;
  await prof().load(data.filter((p) => !p.is_bot).map((p) => p.id));
  return new Map(data.map((p) => [p.id, p]));
};

const byTelegram = async (tgId) => {
  refreshStudents();
  const { data, error } = await supabase.from('players').select('*').eq('telegram_id', tgId).maybeSingle();
  if (error) throw error;
  return data || null;
};

const getPlayer = async (id) => (await getPlayers([id])).get(id) || null;

// Reytingdagi TOP-3 (faqat odamlar) — profilda 🥇🥈🥉 belgisi uchun, 1 daqiqa keshlanadi
let podium = { at: 0, ids: [] };
const medalOf = (id) => ['gold', 'silver', 'bronze'][podium.ids.indexOf(id)] || null;
const isPro = (p) => !!p?.pro_until && new Date(p.pro_until) > new Date();

// LIVO o'quvchilari (ustoz tasdiqlagan) — Telegram raqami bo'yicha, 5 daqiqa keshlanadi.
// "o'quvchi" belgisi alohida; Pro/Max darajasi ham shu yerdan olinadi (maktab bilan bir xil qoida).
// select('*'): tiers-v1.sql qo'llanmagan bo'lsa ham (tier/max_until ustunlari yo'q) ishlayveradi.
const students = { at: 0, ids: new Set(), tiers: new Map(), loading: null };
const refreshStudents = () => {
  if (Date.now() - students.at < 5 * 60 * 1000 || students.loading) return students.loading;
  students.loading = (async () => {
    try {
      const { data } = await supabase.from('students').select('*').not('telegram_id', 'is', null);
      const ok = (data || []).filter((s) => (s.status || 'approved') === 'approved');
      students.ids = new Set(ok.map((s) => String(s.telegram_id)));
      students.tiers = new Map(ok.map((s) => [String(s.telegram_id), tiers.tierOf(s)]));
      // Ega, admin va xodimlar — doim Max (o'quvchi bo'lmasa ham)
      const { data: staff } = await supabase.from('staff').select('telegram_id').eq('active', true);
      for (const s of staff || []) if (s.telegram_id) students.tiers.set(String(s.telegram_id), tiers.tierOf({ staff: true }));
      students.at = Date.now();
    } catch (_) { /* keyingi safar */ }
    students.loading = null;
  })();
  return students.loading;
};
const isStudent = (p) => !!p && !p.is_bot && students.ids.has(String(p.telegram_id));
// Amaldagi daraja: o'quvchi bo'lsa maktab darajasi, Play'ning o'z Pro kunlari bo'lsa kamida Pro
const tierOfPlayer = (p) => {
  const t = (p && !p.is_bot && students.tiers.get(String(p.telegram_id))) || { tier: 'free', pro: false, max: false };
  if (!t.pro && isPro(p)) return { ...t, tier: 'pro', pro: true };
  return t;
};
const hasPro = (p) => tierOfPlayer(p).pro;
// Max: faqat Max o'quvchi (ega/adminlar uchun ws.js alohida belgilaydi). Play Pro kunlari Max bermaydi.
const isMax = (p) => tierOfPlayer(p).max;
// Raqib repertuari: Max va ustozning o'z o'quvchilari (29-dekabr ustoz qarori)
const canPrep = (p) => isMax(p) || isStudent(p);

// Do'kondan olingan, hammaga ko'rinadigan bezaklar (shoh, farzin, nishon)
const BADGE_ICON = { 'badge-yulduz': '⭐', 'badge-olov': '🔥', 'badge-chaqmoq': '⚡', 'badge-toj': '👑' };
const SKIN_RE = /^(king|queen|knight)-(oltin|gul|zumrad|olmos|livo)$/;
const skinOf = (p) => {
  const e = p?.equip || {}; const out = {};
  for (const s of ['king', 'queen', 'knight']) { const m = SKIN_RE.exec(e[s] || ''); if (m && m[1] === s) out[s] = m[2]; }
  if (BADGE_ICON[e.badge]) out.badge = BADGE_ICON[e.badge];
  return Object.keys(out).length ? out : null;
};

// Haftalik liga halqasi (league.js); xato bo'lsa halqasiz
// va haftada eng ko'p tanga yig'ganlar halqasi (hamyon.js): ikkalasidan yaxshirog'i ko'rinadi
const RING_ORDER = ['oltin', 'kumush', 'bronza'];
const weekRing = (id) => {
  const got = ['./league', './hamyon'].map((m) => { try { return RING_ORDER.indexOf(require(m).ringOf(id)); } catch (_) { return -1; } }).filter((i) => i >= 0);
  return got.length ? RING_ORDER[Math.min(...got)] : null;
};

const publicPlayer = (p) => (p ? {
  id: p.id, name: p.name, username: p.username, rating: p.rating,
  bot: !!p.is_bot, pro: isPro(p), max: isMax(p), student: isStudent(p), medal: p.is_bot ? null : medalOf(p.id), skin: skinOf(p),
  ring: p.is_bot ? null : weekRing(p.id), ava: !p.is_bot && (!!p.telegram_id || !!prof().peek(p.id).rasm), ...prof().pub(p)
} : null);

const topPlayers = async (limit = 20) => {
  refreshStudents();
  let { data, error } = await supabase
    .from('players').select('*').gt('games', 0).eq('is_bot', false).order('rating', { ascending: false }).limit(limit + 10);
  if (error) throw error;
  data = require('./hidden').visible(data).slice(0, limit);
  await prof().load(data.map((p) => p.id));
  podium = { at: Date.now(), ids: data.slice(0, 3).map((p) => p.id) };
  return data;
};

const refreshPodium = async () => {
  if (Date.now() - podium.at < 60000) return;
  podium.at = Date.now();
  await topPlayers(3).catch(() => {});
};

// Pro berish: muddat tugamagan bo'lsa ustiga qo'shiladi (days = 0 — o'chirish)
// Navbat bilan va bazadagi yangi muddat ustiga: bir paytda ikki mukofot kelsa (bot o'yini va do'st taklifi) biri yo'qolmaydi
const proLocks = new Map();
const grantPro = (player, days) => {
  const run = (proLocks.get(player.id) || Promise.resolve()).catch(() => {}).then(() => grantNow(player, days));
  proLocks.set(player.id, run);
  run.catch(() => {}).finally(() => { if (proLocks.get(player.id) === run) proLocks.delete(player.id); });
  return run;
};
const grantNow = async (player, days) => {
  const { data: now, error: e0 } = await supabase.from('players').select('pro_until').eq('id', player.id).single();
  if (e0) throw e0;
  const from = isPro(now) ? new Date(now.pro_until) : new Date();
  const until = days > 0 ? new Date(from.getTime() + days * 864e5).toISOString() : null;
  const { data, error } = await supabase.from('players').update({ pro_until: until }).eq('id', player.id).select('*').single();
  if (error) throw error;
  return data;
};

const findByUsername = async (username) => {
  const { data, error } = await supabase.from('players').select('*').ilike('username', String(username).replace(/^@/, '')).maybeSingle();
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

module.exports = { ANON_IDS,
  ensurePlayer, getPlayer, getPlayers, byTelegram, publicPlayer, topPlayers, applyRating, fullName,
  isPro, hasPro, isMax, canPrep, tierOfPlayer, isStudent, refreshStudents, grantPro, findByUsername, refreshPodium, medalOf
};
