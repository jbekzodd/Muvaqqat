// Jonli dars xonasi: uzilish, qayta ulanish, to'la guruh va server yangilanishi
const mockDb = { students: [], groups: [], lessons: [] };
let mockWait = null;
jest.mock('../src/config/database', () => ({
  supabase: { from: (t) => {
    const f = [];
    const q = {
      select: () => q, order: () => q, gte: (c, v) => { f.push((r) => r[c] >= v); return q; },
      eq: (c, v) => { f.push((r) => String(r[c]) === String(v)); return q; },
      upsert: () => Promise.resolve({ error: null }),
      maybeSingle: async () => { if (mockWait) await mockWait; return { data: mockDb[t].find((r) => f.every((x) => x(r))) || null, error: null }; },
      then: (ok) => Promise.resolve({ data: mockDb[t].filter((r) => f.every((x) => x(r))), error: null }).then(ok)
    };
    return q;
  } }
}));
jest.mock('../src/play/auth', () => ({ verifyInitData: (s) => (s ? { id: Number(s) } : null), devUser: () => null }));
const http = require('http');
const WebSocket = require('ws');
const R = require('../src/class/rooms');
const C = require('../src/class/ws');
const G = require('../src/services/groups');
const Lesson = require('../src/models/Lesson');

const staff = { id: 'u1', name: 'Sinov Ustoz' };
const group = { id: 'g1', name: 'Sinov', memberIds: ['1', '2'] };
const key = (room, n) => R.studentKey(room, { id: String(n), name: `O'quvchi ${n}` });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server; let port; let wss; const open = [];
beforeAll((done) => { server = http.createServer(); wss = C.attach(server); server.listen(0, () => { port = server.address().port; done(); }); });
afterAll((done) => { for (const c of wss.clients) c.terminate(); wss.close(); server.close(done); });
afterEach(() => { for (const w of open.splice(0)) w.terminate(); for (const r of [...R._rooms.values()]) R.close(r); mockWait = null; });

const connect = () => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://localhost:${port}${C.PATH}`);
  open.push(ws); ws.box = [];
  ws.on('message', (d) => ws.box.push(JSON.parse(d)));
  ws.on('error', reject);
  ws.say = (m) => ws.send(JSON.stringify(m));
  ws.next = async (t, ms = 2000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(5)) { const i = ws.box.findIndex((m) => m.t === t); if (i >= 0) return ws.box.splice(i, 1)[0]; }
    throw new Error(`"${t}" xabari kelmadi`);
  };
  ws.on('open', () => resolve(ws));
});
const join = async (auth) => { const ws = await connect(); ws.say({ t: 'auth', ...auth }); ws.hello = await ws.next('hello'); return ws; };

test("to'la guruh ulanganda video xabarlari yo'qolmaydi (bir lahzada 600 ta)", async () => {
  const room = R.create({ staff, title: 'A', group });
  const host = await join({ code: room.code, host: R.hostKey(room) });
  const ali = await join({ code: room.code, key: key(room, 1) });
  for (let i = 0; i < 600; i++) host.say({ t: 'sig', to: 's:1', data: { cand: i } });
  host.say({ t: 'move', from: 'e2', to: 'e4' });
  while (!(await ali.next('board')).san);
  expect(ali.box.filter((m) => m.t === 'sig')).toHaveLength(600);
});

test("juda tez bosilsa jim yo'qolmaydi: aytiladi va doska qayta yuboriladi", async () => {
  const room = R.create({ staff, title: 'A', group });
  const ali = await join({ code: room.code, key: key(room, 1) });
  for (let i = 0; i < 200; i++) ali.say({ t: 'chat', text: 'x' });
  expect((await ali.next('error')).code).toBe('limit');
  expect((await ali.next('board')).fen).toBe(room.chess.fen());
});

test("bitta o'quvchi ikkinchi joydan kirsa eskisi chiqadi va ustoz videoni qayta ulaydi", async () => {
  const room = R.create({ staff, title: 'A', group });
  const host = await join({ code: room.code, host: R.hostKey(room) });
  const a = await join({ code: room.code, key: key(room, 1) });
  const b = await join({ code: room.code, key: key(room, 1) });
  await a.next('replaced');
  expect((await host.next('peer')).pid).toBe('s:1');
  await sleep(50);
  expect(room.people.has('s:1')).toBe(true);
  b.say({ t: 'chat', text: 'men' });
  expect((await host.next('chat')).msg.text).toBe('men');
});

test("uzilib qaytgan o'quvchining navbati va qo'li tiklanadi, ustoz qaytarib olgan bo'lsa tiklanmaydi", async () => {
  const room = R.create({ staff, title: 'A', group });
  const host = await join({ code: room.code, host: R.hostKey(room) });
  let ali = await join({ code: room.code, key: key(room, 1) });
  host.say({ t: 'turn', to: 's:1' });
  while ((await ali.next('board')).turn !== 's:1');
  ali.say({ t: 'flags', hand: true });
  while (!room.people.get('s:1').hand) await sleep(5);
  ali.terminate();
  while (room.people.has('s:1')) await sleep(5);
  expect(room.turn).toBe('host');
  ali = await join({ code: room.code, key: key(room, 1) });
  expect(ali.hello.room.board.turn).toBe('s:1');
  expect(room.people.get('s:1').hand).toBe(true);
  ali.terminate();
  while (room.people.has('s:1')) await sleep(5);
  host.say({ t: 'turn', to: 'host' });
  await sleep(50);
  ali = await join({ code: room.code, key: key(room, 1) });
  expect(ali.hello.room.board.turn).toBe('host');
});

test("server qayta yonsa ustoz darsni o'sha kod bilan tiklaydi, o'quvchi kutadi va qaytadi", async () => {
  const room = R.create({ staff, title: 'Endshpil', group });
  const hk = R.hostKey(room); const sk = key(room, 1);
  R._rooms.clear(); // server xotirasi tozalandi
  const early = await connect(); early.say({ t: 'auth', code: room.code, key: sk });
  await early.next('wait');
  const host = await join({ code: room.code, host: hk, state: { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' } });
  expect(host.hello.room).toMatchObject({ code: room.code, title: 'Endshpil', groupName: 'Sinov' });
  const ali = await join({ code: room.code, key: sk });
  expect(ali.hello.room.board.fen).toMatch(/^4k3\/8/);
});

test('tugatilgan dars eski ustoz kaliti bilan tirilmaydi', async () => {
  const room = R.create({ staff, title: 'A', group });
  const hk = R.hostKey(room);
  R.close(room);
  const ws = await connect(); ws.say({ t: 'auth', code: room.code, host: hk });
  expect((await ws.next('error')).message).toMatch(/tugagan/);
  expect(R.revive('soxta.kalit')).toBeNull();
});

test('ustoz yangi dars ochsa eski darsdagilarga aytiladi', async () => {
  const room = R.create({ staff, title: 'A', group });
  const ali = await join({ code: room.code, key: key(room, 1) });
  R.create({ staff, title: 'B', group });
  expect((await ali.next('closed')).why).toBe('new');
});

test("dars ochilgandan keyin guruhga qo'shilgan o'quvchi kiradi, begona kira olmaydi", async () => {
  mockDb.students = [{ id: '3', name: 'Yangi', status: 'approved', telegram_id: 33 }, { id: '4', name: 'Begona', status: 'approved', telegram_id: 44 }];
  mockDb.groups = [{ id: 'g1', name: 'Sinov', group_members: [{ student_id: '1' }, { student_id: '3' }] }];
  const room = R.create({ staff, title: 'A', group });
  const yangi = await join({ code: room.code, initData: '33' });
  expect(yangi.hello.me.pid).toBe('s:3');
  const ws = await connect(); ws.say({ t: 'auth', code: room.code, initData: '44' });
  expect((await ws.next('error')).message).toMatch(/guruh uchun/);
});

test("kirish tekshirilayotganda uzilgan o'quvchi ro'yxatda qolmaydi", async () => {
  mockDb.students = [{ id: '1', name: 'Ali', status: 'approved', telegram_id: 11 }];
  let go; mockWait = new Promise((r) => { go = r; });
  const room = R.create({ staff, title: 'A', group });
  const ws = await connect(); ws.say({ t: 'auth', code: room.code, initData: '11' });
  await sleep(50); ws.terminate(); await sleep(50); go(); await sleep(50);
  expect(room.people.size).toBe(0);
});

test("ochiq dars faqat o'z guruhi o'quvchisiga ko'rinadi, yakka dars hech kimga", () => {
  const room = R.create({ staff, title: 'Guruh', group });
  expect(R.openFor({ id: '1', status: 'approved' })).toEqual([{ code: room.code, title: 'Guruh', hostName: 'Sinov Ustoz' }]);
  expect(R.openFor({ id: '9', status: 'approved' })).toEqual([]);
  expect(R.openFor({ id: '1', status: 'pending' })).toEqual([]);
  R.create({ staff: { id: 'u2', name: 'B' }, title: 'Yakka' });
  expect(R.openFor({ id: '9', status: 'approved' })).toEqual([]);
});

test('guruh jadvali: ketayotgan dars oxirigacha, keyin navbatdagi kun', () => {
  const g = { days: [1, 3, 5], start_time: '18:00', duration_minutes: 90 };
  const at = (t) => G.nextLesson(g, new Date(t)); // 2026-12-21 dushanba
  expect(at('2026-12-21T17:00:00+05:00')).toMatchObject({ live: false, start: new Date('2026-12-21T18:00:00+05:00') });
  expect(at('2026-12-21T19:20:00+05:00')).toMatchObject({ live: true, minutes: 90 });
  expect(at('2026-12-21T19:31:00+05:00').start).toEqual(new Date('2026-12-23T18:00:00+05:00'));
  expect(G.nextLesson({ ...g, start_time: '23:30' }, new Date('2026-12-22T00:30:00+05:00')).live).toBe(true);
  expect(G.nextLesson({ ...g, days: [] })).toBeNull();
});

test('bir martalik dars boshlangach ham ro\'yxatda turadi, tugagach chiqadi', async () => {
  const now = Date.now(); const L = (id, min, dur) => ({ id, title: id, status: 'scheduled', scheduled_time: new Date(now + min * 60000).toISOString(), duration_minutes: dur });
  mockDb.lessons = [L('ketyapti', -30, 90), L('tugagan', -100, 90), L('keyin', 60, 60)];
  expect((await Lesson.findCurrent(now)).map((l) => l.id)).toEqual(['ketyapti', 'keyin']);
});

test("kirish hali tugamaganda kelgan tirikman xabari o'quvchini chiqarib yubormaydi", async () => {
  const ws = await connect(); ws.say({ t: 'ping' }); await sleep(50);
  expect(ws.box).toEqual([]);
});
