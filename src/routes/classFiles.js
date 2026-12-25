const express = require('express');
const logger = require('../utils/logger');
const R = require('../class/rooms');
const C = require('../class/ws');

/**
 * Dars xonasidagi fayllar: /api/class/:code/files
 * Ustoz yuklaydi, darsdagilar yuklab oladi. Fayllar faqat server xotirasida
 * turadi va dars yopilganda o'chadi. Xohlasa ustoz faylni darsdagi
 * o'quvchilarning Telegram'iga ham yuboradi — u yerda saqlanib qoladi.
 */

const router = express.Router();
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const bot = () => require('../bot').bot;

const roomAnd = (req, res) => {
  const room = R.get(req.params.code);
  const key = req.get('x-class-key') || req.query.k;
  const p = room && R.checkKey(room, key);
  if (!p) { fail(res, 403, "Ruxsat yo'q yoki dars yopilgan."); return null; }
  return { room, pid: p.p };
};

router.post('/:code/files', express.raw({ type: () => true, limit: R.FILE_MAX + 1024 }), async (req, res) => {
  const ctx = roomAnd(req, res);
  if (!ctx) return;
  let name = '';
  try { name = decodeURIComponent(String(req.query.name || '')); } catch (_) { name = String(req.query.name || ''); }
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const file = R.addFile(ctx.room, ctx.pid, { name, buf });
  C.announceFile(ctx.room, file);

  let telegram = 0;
  if (req.query.tg === '1') {
    const { supabase } = require('../config/database');
    const ids = [...ctx.room.people.keys()].filter((p) => p.startsWith('s:')).map((p) => p.slice(2));
    if (ids.length) {
      const { data } = await supabase.from('students').select('id, telegram_id').in('id', ids);
      for (const s of data || []) {
        if (!s.telegram_id) continue;
        try {
          await bot().telegram.sendDocument(s.telegram_id, { source: file.buf, filename: file.name }, { caption: `📎 ${ctx.room.title}` });
          telegram += 1;
        } catch (e) { logger.warn(`Dars fayli Telegram'ga ketmadi: ${e.message}`); }
      }
    }
  }
  res.status(201).json({ success: true, file: R.publicFile(file), telegram });
});

router.get('/:code/files/:id', (req, res) => {
  const ctx = roomAnd(req, res);
  if (!ctx) return;
  const file = ctx.room.files.find((f) => f.id === req.params.id);
  if (!file) return fail(res, 404, 'Fayl topilmadi.');
  const inline = /^image\/|^application\/pdf$/.test(file.type) && req.query.view === '1';
  res.set({
    'Content-Type': file.type,
    'Content-Length': String(file.size),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'X-Content-Type-Options': 'nosniff',
    // PDF'da bu sarlavha bo'lmaydi: "sandbox" bilan Chrome o'z PDF ko'ruvchisini ochmaydi
    ...(file.ext === 'pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    'Cache-Control': 'private, no-store'
  });
  res.end(file.buf);
});

// Xato bo'lsa (fayl katta, turi noto'g'ri) aniq sababini qaytarish
router.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return fail(res, 413, 'Fayl 5 MB dan katta.');
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
