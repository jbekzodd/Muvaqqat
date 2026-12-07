const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/validators');

const Student = require('../models/Student');
const Lesson = require('../models/Lesson');
const Homework = require('../models/Homework');
const school = require('../services/school');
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

// Bitta ustoz — bitta faol kod
let loginCode = null; // { code, expires, sentAt, tries }

// Bot server ishga tushgandan keyin kerak bo'ladi — shuning uchun kech yuklaymiz
const bot = () => require('../bot').bot;
const getTeacher = () => require('../bot/handlers/manageHandler').getTeacher();

const fail = (res, status, message) => res.status(status).json({ success: false, message });

// =====================================================
// KIRISH
// =====================================================

router.post('/login/code', async (req, res) => {
  if (loginCode && Date.now() - loginCode.sentAt < RESEND_AFTER) {
    return fail(res, 429, "Kod yaqinda yuborildi. 1 daqiqadan so'ng qayta urinib ko'ring.");
  }
  const teacher = await getTeacher();
  if (!teacher?.telegram_id) {
    return fail(res, 400, 'Avval Telegram botda /start bosing — kod shu yerga keladi.');
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await bot().telegram.sendMessage(teacher.telegram_id,
    `🔐 Saytga kirish kodi: <code>${code}</code>\n\n5 daqiqa amal qiladi. Agar siz so'ramagan bo'lsangiz — e'tibor bermang.`,
    { parse_mode: 'HTML' });
  loginCode = { code, expires: Date.now() + CODE_TTL, sentAt: Date.now(), tries: 0 };
  logger.info('Saytga kirish kodi yuborildi');
  res.json({ success: true });
});

router.post('/login', (req, res) => {
  const code = String(req.body?.code || '').trim();
  if (!loginCode || Date.now() > loginCode.expires) {
    return fail(res, 401, "Kod eskirgan. Yangi kod so'rang.");
  }
  if (code !== loginCode.code) {
    loginCode.tries += 1;
    if (loginCode.tries >= MAX_TRIES) loginCode = null;
    return fail(res, 401, "Kod noto'g'ri.");
  }
  loginCode = null;
  const token = jwt.sign({ role: 'admin' }, SECRET, { expiresIn: '30d' });
  res.json({ success: true, token });
});

// Qolgan hamma yo'llar faqat kirgan ustoz uchun
router.use((req, res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try {
    if (jwt.verify(token, SECRET).role === 'admin') return next();
  } catch (_) { /* yaroqsiz yoki eskirgan */ }
  return fail(res, 401, 'Qayta kiring.');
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
    upcomingLessons: lessons.length,
    openHomework: hws.filter((h) => h.status !== 'completed').length
  });
});

// =====================================================
// O'QUVCHILAR
// =====================================================

const publicStudent = (s) => ({
  id: s.id,
  name: s.name,
  phone: s.phone,
  linked: !!s.telegram_id,
  rating: s.current_rating || 0,
  lichess: s.lichess_id,
  premiumUntil: s.premium_until,
  premium: school.isPremium(s),
  puzzleRating: s.puzzle_rating,
  coins: s.coins,
  createdAt: s.created_at
});

// Supabase "unique" xatosi — raqam boshqa o'quvchida bor
const isDuplicate = (e) => e?.code === '23505';

const readForm = (body = {}) => {
  const name = String(body.name || '').trim();
  if (name.length < 2) return { error: "Ism kamida 2 ta harf bo'lsin." };
  const phone = normalizePhone(body.phone);
  if (!phone) return { error: "Telefon raqamni to'liq yozing, masalan: +998 90 123 45 67" };
  return { name, phone };
};

router.get('/students', async (req, res) => {
  const students = await Student.findAll();
  res.json({ success: true, students: students.map(publicStudent) });
});

router.post('/students', async (req, res) => {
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

router.patch('/students/:id', async (req, res) => {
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

// Premium: kun soni bilan beriladi (0 — o'chirish)
router.post('/students/:id/premium', async (req, res) => {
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
      `⭐ Sizga LIVO Premium berildi — ${new Date(until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' })} gacha.\nBarcha video darslar va cheksiz masalalar ochiq.`).catch(() => {});
  }
  res.json({ success: true, student: publicStudent(data) });
});

router.delete('/students/:id', async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  await Student.delete(existing.id);
  logger.info(`Saytdan o'quvchi o'chirildi: ${existing.name}`);
  res.json({ success: true });
});

// =====================================================
// DARSLAR JADVALI
// =====================================================

router.get('/lessons', async (req, res) => {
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

router.post('/lessons', async (req, res) => {
  const b = req.body || {};
  const ids = Array.isArray(b.studentIds) ? b.studentIds.map(String) : [];
  const { lesson, sent } = await school.createLesson({
    title: b.title, scheduledTime: b.scheduledTime, durationMinutes: b.durationMinutes,
    meetingLink: b.meetingLink || null, studentIds: ids
  });
  res.status(201).json({ success: true, lesson, sent });
});

router.delete('/lessons/:id', async (req, res) => {
  const { sent } = await school.cancelLesson(req.params.id);
  res.json({ success: true, sent });
});

// =====================================================
// VIDEO DARSLAR (videoni ustoz botga yuboradi, bu yerda sozlanadi)
// =====================================================

router.get('/videos', async (req, res) => {
  const list = await school.listVideos();
  res.json({ success: true, videos: list.map(({ file_id, ...v }) => v) });
});

router.patch('/videos/:id', async (req, res) => {
  if (!(await school.getVideo(req.params.id))) return fail(res, 404, 'Dars topilmadi.');
  const { file_id, ...v } = await school.updateVideo(req.params.id, req.body || {});
  res.json({ success: true, video: v });
});

router.delete('/videos/:id', async (req, res) => {
  await school.deleteVideo(req.params.id);
  res.json({ success: true });
});

// Ustoz videoni o'zi ko'rib chiqishi uchun — botdagi chatiga yuboriladi
router.post('/videos/:id/preview', async (req, res) => {
  const v = await school.getVideo(req.params.id);
  const t = await getTeacher();
  if (!v || !t?.telegram_id) return fail(res, 404, 'Dars topilmadi.');
  await bot().telegram.sendVideo(t.telegram_id, v.file_id, { caption: `👁 Ko'rib chiqish: ${v.title}`, protect_content: true });
  res.json({ success: true });
});

// Saytdagi xatolar o'zbekcha ko'rinsin (masalan, sababi aniq bo'lgan xatolar)
router.use((err, req, res, next) => {
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
