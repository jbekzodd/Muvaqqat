// "Xatolarim": o'z partiyasidagi xatodan masala. Tanlash, yordam, izoh, qayta chiqish vaqti va har kimniki o'ziniki.
const mockKv = new Map(); let mockFail = false;
jest.mock('../src/config/database', () => ({ supabase: { from: () => {
  const w = {}; const q = { select: () => q, eq: (k, v) => { w[k] = v; return q; }, contains: () => q, order: () => q, limit: async () => ({ data: [] }),
    maybeSingle: async () => (mockFail ? { error: { message: 'uzildi' } } : { data: mockKv.has(w.key) ? { data: JSON.parse(mockKv.get(w.key)) } : null }),
    upsert: async (r) => { mockKv.set(r.key, JSON.stringify(r.data)); return { error: null }; } }; return q; } } }));
const { Chess } = require('chess.js');
const X = require('../src/services/xatolar');

// Qora 7...Nxd5 dan keyin oq f7 da yutadi; 8-yurishda oq uni ko'rmay O-O yuradi
const sans = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4 Be7 O-O Bxg5'.split(' ');
const rec = (over = {}, id = 'g-1') => { const c = new Chess(); return { gameId: id, at: 1000, source: 'chesscom', names: { w: { name: 'Ali' }, b: { name: 'Vali' } }, plies: sans.map((s, i) => { const m = c.move(s); const u = m.from + m.to;
  return { san: s, uci: u, color: m.color, cls: 'good', best: u, evalBefore: 30, evalAfter: 30, pv: [u], pvR: [], ...(i === 12 ? { cls: 'blunder', best: 'g5f7', evalBefore: 250, evalAfter: -150, pv: ['g5f7', 'e8f7', 'd1f3'], pvR: ['e7g5', 'c1g5', 'd8g5'] } : {}), ...(over[i] || {}) }; }) }; };
const me = { telegram_id: 5, id: 'S1' };
beforeEach(() => { mockKv.clear(); X._reset(); mockFail = false; });

test('faqat o\'z xatosi va o\'rgatadigan xato olinadi', () => {
  expect(X.pick(rec(), 'w').map((x) => [x.m, x.b])).toEqual([['e1g1', 'g5f7']]); expect(X.pick(rec(), 'b')).toEqual([]);
  expect(X.pick(rec({ 12: { cls: 'blunder', best: 'g5f7', evalBefore: -700, evalAfter: -1000 } }), 'w')).toEqual([]); // yutqazib bo'lingan
  expect(X.pick(rec({ 12: { cls: 'blunder', best: 'g5f7', evalBefore: 1000, evalAfter: 500 } }), 'w')).toEqual([]); // baribir yutyapti
  expect(X.pick(rec({ 12: { cls: 'blunder', best: 'g5f7', evalBefore: 250, evalAfter: -150, book: true } }), 'w')).toEqual([]);
});
test('masala: pozitsiya, yordam (javobni aytmaydi) va izoh', async () => {
  expect(await X.fromAnalysis(me, rec(), 'w')).toBe(1); expect(await X.fromAnalysis(me, rec({}, 'g-2'), 'w')).toBe(0); // bir xil joy ikki marta kirmaydi
  const { items } = await X.list(me, null); expect(items).toHaveLength(1); const p = items[0];
  expect(p).toMatchObject({ color: 'w', site: 'chesscom', opponent: 'Vali', playedSan: 'O-O', bestSan: 'Nxf7', prev: ['f8', 'e7'], no: 7 });
  expect(p.hint).toMatch(/ot yuradi/); expect(p.hint).not.toMatch(/f7/); expect(p.why.length).toBeGreaterThan(15);
  expect((await X.list({ telegram_id: 6, id: 'S2' }, null)).items).toEqual([]);
});
test('o\'zi yechsa tugaydi; yecholmasa ertaga, yordam bilan yechsa 3 kundan keyin qaytadi', async () => {
  await X.fromAnalysis(me, rec(), 'w'); const now = Date.parse('2026-12-26T12:00:00Z'); const day = 864e5; const id = 'g-1-12'; const n = async (t) => (await X.list(me, null, t)).items.length;
  expect(await X.result(me, { id, win: false }, now)).toBe(true); expect(await n(now + 36e5)).toBe(0); expect(await n(now + day)).toBe(1);
  await X.result(me, { id, win: true, hinted: true }, now + day); expect(await n(now + 2 * day)).toBe(0); expect(await n(now + 4 * day)).toBe(1);
  await X.result(me, { id, win: true }, now + 4 * day); const l = await X.list(me, null, now + 99 * day); expect([l.items.length, l.waiting, l.won]).toEqual([0, 0, 1]);
  expect(await X.result(me, { id: 'begona', win: true }, now)).toBe(false); expect(await X.result({ telegram_id: 6 }, { id, win: true }, now)).toBe(false);
});
test('telefondan kelgan xato doskada tekshiriladi', async () => {
  const f = X.pick(rec(), 'w')[0]; const it = { ply: 12, fen: f.f, move: 'e1g1', best: 'g5f7', pv: ['g5f7', 'e8f7', 'zz'], pvR: ['e7g5'], before: 250, after: -150, prev: { from: 'f8', to: 'e7' } };
  const add = (x, g = 'live-1') => X.fromPage(me, { game: g, site: 'chesscom', at: '2026-12-25T00:00:00Z', opponent: '<b>Vali</b>', items: x });
  expect(await add([{ ...it, best: 'a1a8' }, { ...it, fen: 'yolg\'on' }, { ...it, after: 240 }, null])).toBe(0); expect(await add([it])).toBe(1); expect(await add([it], 'live-2')).toBe(0);
  expect((await X.list(me, null)).items[0].line).toEqual(['g5f7', 'e8f7']);
});
test('baza javob bermasa, eski ro\'yxat ustidan yozilmaydi; birdan kelgan ikki partiya yo\'qolmaydi', async () => {
  await X.fromAnalysis(me, rec(), 'w'); const old = mockKv.get('t5'); X._reset(); mockFail = true; await expect(X.fromAnalysis(me, rec({ 10: { cls: 'blunder', best: 'd2d3', evalBefore: 100, evalAfter: -200 } }, 'g-3'), 'w')).rejects.toThrow('uzildi'); expect(mockKv.get('t5')).toBe(old);
  mockFail = false; X._reset(); const b = { best: 'd2d3', cls: 'blunder', evalBefore: 100, evalAfter: -200 };
  await Promise.all([X.fromAnalysis(me, rec({ 12: { cls: 'good' }, 10: b }, 'g-4'), 'w'), X.fromAnalysis(me, rec({ 8: { ...b, best: 'g5f3' } }, 'g-5'), 'w')]); expect(JSON.parse(mockKv.get('t5')).items.length).toBe(3);
});
test('eng ko\'pi 40 ta: avval yechilganlari chiqadi', async () => {
  const mk = (i) => { const c = new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'); c.remove('a1'); c.put({ type: 'r', color: 'w' }, 'abcdfgh'[i % 7] + (2 + Math.floor(i / 7))); return { ply: i, fen: c.fen(), before: 400, after: 0 }; };
  for (let i = 0; i < 41; i++) { const x = mk(i); const l = new Chess(x.fen).moves({ verbose: true }); await X.fromPage(me, { game: `o-${i}`, at: new Date(1e12 + i * 1000).toISOString(), items: [{ ...x, move: l[0].from + l[0].to, best: l[1].from + l[1].to }] }); if (i === 5) await X.result(me, { id: 'o-5-5', win: true }); }
  const v = JSON.parse(mockKv.get('t5')); expect(v.items).toHaveLength(40); expect(v.items.some((x) => x.id === 'o-5-5')).toBe(false); expect(v.items.some((x) => x.id === 'o-0-0')).toBe(true);
});
