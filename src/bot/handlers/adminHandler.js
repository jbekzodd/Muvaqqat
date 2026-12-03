const { Markup } = require('telegraf');
const logger = require('../../utils/logger');

const Student = require('../../models/Student');
const Lesson = require('../../models/Lesson');
const Homework = require('../../models/Homework');


// =====================================================
// ADMIN TEKSHIRUVI
// =====================================================

const isAdmin = (ctx) => {
  const username = ctx.from?.username;

  return username === 'jovliyev_bekzod';
};


// =====================================================
// ADMIN PANEL
// =====================================================

const adminHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();

    const username = ctx.from?.username;

    // Faqat admin uchun
    if (!isAdmin(ctx)) {
      return ctx.reply('❌ Siz admin emassiz!');
    }

    logger.info(`Admin panel ochildi: ${username}`);


    // =================================================
    // SUPABASE'DAN MA'LUMOTLARNI OLISH
    // =================================================

    const students = await Student.findAll();
    const lessons = await Lesson.findAll();
    const homework = await Homework.findAll();


    const studentCount = students.length;
    const lessonCount = lessons.length;
    const homeworkCount = homework.length;

    const completedHomework = homework.filter(
      hw => hw.status === 'completed'
    ).length;


    // =================================================
    // ADMIN MATNI
    // =================================================

    const text =
      `👑 *ADMIN BOSHQARUV PANELI*\n\n` +

      `*📊 Jami statistika:*\n` +
      `👥 O'quvchilar: ${studentCount}\n` +
      `📚 Darslar: ${lessonCount}\n` +
      `📝 Vazifalar: ${homeworkCount}\n` +
      `✅ Tugallangan vazifalar: ${completedHomework}\n\n` +

      `*Kerakli bo'limni tanlang:*`;


    return ctx.editMessageText(text, {
      parse_mode: 'Markdown',

      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            '👥 O\'quvchilar',
            'admin_students'
          )
        ],

        [
          Markup.button.callback(
            '📚 Darslar',
            'admin_lessons'
          )
        ],

        [
          Markup.button.callback(
            '📝 Vazifalar',
            'admin_homework'
          )
        ],

        [
          Markup.button.callback(
            '📊 Statistika',
            'admin_stats'
          )
        ],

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
      `Admin handler xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      await ctx.reply('❌ Xatolik yuz berdi');
    } catch (replyError) {
      logger.error(
        `Admin xabar yuborish xatosi: ${replyError.message}`
      );
    }
  }
};


// =====================================================
// ADMIN — O'QUVCHILAR
// =====================================================

const adminStudentsHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();


    if (!isAdmin(ctx)) {
      return ctx.reply('❌ Siz admin emassiz!');
    }


    // Supabase'dan barcha o'quvchilar
    const students = await Student.findAll();


    // Eng yangi 10 ta o'quvchi
    const limitedStudents = students.slice(0, 10);


    if (limitedStudents.length === 0) {
      return ctx.editMessageText(
        '❌ O\'quvchi topilmadi',
        {
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback(
                '◀️ Admin Panel',
                'btn_admin_panel'
              )
            ]
          ])
        }
      );
    }


    let text =
      `👥 *O'QUVCHILAR* (Eng yangilari)\n\n`;


    for (let i = 0; i < limitedStudents.length; i++) {

      const student = limitedStudents[i];


      // Ustoz nomi
      let teacherName = "Noma'lum";


      if (student.teacherId) {

        const { supabase } = require('../../config/database');

        const { data: teacher, error } = await supabase
          .from('users')
          .select('name')
          .eq('id', student.teacherId)
          .maybeSingle();


        if (!error && teacher) {
          teacherName = teacher.name;
        }
      }


      const createdDate = student.createdAt
        ? new Date(student.createdAt).toLocaleDateString('uz-UZ')
        : 'Nomaʼlum';


      text +=
        `${i + 1}. *${student.name}*\n`;

      text +=
        `   Ustoz: ${teacherName}\n`;

      text +=
        `   Reyting: ${student.currentRating || 0}\n`;

      text +=
        `   Yaratilgan: ${createdDate}\n\n`;
    }


    return ctx.editMessageText(text, {
      parse_mode: 'Markdown',

      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            '◀️ Admin Panel',
            'btn_admin_panel'
          )
        ]
      ])
    });


  } catch (error) {

    logger.error(
      `Admin students xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      await ctx.reply('❌ Xatolik yuz berdi');
    } catch (replyError) {
      logger.error(
        `Xabar yuborish xatosi: ${replyError.message}`
      );
    }
  }
};


// =====================================================
// ADMIN — STATISTIKA
// =====================================================

const adminStatsHandler = async (ctx) => {
  try {
    await ctx.answerCbQuery();


    if (!isAdmin(ctx)) {
      return ctx.reply('❌ Siz admin emassiz!');
    }


    // =================================================
    // SUPABASE'DAN MA'LUMOTLAR
    // =================================================

    const students = await Student.findAll();
    const lessons = await Lesson.findAll();
    const homework = await Homework.findAll();


    // =================================================
    // REYTING STATISTIKASI
    // =================================================

    const avgRating = students.length > 0
      ? Math.round(
          students.reduce(
            (sum, student) =>
              sum + Number(student.currentRating || 0),
            0
          ) / students.length
        )
      : 0;


    // =================================================
    // DARS STATISTIKASI
    // =================================================

    const completedLessons = lessons.filter(
      lesson => lesson.status === 'completed'
    ).length;


    const upcomingLessons = lessons.filter(
      lesson => lesson.status === 'scheduled'
    ).length;


    // =================================================
    // VAZIFA STATISTIKASI
    // =================================================

    const completedHw = homework.filter(
      hw => hw.status === 'completed'
    ).length;


    const completionRate = homework.length > 0
      ? Math.round(
          (completedHw / homework.length) * 100
        )
      : 0;


    // =================================================
    // STATISTIKA MATNI
    // =================================================

    const text =
      `📊 *STATISTIKA*\n\n` +

      `*O'quvchilar:*\n` +
      `Jami: ${students.length}\n` +
      `Avg Reyting: ${avgRating}\n\n` +

      `*Darslar:*\n` +
      `Tugallangan: ${completedLessons}\n` +
      `Kelasi: ${upcomingLessons}\n` +
      `Jami: ${lessons.length}\n\n` +

      `*Vazifalar:*\n` +
      `Tugallangan: ${completedHw}/${homework.length}\n` +
      `Foiz: ${completionRate}%\n\n` +

      `*📈 Sistema sog'lom!*`;


    return ctx.editMessageText(text, {
      parse_mode: 'Markdown',

      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            '◀️ Admin Panel',
            'btn_admin_panel'
          )
        ]
      ])
    });


  } catch (error) {

    logger.error(
      `Admin stats xatosi: ${error.message}`
    );

    logger.error(error.stack);

    try {
      await ctx.reply('❌ Xatolik yuz berdi');
    } catch (replyError) {
      logger.error(
        `Xabar yuborish xatosi: ${replyError.message}`
      );
    }
  }
};


// =====================================================
// EXPORT
// =====================================================

module.exports = {
  adminHandler,
  adminStudentsHandler,
  adminStatsHandler
};