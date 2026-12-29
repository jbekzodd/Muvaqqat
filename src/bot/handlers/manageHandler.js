const { Markup } = require('telegraf');
const axios = require('axios');
const logger = require('../../utils/logger');
const { supabase } = require('../../config/database');

const Student = require('../../models/Student');
const Lesson = require('../../models/Lesson');
const Homework = require('../../models/Homework');
const { normalizePhone } = require('../../utils/validators');
const staffSvc = require('../../services/staff');
const G = require('../../services/groups');
const school = require('../../services/school');
const referrals = require('../../services/referrals');

/**
 * LIVO Chess — menyular: ro'yxatdan o'tish, darslar, uy vazifalari,
 * statistika va admin uchun dars/vazifa qo'shish.
 * Xabarlar HTML formatda — foydalanuvchi yozgan matndagi belgilar
 * (_ * [ ]) Markdown'ni buzmasligi uchun.
 */


// Telegram Mini App faqat https manzilda ochiladi (Render beradi)
const appUrl = () => {
  const base = process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '';
  // ?v=... har yangilanishda o'zgaradi, Telegram ilovani eski nusxadan emas, yangidan ochadi
  return base.startsWith('https://') ? `${base.replace(/\/$/, '')}/app/${process.env.RENDER_GIT_COMMIT ? `?v=${process.env.RENDER_GIT_COMMIT.slice(0, 7)}` : ''}` : null;
};
// Rangli tugma (Telegram: primary — ko'k, success — yashil, danger — qizil)
const paint = (btn, style) => ({ ...btn, style });
const appRow = () => (appUrl() ? [[paint(Markup.button.webApp('♟ LIVO Chess ilovasi', appUrl()), 'primary')]] : []);
// Lichess'dagi oxirgi partiyani ilovada chuqur tahlil qilish (kuniga 2 ta)
// O'yin boti (@LivoChessPlay_bot) — tasdiqlanmagan o'quvchi ham o'ynay oladi
const playRow = () => {
  const u = (process.env.PLAY_BOT_USERNAME || 'LivoChessPlay_bot').replace(/^@/, '');
  return [[paint(Markup.button.url("⚔️ O'yin botida o'ynash", `https://t.me/${u}`), 'success')]];
};
const reviewRow = () => (appUrl() ? [[paint(Markup.button.webApp("🔍 O'yinimni tahlil qilish", `${appUrl()}#pick`), 'primary')]] : []);
const TZ = 'Asia/Tashkent';

// Admin bosqichma-bosqich to'ldirayotgan forma: telegramId -> { type, step, data }
const pending = new Map();

// Ega yoki admin (ctx.staff — xodimlar jadvalidan, bot middleware'i qo'yadi)
// Ega va adminlar faqat bazadagi Telegram ID bo'yicha taniladi (username o'zgarishi yoki
// boshqaga o'tishi mumkin, shuning uchun unga ishonilmaydi).
const isAdmin = (ctx) => ['owner', 'admin'].includes(ctx.staff?.role);

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const fmt = (date) => {
  if (!date) return '—';
  return new Date(date).toLocaleString('uz-UZ', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const backBtn = (to = 'btn_back', label = '◀️ Orqaga') =>
  [Markup.button.callback(label, to)];

// Callback tugmasidan kelsa — xabarni tahrirlaydi, aks holda yangi xabar
const show = async (ctx, text, rows) => {
  const extra = { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) };
  if (ctx.callbackQuery) {
    const isPhoto = !!ctx.callbackQuery.message?.photo;
    try {
      if (!isPhoto) return await ctx.editMessageText(text, extra);
      if (text.length <= 1024) return await ctx.editMessageCaption(text, extra);
      try { await ctx.deleteMessage(); } catch (_) { /* eski */ }
    } catch (e) {
      if (String(e.description || e.message).includes('not modified')) return;
    }
  }
  return ctx.reply(text, extra);
};

// /start — LIVO logotipi tushirilgan rasm bilan bosh menyu (rasm bir marta yuklanadi)
const WELCOME_IMG = require('path').join(__dirname, '../../../public/brand/welcome.png');
let welcomeFileId = null;
const showHome = async (ctx, text, rows) => {
  if (ctx.callbackQuery && !ctx.state?.freshHome) return show(ctx, text, rows);
  const extra = { caption: text, parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) };
  try {
    const msg = await ctx.replyWithPhoto(welcomeFileId || { source: WELCOME_IMG }, extra);
    welcomeFileId = msg.photo?.[msg.photo.length - 1]?.file_id || welcomeFileId;
    return msg;
  } catch (e) {
    logger.warn(`Logotip yuborilmadi: ${e.message}`);
    return show(ctx, text, rows);
  }
};

const answer = async (ctx, text) => {
  if (ctx.callbackQuery) {
    try { await ctx.answerCbQuery(text); } catch (_) { /* eski tugma */ }
  }
};

// "10.12 18:00" yoki "10.12.2026 18:00" -> Date (Toshkent vaqti)
const parseDateTime = (text) => {
  const m = text.trim().match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\s+(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const [, d, mo, y, h, mi] = m;
  let year = y ? Number(y.length === 2 ? '20' + y : y) : new Date().getFullYear();
  const pad = (n) => String(n).padStart(2, '0');
  let date = new Date(`${year}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:00+05:00`);
  // Yil yozilmagan va sana o'tib ketgan bo'lsa — keyingi yil
  if (!y && date < new Date()) {
    year += 1;
    date = new Date(`${year}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:00+05:00`);
  }
  return isNaN(date) ? null : date;
};

// =====================================================
// USTOZ (ADMIN) YOZUVI
// =====================================================

const getTeacher = async () => {
  const { data } = await supabase
    .from('users')
    .select('*')
    .eq('is_admin', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
};

const ensureTeacher = async (ctx) => {
  const { data: existing, error } = await supabase
    .from('users')
    .select('*')
    .eq('telegram_id', ctx.from.id)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing;

  const name = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') || ctx.from.username;
  const { data, error: insErr } = await supabase
    .from('users')
    .insert({ telegram_id: ctx.from.id, name, is_admin: true, is_teacher: true })
    .select('*')
    .single();
  if (insErr) throw insErr;
  logger.info(`Ustoz yozuvi yaratildi: ${name}`);
  return data;
};

// =====================================================
// BOSH MENYU
// =====================================================

const mainMenu = async (ctx) => {
  await answer(ctx);
  if (['lichess', 'student'].includes(pending.get(ctx.from.id)?.type)) pending.delete(ctx.from.id);
  const name = esc(ctx.from.first_name || ctx.from.username || 'Foydalanuvchi');

  // Xodimlar (ega, admin, ustoz, xodim) — o'z menyusi
  if (ctx.staff) {
    if (isAdmin(ctx)) await ensureTeacher(ctx);
    return require('./staffHandler').menu(ctx, ctx.staff);
  }

  if (isAdmin(ctx)) {
    await ensureTeacher(ctx);
    return showHome(ctx,
      `♞ <b>Assalomu alaykum, ${name}!</b>\n\n<b>LIVO Chess</b>\n\n🎯 Bo'limni tanlang:`,
      [
        ...appRow(),
        [paint(Markup.button.callback('📚 Darslar', 'btn_lessons'), 'success'), paint(Markup.button.callback('📝 Uy vazifalar', 'btn_homework'), 'success')],
        [paint(Markup.button.callback('👑 Admin panel', 'btn_admin_panel'), 'danger')],
        [Markup.button.callback('ℹ️ Yordam', 'btn_help')]
      ]);
  }

  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student) return askPhone(ctx, name);

  // Ustoz hali tasdiqlamagan yoki rad etgan o'quvchi — cheklangan menyu
  if (!school.isApproved(student)) {
    const rejected = student.status === 'rejected';
    return showHome(ctx,
      `👋 <b>Assalomu alaykum, ${esc(student.name)}!</b>\n` +
      `✨ <b>LIVO Chess Academy</b>ga xush kelibsiz\n\n` +
      (rejected
        ? `📩 Ustoz so'rovingizni hozircha qabul qilmadi. Savollar bo'lsa, pastdagi tugma orqali ustozga yozing.\n\n`
        : `⏳ <b>Ustoz sizni tez orada tasdiqlaydi.</b>\n🔔 Tasdiqlangan zahoti bot sizga xabar beradi.\n\n`) +
      `🎁 <b>Hozirning o'zida ochiq:</b>\n` +
      `⚔️ O'yin botida boshqa o'quvchilar va 14 ta bot bilan o'ynash\n` +
      `🎬 Bepul sinov video darslari\n\n` +
      `🏆 <i>Tasdiqdan keyin: darslar, masalalar, uy vazifalari va reyting.</i>`,
      [
        ...appRow(),
        ...playRow(),
        [paint(Markup.button.callback('✉️ Ustozga yozish', 'btn_write'), 'danger'), Markup.button.callback('ℹ️ Yordam', 'btn_help')]
      ]);
  }

  return showHome(ctx,
    `♞ <b>Assalomu alaykum, ${esc(student.name)}!</b>\n\n` +
    `🧩 Masala reytingi: <b>${student.puzzle_rating || 1500}</b>` +
    (student.lichess_id ? `\n♟ Lichess: <b>${student.current_rating || '—'}</b>` : '') +
    `\n🔥 Seriya: <b>${student.streak || 0}</b> kun · 🪙 <b>${student.coins || 0}</b> tanga\n\n🎯 Bo'limni tanlang:`,
    [
      ...appRow(),
      [paint(Markup.button.callback('🗓 Jadvalim', 'btn_schedule'), 'success'), paint(Markup.button.callback('📚 Darslarim', 'btn_lessons'), 'success')],
      [paint(Markup.button.callback('📝 Uy vazifalarim', 'btn_homework'), 'primary'), paint(Markup.button.callback('📊 Statistikam', 'btn_stats'), 'primary')],
      [paint(Markup.button.callback(student.lichess_id ? `♟ Lichess: ${student.lichess_id}` : '♟ Lichess ulash', 'btn_lichess'), 'success')],
      ...reviewRow(),
      ...playRow(),
      ...require('../aiHandler').menuRow(paint),
      [paint(Markup.button.callback('✉️ Ustozga yozish', 'btn_write'), 'danger')],
      ...(student.phone ? [] : [[Markup.button.callback('📱 Telefon raqamni ulash', 'btn_register')]]),
      [Markup.button.callback('ℹ️ Yordam', 'btn_help')]
    ]);
};

// =====================================================
// RO'YXATDAN O'TISH
// =====================================================

// O'quvchi Telegram'dagi "raqamni yuborish" tugmasini bosadi. Ustoz saytda
// shu raqam bilan qo'shgan bo'lsa — o'sha yozuvga ulanadi, aks holda
// yangi o'quvchi sifatida yoziladi va ustozga xabar boradi.

const phoneKeyboard = Markup.keyboard([[Markup.button.contactRequest('📱 Raqamni yuborish')]])
  .resize()
  .oneTime();

const askPhone = async (ctx, name) => {
  // Pastki (reply) tugmani eski xabarni tahrirlab qo'shib bo'lmaydi — yangi xabar
  if (ctx.callbackQuery) {
    try { await ctx.deleteMessage(); } catch (_) { /* eski xabar */ }
  }
  return ctx.reply(
    (name ? `♞ <b>Assalomu alaykum, ${name}!</b>\n\n<b>LIVO Chess</b> — shaxmat o'quvchilari uchun bot.\n\n` : '') +
    `📱 Ro'yxatdan o'tish uchun pastdagi <b>"Raqamni yuborish"</b> tugmasini bosing.\n\n` +
    `Ustozingiz sizni telefon raqamingiz bilan qo'shgan bo'lsa, bot sizni darhol taniydi.\n\n` +
    `🔴 Jonli darslar kamera va ovoz bilan yozib olinadi va faqat guruhingizga, mavzuni qayta ko'rish uchun yuboriladi. Raqamni yuborib, <b>dars yozuvi shartlariga</b> rozi bo'lasiz (18 yoshgacha bo'lsa, ota-ona roziligi bilan). To'liq matni: ilova → Profil → Dars yozuvi shartlari.`,
    { parse_mode: 'HTML', ...phoneKeyboard });
};

const registerHandler = async (ctx) => {
  await answer(ctx);
  if (isAdmin(ctx)) return mainMenu(ctx);
  return askPhone(ctx);
};

const contactHandler = async (ctx) => {
  const contact = ctx.message.contact;
  const done = { parse_mode: 'HTML', ...Markup.removeKeyboard() };

  // Faqat o'z raqami — boshqa odamning kontaktini yuborib ulanib bo'lmaydi
  if (contact.user_id !== ctx.from.id) {
    return ctx.reply("❗ Iltimos, boshqa odamning emas, <b>o'zingizning</b> raqamingizni pastdagi tugma orqali yuboring.",
      { parse_mode: 'HTML', ...phoneKeyboard });
  }
  const phone = normalizePhone(contact.phone_number);
  if (!phone) return ctx.reply('❗ Raqamni tushunmadim. Ustozingizga murojaat qiling.', done);

  // Xodim (ustoz, admin…) — ega saytda shu raqam bilan qo'shgan bo'lsa
  const staff = await staffSvc.linkByPhone(phone, ctx.from.id);
  if (staff) {
    require('./staffHandler').forget(ctx.from.id);
    ctx.staff = staff;
    logger.info(`Xodim botga ulandi: ${staff.name} (${staff.role})`);
    await ctx.reply(`✅ Siz LIVO Chess'ga <b>${esc(staffSvc.ROLES[staff.role])}</b> sifatida ulandingiz.`, done);
    return mainMenu(ctx);
  }
  if (isAdmin(ctx) || ctx.staff) return mainMenu(ctx);

  const teacher = await getTeacher();
  if (!teacher) {
    return ctx.reply("⏳ Ustoz hali botni sozlamagan. Birozdan so'ng urinib ko'ring.", done);
  }
  // Profilga bir bosishda o'tish: ism tg://user havola, @username bo'lsa alohida tugma
  const profileRow = ctx.from.username
    ? [Markup.button.url(`👤 @${ctx.from.username} profili`, `https://t.me/${ctx.from.username}`)]
    : null;
  const notifyTeacher = (text, rows = []) => {
    if (!teacher.telegram_id) return;
    const kb = [...rows, ...(profileRow ? [profileRow] : [])];
    ctx.telegram.sendMessage(teacher.telegram_id, text,
      { parse_mode: 'HTML', disable_web_page_preview: true, ...(kb.length ? Markup.inlineKeyboard(kb) : {}) }).catch(() => {});
  };
  const uname = ctx.from.username ? ` · @${esc(ctx.from.username)}` : '';
  const who = (nm) => `<a href="tg://user?id=${ctx.from.id}">${esc(nm)}</a>`;

  const mine = await Student.findByTelegramId(ctx.from.id);
  const byPhone = await Student.findByPhone(phone);

  // Avval ro'yxatdan o'tgan, endi raqamini qo'shyapti
  if (mine) {
    if (byPhone && byPhone.id !== mine.id) {
      return ctx.reply("❗ Bu raqam boshqa o'quvchiga biriktirilgan. Ustozingizga murojaat qiling.", done);
    }
    await Student.update(mine.id, { phone });
    await ctx.reply('✅ Telefon raqamingiz saqlandi.', done);
    return mainMenu(ctx);
  }

  // Ustoz saytda qo'shgan o'quvchi
  if (byPhone) {
    if (byPhone.telegram_id && Number(byPhone.telegram_id) !== ctx.from.id) {
      return ctx.reply('❗ Bu raqam boshqa Telegram akkauntga ulangan. Ustozingizga murojaat qiling.', done);
    }
    const student = await Student.update(byPhone.id, { telegramId: ctx.from.id });
    logger.info(`O'quvchi botga ulandi: ${student.name} (${ctx.from.id})`);
    await referrals.claim(ctx.from.id, student);
    notifyTeacher(`🔗 <b>${who(student.name)}</b>${uname} botga ulandi.\nTelefon: ${esc(phone)}`);
    await ctx.reply(`✅ <b>Xush kelibsiz, ${esc(student.name)}!</b>\n\nEndi darslar va uy vazifalari shu yerda ko'rinadi.`, done);
    return mainMenu(ctx);
  }

  // Ro'yxatda yo'q — yangi o'quvchi
  const name = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ')
    || ctx.from.username || "O'quvchi";
  // O'zi ro'yxatdan o'tgan o'quvchi ustoz tasdiqlaguncha "pending" bo'ladi
  const student = await Student.create({
    name: name.length < 2 ? `${name}_` : name,
    phone,
    telegramId: ctx.from.id,
    teacherId: teacher.id,
    status: 'pending'
  });
  logger.info(`Yangi o'quvchi (tasdiq kutmoqda): ${student.name} (${ctx.from.id})`);
  await require('../../services/rozilik').accept(student.id).catch((e) => logger.warn(`Shartlar qabuli yozilmadi: ${e.message}`));
  await referrals.claim(ctx.from.id, student);
  notifyTeacher(
    `🆕 <b>Yangi o'quvchi</b>\n\n${who(student.name)}${uname}\nTelefon: ${esc(phone)}\n\n` +
    `Tasdiqlasangiz: darslar, masalalar va uy vazifalari ochiladi. Ungacha faqat o'yin boti va bepul sinov darslari.`,
    [[Markup.button.callback('✅ Tasdiqlash', `appr:${student.id}`), Markup.button.callback('✖️ Rad etish', `rejs:${student.id}`)]]);

  await ctx.reply(`✅ <b>Ro'yxatdan o'tdingiz!</b>`, done);
  return askLevel(ctx);
};

// =====================================================
// BOSHLANG'ICH DARAJA (Chess.com kabi: 400 dan 1600 gacha)
// =====================================================

const levelRows = () => school.LEVELS.map((l) => [paint(Markup.button.callback(`${l.icon} ${l.name} · ${l.rating}`, `lvl:${l.rating}`), l.style)]);

const askLevel = async (ctx) => show(ctx,
  `🎯 <b>Shaxmatni qanchalik bilasiz?</b>\n\nMasalalar va o'yin boti shu darajadan boshlanadi. Keyin reytingingiz natijalaringizga qarab o'zi o'zgaradi.`,
  levelRows());

const levelHandler = async (ctx) => {
  await answer(ctx);
  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student) return mainMenu(ctx);
  const r = await school.setLevel(student, Number(ctx.match[1]), ctx.from.id);
  if (!r.ok) await answer(ctx, r.message);
  else {
    const l = school.LEVELS.find((x) => x.rating === r.rating);
    await show(ctx, `${l.icon} Darajangiz: <b>${l.name}</b>\n🧩 Boshlang'ich reyting: <b>${r.rating}</b>`, []);
  }
  ctx.state.freshHome = true; // bosh menyu yangi xabar bo'lib chiqsin
  return mainMenu(ctx);
};

// =====================================================
// O'QUVCHINI TASDIQLASH (ustoz xabaridagi tugma)
// =====================================================

const setStudentStatus = async (ctx, status) => {
  await answer(ctx);
  if (!canStudents(ctx)) return mainMenu(ctx);
  const student = await Student.findById(ctx.match[1]);
  if (!student) return ctx.editMessageText("O'quvchi topilmadi (o'chirilgan bo'lishi mumkin).").catch(() => {});
  const updated = await Student.update(student.id, { status });
  await ctx.editMessageText(status === 'approved'
    ? `✅ <b>${esc(updated.name)}</b> tasdiqlandi. Darslar va masalalar ochildi.`
    : `✖️ <b>${esc(updated.name)}</b> rad etildi. U faqat o'yin botidan foydalanadi.`,
  { parse_mode: 'HTML' }).catch(() => {});
  if (status === 'approved' && updated.telegram_id) {
    ctx.telegram.sendMessage(updated.telegram_id,
      `🎉 <b>Ustoz sizni tasdiqladi!</b>\n\nEndi darslar, masalalar va uy vazifalari ochiq. Menyu uchun /start bosing.`,
      { parse_mode: 'HTML' }).catch(() => {});
  }
  logger.info(`O'quvchi holati: ${updated.name} → ${status}`);
};
const approveStudentHandler = (ctx) => setStudentStatus(ctx, 'approved');
const rejectStudentHandler = (ctx) => setStudentStatus(ctx, 'rejected');

// =====================================================
// DARSLAR
// =====================================================

const lessonText = (l) => {
  let t = `📌 <b>${esc(l.title)}</b>\n   ⏰ ${fmt(l.scheduledTime)} · ${l.durationMinutes || 60} daqiqa\n`;
  if (l.isOnline && l.meetingLink) t += `   💻 Onlayn: ${esc(l.meetingLink)}\n`;
  else t += `   🏫 Oflayn\n`;
  return t + '\n';
};

const lessonsHandler = async (ctx) => {
  await answer(ctx);
  let lessons = await Lesson.findUpcoming();

  if (!isAdmin(ctx)) {
    const student = await Student.findByTelegramId(ctx.from.id);
    if (!student || !school.isApproved(student)) return mainMenu(ctx);
    // Bo'sh ro'yxat = guruhning hammasi uchun
    lessons = lessons.filter(l => l.studentIds.length === 0 || l.studentIds.includes(student.id));
  }

  lessons = lessons.slice(0, 8);
  const rows = [];
  if (isAdmin(ctx)) {
    rows.push([Markup.button.callback("➕ Dars qo'shish", 'admin_add_lesson')]);
    lessons.forEach((l, i) => rows.push([Markup.button.callback(`✖️ ${i + 1}-darsni bekor qilish`, `lesson_cancel:${l.id}`)]));
  }
  rows.push(backBtn());

  if (lessons.length === 0) {
    return show(ctx, "📚 Hozircha rejalashtirilgan dars yo'q.", rows);
  }
  return show(ctx, `📚 <b>KELASI DARSLAR</b>\n\n${lessons.map((l, i) => `${i + 1}. ${lessonText(l)}`).join('')}`, rows);
};

// Admin: darsni bekor qilish (avval tasdiq so'raladi)
const lessonCancelHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const lesson = await Lesson.findById(ctx.match[1]);
  if (!lesson || lesson.status !== 'scheduled') return lessonsHandler(ctx);
  return show(ctx, `❓ Shu darsni bekor qilasizmi?\n\n${lessonText(lesson)}O'quvchilarga xabar boradi.`, [
    [Markup.button.callback('✅ Ha, bekor qilish', `lesson_cancel_ok:${lesson.id}`)],
    backBtn('btn_lessons', "◀️ Yo'q, orqaga")
  ]);
};

const lessonCancelConfirmHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const lesson = await Lesson.findById(ctx.match[1]);
  if (!lesson || lesson.status !== 'scheduled') return lessonsHandler(ctx);
  await Lesson.cancel(lesson.id);

  const students = await Student.findAll();
  const targets = lesson.studentIds.length
    ? students.filter(s => lesson.studentIds.includes(s.id))
    : students;
  let sent = 0;
  for (const s of targets) {
    if (!s.telegram_id) continue;
    try {
      await ctx.telegram.sendMessage(s.telegram_id,
        `❌ <b>Dars bekor qilindi</b>\n\n📌 ${esc(lesson.title)}\n⏰ ${fmt(lesson.scheduledTime)}`,
        { parse_mode: 'HTML' });
      sent++;
    } catch (_) { /* bloklagan */ }
  }
  logger.info(`Dars bekor qilindi: ${lesson.title}`);
  return show(ctx, `✅ Dars bekor qilindi. 📨 ${sent} ta o'quvchiga xabar yuborildi.`,
    [backBtn('btn_lessons', '📚 Darslar'), backBtn('btn_admin_panel', '◀️ Admin panel')]);
};

// =====================================================
// UY VAZIFALARI
// =====================================================

const statusEmoji = { assigned: '📌', in_progress: '⏳', completed: '✅' };

const homeworkHandler = async (ctx) => {
  await answer(ctx);

  if (isAdmin(ctx)) return adminHomeworkHandler(ctx);

  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student || !school.isApproved(student)) return mainMenu(ctx);

  const all = await Homework.findByStudentId(student.id);
  const open = all.filter(h => h.status !== 'completed').slice(0, 8);
  const doneCount = all.length - all.filter(h => h.status !== 'completed').length;

  if (open.length === 0) {
    return show(ctx,
      `✅ Bajarilmagan vazifa yo'q!\n\nJami bajarilgan: ${doneCount}`,
      [backBtn()]);
  }

  let text = `📝 <b>UY VAZIFALARIM</b>\n\n`;
  const rows = [];
  open.forEach((h, i) => {
    const late = h.dueDate && new Date(h.dueDate) < new Date();
    text += `${i + 1}. ${late ? '🔴' : statusEmoji[h.status] || '📌'} <b>${esc(h.title)}</b>\n`;
    if (h.description) text += `   ${esc(h.description)}\n`;
    text += `   Muddat: ${fmt(h.dueDate)}${late ? " (o'tib ketgan)" : ''}\n\n`;
    rows.push([Markup.button.callback(`📷 ${i + 1}-vazifa rasmi`, `hw_photo:${h.id}`), Markup.button.callback(`✅ Bajardim`, `hw_done:${h.id}`)]);
  });
  text += `Bajarilgan: ${doneCount}`;
  rows.push(backBtn());
  return show(ctx, text, rows);
};

const homeworkDoneHandler = async (ctx) => {
  const id = ctx.match[1];
  const student = await Student.findByTelegramId(ctx.from.id);
  const hw = await Homework.findById(id);
  if (!student || !hw || hw.studentId !== student.id) {
    await answer(ctx, 'Vazifa topilmadi');
    return homeworkHandler(ctx);
  }
  await Homework.complete(id);
  await answer(ctx, '👏 Barakalla!');

  const teacher = await getTeacher();
  if (teacher?.telegram_id) {
    ctx.telegram.sendMessage(teacher.telegram_id,
      `✅ <b>${esc(student.name)}</b> vazifani bajardi: ${esc(hw.title)}`,
      { parse_mode: 'HTML' }).catch(() => {});
  }
  return homeworkHandler(ctx);
};

// =====================================================
// STATISTIKA (o'quvchining o'zi)
// =====================================================

const statsHandler = async (ctx) => {
  await answer(ctx);
  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student || !school.isApproved(student)) return mainMenu(ctx);

  const hws = await Homework.findByStudentId(student.id);
  const done = hws.filter(h => h.status === 'completed').length;
  const rate = hws.length ? Math.round((done / hws.length) * 100) : 0;

  const history = Array.isArray(student.rating_history) ? student.rating_history : [];
  let change = '';
  if (history.length >= 2) {
    const diff = (history.at(-1)?.rating ?? 0) - (history.at(-2)?.rating ?? 0);
    change = diff > 0 ? ` 🔺 +${diff}` : diff < 0 ? ` 🔻 ${diff}` : '';
  }

  const w = student.weak_areas || {};
  const areas = [
    ['🎯 Taktika', w.tactics || 0],
    ['♜ Endshpil', w.endgame || 0],
    ['📖 Ochilish', w.openings || 0],
    ['⏰ Vaqt', w.timeManagement || 0],
    ['⚠️ Blunder', w.blunders || 0]
  ];
  const hasAreas = areas.some(([, v]) => v > 0);

  let text = `📊 <b>MENING STATISTIKAM</b>\n\n`;
  text += `👤 ${esc(student.name)}\n`;
  text += `⭐ Reyting: <b>${student.current_rating || 0}</b>${change}\n`;
  text += `📝 Vazifalar: ${done}/${hws.length} (${rate}%)\n\n`;
  if (hasAreas) {
    text += `<b>Ko'nikmalar:</b>\n${areas.map(([n, v]) => `${n}: ${v}%`).join('\n')}\n\n`;
    const weakest = areas.reduce((a, b) => (b[1] < a[1] ? b : a));
    text += `💡 Ko'proq e'tibor bering: <b>${weakest[0]}</b>`;
  } else {
    text += `💡 Ko'nikmalar bahosi ustoz tomonidan hali kiritilmagan.`;
  }
  return show(ctx, text, [backBtn()]);
};

// =====================================================
// LICHESS ULASH (o'quvchi)
// =====================================================

// "https://lichess.org/@/Magnus" yoki "Magnus" -> "Magnus"
const parseLichess = (text) => {
  const m = text.trim().match(/lichess\.org\/@\/([A-Za-z0-9_-]{2,30})/i)
    || text.trim().match(/^@?([A-Za-z0-9_-]{2,30})$/);
  return m ? m[1] : null;
};

const pickRating = (perfs = {}) =>
  perfs.rapid?.rating || perfs.blitz?.rating || perfs.bullet?.rating || perfs.classical?.rating || 0;

const lichessStart = async (ctx) => {
  await answer(ctx);
  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student || !school.isApproved(student)) return mainMenu(ctx);
  pending.set(ctx.from.id, { type: 'lichess', step: 'username', data: {} });
  return show(ctx,
    `♟ <b>Lichess akkauntini ulash</b>\n\n` +
    (student.lichess_id ? `Hozir ulangan: <b>${esc(student.lichess_id)}</b>\n\n` : '') +
    `Lichess'dagi foydalanuvchi nomingizni yoki profil havolasini yuboring.\n` +
    `Masalan: <code>https://lichess.org/@/Ali_2012</code>\n\n` +
    `Ulangandan keyin reytingingiz har kuni avtomatik yangilanadi.`,
    [backBtn('btn_back', '✖️ Bekor qilish')]);
};

const saveLichess = async (ctx, text) => {
  const username = parseLichess(text);
  if (!username) {
    await ctx.reply("❗ Tushunmadim. Foydalanuvchi nomini yoki lichess.org/@/... havolasini yuboring.");
    return;
  }
  let user;
  try {
    const res = await axios.get(`https://lichess.org/api/user/${encodeURIComponent(username)}`,
      { headers: { Accept: 'application/json' }, timeout: 8000 });
    user = res.data;
  } catch (e) {
    if (e.response?.status === 404) {
      await ctx.reply(`❗ Lichess'da "${username}" topilmadi. Qayta tekshirib yuboring.`);
    } else {
      await ctx.reply("⚠️ Lichess bilan bog'lanib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
    }
    return;
  }
  if (!user || user.disabled || user.closed) {
    await ctx.reply("❗ Bu akkaunt yopilgan. Boshqasini yuboring.");
    return;
  }

  pending.delete(ctx.from.id);
  const student = await Student.findByTelegramId(ctx.from.id);
  if (!student || !school.isApproved(student)) return mainMenu(ctx);
  await Student.update(student.id, { lichessId: user.username || username });
  const rating = pickRating(user.perfs);
  if (rating && rating !== Number(student.current_rating || 0)) {
    await Student.updateRating(student.id, rating);
  }
  logger.info(`Lichess ulandi: ${student.name} -> ${user.username}`);

  return ctx.reply(
    `✅ Lichess ulandi: <b>${esc(user.username)}</b>\n⭐ Reyting: <b>${rating || '—'}</b>\n\nReytingingiz har kuni avtomatik yangilanadi.\n\n` +
    `🔍 Eng oxirgi partiyangizni Stockfish 19 bilan chuqur tahlil qilishingiz mumkin (kuniga 2 ta).`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([...reviewRow(), [Markup.button.callback('🏠 Bosh menyu', 'btn_back')]]) });
};

// =====================================================
// ADMIN PANEL
// =====================================================

const adminPanelHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  pending.delete(ctx.from.id);

  const [students, lessons, hws] = await Promise.all([
    Student.findAll(), Lesson.findUpcoming(), Homework.findAll()
  ]);
  const openHw = hws.filter(h => h.status !== 'completed').length;

  return show(ctx,
    `👑 <b>ADMIN PANEL</b>\n\n` +
    `👥 O'quvchilar: ${students.length}\n` +
    `📚 Kelasi darslar: ${lessons.length}\n` +
    `📝 Ochiq vazifalar: ${openHw} / ${hws.length}`,
    [
      [Markup.button.callback("👥 O'quvchilar", 'admin_students'), Markup.button.callback("➕ O'quvchi qo'shish", 'admin_add_student')],
      [Markup.button.callback('⭐ Pro berish', 'admin_pro')],
      [Markup.button.callback("➕ Dars qo'shish", 'admin_add_lesson'), Markup.button.callback('📚 Darslar', 'btn_lessons')],
      [Markup.button.callback('➕ Vazifa berish', 'admin_add_hw'), Markup.button.callback('📝 Vazifalar', 'admin_homework')],
      [Markup.button.callback('📊 Statistika', 'admin_stats'), paint(Markup.button.callback('📋 Hammasi bir joyda', 'all_stats'), 'success')],
      backBtn()
    ]);
};

const adminStudentsHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const students = await Student.findAll();
  const rows = [backBtn('btn_admin_panel', '◀️ Admin panel')];

  if (students.length === 0) {
    return show(ctx,
      "👥 Hali o'quvchi yo'q.\n\nO'quvchilarga botni yuboring — ular /start bosib, \"Ro'yxatdan o'tish\" tugmasini bosishadi.",
      rows);
  }

  const hws = await Homework.findAll();
  let text = `👥 <b>O'QUVCHILAR</b> (${students.length})\n\n`;
  students.slice(0, 30).forEach((s, i) => {
    const mine = hws.filter(h => h.studentId === s.id);
    const done = mine.filter(h => h.status === 'completed').length;
    text += `${i + 1}. <b>${esc(s.name)}</b> — ⭐ ${s.current_rating || 0} · 📝 ${done}/${mine.length}\n`;
  });
  return show(ctx, text, rows);
};

const adminHomeworkHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const [hws, students] = await Promise.all([Homework.findAll(), Student.findAll()]);
  const names = Object.fromEntries(students.map(s => [s.id, s.name]));
  const open = hws.filter(h => h.status !== 'completed').slice(0, 15);
  const rows = [
    [Markup.button.callback('➕ Vazifa berish', 'admin_add_hw')],
    backBtn('btn_admin_panel', '◀️ Admin panel')
  ];

  if (open.length === 0) return show(ctx, "📝 Ochiq vazifa yo'q.", rows);

  let text = `📝 <b>OCHIQ VAZIFALAR</b>\n\n`;
  open.forEach((h, i) => {
    const late = h.dueDate && new Date(h.dueDate) < new Date();
    text += `${i + 1}. ${late ? '🔴' : '📌'} <b>${esc(h.title)}</b> — ${esc(names[h.studentId] || '?')}\n   Muddat: ${fmt(h.dueDate)}\n`;
  });
  return show(ctx, text, rows);
};

const adminStatsHandler = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const [students, lessons, hws] = await Promise.all([
    Student.findAll(), Lesson.findAll(), Homework.findAll()
  ]);
  const avg = students.length
    ? Math.round(students.reduce((s, x) => s + Number(x.current_rating || 0), 0) / students.length)
    : 0;
  const done = hws.filter(h => h.status === 'completed').length;
  const late = hws.filter(h => h.status !== 'completed' && h.dueDate && new Date(h.dueDate) < new Date()).length;
  const online = lessons.filter(l => l.isOnline).length;

  return show(ctx,
    `📊 <b>STATISTIKA</b>\n\n` +
    `<b>O'quvchilar:</b> ${students.length}, o'rtacha reyting ${avg}\n\n` +
    `<b>Darslar:</b> jami ${lessons.length} (onlayn ${online})\n` +
    `Tugallangan: ${lessons.filter(l => l.status === 'completed').length}\n` +
    `Rejada: ${lessons.filter(l => l.status === 'scheduled').length}\n\n` +
    `<b>Vazifalar:</b> ${done}/${hws.length} bajarilgan (${hws.length ? Math.round(done / hws.length * 100) : 0}%)\n` +
    `Muddati o'tgan: ${late}`,
    [backBtn('btn_admin_panel', '◀️ Admin panel')]);
};

// =====================================================
// ADMIN: DARS QO'SHISH (bosqichma-bosqich)
// =====================================================

const cancelRow = [Markup.button.callback('✖️ Bekor qilish', 'btn_admin_panel')];

// =====================================================
// ADMIN: O'QUVCHI QO'SHISH (ism → telefon)
// =====================================================

const canStudents = (ctx) => isAdmin(ctx) || staffSvc.can(ctx.staff, 'students');

const addStudentStart = async (ctx) => {
  await answer(ctx);
  if (!canStudents(ctx)) return mainMenu(ctx);
  pending.set(ctx.from.id, { type: 'student', step: 'name', data: {} });
  return show(ctx, "➕ <b>Yangi o'quvchi</b> (1/2)\n\nIsm-familiyasini yozing.\nMasalan: <i>Ali Valiyev</i>", [cancelRow]);
};

const saveStudentStep = async (ctx, state, text) => {
  if (state.step === 'name') {
    if (text.length < 2 || text.length > 60) { await ctx.reply("❗ Ismni to'g'ri yozing (2–60 belgi)."); return; }
    state.data.name = text;
    state.step = 'phone';
    await ctx.reply(`➕ <b>Yangi o'quvchi</b> (2/2)\n\n<b>${esc(text)}</b> — telefon raqamini yozing.\nMasalan: <code>+998 90 123 45 67</code>\n\nO'quvchi botga shu raqam bilan kirganda bot uni darhol taniydi.`,
      { parse_mode: 'HTML', ...Markup.inlineKeyboard([cancelRow]) });
    return;
  }
  const phone = normalizePhone(text);
  if (!phone) { await ctx.reply("❗ Raqamni to'liq yozing, masalan: +998 90 123 45 67"); return; }
  pending.delete(ctx.from.id);
  if (await Student.findByPhone(phone)) {
    await ctx.reply("❗ Bu raqam bilan o'quvchi allaqachon bor.", Markup.inlineKeyboard([backBtn('btn_admin_panel', '◀️ Admin panel')]));
    return;
  }
  const teacher = (await getTeacher()) || (await ensureTeacher(ctx));
  const s = await Student.create({ name: state.data.name, phone, teacherId: teacher.id });
  logger.info(`Botdan o'quvchi qo'shildi: ${s.name}`);
  await ctx.reply(
    `✅ O'quvchi qo'shildi: <b>${esc(s.name)}</b> · ${esc(phone)}\n\nUnga botni yuboring — /start bosib raqamini yuborsa, avtomatik ulanadi. Guruhga qo'shish saytda.`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback("➕ Yana qo'shish", 'admin_add_student')], backBtn('btn_admin_panel', '◀️ Admin panel')]) });
};

// =====================================================
// ADMIN: PRO (PREMIUM) BERISH — to'lov qilgan o'quvchiga
// =====================================================

const proStart = async (ctx) => {
  await answer(ctx);
  if (!(isAdmin(ctx) || staffSvc.can(ctx.staff, 'premium'))) return mainMenu(ctx);
  const page = Number(ctx.match?.[1] || 0);
  const all = (await Student.findAll()).sort((a, b) => a.name.localeCompare(b.name));
  if (!all.length) return show(ctx, "👥 Hali o'quvchi yo'q.", [backBtn('btn_admin_panel', '◀️ Admin panel')]);
  const per = 20;
  const rows = all.slice(page * per, page * per + per).map((s) => {
    const until = s.premium_until && new Date(s.premium_until) > new Date() ? ` ⭐ ${new Date(s.premium_until).toLocaleDateString('uz-UZ', { timeZone: TZ })}` : '';
    return [Markup.button.callback(`${s.name}${until}`.slice(0, 60), `pro_s:${s.id}`)];
  });
  const nav = [];
  if (page > 0) nav.push(Markup.button.callback('◀️', `admin_pro:${page - 1}`));
  if ((page + 1) * per < all.length) nav.push(Markup.button.callback('▶️', `admin_pro:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push(backBtn('btn_admin_panel', '◀️ Admin panel'));
  return show(ctx, "⭐ <b>Pro berish</b>\n\nKimga? (⭐ — hozir Pro, sanasi bilan)", rows);
};

const proPickDays = async (ctx) => {
  await answer(ctx);
  if (!(isAdmin(ctx) || staffSvc.can(ctx.staff, 'premium'))) return mainMenu(ctx);
  const s = await Student.findById(ctx.match[1]);
  if (!s) return proStart(ctx);
  const d = (n, label) => Markup.button.callback(label, `pro_d:${s.id}:${n}`);
  return show(ctx, `⭐ <b>${esc(s.name)}</b> — necha kunga Pro?\n\nMuddat tugamagan bo'lsa, ustiga qo'shiladi.`, [
    [d(10, '10 kun'), d(30, '1 oy'), d(90, '3 oy')],
    [d(180, '6 oy'), d(365, '1 yil')],
    [d(0, "❌ Pro'ni o'chirish")],
    backBtn('admin_pro', '◀️ Ro\'yxat')
  ]);
};

const proGive = async (ctx) => {
  await answer(ctx);
  if (!(isAdmin(ctx) || staffSvc.can(ctx.staff, 'premium'))) return mainMenu(ctx);
  const s = await Student.findById(ctx.match[1]);
  if (!s) return proStart(ctx);
  const days = Number(ctx.match[2]);
  const active = s.premium_until && new Date(s.premium_until) > new Date();
  const from = active ? new Date(s.premium_until) : new Date();
  const until = days === 0 ? null : new Date(from.getTime() + days * 864e5).toISOString();
  const { error } = await supabase.from('students').update({ premium_until: until }).eq('id', s.id);
  if (error) throw error;
  const date = until && new Date(until).toLocaleDateString('uz-UZ', { timeZone: TZ });
  if (until && s.telegram_id) {
    ctx.telegram.sendMessage(s.telegram_id, `⭐ Sizga LIVO Pro berildi — ${date} gacha.\nBarcha video darslar va cheksiz masalalar ochiq.`).catch(() => {});
  }
  logger.info(`Pro: ${s.name} -> ${until || "o'chirildi"}`);
  return show(ctx, until ? `✅ <b>${esc(s.name)}</b>ga Pro berildi — <b>${date}</b> gacha.` : `✅ <b>${esc(s.name)}</b>dan Pro olib tashlandi.`,
    [[Markup.button.callback('⭐ Yana Pro berish', 'admin_pro')], backBtn('btn_admin_panel', '◀️ Admin panel')]);
};

const addLessonStart = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  pending.set(ctx.from.id, { type: 'lesson', step: 'title', data: {} });
  return show(ctx, "➕ <b>Yangi dars</b> (1/3)\n\nDars mavzusini yozing.\nMasalan: <i>Endshpil: ladya va piyoda</i>", [cancelRow]);
};

const addHomeworkStart = async (ctx) => {
  await answer(ctx);
  if (!isAdmin(ctx)) return mainMenu(ctx);
  const students = await Student.findAll();
  if (students.length === 0) {
    return show(ctx, "👥 Avval o'quvchilar ro'yxatdan o'tishi kerak.", [backBtn('btn_admin_panel', '◀️ Admin panel')]);
  }
  pending.set(ctx.from.id, { type: 'hw', step: 'student', data: {} });
  const rows = [[Markup.button.callback('👥 Hammaga', 'hw_to:all')]];
  students.slice(0, 20).forEach(s => rows.push([Markup.button.callback(s.name, `hw_to:${s.id}`)]));
  rows.push(cancelRow);
  return show(ctx, "➕ <b>Yangi vazifa</b> (1/4)\n\nKimga berasiz?", rows);
};

const homeworkTargetHandler = async (ctx) => {
  await answer(ctx);
  const state = pending.get(ctx.from.id);
  if (!isAdmin(ctx) || state?.type !== 'hw') return adminPanelHandler(ctx);
  state.data.target = ctx.match[1];
  state.step = 'title';
  return show(ctx, "➕ <b>Yangi vazifa</b> (2/4)\n\nVazifa nomini yozing.\nMasalan: <i>Taktika: 20 ta mashq</i>", [cancelRow]);
};

const lessonOnlineHandler = async (ctx) => {
  await answer(ctx);
  const state = pending.get(ctx.from.id);
  if (!isAdmin(ctx) || state?.type !== 'lesson') return adminPanelHandler(ctx);
  if (ctx.match[1] === 'no') return saveLesson(ctx, state, null);
  state.step = 'link';
  return show(ctx, "💻 Zoom yoki Google Meet havolasini yuboring:", [cancelRow]);
};

const saveLesson = async (ctx, state, link) => {
  pending.delete(ctx.from.id);
  const teacher = await ensureTeacher(ctx);
  const lesson = await Lesson.create({
    teacherId: teacher.id,
    title: state.data.title,
    scheduledTime: state.data.time.toISOString(),
    isOnline: !!link,
    meetingLink: link
  });

  // O'quvchilarga xabar
  const students = await Student.findAll();
  const msg = `📚 <b>Yangi dars!</b>\n\n${lessonText(lesson)}`;
  let sent = 0;
  for (const s of students) {
    if (!s.telegram_id) continue;
    try {
      await ctx.telegram.sendMessage(s.telegram_id, msg, { parse_mode: 'HTML' });
      sent++;
    } catch (_) { /* o'quvchi botni bloklagan */ }
  }

  return ctx.reply(
    `✅ Dars saqlandi!\n\n${lessonText(lesson)}📨 ${sent} ta o'quvchiga xabar yuborildi.`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([backBtn('btn_admin_panel', '◀️ Admin panel')]) });
};

const saveHomework = async (ctx, state) => {
  pending.delete(ctx.from.id);
  const all = await Student.findAll();
  const target = state.data.target;
  // 'all' — hamma, 'g:<id>' — guruh a'zolari, aks holda bitta o'quvchi
  const targets = target === 'all' ? all
    : target.startsWith('g:') ? await G.members(target.slice(2))
      : all.filter(s => s.id === target);

  let sent = 0;
  for (const s of targets) {
    await Homework.create({
      studentId: s.id,
      title: state.data.title,
      description: state.data.description,
      type: 'general',
      dueDate: state.data.due.toISOString()
    });
    if (s.telegram_id) {
      try {
        await ctx.telegram.sendMessage(s.telegram_id,
          `📝 <b>Yangi uy vazifasi!</b>\n\n<b>${esc(state.data.title)}</b>\n` +
          (state.data.description ? `${esc(state.data.description)}\n` : '') +
          `Muddat: ${fmt(state.data.due)}`,
          { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback("📝 Vazifalarimni ko'rish", 'btn_homework')]]) });
        sent++;
      } catch (_) { /* bloklagan */ }
    }
  }

  return ctx.reply(
    `✅ Vazifa ${targets.length} ta o'quvchiga berildi. 📨 ${sent} tasiga xabar yuborildi.`,
    Markup.inlineKeyboard([backBtn('btn_admin_panel', '◀️ Admin panel')]));
};

// Admin forma to'ldirayotgan bo'lsa matnni shu yerda qabul qiladi.
// true qaytarsa — matn qayta ishlangan.
const handleText = async (ctx) => {
  const state = pending.get(ctx.from.id);
  const text = ctx.message.text.trim();

  if (state?.type === 'lichess') {
    await saveLichess(ctx, text);
    return true;
  }
  // O'quvchi menyusiz lichess havolasini yuborsa ham ulaymiz
  if (!state && !isAdmin(ctx) && /lichess\.org\/@\//i.test(text)) {
    if (await Student.findByTelegramId(ctx.from.id)) {
      await saveLichess(ctx, text);
      return true;
    }
  }

  if (!state || !(isAdmin(ctx) || ctx.staff)) return false;

  if (state.type === 'student') {
    await saveStudentStep(ctx, state, text);
    return true;
  }

  if (state.type === 'lesson') {
    if (state.step === 'title') {
      state.data.title = text;
      state.step = 'time';
      await ctx.reply("➕ <b>Yangi dars</b> (2/3)\n\nSana va vaqtini yozing.\nFormat: <code>KK.OO SS:DD</code>, masalan: <code>15.12 18:00</code>",
        { parse_mode: 'HTML', ...Markup.inlineKeyboard([cancelRow]) });
      return true;
    }
    if (state.step === 'time') {
      const time = parseDateTime(text);
      if (!time) {
        await ctx.reply("❗ Tushunmadim. Masalan shunday yozing: 15.12 18:00");
        return true;
      }
      state.data.time = time;
      state.step = 'online';
      await ctx.reply(`➕ <b>Yangi dars</b> (3/3)\n\n⏰ ${fmt(time)}\n\nDars onlaynmi?`, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('💻 Ha, onlayn', 'lesson_online:yes'), Markup.button.callback("🏫 Yo'q, oflayn", 'lesson_online:no')],
          cancelRow
        ])
      });
      return true;
    }
    if (state.step === 'link') {
      // "meet.google.com/abc" kabi https:// siz yuborilsa — o'zimiz qo'shamiz
      const link = /^https?:\/\//i.test(text) ? text : `https://${text}`;
      if (!/^https?:\/\/[^\s/]+\.[^\s/]+\S*$/i.test(link)) {
        await ctx.reply('❗ Havolani tushunmadim. Masalan: meet.google.com/abc-defg-hij');
        return true;
      }
      await saveLesson(ctx, state, link);
      return true;
    }
  }

  if (state.type === 'hw') {
    if (state.step === 'title') {
      state.data.title = text;
      state.step = 'description';
      await ctx.reply("➕ <b>Yangi vazifa</b> (3/4)\n\nQisqacha izoh yozing (yoki <code>-</code> yuboring).",
        { parse_mode: 'HTML', ...Markup.inlineKeyboard([cancelRow]) });
      return true;
    }
    if (state.step === 'description') {
      state.data.description = text === '-' ? null : text;
      state.step = 'due';
      await ctx.reply("➕ <b>Yangi vazifa</b> (4/4)\n\nNecha kunda topshirish kerak? Raqam yozing, masalan: <code>3</code>",
        { parse_mode: 'HTML', ...Markup.inlineKeyboard([cancelRow]) });
      return true;
    }
    if (state.step === 'due') {
      const days = parseInt(text, 10);
      if (!days || days < 1 || days > 60) {
        await ctx.reply('❗ 1 dan 60 gacha raqam yozing.');
        return true;
      }
      const due = new Date(Date.now() + days * 86400000);
      due.setUTCHours(18, 59, 0, 0); // Toshkent vaqti bilan 23:59
      state.data.due = due;
      await saveHomework(ctx, state);
      return true;
    }
  }

  return false;
};

// Xodim: guruhga vazifa berish (vazifa nomidan boshlanadi)
const startGroupHomework = async (ctx) => {
  await answer(ctx);
  if (!ctx.staff && !isAdmin(ctx)) return mainMenu(ctx);
  const g = await G.get(ctx.match[1]);
  if (!g) return mainMenu(ctx);
  pending.set(ctx.from.id, { type: 'hw', step: 'title', data: { target: `g:${g.id}` } });
  return show(ctx, `📝 <b>${esc(g.name)}</b> guruhiga vazifa (1/3)\n\nVazifa nomini yozing.\nMasalan: <i>Taktika: 20 ta mashq</i>`,
    [[Markup.button.callback('✖️ Bekor qilish', 'btn_back')]]);
};

// Har bir handlerni xatodan himoyalash
const safe = (fn) => async (ctx) => {
  try {
    return await fn(ctx);
  } catch (error) {
    logger.error(`Menyu xatosi: ${error.message}`);
    await answer(ctx);
    try { await ctx.reply("❌ Xatolik yuz berdi. /start bosib qayta urinib ko'ring."); } catch (_) { /* tarmoq */ }
  }
};

module.exports = {
  safe,
  show,
  paint,
  handleText,
  mainMenu,
  registerHandler,
  approveStudentHandler,
  levelHandler,
  askLevel,
  rejectStudentHandler,
  contactHandler,
  getTeacher,
  isAdminCtx: (ctx) => isAdmin(ctx),
  startGroupHomework,
  appUrl,
  lessonsHandler,
  homeworkHandler,
  homeworkDoneHandler,
  statsHandler,
  adminPanelHandler,
  adminStudentsHandler,
  adminHomeworkHandler,
  adminStatsHandler,
  addLessonStart,
  addHomeworkStart,
  homeworkTargetHandler,
  lessonOnlineHandler,
  lessonCancelHandler,
  lessonCancelConfirmHandler,
  lichessStart,
  addStudentStart,
  proStart,
  proPickDays,
  proGive
};
