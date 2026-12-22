// Taklif oqimi: ustoz tasdiqlashi, shart tekshiruvi, 90 kun chegarasi (soxta baza bilan)
const db = { students: [], referrals: [], missing: false };
let seq = 0;
const query = (name) => {
  const filters = []; let patch = null; let ins = null; let single = false; let wantOne = false;
  const rows = () => db[name];
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c, v) => { filters.push((r) => r[c] === v); return q; },
    neq: (c, v) => { filters.push((r) => r[c] !== v); return q; },
    in: (c, vs) => { filters.push((r) => vs.includes(r[c])); return q; },
    maybeSingle: () => { single = true; return q; },
    single: () => { wantOne = true; return q; },
    update: (p) => { patch = p; return q; },
    insert: (row) => { ins = row; return q; },
    then: (ok, bad) => {
      if (db.missing && name === 'referrals') return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation "referrals" does not exist' } }).then(ok, bad);
      if (ins) {
        if (name === 'referrals' && rows().some((r) => r.friend_id === ins.friend_id)) return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate' } }).then(ok, bad);
        const row = { id: 'r' + (++seq), reward_days: 0, created_at: new Date().toISOString(), ...ins };
        rows().push(row);
        return Promise.resolve({ data: row, error: null }).then(ok, bad);
      }
      let out = rows().filter((r) => filters.every((f) => f(r)));
      if (patch) out.forEach((r) => Object.assign(r, patch));
      return Promise.resolve({ data: single || wantOne ? out[0] || null : out, error: null }).then(ok, bad);
    }
  };
  return q;
};
jest.mock('../src/config/database', () => ({ supabase: { from: (n) => query(n) } }));
const sent = [];
jest.mock('../src/bot', () => ({ bot: { telegram: { sendMessage: (...a) => { sent.push(a); return Promise.resolve(); } } } }));

const R = require('../src/services/referrals');
const T = require('../src/services/tiers');

const reset = () => {
  db.missing = false; db.referrals = []; sent.length = 0;
  db.students = [
    { id: 'inv', name: 'Ali', telegram_id: 1, status: 'approved', max_until: null },
    { id: 'f1', name: 'Do\'st 1', telegram_id: 2, status: 'pending' },
    { id: 'f2', name: 'Do\'st 2', telegram_id: 3, status: 'pending' },
    { id: 'f3', name: 'Do\'st 3', telegram_id: 4, status: 'pending' },
    { id: 'f4', name: 'Do\'st 4', telegram_id: 5, status: 'pending' }
  ];
};
const days = (iso) => Math.round((new Date(iso).getTime() - Date.now()) / 864e5);

beforeEach(reset);

describe('taklif yozish', () => {
  test('do\'st ro\'yxatdan o\'tganda "registered" bo\'lib yoziladi, Max berilmaydi', async () => {
    const r = await R.register('inv', db.students[1]);
    expect(r).toMatchObject({ inviter_id: 'inv', friend_id: 'f1', status: 'registered' });
    expect(db.students[0].max_until).toBeNull();
  });
  test('o\'zini o\'zi taklif qila olmaydi; bir do\'st ikki marta hisoblanmaydi', async () => {
    expect(await R.register('inv', db.students[0])).toBeNull();
    await R.register('inv', db.students[1]);
    expect(await R.register('inv', db.students[1])).toBeNull();
    expect(db.referrals).toHaveLength(1);
  });
  test('tasdiqlanmagan o\'quvchi taklif qila olmaydi', async () => {
    expect(await R.register('f2', db.students[1])).toBeNull();
  });
  test('jadval hali yo\'q bo\'lsa jim o\'tkazib yuboriladi (xato bermaydi)', async () => {
    db.missing = true;
    expect(await R.register('inv', db.students[1])).toBeNull();
    expect(await R.listAll()).toBeNull();
    expect((await R.mine('inv')).ready).toBe(false);
  });
  test('bot /start r... dan keyin ro\'yxatdan o\'tgan do\'st taklifga yoziladi (bir marta)', async () => {
    R.remember(2, 'inv');
    expect(await R.claim(2, db.students[1])).toMatchObject({ friend_id: 'f1' });
    expect(await R.claim(2, db.students[1])).toBeNull(); // eslab qolingan taklif bir marta ishlatiladi
    expect(await R.claim(99, db.students[2])).toBeNull(); // havolasiz kelgan
  });
});

describe('ustoz tasdiqlashi', () => {
  test('shartlar belgilanmasa tasdiqlanmaydi (faqat ro\'yxatdan o\'tish yetmaydi)', async () => {
    const r = await R.register('inv', db.students[1]);
    await expect(R.confirm(r.id, { diagnostic: true, paid: false })).rejects.toMatchObject({ status: 400 });
    await expect(R.confirm(r.id, { diagnostic: false, paid: true })).rejects.toMatchObject({ status: 400 });
    await expect(R.confirm(r.id, {})).rejects.toMatchObject({ status: 400 });
    expect(db.students[0].max_until).toBeNull();
    expect(db.referrals[0].status).toBe('registered');
  });
  test('tasdiqlansa +30 kun Max; inviter Max bo\'ladi va unga xabar boradi', async () => {
    const r = await R.register('inv', db.students[1]);
    const out = await R.confirm(r.id, { diagnostic: true, paid: true }, null);
    expect(out.rewardDays).toBe(30);
    expect(days(db.students[0].max_until)).toBe(30);
    expect(T.tierOf(db.students[0]).max).toBe(true);
    expect(sent.some(([chat, text]) => chat === 1 && /\+30 kun Max/.test(text))).toBe(true);
  });
  test('ikki marta bosilsa qayta kun qo\'shilmaydi', async () => {
    const r = await R.register('inv', db.students[1]);
    await R.confirm(r.id, { diagnostic: true, paid: true });
    await expect(R.confirm(r.id, { diagnostic: true, paid: true })).rejects.toMatchObject({ status: 409 });
    expect(days(db.students[0].max_until)).toBe(30);
  });
  test('kunlar ustiga qo\'shiladi va jami 90 kundan oshmaydi (4-do\'st 0 kun)', async () => {
    const out = [];
    for (const f of db.students.slice(1)) {
      const r = await R.register('inv', f);
      out.push((await R.confirm(r.id, { diagnostic: true, paid: true })).rewardDays);
    }
    expect(out).toEqual([30, 30, 30, 0]);
    expect(days(db.students[0].max_until)).toBe(90);
    expect((await R.mine('inv')).earned).toBe(90);
  });
  test('rad etilgan taklif kun bermaydi', async () => {
    const r = await R.register('inv', db.students[1]);
    await R.reject(r.id);
    expect(db.referrals[0].status).toBe('rejected');
    expect(db.students[0].max_until).toBeNull();
  });
});
