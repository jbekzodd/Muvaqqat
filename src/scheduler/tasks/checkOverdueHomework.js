const { supabase } = require('../../config/database');
const { bot } = require('../../bot');
const logger = require('../../utils/logger');

const checkOverdueHomework = async () => {
  try {
    const now = new Date().toISOString();

    // O'tib ketgan va hali tugallanmagan vazifalarni olish
    const { data: overdueHomework, error } = await supabase
      .from('homeworks')
      .select(`
        id,
        student_id,
        title,
        due_date,
        status
      `)
      .lt('due_date', now)
      .neq('status', 'completed');

    if (error) {
      throw error;
    }

    if (!overdueHomework || overdueHomework.length === 0) {
      logger.info("O'tib ketgan vazifa yo'q");
      return;
    }

    let notifiedCount = 0;

    for (const hw of overdueHomework) {
      try {
        // O'quvchini Supabase'dan olish
        let student = null;

        if (hw.student_id) {
          const { data, error: studentError } = await supabase
            .from('students')
            .select('id, name, telegram_id')
            .eq('id', hw.student_id)
            .maybeSingle();

          if (studentError) {
            logger.warn(
              `O'quvchini olishda xato: ${studentError.message}`
            );
          } else {
            student = data;
          }
        }

        // Statusni overdue qilish
        const { error: updateError } = await supabase
          .from('homeworks')
          .update({
            status: 'overdue',
            updated_at: new Date().toISOString()
          })
          .eq('id', hw.id);

        if (updateError) {
          throw updateError;
        }

        // O'quvchiga Telegram xabar yuborish
        if (student?.telegram_id) {
          const text =
            `⚠️ *O'TIB KETGAN VAZIFA*\n\n` +
            `📝 *${hw.title}*\n` +
            `🔴 Muddat o'tib ketdi!\n` +
            `👨‍🏫 Ustoz bilan bog'lanib, bekor qilishning sababini ayting.`;

          try {
            await bot.telegram.sendMessage(
              student.telegram_id,
              text,
              {
                parse_mode: 'Markdown'
              }
            );

            notifiedCount++;
          } catch (telegramError) {
            logger.warn(
              `Xabar yuborish xatosi: ${telegramError.message}`
            );
          }
        }

        logger.info(
          `✅ O'tib ketgan vazifa belgilandi: ${hw.id}`
        );

      } catch (homeworkError) {
        logger.warn(
          `Vazifa xatosi: ${homeworkError.message}`
        );
      }
    }

    logger.info(
      `✅ ${notifiedCount} ta o'quvchiga xabar yuborildi`
    );

  } catch (error) {
    logger.error(
      `Overdue homework xatosi: ${error.message}`
    );

    logger.error(error.stack);
  }
};

module.exports = checkOverdueHomework;