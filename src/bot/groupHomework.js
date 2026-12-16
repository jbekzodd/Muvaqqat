const { Markup } = require('telegraf');
const { supabase } = require('../config/database');
const ai = require('../services/aiHelper');
const Student = require('../models/Student');
const Homework = require('../models/Homework');
const school = require('../services/school');
const logger = require('../utils/logger');
const { answerKeyOf } = require('./homeworkPhoto');

/**
 * Guruhda uy vazifasi va bitta tugmada hammaning statistikasi.
 *
 * Guruhda: o'quvchi daftar rasmini izohida "vazifa" (yoki #vazifa, /vazifa) so'zi bilan yuboradi.
 * Bot o'quvchini Telegram hisobi bo'yicha taniydi (botda ism-familiyasi bilan ro'yxatdan o'tgan bo'ladi),
 * rasmni ustozga yuboradi, eng yaqin bajarilmagan vazifasini "bajarildi" qiladi va AI izohini
 * o'quvchining o'ziga shaxsiy chatda yuboradi. Guruhga faqat "qabul qilindi" degan qisqa javob yoziladi.
 *
 * Guruh mavzuli bo'lishi mumkin: Telegram'dagi mavzu (topic) nomi o'zi olinadi, yoki ustoz
 * guruhda /mavzu Nomi deb yozadi. Mavzusiz guruh ham ishlaydi.
 *
 * Bot guruhdagi rasmlarni ko'rishi uchun uni guruhda admin qilish kerak (Telegram qoidasi).
 */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const isGroup = (ctx) => ['group', 'supergroup'].includes(ctx.chat?.type);
const HW_WORD = /(^|\s|#|\/)(vazifa|uyga\s*vazifa|домашка|задание)(@\w+)?(\s|$|[.,!])/i;

const teacher = async () => {
  const { data } = await supabase.from('users').select('telegram_id').eq('is_admin', true)
    .order('created_at', { ascending: true }).limit(1).maybeSingle();
  return data;
};

// Guruh mavzusi: avval Telegram mavzusi (forum topic), keyin ustoz /mavzu bilan qo'ygan nom
const topicOf = async (ctx) => {
  const r = ctx.message?.reply_to_message;
  if (ctx.message?.is_topic_message && r?.forum_topic_created?.name) return r.forum_topic_created.name;
  const { data, error } = await supabase.from('tg_groups').select('topic').eq('chat_id', ctx.chat.id).maybeSingle();
  if (error) return null; // jadval hali yo'q bo'lsa ham ishlayveradi
  return data?.topic || null;
};

const threadOpts = (ctx) => ({
  ...(ctx.message?.message_thread_id && ctx.message?.is_topic_message ? { message_thread_id: ctx.message.message_thread_id } : {}),
  reply_parameters: { message_id: ctx.message.message_id, allow_sending_without_reply: true }
});

const download = async (ctx, fileId) => {
  const link = await ctx.telegram.getFileLink(fileId);
  const r = await fetch(String(link));
  if (!r.ok) throw new Error(`rasm yuklanmadi: ${r.status}`);
  return { data: Buffer.from(await r.arrayBuffer()).toString('base64'), mediaType: 'image/jpeg' };
};

/** Guruhdagi vazifa rasmi. Ishlasa true qaytaradi. */
const handle = async (ctx) => {
  if (process.env.AI_BOT) return false; // guruhda vazifani Bekzod AI tekshiradi
  if (!isGroup(ctx) || !ctx.message?.photo || !ctx.from) return false;
  const caption = ctx.message.caption || '';
  const toBot = ctx.message.reply_to_message?.from?.id === ctx.botInfo?.id;
  if (!HW_WORD.test(caption) && !toBot) return false;

  const opts = threadOpts(ctx);
  const student = await Student.findByTelegramId(ctx.from.id).catch(() => null);
  if (!student || !school.isApproved(student)) {
    const u = ctx.botInfo?.username;
    await ctx.reply(
      "📝 Vazifani qabul qilish uchun botda ism-familiyangiz bilan ro'yxatdan o'ting." + (u ? ` Botga kiring: @${u} va /start bosing.` : ''),
      opts
    ).catch(() => {});
    return true;
  }

  const topic = await topicOf(ctx);
  const photos = ctx.message.photo;
  const big = [...photos].sort((a, b) => a.width - b.width).find((x) => x.width >= 1000) || photos[photos.length - 1];

  // Eng yaqin bajarilmagan vazifa (bo'lmasa, vazifasiz topshiriq sifatida saqlanadi)
  const hws = await Homework.findByStudentId(student.id).catch(() => []);
  const hw = hws.find((h) => h.status !== 'completed') || null;

  const where = [ctx.chat.title, topic].filter(Boolean).join(' · ');
  const t = await teacher();
  if (t?.telegram_id) {
    await ctx.telegram.sendPhoto(t.telegram_id, big.file_id, {
      caption: `📷 ${student.name} — ${hw ? `vazifa: ${hw.title}` : 'uy vazifasi'}\n👥 ${where}`.slice(0, 1000)
    }).catch((e) => logger.warn(`Guruh vazifasi ustozga: ${e.message}`));
  }
  if (hw) await Homework.complete(hw.id).catch(() => {});

  let feedback = null;
  if (ai.enabled()) {
    try {
      const key = hw ? answerKeyOf(hw) : null;
      const text = [
        `Bu o'quvchining uy vazifasi rasmi${topic ? ` (mavzu: ${topic})` : ''}.`,
        hw ? `Vazifa: ${hw.title}.${hw.description ? ` Matni: ${hw.description}` : ''}` : '',
        key ? `Ustozning javoblar kaliti (o'quvchiga aytma, faqat solishtir): ${key}` : 'Javoblar kaliti yo\'q: har bir topshiriqni o\'zing tekshir.',
        'Har bir topshiriq uchun qisqa yoz: to\'g\'ri yoki noto\'g\'ri. Noto\'g\'ri bo\'lsa to\'g\'ri javobni aytma, bitta ishora ber.',
        'Oxirida bitta qatorda xulosa: nechta to\'g\'ri, nechta qayta ko\'rish kerak. Rasm o\'qilmasa yoki shaxmatga oid bo\'lmasa, shuni ayt.'
      ].filter(Boolean).join('\n');
      const res = await ai.ask({ tgId: ctx.from.id, text, image: await download(ctx, big.file_id) });
      if (res.ok) feedback = res.text;
    } catch (e) { logger.warn(`Guruh vazifasi AI: ${e.message}`); }
  }

  await supabase.from('hw_submissions').insert({
    student_id: student.id, homework_id: hw?.id || null, chat_id: ctx.chat.id, chat_title: ctx.chat.title || null,
    topic, file_id: big.file_id, ai_feedback: feedback ? feedback.slice(0, 4000) : null
  }).then(({ error }) => { if (error) logger.warn(`hw_submissions: ${error.message}`); });

  let dm = false;
  if (feedback) {
    if (hw) await Homework.update(hw.id, { feedback: feedback.slice(0, 4000) }).catch(() => {});
    dm = await ctx.telegram.sendMessage(ctx.from.id, `🤖 Vazifangiz bo'yicha izoh${hw ? ` (${hw.title})` : ''}:\n\n${feedback}`.slice(0, 4000))
      .then(() => true).catch(() => false);
    if (t?.telegram_id) ctx.telegram.sendMessage(t.telegram_id, `🤖 AI izohi (${student.name}):\n${feedback}`.slice(0, 4000)).catch(() => {});
  }
  await ctx.reply(
    `✅ ${student.name}: vazifa qabul qilindi, ustozga yuborildi.` + (dm ? ' Izoh shaxsiy chatingizda.' : ''),
    opts
  ).catch(() => {});
  return true;
};

/** /mavzu Nomi — guruhga mavzu qo'yish (faqat xodim). /mavzu bo'sh — mavzuni olib tashlash. */
const setTopic = async (ctx) => {
  if (!isGroup(ctx)) return ctx.reply("Bu buyruq guruhda ishlaydi: botni guruhga qo'shib, o'sha yerda /mavzu Nomi deb yozing.");
  if (!ctx.staff && !require('./handlers/manageHandler').isAdminCtx(ctx)) return ctx.reply("Mavzuni faqat ustoz qo'yadi.", threadOpts(ctx));
  const topic = String(ctx.message.text || '').replace(/^\/mavzu(@\w+)?/i, '').trim().slice(0, 120) || null;
  const { error } = await supabase.from('tg_groups').upsert({ chat_id: ctx.chat.id, title: ctx.chat.title || null, topic, updated_at: new Date().toISOString() });
  if (error) { logger.warn(`tg_groups: ${error.message}`); return ctx.reply('Mavzuni saqlab bo\'lmadi, birozdan so\'ng urinib ko\'ring.', threadOpts(ctx)); }
  return ctx.reply(topic ? `📌 Guruh mavzusi: ${topic}` : '📌 Guruh mavzusiz.', threadOpts(ctx));
};

// ---------------- Bitta tugmada hammaning statistikasi ----------------
const DAY = 864e5;
const allStatsText = async () => {
  const since = new Date(Date.now() - 7 * DAY).toISOString();
  const [{ data: students }, { data: hws }, { data: players }] = await Promise.all([
    supabase.from('students').select('id, name, telegram_id, status, puzzles_solved, puzzle_rating, streak, coins, last_active_day, current_rating').order('name'),
    supabase.from('homeworks').select('student_id, status, due_date'),
    supabase.from('players').select('id, telegram_id')
  ]);
  const list = (students || []).filter((s) => school.isApproved(s));
  const pidByTg = new Map((players || []).filter((p) => p.telegram_id).map((p) => [String(p.telegram_id), p.id]));
  const pids = list.map((s) => pidByTg.get(String(s.telegram_id))).filter(Boolean);
  const games = new Map();
  if (pids.length) {
    const { data: gs } = await supabase.from('games').select('white_id, black_id').gte('created_at', since).eq('status', 'finished')
      .or(pids.map((id) => `white_id.eq.${id},black_id.eq.${id}`).join(',')).limit(5000);
    for (const g of gs || []) for (const id of [g.white_id, g.black_id]) games.set(String(id), (games.get(String(id)) || 0) + 1);
  }
  const now = Date.now();
  const lines = list.map((s, i) => {
    const mine = (hws || []).filter((h) => h.student_id === s.id);
    const done = mine.filter((h) => h.status === 'completed').length;
    const late = mine.filter((h) => h.status !== 'completed' && h.due_date && new Date(h.due_date).getTime() < now).length;
    const g = games.get(String(pidByTg.get(String(s.telegram_id)))) || 0;
    const last = s.last_active_day ? Math.round((now - Date.parse(s.last_active_day)) / DAY) : null;
    return `${i + 1}. <b>${esc(s.name)}</b>\n` +
      `   📝 ${done}/${mine.length}${late ? ` (⏰ ${late} kechikkan)` : ''} · 🧩 ${s.puzzles_solved || 0} (${s.puzzle_rating || 1500})` +
      ` · 🎮 ${g} · 🔥 ${s.streak || 0} · ${last === null ? 'kirmagan' : last <= 0 ? 'bugun' : `${last} kun oldin`}`;
  });
  const head = `📋 <b>Hamma o'quvchilar</b> (${list.length} ta)\n` +
    `📝 vazifa bajardi/jami · 🧩 masala (reyting) · 🎮 7 kunlik o'yin · 🔥 seriya · oxirgi kirgan\n`;
  return { head, lines };
};

/** "📋 Hammasi" tugmasi yoki /hammasi — faqat xodimga, har doim shaxsiy chatga */
const allStats = async (ctx) => {
  if (ctx.callbackQuery) { try { await ctx.answerCbQuery(); } catch (_) { /* eski */ } }
  if (!ctx.staff && !require('./handlers/manageHandler').isAdminCtx(ctx)) return ctx.reply("Bu bo'lim faqat ustoz uchun.");
  const { head, lines } = await allStatsText();
  const chunks = []; let cur = head;
  for (const l of lines.length ? lines : ["Hali tasdiqlangan o'quvchi yo'q."]) {
    if ((cur + '\n' + l).length > 3800) { chunks.push(cur); cur = ''; }
    cur += '\n' + l;
  }
  chunks.push(cur);
  const to = ctx.from.id; // guruhda so'ralsa ham ro'yxat faqat ustozning o'ziga boradi
  for (let i = 0; i < chunks.length; i++) {
    const last = i === chunks.length - 1;
    await ctx.telegram.sendMessage(to, chunks[i], { parse_mode: 'HTML', ...(last ? Markup.inlineKeyboard([[Markup.button.callback('🔄 Yangilash', 'all_stats')]]) : {}) });
  }
  if (isGroup(ctx)) await ctx.reply('📋 Ro\'yxat shaxsiy chatingizga yuborildi.', threadOpts(ctx)).catch(() => {});
};

module.exports = { handle, setTopic, allStats, allStatsText, HW_WORD };
