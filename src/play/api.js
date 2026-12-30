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
  // Musobaqalar bo'limi: TOURNAMENTS_OPEN=1 bo'lmaguncha "Tez kunda" (ma'lumotlar saqlanadi)
  res.json({ bot: require('./bot').playBot?.botInfo?.username || null, banner, tourOpen: process.env.TOURNAMENTS_OPEN === '1' });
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

// Eng zo'r partiyalar va jonli o'yinlar (ko'rish uchun kirish shart emas)
router.get('/feed', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  try { res.json({ success: true, list: await require('./feed').best() }); } catch (e) { res.status(500).json({ success: false, list: [] }); }
});
router.get('/live', async (req, res) => {
  res.set('Cache-Control', 'no-cache');
  try { res.json({ success: true, list: await require('./feed').live() }); } catch (e) { res.status(500).json({ success: false, list: [] }); }
});

// Tugagan partiya: ilova doskani jonli ulanishni kutmasdan ko'rsatishi uchun (yo'qolgan ulanish yarim daqiqagacha sezilmasligi mumkin)
router.get('/game/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const games = require('./games');
    const g = /^[\w-]{4,40}$/.test(req.params.id) ? await games.get(req.params.id) : null;
    if (!g || g.status !== 'finished') return res.status(404).json({ success: false });
    const v = await games.view(g); const { anon } = require('./feed');
    const user = require('./auth').verifyInitData(req.get('x-init-data')) || require('./gamecard').verify(req.get('x-game-token'))?.u || require('./auth').devUser(req.get('x-dev'));
    res.json({ success: true, game: user ? v : { ...v, white: anon(v.white), black: anon(v.black), chat: [] } });
  } catch (e) { res.status(500).json({ success: false }); }
});

// Profil rasmini yuklash: ilova o'zi kesib, kichraytirib yuboradi (320x320 JPEG)
router.post('/rasm', async (req, res) => {
  const user = require('./auth').verifyInitData(req.get('x-init-data')) || require('./gamecard').verify(req.get('x-game-token'))?.u || require('./auth').devUser(req.get('x-dev'));
  if (!user) return res.status(401).json({ success: false, message: 'Ilovani Telegram ichidan oching' });
  try {
    const p = await require('./players').ensurePlayer(user); const PR = require('./profil'); await PR.setRasm(p.id, req.body?.rasm);
    res.json({ success: true, profil: PR.own(p.id) });
  } catch (e) { res.status(e.expose ? 400 : 500).json({ success: false, message: e.expose ? e.message : 'Rasm saqlanmadi' }); }
});

// O'yinchining Telegram profil rasmi (bot orqali, token brauzerga chiqmaydi)
router.get('/ava/:id', (req, res) => require('./avatars').handler(req, res).catch(() => res.status(404).end()));

// ---------------- O'yin tahlili (LIVO tahlili) ----------------
// Kirgan o'yinchiga (Telegram imzosi yoki o'yin kartasi belgisi) to'liq yurishlar, boshqalarga qisqa xulosa
router.get('/tahlil/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { verifyInitData } = require('./auth');
    const user = verifyInitData(req.get('x-init-data')) || require('./gamecard').verify(req.get('x-game-token'))?.u || require('./auth').devUser(req.get('x-dev'));
    const T = require('./tahlil');
    // Hozir tahlil qilinyapti: foizi xotirada turadi, bazaga so'rov ketmaydi (sahifa buni tez-tez so'raydi)
    const pct = T.pctOf(String(req.params.id));
    if (pct != null) return res.status(404).json({ success: false, code: 'none', ahead: 0, pct, message: "Bu partiya tahlili hali tayyor emas" });
    const player = user ? await require('./players').ensurePlayer(user).catch(() => null) : null;
    const view = await T.viewFor(String(req.params.id), player);
    // ahead: navbatda bo'lsa oldindagi partiyalar soni (sahifa shuni ko'rsatib kutadi)
    if (!view) return res.status(404).json({ success: false, code: 'none', ahead: T.aheadOf(String(req.params.id)), message: "Bu partiya tahlili hali tayyor emas" });
    res.json({ success: true, tahlil: view, me: player ? player.id : null });
  } catch (e) {
    res.status(500).json({ success: false, message: 'Tahlil ochilmadi' });
  }
});

// ---------------- Ovozlar ----------------
const voice = require('./voice');
voice.warmup();

// Tayyor gap: /api/play/voice/07-masalalar
router.get('/voice/:key', async (req, res) => {
  const key = String(req.params.key || '').replace(/\.mp3$/, '');
  if (!voice.isKey(key)) return res.status(404).end();
  try {
    const f = await voice.ensure(key);
    if (!f) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('audio/mpeg').sendFile(f);
  } catch (e) { res.status(503).end(); }
});

// Jonli ovozli tahlil: matn serverda shablondan yig'iladi, kunlik cheklov bilan
router.post('/voice/live', async (req, res) => {
  const { verifyInitData } = require('./auth');
  const user = verifyInitData(req.get('x-init-data') || req.body?.initData) || require('./gamecard').verify(req.get('x-game-token'))?.u;
  if (!user) return res.status(401).json({ success: false, message: 'Ilovani Telegram ichidan oching' });
  try {
    const P = require('./players');
    const player = await P.ensurePlayer(user);
    const out = await voice.live({ playerId: player.id, pro: P.hasPro(player), input: req.body?.input || {} });
    res.set('Cache-Control', 'no-store');
    res.type('audio/mpeg').send(out.audio);
  } catch (e) {
    const code = e.code === 'limit' ? 429 : e.code === 'off' ? 503 : 500;
    res.status(code).json({ success: false, code: e.code || 'error', message: e.expose || e.code ? e.message : 'Ovoz tayyorlanmadi' });
  }
});

module.exports = router;
