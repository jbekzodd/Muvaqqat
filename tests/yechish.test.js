// Darsda yechish: har o'quvchi o'z tezligida, ustoz jonli ko'radi, keyingi darsda qolgan joyidan; 1-bosqich mashq turlari
const fs = require('fs'); const os = require('os'); const path = require('path');
const mockKv = new Map(); let mockFail = false;
jest.mock('../src/config/database', () => ({ supabase: { from: () => {
  const f = {}; const q = { select: () => q, eq: (k, v) => { f[k] = v; return q; }, in: async (k, list) => ({ data: list.filter((x) => mockKv.has(`${f.ns}/${x}`)).map((x) => ({ key: x, data: mockKv.get(`${f.ns}/${x}`) })), error: null }),
    upsert: async (r) => { if (mockFail) return { error: { message: 'uzildi' } }; mockKv.set(`${r.ns}/${r.key}`, JSON.parse(JSON.stringify(r.data))); return { error: null }; } };
  return q;
} } }));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'yech-')); process.env.LIVO_KITOB_DIR = DIR;
const ALL = { fen: '8/8/8/8/8/8/8/R7 w - - 0 1', k: 'k', ok: ['a2', 'b1'], say: 'a2, b1' };
const WAY = { fen: '8/8/8/8/8/8/8/R7 w - - 0 1', k: 'p', from: 'a1', star: ['h8'], ok: ['a8 h8'], say: 'a1–a8–h8' };
const REK = { fen: '8/8/8/3q4/8/8/8/3R4 w - - 0 1', k: 'm', ok: ['d1d5'], say: 'd5', turn: 'w' };
const YOZ = { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', k: 'c', opts: ['♖a8', '♖a8+', '♖a8#'], ok: ['♖a8#'], say: '♖a8#', arrow: 'a1a8' };
const page = (bet, ex) => ({ bet, kod: `t${bet}`, title: 'Bet', task: '1–6: birinchisi. 7–12: ikkinchisi.', note: '', ex });
const kitob = (id, topics, pages) => ({ livo: 'kitob', id, title: id, short: 'Ish daftari', stage: id.slice(0, 2), about: '', topics, pages });
fs.writeFileSync(path.join(DIR, 'a.json'), JSON.stringify(kitob('b4-daftar', [{ no: 1, title: 'X', pages: [4] }], { 4: page(4, [REK]) })));
fs.writeFileSync(path.join(DIR, 'b.json'), JSON.stringify(kitob('b1-daftar', [{ no: 1, title: 'Rux', pages: [6, 7] }, { no: 2, title: 'Ot', pages: [12] }, { no: 17, title: 'Nazorat', pages: [10] }], { 6: page(6, [ALL, WAY]), 7: page(7, [REK, YOZ]), 10: page(10, [REK]), 12: page(12, [REK]) })));
const K = require('../src/services/kitoblar'); const B = require('../src/class/bet'); const S = require('../src/class/study'); const Q = require('../src/class/quiz');
const room = () => ({ people: new Map([['host', { pid: 'host', name: 'U' }], ['s:1', { pid: 's:1', name: 'Ali' }], ['s:2', { pid: 's:2', name: 'Vali' }]]), bet: null });
beforeEach(() => { mockKv.clear(); mockFail = false; K._reset(); });

test('bosqichlar tartibda, nazorat kitobdagi o\'z joyida, keyingi mavzu shu tartib bilan', async () => {
  const v = await K.overview('g'); expect(v.books.map((b) => [b.id, b.stage])).toEqual([['b1-daftar', 1], ['b4-daftar', 4]]);
  expect(v.books[0].topics.map((t) => t.no)).toEqual([1, 17, 2]);
  await K.passed('g', { id: 'b1-daftar', no: 1, members: [] }); expect((await K.overview('g')).books[0].next).toBe(17);
  await K.passed('g', { id: 'b1-daftar', no: 17, members: [] }); expect((await K.overview('g')).books[0].next).toBe(2);
});
test('1-bosqich turlari: hamma katak, yo\'l, shohsiz taxta, belgili yozuv', () => {
  expect(K.judge(ALL, { text: 'b1 a2' })).toBe(true); expect(K.judge(ALL, { text: '2 ta' })).toBe(true);
  for (const t of ['a2', 'a2 b1 c1', '3', '', 'a1 b1']) expect(K.judge(ALL, { text: t })).toBe(false);
  expect(K.judge(WAY, { text: 'a8 h8' })).toBe(true); expect(K.judge(WAY, { text: 'a1–a8–h8' })).toBe(true); expect(K.judge(WAY, { text: 'h8 a8' })).toBe(false); expect(K.judge(WAY, { text: 'h1 h8' })).toBe(false);
  expect(K.judge(REK, { uci: 'd1d5' })).toBe(true); expect(K.judge(REK, { uci: 'd1d4' })).toBe(false);
  expect(YOZ.opts.map((t) => K.judge(YOZ, { text: t }))).toEqual([false, false, true]);
});
test('studiyada ham shu turlar ishlaydi', async () => {
  const st = K.topicStudy(await K.get('b1-daftar'), 1); const list = S.readChapters(st); expect(list).toHaveLength(4);
  expect(list.map((c) => S.askOf(c))).toEqual(['mark', 'move', 'move', 'choice']); expect(st.chapters[0].task).toBe('Birinchisi.');
  const c = list[1]; const task = { fen: c.root.fen, solution: c.answer.moves, also: [], solo: c.solo, quiz: Q.setup({ ask: 'move' }) };
  expect(Q.judge(task, { moves: [{ uci: 'a1h1' }, { uci: 'h1h8' }] })).toBe('correct'); expect(Q.judge(task, { moves: [{ uci: 'a1h1' }] })).toBe('wrong');
});
test('har kim o\'z tezligida; ustozga jonli hisob; keyingi darsda qolgan joyidan', async () => {
  const r = room(); await B.start(r, { book: 'b1-daftar', no: 1 }); expect(r.bet).toMatchObject({ total: 4, stage: 1 });
  const p = await B.page(r, 's:1', ''); expect(p.id).toBe('b1-daftar:6'); expect(JSON.stringify(p)).not.toMatch(/say|a2, b1|a8 h8/);
  expect(await B.answer(r, 's:1', { p: p.id, i: 0, a: 'a2 b1' })).toMatchObject({ ok: true, done: true, n: 1 });
  expect(await B.answer(r, 's:1', { p: p.id, i: 1, a: 'a8 h8' })).toMatchObject({ ok: true, n: 2 });
  expect(await B.answer(r, 's:2', { p: p.id, i: 0, a: 'a2' })).toMatchObject({ ok: false, done: false, tries: 1, say: null });
  await B.answer(r, 's:2', { p: p.id, i: 0, a: 'a3' }); expect((await B.answer(r, 's:2', { p: p.id, i: 0, a: 'a4' })).say).toBe('a2, b1');
  expect(B.staffView(r).rows).toMatchObject([{ name: 'Ali', n: 2, total: 4, cur: { i: 2 } }, { name: 'Vali', n: 0, miss: 3, cur: { i: 1 } }]); expect(B.studentView(r)).not.toHaveProperty('rows');
  expect((await B.page(r, 's:1', '')).id).toBe('b1-daftar:7'); // birinchi bet tugadi: keyingisi
  expect(B.look(r, 's:1', { p: 'b1-daftar:7', i: 1 })).toBe(true); expect(B.look(r, 's:1', { p: 'yoq', i: 1 })).toBe(false);
  expect(B.stop(r)).toBe(true); await expect(B.page(r, 's:1', '')).rejects.toThrow('yopdi');
  K._reset(); const z = room(); await B.start(z, { book: 'b1-daftar', no: 1 }); expect(B.staffView(z).rows.map((x) => x.n)).toEqual([2, 0]); expect((await B.page(z, 's:1', '')).id).toBe('b1-daftar:7');
  // keyingi xato urinish oldingi to'g'risini buzmaydi; uyga vazifa ham shu yozuvdan davom etadi
  await B.answer(z, 's:1', { p: 'b1-daftar:6', i: 0, a: 'h8' }); const v = await K.pageView('b1-daftar', 6, '1'); expect(v.ex.map((x) => x.ok)).toEqual([true, true]);
  await K.grade('2', 'b1-daftar', 6, [{ text: 'a2 b1' }, null]); expect((await K.stateOf(['2'], ['b1-daftar:6']))['2']['b1-daftar:6']).toMatchObject({ ok: [true, false], t: [3, 0] });
});
test('noto\'g\'ri so\'rovlar, tayyorgarlik va saqlanmay qolgan javob', async () => {
  await expect(B.start({ ...room(), prep: true }, { book: 'b1-daftar', no: 1 })).rejects.toThrow('jonli darsda'); await expect(B.start(room(), { book: 'yoq', no: 1 })).rejects.toThrow('topilmadi');
  const r = room(); await B.start(r, { book: 'b1-daftar', no: 1, pages: ['b1-daftar:7', 'yoq:1'] }); expect(r.bet.total).toBe(2);
  for (const m of [{ p: 'b1-daftar:6', i: 0, a: 'a2' }, { p: 'b1-daftar:7', i: 9, a: 'a2' }, { p: 'b1-daftar:7', i: 0, a: '' }, { p: 'b1-daftar:7', i: 0, a: 5 }]) await expect(B.answer(r, 's:1', m)).rejects.toThrow("noto'g'ri");
  await expect(B.answer(r, 's:9', { p: 'b1-daftar:7', i: 0, a: 'd1d5' })).rejects.toThrow('darsga kiring');
  mockFail = true; await expect(B.answer(r, 's:1', { p: 'b1-daftar:7', i: 0, a: 'd1d5' })).rejects.toThrow('Saqlanmadi'); mockFail = false; expect(B.staffView(r).rows[0].n).toBe(0);
});
