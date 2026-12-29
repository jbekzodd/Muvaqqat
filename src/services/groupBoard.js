const { supabase } = require('../config/database');
const groups = require('./groups');
const { isHiddenStudent } = require('../play/hidden');

/**
 * "Guruhdagi o'rnim": guruh ichidagi reyting.
 * Ball hammaga ochiq va oddiy: bajarilgan vazifa 10, darsga kelgan 5,
 * yechilgan masala 1, ketma-ket kun (seriya) 2 ball.
 * Yangi jadval kerak emas: mavjud groups, group_members, homeworks,
 * group_attendance va students ustunlaridan hisoblanadi.
 */

const POINTS = { homework: 10, attended: 5, puzzle: 1, streak: 2 };
const DAY = 864e5;

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

const score = (r) => r.hw.done * POINTS.homework + r.att.present * POINTS.attended
  + r.puzzles * POINTS.puzzle + r.streak * POINTS.streak;

// Shu hafta (dushanbadan) ichidami — Toshkent vaqti (UTC+5)
const inWeek = (d, now = Date.now()) => {
  if (!d) return false;
  const TZ = 5 * 3600 * 1000;
  const local = new Date(now + TZ);
  const dow = (local.getUTCDay() + 6) % 7; // dushanba = 0
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow) - TZ;
  const t = new Date(d).getTime();
  return t >= start && t < start + 7 * 86400000;
};

// Bitta guruh uchun to'liq jadval
// Sinov akkauntlari (JB va boshqalar) guruh reytingida ko'rinmaydi; o'zi kirsa, faqat o'ziga ko'rinadi
const board = async (group, me = null) => {
  const ids = group.memberIds || [];
  if (!ids.length) return { id: group.id, name: group.name, schedule: groups.scheduleText(group), rows: [] };
  const [{ data: studs }, { data: hws }, { data: att }] = await Promise.all([
    supabase.from('students').select('id, name, status, puzzles_solved, puzzle_rating, streak, last_active_day, current_rating, coins').in('id', ids),
    supabase.from('homeworks').select('student_id, status, due_date, completed_date, created_at').in('student_id', ids),
    supabase.from('group_attendance').select('student_id, status').eq('group_id', group.id)
  ]);
  const now = Date.now();
  const t = today();
  const rows = (studs || []).filter((s) => s.id === me || !isHiddenStudent(s)).map((s) => {
    const mine = (hws || []).filter((h) => h.student_id === s.id);
    const done = mine.filter((h) => h.status === 'completed').length;
    const late = mine.filter((h) => h.status !== 'completed' && h.due_date && new Date(h.due_date).getTime() < now).length;
    const week = mine.filter((h) => inWeek(h.due_date || h.created_at, now));
    const weekDone = week.filter((h) => h.status === 'completed').length;
    const a = (att || []).filter((x) => x.student_id === s.id);
    const r = {
      id: s.id, name: s.name,
      hw: { done, total: mine.length, late, open: mine.length - done },
      hwWeek: { done: weekDone, total: week.length, score: week.length ? Math.round((weekDone / week.length) * 100) : null },
      att: { present: a.filter((x) => x.status === 'present').length, late: a.filter((x) => x.status === 'late').length, absent: a.filter((x) => x.status === 'absent').length },
      puzzles: s.puzzles_solved || 0, puzzleRating: s.puzzle_rating || 1500,
      streak: s.last_active_day && (Date.parse(t) - Date.parse(s.last_active_day)) <= DAY ? (s.streak || 0) : 0,
      rating: s.current_rating || 0,
      lastSeen: s.last_active_day || null
    };
    // Kechikib kelgan ham kelgan hisoblanadi
    r.att.present += r.att.late;
    r.points = score(r);
    return r;
  });
  rows.sort((x, y) => y.points - x.points || y.hw.done - x.hw.done || x.name.localeCompare(y.name));
  let place = 0; let prev = null;
  rows.forEach((r, i) => { if (r.points !== prev) { place = i + 1; prev = r.points; } r.place = place; });
  return { id: group.id, name: group.name, schedule: groups.scheduleText(group), rows };
};

// O'quvchi: o'zi a'zo bo'lgan guruhlar
const forStudent = async (studentId) => {
  const mine = await groups.groupsOfStudent(studentId);
  const out = [];
  for (const g of mine) out.push(await board(await groups.get(g.id), studentId));
  return out;
};

// Ustoz: o'z guruhlari; ega va administrator: hamma faol guruhlar
const forStaff = async (staff) => {
  const all = ['owner', 'admin'].includes(staff?.staffRole);
  const list = await groups.list({ activeOnly: true, teacherId: all ? null : staff?.staffId || '00000000-0000-0000-0000-000000000000' });
  const out = [];
  for (const g of list) out.push(await board(g));
  return out;
};

module.exports = { inWeek, POINTS, score, board, forStudent, forStaff };
