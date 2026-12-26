const express = require('express');
const logger = require('../utils/logger');
const R = require('../class/rooms');
const C = require('../class/ws');
const S = require('../class/study');
const L = require('../class/library');

/**
 * Dars xonasidagi fayllar: /api/class/:code/files
 * Ustoz yuklaydi, darsdagilar yuklab oladi. Fayllar faqat server xotirasida
 * turadi va dars yopilganda o'chadi. Xohlasa ustoz faylni darsdagi
 * o'quvchilarning Telegram'iga ham yuboradi — u yerda saqlanib qoladi.
 *
 * Studiyalar: /api/class/:code/library (ro'yxat, ochish, saqlash) va
 * /api/class/:code/study (faylga olish va fayldan ochish). Faqat ustoz kaliti bilan.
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

// ---------- Studiyalar (faqat ustoz) ----------
const host = (req, res) => {
  const ctx = roomAnd(req, res);
  if (!ctx) return null;
  if (ctx.pid !== 'host') { fail(res, 403, 'Bu faqat ustoz uchun.'); return null; }
  return ctx.room;
};
// Umumiy 100 KB chegaradan kattaroq studiya ham sig'sin: matn sifatida keladi, shu yerda o'qiladi
const bigText = express.text({ type: 'text/plain', limit: '1mb' });

router.get('/:code/library', async (req, res) => {
  const room = host(req, res);
  if (room) res.json({ success: true, ...(await L.list(room.hostId)) });
});

router.post('/:code/library/open', async (req, res) => {
  const room = host(req, res);
  if (!room) return;
  S.replace(room, 'host', await L.get(room.hostId, req.body?.id), { append: req.body?.append === true });
  C.studyOut(room);
  res.json({ success: true });
});

router.post('/:code/library/save', async (req, res) => {
  const room = host(req, res);
  if (!room) return;
  const st = room.study;
  const id = await L.save(room.hostId, S.dump(room));
  st.savedId = id; st.source = 'saved'; st.dirty = false;
  C.studyOut(room);
  res.json({ success: true, id: `s:${id}` });
});

router.delete('/:code/library/:id', async (req, res) => {
  const room = host(req, res);
  if (!room) return;
  await L.remove(room.hostId, req.params.id);
  if (room.study.savedId === req.params.id.slice(2)) { room.study.savedId = null; room.study.dirty = true; }
  res.json({ success: true });
});

router.get('/:code/study', (req, res) => {
  const room = host(req, res);
  if (room) res.set('Cache-Control', 'no-store').json({ success: true, study: S.dump(room) });
});

router.post('/:code/study', bigText, (req, res) => {
  const room = host(req, res);
  if (!room) return;
  let raw;
  try { raw = JSON.parse(req.body); } catch (_) { return fail(res, 400, "Fayl o'qilmadi. Studiya faylini tanlang."); }
  S.replace(room, 'host', raw, { append: req.query.append === '1' });
  C.studyOut(room);
  res.json({ success: true });
});

// Xato bo'lsa (fayl katta, turi noto'g'ri) aniq sababini qaytarish
router.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return fail(res, 413, /\/study$/.test(req.path) ? 'Studiya juda katta (1 MB dan oshdi).' : 'Fayl 5 MB dan katta.');
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
