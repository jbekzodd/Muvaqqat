// Dars studiyasi: boblar, variantlar, ruxsatlar va o'quvchiga nima borishi
jest.mock('../src/config/database', () => ({
  supabase: { from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => Promise.resolve({ data: null, error: { code: 'PGRST205' } }), upsert: () => Promise.resolve({ error: null }) }; return q; } }
}));
const R = require('../src/class/rooms');
const S = require('../src/class/study');
const F = require('../src/class/fen');
const W = require('../src/class/wall');
const L = require('../src/class/library');

const staff = { id: 'st1', name: 'Ustoz' };
const ROOK = '8/8/8/8/8/1R6/8/8 w - - 0 1';
const lesson = {
  title: 'Sinov', chapters: [
    { title: 'Katak', group: 'A', fen: ROOK, task: 'Qaysi katak?', note: 'Avval harf', answer: { text: 'b3', squares: ['b3'] } },
    { title: 'Debyut', kids: [{ uci: 'e2e4', comment: 'markaz', kids: [{ uci: 'e7e5' }, { uci: 'c7c5' }] }] },
    { title: 'Ot', fen: '8/8/8/5N2/8/8/8/3r4 w - - 0 1', solo: true, answer: { moves: ['f5d6', 'd6b7'] } }
  ]
};
const make = () => {
  const room = R.create({ staff, title: 'Dars' });
  R.enter(room, { pid: 'host', name: 'Ustoz', role: 'host' }, {});
  R.enter(room, { pid: 's:1', name: 'Ali', role: 'student' }, {});
  S.replace(room, 'host', lesson);
  return room;
};
const ch = (room, title) => room.study.chapters.find((c) => c.title === title).id;
afterEach(() => { for (const r of [...R._rooms.values()]) R.close(r); });

test("shohsiz va bo'sh pozitsiya ochiladi, buzuq FEN rad etiladi", () => {
  expect(F.checkFen('')).toBe(F.START);
  expect(F.checkFen('8/8/8/8/8/8/8/8')).toBe('8/8/8/8/8/8/8/8 w - - 0 1');
  expect(F.load(ROOK).moves().length).toBe(14);
  for (const bad of ['buzuq', '9/8/8/8/8/8/8/8 w', '8/8/8/8/8/8/8 w', 'P7/8/8/8/8/8/8/8 w', 'KK6/8/8/8/8/8/8/8 w']) expect(() => F.checkFen(bad)).toThrow();
});

test("bitta tomon yuradigan mashqda navbat o'sha tomonda qoladi", () => {
  const a = F.step(ROOK, { from: 'b3', to: 'b7' });
  expect(a.fen.split(' ')[1]).toBe('w');
  const two = F.step('8/8/8/5N2/8/8/8/3r4 w - - 0 1', { from: 'f5', to: 'd6' }, true);
  expect(two.fen.split(' ')[1]).toBe('w');
  expect(F.step(F.START, { from: 'e2', to: 'e4' }).fen.split(' ')[1]).toBe('b');
});

test("studiyani faqat ustoz boshqaradi", () => {
  const room = make();
  for (const f of [() => S.replace(room, 's:1', lesson), () => S.goto(room, 's:1', { ch: ch(room, 'Ot') }), () => S.add(room, 's:1', {}), () => S.reveal(room, 's:1', true), () => S.annotate(room, 'w:9', { node: '0', comment: 'x' }), () => S.remove(room, 's:1', ch(room, 'Ot'))]) expect(f).toThrow(/faqat ustoz/);
});

test("javob va hali yurilmagan yurishlar o'quvchiga ketmaydi", () => {
  const room = make();
  expect(S.view(room, true).chapter.answer.text).toBe('b3');
  const st = S.view(room, false);
  expect(st.chapter.answer).toBeNull();
  expect(st.chapters).toEqual([]);
  expect(JSON.stringify(st)).not.toMatch(/"b3"/);
  S.reveal(room, 'host', true);
  expect(S.view(room, false).chapter.answer.squares).toEqual(['b3']);

  S.goto(room, 'host', { ch: ch(room, 'Debyut') });
  expect(S.view(room, false).chapter.root.kids).toEqual([]);
  S.news(room);
  R.move(room, 'host', { from: 'e2', to: 'e4' });
  const n = S.news(room);
  expect(n.staff).toEqual([]); // ustozda bu yurish oldindan bor
  expect(n.students.map((x) => x.node.san)).toEqual(['e4']);
  const kid = S.view(room, false).chapter.root.kids[0];
  expect(kid.comment).toBe('markaz');
  expect(kid.kids).toEqual([]);
});

test("tayyor yo'ldan boshqa yurish variant bo'ladi, orqaga qaytganda yo'qolmaydi", () => {
  const room = make();
  S.goto(room, 'host', { ch: ch(room, 'Debyut') });
  R.move(room, 'host', { from: 'e2', to: 'e4' });
  R.giveTurn(room, 'host', 's:1');
  R.move(room, 's:1', { from: 'd7', to: 'd5' });
  expect(room.history).toEqual([{ san: 'e4', by: 'host' }, { san: 'd5', by: 's:1' }]);
  expect(R.undo(room, 'host')).toBe(true);
  const e4 = S.view(room, true).chapter.root.kids[0];
  expect(e4.kids.map((k) => k.san)).toEqual(['e5', 'c5', 'd5']);
  S.promote(room, 'host', e4.kids[2].id);
  expect(S.view(room, true).chapter.root.kids[0].kids[0].san).toBe('d5');
  S.removeNode(room, 'host', e4.kids[0].id);
  expect(S.view(room, true).chapter.root.kids[0].kids.map((k) => k.san)).toEqual(['d5', 'c5']);
});

test("erkin doska tayyor boblarni buzmaydi", () => {
  const room = make();
  R.setFen(room, 'host', '');
  expect(room.study.cur.free).toBe(true);
  expect(room.study.chapters).toHaveLength(4);
  expect(() => S.remove(room, 'host', room.study.cur.id)).toThrow(/Erkin doska/);
});

test("saqlash va qayta ochish: hamma narsa va ustoz turgan joy qaytadi", () => {
  const room = make();
  S.goto(room, 'host', { ch: ch(room, 'Debyut') });
  R.move(room, 'host', { from: 'e2', to: 'e4' });
  R.move(room, 'host', { from: 'c7', to: 'c5' });
  S.annotate(room, 'host', { node: room.study.node.id, comment: 'Sitsiliya', glyph: '!' });
  R.setShapes(room, 'host', [{ orig: 'd4', brush: 'red' }]);
  const copy = JSON.parse(JSON.stringify(S.dump(room)));
  const other = R.create({ staff: { id: 'st2', name: 'B' }, title: 'B' });
  S.replace(other, 'host', copy);
  expect(other.chess.fen()).toBe(room.chess.fen());
  expect(other.study.node.comment).toBe('Sitsiliya');
  expect(other.shapes).toEqual([{ orig: 'd4', brush: 'red' }]);
  expect({ ...S.dump(other) }).toEqual(copy);
});

test("mashqda chizilgan belgilar bobga yozilmaydi, o'quvchi faqat navbatida belgilaydi", () => {
  const room = make();
  expect(() => R.setShapes(room, 's:1', [{ orig: 'b3' }])).toThrow(/ustoz/);
  R.giveTurn(room, 'host', 's:1');
  R.setShapes(room, 's:1', [{ orig: 'b3', brush: 'green' }, { orig: 'zz' }]);
  expect(room.shapes).toEqual([{ orig: 'b3', brush: 'green' }]);
  expect(S.dump(room).chapters[0].shapes).toBeUndefined();
});

test("javobdagi noto'g'ri yurish, buzuq fayl va katta studiya rad etiladi", () => {
  const room = make();
  expect(() => S.replace(room, 'host', { chapters: [{ title: 'X', answer: { moves: ['e2e5'] } }] })).toThrow(/mumkin emas/);
  expect(() => S.replace(room, 'host', { chapters: [{ kids: [{ uci: 'e2e5' }] }] })).toThrow(/o'qib bo'lmadi/);
  expect(() => S.replace(room, 'host', {})).toThrow(/topilmadi/);
  expect(() => S.replace(room, 'host', { chapters: Array(65).fill({}) })).toThrow(/64/);
  expect(room.study.title).toBe('Sinov'); // eskisi joyida
});

test("bob hammaga vazifa bo'ladi: ikki yurishli bir tomonlama mashq", () => {
  const room = make();
  S.goto(room, 'host', { ch: ch(room, 'Ot') });
  const c = room.study.cur;
  W.start(room, 'host', { fen: c.root.fen, solution: c.answer.moves.join(' '), title: c.title, solo: c.solo });
  expect(W.studentMove(room, 's:1', { from: 'f5', to: 'd6' }).status).toBe('thinking');
  expect(W.studentMove(room, 's:1', { from: 'd6', to: 'b7' }).status).toBe('correct');
  expect(W.staffView(room).solution).toEqual(['Nd6', 'Nb7']);
});

test("tayyorgarlik xonasi ochiq darsni yopmaydi va o'quvchi kira olmaydi", () => {
  const live = R.create({ staff, title: 'Dars' });
  const prep = R.create({ staff, title: 'Tayyorgarlik', prep: true });
  expect(R.get(live.code)).toBe(live);
  expect(R.mayJoin(prep, { id: '1', status: 'approved' })).toMatch(/boshlanmagan/);
  expect(R.create({ staff, title: 'Yangi' }) && R.get(prep.code)).toBe(prep);
});

test("jadval ochilmagan bo'lsa kutubxona ishlaydi, saqlash esa aniq aytadi", async () => {
  const l = await L.list('st1');
  expect(l.ready).toBe(false);
  expect(l.saved).toEqual([]);
  await expect(L.get('st1', 's:yoq')).rejects.toThrow(/topilmadi/);
});
