// LIVO kitoblari: mavzu -> studiya, guruh yo'li, uyga vazifa ruxsati, javobni tekshirish, QR va rasm natijasi
const fs = require('fs'); const os = require('os'); const path = require('path');
const mockKv = new Map(); let mockFail = false;
jest.mock('../src/config/database', () => ({ supabase: { from: () => {
  const f = {}; const q = { select: () => q, eq: (k, v) => { f[k] = v; return q; }, in: async (k, list) => ({ data: list.filter((x) => mockKv.has(`${f.ns}/${x}`)).map((x) => ({ key: x, data: mockKv.get(`${f.ns}/${x}`) })), error: null }),
    upsert: async (r) => { if (mockFail) return { error: { message: 'uzildi' } }; mockKv.set(`${r.ns}/${r.key}`, JSON.parse(JSON.stringify(r.data))); return { error: null }; } };
  return q;
} } }));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kitob-')); process.env.LIVO_KITOB_DIR = DIR;
const M1 = { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', k: 'm', ok: ['a1a8'], say: '♖a8#', turn: 'w' };
const PR = { fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', k: 'm', ok: ['e7e8q'], say: 'e8♕', turn: 'w' };
const KV = { fen: '8/8/8/2P4k/8/8/8/7K w - - 0 1', k: 'c', opts: ['Ha', "Yo'q"], ok: ["Yo'q"], say: "Yo'q" };
const DB = { fen: '4k3/8/8/8/8/8/1N3N2/4K3 w - - 0 1', k: 'm', ok: ['b2d3'], say: '♘d3', turn: 'w' };
const kitob = (id, short, topics) => ({ livo: 'kitob', id, title: short, short, stage: 'b2', about: '', topics, pages: { 4: { bet: 4, kod: 'p1', title: 'Bir', topic: 1, task: 'Mat qo\'ying. Yurishni belgilar bilan yozing. Qora doiracha bo\'lsa, qora yuradi.', note: 'N', ex: [M1, PR, KV, DB] }, 5: { bet: 5, title: 'Ikki', topic: 2, task: 'T.', note: 'N', ex: [M1] } } });
const T = [{ no: 1, title: 'Bir yurishda mat', pages: [4], intro: [{ title: 'Bir yurishda mat', group: 'Tushuntirish', note: 'Matn', fen: M1.fen, moves: ['Ra8#'], say: 'Mat' }] }, { no: 2, title: 'Ikki', pages: [5] }];
fs.writeFileSync(path.join(DIR, 'a.json'), JSON.stringify(kitob('b2-plus', 'Plus', T))); fs.writeFileSync(path.join(DIR, 'b.json'), JSON.stringify(kitob('b2-qoshimcha', "Qo'shimcha", [T[0]]))); fs.writeFileSync(path.join(DIR, 'c.json'), '{"livo":1}');
const K = require('../src/services/kitoblar'); const S = require('../src/class/study'); const B = require('../src/bot/betHomework');
beforeEach(() => { mockKv.clear(); mockFail = false; K._reset(); });

test('mavzu studiyaga aylanadi: tushuntirish, keyin har mashq bob; javob o\'quvchiga ketmaydi', async () => {
  const b = await K.get('b2-plus'); const st = K.topicStudy(b, 1);
  expect(S.readChapters(st)).toHaveLength(5); expect(st.chapters[0]).toMatchObject({ group: 'Tushuntirish', kids: [{ uci: 'a1a8', comment: 'Mat' }] });
  expect(st.chapters[1]).toMatchObject({ title: '1', task: "Oq yuradi. Mat qo'ying.", answer: { moves: ['a1a8'] } }); expect(st.chapters[3]).toMatchObject({ choices: ['Ha', "Yo'q"], answer: { keys: ["Yo'q"] } });
  const room = { study: S.create() }; S.replace(room, 'host', { ...st, source: 'book' }); expect(room.study.topic).toBe('b2-plus:1'); expect(S.dump(room).topic).toBe('b2-plus:1');
  S.goto(room, 'host', { ch: room.study.chapters[2].id }); expect(JSON.stringify(S.view(room, false))).not.toMatch(/a1a8|a8#/);
  expect(() => K.topicStudy(b, 9)).toThrow('topilmadi');
});
test('guruh yo\'li: ochildi, o\'tildi, keyingi mavzu, bekor qilish; boshqa guruhga ta\'sir qilmaydi', async () => {
  const p = async () => (await K.overview('g1')).books.find((x) => x.id === 'b2-plus');
  expect((await p()).next).toBe(1); await K.opened('g1', 'b2-plus', 1); expect((await p()).topics[0].o).toBeTruthy(); expect((await p()).next).toBe(1);
  expect((await p()).topics[0].all.map((x) => [x.id, x.own])).toEqual([['b2-plus:4', true], ['b2-qoshimcha:4', false]]);
  expect(await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4', 'b2-plus:99', 'yoq:1'], students: ['s1', 'begona'], members: ['s1', 's2'] })).toEqual([{ id: 's1', pages: ['b2-plus:4'] }]);
  expect((await p()).next).toBe(2); expect((await K.overview('g2')).books.find((x) => x.id === 'b2-plus').next).toBe(1);
  // qayta saqlash: faqat yangi o'quvchiga xabar
  expect(await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4'], students: ['s1', 's2'], members: ['s1', 's2'] })).toEqual([{ id: 's2', pages: ['b2-plus:4'] }]);
  expect(await K.openTopics(['g1'])).toEqual(['t2_1']);
  await K.undo('g1', 'b2-plus', 1); expect((await p()).topics[0].d).toBeNull(); expect(await K.homeworkOf('s1', ['g1'])).toEqual([]);
  await expect(K.opened('g1', 'b2-plus', 7)).rejects.toThrow('topilmadi');
});
test("Qo'shimcha kitobi Plus'dan oldin turadi (Plus qiyinroq)", async () => {
  expect((await K.overview('g1')).books.map((x) => x.short)).toEqual(["Qo'shimcha", 'Plus']);
});
test('bet faqat belgilangan o\'quvchiga ochiq; yozuv saqlanmasa xato aytiladi', async () => {
  await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4'], students: ['s1'], members: ['s1', 's2'] });
  expect(await K.homeworkOf('s1', ['g1'])).toMatchObject([{ id: 'b2-plus', bet: 4, n: 4, best: null, done: false }]); expect(await K.homeworkOf('s2', ['g1'])).toEqual([]); expect(await K.homeworkOf('s1', ['g2'])).toEqual([]); expect(await K.homeworkOf('s1', [])).toEqual([]);
  mockFail = true; await expect(K.opened('g1', 'b2-plus', 2)).rejects.toThrow('Saqlanmadi'); mockFail = false; expect((await K.overview('g1')).books.find((x) => x.id === 'b2-plus').topics[1].o).toBeNull();
});
test('sahifada javob yo\'q; tekshirish, qayta urinish, uchinchi urinishdan keyin javob', async () => {
  const v = await K.pageView('b2-plus', 4, 's1'); expect(JSON.stringify(v)).not.toMatch(/a1a8|a8#|say/); expect(v.task).toBe("Mat qo'ying.");
  let r = await K.grade('s1', 'b2-plus', 4, [{ uci: 'a1a8' }, { uci: 'e7e8n' }, { text: 'Ha' }, null]); expect(r).toMatchObject({ n: 1, total: 4, tries: 1, full: false, say: null, left: 2 });
  r = await K.grade('s1', 'b2-plus', 4, [null, { uci: 'e7e8q' }, { text: "Yo'q" }, null]); expect(r).toMatchObject({ n: 3, tries: 2, ok: [true, true, true, false], say: null }); // oldingi to'g'risi saqlanadi
  r = await K.grade('s1', 'b2-plus', 4, [null, null, null, { uci: 'f2d3' }]); expect(r.n).toBe(3); expect(r.say[3]).toBe('♘d3');
  for (let k = 0; k < 4; k++) r = await K.grade('s9', 'b2-plus', 4, [{ uci: 'a1a7' }]); expect(r.say).toBeNull(); // javob bermasdan ochib bo'lmaydi
  expect((await K.pageView('b2-plus', 4, 's1')).ex[3]).toMatchObject({ ok: false, a: 'f2d3', say: '♘d3' });
  await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4'], students: ['s1'], members: ['s1'] });
  expect(await K.results('g1', 'b2-plus', 1, [{ id: 's1', name: 'Ali' }, { id: 's2', name: 'Vali' }])).toMatchObject({ pages: [{ name: 'Plus 4-bet', n: 4 }], rows: [{ name: 'Ali', r: [{ n: 3, tries: 3, bad: [4] }] }] });
  // bo'sh yuborish urinish hisoblanmaydi
  await K.grade('s3', 'b2-plus', 4, []); expect((await K.pageView('b2-plus', 4, 's3')).tries).toBe(0);
});
test('qo\'lda yozilgan javoblar o\'qiladi: belgi, o\'zbekcha va inglizcha harf, izohlar', () => {
  for (const a of [{ text: '♖a8#' }, { text: 'Ra8' }, { text: '1. Ra8+' }, { text: 'R a8', role: 'rux', to: 'a8' }, { text: 'rux a8', role: 'rux', to: 'a8' }]) expect(K.judge(M1, a)).toBe(true);
  for (const a of [{ text: 'Ra7' }, { text: '' }, null, { text: 'zzz' }, { role: 'fil', to: 'a8' }, { uci: 'a1a9' }]) expect(K.judge(M1, a)).toBe(false);
  expect(K.judge(PR, { text: 'e8♕' })).toBe(true); expect(K.judge(PR, { uci: 'e7e8' })).toBe(true); expect(K.judge(KV, { text: 'yoq' })).toBe(true); expect(K.judge(KV, { text: 'Ha' })).toBe(false);
  expect(K.judge(DB, { text: 'Od3', role: 'ot', to: 'd3' })).toBe(true); expect(K.judge(DB, { text: 'Nfd3' })).toBe(false);
});
test('boshqa mashq turlari: katak, son, tahdid va himoya', () => {
  const S1 = { fen: DB.fen, k: 's', ok: ['b2'] }; expect(K.judge(S1, { text: '♘b2' })).toBe(true); expect(K.judge(S1, { text: 'b3' })).toBe(false);
  const N1 = { fen: DB.fen, k: 'c', opts: ['0', '1'], ok: ['1'] }; expect(K.judge(N1, { text: '1 ta: f3' })).toBe(true); expect(K.judge(N1, { text: '1' })).toBe(true); expect(K.judge(N1, { text: '0' })).toBe(false);
  const V = { fen: DB.fen, k: 'c', opts: ['♕xg4+', '♕g4'], ok: ['♕xg4+'] }; expect(K.judge(V, { text: 'Qxg4' })).toBe(true); expect(K.judge(V, { text: 'Qg3' })).toBe(false);
  const H = { fen: DB.fen, at: M1.fen, k: 't', ok: ['a1a8'] }; expect(K.judge(H, { uci: 'a1a8' })).toBe(true); expect(K.judge(H, { text: '♖a8#' })).toBe(true); expect(K.judge(H, { uci: 'a1a7' })).toBe(false);
  const W = { ...M1, two: 1 }; expect(K.judge(W, { text: '♕xg7#; ♖a8' })).toBe(true); expect(K.judge(W, { text: 'Ra8; Kf2' })).toBe(false);
});
test('QR havolasi va rasm natijasi xabari', async () => {
  expect(await K.resolve('hw_m2_plus_p1')).toEqual({ id: 'b2-plus', bet: 4 }); expect(await K.resolve('bet_b2-plus_4')).toEqual({ id: 'b2-plus', bet: 4 }); expect(await K.resolve('hw_m2_plus_zz')).toEqual({ id: 'b2-plus', bet: 0 }); expect(await K.resolve('hw_m2_yoq_p1')).toBeNull();
  expect(K.readPayload(K.payload('b2-plus', 12))).toEqual({ id: 'b2-plus', bet: 12 }); expect(K.readPayload('bet_../x_1')).toBeNull(); expect(K.payload('b2-qoshimcha', 27)).toMatch(/^[\w-]{1,64}$/);
  const g = B.parse('Mana: [{"n":1,"text":"♖a8"},{"n":2,"unsure":true},{"n":3,"empty":true},{"n":9,"text":"e4"}]', 4); expect(g.unsure).toEqual([2]); expect(g.out[0].text).toBe('♖a8'); expect(g.out[2]).toBeNull();
  expect(B.parse('salom', 4)).toBeNull(); expect(B.parse('[]', 4)).toBeNull();
  const t = B.report({ short: 'Plus' }, { bet: 4 }, { ok: [true, false, false, false], now: [true, false, false, false], ans: ['a1a8', null, null, 'f2d3'], n: 1, total: 4, full: false, say: null, left: 2 }, [2]);
  expect(t).toMatch(/1 \/ 4/); expect(t).toMatch(/1 ✅ {3}2 ❔ {3}3 ➖ {3}4 ❌/); expect(t).not.toMatch(/d3|a8/);
});

test('kitobning yangi nashri: eskisi ro\'yxatda ko\'rinmaydi, lekin undagi uy vazifa va QR ishlayveradi', async () => {
  await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4'], students: ['s1'], members: ['s1'] });
  const f = path.join(DIR, 'yangi.json'); const y = kitob('b2n-plus', 'Plus', [{ no: 2, title: 'Yangi mavzu', pages: [4, 5], org: [12] }]); y.replaces = 'b2-plus'; y.pages[4].kod = 'r2a'; y.pages[4].topic = 2;
  fs.writeFileSync(f, JSON.stringify(y));
  try {
    K._reset(); expect((await K.overview('g1')).books.map((b) => b.id)).toEqual(['b2-qoshimcha', 'b2n-plus']);
    expect(await K.homeworkOf('s1', ['g1'])).toMatchObject([{ id: 'b2-plus', bet: 4 }]);
    expect(await K.resolve('hw_m2_plus_p1')).toEqual({ id: 'b2-plus', bet: 4 }); expect(await K.resolve('hw_m2_plus_r2a')).toEqual({ id: 'b2n-plus', bet: 4 }); expect(await K.resolve('hw_m2_plus_yoq')).toEqual({ id: 'b2-plus', bet: 0 });
    await K.opened('g2', 'b2n-plus', 2); expect(await K.openTopics(['g2'])).toEqual(['t2_12']); expect((await K.overview('g2')).books[1].next).toBe(2);
  } finally { fs.unlinkSync(f); K._reset(); }
});
