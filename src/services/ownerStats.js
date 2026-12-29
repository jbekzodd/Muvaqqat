const { supabase } = require('../config/database');

/**
 * Owner Panel uchun raqamlar. Hammasi bazadagi haqiqiy yozuvlardan hisoblanadi,
 * hech qanday taxminiy yoki "namuna" raqam yo'q.
 */

const DAY = 24 * 60 * 60 * 1000;
const TZ_OFFSET = 5 * 60 * 60 * 1000; // Toshkent: UTC+5, yozgi vaqt yo'q

// Toshkent vaqti bo'yicha sana (YYYY-MM-DD), hafta kuni (1=Du … 7=Ya) va soat
const tashkent = (d) => {
  const t = new Date(new Date(d).getTime() + TZ_OFFSET);
  const wd = t.getUTCDay();
  return { day: t.toISOString().slice(0, 10), weekday: wd === 0 ? 7 : wd, hour: t.getUTCHours() };
};
const today = (now = Date.now()) => tashkent(now).day;
const dayAgo = (n, now = Date.now()) => tashkent(now - n * DAY).day;

const rows = async (q) => { const { data, error } = await q; if (error) throw error; return data || []; };

const fetchAll = async (since) => {
  const [students, players, staff, groups, games, coins, att] = await Promise.all([
    rows(supabase.from('students').select('id, name, telegram_id, phone, status, created_at, last_active_day, puzzle_rating, puzzles_solved, coins, streak, premium_until, lichess_id, chess_com_id, current_rating')),
    rows(supabase.from('players').select('id, telegram_id, name, username, rating, games, created_at, is_bot, pro_until, livo_id, coins')),
    rows(supabase.from('staff').select('id, telegram_id, name, phone, role, active, created_at')),
    rows(supabase.from('groups').select('id, name, active, teacher_id')),
    rows(supabase.from('games').select('id, white_id, black_id, status, created_at, finished_at, rated, tournament_id').gte('created_at', since)),
    rows(supabase.from('coin_log').select('student_id, amount, reason, created_at').gte('created_at', since)),
    rows(supabase.from('group_attendance').select('student_id, status, day').gte('day', tashkent(since).day))
  ]);
  return { students, players, staff, groups, games, coins, att };
};

const isPremium = (until, now) => !!until && new Date(until).getTime() > now;

// Har bir raqam ortidagi aniq ro'yxat. Dashboard raqami = shu ro'yxat uzunligi,
// shuning uchun raqam va bosilganda chiqadigan ro'yxat doim bir xil bo'ladi.
const buckets = (d, now) => {
  const t = today(now); const w = dayAgo(6, now);
  const week = now - 7 * DAY;
  const students = d.students.filter((s) => s.status !== 'rejected');
  const approved = students.filter((s) => (s.status || 'approved') === 'approved');
  const people = d.players.filter((p) => !p.is_bot);
  const gamesWeek = d.games.filter((g) => new Date(g.created_at).getTime() >= week);
  const attWeek = d.att.filter((a) => a.day >= w);
  const hidden = new Set(d.students.filter(require('../play/hidden').isHiddenStudent).map((s) => String(s.id))); // ustozning sinov akkauntlari
  const coinsWeek = d.coins.filter((c) => new Date(c.created_at).getTime() >= week && Number(c.amount) > 0 && !hidden.has(String(c.student_id)));
  return {
    'students.total': approved,
    'students.pending': students.filter((s) => s.status === 'pending'),
    'students.linked': approved.filter((s) => s.telegram_id),
    'students.premium': approved.filter((s) => isPremium(s.premium_until, now)),
    'students.activeToday': approved.filter((s) => s.last_active_day === t),
    'students.activeWeek': approved.filter((s) => s.last_active_day && s.last_active_day >= w),
    'students.newWeek': students.filter((s) => new Date(s.created_at).getTime() >= week),
    'students.inactive3': approved.filter((s) => !s.last_active_day || s.last_active_day < dayAgo(3, now)),
    'players.total': people,
    'players.newWeek': people.filter((p) => new Date(p.created_at).getTime() >= week),
    'players.pro': people.filter((p) => isPremium(p.pro_until, now)),
    'games.today': d.games.filter((g) => tashkent(g.created_at).day === t),
    'games.week': gamesWeek,
    'games.finishedWeek': gamesWeek.filter((g) => g.status === 'finished' || g.finished_at),
    'games.tournamentWeek': gamesWeek.filter((g) => g.tournament_id),
    'school.groups': d.groups.filter((g) => g.active),
    'school.staff': d.staff.filter((s) => s.active),
    'school.attendanceWeek': attWeek,
    'school.coinsWeek': coinsWeek
  };
};

const dashboard = async (now = Date.now()) => {
  const since = new Date(now - 30 * DAY).toISOString();
  const d = await fetchAll(since);
  const b = buckets(d, now);
  const n = (k) => b[k].length;
  const attWeek = b['school.attendanceWeek'];
  const present = attWeek.filter((a) => a.status === 'present' || a.status === 'late').length;

  return {
    students: {
      total: n('students.total'),
      pending: n('students.pending'),
      linked: n('students.linked'),
      premium: n('students.premium'),
      activeToday: n('students.activeToday'),
      activeWeek: n('students.activeWeek'),
      newWeek: n('students.newWeek'),
      inactive3: n('students.inactive3')
    },
    players: { total: n('players.total'), newWeek: n('players.newWeek'), pro: n('players.pro') },
    games: { today: n('games.today'), week: n('games.week'), finishedWeek: n('games.finishedWeek'), tournamentWeek: n('games.tournamentWeek') },
    school: {
      groups: n('school.groups'),
      staff: n('school.staff'),
      attendanceWeek: attWeek.length,
      attendanceRate: attWeek.length ? Math.round((present / attWeek.length) * 100) : null,
      coinsWeek: b['school.coinsWeek'].reduce((a, c) => a + Number(c.amount), 0)
    }
  };
};

const LIST_TITLES = {
  'students.total': "Tasdiqlangan o'quvchilar",
  'students.pending': "Tasdiq kutayotgan o'quvchilar",
  'students.linked': "Botga ulangan o'quvchilar",
  'students.premium': "Pullik Pro o'quvchilar",
  'students.activeToday': "Bugun faol bo'lgan o'quvchilar",
  'students.activeWeek': "7 kunda faol bo'lgan o'quvchilar",
  'students.newWeek': "7 kunda qo'shilgan o'quvchilar",
  'students.inactive3': "3 kundan beri faol bo'lmagan o'quvchilar",
  'players.total': "LIVO Play o'yinchilari",
  'players.newWeek': "7 kunda qo'shilgan o'yinchilar",
  'players.pro': "Pro o'yinchilar",
  'games.today': "Bugungi o'yinlar",
  'games.week': "7 kunlik o'yinlar",
  'games.finishedWeek': "7 kunda tugagan o'yinlar",
  'games.tournamentWeek': "7 kunlik turnir o'yinlari",
  'school.groups': 'Faol guruhlar',
  'school.staff': 'Xodimlar',
  'school.attendanceWeek': "7 kunlik davomat (o'quvchi bo'yicha)",
  'school.coinsWeek': "7 kunda tanga yig'ganlar"
};

const studentRow = (s, now) => ({
  kind: 'student', id: s.id, name: s.name, telegramId: s.telegram_id || null, phone: s.phone || null,
  status: s.status || 'approved', lastActive: s.last_active_day || null, createdAt: s.created_at,
  puzzleRating: s.puzzle_rating ?? null, lichess: s.lichess_id || null, chessCom: s.chess_com_id || null,
  premium: isPremium(s.premium_until, now)
});

// Bosilgan raqam ortidagi ro'yxat
const list = async (key, now = Date.now()) => {
  if (!LIST_TITLES[key]) return null;
  const since = new Date(now - 30 * DAY).toISOString();
  const d = await fetchAll(since);
  const b = buckets(d, now)[key];
  const sName = new Map(d.students.map((s) => [String(s.id), s.name]));
  const pName = new Map(d.players.map((p) => [String(p.id), p.name || p.username || `#${p.id}`]));
  let items;
  if (key.startsWith('students.')) {
    items = b.map((s) => studentRow(s, now)).sort((x, y) => String(y.lastActive || '').localeCompare(String(x.lastActive || '')) || x.name.localeCompare(y.name));
  } else if (key.startsWith('players.')) {
    items = b.map((p) => ({ kind: 'player', id: p.id, name: p.name, username: p.username || null, telegramId: p.telegram_id || null, livoId: p.livo_id || null, rating: p.rating ?? null, games: p.games ?? 0, createdAt: p.created_at, pro: isPremium(p.pro_until, now) }))
      .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  } else if (key.startsWith('games.')) {
    items = b.map((g) => ({ kind: 'game', id: g.id, white: pName.get(String(g.white_id)) || '—', black: pName.get(String(g.black_id)) || '—', status: g.status, rated: !!g.rated, tournament: !!g.tournament_id, createdAt: g.created_at }))
      .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  } else if (key === 'school.groups') {
    const staffName = new Map(d.staff.map((s) => [String(s.id), s.name]));
    items = b.map((g) => ({ kind: 'group', id: g.id, name: g.name, teacher: staffName.get(String(g.teacher_id)) || '—' })).sort((x, y) => x.name.localeCompare(y.name));
  } else if (key === 'school.staff') {
    items = b.map((s) => ({ kind: 'staff', id: s.id, name: s.name, role: s.role, phone: s.phone || null, telegramId: s.telegram_id || null, createdAt: s.created_at }));
  } else if (key === 'school.attendanceWeek') {
    const by = new Map();
    for (const a of b) {
      const k = String(a.student_id);
      const r = by.get(k) || { kind: 'attendance', id: a.student_id, name: sName.get(k) || "Noma'lum o'quvchi", present: 0, late: 0, absent: 0 };
      if (a.status === 'present') r.present += 1; else if (a.status === 'late') r.late += 1; else r.absent += 1;
      by.set(k, r);
    }
    items = [...by.values()].sort((x, y) => y.absent - x.absent || x.name.localeCompare(y.name));
  } else if (key === 'school.coinsWeek') {
    const by = new Map();
    for (const c of b) {
      const k = String(c.student_id);
      const r = by.get(k) || { kind: 'coins', id: c.student_id, name: sName.get(k) || "Noma'lum o'quvchi", coins: 0, times: 0 };
      r.coins += Number(c.amount); r.times += 1;
      by.set(k, r);
    }
    items = [...by.values()].sort((x, y) => y.coins - x.coins);
  }
  return { key, title: LIST_TITLES[key], count: b.length, items };
};

// Barcha foydalanuvchilar: o'quvchilar, o'yinchilar va xodimlar — Telegram ID bo'yicha birlashtirilgan
const users = async ({ q = '', role = '', status = '' } = {}, now = Date.now()) => {
  const since = new Date(now - 90 * DAY).toISOString();
  const [students, players, staff, games] = await Promise.all([
    rows(supabase.from('students').select('id, name, telegram_id, phone, status, created_at, last_active_day, puzzle_rating, premium_until, lichess_id, chess_com_id')),
    rows(supabase.from('players').select('id, telegram_id, name, username, rating, games, created_at, is_bot, pro_until, livo_id')),
    rows(supabase.from('staff').select('id, telegram_id, name, phone, role, active, created_at')),
    rows(supabase.from('games').select('white_id, black_id, created_at').gte('created_at', since))
  ]);
  const lastGame = {};
  for (const g of games) for (const id of [g.white_id, g.black_id]) {
    if (id && (!lastGame[id] || g.created_at > lastGame[id])) lastGame[id] = g.created_at;
  }

  const byKey = new Map();
  const get = (tg, fallback) => {
    const key = tg ? `tg:${tg}` : fallback;
    if (!byKey.has(key)) byKey.set(key, { key, telegramId: tg || null, roles: [], services: [] });
    return byKey.get(key);
  };
  const later = (a, b) => (!a ? b : !b ? a : (a > b ? a : b));

  for (const s of staff) {
    const u = get(s.telegram_id, `staff:${s.id}`);
    u.roles.push(s.role); u.staffId = s.id; u.name = s.name; u.phone = s.phone;
    u.status = s.active ? 'active' : 'blocked'; u.createdAt = s.created_at;
  }
  for (const s of students) {
    const u = get(s.telegram_id, `student:${s.id}`);
    u.roles.push('student'); u.studentId = s.id; u.name = u.name || s.name; u.phone = u.phone || s.phone;
    u.status = u.status || s.status || 'approved';
    u.createdAt = u.createdAt && u.createdAt < s.created_at ? u.createdAt : s.created_at;
    u.lastActive = later(u.lastActive, s.last_active_day);
    u.puzzleRating = s.puzzle_rating; u.premium = isPremium(s.premium_until, now);
    if (s.lichess_id) u.services.push({ name: 'Lichess', id: s.lichess_id });
    if (s.chess_com_id) u.services.push({ name: 'Chess.com', id: s.chess_com_id });
  }
  for (const p of players) {
    if (p.is_bot) continue;
    const u = get(p.telegram_id, `player:${p.id}`);
    u.roles.push('player'); u.playerId = p.id; u.livoId = p.livo_id;
    u.name = u.name || p.name; u.username = p.username || u.username;
    u.status = u.status || 'active';
    u.createdAt = u.createdAt && u.createdAt < p.created_at ? u.createdAt : p.created_at;
    u.lastActive = later(u.lastActive, lastGame[p.id] ? tashkent(lastGame[p.id]).day : null);
    u.rating = p.rating; u.games = p.games; u.pro = isPremium(p.pro_until, now);
    u.services.push({ name: 'LIVO Play', id: p.livo_id || null });
  }

  let list = [...byKey.values()];
  const needle = String(q).trim().toLowerCase().replace(/^@/, '');
  if (needle) {
    list = list.filter((u) => [u.name, u.username, u.telegramId, u.phone, u.livoId]
      .some((v) => v && String(v).toLowerCase().includes(needle)));
  }
  if (role) list = list.filter((u) => u.roles.includes(role));
  if (status) list = list.filter((u) => u.status === status);
  list.sort((a, b) => String(b.lastActive || b.createdAt || '').localeCompare(String(a.lastActive || a.createdAt || '')));
  return list;
};

// Oxirgi 30 kun: kunlik faollik va hafta kuni × soat xaritasi (Toshkent vaqti)
const activity = async (now = Date.now(), days = 30) => {
  const since = new Date(now - days * DAY).toISOString();
  const [games, coins, att] = await Promise.all([
    rows(supabase.from('games').select('created_at').gte('created_at', since)),
    rows(supabase.from('coin_log').select('created_at, reason, amount').gte('created_at', since)),
    rows(supabase.from('group_attendance').select('day, status').gte('day', tashkent(since).day))
  ]);
  const daily = {};
  for (let i = days - 1; i >= 0; i -= 1) daily[dayAgo(i, now)] = { games: 0, coins: 0, attendance: 0 };
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  const mark = (ts, field) => {
    const k = tashkent(ts);
    if (daily[k.day]) daily[k.day][field] += 1;
    heat[k.weekday - 1][k.hour] += 1;
  };
  for (const g of games) mark(g.created_at, 'games');
  for (const c of coins) mark(c.created_at, 'coins');
  for (const a of att) if (daily[a.day] && a.status !== 'absent') daily[a.day].attendance += 1;
  return { daily: Object.entries(daily).map(([day, v]) => ({ day, ...v })), heat };
};

// Tizim holati: kalitlarning o'zi hech qachon ko'rsatilmaydi, faqat "bor/yo'q"
const system = () => ({
  node: process.version,
  uptimeMin: Math.round(process.uptime() / 60),
  memoryMb: Math.round(process.memoryUsage().rss / 1048576),
  commit: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || null,
  keys: {
    claude: !!process.env.ANTHROPIC_API_KEY,
    gemini: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    mistral: !!process.env.MISTRAL_API_KEY,
    groq: !!process.env.GROQ_API_KEY,
    schoolBot: !!process.env.BOT_TOKEN,
    playBot: !!process.env.PLAY_BOT_TOKEN
  }
});


// ---------------- Bitta odamning profili ----------------
const GAMES_MAX = 1000;
// O'quvchi va uning LIVO Play hisobi bir xil Telegram ID bo'yicha bog'lanadi.
const one = async (q) => { const { data, error } = await q.maybeSingle(); if (error) throw error; return data; };
const resultFor = (g, pid) => {
  if (!g.result || g.result === '*') return g.status === 'finished' ? 'tugadi' : "davom etmoqda";
  if (g.result === '1/2-1/2') return 'durang';
  const white = String(g.white_id) === String(pid);
  return (g.result === '1-0') === white ? "g'alaba" : "mag'lubiyat";
};

const profile = async (kind, id, now = Date.now()) => {
  const since = new Date(now - 30 * DAY).toISOString();
  let student = null; let player = null;
  if (kind === 'student') {
    student = await one(supabase.from('students').select('*').eq('id', id));
    if (!student) return null;
    if (student.telegram_id) player = await one(supabase.from('players').select('*').eq('telegram_id', student.telegram_id));
  } else if (kind === 'player') {
    player = await one(supabase.from('players').select('*').eq('id', id));
    if (!player) return null;
    if (player.telegram_id) student = await one(supabase.from('students').select('*').eq('telegram_id', player.telegram_id));
  } else return null;

  const pid = player?.id;
  const sid = student?.id;
  const tg = student?.telegram_id || player?.telegram_id || null;
  let [games, coins, att, groups, minutes] = await Promise.all([
    // Hamma o'yinlari (vaqt cheklovisiz); 30 kunlik raqamlar pastda alohida sanaladi
    pid ? rows(supabase.from('games').select('id, white_id, black_id, status, result, reason, rated, tournament_id, time_base, increment, created_at, finished_at, white_delta, black_delta')
      .or(`white_id.eq.${pid},black_id.eq.${pid}`).order('created_at', { ascending: false }).limit(GAMES_MAX)) : [],
    sid ? rows(supabase.from('coin_log').select('amount, reason, created_at').eq('student_id', sid).gte('created_at', since).order('created_at', { ascending: false })) : [],
    sid ? rows(supabase.from('group_attendance').select('status, day').eq('student_id', sid).gte('day', tashkent(since).day)) : [],
    sid ? rows(supabase.from('group_members').select('groups(name, active)').eq('student_id', sid)) : [],
    require('./activity').minutesOf(tg, since)
  ]);

  const allGames = games;
  games = allGames.filter((g) => g.created_at >= since);
  const opp = new Set(allGames.map((g) => (String(g.white_id) === String(pid) ? g.black_id : g.white_id)).filter(Boolean));
  const opps = opp.size ? await rows(supabase.from('players').select('id, name, username, is_bot').in('id', [...opp])) : [];
  const oppName = new Map(opps.map((o) => [String(o.id), (o.is_bot ? 'LIVO o\'yinchisi' : o.name || o.username || `#${o.id}`)]));

  // O'yinda o'tgan vaqt: o'yin boshlanishidan tugashigacha (faqat tugagan o'yinlar, 3 soatdan uzunlari hisobga olinmaydi)
  let playMs = 0;
  for (const g of games) {
    if (!g.finished_at) continue;
    const ms = new Date(g.finished_at) - new Date(g.created_at);
    if (ms > 0 && ms < 3 * 60 * 60 * 1000) playMs += ms;
  }
  // Faollik: qaysi kun va soatda harakat bo'lgani (o'yinlar va masala/tanga yozuvlari)
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  const days = new Map();
  const mark = (iso, what) => {
    const t = tashkent(iso);
    heat[t.weekday - 1][t.hour] += 1;
    const d = days.get(t.day) || { day: t.day, games: 0, coins: 0, hours: new Set() };
    d[what] += 1; d.hours.add(t.hour); days.set(t.day, d);
  };
  games.forEach((g) => mark(g.created_at, 'games'));
  coins.forEach((c) => mark(c.created_at, 'coins'));
  // Aniq faol daqiqalar (ilova ochiq bo'lgan har daqiqa) — activity_minutes jadvalidan
  const perMinute = new Set();
  const minHeat = Array.from({ length: 7 }, () => Array(24).fill(0));
  const minDays = new Map();
  for (const m of minutes) {
    const key = m.minute.slice(0, 16);
    if (perMinute.has(key)) continue; // bir daqiqada ikki joyda bo'lsa bir marta sanaladi
    perMinute.add(key);
    const t = tashkent(m.minute);
    minHeat[t.weekday - 1][t.hour] += 1;
    minDays.set(t.day, (minDays.get(t.day) || 0) + 1);
    const d = days.get(t.day) || { day: t.day, games: 0, coins: 0, hours: new Set() };
    d.hours.add(t.hour); days.set(t.day, d);
  }
  const daily = [...days.values()].sort((a, b) => b.day.localeCompare(a.day)).map((d) => ({ day: d.day, games: d.games, coins: d.coins, hours: d.hours.size, minutes: minDays.get(d.day) || 0 }));
  const res = { win: 0, loss: 0, draw: 0 };
  for (const g of games) {
    const r = resultFor(g, pid);
    if (r === "g'alaba") res.win += 1; else if (r === "mag'lubiyat") res.loss += 1; else if (r === 'durang') res.draw += 1;
  }
  const gameRows = allGames.map((g) => {
    const r = g.status === 'aborted' ? 'bekor qilingan' : g.status === 'waiting' ? 'boshlanmagan' : resultFor(g, pid);
    const white = String(g.white_id) === String(pid);
    const delta = white ? g.white_delta : g.black_delta;
    return { id: g.id, at: g.created_at, status: g.status, color: white ? 'oq' : 'qora', opponent: oppName.get(String(white ? g.black_id : g.white_id)) || '—', opponentId: (white ? g.black_id : g.white_id) || null, result: r, reason: g.reason || null, rated: !!g.rated, tournament: !!g.tournament_id, control: g.time_base ? `${Math.round(g.time_base / 60)}+${g.increment || 0}` : null, delta: delta ?? null };
  });

  return {
    student: student && {
      id: student.id, name: student.name, phone: student.phone || null, telegramId: student.telegram_id || null, status: student.status || 'approved',
      createdAt: student.created_at, lastActive: student.last_active_day || null, puzzleRating: student.puzzle_rating ?? null,
      puzzlesSolved: student.puzzles_solved ?? 0, coins: student.coins ?? 0, streak: student.streak ?? 0,
      premium: isPremium(student.premium_until, now), lichess: student.lichess_id || null, chessCom: student.chess_com_id || null,
      rating: student.current_rating ?? null, groups: groups.map((g) => g.groups?.name).filter(Boolean)
    },
    player: player && {
      id: player.id, name: player.name, username: player.username || null, livoId: player.livo_id || null, rating: player.rating ?? null,
      games: player.games ?? 0, createdAt: player.created_at, pro: isPremium(player.pro_until, now)
    },
    last30: {
      games: games.length, ...res,
      playMinutes: Math.round(playMs / 60000),
      activeDays: daily.length,
      activeHours: daily.reduce((a, d) => a + d.hours, 0),
      appMinutes: perMinute.size,
      trackedSince: minutes.length ? minutes[minutes.length - 1].minute : null,
      coins: coins.filter((c) => Number(c.amount) > 0).reduce((a, c) => a + Number(c.amount), 0),
      attendance: { present: att.filter((a) => a.status === 'present').length, late: att.filter((a) => a.status === 'late').length, absent: att.filter((a) => a.status === 'absent').length }
    },
    heat: minutes.length ? minHeat : heat,
    heatKind: minutes.length ? 'minutes' : 'events',
    daily: daily.slice(0, 30),
    games: gameRows,
    gamesTotal: gameRows.length,
    gamesCapped: gameRows.length >= GAMES_MAX
  };
};

// Bitta o'yinni PGN qilib berish (Owner Panel'dagi "Ko'rish" tugmasi tahlil oynasida ochadi)
// clocks: har yarim yurishdan keyin soatda qolgan vaqt (ms). Berilsa, PGN'ga [%clk] bo'lib yoziladi
const clkTag = (ms) => { const t = Math.max(0, ms / 1000); const h = Math.floor(t / 3600); const m = Math.floor(t % 3600 / 60); return `{[%clk ${h}:${String(m).padStart(2, '0')}:${(t % 60).toFixed(1).padStart(4, '0')}]}`; };
const gamePgn = async (id, { clocks = null } = {}) => {
  const g = await one(supabase.from('games').select('id, white_id, black_id, start_fen, moves, result, created_at, time_base, increment').eq('id', id));
  if (!g) return null;
  const ids = [g.white_id, g.black_id].filter(Boolean);
  const ps = ids.length ? await rows(supabase.from('players').select('id, name, username, is_bot, rating').in('id', ids)) : [];
  const nm = (pid) => { const p = ps.find((x) => String(x.id) === String(pid)); return p ? (p.is_bot ? "LIVO o'yinchisi" : p.name || p.username || '?') : '?'; };
  const q = (v) => String(v).replace(/["\\\]]/g, '');
  const result = g.result && g.result !== '*' ? g.result : '*';
  const head = [`[Event "LIVO Chess Play"]`, `[Date "${String(g.created_at).slice(0, 10).replace(/-/g, '.')}"]`, `[White "${q(nm(g.white_id))}"]`, `[Black "${q(nm(g.black_id))}"]`, `[Result "${result}"]`];
  if (clocks && g.time_base) head.push(`[TimeControl "${g.time_base}+${g.increment || 0}"]`);
  if (g.start_fen) head.push('[SetUp "1"]', `[FEN "${q(g.start_fen)}"]`);
  const moves = Array.isArray(g.moves) ? g.moves.map((m) => (typeof m === 'string' ? m : m?.san)).filter(Boolean) : [];
  const blackFirst = g.start_fen && g.start_fen.split(' ')[1] === 'b';
  let no = g.start_fen ? Number(g.start_fen.split(' ')[5]) || 1 : 1;
  const out = [];
  moves.forEach((m, i) => {
    const whiteMove = blackFirst ? i % 2 === 1 : i % 2 === 0;
    if (whiteMove) out.push(`${no}.`); else if (i === 0) out.push(`${no}...`);
    out.push(m); if (clocks && clocks[i] != null) out.push(clkTag(clocks[i]));
    if (!whiteMove) no += 1;
  });
  return { id: g.id, moves: moves.length, pgn: `${head.join('\n')}\n\n${out.join(' ')} ${result}`.trim(), white: nm(g.white_id), black: nm(g.black_id) };
};

module.exports = { gamePgn, profile, list, LIST_TITLES, dashboard, users, activity, system, tashkent };
