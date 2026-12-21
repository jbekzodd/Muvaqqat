const { supabase } = require('../config/database');
const { normalizePhone } = require('../utils/validators');

/**
 * Xodimlar va ruxsatlar.
 *  owner   — ega: hamma narsa, xodim va ruxsatlarni belgilaydi
 *  admin   — ega bergan ruxsatlar bilan
 *  teacher — ustoz: o'z guruhlari + ega bergan ruxsatlar
 *  staff   — qo'shimcha xodim: faqat berilgan ruxsatlar
 */

const PERMISSIONS = {
  students: "O'quvchilarni qo'shish va tahrirlash",
  groups: 'Barcha guruhlar va jadval',
  lessons: 'Bir martalik darslar',
  videos: 'Video darslar',
  homework: 'Uy vazifasi berish',
  attendance: 'Davomat',
  messages: "O'quvchilarga xabar yuborish",
  premium: 'Pro / Max berish',
  stats: 'Statistika va hisobotlar',
  staff: 'Xodimlar va ruxsatlar'
};

const ROLES = { owner: 'Ega', admin: 'Admin', teacher: 'Ustoz', staff: 'Xodim' };

// Yangi xodim qo'shilganda taklif qilinadigan ruxsatlar (ega o'zgartira oladi)
const ROLE_DEFAULTS = {
  admin: ['students', 'groups', 'lessons', 'videos', 'homework', 'attendance', 'messages', 'premium', 'stats'],
  teacher: ['videos', 'homework', 'attendance', 'messages'],
  staff: ['students']
};

const fail = (message, status = 400) => { const e = new Error(message); e.status = status; e.expose = true; throw e; };

const can = (s, perm) => !!s && s.active && (s.role === 'owner' || (s.permissions || []).includes(perm));

const byTelegramId = async (tgId) => {
  if (!tgId) return null;
  const { data, error } = await supabase.from('staff').select('*').eq('telegram_id', tgId).eq('active', true).maybeSingle();
  if (error) throw error;
  return data;
};

const byId = async (id) => {
  const { data, error } = await supabase.from('staff').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};

const owner = async () => {
  const { data } = await supabase.from('staff').select('*').eq('role', 'owner').order('created_at').limit(1).maybeSingle();
  return data;
};

const list = async () => {
  const { data, error } = await supabase.from('staff').select('*').order('created_at');
  if (error) throw error;
  return data;
};

const clean = (body, isOwnerRow) => {
  const out = {};
  if (body.name !== undefined) {
    if (String(body.name).trim().length < 2) fail("Ismni yozing.");
    out.name = String(body.name).trim().slice(0, 64);
  }
  if (body.phone !== undefined) {
    if (body.phone === '' || body.phone === null) out.phone = null;
    else {
      const p = normalizePhone(body.phone);
      if (!p) fail("Telefon raqamni to'liq yozing, masalan: +998 90 123 45 67");
      out.phone = p;
    }
  }
  if (!isOwnerRow) {
    if (body.role !== undefined) {
      if (!['admin', 'teacher', 'staff'].includes(body.role)) fail("Noto'g'ri lavozim.");
      out.role = body.role;
    }
    if (body.permissions !== undefined) {
      out.permissions = (Array.isArray(body.permissions) ? body.permissions : []).filter((p) => PERMISSIONS[p]);
    }
    if (body.active !== undefined) out.active = !!body.active;
  }
  return out;
};

const create = async (body) => {
  const row = clean({ role: 'teacher', ...body });
  if (!row.phone) fail("Telefon raqam majburiy — xodim botda shu raqam bilan ulanadi.");
  if (body.permissions === undefined) row.permissions = ROLE_DEFAULTS[row.role] || [];
  const { data, error } = await supabase.from('staff').insert(row).select('*').single();
  if (error) {
    if (error.code === '23505') fail("Bu raqam bilan xodim allaqachon bor.", 409);
    throw error;
  }
  return data;
};

const update = async (id, body) => {
  const s = await byId(id);
  if (!s) fail('Xodim topilmadi.', 404);
  const row = clean(body, s.role === 'owner');
  if (body.unlink === true && s.role !== 'owner') row.telegram_id = null;
  const { data, error } = await supabase.from('staff').update(row).eq('id', id).select('*').single();
  if (error) {
    if (error.code === '23505') fail("Bu raqam boshqa xodimda bor.", 409);
    throw error;
  }
  return data;
};

const remove = async (id) => {
  const s = await byId(id);
  if (!s) fail('Xodim topilmadi.', 404);
  if (s.role === 'owner') fail("Egani o'chirib bo'lmaydi.");
  const { error } = await supabase.from('staff').delete().eq('id', id);
  if (error) throw error;
};

// Xodim botda raqamini yuborganda — telefon bo'yicha ulanadi
const linkByPhone = async (phone, tgId) => {
  const { data } = await supabase.from('staff').select('*').eq('phone', phone).eq('active', true).maybeSingle();
  if (!data) {
    // Xodim (masalan, ega) Telegram orqali allaqachon ulangan, lekin raqami yozilmagan bo'lsa —
    // o'z raqamini yuborganda shu raqamni saqlaymiz, keyin saytga raqam bilan ham kira oladi
    const mine = await byTelegramId(tgId);
    if (mine && !mine.phone) {
      const { data: upd, error } = await supabase.from('staff').update({ phone }).eq('id', mine.id).select('*').single();
      if (error) throw error;
      return upd;
    }
    return null;
  }
  if (data.telegram_id && Number(data.telegram_id) !== Number(tgId)) fail("Bu raqam boshqa Telegram akkauntga ulangan. Egaga murojaat qiling.");
  const { data: upd, error } = await supabase.from('staff').update({ telegram_id: tgId }).eq('id', data.id).select('*').single();
  if (error) throw error;
  return upd;
};

const publicStaff = (s) => s && ({
  id: s.id, name: s.name, phone: s.phone, role: s.role, roleName: ROLES[s.role], permissions: s.role === 'owner' ? Object.keys(PERMISSIONS) : s.permissions,
  linked: !!s.telegram_id, active: s.active
});

// Ilovadagi shaxsiy sozlamalar (Lichess, Chess.com, daraja) — staff.profile ustunida.
// Ustun hali qo'shilmagan bo'lsa, jim o'tadi (sozlama faqat xotirada qoladi).
const saveProfile = async (id, patch) => {
  if (!id || !patch) return null;
  try {
    const s = await byId(id);
    if (!s || !('profile' in s)) return null;
    const profile = { ...(s.profile || {}), ...patch };
    const { error } = await supabase.from('staff').update({ profile }).eq('id', id);
    if (error) throw error;
    return profile;
  } catch (e) {
    require('../utils/logger').warn(`Xodim profili saqlanmadi: ${e.message}`);
    return null;
  }
};

module.exports = { saveProfile, PERMISSIONS, ROLES, ROLE_DEFAULTS, can, byTelegramId, byId, owner, list, create, update, remove, linkByPhone, publicStaff };
