const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Ustoz ↔ o'quvchi yozishmalari bot orqali: shaxsiy raqam kerak emas,
 * hammasi bazada saqlanadi (ega va admin ko'ra oladi).
 * Matn, rasm, ovozli xabar, video va fayl — hammasi yetkaziladi.
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const telegram = () => require('../bot').bot.telegram;

const KINDS = ['photo', 'video', 'voice', 'audio', 'document', 'video_note', 'sticker', 'animation'];
const kindOf = (m) => KINDS.find((k) => m?.[k]) || 'text';
const textOf = (m) => (m?.text || m?.caption || '').slice(0, 4000);

const save = async (row) => {
  const { error } = await supabase.from('messages').insert(row);
  if (error) logger.error(`Xabarni saqlashda xato: ${error.message}`);
};

// Ustoz yozgan xabarni o'quvchilarga yetkazish (har biriga "Javob yozish" tugmasi bilan)
const relayToStudents = async ({ staff, students, fromChatId, message, group = null }) => {
  let sent = 0;
  const kind = kindOf(message);
  const header = `✉️ <b>${esc(staff.name)}</b>${group ? ` · ${esc(group.name)} guruh` : ''}:`;
  for (const s of students) {
    if (!s.telegram_id) { await save({ direction: 'to_student', staff_id: staff.id, student_id: s.id, group_id: group?.id || null, kind, text: textOf(message), delivered: false }); continue; }
    try {
      await telegram().sendMessage(s.telegram_id, header, { parse_mode: 'HTML' });
      await telegram().copyMessage(s.telegram_id, fromChatId, message.message_id, {
        reply_markup: { inline_keyboard: [[{ text: '↩️ Javob yozish', callback_data: `rs:${staff.id}` }]] }
      });
      sent++;
      await save({ direction: 'to_student', staff_id: staff.id, student_id: s.id, group_id: group?.id || null, kind, text: textOf(message) });
    } catch (_) {
      await save({ direction: 'to_student', staff_id: staff.id, student_id: s.id, group_id: group?.id || null, kind, text: textOf(message), delivered: false });
    }
  }
  return sent;
};

// O'quvchi yozgan xabarni ustozga yetkazish
const relayToStaff = async ({ student, staff, fromChatId, message, groupName = null }) => {
  const kind = kindOf(message);
  let ok = false;
  if (staff.telegram_id) {
    try {
      await telegram().sendMessage(staff.telegram_id,
        `💬 <b>${esc(student.name)}</b>${groupName ? ` (${esc(groupName)} guruh)` : ''} yozdi:`, { parse_mode: 'HTML' });
      await telegram().copyMessage(staff.telegram_id, fromChatId, message.message_id, {
        reply_markup: { inline_keyboard: [[{ text: '↩️ Javob berish', callback_data: `rt:${student.id}` }]] }
      });
      ok = true;
    } catch (_) { /* ustoz botni bloklagan */ }
  }
  await save({ direction: 'to_staff', staff_id: staff.id, student_id: student.id, kind, text: textOf(message), delivered: ok });
  return ok;
};

// Saytdan matnli xabar
const sendText = async ({ staff, students, text, group = null }) => {
  let sent = 0;
  const body = `✉️ <b>${esc(staff.name)}</b>${group ? ` · ${esc(group.name)} guruh` : ''}:\n\n${esc(text)}`;
  for (const s of students) {
    let ok = false;
    if (s.telegram_id) {
      try {
        await telegram().sendMessage(s.telegram_id, body, {
          parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '↩️ Javob yozish', callback_data: `rs:${staff.id}` }]] }
        });
        ok = true; sent++;
      } catch (_) { /* bloklagan */ }
    }
    await save({ direction: 'to_student', staff_id: staff.id, student_id: s.id, group_id: group?.id || null, kind: 'text', text, delivered: ok });
  }
  return sent;
};

const history = async ({ studentId = null, staffId = null, limit = 100 } = {}) => {
  let q = supabase.from('messages').select('*, students(name), staff(name)').order('created_at', { ascending: false }).limit(limit);
  if (studentId) q = q.eq('student_id', studentId);
  if (staffId) q = q.eq('staff_id', staffId);
  const { data, error } = await q;
  if (error) throw error;
  return data.map((m) => ({
    id: m.id, direction: m.direction, kind: m.kind, text: m.text, delivered: m.delivered, at: m.created_at,
    student: m.students?.name || '—', staff: m.staff?.name || '—', studentId: m.student_id, groupId: m.group_id
  }));
};

module.exports = { relayToStudents, relayToStaff, sendText, history, kindOf };
