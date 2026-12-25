const { Chess } = require('chess.js');
const { explain } = require('../public/review/explain');
const { wordsOf, whyOf } = require('../src/play/tahlil/words');
const after = (s) => { const c = new Chess(); for (const m of s.split(' ')) c.move(m); return c.fen(); };
const ex = (moves, o) => explain(Chess, { fen: moves ? after(moves) : new Chess().fen(), before: 20, after: 20, ...o });

test('mat, dona yutish va qo\'sh hujum so\'z bilan aytiladi', () => {
  // 3...Nf6?? 4.Qxf7#
  expect(ex('e4 e5 Bc4 Nc6 Qh5', { move: 'g8f6', kind: 'blunder', best: 'g7g6', reply: 'h5f7', before: 0, after: 9999 }).why).toBe('Oq Qxf7# bilan mat qiladi');
  // himoyasiz ot
  expect(ex('e4 e5 Nf3 Nc6', { move: 'f3g5', kind: 'blunder', best: 'f1b5', reply: 'd8g5', after: -400 }).why).toBe('Qora Qxg5 bilan otni yutadi');
  expect(ex('e4 e5 Nf3 Nc6', { move: 'f3g5', kind: 'blunder', best: 'f1b5', reply: 'd8g5', after: -400 }).text).toContain('endi qoralar yutish yo\'lida');
});
test("oddiy almashinuv 'yutdi' deyilmaydi, sabab topilmasa to'qilmaydi", () => {
  expect(ex('e4 d5', { move: 'e4d5', kind: 'best', best: 'e4d5' }).text).toMatch(/Dvigatel|piyodani/);
  const c = new Chess(); let prev; for (const m of 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'.split(' ')) prev = c.move(m);
  expect(explain(Chess, { fen: c.fen(), move: 'd7c6', kind: 'best', best: 'd7c6', before: 20, after: 20, prev }).text).toBe('Almashinuv: olingan dona qaytarib olindi.');
  const t = ex('', { move: 'a2a4', kind: 'inaccuracy', best: 'e2e4', reply: 'e7e5', before: 20, after: -10 });
  expect(t).toEqual({ text: 'Yaxshisi e4 edi.', why: null });
});
test('buzuq yoki eski yozuv tahlilni yiqitmaydi', () => {
  expect(wordsOf({ plies: [{ san: 'Zz9', uci: 'a1a1' }] })).toHaveLength(1);
  expect(whyOf({ plies: [{ san: 'e4' }] }, 0)).toBeNull();
});
