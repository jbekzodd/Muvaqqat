// Tangalar: miqdor, kunlik chegara, ikki marta berilmasligi, masalalar sanog'i, davomat, uy vazifa va mavzu, sinov akkauntlari
const mockDb = { students: [], coin_log: [], reminder_log: [], play_kv: [], groups: [] }; let mockId = 0;
jest.mock('../src/config/database', () => {
  const from = (t) => {
    const F = []; let op = 'get'; let val = null; let one = false; let rng = null; let cap = Infinity;
    const run = async () => {
      await null; const T = mockDb[t]; const hit = () => T.filter((r) => F.every((f) => f(r)));
      if (op === 'insert') { for (const v of [].concat(val)) { if (t === 'reminder_log' && T.some((r) => r.key === v.key)) return { error: { code: '23505', message: 'bor' } }; T.push({ id: ++mockId, created_at: new Date().toISOString(), ...v }); } return { error: null }; }
      if (op === 'upsert') { const old = T.find((r) => r.ns === val.ns && r.key === val.key); if (old) Object.assign(old, JSON.parse(JSON.stringify(val))); else T.push(JSON.parse(JSON.stringify(val))); return { error: null }; }
      let data = hit(); if (op === 'update') data.forEach((r) => Object.assign(r, val)); if (op === 'delete') mockDb[t] = T.filter((r) => !data.includes(r));
      if (rng) data = data.slice(rng[0], rng[1] + 1); data = data.slice(0, cap).map((r) => ({ ...r })); return { data: one ? data[0] || null : data, error: null };
    };
    const q = { select: () => q, order: () => q, eq: (k, v) => { F.push((r) => String(r[k]) === String(v)); return q; }, in: (k, l) => { F.push((r) => l.map(String).includes(String(r[k]))); return q; }, gte: (k, v) => { F.push((r) => r[k] >= v); return q; },
      range: (a, b) => { rng = [a, b]; return q; }, limit: (n) => { cap = n; return q; }, insert: (v) => { op = 'insert'; val = v; return q; }, upsert: (v) => { op = 'upsert'; val = v; return q; }, update: (v) => { op = 'update'; val = v; return q; }, delete: () => { op = 'delete'; return q; },
      maybeSingle: () => { one = true; return run(); }, single: () => { one = true; return run(); }, then: (a, b) => run().then(a, b) };
    return q;
  };
  return { supabase: { from } };
});
const fs = require('fs'); const os = require('os'); const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tanga-')); process.env.LIVO_KITOB_DIR = DIR;
const EX = Array.from({ length: 4 }, () => ({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', k: 'm', ok: ['a1a8'], say: '♖a8#', turn: 'w' }));
const pg = (bet) => ({ bet, title: 'Mat', task: "Mat qo'ying.", ex: EX });
fs.writeFileSync(path.join(DIR, 'a.json'), JSON.stringify({ livo: 'kitob', id: 'b2-plus', title: 'Plus', short: 'Plus', stage: 'b2', topics: [{ no: 1, title: 'Mat', pages: [4, 5], intro: [] }, { no: 2, title: 'Yutish', pages: [6], intro: [] }], pages: { 4: pg(4), 5: pg(5), 6: pg(6) } }));
let mockGroups = [{ id: 'g1', name: 'Boshlangich' }];
jest.mock('../src/services/groups', () => ({ groupsOfStudent: async () => mockGroups }));
const T = require('../src/services/tanga'); const K = require('../src/services/kitoblar');
const coins = (id = 's1') => mockDb.students.find((s) => s.id === id).coins; const G = { id: 'g1', name: 'Boshlangich' };
beforeEach(() => { for (const k of Object.keys(mockDb)) mockDb[k] = []; mockDb.students = [{ id: 's1', name: 'Ali', coins: 0 }, { id: 's2', name: 'Vali', coins: 5 }, { id: 'jb', name: 'JB', coins: 0 }, { id: 'bj', name: 'Bekzod Jovliyev', coins: 0 }]; K._reset(); });
const R = { uci: 'a1a8' }; const X = { uci: 'a1a7' };

test('dars: bir kunga bir marta; "kelmadi"ga tuzatilsa qaytadi; kechikkanga ham beriladi', async () => {
  expect(await T.attendance(G, '2026-12-29', { s1: 'present', s2: 'late', jb: 'absent' })).toBe(2); expect([coins(), coins('s2')]).toEqual([1, 6]);
  expect(await T.attendance(G, '2026-12-29', { s1: 'present' })).toBe(0); expect(coins()).toBe(1);
  await T.attendance(G, '2026-12-29', { s1: 'absent' }); expect(coins()).toBe(0); await T.attendance(G, '2026-12-29', { s1: 'absent' }); expect(coins()).toBe(0);
  expect(await T.attendance(G, '2026-12-29', { s1: 'present' })).toBe(1); expect(mockDb.coin_log.map((c) => c.amount)).toEqual([1, 1, -1, 1]);
});
test('kunlik chegara: 10 dan oshmaydi, birdan kelgan ishlarda ham; musobaqa sovrini chegaraga kirmaydi', async () => {
  const got = await Promise.all(Array.from({ length: 8 }, (_, i) => T.give('s1', `mavzu:${i}`, 'mavzu'))); expect(got.reduce((a, b) => a + b)).toBe(10); expect(coins()).toBe(10);
  expect(await T.give('s1', 'mavzu:99', 'mavzu')).toBe(0); expect(await T.prize('s1', 't', 1, 'a')).toBe(3); expect(await T.prize('s1', 't', 1, 'a')).toBe(0); expect(await T.prize('s1', 't', 3, 'b')).toBe(1); expect(coins()).toBe(14);
  expect(await T.unprize('s1', 't', 1, 'a')).toBe(3); expect(coins()).toBe(11); expect(await T.unprize('s1', 't', 1, 'a')).toBe(0); expect(await T.prize('s1', 't', 4, 'c')).toBe(0);
  mockDb.coin_log.forEach((c) => { c.created_at = '2026-01-01T00:00:00Z'; }); expect(await T.give('s1', 'mavzu:99', 'mavzu')).toBe(2); // ertasi kuni yana beriladi
});
test("masala: har 10 tasiga 1, ertasi kuni davom etadi, bitta masala ikki marta sanalmaydi", async () => {
  let n = 0; for (let i = 1; i <= 25; i++) n += await T.puzzle('s1', i); expect(n).toBe(2); expect(coins()).toBe(2); expect((await T.view('s1')).puzzles).toEqual({ done: 5, need: 10 });
  expect(await T.puzzle('s1', 25)).toBe(0); expect((await T.view('s1')).puzzles.done).toBe(5); expect((await T.view('s1')).today).toBe(2);
});
test("kitob: hamma bet topshirilsa uy vazifa, hammasi to'g'ri bo'lsa a'lo va mavzu", async () => {
  await K.passed('g1', { id: 'b2-plus', no: 1, pages: ['b2-plus:4', 'b2-plus:5'], students: ['s1'], members: ['s1', 's2'] });
  expect((await K.grade('s1', 'b2-plus', 4, [R, R, R, R])).coins).toEqual([]); // ikkinchi bet hali topshirilmagan
  expect((await K.grade('s1', 'b2-plus', 5, [R, R, R, null])).coins).toEqual([]); // bitta mashq javobsiz
  expect((await K.grade('s1', 'b2-plus', 5, [null, null, null, X])).coins).toEqual([{ reason: 'vazifa', n: 1 }]);
  expect((await K.grade('s1', 'b2-plus', 5, [null, null, null, R])).coins).toEqual([{ reason: 'alo', n: 1 }, { reason: 'mavzu', n: 2 }]); expect(coins()).toBe(4);
  expect((await K.grade('s1', 'b2-plus', 5, [R, R, R, R])).coins).toEqual([]); expect(coins()).toBe(4);
  expect((await K.grade('s2', 'b2-plus', 4, [R, R, R, R])).coins).toEqual([]); expect(coins('s2')).toBe(5); // vazifa berilmagan, mavzu hali to'liq emas
});
test("javobi ochilgandan keyin ko'chirilgan mavzuga tanga berilmaydi; darsda yechilgani ham sanaladi", async () => {
  await K.passed('g1', { id: 'b2-plus', no: 2, pages: ['b2-plus:6'], students: ['s1', 's2'], members: ['s1', 's2'] });
  for (let i = 0; i < 3; i++) await K.grade('s1', 'b2-plus', 6, [R, X, X, X]); const r = await K.grade('s1', 'b2-plus', 6, [R, R, R, R]);
  expect(r.full).toBe(true); expect(r.coins).toEqual([{ reason: 'vazifa', n: 1 }]); expect(coins()).toBe(1);
  let last; for (const i of [0, 1, 2]) last = await K.one('s2', 'b2-plus', 6, i, R); expect(last.coins).toEqual([]); last = await K.one('s2', 'b2-plus', 6, 3, R);
  expect(last.coins.map((c) => c.reason)).toEqual(['vazifa', 'alo', 'mavzu']);
});
test("oylik reyting: sinov akkauntlari yo'q, qaytarilgani ayiriladi", async () => {
  await T.give('jb', 'a', 'mavzu'); await T.give('bj', 'a', 'mavzu'); await T.give('s1', 'a', 'dars'); await T.prize('s2', 'v', 1, 'x'); await T.give('s2', 'b', 'dars');
  expect((await T.monthTop()).map((s) => [s.name, s.coins])).toEqual([['Vali', 7], ['Ali', 1]]); await T.unprize('s2', 'v', 1, 'x'); expect((await T.monthTop())[0].coins).toBe(1);
});
