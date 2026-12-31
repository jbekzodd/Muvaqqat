const express = require('express');
const { verifyInitData, devUser } = require('../play/auth');
const Student = require('../models/Student');
const Homework = require('../models/Homework');
const Lesson = require('../models/Lesson');
const school = require('../services/school');
const tiers = require('../services/tiers');
const referrals = require('../services/referrals');
const rozilik = require('../services/rozilik');
const logger = require('../utils/logger');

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

// Xodim har so'rovda bazadan qidirilmasin: bir daqiqa eslab turiladi
const staffSeen = new Map(); // telegramId -> { at, p }
const staffFor = (user) => {
  const old = staffSeen.get(user.id);
  if (old && Date.now() - old.at < 60e3) return old.p;
  const p = findStaff(user);
  staffSeen.set(user.id, { at: Date.now(), p });
  if (staffSeen.size > 500) staffSeen.delete(staffSeen.keys().next().value);
  p.then((s) => { if (!s) staffSeen.delete(user.id); }, () => staffSeen.delete(user.id));
  return p;
};
const findStaff = async (user) => {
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
    if (v.last_active_day !== today()) { v.streak += 1; v.last_active_day = today(); }
  }
  return { delta, state: school.puzzleState(v) };
};

// Ustoz hali tasdiqlamagan o'quvchi: faqat /me va bepul darslar
const approvedOnly = (req, res, next) => (school.isApproved(req.student)
  ? next()
  : fail(res, 403, "Bu bo'lim ustoz tasdiqlagandan keyin ochiladi. Hozircha o'yin botida o'ynab, bepul darslarni ko'rishingiz mumkin.", 'pending'));

// Daraja (Pro/Max) ilova uchun: nima ochiq va qachongacha
const tierView = (s) => {
  const t = tiers.tierOf(s);
  return { tier: t.tier, label: tiers.LABELS[t.tier], pro: t.pro, max: t.max, forever: t.forever, via: t.via, proUntil: t.proUntil, maxUntil: t.maxUntil };
};

// Hozir ochiq jonli dars: o'quvchiga faqat o'z guruhiniki ko'rinadi
const liveFor = (req) => (req.staffView || !school.isApproved(req.student) ? [] : require('../class/rooms').openFor(req.student));
router.get('/live', (req, res) => res.json({ success: true, live: liveFor(req) }));

const myPlayer = async (student) => {
  if (!student?.telegram_id) return null;
  const { data } = await supabase.from('players').select('id, name').eq('telegram_id', student.telegram_id).maybeSingle();
  return data || null;
};
// Ulangan niklar: Maktab profilidan, u yerda bo'lmasa LIVO Play botida (/ulash) ulangani
const linkedNicks = async (student) => {
  const out = { lichess: student.lichess_id || null, chesscom: student.chess_com_id || null };
  if (out.lichess && out.chesscom) return out;
  const p = await myPlayer(student).catch(() => null); if (!p) return out;
  const L = require('../play/tahlil/external').linksOf(p.id);
  return { lichess: out.lichess || L.lichess?.user || null, chesscom: out.chesscom || L.chesscom?.user || null };
};

// Uyga vazifa: kitob betlari (ustoz mavzuni "o'tildi" qilib, shu o'quvchini belgilagan bo'lsa)
const kitob = require('../services/kitoblar');
const tanga = require('../services/tanga');
const groupIds = async (s) => (await require('../services/groups').groupsOfStudent(s.id)).map((g) => g.id);
const betsOf = async (s) => {
  try { const ids = await groupIds(s); const [pages, open] = await Promise.all([kitob.homeworkOf(s.id, ids), kitob.openTopics(ids)]); return { pages: pages.slice(0, 12), open }; }
  catch (e) { logger.warn(`Uyga vazifa betlari: ${e.message}`); return { pages: [], open: [] }; }
};
const betFor = async (req, res) => {
  const { id, bet } = req.params;
  if (req.staffView) return { sid: null, id, bet };
  const mine = await kitob.homeworkOf(req.student.id, await groupIds(req.student));
  if (!mine.some((p) => p.id === id && p.bet === Number(bet))) { fail(res, 403, "Bu bet hali ochilmagan. Ustozingiz mavzuni o'tgandan keyin ochadi.", 'closed'); return null; }
  return { sid: req.student.id, id, bet };
};
router.get('/bet/:id/:bet', approvedOnly, async (req, res) => {
  const x = await betFor(req, res); if (x) res.json({ success: true, page: await kitob.pageView(x.id, x.bet, x.sid) });
});
router.post('/bet/:id/:bet', approvedOnly, async (req, res) => {
  const x = await betFor(req, res); if (!x) return;
  const list = (Array.isArray(req.body?.answers) ? req.body.answers : []).slice(0, 20).map((a) => (typeof a === 'string' && a.length <= 120 ? (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(a) ? { uci: a } : { text: a }) : null));
  const r = await kitob.grade(x.sid, x.id, x.bet, list);
  res.json({ success: true, result: { ok: r.ok, n: r.n, total: r.total, tries: r.tries, full: r.full, left: r.left, say: r.say, coins: r.coins } });
});

// ---------------- Dars yozuvi shartlari ----------------
router.get('/rozilik', (req, res) => { res.json({ success: true, title: rozilik.TITLE, text: rozilik.TEXT }); });

router.get('/me', async (req, res) => {
  const s = req.student;
  const approved = school.isApproved(s);
  const [nicks, lessons, hws, videos, league, bets] = await Promise.all([
    linkedNicks(s),
    req.staffView ? Lesson.findCurrent() : approved ? school.lessonsForStudent(s) : [],
    approved && !req.staffView ? Homework.findByStudentId(s.id) : [],
    school.videosForStudent(s), tanga.monthTop(10).catch((e) => { logger.warn(`Oylik reyting: ${e.message}`); return []; }), approved && !req.staffView ? betsOf(s) : { pages: [], open: [] }
  ]);
  res.json({
    success: true,
    student: {
      id: s.id, name: s.name, lichess: nicks.lichess, rating: s.lichess_id ? s.current_rating || 0 : 0,
      premium: school.isPremium(s), premiumUntil: s.premium_until,
      tier: tierView(s),
      status: s.status || 'approved',
      staff: req.staffView ? { role: s.staffRole, roleName: staffSvc.ROLES[s.staffRole] || 'Ustoz' } : null,
      chesscom: nicks.chesscom,
      startLevel: s.start_level || null,
      levelLocked: (s.puzzles_solved || 0) >= 20,
      openChapters: Array.isArray(s.open_chapters) ? s.open_chapters : ['b1'],
      openTopics: bets.open // darsda o'tilgan kitob mavzulari: O'rganish bo'limida ham ochiladi
    },
    bets: bets.pages, // uyga vazifa: kitob betlari
    puzzle: school.puzzleState(s),
    // Donat: Click do'kon raqamlari Render'da bo'lsa ko'rinadi (bular maxfiy kalit emas)
    donate: process.env.CLICK_SERVICE_ID && process.env.CLICK_MERCHANT_ID
      ? { serviceId: process.env.CLICK_SERVICE_ID, merchantId: process.env.CLICK_MERCHANT_ID } : null,
    lessons: lessons.slice(0, 5).map((l) => ({
      id: l.id, title: l.title, scheduledTime: l.scheduledTime, durationMinutes: l.durationMinutes, meetingLink: l.meetingLink, online: !!(l.meetingLink || l.isOnline)
    })),
    live: liveFor(req),
    homework: hws.filter((h) => h.status !== 'completed').slice(0, 10)
      .map((h) => ({ id: h.id, title: h.title, description: h.description, dueDate: h.dueDate })),
    homeworkDone: hws.filter((h) => h.status === 'completed').length,
    videos,
    league: league.map((p) => ({ id: p.id, name: p.name, coins: p.coins, puzzleRating: p.puzzle_rating, me: p.id === s.id }))
  });
});

// ---------------- Do'st taklif qilish ----------------
// Havola: maktab botiga /start r<kod>. Max kunlari ustoz do'stni tasdiqlagandan keyin beriladi.
let botName = process.env.BOT_USERNAME || null;
const botUsername = async () => {
  if (botName) return botName;
  try { botName = (await require('../bot').bot.telegram.getMe()).username; } catch (_) { /* bot hali tayyor emas */ }
  return botName;
};

router.get('/referral', async (req, res) => {
  const s = req.student;
  const rules = { perFriend: tiers.MAX_PER_FRIEND_DAYS, cap: tiers.MAX_CAP_DAYS };
  // Ega/xodim sinov profili va tasdiqlanmagan o'quvchi taklif qila olmaydi
  if (req.staffView || !s.id) return res.json({ success: true, available: false, reason: 'staff', ...rules });
  if (!school.isApproved(s)) return res.json({ success: true, available: false, reason: 'pending', ...rules });
  const [info, name] = await Promise.all([referrals.mine(s.id), botUsername()]);
  const code = tiers.refCode(s.id);
  res.json({
    success: true, available: !!name && info.ready, ready: info.ready,
    link: name ? `https://t.me/${name}?start=${code}` : null,
    perFriend: info.perFriend, cap: info.cap, earned: info.earned, friends: info.friends,
    tier: tierView(s)
  });
});

// ---------------- Guruhdagi o'rnim ----------------
// O'quvchi o'z guruhini, ustoz o'z guruhlarini, ega hamma guruhni ko'radi
const groupBoard = require('../services/groupBoard');
router.get('/groups/board', async (req, res) => {
  try {
    const list = req.staffView ? await groupBoard.forStaff(req.student)
      : school.isApproved(req.student) ? await groupBoard.forStudent(req.student.id) : [];
    res.json({ success: true, teacher: !!req.staffView, points: groupBoard.POINTS, me: req.staffView ? null : req.student.id, groups: list });
  } catch (e) {
    res.status(500).json({ success: false, message: "Guruh jadvalini olib bo'lmadi" });
  }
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

// ---------------- Dars videosi oxirigacha ko'rildi ----------------
// Ilova ichida ochiladigan videolar uchun: boshlangan vaqti serverda turadi, video uzunligining yarmidan tez "tugasa" sanalmaydi (2x tezlik mumkin)
const watching = new Map(); // `${o'quvchi}|${video}` -> boshlangan vaqt
const videoFor = async (req) => (await school.videosForStudent(req.student)).find((v) => String(v.id) === String(req.params.id) && v.access === 'open' && v.yt);
router.post('/videos/:id/start', approvedOnly, async (req, res) => {
  if (!req.staffView && await videoFor(req)) { if (watching.size > 2000) watching.clear(); const k = `${req.student.id}|${req.params.id}`; if (!watching.has(k)) watching.set(k, Date.now()); }
  res.json({ success: true });
});
router.post('/videos/:id/seen', approvedOnly, async (req, res) => {
  const k = `${req.student.id}|${req.params.id}`; const at = watching.get(k); const v = !req.staffView && at && await videoFor(req);
  const dur = Math.max(Number(req.body?.duration) || 0, Number(v?.durationSec) || 0);
  if (!v || !(dur > 20) || Date.now() - at < dur * 500 * 0.9) return res.json({ success: true, coins: 0 });
  watching.delete(k);
  res.json({ success: true, coins: await tanga.video(req.student.id, v) });
});

// ---------------- Profil: tangalar tarixi, bugungi o'yinlar, daraja ----------------
const external = require('../services/external');

router.get('/profile', async (req, res) => {
  const s = req.student;
  const [coins, games, coinInfo] = await Promise.all([req.staffView ? [] : school.coinHistory(s.id, 30), school.todayGames(s.telegram_id), tanga.view(req.staffView ? null : s.id)]);
  res.json({ success: true, coins, games, coinInfo, coinsNow: req.staffView ? 0 : await tanga.balance(s.id), playCoins: req.staffView ? null : await require('../play/hamyon').playCoins(s.telegram_id).catch(() => null), levels: school.LEVELS.map(({ rating, name, icon }) => ({ rating, name, icon })) });
});

// Ulangan Lichess / Chess.com profili (reyting va statistika)
router.get('/ext/:site', async (req, res) => {
  const site = req.params.site;
  const user = ['lichess', 'chesscom'].includes(site) ? (await linkedNicks(req.student))[site] : null;
  if (!user) return fail(res, 404, 'Akkaunt ulanmagan', 'not_linked');
  try {
    const p = await external.profile(site, user);
    if (!p) return fail(res, 404, 'Profil topilmadi', 'not_found');
    res.json({ success: true, profile: p });
  } catch (e) {
    fail(res, 502, `${site === 'lichess' ? 'Lichess' : 'Chess.com'} hozir javob bermadi${e.status ? ` (kod ${e.status})` : ''}. Birozdan keyin qayta oching.`, 'upstream');
  }
});

const syncPlay = async (req, site, username) => {
  const tgId = req.student.telegram_id;
  const old = (await linkedNicks(req.student))[site];
  if (tgId) require('../play/tahlil').adoptLink(tgId, site, username, old).catch((e) => logger.warn(`Play'ga ulash: ${e.message}`));
};

// Lichess yoki Chess.com akkauntini ulash (bo'sh nom — uzish)
router.post('/link', async (req, res) => {
  const { site } = req.body || {};
  const name = external.cleanName(req.body?.username);
  if (!['lichess', 'chesscom'].includes(site)) return fail(res, 400, "Noto'g'ri sayt");
  const field = site === 'lichess' ? 'lichessId' : 'chessComId';
  const col = site === 'lichess' ? 'lichess_id' : 'chess_com_id';
  if (!name) {
    await syncPlay(req, site, null);
    if (req.staffView) {
      req.student[col] = null;
      await staffSvc.saveProfile(req.student.staffId, { [col]: null });
      return res.json({ success: true, linked: null });
    }
    await Student.update(req.student.id, { [field]: null });
    return res.json({ success: true, linked: null });
  }
  if (!external.validName(name)) return fail(res, 400, "Nik noto'g'ri yozilgan. Saytdagi nikni yozing, masalan Ali_2012", 'bad');
  const siteName = site === 'lichess' ? 'Lichess' : 'Chess.com';
  let v;
  try { v = await external.verify(site, name); } catch (e) {
    // Sayt serverimizga javob bermadi. Ilova nikni telefonning o'zidan tekshirib, "checked" bilan qayta yuboradi.
    if (!req.body?.checked) {
      logger.warn(`${siteName} ulash (${name}): ${e.message}`);
      return fail(res, 502, `${siteName} hozir javob bermadi${e.status ? ` (kod ${e.status})` : ''}. Bir daqiqadan keyin qayta urinib ko'ring.`, 'upstream');
    }
    v = { username: name, profile: null };
  }
  if (!v && req.body?.checked) v = { username: name, profile: null };
  if (!v) return fail(res, 404, `${siteName}'da "${name}" topilmadi. Nikni saytdagidek yozing`, 'none');
  const p = { ...(v.profile || {}), username: v.username, perfs: v.profile?.perfs || [] };
  // Shu nik LIVO Chess Play'ga ham ulanadi: Max'da u yerdagi partiyalar tahlili botga o'zi keladi
  await syncPlay(req, site, p.username);
  if (req.staffView) {
    req.student[col] = p.username;
    if (site === 'lichess' && v.profile) req.student.current_rating = external.mainRating(p) || 0;
    await staffSvc.saveProfile(req.student.staffId, { [col]: p.username, current_rating: req.student.current_rating });
    return res.json({ success: true, linked: p.username, profile: v.profile });
  }
  await Student.update(req.student.id, { [field]: p.username });
  if (site === 'lichess' && v.profile) {
    const r = external.mainRating(p);
    if (r && r !== Number(req.student.current_rating || 0)) await Student.updateRating(req.student.id, r).catch(() => {});
  }
  res.json({ success: true, linked: p.username, profile: v.profile });
});

// O'rganish testlari: natija bazaga yoziladi, ustoz ko'radi. Xodimning sinov profili yozilmaydi.
const organish = require('../services/organish');
router.get('/organish', async (req, res) => {
  if (req.staffView) return res.json({ success: true, ready: false, results: {} });
  res.json({ success: true, ...(await organish.forStudent(req.student.id)) });
});
router.post('/organish', async (req, res) => {
  if (req.staffView) return res.json({ success: true, saved: false });
  const r = await organish.save(req.student.id, req.body);
  if (!r.ok) return fail(res, 400, "Natija noto'g'ri yuborildi");
  res.json({ success: true, saved: r.saved });
});

// Xatolarim: o'z partiyalaridagi xatolardan masala. Xodim ham o'z partiyalarinikini ko'radi.
const xatolar = require('../services/xatolar');
router.get('/mistakes', approvedOnly, async (req, res) => {
  res.json({ success: true, ...(await xatolar.list(req.student, await myPlayer(req.student).catch(() => null))) });
});
router.post('/mistakes/result', approvedOnly, async (req, res) => {
  if (!(await xatolar.result(req.student, req.body))) return fail(res, 404, 'Masala topilmadi');
  res.json({ success: true });
});
router.post('/mistakes/add', approvedOnly, async (req, res) => res.json({ success: true, added: await xatolar.fromPage(req.student, req.body) }));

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

// Bugungi tahlil limiti: bitta akkaunt (Lichess yoki LIVO Play) uchun kuniga REVIEWS_PER_DAY ta partiya.
// O'sha kuni ochilgan partiyani qayta ochish limitni kamaytirmaydi.
const useReview = async (key, gameId) => {
  const day = tashkentDay();
  const { data: row, error } = await supabase.from('review_usage').select('game_ids').eq('account', key).eq('day', day).maybeSingle();
  if (error) throw error;
  const used = row?.game_ids || [];
  if (!used.includes(gameId)) {
    if (used.length >= REVIEWS_PER_DAY) return null;
    used.push(gameId);
    const { error: upErr } = await supabase.from('review_usage').upsert({ account: key, day, game_ids: used });
    if (upErr) throw upErr;
  }
  return REVIEWS_PER_DAY - used.length;
};
const limitMsg = `Bugungi limit tugadi: kuniga ${REVIEWS_PER_DAY} ta partiya chuqur tahlil qilinadi. Ertaga yana urinib ko'ring.`;

const lichessJson = async (url, ndjson) => {
  const r = await fetch(url, { headers: { Accept: ndjson ? 'application/x-ndjson' : 'application/json', ...external.authHeaders(url) }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`lichess ${r.status}`);
  const text = await r.text();
  return ndjson ? text.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : JSON.parse(text);
};
const liTc = (g) => (g.clock ? `${Math.round(g.clock.initial / 60 * 10) / 10}+${g.clock.increment || 0}` : null);
const lichessGameOut = (game, account) => {
  const key = account.toLowerCase();
  const side = (c) => ({ name: game.players?.[c]?.user?.name || game.players?.[c]?.aiLevel && `Stockfish ${game.players[c].aiLevel}` || '?', rating: game.players?.[c]?.rating || null });
  const mine = game.players?.white?.user?.name?.toLowerCase() === key ? 'white' : 'black';
  return { id: game.id, pgn: game.pgn, white: side('white'), black: side('black'), orientation: mine,
    opening: game.opening?.name || null, speed: game.speed, tc: liTc(game), site: 'Lichess', at: game.lastMoveAt || game.createdAt || null, url: `https://lichess.org/${game.id}` };
};

router.post('/lichess/last', approvedOnly, async (req, res) => {
  const account = req.student.lichess_id;
  if (!account) return fail(res, 400, "Avval botda Lichess akkauntingizni ulang", 'no_lichess');

  let game;
  try {
    game = (await lichessJson(`https://lichess.org/api/games/user/${encodeURIComponent(account)}?max=1&moves=true&opening=true&clocks=true&pgnInJson=true`, true))?.[0];
  } catch (_) {
    return fail(res, 502, "Lichess bilan bog'lanib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
  }
  if (!game?.pgn || !game.moves) return fail(res, 404, `Lichess'da ${account} akkauntida hali partiya yo'q`);

  const left = await useReview(account.toLowerCase(), game.id);
  if (left === null) return fail(res, 429, limitMsg, 'limit');
  res.json({ success: true, left, game: lichessGameOut(game, account) });
});

// ---------------- Istalgan o'yinni tanlab tahlil qilish ----------------
// Ro'yxatni ko'rish limitni kamaytirmaydi; faqat partiya tahlilga ochilganda sanaladi.
const RES_UZ = (g, white) => {
  if (!g.result || g.result === '*') return g.status === 'active' ? 'davom etmoqda' : 'tugamagan';
  if (g.result === '1/2-1/2') return 'durang';
  return (g.result === '1-0') === white ? "g'alaba" : "mag'lubiyat";
};

router.get('/games/list', approvedOnly, async (req, res) => {
  const out = { lichess: [], chesscom: [], livo: [], lichessError: null, chesscomError: null };
  const accounts = await linkedNicks(req.student); const { lichess: account, chesscom: cc } = accounts;
  const jobs = [];
  if (account) {
    jobs.push(lichessJson(`https://lichess.org/api/games/user/${encodeURIComponent(account)}?max=20&moves=false&opening=true`, true)
      .then((list) => {
        const key = account.toLowerCase();
        out.lichess = (list || []).map((g) => {
          const white = g.players?.white?.user?.name?.toLowerCase() === key;
          const opp = g.players?.[white ? 'black' : 'white'];
          const res = g.winner ? (g.winner === (white ? 'white' : 'black') ? "g'alaba" : "mag'lubiyat") : (g.status === 'draw' || g.status === 'stalemate' ? 'durang' : g.status === 'started' ? 'davom etmoqda' : 'durang');
          return { source: 'lichess', id: g.id, at: g.lastMoveAt || g.createdAt ? new Date(g.lastMoveAt || g.createdAt).toISOString() : null, color: white ? 'oq' : 'qora',
            opponent: opp?.user?.name || (opp?.aiLevel ? `Stockfish ${opp.aiLevel}` : '?'), result: res, speed: liTc(g) || g.speed || null, opening: g.opening?.name || null };
        });
      }).catch(() => { out.lichessError = "Lichess bilan bog'lanib bo'lmadi"; }));
  }
  if (cc) jobs.push(external.chesscomGames(cc).then((l) => { out.chesscom = l.map((g) => external.ccRow(g, cc)); })
    .catch((e) => { logger.warn(`Chess.com ro'yxati (${cc}): ${e.message}`); out.chesscomError = "Chess.com bilan bog'lanib bo'lmadi"; }));
  jobs.push((async () => {
    const me = await myPlayer(req.student);
    if (!me) return;
    const { data } = await supabase.from('games').select('id, white_id, black_id, status, result, created_at, finished_at, time_base, increment, moves')
      .or(`white_id.eq.${me.id},black_id.eq.${me.id}`).in('status', ['finished', 'active']).order('created_at', { ascending: false }).limit(40);
    const games = (data || []).filter((g) => Array.isArray(g.moves) && g.moves.length >= 2).slice(0, 30);
    const ids = [...new Set(games.map((g) => (String(g.white_id) === String(me.id) ? g.black_id : g.white_id)).filter(Boolean))];
    const { data: ps } = ids.length ? await supabase.from('players').select('id, name, username, is_bot').in('id', ids) : { data: [] };
    const nm = new Map((ps || []).map((p) => [String(p.id), p.is_bot ? "LIVO o'yinchisi" : p.name || p.username || '?']));
    out.livo = games.map((g) => {
      const white = String(g.white_id) === String(me.id);
      return { source: 'livo', id: g.id, at: g.finished_at || g.created_at, color: white ? 'oq' : 'qora', opponent: nm.get(String(white ? g.black_id : g.white_id)) || '?',
        result: RES_UZ(g, white), speed: g.time_base ? `${Math.round(g.time_base / 60)}+${g.increment || 0}` : null, moves: g.moves.length };
    });
  })().catch(() => {}));
  await Promise.all(jobs);
  res.json({ success: true, ...out, accounts, perDay: REVIEWS_PER_DAY });
});

router.post('/games/review', approvedOnly, async (req, res) => {
  const source = String(req.body?.source || '');
  const id = String(req.body?.id || '').slice(0, 64);
  if (!/^[A-Za-z0-9_-]{4,32}$/.test(id)) return fail(res, 400, "O'yin topilmadi");
  if (source === 'lichess') {
    const account = (await linkedNicks(req.student)).lichess;
    if (!account) return fail(res, 400, "Avval botda Lichess akkauntingizni ulang", 'no_lichess');
    let game;
    try { game = await lichessJson(`https://lichess.org/game/export/${id}?moves=true&opening=true&clocks=true&pgnInJson=true`, false); }
    catch (_) { return fail(res, 502, "Lichess bilan bog'lanib bo'lmadi. Birozdan so'ng qayta urinib ko'ring."); }
    const key = account.toLowerCase();
    const mine = [game?.players?.white?.user?.name, game?.players?.black?.user?.name].some((n) => n?.toLowerCase() === key);
    if (!game?.pgn || !mine) return fail(res, 404, "Bu o'yin sizning Lichess akkauntingizda topilmadi");
    const left = await useReview(key, game.id);
    if (left === null) return fail(res, 429, limitMsg, 'limit');
    return res.json({ success: true, left, game: lichessGameOut(game, account) });
  }
  if (source === 'chesscom') {
    const cc = (await linkedNicks(req.student)).chesscom;
    if (!cc) return fail(res, 400, "Avval Chess.com akkauntingizni ulang", 'no_chesscom');
    let game = await external.chesscomGames(cc).then((l) => l.find((g) => external.ccGameId(g) === id || (g.uuid && id.endsWith(`-${g.uuid}`)))).catch(() => null);
    // Server Chess.com'ga yetolmasa, ilova partiyani telefonning o'zidan olib yuboradi. O'yinchi ismi ulangan nikka mos bo'lishi shart
    const p = req.body?.game;
    if (!game && p && typeof p.pgn === 'string' && p.pgn.length < 60000 && external.ccGameId(p) === id) {
      const side = (x) => ({ username: String(x?.username || '').slice(0, 40), rating: Number(x?.rating) || null });
      game = { url: String(p.url).slice(0, 120), pgn: p.pgn, white: side(p.white), black: side(p.black), time_class: String(p.time_class || '').slice(0, 12) };
    }
    const mine = [game?.white?.username, game?.black?.username].some((n) => n?.toLowerCase() === cc.toLowerCase());
    if (!game || !mine) return fail(res, 404, "Bu o'yin Chess.com akkauntingizda topilmadi");
    const left = await useReview(`cc:${cc.toLowerCase()}`, id);
    if (left === null) return fail(res, 429, limitMsg, 'limit');
    return res.json({ success: true, left, game: external.ccReview(game, cc) });
  }
  if (source === 'livo') {
    const me = await myPlayer(req.student);
    if (!me) return fail(res, 404, "LIVO Play'da hisobingiz topilmadi");
    const { data: g } = await supabase.from('games').select('id, white_id, black_id, created_at, finished_at, time_base, increment').eq('id', id).maybeSingle();
    if (!g || ![String(g.white_id), String(g.black_id)].includes(String(me.id))) return fail(res, 404, "O'yin topilmadi");
    // Yurish vaqtlari partiya tahlilida saqlangan bo'lsa, qo'shib beramiz
    const an = await require('../play/tahlil/store').getAnalysis(id).catch(() => null);
    const clocks = an?.plies?.some((m) => m.left != null) ? an.plies.map((m) => m.left) : null;
    const x = await require('../services/ownerStats').gamePgn(id, { clocks });
    if (!x?.moves) return fail(res, 404, "Bu o'yinda hali yurish yo'q");
    const left = await useReview(`livo:${me.id}`, id);
    if (left === null) return fail(res, 429, limitMsg, 'limit');
    const white = String(g.white_id) === String(me.id);
    return res.json({ success: true, left, game: { id, pgn: x.pgn, white: { name: x.white, rating: null }, black: { name: x.black, rating: null }, orientation: white ? 'white' : 'black', opening: null, speed: null, url: null,
      tc: g.time_base ? `${Math.round(g.time_base / 60 * 10) / 10}+${g.increment || 0}` : null, site: 'LIVO Chess Play', at: g.finished_at || g.created_at || null } });
  }
  fail(res, 400, "O'yin topilmadi");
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
