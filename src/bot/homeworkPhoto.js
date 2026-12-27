const { Markup } = require('telegraf');
const { supabase } = require('../config/database');
const ai = require('../services/aiHelper');
const Student = require('../models/Student');
const Homework = require('../models/Homework');
const school = require('../services/school');
const logger = require('../utils/logger');

/**
 * Uy vazifasini rasm bilan topshirish.
 * O'quvchi "📷 Rasm yuborish" ni bosadi, keyin daftar rasmini yuboradi.
 * Rasm ustozga boradi; AI yoqilgan bo'lsa, ishni tekshirib izoh beradi
 * (javob kaliti bo'lsa unga qarab, bo'lmasa o'zi), tayyor javobni aytmaydi.
 */

const WAIT_MS = 30 * 60 * 1000; // rasm kutish vaqti
const pending = new Map(); // telegram id -> { hwId, until }

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const teacher = async () => {
  const { data } = await supabase.from('users').select('telegram_id').eq('is_admin', true)
    .order('created_at', { ascending: true }).limit(1).maybeSingle();
  return data;
};

// Vazifaga biriktirilgan javob kaliti (ustoz vazifa matnida "Javoblar:" deb yozgan bo'lsa ham olinadi)
const answerKeyOf = (hw) => {
  const fromTasks = (hw.tasks || []).map((t) => t && (t.answerKey || t.answer)).filter(Boolean).join('\n');
  const m = /(?:javoblar?|kalit)\s*:\s*([\s\S]+)$/i.exec(hw.description || '');
  return (fromTasks || (m && m[1]) || '').trim().slice(0, 3000) || null;
};

const start = async (ctx) => {
  const id = ctx.match[1];
  const student = await Student.findByTelegramId(ctx.from.id);
  const hw = await Homework.findById(id);
  if (!student || !hw || hw.studentId !== student.id) {
    try { await ctx.answerCbQuery('Vazifa topilmadi'); } catch (_) { /* eski tugma */ }
    return;
  }
  try { await ctx.answerCbQuery(); } catch (_) { /* eski tugma */ }
  require('./betHomework')._pending.delete(ctx.from.id); // oxirgi tanlangan vazifa hisob
  pending.set(ctx.from.id, { hwId: id, until: Date.now() + WAIT_MS });
  return ctx.reply(
    `📷 <b>${esc(hw.title)}</b>\n\nDaftaringiz rasmini shu yerga yuboring. Bir nechta rasm bo'lsa, ketma-ket yuboring.\n` +
    'Rasm aniq va yorug\' bo\'lsin, butun sahifa ko\'rinsin.',
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✖️ Bekor qilish', 'hwp_cancel')]]) }
  );
};

const cancel = async (ctx) => {
  pending.delete(ctx.from.id);
  try { await ctx.answerCbQuery('Bekor qilindi'); } catch (_) { /* eski tugma */ }
  return ctx.reply('Bekor qilindi.');
};

const download = async (ctx, fileId) => {
  const link = await ctx.telegram.getFileLink(fileId);
  const r = await fetch(String(link));
  if (!r.ok) throw new Error(`rasm yuklanmadi: ${r.status}`);
  return { data: Buffer.from(await r.arrayBuffer()).toString('base64'), mediaType: 'image/jpeg' };
};

/** Rasm kelganda: vazifa rasmi bo'lsa ishlaydi va true qaytaradi */
const handle = async (ctx) => {
  const p = pending.get(ctx.from?.id);
  if (!p || !ctx.message?.photo || ctx.chat?.type !== 'private') return false;
  if (p.until < Date.now()) { pending.delete(ctx.from.id); return false; }
  p.until = Date.now() + WAIT_MS;

  const student = await Student.findByTelegramId(ctx.from.id);
  const hw = await Homework.findById(p.hwId);
  if (!student || !hw || !school.isApproved(student)) { pending.delete(ctx.from.id); return false; }

  const photos = ctx.message.photo;
  const big = [...photos].sort((a, b) => a.width - b.width).find((x) => x.width >= 1000) || photos[photos.length - 1];
  const t = await teacher();
  if (t?.telegram_id) {
    await ctx.telegram.sendPhoto(t.telegram_id, big.file_id, {
      caption: `📷 ${student.name} — uy vazifasi: ${hw.title}`.slice(0, 1000)
    }).catch((e) => logger.warn(`Vazifa rasmi ustozga: ${e.message}`));
  }
  if (hw.status !== 'completed') await Homework.complete(hw.id).catch(() => {});

  let feedback = null;
  if (ai.enabled()) {
    await ctx.sendChatAction('typing').catch(() => {});
    try {
      const key = answerKeyOf(hw);
      const text = [
        `Bu o'quvchining uy vazifasi rasmi. Vazifa: ${hw.title}.`,
        hw.description ? `Vazifa matni: ${hw.description}` : '',
        key ? `Ustozning javoblar kaliti (o'quvchiga aytma, faqat solishtir): ${key}` : 'Javoblar kaliti yo\'q: har bir topshiriqni o\'zing tekshir.',
        'Har bir topshiriq uchun qisqa yoz: to\'g\'ri yoki noto\'g\'ri. Noto\'g\'ri bo\'lsa to\'g\'ri javobni aytma, bitta ishora ber.',
        'Oxirida bitta qatorda xulosa: nechta to\'g\'ri, nechta qayta ko\'rish kerak. Rasm o\'qilmasa, shuni ayt.'
      ].filter(Boolean).join('\n');
      const res = await ai.ask({ tgId: ctx.from.id, text, image: await download(ctx, big.file_id) });
      if (res.ok) feedback = res.text;
    } catch (e) { logger.warn(`Vazifa AI tekshiruvi: ${e.message}`); }
  }

  if (feedback) {
    await Homework.update(hw.id, { feedback: feedback.slice(0, 4000) }).catch(() => {});
    if (t?.telegram_id) ctx.telegram.sendMessage(t.telegram_id, `🤖 AI izohi (${student.name}):\n${feedback}`.slice(0, 4000)).catch(() => {});
  }
  await ctx.reply(
    '✅ Rasm ustozga yuborildi.' + (feedback ? `\n\n🤖 ${feedback}`.slice(0, 3900) : '') +
    '\n\nYana rasm bo\'lsa, yuboravering.',
    Markup.inlineKeyboard([[Markup.button.callback('✔️ Tayyor', 'hwp_done')]])
  );
  return true;
};

const done = async (ctx) => {
  pending.delete(ctx.from.id);
  try { await ctx.answerCbQuery('👏 Barakalla!'); } catch (_) { /* eski tugma */ }
  return ctx.reply('👏 Vazifa topshirildi. Ustoz ko\'rib chiqadi.');
};

module.exports = { start, cancel, done, handle, answerKeyOf, _pending: pending };
