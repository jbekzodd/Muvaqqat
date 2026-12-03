const { supabase } = require('../config/database');

/**
 * Movaqqat Attendance modeli
 * MongoDB / Mongoose o'rniga Supabase PostgreSQL ishlatiladi.
 */

const Attendance = {

  // =====================================================
  // BARCHA DAVOMATLARNI OLISH
  // =====================================================

  async findAll() {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map(mapAttendance);
  },


  // =====================================================
  // ID BO'YICHA DAVOMAT
  // =====================================================

  async findById(id) {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    return data ? mapAttendance(data) : null;
  },


  // =====================================================
  // DARS BO'YICHA DAVOMAT
  // =====================================================

  async findByLessonId(lessonId) {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('lesson_id', lessonId)
      .order('created_at', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapAttendance);
  },


  // =====================================================
  // O'QUVCHI BO'YICHA DAVOMAT
  // =====================================================

  async findByStudentId(studentId) {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map(mapAttendance);
  },


  // =====================================================
  // DARS + O'QUVCHI BO'YICHA BITTA DAVOMAT
  // =====================================================

  async findOne(lessonId, studentId) {
    const { data, error } = await supabase
      .from('attendance')
      .select('*')
      .eq('lesson_id', lessonId)
      .eq('student_id', studentId)
      .maybeSingle();

    if (error) throw error;

    return data ? mapAttendance(data) : null;
  },


  // =====================================================
  // YANGI DAVOMAT YARATISH
  // =====================================================

  async create(attendanceData) {
    const {
      lessonId,
      studentId,
      isPresent = false,
      arrivalTime = null,
      departureTime = null,
      notes = null,
      rating = null,
      feedback = null
    } = attendanceData;


    if (!lessonId) {
      throw new Error('Dars ID majburiy');
    }

    if (!studentId) {
      throw new Error("O'quvchi ID majburiy");
    }


    const { data, error } = await supabase
      .from('attendance')
      .insert({
        lesson_id: lessonId,
        student_id: studentId,
        is_present: isPresent,
        arrival_time: arrivalTime,
        departure_time: departureTime,
        notes,
        rating,
        feedback
      })
      .select('*')
      .single();


    if (error) throw error;

    return mapAttendance(data);
  },


  // =====================================================
  // DAVOMATNI YANGILASH
  // =====================================================

  async update(id, updates) {
    const dataToUpdate = {};


    if (updates.lessonId !== undefined) {
      dataToUpdate.lesson_id = updates.lessonId;
    }

    if (updates.studentId !== undefined) {
      dataToUpdate.student_id = updates.studentId;
    }

    if (updates.isPresent !== undefined) {
      dataToUpdate.is_present = updates.isPresent;
    }

    if (updates.arrivalTime !== undefined) {
      dataToUpdate.arrival_time = updates.arrivalTime;
    }

    if (updates.departureTime !== undefined) {
      dataToUpdate.departure_time = updates.departureTime;
    }

    if (updates.notes !== undefined) {
      dataToUpdate.notes = updates.notes;
    }

    if (updates.rating !== undefined) {
      dataToUpdate.rating = updates.rating;
    }

    if (updates.feedback !== undefined) {
      dataToUpdate.feedback = updates.feedback;
    }


    const { data, error } = await supabase
      .from('attendance')
      .update(dataToUpdate)
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return mapAttendance(data);
  },


  // =====================================================
  // KELDI DEB BELGILASH
  // =====================================================

  async markPresent(lessonId, studentId, arrivalTime = null) {

    const existing = await this.findOne(lessonId, studentId);

    const time = arrivalTime || new Date().toISOString();


    if (existing) {
      return this.update(existing.id, {
        isPresent: true,
        arrivalTime: time
      });
    }


    return this.create({
      lessonId,
      studentId,
      isPresent: true,
      arrivalTime: time
    });
  },


  // =====================================================
  // KELMADI DEB BELGILASH
  // =====================================================

  async markAbsent(lessonId, studentId) {

    const existing = await this.findOne(lessonId, studentId);


    if (existing) {
      return this.update(existing.id, {
        isPresent: false
      });
    }


    return this.create({
      lessonId,
      studentId,
      isPresent: false
    });
  },


  // =====================================================
  // CHIQIB KETISH VAQTINI BELGILASH
  // =====================================================

  async markDeparture(id, departureTime = null) {

    return this.update(id, {
      departureTime: departureTime || new Date().toISOString()
    });
  },


  // =====================================================
  // RATING VA FEEDBACK
  // =====================================================

  async addFeedback(id, rating, feedback = null) {

    if (rating !== null) {
      if (rating < 1 || rating > 5) {
        throw new Error('Rating 1 dan 5 gacha bo‘lishi kerak');
      }
    }


    return this.update(id, {
      rating,
      feedback
    });
  },


  // =====================================================
  // DAVOMATNI O'CHIRISH
  // =====================================================

  async delete(id) {
    const { error } = await supabase
      .from('attendance')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return true;
  },


  // =====================================================
  // DAVOMAT STATISTIKASI
  // =====================================================

  async getStudentStats(studentId) {

    const { data, error } = await supabase
      .from('attendance')
      .select('is_present')
      .eq('student_id', studentId);


    if (error) throw error;


    const records = data || [];

    const total = records.length;

    const present = records.filter(
      item => item.is_present === true
    ).length;

    const absent = total - present;

    const percentage = total > 0
      ? Math.round((present / total) * 100)
      : 0;


    return {
      total,
      present,
      absent,
      percentage
    };
  },


  // =====================================================
  // DARS DAVOMAT STATISTIKASI
  // =====================================================

  async getLessonStats(lessonId) {

    const { data, error } = await supabase
      .from('attendance')
      .select('is_present')
      .eq('lesson_id', lessonId);


    if (error) throw error;


    const records = data || [];

    const total = records.length;

    const present = records.filter(
      item => item.is_present === true
    ).length;

    const absent = total - present;


    return {
      total,
      present,
      absent
    };
  }

};


// =====================================================
// DATABASE FORMAT -> JAVASCRIPT FORMAT
// =====================================================

function mapAttendance(attendance) {

  if (!attendance) {
    return null;
  }


  return {

    id: attendance.id,

    lessonId: attendance.lesson_id,

    studentId: attendance.student_id,

    isPresent: attendance.is_present,

    arrivalTime: attendance.arrival_time,

    departureTime: attendance.departure_time,

    notes: attendance.notes,

    rating: attendance.rating,

    feedback: attendance.feedback,

    createdAt: attendance.created_at

  };

}


module.exports = Attendance;