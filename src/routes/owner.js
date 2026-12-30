const express = require('express');
const stats = require('../services/ownerStats');

/**
 * Owner Panel API (/api/admin/owner/...). Faqat ega (role = owner) uchun.
 * Kirish tekshiruvi admin.js'da (JWT), bu yerda esa rol serverda qayta tekshiriladi:
 * tugmani yashirish yetarli emas.
 */

const router = express.Router();

router.use((req, res, next) => {
  if (req.staff?.role !== 'owner' || !req.staff.active) {
    return res.status(403).json({ success: false, message: 'Bu bo\'lim faqat ega uchun.' });
  }
  next();
});

router.get('/dashboard', async (req, res) => {
  res.json({ success: true, ...(await stats.dashboard()) });
});

// Dashboard'dagi raqam bosilganda: shu raqam ortidagi aniq ro'yxat
router.get('/list/:key', async (req, res) => {
  const r = await stats.list(String(req.params.key));
  if (!r) return res.status(404).json({ success: false, message: "Bunday ro'yxat yo'q." });
  res.json({ success: true, ...r, items: r.items.slice(0, 500) });
});

// Bitta o'quvchi yoki o'yinchining to'liq profili (o'yinlar, faollik, davomat)
router.get('/profile/:kind/:id', async (req, res) => {
  const r = await stats.profile(String(req.params.kind), String(req.params.id).slice(0, 64));
  if (!r) return res.status(404).json({ success: false, message: 'Topilmadi.' });
  res.json({ success: true, ...r });
});

// Bitta o'yinning PGN'i: profildagi "Ko'rish" tugmasi tahlil oynasida ochadi
router.get('/game/:id/pgn', async (req, res) => {
  const r = await stats.gamePgn(String(req.params.id).slice(0, 32));
  if (!r) return res.status(404).json({ success: false, message: "O'yin topilmadi." });
  res.json({ success: true, ...r });
});

// Arxivdagi o'yin: tahlil qilinib, videosi eganing Telegramiga boradi
router.post('/game/:id/video', async (req, res) => {
  try {
    const r = await require('../play/tahlil').egaVideo({ gameId: String(req.params.id).slice(0, 40), chatId: req.staff.telegram_id, player: String(req.body?.player || '').slice(0, 64) || null });
    res.json({ success: true, ...r });
  } catch (e) { res.status(e.expose ? 400 : 500).json({ success: false, message: e.expose ? e.message : 'Xatolik yuz berdi' }); }
});

router.get('/users', async (req, res) => {
  const list = await stats.users({
    q: String(req.query.q || '').slice(0, 64),
    role: String(req.query.role || ''),
    status: String(req.query.status || '')
  });
  res.json({ success: true, total: list.length, users: list.slice(0, 300) });
});

router.get('/activity', async (req, res) => {
  res.json({ success: true, ...(await stats.activity()) });
});

router.get('/system', (req, res) => {
  res.json({ success: true, ...stats.system() });
});

module.exports = router;
