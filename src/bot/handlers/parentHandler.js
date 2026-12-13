const { Markup } = require('telegraf');
const logger = require('../../utils/logger');
const P = require('../../services/parentReport');
const staffSvc = require('../../services/staff');

/**
 * Ota-onani ulash: ustoz bergan havola (t.me/bot?start=p...) orqali.
 * 1) Ota-ona "Roziman" bosadi.  2) Ustoz yoki ega tasdiqlaydi.  3) Yakshanba 19:00 da hisobot keladi.
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const START = /^\/start(?:@\w+)?\s+(p[A-Za-z0-9_-]{32})\s*$/;
const db = () => require('../../config/database').supabase;
const student = async (id) => {
  const { data } = await db().from('students').select('id, name, teacher_id, status').eq('id', id).maybeSingle();
  return data;
};
const SOON = "Ota-onaga hisobot imkoniyati tez orada ishga tushadi. Ustozga ayting, sizni keyinroq ulab qo'yadi.";

const startMiddleware = async (ctx, next) => {
  const m = ctx.message?.text && ctx.chat?.type === 'private' && ctx.message.text.match(START);
  if (!m) return next();
  const id = P.readCode(m[1]);
  const st = id && (await student(id));
  if (!st || st.status === 'rejected') return ctx.reply("Havola noto'g'ri yoki eskirgan. Ustozdan yangi havola so'rang.");
  return ctx.reply(
    `Assalomu alaykum! 👋\n\nSiz <b>${esc(st.name)}</b>ning ota-onasimisiz?\n\n` +
    `Rozi bo'lsangiz, har <b>yakshanba soat 19:00</b> da farzandingizning haftalik hisobotini yuboramiz: ` +
    `darsga kelgani, LIVO'dagi mashq vaqti, masalalar va partiyalar natijasi, ustoz tavsiyasi.\n\n` +
    `Ustoz sizni tasdiqlagach hisobot kela boshlaydi. Istalgan vaqtda /hisobot_toxtat bilan to'xtatasiz.`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✅ Roziman', 'pok:' + m[1]), Markup.button.callback("Yo'q", 'pno')]]) }
  );
};

const approvers = async (st) => {
  const list = [];
  try { const o = await staffSvc.owner(); if (o?.telegram_id) list.push(o); } catch (_) {}
  if (st.teacher_id) { try { const t = await staffSvc.byId(st.teacher_id); if (t?.telegram_id && !list.some((x) => x.id === t.id)) list.push(t); } catch (_) {} }
  return list;
};

const onConsent = async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  const id = P.readCode(ctx.match[1]);
  const st = id && (await student(id));
  if (!st) return ctx.reply("Havola noto'g'ri yoki eskirgan.");
  const who = ctx.from;
  const name = [who.first_name, who.last_name].filter(Boolean).join(' ') || 'Ota-ona';
  let link;
  try { link = await P.consent({ studentId: st.id, parentId: who.id, parentName: name }); } catch (e) {
    if (P.missingTable(e)) return ctx.reply(SOON);
    throw e;
  }
  await ctx.editMessageReplyMarkup(undefined).catch(() => {});
  if (link?.approved_at) return ctx.reply(`Siz allaqachon ulangansiz. ${esc(st.name)}ning hisoboti yakshanba 19:00 da keladi.`);
  const staff = await approvers(st);
  const text = `👪 <b>Ota-ona ulanmoqchi</b>\n\n${esc(name)}${who.username ? ` (@${esc(who.username)})` : ''}, Telegram ID ${who.id}, ` +
    `o'zini <b>${esc(st.name)}</b>ning ota-onasi deb aytdi va haftalik hisobotga rozi bo'ldi.\n\nHaqiqatan ota-onasi bo'lsa, tasdiqlang.`;
  for (const s of staff) {
    try {
      await ctx.telegram.sendMessage(s.telegram_id, text, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✅ Tasdiqlash', 'pap:' + link.id), Markup.button.callback('Rad etish', 'prj:' + link.id)]]) });
    } catch (e) { logger.warn(`Ota-ona tasdig'i ustozga ketmadi: ${e.message}`); }
  }
  return ctx.reply(staff.length ? 'Rahmat! Ustoz tasdiqlagach hisobotlar kela boshlaydi.' : "Rahmat! Ustozga ayting, sizni tasdiqlab qo'ysin.");
};

const onDecision = async (ctx) => {
  await ctx.answerCbQuery().catch(() => {});
  if (!['owner', 'admin', 'teacher'].includes(ctx.staff?.role)) return ctx.reply("Bu tugma faqat ustoz va ega uchun.");
  const ok = ctx.match[1] === 'pap';
  // Ustoz faqat o'z o'quvchisining ota-onasini tasdiqlaydi; ega va admin hammasini
  if (ctx.staff.role === 'teacher') {
    const { data: l } = await db().from('parent_links').select('student_id').eq('id', ctx.match[2]).maybeSingle();
    const own = l && await student(l.student_id);
    if (!own || own.teacher_id !== ctx.staff.id) return ctx.reply("Bu o'quvchi sizning guruhingizda emas.");
  }
  const link = await P.approve(ctx.match[2], ctx.staff.id, ok);
  await ctx.editMessageReplyMarkup(undefined).catch(() => {});
  if (!link) return ctx.reply('Bu so\'rov topilmadi.');
  const st = await student(link.student_id);
  await ctx.reply(ok ? `✅ Tasdiqlandi. ${esc(st?.name || "O'quvchi")}ning hisoboti yakshanba 19:00 da ota-onasiga boradi.` : 'Rad etildi. Bu odamga hisobot yuborilmaydi.');
  if (ok) await ctx.telegram.sendMessage(link.parent_telegram_id, `✅ Ustoz tasdiqladi. ${esc(st?.name || '')}ning birinchi hisoboti yakshanba soat 19:00 da keladi.`).catch(() => {});
  return null;
};

const onStop = async (ctx) => {
  const n = await P.stop(ctx.from.id);
  return ctx.reply(n ? "Hisobotlar to'xtatildi. Qayta ulanish uchun ustozdan havola so'rang." : 'Sizga hisobot yuborilmayapti edi.');
};

const install = (bot, safe) => {
  bot.use(startMiddleware);
  bot.action(/^pok:(p[A-Za-z0-9_-]{32})$/, safe(onConsent));
  bot.action('pno', safe(async (ctx) => { await ctx.answerCbQuery().catch(() => {}); await ctx.editMessageReplyMarkup(undefined).catch(() => {}); return ctx.reply('Tushunarli. Hisobot yuborilmaydi.'); }));
  bot.action(/^(pap|prj):([0-9a-f-]{36})$/, safe(onDecision));
  bot.command('hisobot_toxtat', safe(onStop));
};

module.exports = { install, startMiddleware, onConsent, onDecision, onStop };
