const { Telegraf, Markup } = require('telegraf');
const logger = require('../utils/logger');

const m = require('./handlers/manageHandler');

const bot = new Telegraf(process.env.BOT_TOKEN);

// ==================== COMMANDS ====================

bot.command('start', m.safe(m.mainMenu));
bot.command('menu', m.safe(m.mainMenu));

// ==================== MAIN MENU ====================

bot.action('btn_back', m.safe(m.mainMenu));
bot.action('btn_register', m.safe(m.registerHandler));
bot.action('btn_lessons', m.safe(m.lessonsHandler));
bot.action('btn_homework', m.safe(m.homeworkHandler));
bot.action(/^hw_done:(.+)$/, m.safe(m.homeworkDoneHandler));
bot.action('btn_stats', m.safe(m.statsHandler));
bot.action('btn_lichess', m.safe(m.lichessStart));

bot.action('btn_help', m.safe(async (ctx) => {
  try { await ctx.answerCbQuery(); } catch (_) { /* eski tugma */ }
  const admin = process.env.TELEGRAM_ADMIN || 'jovliyev_bekzod';
  return ctx.editMessageText(
    `ℹ️ <b>LIVO CHESS QO'LLANMA</b>\n\n` +
    `📚 <b>Darslar</b> — kelasi darslar, onlayn bo'lsa havolasi bilan.\n\n` +
    `📱 <b>Ro'yxatdan o'tish</b> — /start bosib, telefon raqamingizni yuboring.\n\n` +
    `📝 <b>Uy vazifalar</b> — ustoz bergan vazifalar. Bajarganingizdan keyin "✅ bajardim" tugmasini bosing.\n\n` +
    `📊 <b>Statistika</b> — reyting va vazifalar natijasi.\n\n` +
    `♟ <b>Lichess ulash</b> — akkauntingizni ulasangiz, reyting har kuni o'zi yangilanadi.\n\n` +
    `🔔 Ustoz yangi dars yoki vazifa qo'shganda bot o'zi xabar beradi.\n\n` +
    `📞 Savollar bo'yicha: @${admin}`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('◀️ Orqaga', 'btn_back')]]) }
  );
}));

// ==================== ADMIN ====================

bot.action('btn_admin_panel', m.safe(m.adminPanelHandler));
bot.action('admin_students', m.safe(m.adminStudentsHandler));
bot.action('admin_lessons', m.safe(m.lessonsHandler));
bot.action('admin_homework', m.safe(m.adminHomeworkHandler));
bot.action('admin_stats', m.safe(m.adminStatsHandler));
bot.action('admin_add_lesson', m.safe(m.addLessonStart));
bot.action('admin_add_hw', m.safe(m.addHomeworkStart));
bot.action(/^hw_to:(.+)$/, m.safe(m.homeworkTargetHandler));
bot.action(/^lesson_online:(yes|no)$/, m.safe(m.lessonOnlineHandler));
bot.action(/^lesson_cancel:(.+)$/, m.safe(m.lessonCancelHandler));
bot.action(/^lesson_cancel_ok:(.+)$/, m.safe(m.lessonCancelConfirmHandler));

// ==================== TELEFON RAQAM ====================

bot.on('contact', m.safe(m.contactHandler));

// ==================== VIDEO DARS (ustoz yuboradi) ====================

bot.on(['video', 'document'], m.safe(async (ctx) => {
  if (!m.isAdminCtx(ctx)) return;
  const v = ctx.message.video || ctx.message.document;
  if (ctx.message.document && !String(v.mime_type || '').startsWith('video/')) return;
  const school = require('../services/school');
  const lesson = await school.saveVideoDraft({ fileId: v.file_id, caption: ctx.message.caption, duration: v.duration });
  const site = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
  return ctx.reply(
    `✅ Video saqlandi: <b>${lesson.title.replace(/</g, '&lt;')}</b>\n\n` +
    `Hozircha o'quvchilarga ko'rinmaydi. Saytda nomini, kimlar ko'rishini (hamma / tanlanganlar, bepul / Premium) belgilab, “E'lon qilish”ni bosing.` +
    (site ? `\n\n${site}/admin` : '') +
    `\n\nMaslahat: videoni yuborganda izohning 1-qatoriga dars nomini yozsangiz, nomi o'zi qo'yiladi.`,
    { parse_mode: 'HTML' });
}));

// ==================== TEXT MESSAGES ====================

bot.on('text', m.safe(async (ctx) => {
  if (await m.handleText(ctx)) return;

  const text = ctx.message.text.toLowerCase();

  if (text.includes('salom') || text.includes('assalom')) {
    return ctx.reply('Va alaykum assalom! 👋 Menyu uchun /start bosing.');
  }

  return ctx.reply('❓ Menyu uchun /start bosing.');
}));

// ==================== ERROR HANDLING ====================

bot.catch(async (err, ctx) => {
  logger.error(`Bot xatosi: ${err.message}`);
  try {
    await ctx.reply('❌ Xatolik yuz berdi. Iltimos qayta urinib ko‘ring.');
  } catch (replyError) {
    logger.error(`Xatolik xabarini yuborishda xato: ${replyError.message}`);
  }
});

// ==================== BOT INITIALIZATION ====================

const initializeBot = async () => {
  await bot.telegram.deleteWebhook({ drop_pending_updates: true });

  await bot.telegram.setMyCommands([
    { command: 'start', description: 'Bosh menyu' }
  ]).catch(() => {});

  // Chat pastidagi menyu tugmasi Mini App'ni ochadi
  if (m.appUrl()) {
    await bot.telegram.setChatMenuButton({
      menuButton: { type: 'web_app', text: 'LIVO Chess', web_app: { url: m.appUrl() } }
    }).catch((e) => logger.warn(`Menyu tugmasi o'rnatilmadi: ${e.message}`));
  }

  // launch() faqat bot to'xtaganda tugaydi — kutmaymiz, lekin xatosini ushlaymiz
  bot.launch().catch((error) => {
    logger.error(`Bot polling to'xtadi: ${error.message}`);
  });

  logger.success('✅ Telegram bot ishga tushdi');
};

module.exports = {
  bot,
  initializeBot
};
