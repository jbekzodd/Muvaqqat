const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const logger = require('./utils/logger');

const app = express();

// Middleware
app.use(cors());
// /health har 10 daqiqada chaqiriladi — logni to'ldirmasin
app.use(morgan('tiny', { skip: (req) => req.path === '/health' }));
// Musobaqa e'lonlari: tur jadvali rasmlari uchun kattaroq so'rov (umumiy 100 KB chegaradan oldin)
app.use('/api/play/events', express.json({ limit: '4mb' }), require('./play/events').router);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check route
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    message: 'LIVO Chess server faol',
    timestamp: new Date(),
    uptime: process.uptime()
  });
});

// Sahifalar va ularning fayllari tez berilsin (brauzer saqlaydigan nusxa, kutubxonalar o'zimizdan)
const sahifa = require('./site/sahifa');
app.use(sahifa.router);
if (process.env.NODE_ENV === 'production') sahifa.loadTg();

// Ustoz sayti: sahifa /admin, ma'lumotlar /api/admin/...
app.use('/api/admin', require('./routes/admin'));
app.use('/ichki/kitob', require('./routes/kitobYukla'));
app.use('/ovoz', express.static(path.join(__dirname, '..', 'public', 'ovoz'), { maxAge: '7d' }));
app.use('/brand', express.static(path.join(__dirname, '..', 'public', 'brand'), { maxAge: '7d' }));
// Sahifalar (HTML) har ochilganda yangisi tekshiriladi: Telegram ilovasi va brauzer eski nusxani ko'rsatib qolmasin
const fresh = { setHeaders: (res, file) => {
  if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  else if (/\.(png|webp|svg|jpg|mp3|webm|mp4|woff2)$/.test(file)) res.setHeader('Cache-Control', 'public, max-age=604800'); // rasm va ovoz: 7 kun
} };
app.use('/admin', express.static(path.join(__dirname, '..', 'public', 'admin'), fresh));
// O'quvchilar uchun Telegram Mini App va uning API'si
// Faol daqiqalarni yozib borish (Owner Panel: "necha soat faol")
const activity = require('./services/activity');
app.use('/api/app', activity.middleware('app'));
app.use('/api/play', activity.middleware('play'));
app.use('/api/app', require('./routes/app'));
app.use('/app', express.static(path.join(__dirname, '..', 'public', 'app'), fresh));
// Stockfish 19 va partiya tahlili sahifasi (ikkala ilova ham ishlatadi)
app.use('/engine', require('./routes/engine'));
app.use('/api/engine', require('./routes/engineCheck'));
app.use('/review', express.static(path.join(__dirname, '..', 'public', 'review'), fresh));
// Lichess uslubidagi tahlil doskasi (variantlar, PGN/FEN, debyut nomlari)
// Debyutlar ro'yxati katta — oldindan siqilgan nusxasini beramiz
app.get('/board/openings.json', (req, res) => {
  const dir = path.join(__dirname, '..', 'public', 'board');
  res.set({ 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800', Vary: 'Accept-Encoding' });
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    res.set('Content-Encoding', 'gzip');
    return res.sendFile(path.join(dir, 'openings.json.gz'));
  }
  return res.sendFile(path.join(dir, 'openings.json'));
});
app.use('/board', express.static(path.join(__dirname, '..', 'public', 'board'), fresh));
// LIVO kirish videosi (ot harflar ustidan sakraydi) — ilova va o'yin boti birga ishlatadi
app.use('/intro', express.static(path.join(__dirname, '..', 'public', 'intro'), { maxAge: '1h' }));
// Jonli dars xonasi: sahifa /class, fayllar /api/class/..., aloqa /class/ws
app.use('/api/class', require('./routes/classFiles'));
app.use('/lib', express.static(path.join(__dirname, '..', 'public', 'lib'), { maxAge: '365d', immutable: true })); // shaxmat kutubxonasi va shriftlar o'zimizdan
app.use('/class', express.static(path.join(__dirname, '..', 'public', 'class'), fresh));

// O'yin boti: onlayn o'yin va turnirlar (Mini App + ochiq jadval)
app.use('/api/play', require('./play/api'));
app.use('/play', express.static(path.join(__dirname, '..', 'public', 'play'), fresh));
// Ochiq bosh sahifa (Google qidiruvi uchun), robots.txt, sitemap.xml
app.use('/', require('./routes/site'));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route topilmadi',
    path: req.path
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error(`API xatosi: ${err.message}`);
  res.status(err.status || 500).json({
    success: false,
    message: process.env.NODE_ENV === 'development' ? err.message : 'Server xatosi'
  });
});

module.exports = app;
