const express = require('express');
const crypto = require('crypto');
const { check } = require('../services/moveCheck');
const logger = require('../utils/logger');

/**
 * POST /api/engine/check — o'quvchi yurishini Stockfish bilan tekshiradi.
 * Bekzod AI (Google Apps Script) rasmdan o'qigan pozitsiya va yurishni shu yerga yuboradi.
 * Body: { fen, side?, moves: [...] }  →  moveCheck.check natijasi.
 * ENGINE_API_KEY Render'da yozilgan bo'lsa, so'rovda "x-engine-key" sarlavhasi shu bilan bir xil bo'lishi kerak.
 * Bitta manzildan daqiqasiga 30 tadan ko'p so'rov qabul qilinmaydi (dvigatel botlar bilan umumiy).
 */
const router = express.Router();
const hits = new Map();
const LIMIT = 30;

const same = (a, b) => {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

router.post('/check', async (req, res) => {
  const need = process.env.ENGINE_API_KEY;
  if (need && !same(req.get('x-engine-key'), need)) return res.status(401).json({ ok: false, reason: 'key' });
  const ip = req.ip || 'x';
  const now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (h.length >= LIMIT) return res.status(429).json({ ok: false, reason: 'limit' });
  h.push(now); hits.set(ip, h);
  const { fen, side, moves } = req.body || {};
  if (!fen || typeof fen !== 'string' || fen.length > 120) return res.status(400).json({ ok: false, reason: 'fen', detail: 'fen kerak' });
  try {
    res.json(await check({ fen, side, moves }));
  } catch (e) {
    logger.warn(`Yurish tekshiruvi: ${e.message}`);
    res.status(500).json({ ok: false, reason: 'engine', detail: 'xato' });
  }
});

module.exports = router;
