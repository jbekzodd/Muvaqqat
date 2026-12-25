// "Hammaga bitta savol": javob yig'ish, bahosi yashirinligi, xatosidan boshlab ko'rib chiqish
jest.mock('../src/config/database', () => ({
  supabase: { from: () => ({ upsert: () => Promise.resolve({ error: null }) }) }
}));
const R = require('../src/class/rooms');
const W = require('../src/class/wall');
const Q = require('../src/class/quiz');
const S = require('../src/class/study');

const MATE1 = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const ROOK = '8/8/8/8/8/1R6/8/8 w - - 0 1';
const make = (n = 3) => {
  const room = R.create({ staff: { id: 'st1', name: 'Ustoz' }, title: 'Dars' });
  R.enter(room, { pid: 'host', name: 'Ustoz', role: 'host' }, {});
  ['Ali', 'Vali', 'Madina'].slice(0, n).forEach((name, i) => R.enter(room, { pid: `s:${i + 1}`, name, role: 'student' }, {}));
  return room;
};
afterEach(() => { for (const r of [...R._rooms.values()]) R.close(r); });

test("bitta yurishlik savol: javob bir marta, bahosi o'quvchiga aytilmaydi", () => {
  const room = make();
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#', title: 'A1', task: 'Mat qiling', quiz: { ask: 'move', say: 'Qxf7 mat' } });
  expect(W.studentMove(room, 's:1', { from: 'f3', to: 'f7' }).status).toBe('correct');
  expect(W.studentMove(room, 's:2', { from: 'c4', to: 'f7' }).status).toBe('wrong');
  for (const p of ['s:1', 's:2']) {
    const v = W.studentView(room, p);
    expect(v.board.status).toBe('answered');
    expect(JSON.stringify(v)).not.toMatch(/correct|wrong|f3f7|Qxf7 mat/);
  }
  expect(W.studentView(room, 's:1').task).toBe('Mat qiling');
  expect(() => W.studentMove(room, 's:1', { from: 'e1', to: 'e2' })).toThrow(/ketgan/);
  expect(W.retry(room, 's:2').status).toBe('thinking');
  expect(W.studentMove(room, 's:2', { from: 'f3', to: 'f7' }).status).toBe('correct');
});

test("ko'rib chiqish xatodan boshlanadi, o'quvchi faqat ustoz ko'rsatganini ko'radi", () => {
  const room = make();
  W.start(room, 'host', { fen: MATE1, solution: 'Qxf7#', quiz: { ask: 'move', say: 'Qxf7 mat' } });
  expect(() => W.review(room, 'host')).toThrow(/hech kim/);
  W.studentMove(room, 's:1', { from: 'f3', to: 'f7' });
  W.studentMove(room, 's:2', { from: 'c4', to: 'f7' });
  expect(() => W.review(room, 's:1')).toThrow(/ustoz/);
  W.review(room, 'host');
  expect(room.wall.quiz.order).toEqual(['s:2', 's:1']);
  let v = W.studentView(room, 's:1');
  expect(v.show).toMatchObject({ status: 'wrong', answer: 'Bxf7+', mine: false, name: '', n: 1, of: 2 });
  expect(v.board.status).toBe('correct');
  expect(JSON.stringify(v)).not.toMatch(/Qxf7 mat|Vali/);
  W.showNames(room, 'host', true);
  expect(W.studentView(room, 's:3').show.name).toBe('Vali');
  // Ustoz shu javobda tushuntirib yuradi, keyingisiga o'tganda javob o'z holatiga qaytadi
  W.hostMove(room, 'host', 's:2', { from: 'e8', to: 'e7' });
  expect(W.studentView(room, 's:3').show.fen).toMatch(/ppppkBpp/);
  expect(W.look(room, 'host', { d: 1 })).toBe(true);
  expect(room.wall.boards.get('s:2').moves).toHaveLength(1);
  expect(W.look(room, 'host', { d: 1 })).toBe(false);
  W.showAnswer(room, 'host', true);
  v = W.studentView(room, 's:2');
  expect(v.show).toMatchObject({ right: true, answer: 'Qxf7 mat', fen: room.wall.fen, shapes: [{ orig: 'f3', dest: 'f7', brush: 'green' }] });
  expect(() => W.studentMove(room, 's:3', { from: 'f3', to: 'f7' })).toThrow(/tugadi/);
  expect(() => W.retry(room, 's:2')).toThrow(/tugadi/);
  W.review(room, 'host', false);
  expect(W.studentView(room, 's:2').show).toBeUndefined();
});

test("katak belgilash: hammasi to'g'ri bo'lsagina to'g'ri, ranglari ko'rib chiqishda chiqadi", () => {
  const room = make();
  W.start(room, 'host', { fen: ROOK, quiz: { ask: 'mark', squares: ['b3', 'c4'] } });
  expect(() => W.answer(room, 's:1', { squares: ['z9'] })).toThrow(/belgilang/);
  expect(W.answer(room, 's:1', { squares: ['c4', 'b3', 'b3'] }).status).toBe('correct');
  expect(W.answer(room, 's:2', { squares: ['b3', 'h1'] }).status).toBe('wrong');
  expect(W.studentView(room, 's:2').board.shapes.every((s) => s.brush === 'blue')).toBe(true);
  W.review(room, 'host');
  expect(W.studentView(room, 's:1').show.shapes).toEqual([{ orig: 'b3', brush: 'green' }, { orig: 'h1', brush: 'red' }]);
  expect(() => W.answer(room, 'host', { squares: ['b3'] })).toThrow(/o'quvchi/);
});

test("yozma va variantli javoblar", () => {
  for (const [a, k] of [['0-0', 'O-O'], ['e8=Q', 'e8Q'], ['Exd5', 'exd5'], [' Nf3 ', 'Nf3'], ['oq 9, qora 8', '9 8'], ['PAT', 'Pat']]) expect(Q.sameText(a, k)).toBe(true);
  for (const [a, k] of [['bxc3', 'Bxc3'], ['Bxc3', 'bxc3'], ['Qf7', 'Qxf7#'], ['8 9', '9 8'], ['nf3', 'Nf3']]) expect(Q.sameText(a, k)).toBe(false);
  const room = make();
  const STALE = '7k/5Q2/8/8/6K1/8/8/8 b - - 0 1';
  W.start(room, 'host', { fen: STALE, quiz: { ask: 'choice', choices: ['Mat', 'Pat', 'Yurish bor'], keys: ['Pat'] } }); // yurish yo'q pozitsiya ham bo'ladi
  expect(W.answer(room, 's:1', { choice: 1 }).status).toBe('correct');
  expect(W.answer(room, 's:2', { choice: 0 }).status).toBe('wrong');
  expect(() => W.answer(room, 's:3', { choice: 9 })).toThrow(/Variant/);
  expect(() => W.start(room, 'host', { fen: STALE, quiz: { ask: 'choice', choices: ['Mat'] } })).toThrow(/ikki variant/);
  W.start(room, 'host', { fen: ROOK, quiz: { ask: 'text' } }); // javob yozilmagan: bahoni ustoz qo'yadi
  expect(W.answer(room, 's:1', { text: 'b3' }).status).toBe('answered');
  expect(() => W.mark(room, 'host', 's:2', 'wrong')).toThrow(/javob bermagan/);
  expect(W.mark(room, 'host', 's:1', 'correct').status).toBe('correct');
});

test("nishonga eng kam yurish: boshqa yo'l ham to'g'ri, uzunrog'i xato", () => {
  const room = make();
  W.start(room, 'host', { fen: '8/8/8/8/8/8/8/N7 w - - 0 1', solution: 'a1b3 b3d4', solo: true, quiz: { ask: 'move' } });
  W.studentMove(room, 's:1', { from: 'a1', to: 'c2' }); W.studentMove(room, 's:1', { from: 'c2', to: 'd4' });
  expect(W.studentView(room, 's:1').board.status).toBe('thinking'); // yuborguncha javob emas
  expect(W.answer(room, 's:1').status).toBe('correct');
  W.studentMove(room, 's:2', { from: 'a1', to: 'c2' });
  expect(W.answer(room, 's:2').status).toBe('wrong');
  expect(() => W.answer(room, 's:3')).toThrow(/yuring/);
});

test("bobdan savol turi o'zi aniqlanadi", () => {
  const [a, b, c, d] = S.readChapters({ chapters: [
    { fen: ROOK, answer: { squares: ['b3'] } }, { fen: MATE1, answer: { moves: ['f3f7'], also: ['c4f7', 'buzuq'] } },
    { fen: ROOK, choices: ['Ha', "Yo'q"], answer: { keys: ['Ha'] } }, { fen: ROOK, ask: 'text', answer: { text: 'Rux b3 da', squares: ['b3'], keys: ['b3'] } }
  ] });
  expect([a, b, c, d].map(S.askOf)).toEqual(['mark', 'move', 'choice', 'text']);
  expect(b.answer.also).toEqual(['c4f7']);
});
