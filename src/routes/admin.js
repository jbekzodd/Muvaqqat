const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const { normalizePhone } = require('../utils/validators');

const Student = require('../models/Student');
const Lesson = require('../models/Lesson');
const Homework = require('../models/Homework');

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

router.delete('/students/:id', async (req, res) => {
  const existing = await Student.findById(req.params.id);
  if (!existing) return fail(res, 404, "O'quvchi topilmadi.");
  await Student.delete(existing.id);
  logger.info(`Saytdan o'quvchi o'chirildi: ${existing.name}`);
  res.json({ success: true });
});

module.exports = router;
