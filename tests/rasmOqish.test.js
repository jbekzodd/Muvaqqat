// O'quvchi javobini taxtaga chizib yoki xunuk yozib ko'rsatsa: qaysi yurish ekani topiladi, noaniq bo'lsa "xato" deyilmaydi
Object.assign(process.env, { SUPABASE_URL: 'http://x', SUPABASE_KEY: 'k', BOT_TOKEN: '1:x' });
const O = require('../src/services/rasmOqish'); const B = require('../src/bot/betHomework'); const kitob = require('../src/services/kitoblar'); const J = require('../src/services/javobCheck');
const S = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1'; const X = { k: 'm', fen: S, ok: ['f3g5'], say: 'Ng5' };
const st = (dan, ga, raqam = 0) => ({ shakl: 'strelka', dan, ga, raqam }); const d = (ga) => ({ shakl: 'doira', dan: '', ga, raqam: 0 });
const read = (yozilgan, chizma = [], o = {}, x = X) => O.read(x, x.fen, { yozilgan, chizma, ...o });

test('xunuk va har xil yozuv: ot, O, о, f3-g5, belgi, kirill, Sh, Fl, 0-0', () => {
  for (const t of ['Ot g5', 'Og5', 'O g5', 'О g5', '♘g5', 'f3-g5', 'f3 g5', '1. Ng5', 'Ng5!', 'конь g5', 'ot  g 5']) expect([t, read(t)?.line, read(t)?.sure]).toEqual([t, ['f3g5'], true]);
  expect(read('0-0').line).toEqual(['e1g1']); expect(read('Sh-e2').line).toEqual(['e1e2']); expect(read('Fl d5').line).toEqual(['c4d5']); expect(read('Fe2').line).toEqual(['d1e2']);
  expect(read('1. Og5 d5 2. exd5').line).toEqual(['f3g5', 'd7d5', 'e4d5']); expect(read('g5')).toMatchObject({ line: ['f3g5'], sure: false }); expect(read('salom')).toBeNull(); expect(read('')).toBeNull();
});
test('strelka: aniq, uchi yoki dumi qo\'shni katakda, teskari, raqamli', () => {
  expect(read('', [st('f3', 'g5')])).toMatchObject({ how: 'chizma', line: ['f3g5'], sure: true });
  expect(read('', [st('g3', 'g5')])).toMatchObject({ line: ['f3g5'], sure: false }); expect(read('', [st('g5', 'f3')])).toMatchObject({ line: ['f3g5'], sure: false });
  expect(read('', [st('d7', 'd5', 2), st('f3', 'g5', 1), st('e4', 'd5', 3)]).line).toEqual(['f3g5', 'd7d5', 'e4d5']);
  expect(read('', [st('d2', 'd4'), st('f3', 'g5')])).toMatchObject({ line: ['d2d4'], alts: [['f3g5']], sure: false });
  expect(read('', [st('f3', 'g5')], { ishonch: 0.3 }).sure).toBe(false); expect(read('', [st('a8', 'h1')])).toBeNull();
});
test('doira va belgilar; bosma strelka javob emas; yozuv bilan chizma bir xil bo\'lsa aniq', () => {
  expect(read('', [d('f3'), d('g5')])).toMatchObject({ line: ['f3g5'], sure: true }); expect(read('', [d('g5')])).toMatchObject({ line: ['f3g5'], sure: false });
  expect(read('', [st('f8', 'c5'), st('f3', 'g5')], {}, { ...X, last: 'f8c5' })).toMatchObject({ line: ['f3g5'], alts: [], sure: true }); expect(read('', [st('f8', 'c5')], {}, { ...X, last: 'f8c5' })).toBeNull();
  expect(read('g5', [st('f3', 'g5')])).toMatchObject({ line: ['f3g5'], sure: true }); expect(read('d4', [st('f3', 'g5')])).toMatchObject({ line: ['d2d4'], alts: [['f3g5']], sure: false });
  const K = { k: 'k', fen: '8/8/8/8/8/8/8/R7 w - - 0 1', ok: ['a2', 'b1'] }; expect(kitob.judge(K, { text: read('', [d('b1'), d('a2')], {}, K).text })).toBe(true);
  const P = { k: 'p', fen: K.fen, from: 'a1', ok: ['a8 h8'], star: ['h8'] }; expect(kitob.judge(P, { text: read('', [st('a8', 'h8', 2), st('a1', 'a8', 1)], {}, P).text })).toBe(true);
  expect(O.read(X, S, { chizma: [st('c6', 'b4')] }, { flip: true })).toMatchObject({ line: ['f3g5'], sure: true }); // taxta teskari o'qilgan
});
test('LIVO boti: chizilgan javob to\'g\'ri, noaniq xato "o\'qiy olmadim", aniq xato "xato"', () => {
  const p = { ex: Array(6).fill(X) }; const js = JSON.stringify([{ n: 1, text: '', chizma: [st('f3', 'g5')] }, { n: 2, text: '', chizma: [st('d2', 'd4')], ishonch: 0.9 }, { n: 3, text: 'd4', chizma: [st('f3', 'g5')] }, { n: 4, text: 'd4', ishonch: 0.3 }, { n: 5, text: 'Ot g5' }, { n: 6, empty: true }]);
  const r = B.settle(p, B.parse(js, 6)); expect(r.out.map((a) => !!a && kitob.judge(X, a))).toEqual([true, false, true, false, true, false]); expect(r.unsure).toEqual([4]); expect(r.out[1]).toEqual({ uci: 'd2d4' }); expect(r.out[5]).toBeNull();
});
test('sayt: bir nechta o\'qishdan biri to\'g\'ri bo\'lsa, shu olinadi; kalit chiqmaydi', async () => {
  const map = new Map([['b1-x', { id: 'b1-x', title: 'x', topics: [], pages: { 4: { bet: 4, title: 'x', ex: [X, { k: 'm', fen: '8/8/8/3q4/8/8/8/3R4 w - - 0 1', ok: ['d1d5'], say: 'd5' }] } } }]]);
  jest.spyOn(kitob, 'books').mockResolvedValue(map); jest.spyOn(kitob, 'get').mockImplementation(async (id) => map.get(id) || null); J._setAnalyse(async () => null);
  const f = await J.find({ diagrams: [{ n: 1, fen: S, chizma: [st('d2', 'd4'), st('f3', 'g5')] }, { n: 2, fen: '8/8/8/3q4/8/8/8/3R4' }] }); expect(f.items[0].oq).toMatchObject({ line: ['d4'], alts: [['Ng5']], sure: false }); expect(f.items[1].oq).toBeNull(); expect(f.items[1].legal).toContain('Rxd5'); expect(JSON.stringify(f)).not.toMatch(/"ok"|"say"/);
  const [a, b, c] = await J.check([{ n: 1, ref: 'b1-x:4:1', line: ['d4'], alts: [['Ng5']] }, { n: 2, ref: 'b1-x:4:2', line: ['Rxd5'] }, { n: 3, ref: 'b1-x:4:2', line: ['Rd4'] }]); expect(a).toMatchObject({ v: 'togri', san: 'Ng5' }); expect(b.v).toBe('togri'); expect(c.v).toBe('xato');
  expect((await J.reread([{ n: '1', ref: 'b1-x:4:1', yozilgan: 'O g5' }]))[0].oq.line).toEqual(['Ng5']); jest.restoreAllMocks();
});
