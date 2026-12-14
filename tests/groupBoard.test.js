jest.mock('../src/config/database', () => ({ supabase: {} }));
const gb = require('../src/services/groupBoard');

test('ball: vazifa 10, dars 5, masala 1, seriya 2', () => {
  expect(gb.score({ hw: { done: 2 }, att: { present: 3 }, puzzles: 7, streak: 4 })).toBe(20 + 15 + 7 + 8);
});

test('inWeek: dushanbadan yakshanbagacha (Toshkent)', () => {
  const { inWeek } = require('../src/services/groupBoard');
  const now = Date.parse('2026-12-16T10:00:00Z'); // chorshanba
  expect(inWeek('2026-12-14T00:30:00+05:00', now)).toBe(true);
  expect(inWeek('2026-12-20T23:00:00+05:00', now)).toBe(true);
  expect(inWeek('2026-12-13T23:00:00+05:00', now)).toBe(false);
  expect(inWeek(null, now)).toBe(false);
});
