jest.mock('../src/config/database', () => ({ supabase: {} }));
const { tally, pts, weekStart } = require('../src/play/league');

const mv = (n) => Array.from({ length: n }, () => 'e4');
const g = (o) => ({ white_id: 'a', black_id: 'b', result: '1-0', time_base: 300, moves: mv(30), finished_at: '2026-12-14T10:00:00Z', ...o });

test("ochko vaqt nazoratiga qarab", () => {
  expect(pts(60)).toEqual([2, 1]); expect(pts(180)).toEqual([3, 1]);
  expect(pts(600)).toEqual([5, 2]); expect(pts(900)).toEqual([6, 3]);
});
test("yutgan, durang, qisqa o'yin va bot", () => {
  const per = tally([g({}), g({ result: '1/2-1/2', time_base: 600 }), g({ moves: mv(10) }), g({ black_id: 'bot' })], new Set(['bot']));
  expect(per.get('a')).toEqual({ points: 5, games: 2, wins: 1 });
  expect(per.get('b')).toEqual({ points: 2, games: 2, wins: 0 });
  expect(per.has('bot')).toBe(false);
});
test("kuniga 10 ta o'yin", () => {
  const per = tally(Array.from({ length: 14 }, () => g({})));
  expect(per.get('a').games).toBe(10);
});
test("hafta dushanbadan", () => {
  const w = weekStart(Date.parse('2026-12-13T12:00:00Z')); // yakshanba
  expect(w.toISOString()).toBe('2026-12-06T19:00:00.000Z');
});
