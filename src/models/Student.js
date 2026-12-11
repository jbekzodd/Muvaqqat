const { supabase } = require('../config/database');

/**
 * Movaqqat Student modeli
 * MongoDB / Mongoose o'rniga Supabase PostgreSQL ishlatiladi.
 */

const Student = {

  // =====================================================
  // BARCHA O'QUVCHILARNI OLISH
  // =====================================================

  async findAll() {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return data || [];
  },


  // =====================================================
  // ID BO'YICHA O'QUVCHI
  // =====================================================

  async findById(id) {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    return data;
  },


  // =====================================================
  // TELEGRAM ID BO'YICHA O'QUVCHI
  // =====================================================

  async findByTelegramId(telegramId) {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('telegram_id', telegramId)
      .maybeSingle();

    if (error) throw error;

    return data;
  },


  // =====================================================
  // TELEFON BO'YICHA O'QUVCHI (raqam +998... ko'rinishida)
  // =====================================================

  async findByPhone(phone) {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('phone', phone)
      .maybeSingle();

    if (error) throw error;

    return data;
  },


  // =====================================================
  // O'QITUVCHIGA TEGISHLI O'QUVCHILAR
  // =====================================================

  async findByTeacherId(teacherId) {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return data || [];
  },


  // =====================================================
  // O'QUVCHI YARATISH
  // =====================================================

  async create(studentData) {
    const {
      name,
      email = null,
      phone = null,
      telegramId = null,
      teacherId,
      chessComId = null,
      lichessId = null,
      currentRating = 0,
      ratingHistory = [],
      weakAreas = {
        tactics: 0,
        openings: 0,
        endgame: 0,
        timeManagement: 0,
        blunders: 0
      },
      progressHistory = [],
      status = 'approved'
    } = studentData;


    if (!name || name.trim().length < 2) {
      throw new Error("O'quvchi ismi kamida 2 ta belgi bo'lishi kerak");
    }

    if (!teacherId) {
      throw new Error("O'qituvchi ID majburiy");
    }


    const { data, error } = await supabase
      .from('students')
      .insert({
        name: name.trim(),
        email,
        phone,
        telegram_id: telegramId,
        teacher_id: teacherId,
        chess_com_id: chessComId,
        lichess_id: lichessId,
        current_rating: currentRating,
        rating_history: ratingHistory,
        weak_areas: weakAreas,
        progress_history: progressHistory,
        status
      })
      .select('*')
      .single();


    if (error) throw error;

    return data;
  },


  // =====================================================
  // O'QUVCHINI YANGILASH
  // =====================================================

  async update(id, updates) {
    const dataToUpdate = {};


    if (updates.name !== undefined) {
      dataToUpdate.name = updates.name.trim();
    }

    if (updates.email !== undefined) {
      dataToUpdate.email = updates.email;
    }

    if (updates.phone !== undefined) {
      dataToUpdate.phone = updates.phone;
    }

    if (updates.telegramId !== undefined) {
      dataToUpdate.telegram_id = updates.telegramId;
    }

    if (updates.teacherId !== undefined) {
      dataToUpdate.teacher_id = updates.teacherId;
    }

    if (updates.status !== undefined) {
      dataToUpdate.status = updates.status;
      if (updates.status === 'approved') dataToUpdate.approved_at = new Date().toISOString();
    }

    if (updates.chessComId !== undefined) {
      dataToUpdate.chess_com_id = updates.chessComId;
    }

    if (updates.lichessId !== undefined) {
      dataToUpdate.lichess_id = updates.lichessId;
    }

    if (updates.currentRating !== undefined) {
      dataToUpdate.current_rating = updates.currentRating;
    }

    if (updates.ratingHistory !== undefined) {
      dataToUpdate.rating_history = updates.ratingHistory;
    }

    if (updates.weakAreas !== undefined) {
      dataToUpdate.weak_areas = updates.weakAreas;
    }

    if (updates.progressHistory !== undefined) {
      dataToUpdate.progress_history = updates.progressHistory;
    }


    const { data, error } = await supabase
      .from('students')
      .update(dataToUpdate)
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return data;
  },


  // =====================================================
  // RATING YANGILASH
  // =====================================================

  async updateRating(id, newRating) {
    const student = await this.findById(id);

    if (!student) {
      throw new Error("O'quvchi topilmadi");
    }


    const history = Array.isArray(student.rating_history)
      ? [...student.rating_history]
      : [];


    history.push({
      date: new Date().toISOString(),
      rating: newRating
    });


    const { data, error } = await supabase
      .from('students')
      .update({
        current_rating: newRating,
        rating_history: history
      })
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return data;
  },


  // =====================================================
  // ZAIF TOMONLARNI YANGILASH
  // =====================================================

  async updateWeakAreas(id, weakAreas) {
    const student = await this.findById(id);

    if (!student) {
      throw new Error("O'quvchi topilmadi");
    }


    const currentWeakAreas = student.weak_areas || {};

    const updatedWeakAreas = {
      ...currentWeakAreas,
      ...weakAreas
    };


    const { data, error } = await supabase
      .from('students')
      .update({
        weak_areas: updatedWeakAreas
      })
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return data;
  },


  // =====================================================
  // PROGRESS TARIXIGA QO'SHISH
  // =====================================================

  async addProgressHistory(id, progress) {
    const student = await this.findById(id);

    if (!student) {
      throw new Error("O'quvchi topilmadi");
    }


    const history = Array.isArray(student.progress_history)
      ? [...student.progress_history]
      : [];


    history.push({
      date: new Date().toISOString(),
      ...progress
    });


    const { data, error } = await supabase
      .from('students')
      .update({
        progress_history: history
      })
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return data;
  },


  // =====================================================
  // O'QUVCHINI O'CHIRISH
  // =====================================================

  async delete(id) {
    const { error } = await supabase
      .from('students')
      .delete()
      .eq('id', id);


    if (error) throw error;

    return true;
  }

};


module.exports = Student;