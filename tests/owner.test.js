// Owner Panel: faqat ega kira oladi, raqamlar to'g'ri hisoblanadi
const data = {
  students: [
    { id: 's1', name: 'Ali', telegram_id: 11, status: 'approved', created_at: '2026-12-01T10:00:00Z', last_active_day: '2026-12-12', premium_until: null, lichess_id: 'ali', chess_com_id: null },
    { id: 's2', name: 'Vali', telegram_id: null, status: 'pending', created_at: '2026-12-11T10:00:00Z', last_active_day: null }
  ],
  players: [
    { id: 'p1', telegram_id: 11, name: 'Ali', username: 'ali_k', rating: 1300, games: 5, created_at: '2026-11-20T10:00:00Z', is_bot: false, livo_id: 'L1' },
    { id: 'p2', telegram_id: 22, name: 'Bot', username: null, created_at: '2026-11-20T10:00:00Z', is_bot: true }
  ],
  staff: [{ id: 'o1', telegram_id: 99, name: 'Ega', phone: '+998900000000', role: 'owner', active: true, created_at: '2026-10-01T00:00:00Z' }],
  groups: [{ id: 'g1', active: true }],
  games: [{ id: 'x', white_id: 'p1', black_id: 'p2', status: 'finished', result: '1-0', created_at: '2026-12-12T09:00:00Z', finished_at: '2026-12-12T09:10:00Z' }],
  coin_log: [{ student_id: 's1', amount: 5, created_at: '2026-12-12T10:00:00Z' }],
  group_attendance: [{ student_id: 's1', status: 'present', day: '2026-12-10' }],
  group_members: [{ student_id: 's1', groups: { name: 'Kichiklar', active: true } }],
  activity_minutes: [{ telegram_id: 11, minute: '2026-12-12T09:01:00Z', source: 'app' }, { telegram_id: 11, minute: '2026-12-12T09:02:00Z', source: 'app' }, { telegram_id: 11, minute: '2026-12-12T09:02:00Z', source: 'play' }]
};
jest.mock('../src/config/database', () => {
  // Oddiy soxta baza: eq / in / or filtrlari va maybeSingle ishlaydi
  const q = (t) => {
    const f = [];
    const run = () => (data[t] || []).filter((r) => f.every((fn) => fn(r)));
    const o = {
      select: () => o, gte: () => o, order: () => o, limit: () => o,
      eq: (k, v) => { f.push((r) => String(r[k]) === String(v)); return o; },
      in: (k, vs) => { f.push((r) => vs.map(String).includes(String(r[k]))); return o; },
      or: (expr) => { const parts = expr.split(',').map((x) => x.split('.eq.').map((y) => y.trim())); f.push((r) => parts.some(([k, v]) => String(r[k.split('.')[0]]) === v)); return o; },
      maybeSingle: () => Promise.resolve({ data: run()[0] || null, error: null }),
      then: (a, b) => Promise.resolve({ data: run(), error: null }).then(a, b)
    };
    return o;
  };
  return { supabase: { from: q } };
});

const stats = require('../src/services/ownerStats');
const NOW = Date.parse('2026-12-12T13:00:00Z');

test('dashboard raqamlari bazadan', async () => {
  const d = await stats.dashboard(NOW);
  expect(d.students.total).toBe(1);
  expect(d.students.pending).toBe(1);
  expect(d.students.activeToday).toBe(1);
  expect(d.players.total).toBe(1);
  expect(d.games.today).toBe(1);
  expect(d.school.attendanceRate).toBe(100);
  expect(d.school.coinsWeek).toBe(5);
});

test("foydalanuvchilar Telegram ID bo'yicha birlashadi va qidiriladi", async () => {
  const all = await stats.users({}, NOW);
  const ali = all.find((u) => u.telegramId === 11);
  expect(ali.roles).toEqual(expect.arrayContaining(['student', 'player']));
  expect(ali.username).toBe('ali_k');
  expect(all.some((u) => u.name === 'Bot')).toBe(false);
  expect((await stats.users({ q: '@ali_k' }, NOW)).length).toBe(1);
  expect((await stats.users({ role: 'owner' }, NOW))[0].name).toBe('Ega');
});

test('owner yo\'li egadan boshqaga yopiq', async () => {
  const router = require('../src/routes/owner');
  const run = (staff) => new Promise((resolve) => {
    const res = { status: (c) => ({ json: (b) => resolve({ code: c, b }) }), json: (b) => resolve({ code: 200, b }) };
    router.handle({ method: 'GET', url: '/system', staff, query: {}, headers: {} }, res, () => resolve({ code: 404 }));
  });
  expect((await run({ role: 'teacher', active: true })).code).toBe(403);
  expect((await run({ role: 'admin', active: true })).code).toBe(403);
  const ok = await run({ role: 'owner', active: true });
  expect(ok.code).toBe(200);
  expect(JSON.stringify(ok.b)).not.toMatch(/sk-|AIza/);
});

test("raqam bosilganda aynan o'sha odamlar chiqadi", async () => {
  const d = await stats.dashboard(NOW);
  for (const key of Object.keys(stats.LIST_TITLES)) {
    const r = await stats.list(key, NOW);
    const [grp, k] = key.split('.');
    if (!['attendanceWeek', 'coinsWeek'].includes(k)) expect(r.count).toBe(d[grp][k]);
  }
  const inactive = await stats.list('students.inactive3', NOW);
  expect(inactive.items.map((x) => x.name)).toEqual([]);
  const pending = await stats.list('students.pending', NOW);
  expect(pending.items.map((x) => x.name)).toEqual(['Vali']);
  expect(await stats.list('yoq.narsa', NOW)).toBeNull();
});

test("o'quvchi profili: o'yinlar, natija va faol daqiqalar", async () => {
  const p = await stats.profile('student', 's1', NOW);
  expect(p.student.name).toBe('Ali');
  expect(p.student.groups).toEqual(['Kichiklar']);
  expect(p.player.livoId).toBe('L1');
  expect(p.last30.games).toBe(1);
  expect(p.last30.win).toBe(1);
  expect(p.last30.playMinutes).toBe(10);
  expect(p.last30.appMinutes).toBe(2); // bir daqiqada ikki joyda bo'lsa bir marta
  expect(p.heatKind).toBe('minutes');
  expect(p.games[0].opponent).toBe("LIVO o'yinchisi");
  expect(await stats.profile('student', 'yoq', NOW)).toBeNull();
});
