const axios = require('axios');
const { supabase } = require('../config/database');

/**
 * Guruhlar: doimiy haftalik jadval (masalan, toq kunlar 18:00),
 * a'zolar, davomat va Toshkent vaqti bilan hisob-kitob.
 */

const TZ = 'Asia/Tashkent';
const DAY_NAMES = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
const DAY_SHORT = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];

const fail = (message, status = 400) => { const e = new Error(message); e.status = status; e.expose = true; throw e; };

// Toshkentdagi hozirgi sana, hafta kuni (1–7) va kun boshidan daqiqalar
const nowTashkent = (date = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23'
  }).formatToParts(date).map((x) => [x.type, x.value]));
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: wd, minutes: Number(p.hour) * 60 + Number(p.minute) };
};

const toMinutes = (hhmm) => {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};

// "2026-12-08" + "18:00" (Toshkent) -> Date
const atTashkent = (day, hhmm) => new Date(`${day}T${hhmm.padStart(5, '0')}:00+05:00`);

const scheduleText = (g) => {
  const days = (g.days || []).slice().sort();
  const label = JSON.stringify(days) === '[1,3,5]' ? 'Toq kunlar (Du, Chor, Ju)'
    : JSON.stringify(days) === '[2,4,6]' ? 'Juft kunlar (Se, Pay, Sha)'
      : days.map((d) => DAY_SHORT[d]).join(', ');
  return `${label || 'kun belgilanmagan'} · ${g.start_time}`;
};

// ---------------- Guruhlar ----------------

const list = async ({ teacherId = null, activeOnly = false } = {}) => {
  let q = supabase.from('groups').select('*, group_members(student_id)').order('name');
  if (teacherId) q = q.eq('teacher_id', teacherId);
  if (activeOnly) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw error;
  return data.map(({ group_members: gm, ...g }) => ({ ...g, memberIds: (gm || []).map((m) => m.student_id) }));
};

const get = async (id) => {
  const { data, error } = await supabase.from('groups').select('*, group_members(student_id)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { group_members: gm, ...g } = data;
  return { ...g, memberIds: (gm || []).map((m) => m.student_id) };
};

const clean = (b) => {
  const out = {};
  if (b.name !== undefined) {
    if (String(b.name).trim().length < 1) fail('Guruh nomini yozing.');
    out.name = String(b.name).trim().slice(0, 40);
  }
  if (b.teacher_id !== undefined) out.teacher_id = b.teacher_id || null;
  if (b.days !== undefined) {
    const days = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter((d) => d >= 1 && d <= 7))].sort();
    if (!days.length) fail('Dars kunlarini belgilang.');
    out.days = days;
  }
  if (b.start_time !== undefined) {
    if (toMinutes(b.start_time) === null) fail("Vaqtni SS:DD ko'rinishida yozing, masalan 18:00.");
    const [h, m] = b.start_time.split(':');
    out.start_time = `${h.padStart(2, '0')}:${m}`;
  }
  if (b.duration_minutes !== undefined) out.duration_minutes = Math.max(15, Math.min(300, Number(b.duration_minutes) || 90));
  if (b.meeting_link !== undefined) {
    let link = String(b.meeting_link || '').trim();
    if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
    out.meeting_link = link || null;
  }
  if (b.games_required !== undefined) out.games_required = Math.max(0, Math.min(10, Number(b.games_required) || 0));
  if (b.active !== undefined) out.active = !!b.active;
  return out;
};

const setMembers = async (groupId, studentIds) => {
  await supabase.from('group_members').delete().eq('group_id', groupId);
  const rows = [...new Set((studentIds || []).map(String))].map((sid) => ({ group_id: groupId, student_id: sid }));
  if (rows.length) {
    const { error } = await supabase.from('group_members').insert(rows);
    if (error) throw error;
  }
};

// Bitta o'quvchini guruhga qo'shish yoki chiqarish: qolganlarining yozuvi o'zgarmaydi
const setMember = async (groupId, studentId, on) => {
  const { error } = on
    ? await supabase.from('group_members').upsert({ group_id: groupId, student_id: studentId }, { onConflict: 'group_id,student_id', ignoreDuplicates: true })
    : await supabase.from('group_members').delete().eq('group_id', groupId).eq('student_id', studentId);
  if (error) throw error;
};

const create = async (b) => {
  const row = clean({ days: [1, 3, 5], start_time: '18:00', ...b });
  if (!row.name) fail('Guruh nomini yozing.');
  const { data, error } = await supabase.from('groups').insert(row).select('*').single();
  if (error) throw error;
  if (b.memberIds) await setMembers(data.id, b.memberIds);
  return get(data.id);
};

const update = async (id, b) => {
  const row = clean(b);
  if (Object.keys(row).length) {
    const { error } = await supabase.from('groups').update(row).eq('id', id);
    if (error) throw error;
  }
  if (b.memberIds) await setMembers(id, b.memberIds);
  return get(id);
};

const remove = async (id) => {
  const { error } = await supabase.from('groups').delete().eq('id', id);
  if (error) throw error;
};

const members = async (groupId) => {
  const { data, error } = await supabase.from('group_members').select('students(*)').eq('group_id', groupId);
  if (error) throw error;
  return data.map((r) => r.students).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
};

const groupsOfStudent = async (studentId) => {
  const { data, error } = await supabase.from('group_members').select('groups(*)').eq('student_id', studentId);
  if (error) throw error;
  return data.map((r) => r.groups).filter((g) => g && g.active);
};

// Bugun dars bor guruhlar
const todaysGroups = async (teacherId = null) => {
  const now = nowTashkent();
  return (await list({ teacherId, activeOnly: true }))
    .filter((g) => (g.days || []).includes(now.weekday))
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
};

// Guruhning hozir ketayotgan yoki eng yaqin darsi (bir hafta ichida)
const nextLesson = (g, now = new Date()) => {
  if (toMinutes(g.start_time) === null) return null;
  const mins = Number(g.duration_minutes) || 90;
  for (let i = -1; i <= 7; i++) {
    const { day, weekday } = nowTashkent(new Date(now.getTime() + i * 864e5));
    if (!(g.days || []).map(Number).includes(weekday)) continue;
    const start = atTashkent(day, g.start_time);
    if (start.getTime() + mins * 60000 > now.getTime()) return { start, minutes: mins, live: start <= now };
  }
  return null;
};

// Shu kundan oldingi oxirgi dars kuni (Lichess partiyalarini sanash uchun)
const previousLessonDay = (g, fromDay) => {
  const d = new Date(`${fromDay}T12:00:00+05:00`);
  for (let i = 1; i <= 14; i++) {
    const x = new Date(d.getTime() - i * 864e5);
    const n = nowTashkent(x);
    if ((g.days || []).includes(n.weekday)) return n.day;
  }
  return null;
};

// ---------------- Davomat ----------------

const attendanceOf = async (groupId, day) => {
  const { data, error } = await supabase.from('group_attendance').select('*').eq('group_id', groupId).eq('day', day);
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.student_id, r.status]));
};

const markAttendance = async (groupId, day, marks, staffId) => {
  const rows = Object.entries(marks)
    .filter(([, st]) => ['present', 'absent', 'late'].includes(st))
    .map(([student_id, status]) => ({ group_id: groupId, student_id, day, status, marked_by: staffId || null }));
  if (!rows.length) return 0;
  const { error } = await supabase.from('group_attendance').upsert(rows, { onConflict: 'group_id,student_id,day' });
  if (error) throw error;
  await require('./tanga').attendance(await get(groupId) || { id: groupId, name: 'Dars' }, day, Object.fromEntries(rows.map((r) => [r.student_id, r.status])));
  return rows.length;
};

const attendanceReport = async (groupId, days = 30) => {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const { data, error } = await supabase.from('group_attendance').select('*').eq('group_id', groupId).gte('day', since).order('day');
  if (error) throw error;
  return data;
};

// ---------------- Lichess: darslar orasida o'ynalgan rapid partiyalar ----------------
// Profildagi jami rapid partiyalar soni olinadi; dars boshida eslab qolinadi,
// keyingi dars kuni farqi — oradagi partiyalar soni.

const rapidGamesTotal = async (username) => {
  if (!username) return null;
  try {
    const res = await axios.get(`https://lichess.org/api/user/${encodeURIComponent(username)}`,
      { headers: { Accept: 'application/json' }, timeout: 10000 });
    return Number(res.data?.perfs?.rapid?.games ?? 0);
  } catch (_) {
    return null; // Lichess javob bermadi — eslatmani o'tkazib yuboramiz
  }
};

const saveSnapshot = (id, total) => supabase.from('students')
  .update({ lichess_rapid_snapshot: total, lichess_snapshot_at: new Date().toISOString() }).eq('id', id);

// Dars boshida: hozirgi sonni eslab qolish
const snapshotRapid = async (students) => {
  for (const s of students) {
    if (!s.lichess_id) continue;
    const total = await rapidGamesTotal(s.lichess_id);
    if (total !== null) await saveSnapshot(s.id, total);
  }
};

// Oxirgi darsdan beri o'ynalgan rapid partiyalar (birinchi marta — null, son eslab qolinadi)
const rapidPlayedSinceLesson = async (s) => {
  const total = await rapidGamesTotal(s.lichess_id);
  if (total === null) return null;
  if (s.lichess_rapid_snapshot === null || s.lichess_rapid_snapshot === undefined) {
    await saveSnapshot(s.id, total);
    return null;
  }
  return Math.max(0, total - s.lichess_rapid_snapshot);
};

module.exports = {
  DAY_NAMES, DAY_SHORT, nowTashkent, toMinutes, atTashkent, scheduleText,
  list, get, create, update, remove, setMembers, setMember, members, groupsOfStudent, todaysGroups, nextLesson, previousLessonDay,
  attendanceOf, markAttendance, attendanceReport, rapidGamesTotal, snapshotRapid, rapidPlayedSinceLesson
};
