const crypto = require('crypto');

/**
 * LIVO tariflari: bepul → Pro → Max. Bu fayl faqat sof hisob-kitob (bazaga tegmaydi),
 * shuning uchun maktab, Play va ustoz sayti bir xil qoidadan foydalanadi.
 *
 *  Pro — haqiqiy (ustoz tasdiqlagan) o'quvchiga o'zi beriladi; tashqaridagi odam
 *        ustozdan pullik kun oladi (students.premium_until). Video darslar + cheksiz masala.
 *  Max — Pro + Play'dagi "Musobaqa repertuari". Do'st olib kelgan o'quvchiga 30 kundan,
 *        jami 90 kungacha (students.max_until). Ega va adminlar doim Max.
 *
 *  students.tier — ustoz qo'lda qo'yadigan DOIMIY daraja ('free' | 'pro' | 'max').
 *  'free' bo'lsa daraja sanalardan va o'quvchi holatidan hisoblanadi (eski ma'lumot shunday ishlaydi).
 */

const MAX_PER_FRIEND_DAYS = 30; // bitta haqiqiy do'st uchun
const MAX_CAP_DAYS = 90;        // taklif orqali jami olinadigan Max kunlari chegarasi
const TIERS = ['free', 'pro', 'max'];
const DAY = 864e5;

const active = (d, now) => !!d && new Date(d).getTime() > now;
// Eski yozuvlarda status ustuni bo'lmasa — tasdiqlangan deb olinadi (school.isApproved bilan bir xil)
const approved = (s) => (s?.status || 'approved') === 'approved';

/**
 * O'quvchining amaldagi darajasi.
 * Qaytaradi: { tier: 'free'|'pro'|'max', pro, max, proUntil, maxUntil, forever, via }
 */
const tierOf = (s, now = Date.now()) => {
  const out = { tier: 'free', pro: false, max: false, proUntil: null, maxUntil: null, forever: false, via: null };
  if (!s) return out;
  // Ega, admin va xodimlar — doim Max
  if (s.staff) return { ...out, tier: 'max', pro: true, max: true, forever: true, via: 'staff' };

  const maxUntilActive = active(s.max_until, now);
  const proUntilActive = active(s.premium_until, now);
  if (maxUntilActive) out.maxUntil = s.max_until;
  if (proUntilActive) out.proUntil = s.premium_until;

  if (s.tier === 'max') return { ...out, tier: 'max', pro: true, max: true, forever: true, via: 'manual' };
  if (maxUntilActive) return { ...out, tier: 'max', pro: true, max: true, via: 'referral' };

  if (s.tier === 'pro') return { ...out, tier: 'pro', pro: true, forever: true, via: 'manual' };
  if (proUntilActive) return { ...out, tier: 'pro', pro: true, via: 'paid' };
  if (approved(s)) return { ...out, tier: 'pro', pro: true, forever: true, via: 'student' };
  return out;
};

const isPro = (s, now) => tierOf(s, now).pro;
const isMax = (s, now) => tierOf(s, now).max;

const LABELS = { free: 'Bepul', pro: 'Pro', max: 'Max' };
const label = (s, now) => LABELS[tierOf(s, now).tier];

// ---------------- Taklif qoidalari ----------------

/**
 * Do'st uchun nechta Max kuni beriladi.
 * earnedDays — shu o'quvchi taklif orqali allaqachon olgan kunlar jami.
 * Jami MAX_CAP_DAYS dan oshmaydi: 0, 30, 60 → 30 kun; 90 va undan keyin → 0.
 */
const referralReward = (earnedDays = 0) => {
  const left = MAX_CAP_DAYS - Math.max(0, Number(earnedDays) || 0);
  return Math.max(0, Math.min(MAX_PER_FRIEND_DAYS, left));
};

/**
 * Taklif faqat ikki shart bajarilsa hisoblanadi: do'st diagnostika darsiga KELGAN
 * va birinchi oyni TO'LAGAN. Faqat ro'yxatdan o'tish yetmaydi.
 */
const referralCounts = ({ diagnostic, paid } = {}) => diagnostic === true && paid === true;

// Max muddati tugamagan bo'lsa — ustiga qo'shiladi, tugagan bo'lsa — hozirdan boshlanadi
const extendMax = (currentMaxUntil, days, now = Date.now()) => {
  const from = active(currentMaxUntil, now) ? new Date(currentMaxUntil).getTime() : now;
  return new Date(from + days * DAY).toISOString();
};

// Taklif holati bo'yicha jami olingan kunlar (faqat tasdiqlanganlar)
const earnedDays = (refs) => (refs || []).filter((r) => r.status === 'confirmed').reduce((n, r) => n + (Number(r.reward_days) || 0), 0);

// ---------------- Taklif havolasi kodi (jadvalsiz, imzoli) ----------------
// t.me/bot?start=r<kod>. Telegram start parametri 64 belgigacha; bu 33 belgi.
const SECRET = () => process.env.JWT_SECRET || process.env.BOT_TOKEN || 'livo-referral';
const sig = (id) => crypto.createHmac('sha256', SECRET()).update('ref:' + id).digest('base64url').slice(0, 10);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const refCode = (studentId) => {
  if (!UUID.test(String(studentId || ''))) throw new Error("O'quvchi ID noto'g'ri");
  return 'r' + Buffer.from(studentId.replace(/-/g, ''), 'hex').toString('base64url') + sig(studentId.toLowerCase());
};
const readRefCode = (code) => {
  if (!/^r[A-Za-z0-9_-]{32}$/.test(String(code || ''))) return null;
  const hex = Buffer.from(code.slice(1, 23), 'base64url').toString('hex');
  if (hex.length !== 32) return null;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const a = Buffer.from(code.slice(23)); const b = Buffer.from(sig(id));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
};

module.exports = {
  MAX_PER_FRIEND_DAYS, MAX_CAP_DAYS, TIERS, LABELS,
  tierOf, isPro, isMax, label,
  referralReward, referralCounts, extendMax, earnedDays,
  refCode, readRefCode
};
