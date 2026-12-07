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
      `📊 <b>HAFTALIK HISOBOT</b> (oxirgi 7 kun)

` +
      `<b>📚 Darslar:</b> ${lessonList.length} ta, tugallangan ${completedLessons}
` +
      `<b>🙋 Davomat:</b> ${attendanceList.length}

` +
      `<b>📝 Vazifalar:</b> ${homeworkList.length} ta berildi, ${completedHomework} tasi bajarildi (${homeworkCompletionRate}%)

` +
      `<b>👥 O'quvchilar:</b> ${studentList.length}, o'rtacha reyting ${avgRating}`;

    // TELEGRAM_ADMIN — username; Telegram esa raqamli chat ID talab qiladi.
    // Ustoz /start bosganda uning ID'si users jadvaliga yoziladi.
    const { data: teacher } = await supabase
      .from('users')
      .select('telegram_id')
      .eq('is_admin', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!teacher?.telegram_id) {
      logger.warn('Haftalik hisobot: ustoz hali botda /start bosmagan');
      return;
    }

    await bot.telegram.sendMessage(teacher.telegram_id, text, { parse_mode: 'HTML' });
    logger.info('✅ Haftalik hisobot ustozga yuborildi');

  } catch (error) {

    logger.error(
      `Weekly report xatosi: ${error.message}`
    );

    logger.error(error.stack);
  }
};

module.exports = weeklyReport;