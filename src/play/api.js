const express = require('express');
const T = require('./tournaments');

/**
 * Ochiq ma'lumotlar (kirish shart emas): turnir jadvali sahifasi uchun.
 */

const router = express.Router();

// Mini App taklif havolalari uchun o'yin botining nomi
router.get('/config', (req, res) => {
  // Reklama joyi: PLAY_BANNER_TITLE berilsa bosh sahifada chiqadi (hozircha o'chiq)
  const banner = process.env.PLAY_BANNER_TITLE
    ? { title: process.env.PLAY_BANNER_TITLE, sub: process.env.PLAY_BANNER_SUB || '', url: process.env.PLAY_BANNER_URL || '' }
    : null;
  res.json({ bot: require('./bot').playBot?.botInfo?.username || null, banner });
});

// Yangiliklar (akademiya va o'yin ilovasi uchun umumiy)
router.get('/news', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ success: true, news: await require('../services/news').list(10) });
});

// Musobaqalar ro'yxati: ochiq, davom etayotgan va yaqinda tugaganlar
router.get('/tournaments', async (req, res) => {
  res.json({ success: true, tournaments: await T.listPublic() });
});

router.get('/tournaments/:id', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ success: false, message: 'Turnir topilmadi' });
  const view = await T.publicView(req.params.id);
  if (!view) return res.status(404).json({ success: false, message: 'Turnir topilmadi' });
  res.json({ success: true, tournament: view });
});

module.exports = router;
