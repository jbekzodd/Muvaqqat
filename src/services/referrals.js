const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const T = require('./tiers');

/**
 * "Do'st taklif qilish": o'quvchi o'z havolasini beradi, do'st botda ro'yxatdan o'tganda
 * taklif "registered" bo'lib yoziladi. Max kunlari FAQAT ustoz tasdiqlaganda beriladi:
 * do'st diagnostika darsiga kelgan va birinchi oyni to'lagan bo'lishi kerak.
 * Jadval: supabase/tiers-v1.sql (qo'llanmaguncha hamma narsa jim o'tkazib yuboriladi).
 */

const missingSchema = (e) => !!e && (['42P01', '42703', 'PGRST205', 'PGRST204'].includes(e.code)
  || /does not exist|Could not find the (table|'.*' column)/i.test(e.message || ''));
const fail = (message, status = 400) => { const e = new Error(message); e.status = status; e.expose = true; throw e; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const date = (d) => new Date(d).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' });
const tg = () => require('../bot').bot.telegram;

// Do'st ro'yxatdan o'tganda (bot): taklif yoziladi. Xato bo'lsa ro'yxatdan o'tishni to'xtatmaydi.
const register = async (inviterId, friend) => {
  try {
    if (!inviterId || !friend?.id || inviterId === friend.id) return null;
    const { data: inviter } = await supabase.from('students').select('*').eq('id', inviterId).maybeSingle();
    if (!inviter || (inviter.status || 'approved') !== 'approved') return null;
    const { data, error } = await supabase.from('referrals')
      .insert({ inviter_id: inviterId, friend_id: friend.id, status: 'registered' }).select('*').single();
    if (error) {
      if (missingSchema(error)) { logger.warn('Taklif: jadval hali yaratilmagan (tiers-v1.sql)'); return null; }
      if (error.code === '23505') return null; // bu do'st allaqachon taklif qilingan
      throw error;
    }
    if (inviter.telegram_id) {
      tg().sendMessage(inviter.telegram_id,
        `🎉 Do'stingiz <b>${esc(friend.name)}</b> LIVO'da ro'yxatdan o'tdi.\n\nU diagnostika darsiga kelib, birinchi oyni to'lagach, ustoz sizga <b>+${T.MAX_PER_FRIEND_DAYS} kun Max</b> beradi.`,
        { parse_mode: 'HTML' }).catch(() => {});
    }
    return data;
  } catch (e) {
    logger.warn(`Taklif yozilmadi: ${e.message}`);
    return null;
  }
};

const namesOf = async (ids) => {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const { data } = await supabase.from('students').select('id, name').in('id', list);
  return new Map((data || []).map((s) => [s.id, s.name]));
};

const view = (r, names) => ({
  id: r.id, status: r.status,
  inviterId: r.inviter_id, inviter: names.get(r.inviter_id) || '—',
  friendId: r.friend_id, friend: names.get(r.friend_id) || '—',
  diagnosticAt: r.diagnostic_at || null, paidAt: r.paid_at || null,
  confirmedAt: r.confirmed_at || null, rewardDays: r.reward_days || 0, createdAt: r.created_at
});

// Ustoz sayti uchun: hamma takliflar (yangilari tepada). null — jadval hali yo'q.
const listAll = async () => {
  const { data, error } = await supabase.from('referrals').select('*').order('created_at', { ascending: false }).limit(300);
  if (error) { if (missingSchema(error)) return null; throw error; }
  const names = await namesOf((data || []).flatMap((r) => [r.inviter_id, r.friend_id]));
  return (data || []).map((r) => view(r, names));
};

// O'quvchi ilovasi uchun: o'zim taklif qilganlar va jami olingan kun
const mine = async (studentId) => {
  const base = { perFriend: T.MAX_PER_FRIEND_DAYS, cap: T.MAX_CAP_DAYS, earned: 0, friends: [], ready: true };
  if (!studentId) return { ...base, ready: false };
  const { data, error } = await supabase.from('referrals').select('*').eq('inviter_id', studentId).order('created_at', { ascending: false });
  if (error) { if (missingSchema(error)) return { ...base, ready: false }; throw error; }
  const names = await namesOf((data || []).map((r) => r.friend_id));
  return {
    ...base, earned: T.earnedDays(data),
    friends: (data || []).map((r) => ({ name: names.get(r.friend_id) || '—', status: r.status, rewardDays: r.reward_days || 0, at: r.created_at }))
  };
};

/**
 * Ustoz tasdiqlaydi. Ikkala shart (diagnostika + birinchi oy to'lovi) aniq belgilangan bo'lishi shart.
 * Max kunlari taklif qilgan o'quvchiga qo'shiladi; jami 90 kundan oshmaydi.
 */
const confirm = async (id, { diagnostic, paid }, staffId = null) => {
  if (!T.referralCounts({ diagnostic, paid })) fail("Taklif hisoblanishi uchun do'st diagnostika darsiga kelgan va birinchi oyni to'lagan bo'lishi kerak.");
  const { data: ref, error } = await supabase.from('referrals').select('*').eq('id', id).maybeSingle();
  if (error) { if (missingSchema(error)) fail('Takliflar jadvali hali yaratilmagan.', 409); throw error; }
  if (!ref) fail('Taklif topilmadi.', 404);
  if (ref.status === 'confirmed') fail('Bu taklif allaqachon tasdiqlangan.', 409);

  const { data: inviter } = await supabase.from('students').select('*').eq('id', ref.inviter_id).maybeSingle();
  if (!inviter) fail("Taklif qilgan o'quvchi topilmadi.", 404);
  const { data: all } = await supabase.from('referrals').select('status, reward_days').eq('inviter_id', ref.inviter_id);
  const reward = T.referralReward(T.earnedDays(all));

  const now = new Date().toISOString();
  // Faqat hali tasdiqlanmagan bo'lsa yangilanadi (ikki marta bosilsa qayta kun qo'shilmaydi)
  const { data: upd, error: e2 } = await supabase.from('referrals')
    .update({ status: 'confirmed', diagnostic_at: now, paid_at: now, confirmed_at: now, confirmed_by: staffId, reward_days: reward })
    .eq('id', ref.id).neq('status', 'confirmed').select('id');
  if (e2) throw e2;
  if (!upd?.length) fail('Bu taklif allaqachon tasdiqlangan.', 409);

  let maxUntil = inviter.max_until || null;
  if (reward > 0) {
    maxUntil = T.extendMax(inviter.max_until, reward);
    const { error: e3 } = await supabase.from('students').update({ max_until: maxUntil }).eq('id', inviter.id);
    if (e3) throw e3;
  }
  logger.info(`Taklif tasdiqlandi: ${inviter.name} +${reward} kun Max`);
  if (inviter.telegram_id) {
    const text = reward > 0
      ? `🏆 Do'stingiz LIVO'ga keldi — rahmat!\n\nSizga <b>+${reward} kun Max</b> berildi: <b>${date(maxUntil)}</b> gacha.`
      : `🏆 Do'stingiz LIVO'ga keldi — rahmat!\n\nSiz taklif orqali Max'ning ${T.MAX_CAP_DAYS} kunlik chegarasiga yetgansiz, shuning uchun yangi kun qo'shilmadi.`;
    tg().sendMessage(inviter.telegram_id, text, { parse_mode: 'HTML' }).catch(() => {});
  }
  return { rewardDays: reward, maxUntil, capReached: reward < T.MAX_PER_FRIEND_DAYS };
};

// Do'st kelmadi yoki to'lamadi — taklif rad etiladi (kun berilmaydi)
const reject = async (id) => {
  const { data, error } = await supabase.from('referrals').update({ status: 'rejected' }).eq('id', id).eq('status', 'registered').select('id');
  if (error) { if (missingSchema(error)) fail('Takliflar jadvali hali yaratilmagan.', 409); throw error; }
  if (!data?.length) fail('Taklif topilmadi yoki allaqachon hal qilingan.', 404);
  return { ok: true };
};

// ---------------- Bot: /start r<kod> orqali kelganlar ----------------
// Do'st avval /start bosadi, telefon raqamini keyin yuboradi — oradagi vaqt uchun xotirada saqlanadi.
const PENDING_TTL = 3 * 864e5;
const pending = new Map(); // telegramId -> { inviterId, at }
const remember = (telegramId, inviterId) => {
  pending.set(Number(telegramId), { inviterId, at: Date.now() });
  if (pending.size > 5000) pending.delete(pending.keys().next().value);
};
const take = (telegramId) => {
  const p = pending.get(Number(telegramId));
  pending.delete(Number(telegramId));
  return p && Date.now() - p.at < PENDING_TTL ? p.inviterId : null;
};

// Do'st ro'yxatdan o'tdi: agar taklif havolasi orqali kelgan bo'lsa — taklif yoziladi
const claim = async (telegramId, student) => {
  const inviterId = take(telegramId);
  return inviterId ? register(inviterId, student) : null;
};

module.exports = { register, claim, listAll, mine, confirm, reject, remember, take, missingSchema };
