const { supabase } = require('../../config/database');
const logger = require('../../utils/logger');
const G = require('../../services/groups');
const staffSvc = require('../../services/staff');

/**
 * Guruh darslari eslatmalari (har daqiqada tekshiriladi, Toshkent vaqti):
 *  - ertalab (08:00, dars erta bo'lsa — 2 soat oldin): o'quvchilarga "bugun soat … da darsingiz bor",
 *    bajarilmagan uy vazifalari va Lichess'da yetarli rapid partiya o'ynalmagan bo'lsa — eslatma;
 *  - 10 daqiqa oldin: ustozga, davomat tugmasi bilan;
 *  - 5 daqiqa oldin: o'quvchilarga "Kirish" tugmasi (onlayn bo'lsa havola bilan);
 *  - dars tugagach: davomat belgilanmagan bo'lsa — ustozga eslatma.
 * Har bir eslatma reminder_log orqali faqat bir marta yuboriladi.
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const telegram = () => require('../../bot').bot.telegram;
const MORNING = 8 * 60;

// true — bu eslatma hali yuborilmagan (endi yuborilgan deb belgilandi)
const once = async (key) => {
  const { error } = await supabase.from('reminder_log').insert({ key });
  if (!error) return true;
  if (error.code !== '23505') logger.warn(`Eslatma jurnali: ${error.message}`);
  return false;
};

const send = (chatId, text, extra = {}) =>
  telegram().sendMessage(chatId, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra }).catch(() => null);

const morning = async (g, day, students) => {
  const startAt = G.atTashkent(day, g.start_time);

  const { data: hws } = await supabase.from('homeworks').select('student_id,title,due_date,status')
    .in('student_id', students.map((s) => s.id)).neq('status', 'completed');

  for (const s of students) {
    if (!s.telegram_id) continue;
    let text = `☀️ Assalomu alaykum, <b>${esc(s.name)}</b>!\n\nBugun soat <b>${g.start_time}</b> da shaxmatdan darsingiz bor (${esc(g.name)} guruh).`;
    const mine = (hws || []).filter((h) => h.student_id === s.id);
    if (mine.length) {
      text += `\n\n📝 Uy vazifasi topshirilmagan:\n${mine.slice(0, 5).map((h) => `• ${esc(h.title)}`).join('\n')}\nDarsgacha bajarib, botda “✅ bajardim” ni bosing.`;
    }
    if (g.games_required > 0) {
      if (s.lichess_id) {
        const played = await G.rapidPlayedSinceLesson(s);
        if (played !== null && played < g.games_required) {
          text += `\n\n♟ Darsgacha yana <b>${g.games_required - played} ta rapid partiya</b> o'ynab keling` +
            ` (oxirgi darsdan beri ${played} ta o'ynagansiz).`;
        }
      } else {
        text += `\n\n♟ Lichess akkauntingizni ulang — partiyalaringizni ustoz ko'rib boradi (bosh menyu → “Lichess ulash”).`;
      }
    }
    await send(s.telegram_id, text);
  }
  logger.info(`☀️ Ertalabki eslatma: ${g.name} (${students.length} o'quvchi), dars ${startAt.toISOString()}`);
};

// Dars boshlanishigacha qancha qoldi
const leftText = (g) => {
  const left = G.toMinutes(g.start_time) - G.nowTashkent().minutes;
  return left > 0 ? `${left} daqiqadan keyin` : 'hozir';
};

const teacherSoon = async (g, day, students) => {
  const t = g.teacher_id ? await staffSvc.byId(g.teacher_id) : await staffSvc.owner();
  if (!t?.telegram_id) return;
  const kb = [[{ text: '✅ Davomatni belgilash', callback_data: `att:${g.id}` }]];
  if (g.meeting_link) kb.unshift([{ text: '💻 Darsga kirish', url: g.meeting_link }]);
  await send(t.telegram_id,
    `⏰ ${leftText(g)} dars: <b>${esc(g.name)}</b> guruh, soat ${g.start_time}\n👥 O'quvchilar: ${students.length}\n\n` +
    students.map((s, i) => `${i + 1}. ${esc(s.name)}`).join('\n'),
    { reply_markup: { inline_keyboard: kb } });
};

const studentsJoin = async (g, students) => {
  const when = leftText(g);
  for (const s of students) {
    if (!s.telegram_id) continue;
    const kb = g.meeting_link ? { inline_keyboard: [[{ text: '💻 Kirish', url: g.meeting_link }]] } : undefined;
    await send(s.telegram_id,
      g.meeting_link
        ? `🔔 Dars ${when} boshlanadi (${esc(g.name)}, ${g.start_time}).\nPastdagi tugma bilan darsga kiring 👇`
        : `🔔 Dars ${when} boshlanadi (${esc(g.name)}, ${g.start_time}). Kechikmang!`,
      kb ? { reply_markup: kb } : {});
  }
};

const afterLesson = async (g, day) => {
  const marked = await G.attendanceOf(g.id, day);
  if (Object.keys(marked).length) return;
  const t = g.teacher_id ? await staffSvc.byId(g.teacher_id) : await staffSvc.owner();
  if (!t?.telegram_id) return;
  await send(t.telegram_id, `📋 <b>${esc(g.name)}</b> guruh darsi tugadi — davomat hali belgilanmagan.`,
    { reply_markup: { inline_keyboard: [[{ text: '✅ Davomatni belgilash', callback_data: `att:${g.id}` }], [{ text: '📝 Vazifa berish', callback_data: `ghw:${g.id}` }]] } });
};

const groupReminders = async () => {
  const now = G.nowTashkent();
  const groups = await G.todaysGroups();
  for (const g of groups) {
    const start = G.toMinutes(g.start_time);
    if (start === null) continue;
    const m = now.minutes;
    const morningAt = Math.min(MORNING, start - 120);
    const end = start + (g.duration_minutes || 90);

    const due = [];
    if (m >= morningAt && m < start - 10) due.push('morning');
    if (m >= start - 10 && m < start + 5) due.push('teacher');
    if (m >= start - 5 && m < start + 10) due.push('join');
    if (m >= end && m < end + 120) due.push('after');
    if (!due.length) continue;

    let students = null;
    for (const kind of due) {
      if (!(await once(`${kind}:${g.id}:${now.day}`))) continue;
      students ||= await G.members(g.id);
      try {
        if (kind === 'morning') await morning(g, now.day, students);
        if (kind === 'teacher') await teacherSoon(g, now.day, students);
        if (kind === 'join') { await studentsJoin(g, students); await G.snapshotRapid(students); }
        if (kind === 'after') await afterLesson(g, now.day);
      } catch (e) {
        logger.error(`Eslatma (${kind}, ${g.name}): ${e.message}`);
      }
    }
  }
};

module.exports = groupReminders;
