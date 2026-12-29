const { Telegraf, Markup } = require('telegraf');
const logger = require('../utils/logger');

const m = require('./handlers/manageHandler');
const st = require('./handlers/staffHandler');
const aiBot = require('./aiHandler');
const hwPhoto = require('./homeworkPhoto');
const groupHw = require('./groupHomework');

const bot = new Telegraf(process.env.BOT_TOKEN);
// Hamma tugmalar rangli bo'lsin (darslar, vazifalar, admin, ustoz ekranlari ham)
require('./colorButtons').install(bot.telegram);

// Kim yozyapti: xodim bo'lsa ctx.staff (rol va ruxsatlar bilan)
bot.use(st.middleware);
// Ustoz ↔ o'quvchi yozishmasi kutilayotgan bo'lsa — har qanday xabar turi yetkaziladi
bot.use(st.relayMiddleware);

// Ota-ona havolasi (/start p...) va hisobot tugmalari — oddiy /start dan oldin
require('./handlers/parentHandler').install(bot, m.safe);
// Do'st taklif havolasi (/start r...) — ro'yxatdan o'tishdan oldin eslab qolinadi
require('./handlers/referralHandler').install(bot);
// Kitobdagi QR kod (/start bet_...): uyga vazifa beti
const betHw = require('./betHomework'); betHw.install(bot, m.safe);

// ==================== COMMANDS ====================

bot.command('start', m.safe(m.mainMenu));
bot.command('menu', m.safe(m.mainMenu));
// AI yordamchi: /ai savol (shaxsiy chatda ham, guruhda ham)
// Ega va admin uchun: AI'lar ishlayaptimi (kalitlar ko'rsatilmaydi)
bot.command('aitest', m.safe(async (ctx) => {
  if (!(m.isAdminCtx(ctx) || ['owner', 'admin'].includes(ctx.staff?.role))) return;
  await ctx.reply('🤖 AI tekshirilyapti, 10-30 soniya…');
  const ai = require('../services/aiHelper');
  const name = { gemini: 'Gemini', groq: 'Groq', mistral: 'Mistral', claude: 'Claude' };
  const rows = await ai.diagnose();
  const lines = rows.map((r) => !r.has ? `⚪ ${name[r.p]}: kalit yo'q` : r.ok ? `✅ ${name[r.p]}: ishlayapti (${(r.ms / 1000).toFixed(1)} s${r.model ? ', ' + r.model : ''})` : `❌ ${name[r.p]}: ${r.err || 'javob yo\'q'}`);
  return ctx.reply(`🤖 AI holati\n\n${lines.join('\n')}\n\nNavbat: ${ai.providers().map((p) => name[p]).join(' → ') || 'yo\'q'}`);
}));
bot.command('ai', m.safe(async (ctx) => { if (!(await aiBot.handle(ctx))) return aiBot.start(ctx); }));
bot.action('btn_ai', m.safe(aiBot.start));
// Guruh mavzusi (ustoz) va bitta tugmada hammaning statistikasi (xodim)
bot.command('mavzu', m.safe(groupHw.setTopic));
bot.command('hammasi', m.safe(groupHw.allStats));
bot.action('all_stats', m.safe(groupHw.allStats));
bot.action('ai_off', m.safe(aiBot.stop));

// ==================== MAIN MENU ====================

bot.action('btn_back', m.safe(m.mainMenu));
bot.action('btn_register', m.safe(m.registerHandler));
bot.action('btn_lessons', m.safe(m.lessonsHandler));
bot.action('btn_homework', m.safe(m.homeworkHandler));
bot.action(/^hw_done:(.+)$/, m.safe(m.homeworkDoneHandler));
bot.action(/^hw_photo:(.+)$/, m.safe(hwPhoto.start));
bot.action('hwp_cancel', m.safe(hwPhoto.cancel));
bot.action('hwp_done', m.safe(hwPhoto.done));
bot.action('btn_stats', m.safe(m.statsHandler));
bot.action('btn_lichess', m.safe(m.lichessStart));
bot.action(/^lvl:(\d+)$/, m.safe(m.levelHandler));

bot.action('btn_help', m.safe(async (ctx) => {
  try { await ctx.answerCbQuery(); } catch (_) { /* eski tugma */ }
  const admin = process.env.TELEGRAM_ADMIN || 'jovliyev_bekzod';
  return m.show(ctx,
    `ℹ️ <b>LIVO CHESS QO'LLANMA</b>\n\n` +
    `♟ <b>LIVO Chess ilovasi</b> — masalalar, tahlil doskasi, video darslar, profil va tangalar.\n\n` +
    `🗓 <b>Jadvalim</b> — darslar qaysi kun va soatda.\n` +
    `📚 <b>Darslarim</b> — kelasi darslar, onlayn bo'lsa havolasi bilan.\n\n` +
    `📝 <b>Uy vazifalarim</b> — ustoz bergan vazifalar. Daftar rasmini "📷 rasm" tugmasi bilan yuboring yoki "✅ Bajardim" ni bosing.\n` +
    `👥 <b>Guruhda</b> — daftar rasmini izohiga "vazifa" deb yozib yuboring: ustozga boradi, izoh shaxsiy chatga keladi.\n\n` +
    `📊 <b>Statistikam</b> — reyting, masalalar va vazifalar natijasi.\n\n` +
    `♟ <b>Lichess ulash</b> — reyting har kuni o'zi yangilanadi.\n` +
    `🔍 <b>O'yinimni tahlil qilish</b> — Lichess yoki LIVO Play'dagi o'yinlardan birini tanlang, kuniga 2 ta.\n\n` +
    `⚔️ <b>O'yin botida o'ynash</b> — boshqa o'quvchilar va botlar bilan o'ynash, turnirlar.\n\n` +
    `🤖 <b>AI yordamchi</b> (yoqilgan bo'lsa) — shaxmat savollariga ishora beradi, tayyor javobni aytmaydi.\n\n` +
    `✉️ <b>Ustozga yozish</b> — savolingizni ustozga yuborish.\n\n` +
    `🔔 Ustoz yangi dars yoki vazifa qo'shganda bot o'zi xabar beradi.\n\n` +
    `📞 Savollar bo'yicha: @${admin}`,
    [[Markup.button.callback('◀️ Orqaga', 'btn_back')]]
  );
}));

// ==================== O'QUVCHI: JADVAL VA USTOZGA YOZISH ====================

bot.action('btn_schedule', m.safe(st.studentSchedule));
bot.action('btn_write', m.safe(st.writeStart));
bot.action(/^rs:(.+)$/, m.safe(st.replyToStaff));        // o'quvchi -> ustoz (javob)
bot.action('relay_x', m.safe(st.relayCancel));

// ==================== XODIMLAR (ega, admin, ustoz, xodim) ====================

const staffOnly = (fn) => m.safe(async (ctx) => {
  if (!ctx.staff) { try { await ctx.answerCbQuery("Ruxsat yo'q"); } catch (_) { /* eski */ } return m.mainMenu(ctx); }
  return fn(ctx);
});
bot.action('st_help', staffOnly(st.help));
bot.action('st_today', staffOnly(st.today));
bot.action('st_groups', staffOnly(st.groupsList));
bot.action(/^gm:(.+)$/, staffOnly(st.memOpen));
bot.action(/^gmt:(\d+)$/, staffOnly(st.memToggle));
bot.action(/^gmp:(\d+)$/, staffOnly(st.memPage));
bot.action(/^stg:(.+)$/, staffOnly(st.groupCard));
bot.action(/^mt:(.+)$/, staffOnly(st.prizeOpen));            // musobaqa tangasi: o'quvchi -> o'rin -> tasdiq
bot.action(/^mts:(\d+)$/, staffOnly(st.prizePick));
bot.action(/^mtp:([tv])([123])$/, staffOnly(st.prizeAsk));
bot.action(/^mto:([a-z0-9]+)$/, staffOnly(st.prizeGive));
bot.action(/^mtx:([a-z0-9]+)$/, staffOnly(st.prizeUndo));
bot.action('st_msg', staffOnly(st.msgStart));
bot.action('mpick', staffOnly(st.pickStudent));
bot.action(/^mg:(.+)$/, staffOnly(st.msgGroup));
bot.action(/^ms:(.+)$/, staffOnly(st.msgOne));
bot.action(/^rt:(.+)$/, staffOnly(st.replyToStudent));   // ustoz -> o'quvchi (javob)
bot.action('st_inbox', staffOnly(st.inbox));
bot.action('st_hw', staffOnly(st.hwStart));
bot.action(/^ghw:(.+)$/, staffOnly(m.startGroupHomework));
bot.action('st_att', staffOnly(st.attPickGroup));
bot.action(/^att:(.+)$/, staffOnly(st.attOpen));
bot.action(/^atx:(\d+)$/, staffOnly(st.attToggle));
bot.action('ats', staffOnly(st.attSave));
bot.action('atc', staffOnly(st.attClose));
bot.action('st_video', staffOnly(st.videoHelp));

// ==================== ADMIN ====================

bot.action('btn_admin_panel', m.safe(m.adminPanelHandler));
bot.action('admin_students', m.safe(m.adminStudentsHandler));
bot.action('admin_lessons', m.safe(m.lessonsHandler));
bot.action('admin_homework', m.safe(m.adminHomeworkHandler));
bot.action('admin_stats', m.safe(m.adminStatsHandler));
bot.action('admin_add_lesson', m.safe(m.addLessonStart));
bot.action('admin_add_student', m.safe(m.addStudentStart));
bot.action(/^appr:(.+)$/, m.safe(m.approveStudentHandler));   // yangi o'quvchini tasdiqlash
bot.action(/^rejs:(.+)$/, m.safe(m.rejectStudentHandler));
// Dars yozuvi: ustoz ko'rib chiqib, o'quvchilarga yuboradi yoki yubormaydi
bot.action(/^yz:([yn]):([a-f0-9]{12})$/, m.safe(async (ctx) => {
  const yes = ctx.match[1] === 'y';
  await ctx.answerCbQuery(yes ? 'Yuborilyapti…' : '').catch(() => {});
  const say = (t) => ctx.editMessageText(t, { parse_mode: 'HTML' }).catch(() => ctx.reply(t, { parse_mode: 'HTML' }));
  try {
    const r = await require('../class/yozuv').decide(ctx.staff, ctx.match[2], yes);
    if (r.no) return say("Dars yozuvi o'quvchilarga yuborilmadi. U shu chatda va saytdagi “Video darslar”da qoralama bo'lib turadi.");
    if (r.again) return say(`Bu yozuv allaqachon ${r.sent} o'quvchiga yuborilgan.`);
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    return say(`📤 Dars yozuvi ${r.sent} o'quvchiga ketdi.${r.missed.length ? `\n\nKetmadi: ${esc(r.missed.join(', '))}. Ular botni ochmagan bo'lishi mumkin, videoni ilovadagi “Video darslar”dan ko'radi.` : ''}`);
  } catch (e) { if (!e.expose) throw e; return ctx.reply(e.message); }
}));
bot.action(/^admin_pro(?::(\d+))?$/, m.safe(m.proStart));
bot.action(/^pro_s:(.+)$/, m.safe(m.proPickDays));
bot.action(/^pro_d:(.+):(\d+)$/, m.safe(m.proGive));
bot.action('admin_add_hw', m.safe(m.addHomeworkStart));
bot.action(/^hw_to:(.+)$/, m.safe(m.homeworkTargetHandler));
bot.action(/^lesson_online:(yes|no)$/, m.safe(m.lessonOnlineHandler));
bot.action(/^lesson_cancel:(.+)$/, m.safe(m.lessonCancelHandler));
bot.action(/^lesson_cancel_ok:(.+)$/, m.safe(m.lessonCancelConfirmHandler));

// ==================== TELEFON RAQAM ====================

bot.on('contact', m.safe(m.contactHandler));

// ==================== AI YORDAMCHI: RASM (masala / daftar) ====================

bot.on('photo', m.safe(async (ctx) => { if (await groupHw.handle(ctx)) return; if (await betHw.handle(ctx)) return; if (await hwPhoto.handle(ctx)) return; await aiBot.handle(ctx); }));

// ==================== VIDEO DARS (ustoz yuboradi) ====================

bot.on(['video', 'document'], m.safe(async (ctx) => {
  // Video qo'shish: "videos" ruxsati bor xodim (yoki ega/admin)
  if (!(m.isAdminCtx(ctx) || require('../services/staff').can(ctx.staff, 'videos'))) return;
  const v = ctx.message.video || ctx.message.document;
  if (ctx.message.document && !String(v.mime_type || '').startsWith('video/')) return;
  const school = require('../services/school');
  const lesson = await school.saveVideoDraft({ fileId: v.file_id, caption: ctx.message.caption, duration: v.duration });
  const site = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
  return ctx.reply(
    `✅ Video saqlandi: <b>${lesson.title.replace(/</g, '&lt;')}</b>\n\n` +
    `Hozircha o'quvchilarga ko'rinmaydi. Saytda nomini, kimlar ko'rishini (hamma / tanlanganlar, bepul / Pro) belgilab, “E'lon qilish”ni bosing.` +
    (site ? `\n\n${site}/admin` : '') +
    `\n\nMaslahat: videoni yuborganda izohning 1-qatoriga dars nomini yozsangiz, nomi o'zi qo'yiladi.`,
    { parse_mode: 'HTML' });
}));

// ==================== TEXT MESSAGES ====================

bot.on('text', m.safe(async (ctx) => {
  // Guruhda faqat yordamchiga qaratilgan xabarlarga javob beramiz
  if (ctx.chat?.type !== 'private') { await aiBot.handle(ctx); return; }
  if (await m.handleText(ctx)) return;
  // Shaxsiy chatda oddiy matn (buyruq emas) to'g'ridan-to'g'ri AI yordamchiga boradi
  if (!ctx.message.text.startsWith('/')) ctx.state.aiFree = true;
  if (await aiBot.handle(ctx)) return;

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
  await require('../utils/telegramReady').telegramReady(bot.telegram, 'Maktab boti');
  require('../utils/botAvatar').setBotAvatarOnce(bot.telegram, 'maktab');

  await bot.telegram.setMyCommands([
    { command: 'start', description: 'Bosh menyu' },
    ...(require('../services/aiHelper').enabled() ? [{ command: 'ai', description: 'AI yordamchi: savol yoki masala rasmi' }] : [])
  ]).catch(() => {});

  // Bot nomi va tavsifi (LIVO Chess v1)
  await bot.telegram.callApi('setMyName', { name: 'LIVO Chess' }).catch(() => {});
  await bot.telegram.callApi('setMyShortDescription', {
    short_description: "LIVO shaxmat maktabi: darslar, uy vazifalari, video darslar va eslatmalar."
  }).catch(() => {});
  await bot.telegram.callApi('setMyDescription', {
    description: '♞ LIVO Chess v1 — shaxmat maktabi boti.\n\n' +
      '• Dars jadvali va eslatmalar\n• Uy vazifalari\n• Himoyalangan video darslar\n' +
      '• Masalalar va Stockfish tahlili\n• Ustoz bilan bot orqali yozishma\n\n' +
      'Boshlash uchun /start bosing va telefon raqamingizni yuboring.'
  }).catch(() => {});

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
