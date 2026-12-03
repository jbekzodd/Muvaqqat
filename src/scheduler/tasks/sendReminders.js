const { supabase } = require('../../config/database');
const { bot } = require('../../bot');
const logger = require('../../utils/logger');
const { formatDateTime } = require('../../utils/helpers');

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

/**
 * Har 5 daqiqada ishlaydi. Boshlanishiga 10–15 daqiqa qolgan darslar
 * uchun o'quvchilarga eslatma yuboradi — har bir dars aynan bitta
 * oynaga tushadi, shuning uchun eslatma bir marta boradi.
 * Onlayn darsda havola ham yuboriladi.
 */
const sendReminders = async () => {
  try {
    const now = Date.now();
    const from = new Date(now + 10 * 60 * 1000).toISOString();
    const to = new Date(now + 15 * 60 * 1000).toISOString();

    const { data: lessons, error } = await supabase
      .from('lessons')
      .select('id, title, scheduled_time, duration_minutes, student_ids, is_online, meeting_link')
      .gt('scheduled_time', from)
      .lte('scheduled_time', to)
      .eq('status', 'scheduled');

    if (error) throw error;
    if (!lessons || lessons.length === 0) return;

    let sentCount = 0;

    for (const lesson of lessons) {
      const ids = Array.isArray(lesson.student_ids) ? lesson.student_ids : [];

      // Bo'sh ro'yxat = guruhdagi hamma o'quvchi
      let query = supabase.from('students').select('id, name, telegram_id');
      if (ids.length > 0) query = query.in('id', ids);
      const { data: students, error: studentsError } = await query;

      if (studentsError) {
        logger.warn(`O'quvchilarni olish xatosi: ${studentsError.message}`);
        continue;
      }

      let text =
        `🔔 <b>DARS 15 DAQIQADAN KEYIN!</b>\n\n` +
        `📚 <b>${esc(lesson.title)}</b>\n` +
        `⏰ ${formatDateTime(lesson.scheduled_time)}\n` +
        `⏱ ${lesson.duration_minutes || 60} daqiqa\n\n`;

      text += lesson.is_online && lesson.meeting_link
        ? `💻 Darsga kirish: ${esc(lesson.meeting_link)}`
        : `🏫 Tayyor bo'ling!`;

      for (const student of students || []) {
        if (!student.telegram_id) continue;
        try {
          await bot.telegram.sendMessage(student.telegram_id, text, { parse_mode: 'HTML' });
          sentCount++;
        } catch (telegramError) {
          logger.warn(`Telegram yuborish xatosi (${student.name}): ${telegramError.message}`);
        }
      }
    }

    logger.info(`✅ ${sentCount} ta dars eslatmasi yuborildi`);
  } catch (error) {
    logger.error(`Reminder xatosi: ${error.message}`);
  }
};

module.exports = sendReminders;
