const express = require('express');
const { supabase } = require('../config/database');
const P = require('../services/parentReport');
const staffSvc = require('../services/staff');

/**
 * Ustoz sayti: o'quvchining ota-onasi uchun havola, ulanganlar ro'yxati
 * va shu haftaning hisobot namunasi. /api/admin/parents/...
 */

const router = express.Router();
const fail = (res, status, message) => res.status(status).json({ success: false, message });
// Egasi/admin yoki "o'quvchilar" ruxsati bor xodim hammasini ko'radi; ustoz faqat o'z o'quvchisini
const seesAll = (s) => ['owner', 'admin'].includes(s?.role) || staffSvc.can(s, 'students');
const mayOpen = (s, st) => seesAll(s) || (s?.role === 'teacher' && st?.teacher_id && st.teacher_id === s.id);

let botName = process.env.BOT_USERNAME || null;
const botUsername = async () => {
  if (botName) return botName;
  try { botName = (await require('../bot').bot.telegram.getMe()).username; } catch (_) {}
  return botName;
};

// Hamma o'quvchining ota-ona havolasi bitta ro'yxatda (ustoz bittalab ochib o'tirmasin)
router.get('/', async (req, res) => {
  const { data: rows, error } = await supabase.from('students')
    .select('id, name, teacher_id, status').order('name');
  if (error) throw error;
  const mine = (rows || []).filter((st) => st.status !== 'rejected' && mayOpen(req.staff, st));
  const name = await botUsername();
  let all = [];
  if (mine.length) {
    const { data, error: le } = await supabase.from('parent_links')
      .select('student_id, consent_at, approved_at, stopped_at').in('student_id', mine.map((s) => s.id));
    if (le && !P.missingTable(le)) throw le;
    all = data || [];
  }
  const count = (id, f) => all.filter((l) => l.student_id === id && f(l)).length;
  res.json({
    success: true,
    bot: name,
    items: mine.map((st) => ({
      id: st.id,
      name: st.name,
      link: name ? `https://t.me/${name}?start=${P.linkCode(st.id)}` : null,
      active: count(st.id, (l) => l.consent_at && l.approved_at && !l.stopped_at),
      waiting: count(st.id, (l) => l.consent_at && !l.approved_at && !l.stopped_at)
    }))
  });
});

router.get('/:studentId', async (req, res) => {
  const id = String(req.params.studentId).slice(0, 40);
  const { data: st, error } = await supabase.from('students')
    .select('id, name, telegram_id, teacher_id, lichess_id, chess_com_id, puzzle_rating, puzzles_solved, streak, status').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!st) return fail(res, 404, "O'quvchi topilmadi.");
  if (!mayOpen(req.staff, st)) return fail(res, 403, "Ruxsat yo'q.");
  const code = P.linkCode(st.id);
  const name = await botUsername();
  const parents = await P.links(st.id);
  const data = await P.build(st, Date.now());
  res.json({
    success: true,
    student: { id: st.id, name: st.name },
    link: name ? `https://t.me/${name}?start=${code}` : null,
    ready: parents !== null, // jadval bazada bormi
    parents: (parents || []).map((p) => ({ id: p.id, name: p.parent_name, telegramId: p.parent_telegram_id, consent: !!p.consent_at, approved: !!p.approved_at, stopped: !!p.stopped_at, at: p.created_at })),
    preview: P.render(data)
  });
});

router.post('/link/:id', async (req, res) => {
  const id = String(req.params.id).slice(0, 40);
  const { data: link, error } = await supabase.from('parent_links').select('id, student_id').eq('id', id).maybeSingle();
  if (error) { if (P.missingTable(error)) return fail(res, 409, 'Ota-ona jadvallari hali yaratilmagan.'); throw error; }
  if (!link) return fail(res, 404, 'Topilmadi.');
  const { data: st } = await supabase.from('students').select('id, teacher_id').eq('id', link.student_id).maybeSingle();
  if (!mayOpen(req.staff, st)) return fail(res, 403, "Ruxsat yo'q.");
  const done = await P.approve(id, req.staff.id, !!req.body?.ok);
  if (done) {
    const text = req.body?.ok ? "✅ Ustoz tasdiqladi. Har yakshanba soat 19:00 da farzandingiz haftalik hisobotini olasiz." : "Ustoz bu ulanishni to'xtatdi. Savol bo'lsa, ustozga yozing.";
    require('../bot').bot.telegram.sendMessage(done.parent_telegram_id, text).catch(() => {});
  }
  res.json({ success: true });
});

module.exports = router;
