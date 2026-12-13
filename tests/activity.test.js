// Faol daqiqalar: bir daqiqaga bitta yozuv, noto'g'ri ID yozilmaydi
const upserts = [];
jest.mock('../src/config/database', () => ({
  supabase: { from: () => ({ upsert: (rows) => { upserts.push(...rows); return Promise.resolve({ error: null }); } }) }
}));
const A = require('../src/services/activity');

test("bir daqiqa ichidagi so'rovlar bitta qator bo'ladi", async () => {
  const t = Date.parse('2026-12-13T03:00:10Z');
  A.touch(11, 'app', t); A.touch(11, 'app', t + 20000); A.touch(11, 'play', t); A.touch('abc', 'app', t); A.touch(5, 'boshqa', t);
  expect(await A.flush()).toBe(2);
  expect(upserts).toEqual(expect.arrayContaining([{ telegram_id: 11, minute: '2026-12-13T03:00:00.000Z', source: 'app' }]));
  expect(await A.flush()).toBe(0);
});
