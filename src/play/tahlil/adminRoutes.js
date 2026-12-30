const express = require('express');
const store = require('./store');

/**
 * /api/admin/girrom — g'irrom shubhasi bo'lgan o'yinchilar (faqat ega va admin).
 * Bloklash faqat shu yerdagi yoki Telegram'dagi admin tugmasi bilan; avtomatik blok yo'q.
 */
const router = express.Router();

router.use((req, res, next) => (['owner', 'admin'].includes(req.staff?.role)
  ? next() : res.status(403).json({ success: false, message: "Bu bo'lim faqat ega va admin uchun." })));

// O'yinchi id — faqat UUID
router.param('id', (req, res, next, id) => (/^[0-9a-f-]{36}$/i.test(id) ? next() : res.status(404).json({ success: false, message: 'Topilmadi' })));

router.get('/', async (req, res) => {
  const T = require('./index');
  res.json({ success: true, flags: store.listFlags(), queue: T.queueSize(), engine: require('../engine').stats(), freePerDay: T.FREE_PER_DAY });
});

const decide = (status, days = null) => async (req, res) => {
  try {
    const f = await require('./index').decide(req.params.id, status, req.staff.name, days);
    res.json({ success: true, flag: f });
  } catch (e) {
    res.status(e.expose ? 404 : 500).json({ success: false, message: e.expose ? e.message : 'Xatolik yuz berdi' });
  }
};
router.post('/:id/clean', decide('clean'));
router.post('/:id/block', decide('blocked'));
router.post('/:id/block3', decide('blocked', 3));
router.post('/:id/block30', decide('blocked', 30));
router.post('/:id/unblock', decide('clean'));

// Chuqur qayta tekshirish (oxirgi 3 partiya, kuchliroq dvigatel) — fon rejimida
router.post('/:id/recheck', async (req, res) => {
  if (!store.getFlag(req.params.id)) return res.status(404).json({ success: false, message: 'Bayroq topilmadi' });
  require('./index').deepRecheck(req.params.id).catch(() => {});
  res.json({ success: true, message: "Chuqur tekshiruv boshlandi. Bir necha daqiqadan keyin sahifani yangilang." });
});

module.exports = router;
