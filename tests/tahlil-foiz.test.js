// Tahlil foizi: 0 dan yuqoriga, orqaga qaytmaydi, tugaguncha 99 dan oshmaydi
Object.assign(process.env, { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_KEY: 'k', BOT_TOKEN: '1:T', EXT_POLL: 'off' });
const { Chess } = require('chess.js');
const A = require('../src/play/tahlil/analyzer');
const engine = async (fen) => { const c = new Chess(fen); const m = c.moves({ verbose: true })[0]; const n = c.moveNumber(); return { move: m ? m.from + m.to : null, score: n % 3 ? 30 : -400 }; };
const moves = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6'.split(' ');
test.each([['oddiy', {}], ['chuqur tekshiruv bilan', { refine: { max: 6, movetime: 1000, depth: 12, from: 4, edge: 3 } }]])('%s', async (_, more) => {
  const got = []; await A.analyse({ moves, startFen: null }, engine, { movetime: 500, depth: 8, ...more, onPct: (n) => got.push(n) });
  expect(got.length).toBeGreaterThanOrEqual(moves.length); expect(got[0]).toBeGreaterThan(0);
  expect(got).toEqual([...got].sort((a, b) => a - b)); expect(Math.max(...got)).toBeLessThanOrEqual(99); expect(got[got.length - 1]).toBeGreaterThan(30);
});
test('hech narsa tahlil qilinmayotgan bo\'lsa foiz yo\'q', () => { expect(require('../src/play/tahlil').pctOf('yoq')).toBeNull(); });
