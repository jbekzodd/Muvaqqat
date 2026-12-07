const express = require('express');
const T = require('./tournaments');

/**
 * Ochiq ma'lumotlar (kirish shart emas): turnir jadvali sahifasi uchun.
 */

const router = express.Router();

// Mini App taklif havolalari uchun o'yin botining nomi
router.get('/config', (req, res) => {
  res.json({ bot: require('./bot').playBot?.botInfo?.username || null });
});

router.get('/tournaments/:id', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ success: false, message: 'Turnir topilmadi' });
  const view = await T.publicView(req.params.id);
  if (!view) return res.status(404).json({ success: false, message: 'Turnir topilmadi' });
  res.json({ success: true, tournament: view });
});

module.exports = router;
