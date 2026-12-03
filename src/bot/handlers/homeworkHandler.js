const Homework = require('../../models/Homework');
const Student = require('../../models/Student');
const { Markup } = require('telegraf');
const logger = require('../../utils/logger');
const { formatDate } = require('../../utils/helpers');

const homeworkHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();

    // Supabase'dan bajarilmagan vazifalarni olish
    const allHomework = await Homework.findAll();

    // Faqat tugallanmagan vazifalar
    const homework = allHomework
      .filter(hw => hw.status !== 'completed')
      .slice(0, 10);

    if (homework.length === 0) {
      return ctx.editMessageText(
        '✅ Hech qanday vazifa yo‘q!',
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

    let text = `📝 *UY VAZIFALAR*\n\n`;

    for (let i = 0; i < homework.length; i++) {
      const hw = homework[i];

      // O'quvchini Supabase'dan topish
      let student = null;

      if (hw.studentId) {
        student = await Student.findById(hw.studentId);
      }

      const studentName = student
        ? student.name
        : 'Nomaʼlum o‘quvchi';

      const dueDate = hw.dueDate
        ? formatDate(hw.dueDate)
        : 'Belgilanmagan';

      const statusEmoji = {
        assigned: '📌',
        in_progress: '⏳',
        completed: '✅',
        overdue: '🔴'
      }[hw.status] || '❓';

      const taskCount = Array.isArray(hw.tasks)
        ? hw.tasks.length
        : 0;

      text += `${i + 1}. ${statusEmoji} *${hw.title}*\n`;
      text += `   O'quvchi: ${studentName}\n`;
      text += `   Turi: ${hw.type || 'Boshqa'}\n`;
      text += `   Muddat: ${dueDate}\n`;
      text += `   Vazifalar: ${taskCount} ta\n\n`;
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
      `Homework handler xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      return await ctx.reply(
        '❌ Vazifalar yuklanishida xatolik'
      );
    } catch (replyError) {
      logger.error(
        `Xatolik xabarini yuborishda xato: ${replyError.message}`
      );
    }
  }
};

module.exports = homeworkHandler;