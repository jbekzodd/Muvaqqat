const gap = require('../src/play/botGap');

// Haqiqiy o'yin o'rniga: faqat botGap ishlatadigan maydonlar
const game = () => { const h = []; return { moves: [], status: 'active', result: null, h, chess: { history: () => h } }; };
const move = (g, m = {}) => { g.h.push({ color: g.moves.length % 2 ? 'b' : 'w', san: 'Nf3', ...m }); g.moves.push('x'); };

test('salom bir marta, o\'yin oxirida bitta gap', () => {
  const g = game(); move(g);
  expect(gap.LINES.start).toContain(gap.next(g, 'black', () => 0));
  move(g); expect(gap.next(g, 'black', () => 0)).toBeNull();
  for (let i = 0; i < 8; i++) move(g);
  g.status = 'finished'; g.result = '1-0';
  expect(gap.LINES.loss).toContain(gap.next(g, 'black', () => 0));
  expect(gap.next(g, 'black', () => 0)).toBeNull();
});

test('ko\'p gapirmaydi: chegaradan oshmaydi, oraliq saqlanadi, takrorlamaydi', () => {
  const g = game(); const at = []; const said = [];
  for (let i = 0; i < 120; i++) { move(g, { captured: 'n' }); const t = gap.next(g, 'black', () => 0.1); if (t) { at.push(g.moves.length); said.push(t); } }
  expect(at.length).toBeLessThanOrEqual(gap.LIMIT - 1);
  at.slice(1).forEach((x, i) => expect(x - at[i]).toBeGreaterThanOrEqual(gap.GAP));
  expect(new Set(said).size).toBe(said.length);
});

test('gaplar qisqa va pufakchaga sig\'adi', () => {
  Object.values(gap.LINES).flat().forEach((t) => expect(t.length).toBeLessThanOrEqual(60));
});
