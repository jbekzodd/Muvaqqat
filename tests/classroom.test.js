// Ustoz saytidagi "Jonli dars" bo'limi: ochish, taklif, kuzatish, yopish va kim nimaga haqli
const mockSent = [];
const mockMembers = [
  { id: '1', name: 'A', telegram_id: 11, status: 'approved' }, { id: '2', name: 'B', telegram_id: 22, status: 'pending' },
  { id: '3', name: 'C', telegram_id: null, status: 'approved' }, { id: '4', name: 'D', telegram_id: 44, status: 'approved' }
];
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ upsert: () => Promise.resolve({ error: null }) }) } }));
jest.mock('../src/bot', () => ({ bot: { telegram: { sendMessage: async (id, text, x) => { if (id === 44) throw new Error('bloklagan'); mockSent.push([id, text, x]); } } } }));
jest.mock('../src/services/groups', () => ({
  get: async (id) => (id === 'g1' ? { id, name: 'Sinov', teacher_id: 'u1', memberIds: ['1', '2', '3', '4'] } : null),
  members: async () => mockMembers
}));
const express = require('express');
const R = require('../src/class/rooms');

const STAFF = {
  owner: { id: 'u0', name: 'Ega', role: 'owner', active: true, permissions: [] },
  ustoz: { id: 'u1', name: 'Ustoz <b>', role: 'teacher', active: true, permissions: [] },
  boshqa: { id: 'u2', name: 'Boshqa', role: 'teacher', active: true, permissions: [] },
  xodim: { id: 'u3', name: 'Xodim', role: 'staff', active: true, permissions: [] }
};
let server; let call;
beforeAll((done) => {
  process.env.SERVER_URL = 'https://sinov.example';
  const app = express(); app.use(express.json());
  app.use((req, res, next) => { req.staff = STAFF[req.get('x-kim')]; next(); });
  app.use('/class', require('../src/routes/classroom'));
  server = app.listen(0, () => {
    const base = `http://localhost:${server.address().port}/class`;
    call = async (kim, method, path = '', body) => { const r = await fetch(base + path, { method, headers: { 'x-kim': kim, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { st: r.status, ...(await r.json()) }; };
    done();
  });
});
afterAll((done) => { for (const r of [...R._rooms.values()]) R.close(r); server.close(done); });

test('ustoz ochadi, taklif faqat tasdiqlangan o\'quvchilarga ketadi, boshqalar chegaralangan', async () => {
  expect((await call('xodim', 'GET')).st).toBe(403);
  expect((await call('boshqa', 'POST', '', { groupId: 'g1' })).st).toBe(403);
  const made = await call('ustoz', 'POST', '', { groupId: 'g1' });
  expect(made.st).toBe(201);
  const { code } = made.room;
  expect(made.url).toMatch(new RegExp(`^/class/\\?r=${code}#h=`));

  const inv = await call('ustoz', 'POST', `/${code}/invite`);
  expect(inv).toMatchObject({ sent: 1, total: 2 }); // biri botni bloklagan
  expect(mockSent[0][0]).toBe(11);
  expect(mockSent[0][1]).toContain('Ustoz &lt;b&gt;');
  expect(mockSent[0][2].reply_markup.inline_keyboard[0][0].web_app.url).toBe(`https://sinov.example/class/?r=${code}`);

  expect((await call('boshqa', 'POST', `/${code}/invite`)).st).toBe(404);
  expect((await call('boshqa', 'GET', `/${code}/open`)).st).toBe(404);
  expect((await call('boshqa', 'DELETE', `/${code}`)).st).toBe(404);
  expect((await call('boshqa', 'GET', `/${code}/watch`)).url).toMatch(/#w=/);
  expect((await call('ustoz', 'GET', `/${code}/watch`)).url).toMatch(/#h=/);
  expect((await call('owner', 'GET')).rooms[0]).toMatchObject({ code, mine: false });
  expect((await call('owner', 'DELETE', `/${code}`)).success).toBe(true);
  expect(R.get(code)).toBeNull();
});
