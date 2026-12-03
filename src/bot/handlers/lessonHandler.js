const Lesson = require('../../models/Lesson');
const User = require('../../models/User');
const { Markup } = require('telegraf');
const logger = require('../../utils/logger');
const { formatDateTime } = require('../../utils/helpers');

const lessonHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();

    // Kelasi darslarni Supabase'dan olish
    const lessons = await Lesson.findUpcoming();

    // Faqat dastlabki 5 ta dars
    const limitedLessons = lessons.slice(0, 5);

    if (limitedLessons.length === 0) {
      return ctx.editMessageText(
        '❌ Hech qanday dars topilmadi',
        {
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback(
                '◀️ Orqaga',
                'btn_back'
              )
            ]
          ])
        }
      );
    }

    let text = `📚 *KELASI DARSLAR*\n\n`;

    for (let i = 0; i < limitedLessons.length; i++) {
      const lesson = limitedLessons[i];

      // O'qituvchini Supabase'dan olish
      let teacher = null;

      if (lesson.teacherId) {
        teacher = await User.findById(lesson.teacherId);
      }

      const teacherName = teacher
        ? teacher.name
        : 'Nomaʼlum o‘qituvchi';

      const time = formatDateTime(
        lesson.scheduledTime
      );

      const studentCount = Array.isArray(lesson.studentIds)
        ? lesson.studentIds.length
        : 0;

      text += `${i + 1}. *${lesson.title}*\n`;

      text += `   👨‍🏫 ${teacherName}\n`;

      text += `   ⏰ ${time}\n`;

      text += `   👥 O'quvchilar: ${studentCount}\n`;

      text += `   📝 ${lesson.type || 'Umumiy'}\n`;

      text += `   ⏱ ${lesson.durationMinutes || 60} daqiqa\n\n`;
    }

    return ctx.editMessageText(text, {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            '◀️ Orqaga',
            'btn_back'
          )
        ]
      ])
    });

  } catch (error) {

    logger.error(
      `Lesson handler xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      return await ctx.reply(
        '❌ Darslar yuklanishida xatolik'
      );
    } catch (replyError) {
      logger.error(
        `Xatolik xabarini yuborishda xato: ${replyError.message}`
      );
    }
  }
};

module.exports = lessonHandler;