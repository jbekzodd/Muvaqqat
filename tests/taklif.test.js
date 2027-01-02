// Do'st taklifi: bazaning kichik nusxasi bilan, haqiqiy grantPro orqali
const mockDb = { players: new Map(), kv: new Map(), failPro: 0 };
jest.mock('../src/config/database', () => {
  const q = (table) => {
    const s = { eq: {}, in: null, op: 'select', val: null };
    const run = async () => {
      await new Promise((r) => setTimeout(r, 1));
      if (table === 'play_kv') {
        if (s.op === 'upsert') { mockDb.kv.set(`${s.val.ns}:${s.val.key}`, JSON.parse(JSON.stringify(s.val.data))); return { error: null }; }
        const d = mockDb.kv.get(`${s.eq.ns}:${s.eq.key}`);
        return { data: s.in ? [] : d ? { data: JSON.parse(JSON.stringify(d)) } : null, error: null };
      }
      if (table !== 'players') return { data: [], error: null };
      if (s.op === 'update') {
        if (mockDb.failPro > 0) { mockDb.failPro -= 1; return { data: null, error: new Error('baza uzildi') }; }
        const p = mockDb.players.get(s.eq.id); Object.assign(p, s.val); return { data: { ...p }, error: null };
      }
      if (s.in) return { data: s.in.map((i) => mockDb.players.get(i)).filter(Boolean).map((p) => ({ ...p })), error: null };
      return { data: { ...mockDb.players.get(s.eq.id) }, error: null };
    };
    const o = { select: () => o, not: () => o, eq: (k, v) => { s.eq[k] = v; return o; }, in: (k, v) => { s.in = v; return o; },
      update: (v) => { s.op = 'update'; s.val = v; return o; }, upsert: (v) => { s.op = 'upsert'; s.val = v; return o; },
      maybeSingle: () => run(), single: () => run(), then: (a, b) => run().then(a, b) };
    return o;
  };
  return { supabase: { from: q } };
});
const T = require('../src/play/taklif');
const P = require('../src/play/players');
const add = (id, x = {}) => mockDb.players.set(id, { id, name: id, telegram_id: id.length * 100, pro_until: null, ...x });
const game = (w, b, n = 30, result = '1-0') => ({ whiteId: w, blackId: b, moves: Array(n).fill('e4'), result });
const days = (id) => { const u = mockDb.players.get(id).pro_until; return u ? Math.round((new Date(u) - Date.now()) / 864e5) : 0; };
beforeEach(() => { mockDb.players.clear(); mockDb.kv.clear(); mockDb.failPro = 0; });

describe("do'st taklifi", () => {
  test("do'st bitta o'yin tugatsa, ikkalasiga 2 kun va faqat bir marta", async () => {
    add('a1'); add('b1'); add('c1');
    expect((await T.register({ id: 'b1' }, 'a1')).id).toBe('a1');
    expect(days('a1')).toBe(0);
    await T.onFinished(game('b1', 'c1'));
    expect([days('a1'), days('b1'), days('c1')]).toEqual([2, 2, 0]);
    await T.onFinished(game('b1', 'c1')); await T.onFinished(game('a1', 'b1'));
    expect([days('a1'), days('b1')]).toEqual([2, 2]);
    expect(await T.state('a1')).toMatchObject({ n: 1, kut: 0, kun: 2, next: 3, nextDays: 7 });
  });
  test("qisqa o'yin va bekor natija hisoblanmaydi", async () => {
    add('a2'); add('b2'); await T.register({ id: 'b2' }, 'a2');
    await T.onFinished(game('b2', 'x', 19)); await T.onFinished(game('b2', 'x', 40, '0-0'));
    expect(days('a2')).toBe(0); expect((await T.state('a2')).kut).toBe(1);
  });
  test("o'zini o'zi, ikkinchi marta va botni taklif qiluvchi qilib bo'lmaydi", async () => {
    add('a3'); add('b3'); add('c3'); add('bot', { is_bot: true });
    expect(await T.register({ id: 'a3' }, 'a3')).toBeNull();
    expect(await T.register({ id: 'b3' }, 'bot')).toBeNull();
    expect(await T.register({ id: 'b3' }, 'a3')).toBeTruthy();
    expect(await T.register({ id: 'b3' }, 'c3')).toBeNull();
  });
  test("3-do'stda +7, 10-do'stda +30; oyiga 15 tadan keyin to'xtaydi", () => {
    const f = (n, at = Date.now()) => Array.from({ length: n }, (_, i) => ({ id: i, at, d: 2 }));
    expect([0, 2, 9, 14, 15].map((n) => T.daysFor(f(n)))).toEqual([2, 9, 32, 2, 0]);
    expect(T.daysFor(f(15, Date.now() - 31 * 864e5))).toBe(2);
  });
  test("bir paytda tugagan ikki do'st ham sanaladi", async () => {
    add('a4'); add('b4'); add('c4'); await T.register({ id: 'b4' }, 'a4'); await T.register({ id: 'c4' }, 'a4');
    await Promise.all([T.onFinished(game('b4', 'z')), T.onFinished(game('c4', 'z'))]);
    expect(days('a4')).toBe(4); expect((await T.state('a4')).n).toBe(2);
  });
  test("bot o'yini mukofoti (10 kun) bilan bir vaqtda kelsa, biri yo'qolmaydi", async () => {
    add('a5'); add('b5'); await T.register({ id: 'b5' }, 'a5');
    await Promise.all([T.onFinished(game('b5', 'z')), P.grantPro({ id: 'b5', pro_until: null }, 10)]);
    expect(days('b5')).toBe(12);
  });
  test('baza uzilsa, keyingi o\'yinda beriladi', async () => {
    add('a6'); add('b6'); await T.register({ id: 'b6' }, 'a6'); mockDb.failPro = 1;
    await T.onFinished(game('b6', 'z')); expect(days('b6')).toBe(0);
    await T.onFinished(game('b6', 'z')); expect([days('a6'), days('b6')]).toEqual([2, 2]);
  });
  test("muddati bor Pro ustiga qo'shiladi, 0 kun o'chiradi", async () => {
    add('a7', { pro_until: new Date(Date.now() + 5 * 864e5).toISOString() });
    await P.grantPro({ id: 'a7' }, 2); expect(days('a7')).toBe(7);
    expect((await P.grantPro({ id: 'a7' }, 0)).pro_until).toBeNull();
  });
});
