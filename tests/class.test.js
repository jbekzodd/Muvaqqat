// Jonli dars xonasi: kalitlar, navbat, fayllar va real vaqt aloqasi
jest.mock('../src/config/database', () => ({
  supabase: { from: () => ({ upsert: () => Promise.resolve({ error: null }) }) }
}));
const http = require('http');
const WebSocket = require('ws');
const R = require('../src/class/rooms');
const C = require('../src/class/ws');

const staff = { id: 'st1', name: 'Ustoz Bekzod' };
const group = { id: 'g1', name: 'Kichiklar', memberIds: ['s1'] };

afterEach(() => { for (const r of [...R._rooms.values()]) R.close(r); });

test("faqat guruh a'zosi va tasdiqlangan o'quvchi kira oladi", () => {
  const room = R.create({ staff, title: 'Debyut', group });
  expect(R.mayJoin(room, { id: 's1', status: 'approved' })).toBeNull();
  expect(R.mayJoin(room, { id: 's2', status: 'approved' })).toMatch(/Kichiklar/);
  expect(R.mayJoin(room, { id: 's1', status: 'pending' })).toMatch(/tasdiqlamagan/);
  expect(R.mayJoin(room, null)).toMatch(/topilmadingiz/);
});

test('kalitlar shu darsga bog\'langan, boshqa darsda ishlamaydi', () => {
  const a = R.create({ staff, title: 'A', group });
  const b = R.create({ staff: { id: 'st2', name: 'Boshqa' }, title: 'B', group });
  const k = R.studentKey(a, { id: 's1', name: 'Ali', telegram_id: 11 });
  expect(R.checkKey(a, k)).toMatchObject({ p: 's:s1', t: 11 });
  expect(R.checkKey(b, k)).toBeNull();
  expect(R.checkKey(a, k.slice(0, -2) + 'xx')).toBeNull();
  expect(R.checkKey(a, R.hostKey(a)).p).toBe('host');
});

test("navbat berilmagan o'quvchi yura olmaydi, berilgandan keyin yuradi", () => {
  const room = R.create({ staff, title: 'Navbat', group });
  R.enter(room, { pid: 'host', name: 'Ustoz', role: 'host' }, {});
  R.enter(room, { pid: 's:s1', name: 'Ali', role: 'student' }, {});
  expect(() => R.move(room, 's:s1', { from: 'e2', to: 'e4' })).toThrow(/navbatingiz emas/);
  expect(() => R.giveTurn(room, 's:s1', 'host')).toThrow(/faqat ustoz/);
  R.giveTurn(room, 'host', 's:s1');
  expect(R.move(room, 's:s1', { from: 'e2', to: 'e4' }).san).toBe('e4');
  expect(() => R.move(room, 's:s1', { from: 'e7', to: 'e4' })).toThrow(/qoidaga/);
  expect(() => R.undo(room, 's:s1')).toThrow(/Faqat ustoz/);
  expect(R.undo(room, 'host')).toBe(true);
});

test('fayllar: faqat ustoz, faqat ruxsat etilgan turlar va 5 MB gacha', () => {
  const room = R.create({ staff, title: 'Fayl', group });
  expect(() => R.addFile(room, 's:s1', { name: 'a.pdf', buf: Buffer.from('x') })).toThrow(/ustoz/);
  expect(() => R.addFile(room, 'host', { name: 'a.html', buf: Buffer.from('x') })).toThrow(/turdagi/);
  expect(() => R.addFile(room, 'host', { name: 'a.pdf', buf: Buffer.alloc(R.FILE_MAX + 1) })).toThrow(/5 MB/);
  expect(R.addFile(room, 'host', { name: 'mashq.pgn', buf: Buffer.from('1. e4') }).name).toBe('mashq.pgn');
});

describe('real vaqt aloqasi', () => {
  let server; let port; let wss;
  beforeAll((done) => {
    server = http.createServer();
    wss = C.attach(server);
    server.listen(0, () => { port = server.address().port; done(); });
  });
  afterAll((done) => { for (const c of wss.clients) c.terminate(); wss.close(); server.close(done); });

  const join = (auth) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}${C.PATH}`);
    setTimeout(() => ws.terminate(), 4000).unref();
    const inbox = [];
    ws.on('message', (d) => inbox.push(JSON.parse(d)));
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', ...auth })));
    ws.on('error', reject);
    ws.next = (t) => new Promise((res) => {
      const tick = () => { const i = inbox.findIndex((m) => m.t === t); if (i >= 0) return res(inbox.splice(i, 1)[0]); setTimeout(tick, 10); };
      tick();
    });
    ws.next('hello').then((h) => { ws.hello = h; resolve(ws); });
    setTimeout(() => reject(new Error('hello kelmadi')), 3000).unref();
  });

  test("ustoz navbat beradi, o'quvchi yuradi, video xabarlari faqat ustozga boradi", async () => {
    const room = R.create({ staff, title: 'Jonli', group });
    const host = await join({ code: room.code, host: R.hostKey(room) });
    const ali = await join({ code: room.code, key: R.studentKey(room, { id: 's1', name: 'Ali', telegram_id: 11 }) });
    expect(host.hello.me.role).toBe('host');
    expect(ali.hello.me).toMatchObject({ pid: 's:s1', role: 'student' });

    ali.send(JSON.stringify({ t: 'move', from: 'e2', to: 'e4' }));
    expect((await ali.next('error')).message).toMatch(/navbatingiz emas/);

    host.send(JSON.stringify({ t: 'turn', to: 's:s1' }));
    expect((await ali.next('board')).turn).toBe('s:s1');
    ali.send(JSON.stringify({ t: 'move', from: 'e2', to: 'e4' }));
    let b; do { b = await host.next('board'); } while (!b.san);
    expect(b.san).toBe('e4');

    ali.send(JSON.stringify({ t: 'sig', to: 'host', data: { desc: { type: 'answer', sdp: 'x' } } }));
    const sig = await host.next('sig');
    expect(sig.from).toBe('s:s1');

    ali.send(JSON.stringify({ t: 'end' }));
    host.send(JSON.stringify({ t: 'end' }));
    expect((await ali.next('closed')).t).toBe('closed');
    host.close(); ali.close();
  });

  test("eskirgan yoki begona kalit bilan kirib bo'lmaydi", async () => {
    const room = R.create({ staff, title: 'Yopiq', group });
    await expect(join({ code: room.code, host: 'soxta.kalit' })).rejects.toBeTruthy();
  });
});
