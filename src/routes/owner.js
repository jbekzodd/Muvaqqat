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
