const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/validators');

const Student = require('../models/Student');
const Lesson = require('../models/Lesson');
const Homework = require('../models/Homework');
const school = require('../services/school');
const tiers = require('../services/tiers');
const referrals = require('../services/referrals');
const staffSvc = require('../services/staff');
const G = require('../services/groups');
const Msg = require('../services/messages');
const { supabase } = require('../config/database');

/**
 * Ustoz sayti uchun API (/api/admin/...).
 * Parol yo'q: saytda "kod olish" bosilganda bot ustozning Telegram'iga
 * 6 xonali kod yuboradi, shu kod bilan kiriladi.
 */

const router = express.Router();

// JWT_SECRET'ni Render o'zi yaratadi; kompyuterda bo'lmasa — vaqtinchalik
const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const CODE_TTL = 5 * 60 * 1000;
const RESEND_AFTER = 60 * 1000;
const MAX_TRIES = 5;
const MAX_CODES_PER_HOUR = 5; // bir xodimga soatiga ko'pi bilan 5 ta kod (taxmin qilish va spamdan himoya)

// Har bir xodimning faol kodi: staffId -> { code, expires, sentAt, tries }
const codes = new Map();
// Oxirgi bir soatda yuborilgan kodlar vaqti: staffId -> [vaqt, ...]
const sentLog = new Map();
const recentSends = (id) => (sentLog.get(id) || []).filter((t) => Date.now() - t < 60 * 60 * 1000);

// Bot server ishga tushgandan keyin kerak bo'ladi — shuning uchun kech yuklaymiz
const bot = () => require('../bot').bot;
const getTeacher = () => require('../bot/handlers/manageHandler').getTeacher();

const fail = (res, status, message) => res.status(status).json({ success: false, message });

// =====================================================
// KIRISH: telefon raqam (bo'sh bo'lsa — ega) -> kod Telegram'ga
// =====================================================

const findForLogin = async (phoneRaw) => {
  if (!phoneRaw) return staffSvc.owner();
  const phone = normalizePhone(phoneRaw);
  if (!phone) return null;
  const { data } = await supabase.from('staff').select('*').eq('phone', phone).eq('active', true).maybeSingle();
  return data;
};

router.post('/login/code', async (req, res) => {
  const s = await findForLogin(req.body?.phone);
  if (!s) return fail(res, 404, "Bu raqam saytda hali yozilmagan. Ega bo'lsangiz, raqam joyini bo'sh qoldirib \"Ega sifatida kirish\"ni bosing. Xodim bo'lsangiz, egaga murojaat qiling.");
  if (!s.telegram_id) return fail(res, 400, "Avval maktab botida /start bosib, telefon raqamingizni yuboring — kod o'sha yerga keladi.");
  const prev = codes.get(s.id);
  if (prev && Date.now() - prev.sentAt < RESEND_AFTER) {
    return fail(res, 429, "Kod yaqinda yuborildi. 1 daqiqadan so'ng qayta urinib ko'ring.");
  }
  const sends = recentSends(s.id);
  if (sends.length >= MAX_CODES_PER_HOUR) {
    return fail(res, 429, "Bir soatda juda ko'p kod so'raldi. Birozdan keyin qayta urinib ko'ring.");
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await bot().telegram.sendMessage(s.telegram_id,
    `🔐 Saytga kirish kodi: <code>${code}</code>\n\n5 daqiqa amal qiladi. Agar siz so'ramagan bo'lsangiz — e'tibor bermang.`,
    { parse_mode: 'HTML' });
  codes.set(s.id, { code, expires: Date.now() + CODE_TTL, sentAt: Date.now(), tries: 0 });
  sentLog.set(s.id, [...sends, Date.now()]);
  logger.info(`Saytga kirish kodi yuborildi: ${s.name}`);
  res.json({ success: true });
});

router.post('/login', async (req, res) => {
  const s = await findForLogin(req.body?.phone);
  const entry = s && codes.get(s.id);
  const code = String(req.body?.code || '').trim();
  if (!entry || Date.now() > entry.expires) return fail(res, 401, "Kod eskirgan. Yangi kod so'rang.");
  if (code !== entry.code) {
    entry.tries += 1;
    if (entry.tries >= MAX_TRIES) codes.delete(s.id);
    return fail(res, 401, "Kod noto'g'ri.");
  }
  codes.delete(s.id);
  const token = jwt.sign({ sid: s.id }, SECRET, { expiresIn: '30d' });
  res.json({ success: true, token });
});

// Qolgan hamma yo'llar faqat kirgan xodim uchun; ruxsatlar har so'rovda bazadan olinadi
router.use(async (req, res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let sid = null;
  try { sid = jwt.verify(token, SECRET).sid; } catch (_) { /* yaroqsiz yoki eskirgan */ }
  if (!sid) return fail(res, 401, 'Qayta kiring.');
  const s = await staffSvc.byId(sid);
  if (!s || !s.active) return fail(res, 401, 'Qayta kiring.');
  req.staff = s;
  next();
});

// Ruxsat tekshiruvi: bittasi bo'lsa yetadi
const need = (...perms) => (req, res, next) =>
  (perms.some((p) => staffSvc.can(req.staff, p)) ? next() : fail(res, 403, "Bu amal uchun ruxsatingiz yo'q."));

// Owner Panel — faqat ega (rol serverda tekshiriladi)
router.use('/owner', require('./owner'));

// Jonli dars xonasi: ochish, taklif yuborish, yopish (ustozlar)
router.use('/class', require('./classroom'));

// Ota-onaga haftalik hisobot: havola, ulanganlar, namuna (ustozlar)
router.use('/parents', require('./parents'));

// LIVO Chess Play: g'irrom shubhasi bo'lgan o'yinchilar (faqat ega va admin)
router.use('/girrom', require('../play/tahlil/adminRoutes'));

router.get('/me', (req, res) => {
  res.json({ success: true, me: staffSvc.publicStaff(req.staff), permissions: staffSvc.PERMISSIONS, roles: staffSvc.ROLES });
});

// =====================================================
// UMUMIY MA'LUMOT
// =====================================================

router.get('/summary', async (req, res) => {
  const [students, lessons, hws] = await Promise.all([
    Student.findAll(), Lesson.findUpcoming(), Homework.findAll()
  ]);
  let botUsername = bot().botInfo?.username;
  if (!botUsername) {
    botUsername = await bot().telegram.getMe().then((u) => u.username).catch(() => null);
  }
  res.json({
    success: true,
    botUsername,
    students: students.length,
    linked: students.filter((s) => s.telegram_id).length,
    pending: students.filter((s) => s.status === 'pending').length,
    upcomingLessons: lessons.length,
    openHomework: hws.filter((h) => h.status !== 'completed').length
  });
});

// =====================================================
// O'QUVCHILAR
// =====================================================

// Daraja ustozga: amaldagi (tier) va qo'lda qo'yilgani (manualTier)
const tierFields = (s) => {
  const t = tiers.tierOf(s);
  return { tier: t.tier, tierLabel: tiers.LABELS[t.tier], tierVia: t.via, pro: t.pro, max: t.max, maxUntil: t.maxUntil, manualTier: s.tier || 'free' };
};

const publicStudent = (s, extra = {}) => ({
  id: s.id,
  name: s.name,
  phone: s.phone,
  status: s.status || 'approved',
  linked: !!s.telegram_id,
  rating: s.current_rating || 0,
  lichess: s.lichess_id,
  premiumUntil: s.premium_until,
  premium: school.isPremium(s), // pullik Pro kunlari bor
  ...tierFields(s),
  puzzleRating: s.puzzle_rating,
  coins: s.coins,
  puzzlesSolved: s.puzzles_solved || 0,
  streak: s.streak || 0,
  lastActive: s.last_active_day || null,
  openChapters: Array.isArray(s.open_chapters) ? s.open_chapters : ['b1'],
  createdAt: s.created_at,
  ...extra
});

// Har bir o'quvchi bo'yicha uy vazifasi va davomat hisoblari
const studentStats = async () => {
  const [hw, att] = await Promise.all([
    supabase.from('homeworks').select('student_id,status'),
    supabase.from('attendance').select('student_id,is_present')
  ]);
  if (hw.error) throw hw.error;
  if (att.error) throw att.error;
  const by = {};
  const get = (id) => (by[id] ||= { hwTotal: 0, hwDone: 0, attTotal: 0, attPresent: 0 });
  for (const h of hw.data || []) { const x = get(h.student_id); x.hwTotal += 1; if (h.status === 'completed') x.hwDone += 1; }
  for (const a of att.data || []) { const x = get(a.student_id); x.attTotal += 1; if (a.is_present) x.attPresent += 1; }
  return by;
};

// Supabase "unique" xatosi — raqam boshqa o'quvchida bor
const isDuplicate = (e) => e?.code === '23505';

const readForm = (body = {}) => {
  const name = String(body.name || '').trim();
  if (name.length < 2) return { error: "Ism kamida 2 ta harf bo'lsin." };
  const phone = normalizePhone(body.phone);
  if (!phone) return { error: "Telefon raqamni to'liq yozing, masalan: +998 90 123 45 67" };
  return { name, phone };
};

// Ro'yxatni hamma xodim ko'radi (video, vazifa yuborishda ism tanlash uchun),
// lekin telefon raqamlarni faqat "O'quvchilar" ruxsati borlar ko'radi.
router.get('/students', async (req, res) => {
  const [students, stats] = await Promise.all([Student.findAll(), studentStats()]);
  const tests = await require('../services/organish').forStudents(students.map((s) => s.id)).catch((e) => { logger.warn(`O'rganish natijalari: ${e.message}`); return { ready: false, by: new Map() }; });
  const showPhone = staffSvc.can(req.staff, 'students');
  res.json({
    success: true,
    testsReady: tests.ready,
    students: students.map((s) => {
      const row = publicStudent(s, stats[s.id] || { hwTotal: 0, hwDone: 0, attTotal: 0, attPresent: 0 });
      if (!showPhone) row.phone = null;
      row.tests = tests.by.get(s.id) || {};
      return row;
    })
  });
});

// Yangi o'quvchini tasdiqlash / rad etish
router.post('/students/:id/status', need('students'), async (req, res) => {
  const status = req.body?.status;
  if (!['approved', 'rejected', 'pending'].includes(status)) return fail(res, 400, "Holat noto'g'ri.");
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  const student = await Student.update(existing.id, { status });
  if (status === 'approved' && existing.status !== 'approved' && student.telegram_id) {
    bot().telegram.sendMessage(student.telegram_id,
      `🎉 <b>Ustoz sizni tasdiqladi!</b>\n\nEndi darslar, masalalar va uy vazifalari ochiq. Menyu uchun /start bosing.`,
      { parse_mode: 'HTML' }).catch(() => {});
  }
  logger.info(`Saytdan o'quvchi holati: ${student.name} → ${status}`);
  res.json({ success: true, student: publicStudent(student) });
});

router.post('/students', need('students'), async (req, res) => {
  const form = readForm(req.body);
  if (form.error) return fail(res, 400, form.error);
  const teacher = await getTeacher();
  if (!teacher) return fail(res, 400, 'Avval Telegram botda /start bosing.');
  try {
    const student = await Student.create({ name: form.name, phone: form.phone, teacherId: teacher.id });
    logger.info(`Saytdan o'quvchi qo'shildi: ${student.name}`);
    res.status(201).json({ success: true, student: publicStudent(student) });
  } catch (e) {
    if (isDuplicate(e)) return fail(res, 409, "Bu raqam bilan o'quvchi allaqachon bor.");
    throw e;
  }
});

router.patch('/students/:id', need('students'), async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  const form = readForm(req.body);
  if (form.error) return fail(res, 400, form.error);
  const updates = { name: form.name, phone: form.phone };
  // "Botdan uzish" — o'quvchi boshqa Telegram akkauntdan qayta ulanishi uchun
  if (req.body.unlink === true) updates.telegramId = null;
  try {
    const student = await Student.update(existing.id, updates);
    res.json({ success: true, student: publicStudent(student) });
  } catch (e) {
    if (isDuplicate(e)) return fail(res, 409, "Bu raqam boshqa o'quvchida bor.");
    throw e;
  }
});

// O'rganish: o'quvchiga ochiq bosqichlar (["b1","b2"])
router.post('/students/:id/chapters', need('students'), async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  const list = Array.isArray(req.body?.chapters) ? req.body.chapters.map(String) : null;
  if (!list || list.some((c) => !/^b\d{1,2}$/.test(c))) return fail(res, 400, "Bosqich raqamlarini to'g'ri kiriting.");
  const chapters = [...new Set(list)].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const { data, error } = await supabase.from('students').update({ open_chapters: chapters }).eq('id', existing.id).select('*').single();
  if (error) throw error;
  if (data.telegram_id && chapters.some((c) => !(existing.open_chapters || ['b1']).includes(c))) {
    require('../bot').bot.telegram.sendMessage(data.telegram_id,
      `📚 Ustoz sizga yangi bosqich ochdi. Ilovadagi O'rganish bo'limida ko'ring.`).catch(() => {});
  }
  res.json({ success: true, student: publicStudent(data) });
});

// Pro: tashqaridagilarga pullik kun bilan beriladi (0 — o'chirish). Haqiqiy o'quvchi uchun Pro o'zi bor.
router.post('/students/:id/premium', need('premium'), async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  const days = Number(req.body?.days);
  if (!Number.isFinite(days) || days < 0 || days > 3650) return fail(res, 400, "Kun sonini to'g'ri kiriting.");
  // Muddat tugamagan bo'lsa — ustiga qo'shiladi
  const from = school.isPremium(existing) ? new Date(existing.premium_until) : new Date();
  const until = days === 0 ? null : new Date(from.getTime() + days * 864e5).toISOString();
  const { data, error } = await supabase.from('students').update({ premium_until: until }).eq('id', existing.id).select('*').single();
  if (error) throw error;
  if (until && data.telegram_id) {
    require('../bot').bot.telegram.sendMessage(data.telegram_id,
      `⭐ Sizga LIVO Pro berildi — ${new Date(until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' })} gacha.\nBarcha video darslar va cheksiz masalalar ochiq.`).catch(() => {});
  }
  res.json({ success: true, student: publicStudent(data) });
});

// Doimiy daraja qo'lda: 'free' (hisoblanadi) | 'pro' | 'max'
router.post('/students/:id/tier', need('premium'), async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  const tier = String(req.body?.tier || '');
  if (!tiers.TIERS.includes(tier)) return fail(res, 400, "Daraja: free, pro yoki max.");
  const { data, error } = await supabase.from('students').update({ tier }).eq('id', existing.id).select('*').single();
  if (error) {
    if (referrals.missingSchema(error)) return fail(res, 409, 'Daraja ustuni hali yaratilmagan (tiers-v1.sql).');
    throw error;
  }
  logger.info(`Daraja: ${data.name} -> ${tier} (${req.staff?.name || '?'})`);
  res.json({ success: true, student: publicStudent(data) });
});

// =====================================================
// DO'ST TAKLIFLARI: ustoz tekshirib, Max kunlarini beradi
// =====================================================

router.get('/referrals', need('premium'), async (req, res) => {
  const list = await referrals.listAll();
  res.json({ success: true, ready: list !== null, referrals: list || [], perFriend: tiers.MAX_PER_FRIEND_DAYS, cap: tiers.MAX_CAP_DAYS });
});

// Faqat diagnostika darsiga kelgan va birinchi oyni to'lagan do'st hisoblanadi (ikkalasi ham true bo'lishi shart)
router.post('/referrals/:id/confirm', need('premium'), async (req, res) => {
  const r = await referrals.confirm(String(req.params.id).slice(0, 40),
    { diagnostic: req.body?.diagnostic === true, paid: req.body?.paid === true }, req.staff?.id || null);
  res.json({ success: true, ...r });
});

router.post('/referrals/:id/reject', need('premium'), async (req, res) => {
  await referrals.reject(String(req.params.id).slice(0, 40));
  res.json({ success: true });
});

router.delete('/students/:id', need('students'), async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  await Student.delete(existing.id);
  logger.info(`Saytdan o'quvchi o'chirildi: ${existing.name}`);
  res.json({ success: true });
});

// =====================================================
// DARSLAR JADVALI
// =====================================================

router.get('/lessons', need('lessons'), async (req, res) => {
  const [upcoming, students] = await Promise.all([Lesson.findUpcoming(), Student.findAll()]);
  const names = Object.fromEntries(students.map((s) => [s.id, s.name]));
  res.json({
    success: true,
    lessons: upcoming.map((l) => ({
      id: l.id, title: l.title, scheduledTime: l.scheduledTime, durationMinutes: l.durationMinutes,
      meetingLink: l.meetingLink, students: l.studentIds.map((id) => ({ id, name: names[id] || '?' }))
    }))
  });
});

router.post('/lessons', need('lessons'), async (req, res) => {
  const b = req.body || {};
  const ids = Array.isArray(b.studentIds) ? b.studentIds.map(String) : [];
  const { lesson, sent } = await school.createLesson({
    title: b.title, scheduledTime: b.scheduledTime, durationMinutes: b.durationMinutes,
    meetingLink: b.meetingLink || null, studentIds: ids
  });
  res.status(201).json({ success: true, lesson, sent });
});

router.delete('/lessons/:id', need('lessons'), async (req, res) => {
  const { sent } = await school.cancelLesson(req.params.id);
  res.json({ success: true, sent });
});

// =====================================================
// VIDEO DARSLAR (videoni ustoz botga yuboradi, bu yerda sozlanadi)
// =====================================================

const adminVideo = ({ file_id, ...v }) => ({
  ...v, description: school.cleanDesc(v.description), topic: school.topicOf(v),
  kind: String(file_id || '').startsWith('yt:') ? 'yt' : 'tg', ...(String(file_id || '').startsWith('yt:') ? { yt: file_id.slice(3) } : {})
});

router.get('/videos', need('videos'), async (req, res) => {
  const list = await school.listVideos();
  res.json({ success: true, videos: list.map(adminVideo) });
});

// YouTube havolasi bilan video (O'rganish mavzusi uchun)
router.post('/videos/link', need('videos'), async (req, res) => {
  const v = await school.saveVideoLink(req.body || {});
  res.json({ success: true, video: adminVideo(v) });
});

router.patch('/videos/:id', need('videos'), async (req, res) => {
  if (!(await school.getVideo(req.params.id))) return fail(res, 404, 'Dars topilmadi.');
  res.json({ success: true, video: adminVideo(await school.updateVideo(req.params.id, req.body || {})) });
});

router.delete('/videos/:id', need('videos'), async (req, res) => {
  await school.deleteVideo(req.params.id);
  res.json({ success: true });
});

// Ustoz videoni o'zi ko'rib chiqishi uchun — botdagi chatiga yuboriladi
router.post('/videos/:id/preview', need('videos'), async (req, res) => {
  const v = await school.getVideo(req.params.id);
  const t = req.staff;
  if (!v || !t?.telegram_id) return fail(res, 404, 'Dars topilmadi.');
  if (String(v.file_id).startsWith('yt:')) return fail(res, 400, "Bu YouTube video: “Ko'rish” o'rniga havolani oching.");
  await bot().telegram.sendVideo(t.telegram_id, v.file_id, { caption: `👁 Ko'rib chiqish: ${v.title}`, protect_content: true });
  res.json({ success: true });
});

// =====================================================
// XODIMLAR VA RUXSATLAR
// =====================================================

router.get('/staff', need('staff', 'groups'), async (req, res) => {
  res.json({ success: true, staff: (await staffSvc.list()).map(staffSvc.publicStaff) });
});

router.post('/staff', need('staff'), async (req, res) => {
  const b = req.body || {};
  // "Xodimlar" ruxsatini faqat ega bera oladi
  if (req.staff.role !== 'owner' && (b.permissions || []).includes('staff')) return fail(res, 403, "Bu ruxsatni faqat ega bera oladi.");
  const s = await staffSvc.create(b);
  logger.info(`Xodim qo'shildi: ${s.name} (${s.role}) — ${req.staff.name}`);
  res.status(201).json({ success: true, staff: staffSvc.publicStaff(s) });
});

router.patch('/staff/:id', need('staff'), async (req, res) => {
  const target = await staffSvc.byId(req.params.id);
  if (!target) return fail(res, 404, 'Xodim topilmadi.');
  if (req.staff.role !== 'owner') {
    if (target.role === 'owner' || target.role === 'admin') return fail(res, 403, "Ega va adminlarni faqat ega o'zgartira oladi.");
    if ((req.body?.permissions || []).includes('staff') || req.body?.role === 'admin') return fail(res, 403, "Bu ruxsatni faqat ega bera oladi.");
  }
  const s = await staffSvc.update(req.params.id, req.body || {});
  res.json({ success: true, staff: staffSvc.publicStaff(s) });
});

router.delete('/staff/:id', need('staff'), async (req, res) => {
  const target = await staffSvc.byId(req.params.id);
  if (target && req.staff.role !== 'owner' && ['owner', 'admin'].includes(target.role)) return fail(res, 403, "Faqat ega o'chira oladi.");
  await staffSvc.remove(req.params.id);
  res.json({ success: true });
});

// =====================================================
// GURUHLAR VA JADVAL
// =====================================================

const canGroup = (s, g) => staffSvc.can(s, 'groups') || (g && g.teacher_id === s.id);

// Kitob mavzulari: guruh qayerda, "o'tildi", uyga vazifa natijalari (dars xonasisiz ham)
const D = require('../services/darsYoli');
router.get('/kitob', async (req, res) => res.json({ success: true, ...(await D.panel(req.staff, { groupId: req.query.groupId || null, fixed: true })) }));
router.post('/kitob/done', async (req, res) => res.json({ success: true, ...(await D.done(req.staff, req.body || {})) }));
router.post('/kitob/undo', async (req, res) => { await D.undo(req.staff, req.body || {}); res.json({ success: true }); });
router.get('/kitob/results', async (req, res) => res.json({ success: true, ...(await D.results(req.staff, req.query)) }));

router.get('/groups', async (req, res) => {
  const all = staffSvc.can(req.staff, 'groups');
  const list = await G.list({ teacherId: all ? null : req.staff.id });
  res.json({ success: true, groups: list.map((g) => ({ ...g, schedule: G.scheduleText(g) })), canEdit: all });
});

router.post('/groups', need('groups'), async (req, res) => {
  const g = await G.create(req.body || {});
  res.status(201).json({ success: true, group: g });
});

router.patch('/groups/:id', need('groups'), async (req, res) => {
  if (!(await G.get(req.params.id))) return fail(res, 404, 'Guruh topilmadi.');
  res.json({ success: true, group: await G.update(req.params.id, req.body || {}) });
});

router.delete('/groups/:id', need('groups'), async (req, res) => {
  await G.remove(req.params.id);
  res.json({ success: true });
});

// Davomat: oxirgi 30 kun
router.get('/groups/:id/attendance', async (req, res) => {
  const g = await G.get(req.params.id);
  if (!g || !(canGroup(req.staff, g) || staffSvc.can(req.staff, 'attendance'))) return fail(res, 403, "Ruxsat yo'q.");
  const [rows, members] = await Promise.all([G.attendanceReport(g.id, Number(req.query.days) || 30), G.members(g.id)]);
  res.json({ success: true, group: { id: g.id, name: g.name }, members: members.map((m) => ({ id: m.id, name: m.name })), rows });
});

router.post('/groups/:id/attendance', async (req, res) => {
  const g = await G.get(req.params.id);
  if (!g || !(canGroup(req.staff, g) || staffSvc.can(req.staff, 'attendance'))) return fail(res, 403, "Ruxsat yo'q.");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.day || '') ? req.body.day : G.nowTashkent().day;
  const n = await G.markAttendance(g.id, day, req.body?.marks || {}, req.staff.id);
  res.json({ success: true, saved: n });
});

// =====================================================
// XABARLAR (bot orqali yetkaziladi va saqlanadi)
// =====================================================

// =====================================================
// YANGILIKLAR (akademiya va o'yin ilovasida ko'rinadi)
// =====================================================

router.get('/news', need('messages'), async (req, res) => {
  res.json({ success: true, news: await require('../services/news').list(20) });
});

router.post('/news', need('messages'), async (req, res) => {
  try {
    const n = await require('../services/news').create(req.body || {}, req.staff?.name);
    res.status(201).json({ success: true, news: n });
  } catch (e) {
    fail(res, e.status || 500, e.status ? e.message : "Yangilikni saqlab bo'lmadi.");
  }
});

router.delete('/news/:id', need('messages'), async (req, res) => {
  await require('../services/news').remove(req.params.id);
  res.json({ success: true });
});

router.get('/messages', async (req, res) => {
  const all = staffSvc.can(req.staff, 'messages') && ['owner', 'admin'].includes(req.staff.role);
  res.json({ success: true, messages: await Msg.history({ staffId: all ? null : req.staff.id, studentId: req.query.student || null, limit: 200 }) });
});

router.post('/messages', async (req, res) => {
  const b = req.body || {};
  const text = String(b.text || '').trim();
  if (text.length < 1) return fail(res, 400, 'Xabar matnini yozing.');
  let students = []; let group = null;
  if (b.groupId) {
    group = await G.get(b.groupId);
    if (!group || !(canGroup(req.staff, group) || staffSvc.can(req.staff, 'messages'))) return fail(res, 403, "Ruxsat yo'q.");
    students = await G.members(group.id);
  } else {
    if (!staffSvc.can(req.staff, 'messages')) return fail(res, 403, "Ruxsat yo'q.");
    const ids = new Set((b.studentIds || []).map(String));
    students = (await Student.findAll()).filter((x) => ids.has(x.id));
  }
  if (!students.length) return fail(res, 400, "Qabul qiluvchi o'quvchi yo'q.");
  const sent = await Msg.sendText({ staff: req.staff, students, text: text.slice(0, 3500), group });
  res.json({ success: true, sent, total: students.length });
});

// Saytdagi xatolar o'zbekcha ko'rinsin (masalan, sababi aniq bo'lgan xatolar)
router.use((err, req, res, next) => {
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
