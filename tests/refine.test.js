const A = require('../src/play/tahlil/analyzer');
const LOLLI = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4 Be6'.split(' ');
test("6.d4 (Lolli): nazariya yurishi, tebranish sabab 'xato' bo'lmaydi", async () => {
  // Sayoz bahoda d4 dan keyin 114 santipeshka "yo'qoladi" (bugungi jonli xato)
  const eng = async (fen) => ({ move: 'a2a3', score: (/PPPP|3P4\/5N2|2BP4/.test(fen) ? 21 : 135) * (fen.split(' ')[1] === 'w' ? 1 : -1) });
  const an = await A.analyse({ moves: LOLLI }, eng, { depth: 14, movetime: 1, refine: { max: 12, movetime: 1, depth: 18 } });
  expect(an.plies[10].san).toBe('d4'); expect(an.plies[10].cls).toBe('book'); expect(an.opening).toMatch(/Lolli/);
});
test('chuqur tekshiruv soni chegaradan oshmaydi', async () => {
  let deep = 0; const eng = async (fen, o) => { if (o.depth === 18) deep++; return { move: 'a2a3', score: (fen.length % 7) * 150 - 400 }; };
  await A.analyse({ moves: LOLLI }, eng, { depth: 14, movetime: 1, refine: { max: 6, movetime: 1, depth: 18, edge: 2 } });
  expect(deep).toBeGreaterThan(0); expect(deep).toBeLessThanOrEqual(6 + 4 + 2);
});
