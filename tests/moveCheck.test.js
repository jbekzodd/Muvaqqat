// Yurish tekshiruvi: to'g'ri/xato qarorini dvigatel beradi (bu yerda dvigatel soxta).
const mc = require('../src/services/moveCheck');

// Soxta dvigatel: oq mat qo'ya oladigan pozitsiyada Rd8 eng yaxshi
const scores = new Map();
mc._setAnalyse(async (fen) => {
  if (scores.has(fen.split(' ')[0])) return scores.get(fen.split(' ')[0]);
  return { move: 'd1d8', score: 9999 };
});
const F = '6k1/5ppp/8/8/8/8/5PPP/3R2K1';

test("mat qo'ygan yurish — to'g'ri", async () => {
  const r = await mc.check({ fen: F, moves: ['Rd8'] });
  expect(r.ok).toBe(true);
  expect(r.results[0].verdict).toBe('togri');
  expect(r.results[0].mate).toBe(true);
});

test("katakdan-katakka yozuv ham tushuniladi", async () => {
  const r = await mc.check({ fen: F, moves: ['d1-d8'] });
  expect(r.results[0].san).toBe('Rd8#');
});

test("matni o'tkazib yuborish — xato", async () => {
  scores.set('3R2k1/5ppp/8/8/8/8/5PPP/6K1', null);
  scores.set('6k1/3R1ppp/8/8/8/8/5PPP/6K1', { move: 'g8f8', score: -500 });
  const r = await mc.check({ fen: F, moves: ['Rd7'] });
  expect(r.results[0].verdict).toBe('xato');
});

test('noqonuniy yurish va buzuq pozitsiya', async () => {
  expect((await mc.check({ fen: F, moves: ['a2-a5'] })).reason).toBe('move');
  expect((await mc.check({ fen: '8/8/8/8/8/8/8/8', moves: ['e4'] })).reason).toBe('fen');
});

test('navbat aniq bo\'lmasa taxmin qilinmaydi', async () => {
  const r = await mc.check({ fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR', moves: ['e5'] });
  expect(r).toMatchObject({ ok: false, reason: 'side' });
});

test("dvigatel javob bermasa — baho berilmaydi", async () => {
  mc._setAnalyse(async () => null);
  const r = await mc.check({ fen: F, moves: ['Rd8'] });
  expect(r).toMatchObject({ ok: false, reason: 'engine' });
});
