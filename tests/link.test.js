// Nik ulash: Lichess to'liq profilni bermasa (429) ham ulanadi, Play'ga ham o'tadi.
const os = require('os'); const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-link-${process.pid}`);
process.env.EXT_POLL = 'off';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => Object.assign(Promise.resolve({ error: { message: "yo'q" } }), { limit: async () => ({ error: { message: "yo'q" } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async () => null, list: async () => [], saveProfile: jest.fn(async () => {}), owner: async () => null }));
jest.mock('../src/models/Student', () => ({ findByTelegramId: async (id) => ({ id: 's1', telegram_id: id, lichess_id: null, status: 'approved' }), update: jest.fn(async () => {}), updateRating: jest.fn(async () => {}) }));
jest.mock('../src/play/auth', () => ({ verifyInitData: () => ({ id: 77 }), devUser: () => null }));
jest.mock('../src/play/players', () => ({ byTelegram: async (id) => (id === 77 ? { id: 'P77', telegram_id: 77 } : null), getPlayers: async () => new Map([['P77', { id: 'P77', telegram_id: 77 }]]), isMax: () => false, isPro: () => false, hasPro: () => false, ensurePlayer: async () => ({ id: 'P77' }) }));

const express = require('express');
const store = require('../src/play/tahlil/store');
const X = require('../src/play/tahlil/external');
const Student = require('../src/models/Student');

const real = global.fetch; let hits; let mode; let base; let srv;
const J = (status, body) => ({ ok: status === 200, status, json: async () => body, text: async () => JSON.stringify(body) });
beforeAll(async () => {
  const app = express(); app.use(express.json()); app.use('/a', require('../src/routes/app'));
  srv = app.listen(0); base = `http://127.0.0.1:${srv.address().port}/a`;
  global.fetch = async (url, o) => {
    if (String(url).startsWith('http://127')) return real(url, o);
    hits.push(String(url));
    if (mode === 'down') return J(503, {});
    if (/users\/status/.test(url)) return J(200, /ali/.test(url) ? [{ id: 'ali_2012', name: 'Ali_2012' }] : []);
    if (/api\/user\//.test(url)) return J(429, {});
    return J(404, {});
  };
});
afterAll(() => { global.fetch = real; srv.close(); });
beforeEach(() => { hits = []; mode = ''; store._reset(); Student.update.mockClear(); });
const link = async (b) => { const r = await real(`${base}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return [r.status, await r.json()]; };

test('Lichess 429: yengil so\'rov bilan tekshirib ulaydi va Play\'ga ham o\'tkazadi', async () => {
  const [st, r] = await link({ site: 'lichess', username: 'https://lichess.org/@/ali_2012' });
  expect(st).toBe(200);
  expect(r).toMatchObject({ success: true, linked: 'Ali_2012', profile: null });
  expect(Student.update).toHaveBeenCalledWith('s1', { lichessId: 'Ali_2012' });
  expect(hits.filter((u) => /api\/user\//.test(u))).toHaveLength(1); // 429 da qayta-qayta so'ramaydi
  await new Promise((r2) => setTimeout(r2, 20));
  expect(X.linksOf('P77').lichess.user).toBe('Ali_2012');
});

test('yo\'q nik: topilmadi deydi, hech narsa saqlanmaydi', async () => {
  const [st, r] = await link({ site: 'lichess', username: 'yoqodam' });
  expect(st).toBe(404); expect(r.message).toMatch(/topilmadi/);
  expect(Student.update).not.toHaveBeenCalled();
});

test('sayt umuman javob bermasa: aniq xabar; ilova telefondan tekshirgach baribir ulanadi', async () => {
  mode = 'down';
  const [st, r] = await link({ site: 'lichess', username: 'Ali_2012' });
  expect([st, r.code]).toEqual([502, 'upstream']); expect(r.message).toMatch(/Lichess hozir javob bermadi \(kod 503\)/);
  const [st2, r2] = await link({ site: 'lichess', username: 'Ali_2012', checked: true });
  expect([st2, r2.linked]).toEqual([200, 'Ali_2012']);
});

test('Play botida ham 429 da ulanadi', async () => {
  expect(await X.link('P9', 'lichess', '@ali_2012')).toEqual({ ok: true, user: 'Ali_2012' });
  expect(await X.link('P9', 'lichess', 'yoqodam')).toEqual({ ok: false, code: 'none' });
});
