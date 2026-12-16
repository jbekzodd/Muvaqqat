/**
 * AI yordamchi — Telegram bot qismi.
 *
 * Shaxsiy chatda: "🤖 AI yordamchi" tugmasi yoki /ai — keyingi 15 daqiqa ichidagi
 * matn va rasmlar yordamchiga boradi. Rasm: daftar bo'lsa tekshiriladi, kitob sahifasi bo'lsa tushuntiriladi.
 * Guruhda (masalan 01, 017): /ai savol, botni @ bilan eslatish yoki bot xabariga
 * javob yozish orqali. Boshqa guruh xabarlariga bot aralashmaydi.
 *
 * Faqat ro'yxatdan o'tgan va tasdiqlangan o'quvchilar hamda xodimlar foydalana oladi.
 */
const { Markup } = require('telegraf');
const ai = require('../services/aiHelper');
const Student = require('../models/Student');
const school = require('../services/school');
const logger = require('../utils/logger');

const MODE_MS = 15 * 60e3;
const modes = new Map(); // telegramId -> muddati
const busy = new Set();

const isPrivate = (ctx) => ctx.chat?.type === 'private';
const inMode = (ctx) => {
  const t = modes.get(ctx.from?.id);
  if (!t) return false;
  if (t < Date.now()) { modes.delete(ctx.from.id); return false; }
  return true;
};

const mentions = (ctx, text) => {
  const u = ctx.botInfo?.username;
  return !!u && String(text || '').toLowerCase().includes('@' + u.toLowerCase());
};
const repliesToBot = (ctx) => {
  const r = ctx.message?.reply_to_message;
  return !!r && !!ctx.botInfo && r.from?.id === ctx.botInfo.id;
};
const isAiCommand = (text) => /^\/ai(@\w+)?(\s|$)/i.test(String(text || ''));
const stripAddress = (ctx, text) => {
  let t = String(text || '').replace(/^\/ai(@\w+)?/i, '');
  const u = ctx.botInfo?.username;
  if (u) t = t.replace(new RegExp('@' + u, 'ig'), '');
  return t.trim();
};

// Bu xabar yordamchiga qaratilganmi?
const addressed = (ctx) => {
  const msg = ctx.message;
  if (!msg) return false;
  const text = msg.text ?? msg.caption ?? '';
  if (isAiCommand(text)) return true;
  if (isPrivate(ctx)) return inMode(ctx) || !!msg.photo || !!ctx.state?.aiFree;
  return mentions(ctx, text) || repliesToBot(ctx);
};

// 'ok' — foydalana oladi; 'wait' — ro'yxatdan o'tgan, ustoz tasdig'ini kutyapti; 'guest' — o'quvchi emas
const access = async (ctx) => {
  if (ctx.staff) return 'ok';
  const s = await Student.findByTelegramId(ctx.from.id).catch(() => null);
  if (!s) return 'guest';
  return school.isApproved(s) ? 'ok' : 'wait';
};
const allowed = async (ctx) => (await access(ctx)) === 'ok';

// O'quvchi bo'lmaganlarga AI o'rniga LIVO kursiga taklif
const siteUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const COURSE_TEXT =
  "🤖 AI yordamchi LIVO Chess Maktab o'quvchilari uchun.\n\n" +
  "♟ Kursda ustoz bilan jonli darslar, uy vazifalari va shu AI yordamchi bor. Bolalar ham, kattalar ham noldan boshlashi mumkin.\n\n" +
  "🎯 Birinchi diagnostika darsi bepul: ustoz darajangizni aniqlaydi.";
const WAIT_TEXT = "🤖 AI yordamchi ustoz tasdiqlagan o'quvchilar uchun. Ustoz sizni tasdiqlagach, shu yerda ochiladi.";
const courseInvite = (ctx, extra = {}) => {
  const site = siteUrl();
  const rows = [];
  if (site) rows.push([Markup.button.url('📝 Kursga yozilish', `${site}/kurs#ariza`)]);
  rows.push([Markup.button.callback("✅ Men o'quvchiman", 'btn_register')]);
  return ctx.reply(COURSE_TEXT, { ...extra, ...Markup.inlineKeyboard(rows) });
};
const deny = async (ctx, extra) => ((await access(ctx)) === 'wait' ? ctx.reply(WAIT_TEXT, extra) : courseInvite(ctx, extra));

const downloadPhoto = async (ctx, photos) => {
  // 1280px atrofidagi o'lcham: daftar yozuvini o'qishga yetadi, ortiqcha emas
  const pick = [...photos].sort((a, b) => a.width - b.width).find((p) => p.width >= 1000) || photos[photos.length - 1];
  const link = await ctx.telegram.getFileLink(pick.file_id);
  const r = await fetch(String(link));
  if (!r.ok) throw new Error(`rasm yuklanmadi: ${r.status}`);
  return { data: Buffer.from(await r.arrayBuffer()).toString('base64'), mediaType: 'image/jpeg' };
};

const REASONS = {
  off: "🤖 AI yordamchi hozircha yoqilmagan.",
  limit: `🤖 Bugungi savollar tugadi (kuniga ${ai.DAILY_LIMIT} ta). Ertaga yana yozing yoki ustozdan so'rang.`,
  refusal: "🤖 Bu savolga javob bera olmayman. Ustozdan so'rang.",
  empty: "🤖 Javob chiqmadi, savolni boshqacha yozib ko'ring.",
  error: "🤖 Hozir ulanib bo'lmadi, birozdan so'ng qayta urinib ko'ring."
};

/** Xabarni yordamchiga yuboradi. Yordamchi bilan bog'liq bo'lsa true qaytaradi. */
// AI_BOT o'rnatilgan bo'lsa (masalan BekzodAI_bot), maktab botidagi AI o'chadi: barcha AI ishini Bekzod AI qiladi.
const aiBotName = () => String(process.env.AI_BOT || '').replace(/^@/, '').trim();
const redirect = (ctx) => ctx.reply(
  `🤖 Savollar, rasm va uy vazifasini tekshirish endi alohida yordamchida: @${aiBotName()}
Unga kirib /start bosing — u sizni taniydi.`,
  Markup.inlineKeyboard([[Markup.button.url("🤖 Bekzod AI ga o'tish", `https://t.me/${aiBotName()}`)]])
);

const handle = async (ctx) => {
  if (aiBotName()) {
    if (!ctx.from || !isPrivate(ctx) || !addressed(ctx)) return false;
    modes.delete(ctx.from.id);
    await redirect(ctx);
    return true;
  }
  if (!ai.enabled() || !ctx.from || !addressed(ctx)) return false;
  const msg = ctx.message;
  const replyOpts = { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } };

  if (!(await allowed(ctx))) {
    if (isPrivate(ctx)) await deny(ctx);
    else await ctx.reply("🤖 Yordamchidan foydalanish uchun avval botga shaxsiy yozib /start bosing.", replyOpts);
    return true;
  }

  const raw = msg.text ?? msg.caption ?? '';
  const text = stripAddress(ctx, raw);
  if (!text && !msg.photo) {
    if (isPrivate(ctx)) { modes.set(ctx.from.id, Date.now() + MODE_MS); return start(ctx); }
    await ctx.reply("🤖 Savolingizni yozing yoki masala rasmini yuboring, masalan: /ai bu pozitsiyada nimaga e'tibor beray?", replyOpts);
    return true;
  }

  if (busy.has(ctx.from.id)) { await ctx.reply('🤖 Oldingi savolingizga javob tayyorlanyapti...', replyOpts); return true; }
  busy.add(ctx.from.id);
  // Rasm uzoqroq ko'riladi: "yozmoqda..." belgisi butun kutish davomida ko'rinib tursin
  const typing = setInterval(() => ctx.sendChatAction('typing').catch(() => {}), 4500);
  try {
    await ctx.sendChatAction('typing').catch(() => {});
    const image = msg.photo ? await downloadPhoto(ctx, msg.photo) : null;
    const r = msg.reply_to_message;
    const context = r && (r.text || r.caption) ? (r.text || r.caption) : undefined;
    const res = await ai.ask({ tgId: ctx.from.id, text, context, image });
    if (isPrivate(ctx)) modes.set(ctx.from.id, Date.now() + MODE_MS);
    const out = res.ok ? `🤖 ${res.text}`.slice(0, 4000) : REASONS[res.reason] || REASONS.error;
    await ctx.reply(out, replyOpts);
  } catch (e) {
    logger.error(`AI handler: ${e.message}`);
    await ctx.reply(REASONS.error, replyOpts).catch(() => {});
  } finally {
    clearInterval(typing);
    busy.delete(ctx.from.id);
  }
  return true;
};

/** "🤖 AI yordamchi" tugmasi yoki bo'sh /ai — rejimni yoqadi */
const start = async (ctx) => {
  if (ctx.callbackQuery) { try { await ctx.answerCbQuery(); } catch (_) { /* eski tugma */ } }
  if (aiBotName()) return isPrivate(ctx) ? redirect(ctx) : undefined;
  if (!ai.enabled()) return ctx.reply(REASONS.off);
  if (!(await allowed(ctx))) return deny(ctx);
  modes.set(ctx.from.id, Date.now() + MODE_MS);
  return ctx.reply(
    "🤖 AI yordamchi yoqildi.\n\n" +
    "• Savol yozing: masalan, \"bu pozitsiyada nimaga e'tibor beray?\"\n" +
    "• Yoki masala/daftar rasmini yuboring: javobingiz to'g'rimi, tekshiradi.\n• Kitob sahifasini yuborsangiz, o'zbekchada tushuntirib beradi.\n\n" +
    "Yordamchi tayyor javobni aytmaydi, faqat ishora beradi. Qo'lda chizilgan strelkalarni ba'zan noto'g'ri o'qishi mumkin, shubha bo'lsa ustozdan so'rang.\n\n" +
    `Kuniga ${ai.DAILY_LIMIT} ta savol. 15 daqiqa yozmasangiz, o'zi o'chadi.`,
    Markup.inlineKeyboard([[Markup.button.callback('✖️ Yordamchini o\'chirish', 'ai_off')], [Markup.button.callback('🏠 Bosh menyu', 'btn_back')]])
  );
};

const stop = async (ctx) => {
  try { await ctx.answerCbQuery('O\'chirildi'); } catch (_) { /* eski tugma */ }
  modes.delete(ctx.from.id);
  return ctx.reply('🤖 Yordamchi o\'chirildi. Kerak bo\'lsa menyudagi tugmadan qayta yoqing.');
};

const menuRow = (paint) => (ai.enabled() ? [[paint(Markup.button.callback('🤖 AI yordamchi', 'btn_ai'), 'primary')]] : []);

module.exports = { handle, start, stop, menuRow, addressed, courseInvite, COURSE_TEXT, _modes: modes };
