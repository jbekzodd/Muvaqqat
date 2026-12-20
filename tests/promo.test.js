jest.mock('../src/config/database', () => ({ supabase: {} }));
jest.mock('../src/play/players', () => ({ grantPro: jest.fn() }));
const promo = require('../src/play/promo');

describe('promo kod', () => {
  test('kod katta harfga o\'tadi va bo\'shliqlar olib tashlanadi', () => {
    expect(promo.norm(' yangi 2027 ')).toBe('YANGI2027');
  });
  test("noto'g'ri qiymatlar bazaga yetmasdan rad etiladi", async () => {
    await expect(promo.create({ code: 'A', kind: 'pro', amount: 30, maxUses: 10 })).rejects.toThrow(/3-32/);
    await expect(promo.create({ code: 'KOD1', kind: 'vip', amount: 30, maxUses: 10 })).rejects.toThrow(/Tur/);
    await expect(promo.create({ code: 'KOD1', kind: 'pro', amount: 0, maxUses: 10 })).rejects.toThrow(/Kun/);
    await expect(promo.create({ code: 'KOD1', kind: 'coins', amount: 50, maxUses: 0 })).rejects.toThrow(/Necha kishi/);
    await expect(promo.create({ code: 'KOD1', kind: 'pro', amount: 30, maxUses: 10, channel: 'kanal' })).rejects.toThrow(/@nom/);
  });
  test('xabar matni', () => {
    expect(promo.text({ kind: 'coins', amount: 50, coins: 120 })).toContain('+50');
    expect(promo.text({ kind: 'pro', amount: 30 })).toContain('30 kunlik');
  });
});
