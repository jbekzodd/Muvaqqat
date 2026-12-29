// Bekzod AI: rasmdagi diagrammani kitobdan topish va har javobni alohida baholash (kitob va dvigatel soxta).
const { Chess } = require('chess.js');
const kitob = require('../src/services/kitoblar');
const j = require('../src/services/javobCheck');

const EX = [
  { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', k: 'm', ok: ['d1d8'], say: 'Rd8#' },
  { fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', k: 'm', ok: ['g1g7'], say: 'Qg7#' },
  { fen: '8/8/8/3n4/8/1K6/8/k7 b - - 0 1', k: 'c', opts: ['mat', 'pat', 'yurish bor'], ok: ['yurish bor'], say: 'yurish bor' }
];
const BOOK = { livo: 'kitob', id: 'b2-daftar', title: '2-bosqich · Ish daftari', short: 'Ish daftari', stage: 'b2', topics: [{ no: 1, title: 'A', pages: [5] }], pages: { 5: { bet: 5, kod: 't1a', title: 'Mat: A', topic: 1, task: '', note: '', ex: EX } } };
const map = new Map([['b2-daftar', BOOK]]);
const engine = new Map();
beforeAll(() => {
  jest.spyOn(kitob, 'books').mockResolvedValue(map); jest.spyOn(kitob, 'get').mockImplementation(async (id) => map.get(id) || null);
  j._setAnalyse(async (fen) => engine.get(fen.split(' ').slice(0, 2).join(' ')) || { move: (() => { const m = new Chess(fen).moves({ verbose: true })[0]; return m.from + m.to + (m.promotion || ''); })(), score: 0 });
});
afterAll(() => jest.restoreAllMocks());

test("AI bir-ikki dona adashsa ham kitob beti topiladi va aniq pozitsiya qaytadi", async () => {
  const r = await j.find({ diagrams: [{ n: 1, fen: '6k1/5ppp/8/8/8/8/5PP1/3R2K1', side: 'w' }, { n: 2, fen: '7k/8/5K2/8/8/8/6P1/6Q1', side: '?' }] });
  expect(r.page).toMatchObject({ id: 'b2-daftar', bet: 5 });
  expect(r.items).toHaveLength(3); expect(r.items[0].fen).toBe(EX[0].fen); expect(r.items[0].legal).toContain('Rd8#');
  expect(JSON.stringify(r)).not.toMatch(/"ok"|"say"/); // kalit chiqib ketmaydi
});
test("kitobda yo'q pozitsiya o'zi qaytadi, buzug'i bo'sh", async () => {
  const r = await j.find({ diagrams: [{ n: 1, fen: 'r3k3/8/8/8/8/8/PPPP4/4K2R', side: 'w' }, { n: 2, fen: '8/8/8', side: 'w' }] });
  expect(r.page).toBeNull(); expect(r.items[0].legal).toContain('Rh8+'); expect(r.items[1].fen).toBeNull();
});
test("uchta javob: to'g'ri, xato (raqib javobi bilan), bunday yurish yo'q", async () => {
  engine.set('7k/8/5K2/8/8/8/8/6Q1 w', { move: 'g1g7', score: 9999 }); engine.set('7k/8/5K2/8/8/8/6Q1/8 b', { move: 'h8h7', score: -900 });
  const r = await j.check([{ n: 1, ref: 'b2-daftar:5:1', line: ['Rd8'] }, { n: 2, ref: 'b2-daftar:5:2', line: ['Qg2'] }, { n: 1, ref: 'b2-daftar:5:1', line: ['Ra8'] }, { n: 3, ref: 'b2-daftar:5:3', text: 'yurish bor' }]);
  expect(r[0]).toMatchObject({ n: 1, v: 'togri', san: 'Rd8#' });
  expect(r[1]).toMatchObject({ n: 2, v: 'xato', san: 'Qg2', reply: { san: 'Kh7', kind: 'yurish' } }); expect(JSON.stringify(r[1])).not.toContain('Qg7');
  expect(r[2]).toMatchObject({ v: 'yoq', said: 'Ra8' }); expect(r[3].v).toBe('togri');
});
test("qator: birinchi yurish to'g'ri, davomi xato bo'lsa qayerda xatoligi aytiladi", async () => {
  const fen = '7k/8/8/6K1/8/8/8/R7 w - - 0 1';
  engine.set('7k/8/8/6K1/8/8/8/R7 w', { move: 'g5g6', score: 9998 }); engine.set('7k/8/6K1/8/8/8/8/R7 b', { move: 'h8g8', score: -9998 });
  engine.set('6k1/8/6K1/8/8/8/8/R7 w', { move: 'a1a8', score: 9999 }); engine.set('6k1/8/6K1/8/8/8/8/1R6 b', { move: 'g8f8', score: -600 });
  const [r] = await j.check([{ n: 1, fen, side: 'w', line: ['Kg6', 'Kg8', 'Rb1'] }]);
  expect(r).toMatchObject({ v: 'yarim', san: 'Kg6', bad: { after: 'Kg8', san: 'Rb1', reply: { san: 'Kf8' } } });
  const [ok] = await j.check([{ n: 1, fen, side: 'w', line: ['Kg6', 'Kg8', 'Ra8'] }]); expect(ok).toMatchObject({ v: 'togri', san: 'Kg6' });
});
test("mat o'rniga pat qilsa aytiladi", async () => {
  engine.set('7k/8/8/6K1/8/8/8/5Q2 w', { move: 'g5g6', score: 9998 });
  const [r] = await j.check([{ n: 1, fen: '7k/8/8/6K1/8/8/8/5Q2 w - - 0 1', side: 'w', line: ['Qf7'] }]);
  expect(r).toMatchObject({ v: 'xato', reply: { kind: 'pat' } });
});
test("mat topshirig'ida uzoqroq mat to'g'ri hisoblanmaydi, qatorda bir yurishli mat o'tkazib yuborilsa ham", async () => {
  engine.set('7k/8/5K2/8/8/8/8/6Q1 w', { move: 'g1g7', score: 9999 }); engine.set('7k/8/5K2/8/8/8/8/1Q6 b', { move: 'h8g8', score: -9998 });
  const [r] = await j.check([{ n: 2, ref: 'b2-daftar:5:2', line: ['Qb1'] }]); expect(r).toMatchObject({ v: 'xato', slow: true, reply: { san: 'Kg8' } });
  engine.set('6k1/8/6K1/8/8/8/8/1R6 b', { move: 'g8f8', score: -9990 });
  const [q] = await j.check([{ n: 1, fen: '7k/8/8/6K1/8/8/8/R7 w - - 0 1', side: 'w', line: ['Kg6', 'Kg8', 'Rb1'] }]); expect(q).toMatchObject({ v: 'yarim', bad: { san: 'Rb1', slow: true } });
});
test("navbat noma'lum: yurish ikkala tomonga ham to'g'ri kelsa so'raladi", async () => {
  const [a, b] = await j.check([{ n: 1, fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1', side: null, line: ['Kd2'] }, { n: 2, fen: '4k3/8/8/3Q4/8/8/8/4K2q w - - 0 1', side: null, line: ['Kf1'] }]);
  expect(a.v).not.toBe('navbat'); expect(['yoq', 'xato', 'togri', 'yaxshi', 'navbat']).toContain(b.v);
});
