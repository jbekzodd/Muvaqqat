const { paceOf, paceLines } = require('../src/play/tahlil/pace');
const CAP = require('../src/play/tahlil/caption');

// n yurish, har biri ms; bad — jiddiy xato bo'lgan yurishlar (o'yinchining tartibi bo'yicha)
const game = (n, ms, { base, bad = [] } = {}) => {
  const out = []; let left = base * 1000;
  for (let i = 0; i < n * 2; i++) {
    const w = i % 2 === 0; const k = i >> 1; const t = Array.isArray(ms) ? ms[k % ms.length] : ms;
    if (w) left -= t;
    out.push({ ply: i, color: w ? 'w' : 'b', san: 'e4', ms: t, left: w ? left : 50000, cls: w && bad.includes(k) ? 'blunder' : 'good', phase: 'middlegame' });
  }
  return out;
};
const rec = (plies, clock) => ({ plies, clock, white: { acc: 80, counts: {}, correct: 5 }, black: { acc: 70, counts: {}, correct: 5 } });
const cap = (plies, clock, extra = {}) => CAP.cardCaption({ an: rec(plies, clock), km: { decisive: null, finest: null }, names: { w: { name: 'A' }, b: { name: 'B' } }, result: '1-0', reason: 'mate', viewer: 'w', ...extra });

test('15 daqiqalik partiyada 3 soniyadan yurish — tez, shoshilgan xatolar sanaladi', () => {
  const c = { base: 900, inc: 0 }; const t = cap(game(20, 3000, { base: 900, bad: [7, 12] }), c);
  expect(t).toContain("⚡ Tez o'ynadingiz"); expect(t).toContain('2 ta jiddiy xatodan 2 tasi shoshib yurilgan'); expect(t).toContain('15+0');
});
test("me'yorida", () => { expect(cap(game(20, 20000, { base: 900 }), { base: 900, inc: 0 })).toContain("👌 O'rta me'yorda o'ynadingiz"); });
test("sekin: vaqti tugagan o'yinchiga aytiladi, yutganga emas", () => {
  const p = game(14, 2900, { base: 60 }); const c = { base: 60, inc: 0 };
  const t = cap(p, c, { result: '0-1', reason: 'timeout' });
  expect(t).toContain("🐢 Ko'p o'ylayapsiz"); expect(t).toContain('Vaqtingiz tugab qoldi');
  expect(cap(p, c, { reason: 'timeout' })).not.toContain('Vaqtingiz tugab qoldi');
});
test("1 daqiqalik partiyada odatiy tezlik uchun tanbeh yo'q", () => { expect(paceOf(game(35, 1300, { base: 60 }), 'w', { base: 60, inc: 0 }).pace).toBe('ok'); });
test("vaqt ma'lumoti yoki soat bo'lmasa, hech narsa yozilmaydi", () => {
  const p = game(20, 3000, { base: 900 });
  expect(paceOf(p, 'w', null)).toBeNull(); expect(paceOf(p.map((m) => ({ ...m, ms: null })), 'w', { base: 900 })).toBeNull();
  expect(cap(p, undefined)).not.toMatch(/me'yor/);
});
test('eng uzun matn ham 1024 belgidan oshmaydi va teglar buzilmaydi', () => {
  const p = game(40, [1000, 90000, 2000], { base: 900, bad: [3, 9, 15] }).map((m) => ({ ...m, bestSan: 'Nf3', wpBefore: 60, wpAfter: 20, left: 5000 }));
  const t = cap(p, { base: 900, inc: 10 }, { names: { w: { name: 'A' }, b: { name: 'x'.repeat(60) } } });
  expect(t.length).toBeLessThan(1000); expect((t.match(/<b>/g) || []).length).toBe((t.match(/<\/b>/g) || []).length);
  expect(paceLines(paceOf(p, 'w', { base: 900, inc: 10 }), { base: 900, inc: 10 }).length).toBe(3);
});

test("1 daqiqalik partiya: o'rtacha tez, lekin 3 yurish vaqtni yeb qo'ygan va vaqt tugagan", () => {
  const ms = Array(40).fill(900); ms[17] = 9800; ms[18] = 4900; ms[16] = 5000;
  const t = cap(game(40, ms, { base: 60 }), { base: 60, inc: 0 }, { result: '0-1', reason: 'timeout' });
  expect(t).toMatch(/Ko'p o'ylayapsiz<\/b>: 3 ta yurishga 20 s ketdi/); expect((t.match(/vaqtni/gi) || []).length).toBe(1);
});
