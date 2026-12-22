// Pro/Max darajalari, taklif sharti va 90 kun chegarasi
const T = require('../src/services/tiers');

const NOW = new Date('2026-12-21T10:00:00Z').getTime();
const day = 864e5;
const iso = (n) => new Date(NOW + n * day).toISOString();

describe('tarif hisoblash', () => {
  test('tasdiqlangan o\'quvchi — Pro (eski yozuv ham, status ustuni bo\'lmasa ham)', () => {
    expect(T.tierOf({ status: 'approved' }, NOW)).toMatchObject({ tier: 'pro', pro: true, max: false, via: 'student' });
    expect(T.tierOf({ name: 'Eski' }, NOW)).toMatchObject({ tier: 'pro', pro: true });
  });
  test('tasdiqlanmagan va rad etilgan — bepul', () => {
    expect(T.tierOf({ status: 'pending' }, NOW).tier).toBe('free');
    expect(T.tierOf({ status: 'rejected' }, NOW).pro).toBe(false);
    expect(T.tierOf(null, NOW).tier).toBe('free');
  });
  test('tashqaridagi odam: pullik premium_until bo\'lsa Pro, tugagan bo\'lsa bepul', () => {
    expect(T.tierOf({ status: 'pending', premium_until: iso(5) }, NOW)).toMatchObject({ tier: 'pro', via: 'paid', max: false });
    expect(T.tierOf({ status: 'pending', premium_until: iso(-1) }, NOW).tier).toBe('free');
  });
  test('max_until faol bo\'lsa — Max (Pro ham), tugagan bo\'lsa — Pro\'ga qaytadi', () => {
    expect(T.tierOf({ status: 'approved', max_until: iso(10) }, NOW)).toMatchObject({ tier: 'max', pro: true, max: true, via: 'referral' });
    expect(T.tierOf({ status: 'approved', max_until: iso(-2) }, NOW)).toMatchObject({ tier: 'pro', max: false });
  });
  test('qo\'lda doimiy daraja', () => {
    expect(T.tierOf({ status: 'pending', tier: 'max' }, NOW)).toMatchObject({ tier: 'max', forever: true, via: 'manual' });
    expect(T.tierOf({ status: 'pending', tier: 'pro' }, NOW)).toMatchObject({ tier: 'pro', max: false });
    expect(T.tierOf({ status: 'approved', tier: 'free' }, NOW).tier).toBe('pro'); // 'free' = hisoblanadi
  });
  test('ega va xodimlar — doim Max', () => {
    expect(T.tierOf({ staff: true, status: 'approved' }, NOW)).toMatchObject({ tier: 'max', max: true, forever: true });
  });
  test('hozirgi premium_until muddatlari buzilmaydi', () => {
    const s = { status: 'approved', premium_until: iso(20) };
    expect(T.tierOf(s, NOW)).toMatchObject({ pro: true, max: false, proUntil: iso(20) });
  });
  test('belgilar', () => {
    expect(T.label({ status: 'approved' }, NOW)).toBe('Pro');
    expect(T.label({ status: 'approved', max_until: iso(1) }, NOW)).toBe('Max');
    expect(T.label({ status: 'pending' }, NOW)).toBe('Bepul');
  });
});

describe('taklif qoidalari', () => {
  test('faqat ro\'yxatdan o\'tish yetmaydi: diagnostika VA to\'lov ikkalasi kerak', () => {
    expect(T.referralCounts({})).toBe(false);
    expect(T.referralCounts({ diagnostic: true })).toBe(false);
    expect(T.referralCounts({ paid: true })).toBe(false);
    expect(T.referralCounts({ diagnostic: true, paid: 'ha' })).toBe(false);
    expect(T.referralCounts({ diagnostic: true, paid: true })).toBe(true);
  });
  test('har do\'st +30 kun', () => {
    expect(T.referralReward(0)).toBe(30);
    expect(T.referralReward(30)).toBe(30);
    expect(T.referralReward(60)).toBe(30);
  });
  test('jami 90 kundan oshmaydi', () => {
    expect(T.referralReward(90)).toBe(0);
    expect(T.referralReward(120)).toBe(0);
    expect(T.referralReward(75)).toBe(15); // oraliq qiymatda ham chegaradan oshmaydi
  });
  test('4 ta tasdiqlangan do\'st: 30+30+30+0', () => {
    const refs = [];
    for (let i = 0; i < 4; i++) refs.push({ status: 'confirmed', reward_days: T.referralReward(T.earnedDays(refs)) });
    expect(refs.map((r) => r.reward_days)).toEqual([30, 30, 30, 0]);
    expect(T.earnedDays(refs)).toBe(90);
  });
  test('tasdiqlanmagan va rad etilgan takliflar kunga sanalmaydi', () => {
    expect(T.earnedDays([{ status: 'registered', reward_days: 30 }, { status: 'rejected', reward_days: 30 }, { status: 'confirmed', reward_days: 30 }])).toBe(30);
  });
  test('Max muddati: faol bo\'lsa ustiga, tugagan bo\'lsa hozirdan', () => {
    expect(T.extendMax(null, 30, NOW)).toBe(iso(30));
    expect(T.extendMax(iso(10), 30, NOW)).toBe(iso(40));
    expect(T.extendMax(iso(-5), 30, NOW)).toBe(iso(30));
  });
  test('uch tasdiqlangan do\'st — Max eng ko\'pi 90 kun', () => {
    let until = null; const refs = [];
    for (let i = 0; i < 5; i++) {
      const d = T.referralReward(T.earnedDays(refs));
      refs.push({ status: 'confirmed', reward_days: d });
      if (d) until = T.extendMax(until, d, NOW);
    }
    expect(until).toBe(iso(90));
  });
});

describe('taklif havolasi kodi', () => {
  const id = '3f2a9c1e-5b7d-4e8a-9c01-aabbccddeeff';
  test('kod 33 belgi, Telegram start parametriga mos; qaytib o\'qiladi', () => {
    const code = T.refCode(id);
    expect(code).toMatch(/^r[A-Za-z0-9_-]{32}$/);
    expect(T.readRefCode(code)).toBe(id);
  });
  test('soxta yoki o\'zgartirilgan kod rad etiladi', () => {
    const code = T.refCode(id);
    expect(T.readRefCode(code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A'))).toBeNull();
    expect(T.readRefCode('r' + 'A'.repeat(32))).toBeNull();
    expect(T.readRefCode('pXXXX')).toBeNull();
    expect(T.readRefCode(null)).toBeNull();
  });
  test("ota-ona havolasi (p...) taklif kodi sifatida o'qilmaydi", () => {
    expect(T.readRefCode('p' + T.refCode(id).slice(1))).toBeNull();
  });
});
