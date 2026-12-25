// O'rganish testlari natijasi: yozish qoidalari, xulosa va jadval ochilmagan holat.
let mockTable;
jest.mock('../src/config/database', () => ({ supabase: { from: (t) => mockTable(t) } }));
const O = require('../src/services/organish');
const row = (topic, score, total, at, imported = false, student_id = 's1') => ({ topic, score, total, created_at: at, imported, student_id });
const fake = ({ rows = [], error = null, count = 0, insertError = null, inserted = [] } = {}) => () => ({
  select: (_c, o) => o?.head
    ? { eq: () => ({ gte: async () => ({ count, error }) }) }
    : { in: () => ({ order: () => ({ order: () => ({ range: async (a, b) => ({ data: error ? null : rows.slice(a, b + 1), error }) }) }) }) },
  insert: async (r) => { inserted.push(r); return { error: insertError }; }
});

test('faqat to\'g\'ri natija qabul qilinadi', () => {
  expect(O.clean({ topic: 't_rux', score: 7, total: 8 })).toEqual({ topic: 't_rux', score: 7, total: 8 });
  for (const x of [{ topic: 't_rux', score: 9, total: 8 }, { topic: "t'; drop", score: 1, total: 8 }, { topic: 't_rux', score: -1, total: 8 }, { topic: 't_rux', score: 1.5, total: 8 }, { topic: 't_rux', score: 0, total: 0 }, null]) expect(O.clean(x)).toBeNull();
});
test('xulosa: eng yaxshi, oxirgi, urinishlar; eski natija urinish deb sanalmaydi', () => {
  const s = O.summarize([row('t_rux', 3, 8, 'c'), row('t_rux', 8, 8, 'b'), row('t_rux', 5, 8, 'a'), row('t_doska', 5, 8, 'a', true)]);
  expect(s.t_rux).toMatchObject({ best: 8, n: 8, last: 3, tries: 3, done: true, at: 'c' });
  expect(s.t_doska).toMatchObject({ best: 5, tries: 0, done: false });
});
test('1000 dan ko\'p qator ham to\'liq o\'qiladi va o\'quvchilar aralashmaydi', async () => {
  mockTable = fake({ rows: [...Array.from({ length: 1200 }, () => row('t_rux', 4, 8, 'a')), row('t_ot', 8, 8, 'a', false, 's2')] });
  const { by } = await O.forStudents(['s1', 's2']);
  expect(by.get('s1').t_rux.tries).toBe(1200); expect(by.get('s2')).toMatchObject({ t_ot: { best: 8 } }); expect(by.get('s2').t_rux).toBeUndefined();
});
test('jadval hali yo\'q: xato chiqmaydi, telefonda saqlanaveradi', async () => {
  mockTable = fake({ error: { code: 'PGRST205' } });
  expect(await O.forStudent('s1')).toEqual({ ready: false, results: {} });
  expect(await O.save('s1', { topic: 't_rux', score: 5, total: 8 })).toEqual({ ok: true, saved: false });
});
test('saqlash: faqat kerakli ustunlar yoziladi, kunlik chegara bor, takror ko\'chirish xato emas', async () => {
  const inserted = []; mockTable = fake({ inserted });
  expect(await O.save('s1', { topic: 't_rux', score: 5, total: 8, student_id: 'boshqa' })).toEqual({ ok: true, saved: true });
  expect(inserted).toEqual([{ student_id: 's1', topic: 't_rux', score: 5, total: 8, imported: false }]);
  mockTable = fake({ count: 300 }); expect((await O.save('s1', { topic: 't_rux', score: 5, total: 8 })).saved).toBe(false);
  mockTable = fake({ insertError: { code: '23505' } }); expect(await O.save('s1', { topic: 't_rux', score: 5, total: 8, imported: true })).toEqual({ ok: true, saved: true });
});
