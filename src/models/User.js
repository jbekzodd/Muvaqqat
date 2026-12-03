const bcrypt = require('bcryptjs');
const { supabase } = require('../config/database');

/**
 * Movaqqat User model
 * MongoDB/Mongoose o'rniga Supabase PostgreSQL ishlatiladi.
 */

const User = {
  /**
   * Barcha foydalanuvchilar
   */
  async findAll() {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return data || [];
  },

  /**
   * ID bo'yicha foydalanuvchi
   */
  async findById(id) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    return data;
  },

  /**
   * Telegram ID bo'yicha foydalanuvchi
   */
  async findByTelegramId(telegramId) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('telegram_id', telegramId)
      .maybeSingle();

    if (error) throw error;

    return data;
  },

  /**
   * Email bo'yicha foydalanuvchi
   */
  async findByEmail(email) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    if (error) throw error;

    return data;
  },

  /**
   * Parolni tekshirish
   */
  async comparePassword(enteredPassword, hashedPassword) {
    return bcrypt.compare(enteredPassword, hashedPassword);
  },

  /**
   * Yangi foydalanuvchi yaratish
   */
  async create(userData) {
    const {
      name,
      email,
      phone,
      telegramId,
      password,
      isTeacher = true,
      isAdmin = false,
      studentCount = 0,
      averageRating = 0,
      bio = null,
      chessRating = 0,
      isPremium = false,
      premiumExpires = null
    } = userData;

    if (!name || name.trim().length < 2) {
      throw new Error('Ism kamida 2 ta belgi bo‘lishi kerak');
    }

    if (!email) {
      throw new Error('Email kiritish majburiy');
    }

    if (!password || password.length < 6) {
      throw new Error('Parol kamida 6 ta belgi bo‘lishi kerak');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const { data, error } = await supabase
      .from('users')
      .insert({
        name: name.trim(),
        email: email.toLowerCase(),
        phone: phone || null,
        telegram_id: telegramId || null,
        password: hashedPassword,
        is_teacher: isTeacher,
        is_admin: isAdmin,
        student_count: studentCount,
        average_rating: averageRating,
        bio: bio || null,
        chess_rating: chessRating,
        is_premium: isPremium,
        premium_expires: premiumExpires
      })
      .select('*')
      .single();

    if (error) throw error;

    return data;
  },

  /**
   * Foydalanuvchini yangilash
   */
  async update(id, updates) {
    const dataToUpdate = {};

    if (updates.name !== undefined) {
      dataToUpdate.name = updates.name.trim();
    }

    if (updates.email !== undefined) {
      dataToUpdate.email = updates.email.toLowerCase();
    }

    if (updates.phone !== undefined) {
      dataToUpdate.phone = updates.phone;
    }

    if (updates.telegramId !== undefined) {
      dataToUpdate.telegram_id = updates.telegramId;
    }

    if (updates.password !== undefined) {
      dataToUpdate.password = await bcrypt.hash(updates.password, 10);
    }

    if (updates.isTeacher !== undefined) {
      dataToUpdate.is_teacher = updates.isTeacher;
    }

    if (updates.isAdmin !== undefined) {
      dataToUpdate.is_admin = updates.isAdmin;
    }

    if (updates.studentCount !== undefined) {
      dataToUpdate.student_count = updates.studentCount;
    }

    if (updates.averageRating !== undefined) {
      dataToUpdate.average_rating = updates.averageRating;
    }

    if (updates.bio !== undefined) {
      dataToUpdate.bio = updates.bio;
    }

    if (updates.chessRating !== undefined) {
      dataToUpdate.chess_rating = updates.chessRating;
    }

    if (updates.isPremium !== undefined) {
      dataToUpdate.is_premium = updates.isPremium;
    }

    if (updates.premiumExpires !== undefined) {
      dataToUpdate.premium_expires = updates.premiumExpires;
    }

    const { data, error } = await supabase
      .from('users')
      .update(dataToUpdate)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;

    return data;
  },

  /**
   * Foydalanuvchini o'chirish
   */
  async delete(id) {
    const { error } = await supabase
      .from('users')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return true;
  }
};

module.exports = User;