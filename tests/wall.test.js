// Doska devori: vazifa, har bir o'quvchining o'z doskasi, holatlar, ruxsatlar va real vaqt aloqasi
jest.mock('../src/config/database', () => ({
  supabase: { from: () => ({ upsert: () => Promise.resolve({ error: null }) }) }
}));
const http = require('http');
const WebSocket = require('ws');
const R = require('../src/class/rooms');
const W = require('../src/class/wall');
const C = require('../src/class/ws');

const staff = { id: 'st1', name: 'Ustoz Bekzod' };
const group = { id: 'g1', name: 'Kichiklar', memberIds: ['s1', 's2', 's3'] };
// Oq yuradi va bir yurishda mat qiladi: Qxf7#
const MATE1 = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

afterEach(() => { for (const r of [...R._rooms.values()]) R.close(r); });

const classroom = () => {
  const room = R.create({ staff, title: 'Devor', group });
  R.enter(room, { pid: 'host', name: 'Ustoz', role: 'host' }, {});
  R.enter(room, { pid: 's:s1', name: 'Ali', role: 'student' }, {});
  R.enter(room, { pid: 's:s2', name: 'Vali', role: 'student' }, {});
  R.enter(room, { pid: 'w:st9', name: 'Ega', role: 'staff' }, {});
  return room;
};

test("vazifani faqat ustoz beradi; har bir o'quvchiga alohida doska ochiladi", () => {
  const room = classroom();
  expect(() => W.start(room, 's:s1', { fen: MATE1 })).toThrow(/faqat ustoz/);
  expect(() => W.start(room, 'w:st9', { fen: MATE1 })).toThrow(/faqat ustoz/);
  expect(() => W.start(room, 'host', { fen: 'buzuq' })).toThrow(/FEN/);
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#', title: '1 yurishda mat' });
  const v = W.staffView(room);
  expect(v.cells.map((c) => c.name).sort()).toEqual(['Ali', 'Vali']); // ustoz va kuzatuvchiga doska ochilmaydi
  expect(v.cells.every((c) => c.status === 'thinking' && c.fen === room.wall.fen)).toBe(true);
  expect(v.solution).toEqual(['Qxf7#']);
  // Keyin kirgan o'quvchiga ham doska ochiladi
  R.enter(room, { pid: 's:s3', name: 'Soli', role: 'student' }, {});
  expect(W.staffView(room).cells).toHaveLength(3);
});

test("to'g'ri, xato va qayta urinish; yechim o'quvchiga yuborilmaydi", () => {
  const room = classroom();
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#' });
  expect(W.studentMove(room, 's:s1', { from: 'f3', to: 'f7' }).status).toBe('correct');
  expect(() => W.studentMove(room, 's:s1', { from: 'a7', to: 'a6' })).toThrow(/yechib bo'ldingiz/);

  const b = W.studentMove(room, 's:s2', { from: 'f3', to: 'f6' });
  expect(b.status).toBe('wrong');
  expect(b.tries).toBe(1);
  expect(() => W.studentMove(room, 's:s2', { from: 'c4', to: 'f7' })).toThrow(/Qayta urinish/);
  expect(W.retry(room, 's:s2').status).toBe('thinking');
  expect(W.studentMove(room, 's:s2', { from: 'f3', to: 'f7' }).status).toBe('correct');

  const mine = W.studentView(room, 's:s2');
  expect(mine.board.status).toBe('correct');
  expect(JSON.stringify(mine)).not.toMatch(/solution|f3f7/);
  expect(mine.board.moves).toEqual(['Qxf7#']);
});

test('bir necha yurishli yechim: raqib javobi avtomatik yuriladi', () => {
  const room = classroom();
  // 1. e4 e5 2. Nf3 — o'quvchi oq bilan e4, keyin Nf3 yurishi kerak
  W.start(room, 'host', { fen: '', solution: '1. e4 e5 2. Nf3' });
  const b1 = W.studentMove(room, 's:s1', { from: 'e2', to: 'e4' });
  expect(b1.status).toBe('thinking');
  expect(b1.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
  expect(W.studentMove(room, 's:s1', { from: 'g1', to: 'f3' }).status).toBe('correct');
  expect(() => W.start(room, 'host', { solution: 'e4 e4' })).toThrow(/mumkin emas/);
});

test("yechimsiz vazifa: o'quvchi erkin yuradi, bahoni ustoz qo'yadi", () => {
  const room = classroom();
  W.start(room, 'host', {});
  expect(W.studentMove(room, 's:s1', { from: 'd2', to: 'd4' }).status).toBe('moved');
  expect(() => W.mark(room, 's:s1', 's:s1', 'correct')).toThrow(/ustoz/);
  expect(() => W.mark(room, 'w:st9', 's:s1', 'correct')).toThrow(/ustoz/);
  expect(W.mark(room, 'host', 's:s1', 'correct').status).toBe('correct');
  expect(() => W.mark(room, 'host', 's:s1', 'zo\'r')).toThrow(/Holat/);
});

test("ruxsat: o'quvchi boshqaning doskasiga tegolmaydi, kuzatuvchi faqat ko'radi", () => {
  const room = classroom();
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#' });
  expect(() => W.hostMove(room, 's:s1', 's:s2', { from: 'f3', to: 'f6' })).toThrow(/o'z doskasida/);
  expect(() => W.retry(room, 's:s1', 's:s2')).toThrow(/o'z doskangizni/);
  expect(() => W.note(room, 's:s1', 's:s2', 'salom')).toThrow(/ustoz/);
  expect(() => W.setShapes(room, 's:s1', 's:s2', [])).toThrow(/ustoz/);
  expect(() => W.studentMove(room, 'w:st9', { from: 'f3', to: 'f7' })).toThrow(/o'quvchi uchun/);
  expect(() => W.retry(room, 'w:st9', 'w:st9')).toThrow(/Kuzatuvchi/);
  expect(W.studentView(room, 's:s1').board.status).toBe('thinking');
  expect(W.studentView(room, 'w:st9')).toBeNull();

  // Ustoz o'quvchining doskasida ko'rsatadi: holat o'zgarmaydi, yurish "host" nomidan yoziladi
  const b = W.hostMove(room, 'host', 's:s2', { from: 'f3', to: 'f7' });
  expect(b.status).toBe('thinking');
  expect(b.moves.at(-1)).toMatchObject({ san: 'Qxf7#', by: 'host' });
  W.note(room, 'host', 's:s2', '  Farzinni   ishlating ');
  W.setShapes(room, 'host', 's:s2', [{ orig: 'f3', dest: 'f7', brush: 'red' }, { orig: 'z9' }]);
  expect(W.studentView(room, 's:s2').board).toMatchObject({ note: 'Farzinni ishlating', shapes: [{ orig: 'f3', dest: 'f7', brush: 'red' }] });
});

test("qo'l ko'tarish: faqat o'quvchi o'zinikini, tushirishni ustoz", () => {
  const room = classroom();
  W.start(room, 'host', {});
  R.setFlags(room, 's:s1', { hand: true });
  R.setFlags(room, 'w:st9', { hand: true });
  R.setFlags(room, 'host', { hand: true });
  const hands = R.people(room).filter((p) => p.hand).map((p) => p.pid);
  expect(hands).toEqual(['s:s1']);
  expect(() => R.lowerHand(room, 's:s2', 's:s1')).toThrow(/ustoz/);
  expect(R.lowerHand(room, 'host', 's:s1').hand).toBe(false);
  expect(() => R.giveTurn(room, 'host', 'w:st9')).toThrow(/darsda emas/);
});

test("voqealar yoziladi va vazifa tugagach saqlanadi (3-bosqich uchun)", () => {
  const room = classroom();
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#', title: 'Mat' });
  W.studentMove(room, 's:s1', { from: 'f3', to: 'f6' });
  W.retry(room, 's:s1');
  R.setFlags(room, 's:s1', { hand: true });
  W.studentMove(room, 's:s1', { from: 'f3', to: 'f7' });
  R.leave(room, 's:s2', [...room.people.get('s:s2').sockets][0]);
  expect(W.staffView(room).cells.find((c) => c.pid === 's:s2').online).toBe(false);
  expect(() => W.stop(room, 's:s1')).toThrow(/ustoz/);
  W.stop(room, 'host');
  expect(room.wall).toBeNull();
  const [task] = W.log(room);
  expect(task.title).toBe('Mat');
  const ali = task.events.filter((e) => e.pid === 's:s1').map((e) => e.type + (e.ok === undefined ? '' : e.ok ? '+' : '-'));
  expect(ali).toEqual(['join', 'move-', 'retry', 'hand', 'move+', 'status']);
  expect(task.events.some((e) => e.pid === 's:s2' && e.type === 'leave')).toBe(true);
  expect(task.events.at(-1).type).toBe('stop');
});

describe('devor real vaqtda', () => {
  let server; let port; let wss;
  beforeAll((done) => {
    server = http.createServer();
    wss = C.attach(server);
    server.listen(0, () => { port = server.address().port; done(); });
  });
  afterAll((done) => { for (const c of wss.clients) c.terminate(); wss.close(); server.close(done); });

  const join = (auth) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}${C.PATH}`);
    setTimeout(() => ws.terminate(), 5000).unref();
    const inbox = [];
    ws.inbox = inbox;
    ws.on('message', (d) => inbox.push(JSON.parse(d)));
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', ...auth })));
    ws.on('error', reject);
    ws.next = (t, pred = () => true) => new Promise((res) => {
      const tick = () => { const i = inbox.findIndex((m) => m.t === t && pred(m)); if (i >= 0) return res(inbox.splice(i, 1)[0]); setTimeout(tick, 10); };
      tick();
    });
    ws.go = (m) => ws.send(JSON.stringify(m));
    ws.next('hello').then((h) => { ws.hello = h; resolve(ws); });
    setTimeout(() => reject(new Error('hello kelmadi')), 3000).unref();
  });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  test("o'quvchiga faqat o'z doskasi, ustoz va kuzatuvchiga hamma kataklar boradi", async () => {
    const room = R.create({ staff, title: 'Jonli devor', group });
    const host = await join({ code: room.code, host: R.hostKey(room) });
    const ali = await join({ code: room.code, key: R.studentKey(room, { id: 's1', name: 'Ali', telegram_id: 11 }) });
    const vali = await join({ code: room.code, key: R.studentKey(room, { id: 's2', name: 'Vali', telegram_id: 12 }) });
    const owner = await join({ code: room.code, watch: R.watchKey(room, { id: 'st9', name: 'Ega' }) });
    expect(owner.hello.me.role).toBe('staff');

    ali.go({ t: 'wstart', fen: MATE1 });
    expect((await ali.next('error')).message).toMatch(/faqat ustoz/);
    owner.go({ t: 'wstart', fen: MATE1 });
    expect((await owner.next('error')).message).toMatch(/faqat ustoz/);

    host.go({ t: 'wstart', fen: MATE1, solution: 'Qxf7#', title: 'Mat' });
    const w = await host.next('wall');
    expect(w.wall.cells).toHaveLength(2);
    expect((await owner.next('wall')).wall.cells).toHaveLength(2);
    const mine = await ali.next('mywall');
    expect(mine.wall.board.fen).toBe(w.wall.fen);
    expect(JSON.stringify(mine)).not.toMatch(/solution/);

    // O'quvchi boshqaning pid'ini yuborsa ham faqat o'z doskasida yuradi
    vali.go({ t: 'wmove', pid: 's:s1', from: 'f3', to: 'f6' });
    const cell = (await host.next('wcell')).cell;
    expect(cell).toMatchObject({ pid: 's:s2', status: 'wrong' });
    expect((await owner.next('wcell')).cell.pid).toBe('s:s2');
    expect((await vali.next('mywall', (m) => m.wall.board.status !== 'thinking')).wall.board.status).toBe('wrong');

    ali.go({ t: 'wmove', from: 'f3', to: 'f7' });
    expect((await host.next('wcell')).cell).toMatchObject({ pid: 's:s1', status: 'correct' });
    await pause(80);
    expect(vali.inbox.some((m) => m.t === 'wcell' || (m.t === 'mywall' && m.wall?.board?.status === 'correct'))).toBe(false);

    // Kuzatuvchi baho qo'ya olmaydi, ustoz izoh yozadi va qo'lni tushiradi
    owner.go({ t: 'wmark', pid: 's:s2', status: 'correct' });
    expect((await owner.next('error')).message).toMatch(/ustoz/);
    vali.go({ t: 'flags', hand: true });
    expect((await host.next('people', (m) => m.list.some((p) => p.hand))).list.find((p) => p.pid === 's:s2').hand).toBe(true);
    ali.go({ t: 'lower', pid: 's:s2' });
    expect((await ali.next('error')).message).toMatch(/ustoz/);
    host.go({ t: 'lower', pid: 's:s2' });
    await host.next('people', (m) => !m.list.some((p) => p.hand));
    host.go({ t: 'wnote', pid: 's:s2', text: 'Shoh tomonga qarang' });
    expect((await vali.next('mywall', (m) => m.wall.board.note)).wall.board.note).toBe('Shoh tomonga qarang');

    // Alining doskasini hammaga ko'rsatish: devor yopiladi, umumiy doskada shu pozitsiya
    host.go({ t: 'wshow', pid: 's:s1' });
    expect((await vali.next('mywall', (m) => m.wall === null)).wall).toBeNull();
    const { board } = await vali.next('study', (m) => m.board.fen.includes('Qpp')); // erkin doska ochiladi: bob va doska birga keladi
    expect(board.fen.startsWith('r1bqkbnr/pppp1Qpp/')).toBe(true);
    expect(W.log(room)[0].events.length).toBeGreaterThan(3);

    for (const s of [host, ali, vali, owner]) s.close();
  });
});
