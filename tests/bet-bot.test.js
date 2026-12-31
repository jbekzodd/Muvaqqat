// Kitobdagi QR kod: kimga ochiladi va rasm qanday tekshiriladi
const mock = { student: null, groups: [], hw: [], ai: true, read: null, graded: [] };
jest.mock('../src/config/database', () => ({ supabase: {} }));
jest.mock('../src/models/Student', () => ({ findByTelegramId: async () => mock.student }));
jest.mock('../src/services/groups', () => ({ groupsOfStudent: async () => mock.groups }));
jest.mock('../src/services/school', () => ({ isApproved: (s) => s.status === 'approved' }));
jest.mock('../src/services/aiHelper', () => ({ enabled: () => mock.ai, read: async (o) => { mock.asked = o; return mock.read; } }));
jest.mock('../src/services/kitoblar', () => { const real = jest.requireActual('../src/services/kitoblar'); const M = { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', k: 'm', ok: ['a1a8'], say: 'MAXFIY' };
  return { stageOf: real.stageOf, resolve: async (s) => real.readPayload(s), get: async (id) => (id === 'b2-plus' ? { id, short: 'Plus', pages: { 4: { bet: 4, title: 'Mat', ex: [M, M] } } } : null), homeworkOf: async () => mock.hw,
    grade: async (sid, id, bet, a, o) => { mock.graded.push([sid, a, o]); const ok = a.map((x) => !!x && real.judge(M, x)); return { ok, now: ok, ans: a.map((x) => x?.text || null), n: ok.filter(Boolean).length, total: 2, full: ok.every(Boolean), say: null, left: 2 }; } }; });
process.env.SERVER_URL = 'https://x.uz';
const B = require('../src/bot/betHomework');
let out; const ctx = (o = {}) => ({ from: { id: 7 }, chat: { id: 7, type: 'private' }, message: { text: '/start bet_b2-plus_4' }, reply: async (t, e) => { out.push([t, e]); return { message_id: out.length }; }, telegram: { deleteMessage: async () => {}, getFileLink: async () => 'http://f/x.jpg' }, ...o });
const photo = () => ctx({ message: { photo: [{ file_id: 'kichik', width: 90 }, { file_id: 'katta', width: 1280 }] } });
beforeEach(() => { out = []; B._pending.clear(); Object.assign(mock, { student: { id: 's1', status: 'approved' }, groups: [{ id: 'g1' }], hw: [{ id: 'b2-plus', bet: 4 }], ai: true, read: null, graded: [], asked: null }); global.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(3) }); });
const scan = async (o) => { const next = jest.fn(); await B.startMiddleware(ctx(o), next); return next; };

test('faqat ustoz ochgan o\'quvchiga: begona, tasdiqlanmagan va ochilmagan betda sababi aytiladi', async () => {
  mock.student = null; await scan(); expect(out[0][0]).toMatch(/ro'yxatdan o'ting/); expect(B._pending.size).toBe(0);
  mock.student = { id: 's1', status: 'pending' }; await scan(); expect(out[1][0]).toMatch(/tasdiqlamagan/);
  mock.student.status = 'approved'; mock.hw = []; await scan(); expect(out[2][0]).toMatch(/hali ochilmagan/); expect(B._pending.size).toBe(0);
  await scan({ message: { text: '/start bet_yoq_4' } }); expect(out[3][0]).toMatch(/topilmadi/);
  const next = await scan({ message: { text: '/start rabc' } }); expect(next).toHaveBeenCalled(); expect(await B.handle(photo())).toBe(false);
});
test('QR, keyin rasm: AI kalitni ko\'rmaydi, natija va xatolar aytiladi, javob oshkor bo\'lmaydi', async () => {
  await scan(); expect(out[0][0]).toMatch(/2-bosqich, /); expect(out[0][0]).toMatch(/rasmini shu yerga yuboring/); expect(JSON.stringify(out[0][1])).toMatch(/bet\.html\?b=b2-plus&p=4/);
  mock.read = { ok: true, text: '[{"n":1,"text":"♖a8#"},{"n":2,"text":"Ra7"}]' }; expect(await B.handle(photo())).toBe(true);
  expect(mock.asked.prompt).not.toMatch(/MAXFIY|a1a8|Ra8/); expect(mock.graded[0][0]).toBe('s1'); const t = out[out.length - 1][0]; expect(t).toMatch(/1 \/ 2/); expect(t).toMatch(/Qayta o'ylab ko'ring: 2/); expect(t).not.toMatch(/MAXFIY/);
  mock.read = { ok: true, text: '[{"n":1,"text":"Ra8"},{"n":2,"text":"R a8+"}]' }; await B.handle(photo()); expect(out[out.length - 1][0]).toMatch(/Hammasi to'g'ri/); expect(await B.handle(photo())).toBe(false);
});
test('rasm o\'qilmasa, limit tugasa yoki AI o\'chiq bo\'lsa telefonda yechish taklif qilinadi, natija yozilmaydi', async () => {
  await scan(); for (const [r, re] of [[{ ok: true, text: '[]' }, /topa olmadim/], [{ ok: false, reason: 'limit' }, /limiti tugadi/], [{ ok: false, reason: 'error' }, /o'qib bo'lmadi/]]) { mock.read = r; await B.handle(photo()); expect(out[out.length - 1][0]).toMatch(re); expect(JSON.stringify(out[out.length - 1][1])).toMatch(/bet\.html/); }
  mock.ai = false; await B.handle(photo()); expect(out[out.length - 1][0]).toMatch(/telefonda kiriting/); expect(mock.graded).toHaveLength(0);
  mock.hw = []; await B.handle(photo()); expect(out[out.length - 1][0]).toMatch(/ochilmagan/); // ustoz bekor qilgan bo'lsa
});
