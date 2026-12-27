const crypto = require('crypto'); const http = require('http'); const express = require('express');
let kv = null; const rows = [];
const mockDb = { from: (t) => { const f = {}; const q = { select: () => q, eq: (k, v) => { f[k] = v; return q; }, maybeSingle: async () => ({ data: kv }), insert: async (r) => { rows.push({ id: rows.length + 1, ...r }); return {}; }, update: (r) => ({ eq: async (_, id) => { Object.assign(rows.find((x) => x.id === id), r); return {}; } }), then: (ok) => ok({ data: t === 'studies' ? rows.filter((r) => r.staff_id === f.staff_id && (!f['data->>id'] || r.data.id === f['data->>id'])) : [] }) }; return q; } };
jest.mock('../src/config/database', () => ({ get supabase() { return mockDb; } }));
const app = express(); app.use(express.json()); app.use('/k', require('../src/routes/kitobYukla'));
const book = JSON.stringify({ livo: 'kitob', id: 'b2-plus', title: '2-bosqich · Plus', topics: [{ no: 1 }], pages: { 4: { ex: [1, 2] } } }); const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
let srv; let B; beforeAll((d) => { srv = http.createServer(app).listen(0, () => { B = `http://127.0.0.1:${srv.address().port}/k`; d(); }); }); afterAll((d) => { srv.close(d); });
const post = (body) => fetch(B, { method: 'POST', headers: { 'content-type': 'text/plain' }, body });
test("ruxsat yo'q yoki muddati o'tgan bo'lsa yopiq", async () => {
  expect((await fetch(B)).status).toBe(404); expect((await post(book)).status).toBe(404);
  kv = { data: { sha: [sha(book)], until: Date.now() - 1 } }; expect((await post(book)).status).toBe(404); expect(rows).toHaveLength(0);
});
test('faqat izi yozilgan fayl saqlanadi, qayta yuklash ikkilantirmaydi', async () => {
  kv = { data: { sha: [sha(book)], until: Date.now() + 60000 } }; expect((await fetch(B)).status).toBe(200);
  expect((await post(book.replace('Plus', 'Pluz'))).status).toBe(403); expect(rows).toHaveLength(0);
  expect(await (await post(book)).text()).toMatch('1 mavzu, 2 mashq saqlandi'); expect((await post(book)).status).toBe(200); expect(rows).toHaveLength(1); expect(rows[0].staff_id).toBe('livo:kitob');
});
