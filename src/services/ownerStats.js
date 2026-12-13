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
    rows(supabase.from('groups').select('id, active')),
    rows(supabase.from('games').select('id, white_id, black_id, status, created_at, finished_at, rated, tournament_id').gte('created_at', since)),
    rows(supabase.from('coin_log').select('student_id, amount, reason, created_at').gte('created_at', since)),
    rows(supabase.from('group_attendance').select('student_id, status, day').gte('day', tashkent(since).day))
  ]);
  return { students, players, staff, groups, games, coins, att };
};

const isPremium = (until, now) => !!until && new Date(until).getTime() > now;

const dashboard = async (now = Date.now()) => {
  const since = new Date(now - 30 * DAY).toISOString();
  const d = await fetchAll(since);
  const t = today(now); const w = dayAgo(6, now);
  const week = now - 7 * DAY;
  const students = d.students.filter((s) => s.status !== 'rejected');
  const approved = students.filter((s) => (s.status || 'approved') === 'approved');
  const people = d.players.filter((p) => !p.is_bot);
  const gamesWeek = d.games.filter((g) => new Date(g.created_at).getTime() >= week);
  const gamesToday = d.games.filter((g) => tashkent(g.created_at).day === t);
  const attWeek = d.att.filter((a) => a.day >= w);
  const present = attWeek.filter((a) => a.status === 'present' || a.status === 'late').length;

  return {
    students: {
      total: approved.length,
      pending: students.filter((s) => s.status === 'pending').length,
      linked: approved.filter((s) => s.telegram_id).length,
      premium: approved.filter((s) => isPremium(s.premium_until, now)).length,
      activeToday: approved.filter((s) => s.last_active_day === t).length,
      activeWeek: approved.filter((s) => s.last_active_day && s.last_active_day >= w).length,
      newWeek: students.filter((s) => new Date(s.created_at).getTime() >= week).length,
      inactive3: approved.filter((s) => !s.last_active_day || s.last_active_day < dayAgo(3, now)).length
    },
    players: {
      total: people.length,
      newWeek: people.filter((p) => new Date(p.created_at).getTime() >= week).length,
      pro: people.filter((p) => isPremium(p.pro_until, now)).length
    },
    games: {
      today: gamesToday.length,
      week: gamesWeek.length,
      finishedWeek: gamesWeek.filter((g) => g.status === 'finished' || g.finished_at).length,
      tournamentWeek: gamesWeek.filter((g) => g.tournament_id).length
    },
    school: {
      groups: d.groups.filter((g) => g.active).length,
      staff: d.staff.filter((s) => s.active).length,
      attendanceWeek: attWeek.length,
      attendanceRate: attWeek.length ? Math.round((present / attWeek.length) * 100) : null,
      coinsWeek: d.coins.filter((c) => new Date(c.created_at).getTime() >= week && Number(c.amount) > 0)
        .reduce((a, c) => a + Number(c.amount), 0)
    }
  };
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
    schoolBot: !!process.env.BOT_TOKEN,
    playBot: !!process.env.PLAY_BOT_TOKEN
  }
});

module.exports = { dashboard, users, activity, system, tashkent };
