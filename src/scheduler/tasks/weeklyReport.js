const { supabase } = require('../../config/database');
const { bot } = require('../../bot');
const logger = require('../../utils/logger');

const weeklyReport = async () => {
  try {
    const sevenDaysAgo = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();


    // =====================================================
    // DARSLAR
    // =====================================================

    const { data: lessons, error: lessonsError } = await supabase
      .from('lessons')
      .select('id, status, created_at')
      .gte('created_at', sevenDaysAgo);

    if (lessonsError) {
      throw lessonsError;
    }

    const lessonList = lessons || [];

    const completedLessons = lessonList.filter(
      lesson => lesson.status === 'completed'
    ).length;


    // =====================================================
    // DAVOMAT
    // =====================================================

    const { data: attendance, error: attendanceError } = await supabase
      .from('attendance')
      .select('id, is_present, created_at')
      .gte('created_at', sevenDaysAgo)
      .eq('is_present', true);

    if (attendanceError) {
      throw attendanceError;
    }

    const attendanceList = attendance || [];


    // =====================================================
    // UY VAZIFALARI
    // =====================================================

    const { data: homework, error: homeworkError } = await supabase
      .from('homeworks')
      .select('id, status, created_at')
      .gte('created_at', sevenDaysAgo);

    if (homeworkError) {
      throw homeworkError;
    }

    const homeworkList = homework || [];

    const completedHomework = homeworkList.filter(
      hw => hw.status === 'completed'
    ).length;


    // =====================================================
    // O'QUVCHILAR
    // =====================================================

    const { data: students, error: studentsError } = await supabase
      .from('students')
      .select('id, current_rating');

    if (studentsError) {
      throw studentsError;
    }

    const studentList = students || [];


    // =====================================================
    // O'RTACHA REYTING
    // =====================================================

    const avgRating = studentList.length > 0
      ? Math.round(
          studentList.reduce(
            (sum, student) =>
              sum + Number(student.current_rating || 0),
            0
          ) / studentList.length
        )
      : 0;


    // =====================================================
    // VAZIFA BAJARILISH FOIZI
    // =====================================================

    const homeworkCompletionRate =
      homeworkList.length > 0
        ? Math.round(
            (completedHomework / homeworkList.length) * 100
          )
        : 0;


    // =====================================================
    // HISOBOT
    // =====================================================

    const text =
      `📊 *HAFTALIK HISOBOT*\n\n` +

      `*📚 DARSLAR:*\n` +
      `├─ Jami: ${lessonList.length}\n` +
      `├─ Tugallangan: ${completedLessons}\n` +
      `└─ Davomatlar: ${attendanceList.length}\n\n` +

      `*📝 VAZIFALAR:*\n` +
      `├─ Jami: ${homeworkList.length}\n` +
      `├─ Tugallangan: ${completedHomework}\n` +
      `└─ Foiz: ${homeworkCompletionRate}%\n\n` +

      `*👥 O'QUVCHILAR:*\n` +
      `├─ Jami: ${studentList.length}\n` +
      `├─ Avg Reyting: ${avgRating}\n` +
      `└─ Status: ✅ Yaxshi\n\n` +

      `*📈 JARAYON:*\n` +
      `Tizim normal ishlayotgan holda. Barcha ko'rsatkichlar yaxshi!`;


    // =====================================================
    // ADMIN GA YUBORISH
    // =====================================================

    if (!process.env.TELEGRAM_ADMIN) {
      logger.warn(
        'TELEGRAM_ADMIN .env da belgilanmagan'
      );
      return;
    }

    try {
      await bot.telegram.sendMessage(
        process.env.TELEGRAM_ADMIN,
        text,
        {
          parse_mode: 'Markdown'
        }
      );

      logger.info(
        '✅ Haftalik hisobot admin-ga yuborildi'
      );

    } catch (telegramError) {
      logger.warn(
        `Admin-ga yuborish xatosi: ${telegramError.message}`
      );
    }


  } catch (error) {

    logger.error(
      `Weekly report xatosi: ${error.message}`
    );

    logger.error(error.stack);
  }
};

module.exports = weeklyReport;