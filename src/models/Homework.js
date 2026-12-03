const { supabase } = require('../config/database');

/**
 * Movaqqat Homework modeli
 * MongoDB / Mongoose o'rniga Supabase PostgreSQL ishlatiladi.
 */

const Homework = {

  // =====================================================
  // BARCHA VAZIFALARNI OLISH
  // =====================================================

  async findAll() {
    const { data, error } = await supabase
      .from('homeworks')
      .select('*')
      .order('due_date', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapHomework);
  },


  // =====================================================
  // ID BO'YICHA VAZIFA
  // =====================================================

  async findById(id) {
    const { data, error } = await supabase
      .from('homeworks')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    return data ? mapHomework(data) : null;
  },


  // =====================================================
  // O'QUVCHINING VAZIFALARI
  // =====================================================

  async findByStudentId(studentId) {
    const { data, error } = await supabase
      .from('homeworks')
      .select('*')
      .eq('student_id', studentId)
      .order('due_date', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapHomework);
  },


  // =====================================================
  // DARS BO'YICHA VAZIFALAR
  // =====================================================

  async findByLessonId(lessonId) {
    const { data, error } = await supabase
      .from('homeworks')
      .select('*')
      .eq('lesson_id', lessonId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map(mapHomework);
  },


  // =====================================================
  // YANGI VAZIFA YARATISH
  // =====================================================

  async create(homeworkData) {
    const {
      studentId,
      lessonId = null,
      title,
      description = null,
      type = 'tactics',
      tasks = [],
      status = 'assigned',
      dueDate,
      completedDate = null,
      score = null,
      feedback = null
    } = homeworkData;


    if (!studentId) {
      throw new Error("O'quvchi ID majburiy");
    }

    if (!title || title.trim().length < 1) {
      throw new Error("Vazifa nomi majburiy");
    }

    if (!dueDate) {
      throw new Error("Vazifaning oxirgi muddati majburiy");
    }


    const { data, error } = await supabase
      .from('homeworks')
      .insert({
        student_id: studentId,
        lesson_id: lessonId,
        title: title.trim(),
        description,
        type,
        tasks,
        status,
        due_date: dueDate,
        completed_date: completedDate,
        score,
        feedback
      })
      .select('*')
      .single();


    if (error) throw error;

    return mapHomework(data);
  },


  // =====================================================
  // VAZIFANI YANGILASH
  // =====================================================

  async update(id, updates) {
    const dataToUpdate = {};


    if (updates.studentId !== undefined) {
      dataToUpdate.student_id = updates.studentId;
    }

    if (updates.lessonId !== undefined) {
      dataToUpdate.lesson_id = updates.lessonId;
    }

    if (updates.title !== undefined) {
      dataToUpdate.title = updates.title.trim();
    }

    if (updates.description !== undefined) {
      dataToUpdate.description = updates.description;
    }

    if (updates.type !== undefined) {
      dataToUpdate.type = updates.type;
    }

    if (updates.tasks !== undefined) {
      dataToUpdate.tasks = updates.tasks;
    }

    if (updates.status !== undefined) {
      dataToUpdate.status = updates.status;
    }

    if (updates.dueDate !== undefined) {
      dataToUpdate.due_date = updates.dueDate;
    }

    if (updates.completedDate !== undefined) {
      dataToUpdate.completed_date = updates.completedDate;
    }

    if (updates.score !== undefined) {
      dataToUpdate.score = updates.score;
    }

    if (updates.feedback !== undefined) {
      dataToUpdate.feedback = updates.feedback;
    }


    const { data, error } = await supabase
      .from('homeworks')
      .update(dataToUpdate)
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return mapHomework(data);
  },


  // =====================================================
  // VAZIFANI TUGALLANGAN DEB BELGILASH
  // =====================================================

  async complete(id, score = null, feedback = null) {

    const updateData = {
      status: 'completed',
      completed_date: new Date().toISOString()
    };


    if (score !== null) {
      updateData.score = score;
    }

    if (feedback !== null) {
      updateData.feedback = feedback;
    }


    const { data, error } = await supabase
      .from('homeworks')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return mapHomework(data);
  },


  // =====================================================
  // VAZIFANI O'CHIRISH
  // =====================================================

  async delete(id) {
    const { error } = await supabase
      .from('homeworks')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return true;
  },


  // =====================================================
  // MUDDATI O'TGAN VAZIFALAR
  // =====================================================

  async findOverdue() {
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from('homeworks')
      .select('*')
      .neq('status', 'completed')
      .lt('due_date', now)
      .order('due_date', { ascending: true });

    if (error) throw error;

    return (data || []).map(mapHomework);
  },


  // =====================================================
  // BAJARILAYOTGAN VAZIFALAR
  // =====================================================

  async findInProgress(studentId = null) {
    let query = supabase
      .from('homeworks')
      .select('*')
      .eq('status', 'in_progress')
      .order('due_date', { ascending: true });

    if (studentId) {
      query = query.eq('student_id', studentId);
    }

    const { data, error } = await query;

    if (error) throw error;

    return (data || []).map(mapHomework);
  },


  // =====================================================
  // TASK YANGILASH
  // =====================================================

  async updateTask(id, taskIndex, taskData) {

    const homework = await this.findById(id);

    if (!homework) {
      throw new Error('Vazifa topilmadi');
    }


    const tasks = Array.isArray(homework.tasks)
      ? [...homework.tasks]
      : [];


    if (taskIndex < 0 || taskIndex >= tasks.length) {
      throw new Error('Task topilmadi');
    }


    tasks[taskIndex] = {
      ...tasks[taskIndex],
      ...taskData
    };


    const { data, error } = await supabase
      .from('homeworks')
      .update({
        tasks
      })
      .eq('id', id)
      .select('*')
      .single();


    if (error) throw error;

    return mapHomework(data);
  }

};


// =====================================================
// DATABASE FORMAT -> JAVASCRIPT FORMAT
// =====================================================

function mapHomework(homework) {

  if (!homework) {
    return null;
  }


  return {

    id: homework.id,

    studentId: homework.student_id,

    lessonId: homework.lesson_id,

    title: homework.title,

    description: homework.description,

    type: homework.type,

    tasks: Array.isArray(homework.tasks)
      ? homework.tasks
      : [],

    status: homework.status,

    dueDate: homework.due_date,

    completedDate: homework.completed_date,

    score: homework.score,

    feedback: homework.feedback,

    createdAt: homework.created_at,

    updatedAt: homework.updated_at

  };

}


module.exports = Homework;