const express = require('express');
const { verifyInitData, devUser } = require('../play/auth');
const Student = require('../models/Student');
const Homework = require('../models/Homework');
const school = require('../services/school');

/**
 * O'quvchi ilovasi (LIVO Chess Mini App) uchun API: /api/app/...
 * Kim ekanligi Telegram imzosi (initData) orqali aniqlanadi.
 */

const router = express.Router();

const fail = (res, status, message, code) => res.status(status).json({ success: false, message, code });

router.use(async (req, res, next) => {
  const user = verifyInitData(req.get('X-Telegram-Init-Data')) || devUser(req.get('X-Dev-User'));
  if (!user) return fail(res, 401, 'Ilovani Telegram ichidan oching', 'auth');
  const student = await Student.findByTelegramId(user.id);
  if (!student) return fail(res, 403, "Avval botda /start bosib, telefon raqamingizni yuboring", 'not_registered');
  req.student = student;
  next();
});

router.get('/me', async (req, res) => {
  const s = req.student;
  const [lessons, hws, videos, league] = await Promise.all([
    school.lessonsForStudent(s), Homework.findByStudentId(s.id), school.videosForStudent(s), school.league(10)
  ]);
  res.json({
    success: true,
    student: {
      id: s.id, name: s.name, lichess: s.lichess_id, rating: s.current_rating || 0,
      premium: school.isPremium(s), premiumUntil: s.premium_until
    },
    puzzle: school.puzzleState(s),
    lessons: lessons.slice(0, 5).map((l) => ({
      id: l.id, title: l.title, scheduledTime: l.scheduledTime, durationMinutes: l.durationMinutes, meetingLink: l.meetingLink
    })),
    homework: hws.filter((h) => h.status !== 'completed').slice(0, 10)
      .map((h) => ({ id: h.id, title: h.title, description: h.description, dueDate: h.dueDate })),
    homeworkDone: hws.filter((h) => h.status === 'completed').length,
    videos,
    league: league.map((p) => ({ id: p.id, name: p.name, coins: p.coins, puzzleRating: p.puzzle_rating, me: p.id === s.id }))
  });
});

router.post('/puzzle/start', async (req, res) => {
  res.json({ success: true, puzzle: await school.startPuzzle(req.student) });
});

router.post('/puzzle/finish', async (req, res) => {
  const b = req.body || {};
  const r = await school.finishPuzzle(req.student, { puzzleRating: b.puzzleRating, win: !!b.win, hinted: !!b.hinted });
  res.json({ success: true, ...r });
});

router.post('/videos/:id/send', async (req, res) => {
  await school.deliverVideo(req.student, req.params.id);
  res.json({ success: true });
});

router.post('/homework/:id/done', async (req, res) => {
  const hw = await Homework.findById(req.params.id);
  if (!hw || hw.studentId !== req.student.id) return fail(res, 404, 'Vazifa topilmadi');
  await Homework.complete(hw.id);
  const t = await school.teacher();
  if (t?.telegram_id) {
    require('../bot').bot.telegram.sendMessage(t.telegram_id, `✅ ${req.student.name} vazifani bajardi: ${hw.title}`).catch(() => {});
  }
  res.json({ success: true });
});

router.use((err, req, res, next) => {
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
