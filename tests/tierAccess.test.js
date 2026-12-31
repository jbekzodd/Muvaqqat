// Pro/Max imkoniyatlari: maktab (masala limiti, video) va Play (o'quvchi darajasi, Max qulfi)
const future = (d) => new Date(Date.now() + d * 864e5).toISOString();
const past = (d) => new Date(Date.now() - d * 864e5).toISOString();
const mockRows = [
  { telegram_id: 1, status: 'approved' },                       // oddiy o'quvchi -> Pro
  { telegram_id: 2, status: 'approved', max_until: future(20) }, // taklifdan Max
  { telegram_id: 3, status: 'approved', max_until: past(3) },    // Max tugagan -> Pro
  { telegram_id: 4, status: 'pending' },                        // tasdiqlanmagan -> o'quvchi emas
  { telegram_id: 5, status: 'approved', tier: 'max' }           // doimiy Max
];
jest.mock('../src/config/database', () => {
  const q = { select: () => q, not: () => q, then: (ok) => Promise.resolve({ data: mockRows, error: null }).then(ok) };
  return { supabase: { from: () => q } };
});
jest.mock('../src/bot', () => ({ bot: { telegram: {} } }));

const P = require('../src/play/players');
const school = require('../src/services/school');

describe('Play: o\'quvchi darajasi', () => {
  beforeAll(async () => { await P.refreshStudents(); });
  const player = (id, extra = {}) => ({ id: 'p' + id, telegram_id: id, rating: 1200, ...extra });

  test('tasdiqlangan o\'quvchi Pro, lekin Max emas', () => {
    expect(P.hasPro(player(1))).toBe(true);
    expect(P.isMax(player(1))).toBe(false);
  });
  test('Max o\'quvchi (taklif yoki doimiy) — repertuar ochiladi', () => {
    expect(P.isMax(player(2))).toBe(true);
    expect(P.isMax(player(5))).toBe(true);
    expect(P.publicPlayer(player(2)).max).toBe(true);
  });
  test('raqib repertuari: o\'quvchi va Max ga ochiq, begonaga yopiq', () => {
    for (const id of [1, 2, 3, 5]) expect(P.canPrep(player(id))).toBe(true);
    for (const id of [4, 99]) expect(P.canPrep(player(id))).toBe(false);
  });
  test('Max muddati tugagan — yana Pro', () => {
    expect(P.isMax(player(3))).toBe(false);
    expect(P.hasPro(player(3))).toBe(true);
  });
  test('o\'quvchi bo\'lmagan o\'yinchi: bepul; Play Pro kunlari Pro beradi, lekin Max bermaydi', () => {
    expect(P.hasPro(player(99))).toBe(false);
    expect(P.isMax(player(99))).toBe(false);
    const paid = player(99, { pro_until: future(5) });
    expect(P.hasPro(paid)).toBe(true);
    expect(P.isMax(paid)).toBe(false);
    expect(P.isMax(player(99, { pro_until: future(36500) }))).toBe(false);
  });
  test('tasdiqlanmagan o\'quvchi va bot — daraja yo\'q', () => {
    expect(P.hasPro(player(4))).toBe(false);
    expect(P.isMax(player(2, { is_bot: true }))).toBe(false);
  });
});

describe('Maktab: Pro = cheksiz masala va hamma video', () => {
  const base = { puzzle_rating: 1500, puzzles_solved: 0, coins: 0, streak: 0, puzzle_day: null, puzzles_today: 0 };
  test('tasdiqlangan o\'quvchida masala limiti yo\'q', () => {
    const st = school.puzzleState({ ...base, status: 'approved' });
    expect(st.limit).toBeNull(); expect(st.left).toBeNull();
  });
  test('tasdiqlanmaganda bepul limit, pullik Pro berilsa cheksiz', () => {
    expect(school.puzzleState({ ...base, status: 'pending' }).limit).toBe(school.FREE_PUZZLES_PER_DAY);
    expect(school.puzzleState({ ...base, status: 'pending', premium_until: future(7) }).limit).toBeNull();
  });
  test('Max Pro\'ni o\'z ichiga oladi', () => {
    expect(school.isPro({ status: 'pending', max_until: future(3) })).toBe(true);
    expect(school.isMax({ status: 'approved' })).toBe(false);
    expect(school.isMax({ status: 'approved', max_until: future(3) })).toBe(true);
  });
});
