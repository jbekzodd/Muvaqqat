const os = require('os');
const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-tahlil-test-${process.pid}`);

jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: 'yo\'q' } }) }) }) } }));
jest.mock('../src/services/staff', () => ({
  byTelegramId: async (id) => (Number(id) === 777 ? { role: 'admin', active: true } : null),
  list: async () => []
}));

const { Chess } = require('chess.js');
const M = require('../src/play/tahlil/metrics');
const A = require('../src/play/tahlil/analyzer');
const SUS = require('../src/play/tahlil/suspicion');
const TL = require('../src/play/tahlil/timeline');
const CAP = require('../src/play/tahlil/caption');
const store = require('../src/play/tahlil/store');
const T = require('../src/play/tahlil');

// Soxta dvigatel: material + bir yurishda mat ko'radi
const VAL = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
const fakeEngine = async (fen) => {
  const c = new Chess(fen);
  const side = c.turn();
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const mate = c.isCheckmate();
    c.undo();
    if (mate) return { move: m.from + m.to + (m.promotion || ''), score: 9999 };
  }
  let s = 0;
  for (const p of c.board().flat()) if (p) s += (p.color === side ? 1 : -1) * VAL[p.type];
  const first = c.moves({ verbose: true })[0];
  return { move: first ? first.from + first.to : null, score: s };
};

describe('aniqlik formulasi', () => {
  test('win% 0 da 50, ustunlikda o\'sadi, mat ~100', () => {
    expect(M.winPct(0)).toBeCloseTo(50, 5);
    expect(M.winPct(300)).toBeGreaterThan(70);
    expect(M.winPct(-300)).toBeLessThan(30);
    expect(M.winPct(10000)).toBeGreaterThan(97);
  });
  test('yo\'qotishsiz yurish 100%, katta yo\'qotish past', () => {
    expect(M.moveAccuracy(60, 60)).toBe(100);
    expect(M.moveAccuracy(60, 70)).toBe(100); // yaxshilanish ham 100
    expect(M.moveAccuracy(60, 50)).toBeLessThan(70);
    expect(M.moveAccuracy(80, 20)).toBeLessThan(10);
  });
  test('partiya aniqligi: hammasi 100 bo\'lsa 100, bitta qo\'pol xato pasaytiradi', () => {
    const wps = Array(21).fill(55);
    const all = Array.from({ length: 10 }, (_, i) => ({ ply: i * 2, acc: 100 }));
    expect(M.gameAccuracy(wps, all)).toBeCloseTo(100, 1);
    const one = all.map((m, i) => (i === 5 ? { ...m, acc: 5 } : m));
    const g = M.gameAccuracy(wps, one);
    expect(g).toBeLessThan(85);
    expect(g).toBeGreaterThan(40);
    expect(M.gameAccuracy(wps, [])).toBeNull();
  });
  test('yurish sinflari chegaralari', () => {
    const base = { isBest: false, book: false, sacrifice: false, wpBefore: 50, wpAfter: 50 };
    expect(M.classify({ ...base, loss: 0.2 })).toBe('best');
    expect(M.classify({ ...base, loss: 3 })).toBe('good');
    expect(M.classify({ ...base, loss: 7 })).toBe('inaccuracy');
    expect(M.classify({ ...base, loss: 12 })).toBe('mistake');
    expect(M.classify({ ...base, loss: 30 })).toBe('blunder');
    expect(M.classify({ ...base, loss: 1, book: true })).toBe('book');
    expect(M.classify({ ...base, loss: 1, sacrifice: true, wpBefore: 55, wpAfter: 60 })).toBe('brilliant');
  });
  test('qurbonlik: ot piyoda hujumiga qo\'yildi', () => {
    expect(M.isSacrifice({ piece: 'n', captured: null, attackedBy: [1], defended: true })).toBe(true);
    expect(M.isSacrifice({ piece: 'n', captured: 'q', attackedBy: [1], defended: false })).toBe(false); // ferz oldi — qurbonlik emas
    expect(M.isSacrifice({ piece: 'p', captured: null, attackedBy: [3], defended: false })).toBe(false);
    expect(M.isSacrifice({ piece: 'r', captured: null, attackedBy: [], defended: false })).toBe(false);
  });
});

describe('partiya tahlili (soxta dvigatel)', () => {
  const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  test('Nf6 — qo\'pol xato, Qxf7# — eng yaxshi, hal qiluvchi xato topiladi', async () => {
    const an = await A.analyse({ moves, times: [null, null, 2000, 3000, 4000, 5000, 1500] }, fakeEngine);
    expect(an.plies).toHaveLength(7);
    expect(an.plies[5].cls).toBe('blunder');
    expect(an.plies[5].bestSan).toBeTruthy();
    expect(an.plies[6].isBest).toBe(true);
    expect(an.white.acc).toBeGreaterThan(an.black.acc);
    expect(an.plies[0].book).toBe(true); // 1.e4 — nazariya
    const km = A.keyMoments(an);
    expect(km.decisive).toBe(5);
    expect(km.moments).toContain(5);
    expect(A.moveNo(5, 'Nf6')).toBe('3...Nf6');
    expect(A.moveNo(6, 'Qxf7#')).toBe('4.Qxf7#');
  });
});

describe("g'irrom shubhasi", () => {
  const human = (i) => ({ acc: 62 + (i % 5) * 3, top1: 38 + (i % 4) * 3, acpl: 55 + (i % 3) * 8, judged: 30, time: { n: 25, mean: 6000, cv: 0.9, complexRatio: 1.6 }, focus: { count: 0, ms: 0 }, oppRating: 1200, score: i % 2 });
  const cheat = () => ({ acc: 97.5, top1: 74, acpl: 8, judged: 32, time: { n: 26, mean: 5200, cv: 0.22, complexRatio: 0.98 }, focus: { count: 5, ms: 40000 }, oppRating: 1550, score: 1 });

  test('oddiy o\'yinchi — toza', () => {
    const r = SUS.score(Array.from({ length: 8 }, (_, i) => human(i)), { rating: 1200, priorGames: 40 });
    expect(r.level).toBe('clean');
    expect(r.score).toBeLessThan(SUS.LEVEL.watch);
  });
  test('dvigatelga o\'xshash o\'yin + chiqib ketish + yangi hisob — yuqori', () => {
    const r = SUS.score(Array.from({ length: 6 }, cheat), { rating: 1150, priorGames: 0 });
    expect(r.level).toBe('high');
    expect(r.score).toBeGreaterThanOrEqual(SUS.LEVEL.high);
    expect(r.score).toBeLessThanOrEqual(100);
    const keys = r.reasons.map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining(['acc', 'top1', 'focus', 'time', 'new']));
  });
  test('bitta qisqa partiya — ishonch past, ball kamayadi', () => {
    const one = SUS.score([{ ...cheat(), judged: 12 }], { rating: 1150, priorGames: 0 });
    const many = SUS.score(Array.from({ length: 6 }, cheat), { rating: 1150, priorGames: 0 });
    expect(one.score).toBeLessThan(many.score);
  });
  test('kuchli o\'yinchida yuqori aniqlik kamroq shubhali', () => {
    const g = Array.from({ length: 6 }, () => ({ ...cheat(), acc: 90, top1: 55, focus: { count: 0, ms: 0 } }));
    const weak = SUS.score(g, { rating: 1000, priorGames: 100 });
    const strong = SUS.score(g, { rating: 2200, priorGames: 100 });
    expect(strong.score).toBeLessThan(weak.score);
  });
  test('ma\'lumot yo\'q — 0', () => {
    expect(SUS.score([], {}).score).toBe(0);
  });
});

describe('video vaqt chizig\'i', () => {
  test('qisqa partiya: ≤ 15.5 s, asosiy lahzalar sekin', () => {
    const segs = TL.build(40, [11, 25]);
    expect(TL.duration(segs)).toBeLessThanOrEqual(15.5);
    expect(segs.filter((s) => s.key).map((s) => s.ply)).toEqual([11, 25]);
    expect(segs[0].type).toBe('intro');
    expect(segs[segs.length - 1].type).toBe('outro');
  });
  test('uzun partiya: yurishlar guruhlanadi, oxirgi yurish ko\'rinadi', () => {
    const segs = TL.build(200, [50, 120, 199]);
    expect(TL.duration(segs)).toBeLessThanOrEqual(15.5);
    const plies = segs.filter((s) => s.type === 'ply');
    expect(plies.length).toBeLessThan(200);
    expect(plies[plies.length - 1].ply).toBe(199);
  });
});

describe('Telegram matnlari', () => {
  test('to\'liq xabar 1024 belgidan oshmaydi, aniqlik va xato bor', async () => {
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
    const an = await A.analyse({ moves }, fakeEngine);
    const km = A.keyMoments(an);
    const names = { w: { name: '<Ali>', rating: 1200 }, b: { name: 'Vali', rating: 1180 } };
    const txt = CAP.fullCaption({ an, km, names, result: '1-0', reason: 'mate', tc: '3+2', viewer: 'b' });
    expect(txt.length).toBeLessThanOrEqual(1024);
    expect(txt).toContain('&lt;Ali&gt;');
    expect(txt).toContain('Hal qiluvchi xato: <b>3...Nf6</b>');
    expect(txt).toMatch(/aniqlik <b>\d/);
    expect(txt).toContain('💡');
    expect(txt).not.toMatch(/so'm|Step/i);
  });
});

describe('fokus va kunlik limit', () => {
  beforeEach(() => store._reset());

  test('ilovadan chiqish faqat o\'z navbatida sanaladi', () => {
    const g = { status: 'active', whiteId: 'W', blackId: 'B', chess: new Chess() }; // oq navbati
    T.focus(g, 'B', true); T.focus(g, 'B', false); // qora — raqib navbatida
    T.focus(g, 'W', true); T.focus(g, 'W', true); T.focus(g, 'W', false); // takror xabar bir marta
    expect(g.focus.white.count).toBe(1);
    expect(g.focus.black.count).toBe(0);
    T.focus(g, 'X', true); // o'yinchi emas
    expect(g.focus.white.count).toBe(1);
  });

  test('bepul: kuniga 1 ta to\'liq tahlil; Pro/Max — 10 ta; admin — cheksiz', async () => {
    const free = { id: 'f1', telegram_id: 1, pro_until: null };
    expect((await T.entitled(free)).full).toBe(true);
    store.useOne('f1');
    expect((await T.entitled(free)).full).toBe(false);
    const pro = { id: 'p1', telegram_id: 2, pro_until: new Date(Date.now() + 864e5).toISOString() };
    for (let i = 0; i < 9; i++) store.useOne('p1');
    expect((await T.entitled(pro))).toEqual({ full: true, pro: true, cap: 10 });
    store.useOne('p1');
    expect((await T.entitled(pro)).full).toBe(false);
    const admin = { id: 'a1', telegram_id: 777, pro_until: null };
    store.useOne('a1'); store.useOne('a1');
    expect((await T.entitled(admin)).full).toBe(true);
  });

  test('admin qarori: toza / blok; blok faqat qo\'lda', async () => {
    store.setFlag('11111111-1111-1111-1111-111111111111', { score: 80, level: 'high', status: 'open', name: 'X' });
    expect(T.isBlocked('11111111-1111-1111-1111-111111111111')).toBe(false);
    await T.decide('11111111-1111-1111-1111-111111111111', 'blocked', 'ega');
    expect(T.isBlocked('11111111-1111-1111-1111-111111111111')).toBe(true);
    await T.decide('11111111-1111-1111-1111-111111111111', 'clean', 'ega');
    expect(T.isBlocked('11111111-1111-1111-1111-111111111111')).toBe(false);
  });
});
