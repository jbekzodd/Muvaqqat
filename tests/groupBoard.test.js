jest.mock('../src/config/database', () => ({ supabase: {} }));
const gb = require('../src/services/groupBoard');

test('ball: vazifa 10, dars 5, masala 1, seriya 2', () => {
  expect(gb.score({ hw: { done: 2 }, att: { present: 3 }, puzzles: 7, streak: 4 })).toBe(20 + 15 + 7 + 8);
});
