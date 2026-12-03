const Student = require('../../models/Student');
const User = require('../../models/User');
const { Markup } = require('telegraf');
const logger = require('../../utils/logger');

const progressHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();

    /*
     * Hozircha loyiha arxitekturasidagi kabi birinchi o'quvchini
     * ko'rsatamiz.
     *
     * Keyingi bosqichda buni Telegram ID orqali aynan foydalanuvchining
     * profiliga bog'laymiz.
     */

    const students = await Student.findAll();

    if (!students || students.length === 0) {
      return ctx.editMessageText(
        "❌ Profil topilmadi. Iltimos ustoz bilan bog'lanib urinib ko'ring.",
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

    // Hozircha birinchi o'quvchi
    const student = students[0];

    // Ustozni Supabase'dan olish
    let teacher = null;

    if (student.teacherId) {
      teacher = await User.findById(student.teacherId);
    }

    const teacherName = teacher
      ? teacher.name
      : "Noma'lum";


    // =====================================================
    // REYTING O'ZGARISHI
    // =====================================================

    const ratingHistory = Array.isArray(student.ratingHistory)
      ? student.ratingHistory
      : [];

    let ratingChange = 0;
    let changeText = '➡️ 0';

    if (ratingHistory.length >= 2) {
      const previousRating =
        ratingHistory[ratingHistory.length - 2]?.rating;

      const lastRating =
        ratingHistory[ratingHistory.length - 1]?.rating;

      if (
        typeof previousRating === 'number' &&
        typeof lastRating === 'number'
      ) {
        ratingChange = lastRating - previousRating;

        if (ratingChange > 0) {
          changeText = `🔺 +${ratingChange}`;
        } else if (ratingChange < 0) {
          changeText = `🔻 ${ratingChange}`;
        }
      }
    }


    // =====================================================
    // ZAIF TOMONLAR
    // =====================================================

    const weakAreas = student.weakAreas || {};

    const tactics = weakAreas.tactics || 0;
    const endgame = weakAreas.endgame || 0;
    const openings = weakAreas.openings || 0;
    const timeManagement = weakAreas.timeManagement || 0;
    const blunders = weakAreas.blunders || 0;


    let text = `📊 *MENING STATISTIKAM*\n\n`;

    text += `*O'quvchi:* ${student.name}\n`;
    text += `*Ustoz:* ${teacherName}\n\n`;

    text += `⭐ *Reyting:* ${student.currentRating || 0} ${changeText}\n\n`;

    text += `*Zaif tomonlar:*\n`;

    text += `├─ 🎯 Taktika: ${tactics}%\n`;
    text += `├─ ♜ Endshpil: ${endgame}%\n`;
    text += `├─ 📖 Ochilish: ${openings}%\n`;
    text += `├─ ⏰ Vaqt: ${timeManagement}%\n`;
    text += `└─ ⚠️ Blunder: ${blunders}%\n\n`;


    // =====================================================
    // ENG ZAIF TOMONNI ANIQLASH
    // =====================================================

    const areas = [
      {
        name: 'Taktika',
        value: tactics
      },
      {
        name: 'Endshpil',
        value: endgame
      },
      {
        name: 'Ochilish',
        value: openings
      },
      {
        name: 'Vaqt boshqaruvi',
        value: timeManagement
      },
      {
        name: 'Blunder',
        value: blunders
      }
    ];


    const weakestArea = areas.reduce(
      (min, area) =>
        area.value < min.value ? area : min,
      areas[0]
    );


    text += `*🔴 Eng asosiy muammosi:* ${weakestArea.name} (${weakestArea.value}%)\n`;

    text += `*💡 Tavsiya:* Keyingi darsda "${weakestArea.name}" uchun maxsus mashq qiling.`;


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
      `Progress handler xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      return await ctx.reply(
        '❌ Statistika yuklanishida xatolik'
      );
    } catch (replyError) {
      logger.error(
        `Xatolik xabarini yuborishda xato: ${replyError.message}`
      );
    }
  }
};

module.exports = progressHandler;