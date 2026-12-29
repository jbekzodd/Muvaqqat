const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const Lesson = require('../models/Lesson');
const Student = require('../models/Student');
const tiers = require('./tiers');

/**
 * Maktab: darslar jadvali, himoyalangan video darslar, Premium va
 * ilovadagi masala hisobi. Ustoz sayti, bot va o'quvchi ilovasi
 * shu yerdagi bitta mantiqdan foydalanadi.
 */

const TZ = 'Asia/Tashkent';
const FREE_PUZZLES_PER_DAY = 5;
// Ustoz tasdiqlagan LIVO o'quvchilari uchun kunlik masala (Render'da STUDENT_PUZZLES_PER_DAY bilan o'zgartirsa bo'ladi)
const STUDENT_PUZZLES_PER_DAY = Math.max(1, Number(process.env.STUDENT_PUZZLES_PER_DAY) || 50);
const dailyPuzzles = (s) => (isApproved(s) ? STUDENT_PUZZLES_PER_DAY : FREE_PUZZLES_PER_DAY);
const VIDEO_TTL_HOURS = 24;

// Maktab botining Telegram API'si (server ishga tushgandan keyin bor)
const telegram = () => require('../bot').bot.telegram;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (date) => new Date(date).toLocaleString('uz-UZ', {
  timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
});
const todayTashkent = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const fail = (message, status = 400) => { const e = new Error(message); e.status = status; e.expose = true; throw e; };

// Pullik Pro muddati (tashqaridagilar uchun, ustoz kun beradi). Amaldagi daraja uchun isPro/isMax.
const isPremium = (s) => !!s?.premium_until && new Date(s.premium_until) > new Date();
// Pro: tasdiqlangan o'quvchi, pullik Pro yoki Max. Max: taklif orqali, qo'lda yoki xodim.
const isPro = (s) => tiers.isPro(s);
const isMax = (s) => tiers.isMax(s);
// Ustoz tasdiqlaganmi (eski yozuvlarda ustun bo'lmasa — tasdiqlangan deb olinadi)
const isApproved = (s) => (s?.status || 'approved') === 'approved';

const teacher = async () => {
  const { data } = await supabase.from('users').select('*').eq('is_admin', true)
    .order('created_at', { ascending: true }).limit(1).maybeSingle();
  return data;
};

const sendTo = async (students, text, extra = {}) => {
  let sent = 0;
  for (const s of students) {
    if (!s.telegram_id) continue;
    try {
      await telegram().sendMessage(s.telegram_id, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
      sent++;
    } catch (_) { /* botni bloklagan */ }
  }
  return sent;
};

// =====================================================
// DARSLAR JADVALI
// =====================================================

const lessonText = (l) =>
  `📌 <b>${esc(l.title)}</b>\n⏰ ${fmt(l.scheduledTime)} · ${l.durationMinutes || 60} daqiqa\n` +
  (l.isOnline && l.meetingLink ? `💻 Onlayn: ${esc(l.meetingLink)}\n` : '🏫 Oflayn\n');

// studentIds bo'sh = hamma o'quvchilar uchun
const createLesson = async ({ title, scheduledTime, durationMinutes = 60, meetingLink = null, studentIds = [], description = null }) => {
  const t = await teacher();
  if (!t) fail('Avval Telegram botda /start bosing.');
  if (!title || title.trim().length < 2) fail("Dars mavzusini yozing.");
  const when = new Date(scheduledTime);
  if (isNaN(when)) fail("Sana va vaqtni to'g'ri kiriting.");
  if (when < new Date(Date.now() - 60000)) fail("O'tib ketgan vaqtga dars qo'shib bo'lmaydi.");
  let link = meetingLink ? String(meetingLink).trim() : null;
  if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;

  const lesson = await Lesson.create({
    teacherId: t.id, title, description, scheduledTime: when.toISOString(),
    durationMinutes: Number(durationMinutes) || 60, isOnline: !!link, meetingLink: link, studentIds
  });
  const all = await Student.findAll();
  const targets = studentIds.length ? all.filter((s) => studentIds.includes(s.id)) : all;
  const sent = await sendTo(targets, `📚 <b>Yangi dars!</b>\n\n${lessonText(lesson)}`);
  logger.info(`Dars qo'shildi: ${lesson.title} (${sent} ta xabar)`);
  return { lesson, sent };
};

const cancelLesson = async (id) => {
  const lesson = await Lesson.findById(id);
  if (!lesson || lesson.status !== 'scheduled') fail('Dars topilmadi yoki allaqachon bekor qilingan.', 404);
  await Lesson.cancel(id);
  const all = await Student.findAll();
  const targets = lesson.studentIds.length ? all.filter((s) => lesson.studentIds.includes(s.id)) : all;
  const sent = await sendTo(targets, `❌ <b>Dars bekor qilindi</b>\n\n📌 ${esc(lesson.title)}\n⏰ ${fmt(lesson.scheduledTime)}`);
  return { sent };
};

const lessonsForStudent = async (student) => {
  const groups = require('./groups');
  const [list, mine] = await Promise.all([Lesson.findCurrent(), groups.groupsOfStudent(student.id).catch(() => [])]);
  const own = list.filter((l) => l.studentIds.length === 0 || l.studentIds.includes(student.id));
  // Guruhning haftalik jadvalidan eng yaqin dars: o'quvchi asosan shunga keladi
  const weekly = mine.map((g) => ({ g, n: groups.nextLesson(g) })).filter((x) => x.n).map(({ g, n }) => ({
    id: `g:${g.id}`, title: g.name, scheduledTime: n.start.toISOString(), durationMinutes: n.minutes, meetingLink: g.meeting_link || null, isOnline: true, studentIds: []
  }));
  return [...own, ...weekly].sort((a, b) => new Date(a.scheduledTime) - new Date(b.scheduledTime));
};

// =====================================================
// VIDEO DARSLAR (himoyalangan)
// =====================================================

// O'rganish bo'limi: video qaysi mavzuga tegishli ekani izohdagi "#mavzu:t_rux" qatorida saqlanadi
// (baza o'zgarmaydi). YouTube havolasi bilan qo'shilgan video file_id = "yt:<id>" bo'ladi.
const TOPIC_RE = /^\s*#mavzu:([a-z0-9_]+)\s*$/m;
const topicOf = (v) => (String(v?.description || '').match(TOPIC_RE) || [])[1] || null;
const cleanDesc = (d) => String(d || '').replace(TOPIC_RE, '').trim() || null;
const withTopic = (d, topic) => {
  const rest = cleanDesc(d);
  const t = String(topic || '').trim();
  if (!t) return rest;
  if (!/^[a-z0-9_]{2,40}$/.test(t)) fail("Mavzu noto'g'ri.");
  return [rest, `#mavzu:${t}`].filter(Boolean).join('\n');
};
const ytIdOf = (v) => (String(v?.file_id || '').startsWith('yt:') ? v.file_id.slice(3) : null);
// youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/…, /embed/… → 11 belgili id
const parseYouTube = (url) => {
  const m = String(url || '').trim().match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
};

const listVideos = async ({ publishedOnly = false } = {}) => {
  let q = supabase.from('video_lessons').select('*').order('position').order('created_at');
  if (publishedOnly) q = q.eq('published', true);
  const { data, error } = await q;
  if (error) throw error;
  return data;
};

const getVideo = async (id) => {
  const { data, error } = await supabase.from('video_lessons').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};

// Ustoz botga video yuborganda — qoralama sifatida saqlanadi
const saveVideoDraft = async ({ fileId, caption, duration }) => {
  const { data: last } = await supabase.from('video_lessons').select('position').order('position', { ascending: false }).limit(1).maybeSingle();
  const title = (caption || '').split('\n')[0].trim().slice(0, 120) || 'Yangi video dars';
  const description = (caption || '').split('\n').slice(1).join('\n').trim() || null;
  const { data, error } = await supabase.from('video_lessons').insert({
    title, description, file_id: fileId, duration_sec: duration || null, position: (last?.position ?? 0) + 1
  }).select('*').single();
  if (error) throw error;
  return data;
};

const updateVideo = async (id, body) => {
  const patch = {};
  if (body.title !== undefined) {
    if (String(body.title).trim().length < 2) fail('Dars nomini yozing.');
    patch.title = String(body.title).trim().slice(0, 120);
  }
  if (body.description !== undefined || body.topic !== undefined) {
    const cur = await getVideo(id);
    const desc = body.description !== undefined ? String(body.description || '').trim().slice(0, 1000) : cleanDesc(cur?.description);
    const topic = body.topic !== undefined ? body.topic : topicOf(cur);
    patch.description = withTopic(desc, topic);
  }
  if (body.position !== undefined) patch.position = Number(body.position) || 0;
  for (const k of ['is_free', 'access_all', 'published']) if (body[k] !== undefined) patch[k] = !!body[k];
  if (body.student_ids !== undefined) patch.student_ids = Array.isArray(body.student_ids) ? body.student_ids.map(String) : [];
  const { data, error } = await supabase.from('video_lessons').update(patch).eq('id', id).select('*').single();
  if (error) throw error;
  return data;
};

// YouTube (yopiq havola) videosini mavzuga qo'shish: ilovaning o'zida ochiladi
const saveVideoLink = async ({ url, title, topic }) => {
  const yt = parseYouTube(url);
  if (!yt) fail("YouTube havolasini tekshiring (masalan, https://youtu.be/...).");
  if (String(title || '').trim().length < 2) fail('Dars nomini yozing.');
  const { data: last } = await supabase.from('video_lessons').select('position').order('position', { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase.from('video_lessons').insert({
    title: String(title).trim().slice(0, 120), description: withTopic('', topic), file_id: `yt:${yt}`, position: (last?.position ?? 0) + 1
  }).select('*').single();
  if (error) throw error;
  return data;
};

const deleteVideo = async (id) => {
  const { error } = await supabase.from('video_lessons').delete().eq('id', id);
  if (error) throw error;
};

/**
 * O'quvchi uchun dars holati:
 *  hidden — ko'rinmaydi (faqat tanlanganlar uchun va u yo'q)
 *  open   — ko'ra oladi (bepul, alohida berilgan yoki Premium)
 *  locked — ro'yxatda bor, lekin Premium kerak
 */
const videoAccess = (lesson, student) => {
  const assigned = (lesson.student_ids || []).includes(student.id);
  // Tasdiqlanmagan o'quvchi faqat bepul (sinov) darslarni ko'radi
  if (!isApproved(student)) return lesson.access_all && lesson.is_free ? 'open' : (lesson.access_all ? 'locked' : 'hidden');
  if (!lesson.access_all && !assigned) return 'hidden';
  // Keyingi darslar: ustoz tasdiqlagan yoki to'lov qilgan (Premium) o'quvchiga ochiq
  if (lesson.is_free || assigned || isApproved(student) || isPro(student)) return 'open';
  return 'locked';
};

const videosForStudent = async (student) => (await listVideos({ publishedOnly: true }))
  .map((v) => ({ v, access: videoAccess(v, student) }))
  .filter((x) => x.access !== 'hidden')
  .map(({ v, access }) => ({
    id: v.id, title: v.title, description: cleanDesc(v.description), durationSec: v.duration_sec, isFree: v.is_free, access,
    topic: topicOf(v), kind: ytIdOf(v) ? 'yt' : 'tg', ...(access === 'open' && ytIdOf(v) ? { yt: ytIdOf(v) } : {})
  }));

// Videoni botdagi chatga himoyalangan holda yuborish
const deliverVideo = async (student, lessonId) => {
  const lesson = await getVideo(lessonId);
  if (!lesson || !lesson.published) fail('Dars topilmadi.', 404);
  const access = videoAccess(lesson, student);
  if (access === 'hidden') fail('Dars topilmadi.', 404);
  if (access === 'locked') fail(isApproved(student)
    ? 'Bu dars Pro tarifda. Ustozingizga murojaat qiling.'
    : "Bu dars ustoz tasdiqlagandan yoki to'lovdan keyin ochiladi.", 403);
  if (ytIdOf(lesson)) fail("Bu video ilovaning o'zida, O'rganish bo'limida ochiladi.");
  if (!student.telegram_id) fail('Avval botda telefon raqamingizni ulang.');

  const caption = `🎬 <b>${esc(lesson.title)}</b>${lesson.description ? `\n\n${esc(lesson.description)}` : ''}\n\n` +
    `🔒 Himoyalangan video: boshqaga yuborib, saqlab yoki ekranni yozib bo'lmaydi. ${VIDEO_TTL_HOURS} soatdan keyin o'chadi — kerak bo'lsa ilovadan qayta ochasiz.`;
  const msg = await telegram().sendVideo(student.telegram_id, lesson.file_id, {
    caption, parse_mode: 'HTML', protect_content: true, supports_streaming: true
  });
  await supabase.from('video_deliveries').insert({
    lesson_id: lesson.id, student_id: student.id, chat_id: student.telegram_id, message_id: msg.message_id
  });
  return { ok: true };
};

// Eski videolarni chatdan o'chirish (Telegram 48 soatgacha o'chirishga ruxsat beradi)
const cleanupDeliveries = async () => {
  const before = new Date(Date.now() - VIDEO_TTL_HOURS * 3600 * 1000).toISOString();
  const { data } = await supabase.from('video_deliveries').select('*').eq('deleted', false).lt('sent_at', before).limit(200);
  for (const d of data || []) {
    try { await telegram().deleteMessage(d.chat_id, d.message_id); } catch (_) { /* allaqachon o'chirilgan */ }
    await supabase.from('video_deliveries').update({ deleted: true }).eq('id', d.id);
  }
  if (data?.length) logger.info(`🎬 ${data.length} ta eski video chatdan o'chirildi`);
};

// =====================================================
// MASALALAR: reyting, kunlik limit, tanga va seriya (serverda)
// =====================================================

const puzzleState = (s) => {
  const today = todayTashkent();
  const used = s.puzzle_day === today ? s.puzzles_today : 0;
  const premium = isPro(s);
  return {
    rating: s.puzzle_rating, solved: s.puzzles_solved, coins: s.coins,
    streak: s.last_active_day && (s.last_active_day === today || s.last_active_day === yesterday()) ? s.streak : 0,
    usedToday: used, limit: premium ? null : dailyPuzzles(s),
    left: premium ? null : Math.max(0, dailyPuzzles(s) - used),
    student: isApproved(s)
  };
};

const yesterday = () => new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: TZ });

// Yangi masala ochildi — limit shu yerda hisoblanadi
const startPuzzle = async (student) => {
  if (!isApproved(student)) fail("Masalalar ustoz tasdiqlagandan keyin ochiladi.", 403);
  const st = puzzleState(student);
  if (st.left === 0) fail(`Bugungi ${st.limit} ta masala tugadi. Ertaga yana ochiladi.`, 403);
  const today = todayTashkent();
  const { data, error } = await supabase.from('students')
    .update({ puzzle_day: today, puzzles_today: st.usedToday + 1 }).eq('id', student.id).select('*').single();
  if (error) throw error;
  return puzzleState(data);
};

// Masala natijasi: Elo bo'yicha reyting, yordamsiz to'g'ri yechilsa +1 tanga va seriya.
// Kunlik chegara yechilgan (tanga berilgan) masalalar bo'yicha sanaladi, ochilgan masalalar bo'yicha emas:
// 29-dekabrgacha birinchi 10 ta ochilgan masaladan keyin hech kimga tanga tushmay qolgan edi
const PUZZLE_COIN = 1;
const PUZZLE_COIN_MAX = Math.max(1, Number(process.env.PUZZLE_COIN_MAX) || STUDENT_PUZZLES_PER_DAY);
// Bugun masaladan necha marta tanga olgan. O'qib bo'lmasa 0: o'quvchi tangasiz qolmasin
const puzzleCoinsToday = async (studentId) => {
  const { count, error } = await supabase.from('coin_log').select('id', { count: 'exact', head: true })
    .eq('student_id', studentId).eq('reason', 'puzzle').gte('created_at', tashkentMidnight());
  return error ? 0 : count || 0;
};
const finishPuzzle = async (student, { puzzleRating, win, hinted }) => {
  const pr = Math.max(400, Math.min(3500, Number(puzzleRating) || 1500));
  const e = 1 / (1 + 10 ** ((pr - student.puzzle_rating) / 400));
  const k = student.puzzles_solved < 20 ? 40 : 20;
  const delta = Math.round(k * ((win && !hinted ? 1 : 0) - e));
  const today = todayTashkent();
  const patch = { puzzle_rating: Math.max(400, student.puzzle_rating + delta) };
  if (win) {
    patch.puzzles_solved = student.puzzles_solved + 1;
    const startedToday = student.puzzle_day === today ? student.puzzles_today : 0;
    // Ochilgan masaladan ko'p tanga berilmaydi (bir masalaga ikki marta natija yuborilsa ham)
    if (!hinted && await puzzleCoinsToday(student.id) < Math.min(PUZZLE_COIN_MAX, Math.max(1, startedToday))) patch.coins = student.coins + PUZZLE_COIN;
    if (student.last_active_day !== today) {
      patch.streak = student.last_active_day === yesterday() ? student.streak + 1 : 1;
      patch.last_active_day = today;
    }
  }
  const { data, error } = await supabase.from('students').update(patch).eq('id', student.id).select('*').single();
  if (error) throw error;
  if (patch.coins) await logCoins(student.id, PUZZLE_COIN, 'puzzle', `Masala ${pr}`);
  return { delta, state: puzzleState(data) };
};

// =====================================================
// TANGALAR TARIXI (coin_log jadvali bo'lmasa — jim o'tamiz)
// =====================================================

const logCoins = async (studentId, amount, reason, note = null) => {
  try {
    const { error } = await supabase.from('coin_log').insert({ student_id: studentId, amount, reason, note });
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') throw error;
  } catch (e) { require('../utils/logger').warn(`Tanga tarixi yozilmadi: ${e.message}`); }
};

const coinHistory = async (studentId, limit = 30) => {
  const { data, error } = await supabase.from('coin_log').select('amount,reason,note,created_at')
    .eq('student_id', studentId).order('created_at', { ascending: false }).limit(limit);
  if (error) return [];
  return data;
};

// =====================================================
// BOSHLANG'ICH DARAJA (Chess.com kabi)
// =====================================================

const LEVELS = [
  { rating: 400, name: "Endi o'rganyapman", icon: '🌱', style: 'success' },
  { rating: 800, name: 'Qoidalarni bilaman', icon: '♟', style: 'success' },
  { rating: 1200, name: "Muntazam o'ynayman", icon: '⚔️', style: 'primary' },
  { rating: 1600, name: "Kuchli o'yinchiman", icon: '🏆', style: 'danger' }
];
const LEVEL_LOCK_AFTER = 20; // shuncha masala yechilgach daraja o'zgarmaydi — reyting o'zi hisoblanadi

const setLevel = async (student, rating, telegramId) => {
  if (!LEVELS.some((l) => l.rating === rating)) return { ok: false, message: "Bunday daraja yo'q" };
  if ((student.puzzles_solved || 0) >= LEVEL_LOCK_AFTER) {
    return { ok: false, message: "Reytingingiz endi natijalaringizdan hisoblanadi" };
  }
  let { error } = await supabase.from('students').update({ puzzle_rating: rating, start_level: rating }).eq('id', student.id);
  if (error) ({ error } = await supabase.from('students').update({ puzzle_rating: rating }).eq('id', student.id));
  if (error) throw error;
  // O'yin botidagi reyting ham — hali o'ynamagan bo'lsa
  if (telegramId) {
    await supabase.from('players').update({ rating }).eq('telegram_id', telegramId).eq('games', 0).eq('is_bot', false);
  }
  return { ok: true, rating };
};

// =====================================================
// BUGUNGI O'YINLAR (o'yin botidan) — Toshkent kuni bo'yicha
// =====================================================

const tashkentMidnight = () => new Date(`${todayTashkent()}T00:00:00+05:00`).toISOString();

const todayGames = async (telegramId) => {
  const empty = { played: 0, won: 0, rating: null, total: 0 };
  if (!telegramId) return empty;
  const { data: p } = await supabase.from('players').select('id,rating,games').eq('telegram_id', telegramId).maybeSingle();
  if (!p) return empty;
  const { data } = await supabase.from('games').select('white_id,black_id,result')
    .or(`white_id.eq.${p.id},black_id.eq.${p.id}`).eq('status', 'finished').gte('finished_at', tashkentMidnight());
  const list = data || [];
  const won = list.filter((g) => (g.result === '1-0' && g.white_id === p.id) || (g.result === '0-1' && g.black_id === p.id)).length;
  return { played: list.length, won, rating: p.rating, total: p.games };
};

const league = async (limit = 10) => {
  const { data, error } = await supabase.from('students').select('id,name,coins,puzzle_rating')
    .order('coins', { ascending: false }).order('puzzle_rating', { ascending: false }).limit(limit + 5);
  if (error) throw error;
  const { isHiddenStudent } = require('../play/hidden');
  return (data || []).filter((st) => !isHiddenStudent(st)).slice(0, limit);
};

module.exports = {
  isPremium, isPro, isMax, isApproved, teacher, createLesson, cancelLesson, lessonsForStudent, lessonText,
  listVideos, getVideo, saveVideoDraft, saveVideoLink, updateVideo, deleteVideo, topicOf, cleanDesc, parseYouTube, videosForStudent, deliverVideo, cleanupDeliveries,
  puzzleState, startPuzzle, finishPuzzle, league, FREE_PUZZLES_PER_DAY, STUDENT_PUZZLES_PER_DAY,
  logCoins, coinHistory, LEVELS, setLevel, todayGames
};
