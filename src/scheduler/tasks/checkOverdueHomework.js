const { supabase } = require('../../config/database');
const { bot } = require('../../bot');
const logger = require('../../utils/logger');

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

// Scheduler bilan bir xil bo'lishi kerak: '0 */6 * * *'
const WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * Har 6 soatda ishlaydi. Muddati oxirgi 6 soat ichida o'tgan va hali
 * bajarilmagan vazifalar uchun o'quvchiga eslatma, ustozga esa
 * qisqa ro'yxat yuboradi. Har bir vazifa faqat bitta oynaga tushadi,
 * shuning uchun eslatma bir marta boradi.
 */
const checkOverdueHomework = async () => {
  try {
    const now = new Date();
    const from = new Date(now.getTime() - WINDOW_MS).toISOString();

    const { data: overdue, error } = await supabase
      .from('homeworks')
      .select('id, student_id, title, due_date, students(name, telegram_id)')
      .gt('due_date', from)
      .lte('due_date', now.toISOString())
      .neq('status', 'completed');

    if (error) throw error;
    if (!overdue || overdue.length === 0) return;

    let sent = 0;
    for (const hw of overdue) {
      const chatId = hw.students?.telegram_id;
      if (!chatId) continue;
      try {
        await bot.telegram.sendMessage(chatId,
          `⏰ <b>Vazifa muddati tugadi</b>\n\n📝 <b>${esc(hw.title)}</b>\n\n` +
          `Agar bajargan bo'lsangiz — "✅ bajardim" tugmasini bosing. Bajarolmagan bo'lsangiz, ustozga yozing.`,
          {
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [[{ text: '📝 Vazifalarim', callback_data: 'btn_homework' }]] }
          });
        sent++;
      } catch (e) {
        logger.warn(`Xabar yuborish xatosi: ${e.message}`);
      }
    }

    // Ustozga umumiy ro'yxat
    const { data: teacher } = await supabase
      .from('users')
      .select('telegram_id')
      .eq('is_admin', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (teacher?.telegram_id) {
      const lines = overdue.map(h => `• ${esc(h.students?.name || '?')} — ${esc(h.title)}`).join('\n');
      await bot.telegram.sendMessage(teacher.telegram_id,
        `🔴 <b>Muddati o'tgan vazifalar</b> (${overdue.length})\n\n${lines}`,
        { parse_mode: 'HTML' }).catch(() => {});
    }

    logger.info(`✅ Muddati o'tgan ${overdue.length} ta vazifa, ${sent} ta eslatma yuborildi`);
  } catch (error) {
    logger.error(`Overdue homework xatosi: ${error.message}`);
  }
};

module.exports = checkOverdueHomework;
