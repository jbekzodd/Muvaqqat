// Umumiy hamyon, tangalar jadvali, Stockfish darajalari va "bitta doska" qoidalari
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_KEY ||= 'test-key';
process.env.BOT_TOKEN ||= '123456:TEST';
const H = require('../src/play/hamyon');
const B = require('../src/play/bots');
const { ITEMS } = require('../src/play/shop');

describe('tangalar jadvali', () => {
  const now = Date.UTC(2026, 11, 30, 10); // chorshanba, Toshkent 15:00
  const s = H.starts(now);
  const pl = (id, tg, rating = 1500, extra = {}) => ({ id, telegram_id: tg, name: id, rating, is_bot: false, ...extra });
  test("hafta dushanba 00:00 Toshkentdan, oy 1-kundan boshlanadi", () => {
    expect(new Date(s.w.from).toISOString()).toBe('2026-12-27T19:00:00.000Z');
    expect(new Date(s.m.from).toISOString()).toBe('2026-11-30T19:00:00.000Z');
    expect(s.w.ends - s.w.from).toBe(7 * 864e5);
  });
  test("o'yin va dars tangasi qo'shiladi, eski kun va kitobga sarflangan hisoblanmaydi", () => {
    const rows = H.tally({
      players: [pl('a', 1), pl('b', 2), pl('bot', -5, 2000, { is_bot: true })],
      play: [{ key: 'a', data: { d: { '2026-12-29': 6, '2026-12-20': 50 } } }, { key: 'bot', data: { d: { '2026-12-29': 99 } } }],
      school: [{ tg: 1, amount: 5, reason: 'dars', created_at: '2026-12-29T08:00:00Z' }, { tg: 2, amount: 9, reason: 'dars', created_at: '2026-12-28T08:00:00Z' },
        { tg: 2, amount: -100, reason: 'kitob', created_at: '2026-12-29T08:00:00Z' }, { tg: 2, amount: 70, reason: 'dars', created_at: '2026-12-10T08:00:00Z' }]
    }, s.w.from);
    expect(rows.map((r) => [r.id, r.coins])).toEqual([['a', 11], ['b', 9]]);
    expect(H.placeIn(rows, 'b')).toEqual({ place: 2, coins: 9 }); expect(H.placeIn(rows, 'x')).toBeNull();
  });
});

test("bosqich yig'ilgan skinlar soniga qarab oshadi", () => {
  const ids = ITEMS.map((i) => i.id);
  expect(H.stage([]).n).toBe(1); expect(H.stage(ids.slice(0, 3)).n).toBe(3); expect(H.stage(ids.slice(0, 6)).n).toBe(4);
  expect(H.stage(ids)).toMatchObject({ n: 6, next: null }); expect(H.stage(['yoq']).have).toBe(0);
});

test('Stockfish: 20 daraja, reyting har darajada kamaymaydi, begona bot daraja emas', () => {
  const e = Array.from({ length: B.SF_MAX }, (_, i) => B.sfElo(i + 1));
  expect(e).toHaveLength(20); e.slice(1).forEach((x, i) => expect(x).toBeGreaterThanOrEqual(e[i]));
  expect(B.sfLevel({ is_bot: true, telegram_id: -1207 })).toBe(7); expect(B.sfLevel({ is_bot: true, telegram_id: -1003 })).toBeNull(); expect(B.sfLevel({ is_bot: false, telegram_id: -1207 })).toBeNull();
});
