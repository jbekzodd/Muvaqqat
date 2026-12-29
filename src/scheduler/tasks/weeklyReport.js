const { supabase } = require('../../config/database');
const { bot } = require('../../bot');
const staffSvc = require('../../services/staff');
const logger = require('../../utils/logger');

/**
 * Haftalik hisobot (juma 18:00) — egaga yuboriladi.
 * Hozirgi jadvallardan o'qiydi: guruhlar, guruh davomati, o'quvchilar, tanga jurnali.
 * (Avval eski bo'sh jadvallardan — lessons, attendance, homeworks — o'qib, nollar ko'rsatardi.)
 */

const DAY = 24 * 60 * 60 * 1000;
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);

const buildReport = async (now = Date.now()) => {
  const since = new Date(now - 7 * DAY);
  const sinceDay = isoDay(since);

  const [groupsRes, attRes, studentsRes, coinsRes] = await Promise.all([
    supabase.from('groups').select('id').eq('active', true),
    supabase.from('group_attendance').select('status, day').gte('day', sinceDay),
    supabase.from('students').select('id, name, status, puzzle_rating, puzzles_solved, last_active_day, created_at, current_rating'),
    supabase.from('coin_log').select('student_id, amount, reason, created_at').gte('created_at', since.toISOString())
  ]);
  for (const r of [groupsRes, attRes, studentsRes, coinsRes]) if (r.error) throw r.error;

  const groups = groupsRes.data || [];
  const att = attRes.data || [];
  const students = (studentsRes.data || []).filter((s) => s.status !== 'rejected');
  const approved = students.filter((s) => s.status === 'approved' || !s.status);
  const coins = coinsRes.data || [];

  const present = att.filter((a) => a.status === 'present').length;
  const late = att.filter((a) => a.status === 'late').length;
  const absent = att.filter((a) => a.status === 'absent').length;
  const marked = present + late + absent;
  const attRate = marked ? Math.round(((present + late) / marked) * 100) : 0;

  const activeWeek = approved.filter((s) => s.last_active_day && s.last_active_day >= sinceDay).length;
  const newStudents = students.filter((s) => s.created_at && new Date(s.created_at) >= since).length;
  const pending = students.filter((s) => s.status === 'pending').length;

  const ratings = approved.map((s) => Number(s.puzzle_rating || 0)).filter((r) => r > 0);
  const avgPuzzle = ratings.length ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0;
  const hidden = new Set(students.filter(require('../../play/hidden').isHiddenStudent).map((s) => String(s.id))); // sinov akkauntlari hisobga kirmaydi
  const coinsEarned = coins.filter((c) => Number(c.amount) > 0 && !hidden.has(String(c.student_id))).reduce((a, c) => a + Number(c.amount), 0);

  const stats = {
    groups: groups.length, present, late, absent, marked, attRate,
    students: approved.length, activeWeek, newStudents, pending, avgPuzzle, coinsEarned
  };

  const text =
    `📊 <b>HAFTALIK HISOBOT</b> (oxirgi 7 kun)\n\n` +
    `<b>👥 Faol guruhlar:</b> ${stats.groups}\n` +
    `<b>🙋 Davomat:</b> ${marked ? `${present} keldi, ${late} kechikdi, ${absent} kelmadi (${attRate}%)` : "bu hafta belgilanmagan"}\n\n` +
    `<b>🎓 O'quvchilar:</b> ${stats.students}, shundan bu hafta faol ${activeWeek}\n` +
    `<b>🆕 Yangi:</b> ${newStudents}${pending ? `, tasdiq kutmoqda ${pending}` : ''}\n` +
    `<b>🧩 Masala reytingi (o'rtacha):</b> ${avgPuzzle || '—'}\n` +
    `<b>🪙 Bu hafta yig'ilgan tanga:</b> ${coinsEarned}`;

  return { text, stats };
};

const weeklyReport = async () => {
  try {
    const { text } = await buildReport();
    // Egani Telegram ID bo'yicha topamiz (username emas).
    const owner = await staffSvc.owner();
    if (!owner?.telegram_id) {
      logger.warn("Haftalik hisobot: egada Telegram ID yo'q, botda /start bosilmagan");
      return;
    }
    await bot.telegram.sendMessage(owner.telegram_id, text, { parse_mode: 'HTML' });
    logger.info('✅ Haftalik hisobot egaga yuborildi');
  } catch (error) {
    logger.error(`Weekly report xatosi: ${error.message}`);
    logger.error(error.stack);
  }
};

module.exports = weeklyReport;
module.exports.buildReport = buildReport;
