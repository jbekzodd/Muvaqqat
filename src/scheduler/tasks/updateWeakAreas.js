const { supabase } = require('../../config/database');
const logger = require('../../utils/logger');

const updateWeakAreas = async () => {
  try {
    // Barcha o'quvchilarni olish
    const { data: students, error: studentsError } = await supabase
      .from('students')
      .select(`
        id,
        name,
        current_rating,
        weak_areas,
        progress_history
      `);

    if (studentsError) {
      throw studentsError;
    }

    if (!students || students.length === 0) {
      logger.info(
        "Zaif tomonlarni yangilash uchun o'quvchi yo'q"
      );
      return;
    }

    let updatedCount = 0;

    for (const student of students) {
      try {
        // O'quvchining oxirgi 20 ta tugallangan vazifasini olish
        const { data: homeworks, error: homeworkError } = await supabase
          .from('homeworks')
          .select(`
            id,
            type,
            score,
            completed_date
          `)
          .eq('student_id', student.id)
          .eq('status', 'completed')
          .order('completed_date', {
            ascending: false
          })
          .limit(20);

        if (homeworkError) {
          throw homeworkError;
        }

        if (!homeworks || homeworks.length === 0) {
          continue;
        }

        // Tur bo'yicha muvaffaqiyat foizini hisoblash
        const stats = {};

        const types = [
          'tactics',
          'endgame',
          'opening',
          'analysis'
        ];

        for (const type of types) {
          const typeHomeworks = homeworks.filter(
            (homework) => homework.type === type
          );

          if (typeHomeworks.length === 0) {
            continue;
          }

          const solved = typeHomeworks.filter(
            (homework) => Number(homework.score || 0) >= 70
          ).length;

          const percentage = Math.round(
            (solved / typeHomeworks.length) * 100
          );

          stats[type] = percentage;
        }

        // Eski weak_areas ni olish
        const oldWeakAreas =
          student.weak_areas &&
          typeof student.weak_areas === 'object'
            ? student.weak_areas
            : {};

        // Zaif tomonlarni hisoblash
        // Past natija = yuqori zaiflik foizi
        const weakAreas = {
          tactics:
            100 - (stats.tactics ?? 50),

          endgame:
            100 - (stats.endgame ?? 50),

          openings:
            100 - (stats.opening ?? 50),

          timeManagement:
            oldWeakAreas.timeManagement ?? 0,

          blunders:
            oldWeakAreas.blunders ?? 0
        };

        // Progress tarixini olish
        const progressHistory =
          Array.isArray(student.progress_history)
            ? [...student.progress_history]
            : [];

        // Yangi tarix yozuvi
        progressHistory.push({
          date: new Date().toISOString(),
          rating: student.current_rating || 0,
          weakAreas
        });

        // Supabase'da o'quvchini yangilash
        const { error: updateError } = await supabase
          .from('students')
          .update({
            weak_areas: weakAreas,
            progress_history: progressHistory,
            updated_at: new Date().toISOString()
          })
          .eq('id', student.id);

        if (updateError) {
          throw updateError;
        }

        updatedCount++;

        logger.info(
          `✅ ${student.name} zaif tomonlari yangilandi`
        );

      } catch (error) {
        logger.warn(
          `O'quvchi yangilashda xatolik (${student.name || student.id}): ${error.message}`
        );
      }
    }

    logger.info(
      `✅ ${updatedCount} ta o'quvchining zaif tomonlari yangilandi`
    );

  } catch (error) {
    logger.error(
      `Update weak areas xatosi: ${error.message}`
    );

    logger.error(error.stack);
  }
};

module.exports = updateWeakAreas;