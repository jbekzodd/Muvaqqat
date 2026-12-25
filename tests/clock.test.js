const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'review', 'clock.js'), 'utf8');
const names = [...src.matchAll(/export const (\w+)/g)].map((m) => m[1]);
// eslint-disable-next-line no-new-func
const T = new Function(src.replace(/export /g, '') + `\nreturn { ${names.join(', ')} };`)();
const pgn = (tc, clk) => `[TimeControl "${tc}"]\n\n${clk.map((c, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}x {[%clk ${c}]}`).join(' ')}`;

test("yurish vaqti: Chess.com va Lichess soatidan, qo'shimcha vaqt bilan", () => {
  const c = T.readClocks(pgn('900+10', ['0:15:00', '0:14:58.5', '0:14:50', '0:15:00']), 4);
  expect(c.used).toEqual([0, 1.5, 20, 8.5]); expect(c.left[2]).toBe(890);
  expect(T.readClocks('1. e4 e5', 2)).toBe(null);           // soat yo'q
  expect(T.readClocks(pgn('1/86400', ['0:15:00', '0:14:58']), 2)).toBe(null); // kunlik partiya
  expect(T.readClocks(pgn('900', ['0:15:00', '0:14:58']), 40)).toBe(null); // chala
});

test("tez, me'yorida va sekin o'ynagani ajratiladi; o'ylamay qilingan xato sanaladi", () => {
  const mk = (s, base = 900) => { const left = []; let a = base; let b = base; for (let i = 0; i < 60; i++) { if (i % 2) { b -= 20; left.push(b); } else { a -= s; left.push(a); } } return T.fromLeft(base, 0, left); };
  const kinds = Array(60).fill('good'); kinds[20] = 'blunder'; kinds[30] = 'mistake';
  const fast = T.paceOf(mk(3), 0, kinds);
  expect(fast).toMatchObject({ pace: 'fast', avg: 3, bad: 2, rushed: 2 });
  expect(T.paceText(fast, 15).join(' ')).toMatch(/Tez o'ynagan.*2 ta jiddiy xatodan 2 tasini/);
  expect(T.paceOf(mk(3), 1, kinds)).toMatchObject({ pace: 'ok', bad: 0 });
  expect(T.paceOf(mk(29.5), 0).pace).toBe('slow');
  expect([T.fmtTime(4.2), T.fmtTime(41), T.fmtTime(84), T.fmtTime(3725)]).toEqual(['4,2 s', '41 s', '1:24', '1:02:05']);
});
