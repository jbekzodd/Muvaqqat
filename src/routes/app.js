const express = require('express');
const { verifyInitData, devUser } = require('../play/auth');
const Student = require('../models/Student');
const Homework = require('../models/Homework');
const Lesson = require('../models/Lesson');
const school = require('../services/school');

/**
 * O'quvchi ilovasi (LIVO Chess Mini App) uchun API: /api/app/...
 * Kim ekanligi Telegram imzosi (initData) orqali aniqlanadi.
 */

const router = express.Router();

const fail = (res, status, message, code) => res.status(status).json({ success: false, message, code });

// ---------------- Ega / xodim ko'rinishi ----------------
// Ega (yoki boshqa xodim) o'quvchi emas, shuning uchun bazada o'quvchi yozuvi yo'q.
// Ilovadan "ro'yxatdan o'ting" deb chiqarib yubormaslik uchun unga xotiradagi
// sinov profili beriladi: hamma bo'lim ko'rinadi, masala yechsa ishlaydi,
// lekin hech narsa o'quvchilar jadvaliga yozilmaydi va reytinglarda chiqmaydi.
const staffSvc = require('../services/staff');
const ADMIN_USERNAME = process.env.TELEGRAM_ADMIN || 'jovliyev_bekzod';
const staffViews = new Map(); // telegramId -> sinov profili

const staffFor = async (user) => {
  const s = await staffSvc.byTelegramId(user.id).catch(() => null);
  if (s) return s;
  if (user.username && user.username === ADMIN_USERNAME) return staffSvc.owner().catch(() => null);
  return null;
};

const staffView = (user, staff) => {
  let v = staffViews.get(user.id);
  if (!v) {
    v = {
      id: null, staff: true, staffRole: staff?.role || 'owner',
      name: staff?.name || [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Ustoz',
      telegram_id: user.id, status: 'approved',
      premium_until: new Date(Date.now() + 3650 * 864e5).toISOString(),
      puzzle_rating: 1500, start_level: null, puzzles_solved: 0, puzzles_today: 0, puzzle_day: null,
      coins: 0, streak: 0, last_active_day: null,
      lichess_id: null, chess_com_id: null, current_rating: 0
    };
    // Saqlangan sozlamalar (server qayta ishga tushsa ham yo'qolmasin)
    const saved = staff?.profile || {};
    for (const k of ['lichess_id', 'chess_com_id', 'current_rating', 'puzzle_rating', 'start_level']) {
      if (saved[k] !== undefined && saved[k] !== null) v[k] = saved[k];
    }
    v.staffId = staff?.id || null;
    staffViews.set(user.id, v);
  }
  return v;
};

router.use(async (req, res, next) => {
  const user = verifyInitData(req.get('X-Telegram-Init-Data')) || devUser(req.get('X-Dev-User'));
  if (!user) return fail(res, 401, 'Ilovani Telegram ichidan oching', 'auth');
  const student = await Student.findByTelegramId(user.id);
  if (student) { req.student = student; return next(); }
  const staff = await staffFor(user);
  if (!staff) return fail(res, 403, "Avval botda /start bosib, telefon raqamingizni yuboring", 'not_registered');
  req.student = staffView(user, staff);
  req.staffView = true;
  next();
});

// Sinov profilida yozuvlar faqat xotirada o'zgaradi
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());
const viewPuzzleStart = (v) => {
  const d = today();
  if (v.puzzle_day !== d) { v.puzzle_day = d; v.puzzles_today = 0; }
  v.puzzles_today += 1;
  return school.puzzleState(v);
};
const viewPuzzleFinish = (v, { puzzleRating, win, hinted }) => {
  const pr = Math.max(400, Math.min(3500, Number(puzzleRating) || 1500));
  const e = 1 / (1 + 10 ** ((pr - v.puzzle_rating) / 400));
  const k = v.puzzles_solved < 20 ? 40 : 20;
  const delta = Math.round(k * ((win && !hinted ? 1 : 0) - e));
  v.puzzle_rating = Math.max(400, v.puzzle_rating + delta);
  if (win) {
    v.puzzles_solved += 1;
    if (!hinted) v.coins += 5;
    if (v.last_active_day !== today()) { v.streak += 1; v.last_active_day = today(); }
  }
  return { delta, state: school.puzzleState(v) };
};

// Ustoz hali tasdiqlamagan o'quvchi: faqat /me va bepul darslar
const approvedOnly = (req, res, next) => (school.isApproved(req.student)
  ? next()
  : fail(res, 403, "Bu bo'lim ustoz tasdiqlagandan keyin ochiladi. Hozircha o'yin botida o'ynab, bepul darslarni ko'rishingiz mumkin.", 'pending'));

router.get('/me', async (req, res) => {
  const s = req.student;
  const approved = school.isApproved(s);
  const [lessons, hws, videos, league] = await Promise.all([
    req.staffView ? Lesson.findUpcoming() : approved ? school.lessonsForStudent(s) : [],
    approved && !req.staffView ? Homework.findByStudentId(s.id) : [],
    school.videosForStudent(s), school.league(10)
  ]);
  res.json({
    success: true,
    student: {
      id: s.id, name: s.name, lichess: s.lichess_id, rating: s.current_rating || 0,
      premium: school.isPremium(s), premiumUntil: s.premium_until,
      status: s.status || 'approved',
      staff: req.staffView ? { role: s.staffRole, roleName: staffSvc.ROLES[s.staffRole] || 'Ustoz' } : null,
      chesscom: s.chess_com_id || null,
      startLevel: s.start_level || null,
      levelLocked: (s.puzzles_solved || 0) >= 20
    },
    puzzle: school.puzzleState(s),
    // Donat: Click do'kon raqamlari Render'da bo'lsa ko'rinadi (bular maxfiy kalit emas)
    donate: process.env.CLICK_SERVICE_ID && process.env.CLICK_MERCHANT_ID
      ? { serviceId: process.env.CLICK_SERVICE_ID, merchantId: process.env.CLICK_MERCHANT_ID } : null,
    lessons: lessons.slice(0, 5).map((l) => ({
      id: l.id, title: l.title, scheduledTime: l.scheduledTime, durationMinutes: l.durationMinutes, meetingLink: l.meetingLink
    })),
    homework: hws.filter((h) => h.status !== 'completed').slice(0, 10)
      .map((h) => ({ id: h.id, title: h.title, description: h.description, dueDate: h.dueDate })),
    homeworkDone: hws.filter((h) => h.status === 'completed').length,
    videos,
    league: league.map((p) => ({ id: p.id, name: p.name, coins: p.coins, puzzleRating: p.puzzle_rating, me: p.id === s.id }))
  });
});

// ---------------- Profil rasmi (Telegram'dagi rasm, bot orqali) ----------------
// Mini App har doim ham rasm manzilini bermaydi, shuning uchun server botdan so'raydi.
// Rasm faqat o'sha foydalanuvchining o'ziga qaytadi va xotirada 12 soat saqlanadi.
const avatarCache = new Map(); // telegramId -> { buf, type, at } | { none: true, at }
const AVATAR_TTL = 12 * 3600e3;
const tgApi = (method, params) => {
  const token = process.env.BOT_TOKEN;
  const qs = new URLSearchParams(params).toString();
  return fetch(`https://api.telegram.org/bot${token}/${method}?${qs}`).then((r) => r.json());
};
router.get('/avatar', async (req, res) => {
  const tgId = req.student.telegram_id;
  if (!tgId || !process.env.BOT_TOKEN) return res.status(404).end();
  const hit = avatarCache.get(tgId);
  if (hit && Date.now() - hit.at < AVATAR_TTL) {
    if (hit.none) return res.status(404).end();
    res.set('Content-Type', hit.type).set('Cache-Control', 'private, max-age=43200');
    return res.send(hit.buf);
  }
  try {
    const ph = await tgApi('getUserProfilePhotos', { user_id: tgId, limit: 1 });
    const sizes = ph?.result?.photos?.[0] || [];
    const pick = sizes.find((x) => x.width >= 160) || sizes[sizes.length - 1];
    if (!pick) { avatarCache.set(tgId, { none: true, at: Date.now() }); return res.status(404).end(); }
    const f = await tgApi('getFile', { file_id: pick.file_id });
    const path = f?.result?.file_path;
    if (!path) return res.status(404).end();
    const r = await fetch(`https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${path}`);
    if (!r.ok) return res.status(404).end();
    const buf = Buffer.from(await r.arrayBuffer());
    if (avatarCache.size > 500) avatarCache.delete(avatarCache.keys().next().value);
    avatarCache.set(tgId, { buf, type: 'image/jpeg', at: Date.now() });
    res.set('Content-Type', 'image/jpeg').set('Cache-Control', 'private, max-age=43200');
    res.send(buf);
  } catch (_) {
    res.status(404).end();
  }
});

// ---------------- Profil: tangalar tarixi, bugungi o'yinlar, daraja ----------------
const external = require('../services/external');

router.get('/profile', async (req, res) => {
  const s = req.student;
  const [coins, games] = await Promise.all([req.staffView ? [] : school.coinHistory(s.id, 30), school.todayGames(s.telegram_id)]);
  res.json({ success: true, coins, games, levels: school.LEVELS.map(({ rating, name, icon }) => ({ rating, name, icon })) });
});

// Ulangan Lichess / Chess.com profili (reyting va statistika)
router.get('/ext/:site', async (req, res) => {
  const site = req.params.site;
  const user = site === 'lichess' ? req.student.lichess_id : site === 'chesscom' ? req.student.chess_com_id : null;
  if (!user) return fail(res, 404, 'Akkaunt ulanmagan', 'not_linked');
  try {
    const p = await external.profile(site, user);
    if (!p) return fail(res, 404, 'Profil topilmadi', 'not_found');
    res.json({ success: true, profile: p });
  } catch (_) {
    fail(res, 502, "Saytga ulanib bo'lmadi, birozdan so'ng qayta urinib ko'ring", 'upstream');
  }
});

// Lichess yoki Chess.com akkauntini ulash (bo'sh nom — uzish)
router.post('/link', async (req, res) => {
  const { site } = req.body || {};
  const name = external.cleanName(req.body?.username);
  if (!['lichess', 'chesscom'].includes(site)) return fail(res, 400, "Noto'g'ri sayt");
  const field = site === 'lichess' ? 'lichessId' : 'chessComId';
  const col = site === 'lichess' ? 'lichess_id' : 'chess_com_id';
  if (!name) {
    if (req.staffView) {
      req.student[col] = null;
      await staffSvc.saveProfile(req.student.staffId, { [col]: null });
      return res.json({ success: true, linked: null });
    }
    await Student.update(req.student.id, { [field]: null });
    return res.json({ success: true, linked: null });
  }
  if (!external.validName(name)) return fail(res, 400, "Foydalanuvchi nomi noto'g'ri");
  let p;
  try { p = await external.profile(site, name); } catch (_) { return fail(res, 502, "Saytga ulanib bo'lmadi, qayta urinib ko'ring"); }
  if (!p) return fail(res, 404, `${site === 'lichess' ? 'Lichess' : 'Chess.com'}'da "${name}" topilmadi`);
  if (req.staffView) {
    req.student[col] = p.username;
    if (site === 'lichess') req.student.current_rating = external.mainRating(p) || 0;
    await staffSvc.saveProfile(req.student.staffId, { [col]: p.username, current_rating: req.student.current_rating });
    return res.json({ success: true, linked: p.username, profile: p });
  }
  await Student.update(req.student.id, { [field]: p.username });
  if (site === 'lichess') {
    const r = external.mainRating(p);
    if (r && r !== Number(req.student.current_rating || 0)) await Student.updateRating(req.student.id, r).catch(() => {});
  }
  res.json({ success: true, linked: p.username, profile: p });
});

router.post('/level', async (req, res) => {
  if (req.staffView) {
    const r = Math.max(400, Math.min(1600, Number(req.body?.rating) || 0));
    if (!r) return fail(res, 400, 'Darajani tanlang');
    req.student.puzzle_rating = r; req.student.start_level = r;
    await staffSvc.saveProfile(req.student.staffId, { puzzle_rating: r, start_level: r });
    return res.json({ success: true, rating: r });
  }
  const r = await school.setLevel(req.student, Number(req.body?.rating), req.student.telegram_id);
  if (!r.ok) return fail(res, 400, r.message);
  res.json({ success: true, rating: r.rating });
});

router.post('/puzzle/start', approvedOnly, async (req, res) => {
  if (req.staffView) return res.json({ success: true, puzzle: viewPuzzleStart(req.student) });
  res.json({ success: true, puzzle: await school.startPuzzle(req.student) });
});

router.post('/puzzle/finish', approvedOnly, async (req, res) => {
  const b = req.body || {};
  if (req.staffView) return res.json({ success: true, ...viewPuzzleFinish(req.student, { puzzleRating: b.puzzleRating, win: !!b.win, hinted: !!b.hinted }) });
  const r = await school.finishPuzzle(req.student, { puzzleRating: b.puzzleRating, win: !!b.win, hinted: !!b.hinted });
  res.json({ success: true, ...r });
});

// Lichess'dagi eng oxirgi partiyani chuqur tahlil uchun olish.
// Bitta Lichess akkauntiga kuniga 2 ta partiya (bepul va Premium uchun bir xil).
// O'sha kuni ochilgan partiyani qayta ochish limitni kamaytirmaydi.
const REVIEWS_PER_DAY = 2;
const tashkentDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());
const { supabase } = require('../config/database');

router.post('/lichess/last', approvedOnly, async (req, res) => {
  const account = req.student.lichess_id;
  if (!account) return fail(res, 400, "Avval botda Lichess akkauntingizni ulang", 'no_lichess');

  let game;
  try {
    const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(account)}?max=1&moves=true&opening=true&pgnInJson=true`,
      { headers: { Accept: 'application/x-ndjson' }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`lichess ${r.status}`);
    const line = (await r.text()).split('\n').find((l) => l.trim());
    game = line ? JSON.parse(line) : null;
  } catch (_) {
    return fail(res, 502, "Lichess bilan bog'lanib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
  }
  if (!game?.pgn || !game.moves) return fail(res, 404, `Lichess'da ${account} akkauntida hali partiya yo'q`);

  const key = account.toLowerCase();
  const day = tashkentDay();
  const { data: row, error } = await supabase.from('review_usage').select('game_ids').eq('account', key).eq('day', day).maybeSingle();
  if (error) throw error;
  const used = row?.game_ids || [];
  if (!used.includes(game.id)) {
    if (used.length >= REVIEWS_PER_DAY) {
      return fail(res, 429, `Bugungi limit tugadi: kuniga ${REVIEWS_PER_DAY} ta partiya chuqur tahlil qilinadi. Ertaga yana urinib ko'ring.`, 'limit');
    }
    used.push(game.id);
    const { error: upErr } = await supabase.from('review_usage').upsert({ account: key, day, game_ids: used });
    if (upErr) throw upErr;
  }

  const side = (c) => ({ name: game.players?.[c]?.user?.name || game.players?.[c]?.aiLevel && `Stockfish ${game.players[c].aiLevel}` || '?', rating: game.players?.[c]?.rating || null });
  const mine = game.players?.white?.user?.name?.toLowerCase() === key ? 'white' : 'black';
  res.json({
    success: true,
    left: REVIEWS_PER_DAY - used.length,
    game: {
      id: game.id, pgn: game.pgn, white: side('white'), black: side('black'), orientation: mine,
      opening: game.opening?.name || null, speed: game.speed, url: `https://lichess.org/${game.id}`
    }
  });
});

router.post('/videos/:id/send', async (req, res) => {
  await school.deliverVideo(req.student, req.params.id);
  res.json({ success: true });
});

router.post('/homework/:id/done', approvedOnly, async (req, res) => {
  if (req.staffView) return fail(res, 403, "Bu o'quvchi uchun tugma — siz ustoz ko'rinishidasiz.", 'staff');
  const hw = await Homework.findById(req.params.id);
  if (!hw || hw.studentId !== req.student.id) return fail(res, 404, 'Vazifa topilmadi');
  await Homework.complete(hw.id);
  const t = await school.teacher();
  if (t?.telegram_id) {
    require('../bot').bot.telegram.sendMessage(t.telegram_id, `✅ ${req.student.name} vazifani bajardi: ${hw.title}`).catch(() => {});
  }
  res.json({ success: true });
});

router.use((err, req, res, next) => {
  if (err.expose) return fail(res, err.status || 400, err.message);
  next(err);
});

module.exports = router;
