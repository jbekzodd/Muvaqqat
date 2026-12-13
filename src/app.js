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

// Ustoz sayti: sahifa /admin, ma'lumotlar /api/admin/...
app.use('/api/admin', require('./routes/admin'));
app.use('/brand', express.static(path.join(__dirname, '..', 'public', 'brand'), { maxAge: '7d' }));
// Sahifalar (HTML) har ochilganda yangisi tekshiriladi: Telegram ilovasi va brauzer eski nusxani ko'rsatib qolmasin
const fresh = { setHeaders: (res, file) => { if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache, must-revalidate'); } };
app.use('/admin', express.static(path.join(__dirname, '..', 'public', 'admin'), fresh));
// O'quvchilar uchun Telegram Mini App va uning API'si
// Faol daqiqalarni yozib borish (Owner Panel: "necha soat faol")
const activity = require('./services/activity');
app.use('/api/app', activity.middleware('app'));
app.use('/api/play', activity.middleware('play'));
app.use('/api/app', require('./routes/app'));
app.use('/app', express.static(path.join(__dirname, '..', 'public', 'app'), fresh));
// Stockfish 18 va partiya tahlili sahifasi (ikkala ilova ham ishlatadi)
app.use('/engine', require('./routes/engine'));
app.use('/review', express.static(path.join(__dirname, '..', 'public', 'review'), fresh));
// Jonli dars xonasi: sahifa /class, fayllar /api/class/..., aloqa /class/ws
app.use('/api/class', require('./routes/classFiles'));
app.use('/class', express.static(path.join(__dirname, '..', 'public', 'class'), fresh));

// O'yin boti: onlayn o'yin va turnirlar (Mini App + ochiq jadval)
app.use('/api/play', require('./play/api'));
app.use('/play', express.static(path.join(__dirname, '..', 'public', 'play'), fresh));
app.get('/', (req, res) => res.redirect('/admin'));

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
