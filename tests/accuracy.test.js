// Aniqlik foizi Lichess ko'rsatgan son bilan bir xil chiqishi kerak: haqiqiy partiyalar, Lichess'ning o'z baholari va foizlari.
const fs = require('fs'); const path = require('path');
const Acc = require('../public/review/accuracy'); const M = require('../src/play/tahlil/metrics');
const GAMES = [
  ['44/87', '18 32 20 28 40 149 46 42 -511 -760 -778 -744'],
  ['75/64', '18 32 -34 -32 -49 -48 -84 -84 -72 -36 -72 -75 -73 -48 -56 -54 -88 -87 -87 -81 -99 -67 -122 -107 -121 -111 -165 -95 -136 -145 -132 -70 -58 -109 -394 94 -286 -80 -145 218 213 241 259'],
  ['72/75', '15 27 22 17 22 24 8 28 -17 26 -38 35 -43 51 80 78 78 80 74 84 72 68 65 93 105 229 203 365 306 653 101 94 69 70 87 88 80 88 -51 -61 -54 -46 -54 -47 -546 -497 -498 -505 -521 -12 -16 0 0 0 0 0 0 0 0 5 -581 -596 -520 -237 -245 35 21 218 -170'],
  ['74/51', '-7 -13 -118 -109 -191 -154 -210 -171 -189 -175 -192 325 -163 -159 -247 -121 -156 -164 -167 -163 -164 -134 -132 -125 -126 -117 -126 -65 -145 -127 -211 -210 -227 -175 -204 -177 -264 -266 -671 -601 -617 -603 -614 -617 -652 -660 -725 -658 -677 -666 -649 -487 -499 586 553']
];
test.each(GAMES)('Lichess foizi: %s', (want, evals) => {
  const cps = [15, ...evals.split(' ').map(Number)];
  expect(['w', 'b'].map((c) => Math.round(Acc.sideAccuracy(cps, c))).join('/')).toBe(want);
});
test('server ham, sahifalar ham shu faylni ishlatadi', () => {
  expect(M.gameAccuracy).toBe(Acc.gameAccuracy); expect(M.TH).toMatchObject(Acc.TH);
  for (const f of ['review/index.html', 'board/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
    expect(html).toContain('/review/accuracy.js'); expect(html).not.toMatch(/0\.04354/);
  }
});
test('tekshirilmagan mayda farqqa belgi qo\'yilmaydi', () => {
  expect(Acc.kindOf(6)).toBe('good'); expect(Acc.kindOf(6, true)).toBe('inaccuracy'); expect(Acc.kindOf(12)).toBe('mistake'); expect(Acc.kindOf(16)).toBe('blunder');
});

test('burilish nuqtalari: 3-5 ta, eng katta o\'zgarishlar, o\'yin tartibida', () => {
  const { turning } = require('../public/review/accuracy');
  const w = [50, 50, 70, 40, 42, 41, 60, 60, 20, 22, 35, 35, 80, 81, 60, 60];
  const t = turning(w); expect(t.length).toBeGreaterThanOrEqual(3); expect(t.length).toBeLessThanOrEqual(5); expect(t).toEqual([...t].sort((a, b) => a - b)); expect(t).toContain(11); expect(t).toContain(7);
  expect(turning([50, 51, 50, 49, 50])).toEqual([]); expect(turning([50, 56, 50, 58])).toHaveLength(2);
});
