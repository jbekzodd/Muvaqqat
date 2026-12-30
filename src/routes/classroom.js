const express = require('express');
const logger = require('../utils/logger');
const R = require('../class/rooms');
const C = require('../class/ws');
const G = require('../services/groups');
const staffSvc = require('../services/staff');

/**
 * Ustoz sayti: jonli darsni ochish, o'quvchilarni taklif qilish, yopish.
 * /api/admin/class/... (xodim kirgan bo'lishi kerak — admin.js tekshiradi)
 */

const router = express.Router();
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const bot = () => require('../bot').bot;
const siteUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Dars o'tishi mumkin bo'lganlar: ega, admin va ustoz
const teaches = (s) => ['owner', 'admin', 'teacher'].includes(s?.role);
const canGroup = (s, g) => staffSvc.can(s, 'groups') || (g && g.teacher_id === s.id);
const mine = (req) => {
  const room = R.get(req.params.code);
  if (!room) return null;
  if (room.hostId !== req.staff.id && req.staff.role !== 'owner') return null;
  return room;
};
const hostUrl = (room) => `/class/?r=${room.code}#h=${R.hostKey(room)}`;

router.use((req, res, next) => (teaches(req.staff) ? next() : fail(res, 403, "Jonli dars faqat ustozlar uchun.")));

// Ochiq darslarni hamma ustoz/ega/admin ko'radi: o'zinikini ochadi, boshqasini kuzatadi
router.get('/', (req, res) => {
  // Tayyorgarlik xonasi faqat uni ochgan ustozga ko'rinadi
  const list = [...R._rooms.values()].filter((r) => !r.closed && (!r.prep || r.hostId === req.staff.id));
  res.json({ success: true, rooms: list.map((r) => ({ ...R.summary(r), host: r.hostName, mine: r.hostId === req.staff.id, guest: r.hostId === req.staff.id || req.staff.role === 'owner' ? R.guestLink(r) : null })) });
});

router.post('/', async (req, res) => {
  // Darsga tayyorgarlik: xuddi shu xona, lekin o'quvchisiz. Ochiq tayyorgarlik bo'lsa, o'sha davom etadi
  if (req.body?.prep === true) {
    const open = [...R._rooms.values()].find((r) => !r.closed && r.prep && r.hostId === req.staff.id);
    const room = open || R.create({ staff: req.staff, title: 'Darsga tayyorgarlik', prep: true });
    return res.status(open ? 200 : 201).json({ success: true, room: R.summary(room), url: hostUrl(room) });
  }
  let group = null;
  if (req.body?.groupId) {
    group = await G.get(req.body.groupId);
    if (!group || !canGroup(req.staff, group)) return fail(res, 403, "Bu guruh sizniki emas.");
  }
  const room = R.create({ staff: req.staff, title: req.body?.title || (group ? `${group.name} — jonli dars` : ''), group });
  logger.info(`Jonli dars ochildi: ${room.title} (${req.staff.name})`);
  res.status(201).json({ success: true, room: R.summary(room), url: hostUrl(room) });
});

// Darsni yangi oynada qayta ochish (eski kalit eskirgan bo'lsa)
router.get('/:code/open', (req, res) => {
  const room = mine(req);
  if (!room || room.hostId !== req.staff.id) return fail(res, 404, 'Dars topilmadi.');
  res.json({ success: true, url: hostUrl(room) });
});

// Kuzatish: doska devorini faqat ko'rish (o'zgartira olmaydi). O'z darsi bo'lsa — ustoz sifatida ochiladi
router.get('/:code/watch', (req, res) => {
  const room = R.get(req.params.code);
  if (!room) return fail(res, 404, 'Dars topilmadi.');
  if (room.hostId === req.staff.id) return res.json({ success: true, url: hostUrl(room) });
  res.json({ success: true, url: `/class/?r=${room.code}&wall=1#w=${R.watchKey(room, req.staff)}` });
});

// Guruh o'quvchilariga botda "Darsga kirish" tugmasini yuborish
router.post('/:code/invite', async (req, res) => {
  const room = mine(req);
  if (!room) return fail(res, 404, 'Dars topilmadi.');
  if (!room.groupId) return fail(res, 400, "Bu dars guruhga bog'lanmagan. Darsni guruh tanlab oching yoki kodni o'quvchilarga ayting.");
  const base = siteUrl();
  if (!base.startsWith('https://')) return fail(res, 400, "Sayt manzili https emas, Telegram tugmasi ishlamaydi.");
  const students = (await G.members(room.groupId)).filter((s) => s.telegram_id && (!s.status || s.status === 'approved'));
  const url = `${base}/class/?r=${room.code}`;
  let sent = 0;
  for (const s of students) {
    try {
      await bot().telegram.sendMessage(s.telegram_id,
        `🎥 <b>${esc(room.hostName)}</b> jonli darsni boshladi: <b>${esc(room.title)}</b>\n\nKirish uchun pastdagi tugmani bosing.`,
        { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🎥 Darsga kirish', web_app: { url } }]] } });
      sent += 1;
    } catch (e) { logger.warn(`Darsga taklif yuborilmadi (${s.name}): ${e.message}`); }
  }
  res.json({ success: true, sent, total: students.length });
});

router.delete('/:code', (req, res) => {
  const room = mine(req);
  if (!room) return fail(res, 404, 'Dars topilmadi.');
  C.closeRoom(room);
  res.json({ success: true });
});

module.exports = router;
