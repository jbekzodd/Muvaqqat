const { supabase } = require('../../config/database');
const logger = require('../../utils/logger');
const axios = require('axios');

const updateStats = async () => {
  try {
    // Barcha o'quvchilarni Supabase'dan olish
    const { data: students, error: studentsError } = await supabase
      .from('students')
      .select('id, name, lichess_id, chess_com_id, current_rating, rating_history');

    if (studentsError) {
      throw studentsError;
    }

    if (!students || students.length === 0) {
      logger.info("Statistika yangilash uchun o'quvchi yo'q");
      return;
    }

    let updatedCount = 0;

    for (const student of students) {
      try {
        // Lichess ID bo'lmasa o'tkazib yuboramiz
        if (!student.lichess_id) {
          continue;
        }

        // Lichess API orqali reyting olish
        const response = await axios.get(
          `https://lichess.org/api/user/${student.lichess_id}`,
          {
            headers: {
              Accept: 'application/json'
            },
            timeout: 5000
          }
        );

        // Lichess reytinglari
        const ratings = response.data?.perfs || {};

        const newRating =
          ratings.rapid?.rating ||
          ratings.blitz?.rating ||
          ratings.bullet?.rating ||
          student.current_rating ||
          0;

        const oldRating = student.current_rating || 0;

        // Reyting o'zgarmagan bo'lsa yangilamaymiz
        if (newRating === oldRating) {
          continue;
        }

        // Eski rating history
        let ratingHistory = Array.isArray(student.rating_history)
          ? [...student.rating_history]
          : [];

        // Tarixning oxirgisi doim joriy reyting bo'ladi —
        // statistika oxirgi ikkitasini solishtirib o'zgarishni ko'rsatadi
        if (ratingHistory.length === 0 && oldRating > 0) {
          ratingHistory.push({ date: new Date().toISOString(), rating: oldRating });
        }
        ratingHistory.push({
          date: new Date().toISOString(),
          rating: newRating
        });

        // Supabase'da yangilash
        const { data: updatedStudent, error: updateError } = await supabase
          .from('students')
          .update({
            current_rating: newRating,
            rating_history: ratingHistory
          })
          .eq('id', student.id)
          .select('id, name, current_rating')
          .single();

        if (updateError) {
          throw updateError;
        }

        updatedCount++;

        logger.info(
          `✅ ${updatedStudent.name} reytingi yangilandi: ${oldRating} → ${newRating}`
        );

      } catch (error) {
        logger.warn(
          `Stats update xatosi (${student.name || student.id}): ${error.message}`
        );
      }
    }

    logger.info(
      `✅ ${updatedCount} ta o'quvchining statistikasi yangilandi`
    );

  } catch (error) {
    logger.error(
      `Update stats xatosi: ${error.message}`
    );

    logger.error(error.stack);
  }
};

module.exports = updateStats;