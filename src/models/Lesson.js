const { supabase } = require('../config/database');

/**
 * Movaqqat Lesson modeli
 * MongoDB / Mongoose o'rniga Supabase PostgreSQL ishlatiladi.
 */

const Lesson = {

  // =====================================================
  // BARCHA DARSLARNI OLISH
  // =====================================================

  async findAll() {
    const { data, error } = await supabase
      .from('lessons')
      .select('*')
      .order('scheduled_time', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapLesson);
  },


  // =====================================================
  // ID BO'YICHA DARS
  // =====================================================

  async findById(id) {
    const { data, error } = await supabase
      .from('lessons')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    return data ? mapLesson(data) : null;
  },


  // =====================================================
  // O'QITUVCHINING DARSLARI
  // =====================================================

  async findByTeacherId(teacherId) {
    const { data, error } = await supabase
      .from('lessons')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('scheduled_time', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapLesson);
  },


  // =====================================================
  // YANGI DARS YARATISH
  // =====================================================

  async create(lessonData) {
    const {
      teacherId,
      studentIds = [],
      title,
      description = null,
      scheduledTime,
      durationMinutes = 60,
      type = 'general',
      status = 'scheduled',
      notes = null,
      materials = [],
      isOnline = false,
      meetingLink = null
    } = lessonData;


    if (!teacherId) {
      throw new Error("O'qituvchi ID majburiy");
    }

    if (!title || title.trim().length < 1) {
      throw new Error("Dars nomi majburiy");
    }

    if (!scheduledTime) {
      throw new Error("Dars vaqti majburiy");
    }


    const { data, error } = await supabase
      .from('lessons')
      .insert({
        teacher_id: teacherId,
        student_ids: studentIds,
        title: title.trim(),
        description,
        scheduled_time: scheduledTime,
        duration_minutes: durationMinutes,
        type,
        status,
        notes,
        materials,
        is_online: isOnline,
        meeting_link: meetingLink
      })
      .select('*')
      .single();


    if (error) throw error;

    return mapLesson(data);
  },


  // =====================================================
  // DARSNI YANGILASH
  // =====================================================

  async update(id, updates) {
    const dataToUpdate = {};


    if (updates.teacherId !== undefined) {
      dataToUpdate.teacher_id = updates.teacherId;
    }

    if (updates.studentIds !== undefined) {
      dataToUpdate.student_ids = updates.studentIds;
    }

    if (updates.title !== undefined) {
      dataToUpdate.title = updates.title.trim();
    }

    if (updates.description !== undefined) {
      dataToUpdate.description = updates.description;
    }

    if (updates.scheduledTime !== undefined) {
      dataToUpdate.scheduled_time = updates.scheduledTime;
    }

    if (updates.durationMinutes !== undefined) {
      dataToUpdate.duration_minutes = updates.durationMinutes;
    }

    if (updates.type !== undefined) {
      dataToUpdate.type = updates.type;
    }

    if (updates.status !== undefined) {
      dataToUpdate.status = updates.status;
    }

    if (updates.notes !== undefined) {
      dataToUpdate.notes = updates.notes;
    }

    if (updates.materials !== undefined) {
      dataToUpdate.materials = updates.materials;
    }


    const { data, error } = await supabase
      .from('lessons')
      .update(dataToUpdate)
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return mapLesson(data);
  },


  // =====================================================
  // DARSNI O'CHIRISH
  // =====================================================

  async delete(id) {
    const { error } = await supabase
      .from('lessons')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return true;
  },


  // =====================================================
  // DARSNI TUGALLANGAN DEB BELGILASH
  // =====================================================

  async complete(id) {
    const { data, error } = await supabase
      .from('lessons')
      .update({
        status: 'completed'
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;

    return mapLesson(data);
  },


  // =====================================================
  // BEKOR QILISH
  // =====================================================

  async cancel(id) {
    const { data, error } = await supabase
      .from('lessons')
      .update({
        status: 'cancelled'
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;

    return mapLesson(data);
  },


  // =====================================================
  // KELAJAKDAGI DARSLAR
  // =====================================================

  async findUpcoming(teacherId = null) {
    let query = supabase
      .from('lessons')
      .select('*')
      .eq('status', 'scheduled')
      .gte('scheduled_time', new Date().toISOString())
      .order('scheduled_time', { ascending: true });

    if (teacherId) {
      query = query.eq('teacher_id', teacherId);
    }

    const { data, error } = await query;

    if (error) throw error;

    return (data || []).map(mapLesson);
  },


  // =====================================================
  // HOZIR KETAYOTGAN VA KELAJAKDAGI DARSLAR (o'quvchi ilovasi uchun)
  // Dars boshlangach ham "Kirish" tugmasi oxirigacha turadi
  // =====================================================

  async findCurrent(now = Date.now()) {
    const { data, error } = await supabase
      .from('lessons')
      .select('*')
      .eq('status', 'scheduled')
      .gte('scheduled_time', new Date(now - 6 * 3600e3).toISOString())
      .order('scheduled_time', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapLesson)
      .filter((l) => new Date(l.scheduledTime).getTime() + (l.durationMinutes || 60) * 60000 > now);
  },


  // =====================================================
  // MA'LUM VAQT ORALIG'IDAGI DARSLAR
  // =====================================================

  async findByDateRange(startDate, endDate, teacherId = null) {
    let query = supabase
      .from('lessons')
      .select('*')
      .gte('scheduled_time', startDate)
      .lte('scheduled_time', endDate)
      .order('scheduled_time', { ascending: true });

    if (teacherId) {
      query = query.eq('teacher_id', teacherId);
    }

    const { data, error } = await query;

    if (error) throw error;

    return (data || []).map(mapLesson);
  }

};


// =========================================================
// DATABASE FORMAT -> JAVASCRIPT FORMAT
// =========================================================

function mapLesson(lesson) {
  if (!lesson) return null;

  return {
    id: lesson.id,

    teacherId: lesson.teacher_id,

    studentIds: Array.isArray(lesson.student_ids)
      ? lesson.student_ids
      : [],

    title: lesson.title,

    description: lesson.description,

    scheduledTime: lesson.scheduled_time,

    durationMinutes: lesson.duration_minutes,

    type: lesson.type,

    status: lesson.status,

    notes: lesson.notes,

    materials: Array.isArray(lesson.materials)
      ? lesson.materials
      : [],

    isOnline: !!lesson.is_online,

    meetingLink: lesson.meeting_link || null,

    createdAt: lesson.created_at,

    updatedAt: lesson.updated_at
  };
}


module.exports = Lesson;