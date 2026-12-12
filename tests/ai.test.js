// AI yordamchi: limit, rasm/matn yuborish, guruhda kimga qaratilgani.
// Haqiqiy AI'ga ham, bazaga ham ulanmaydi.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';

const log = [];
jest.mock('../src/config/database', () => ({
  supabase: {
    from: () => ({
      select: () => ({ like: (k, pat) => Promise.resolve({ count: log.filter((x) => x.startsWith(pat.replace('%', ''))).length, error: null }) }),
      insert: (row) => { log.push(row.key); return Promise.resolve({ error: null }); }
    })
  }
}));

const ai = require('../src/services/aiHelper');
const calls = [];
ai._setClient({ beta: { messages: { create: async (body) => { calls.push(body); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Otga qarang.' }] }; } } } });

test('savol va rasm yuboriladi, javob qaytadi', async () => {
  const r = await ai.ask({ tgId: 7, text: 'Qanday yuraman?', image: { data: 'AAA', mediaType: 'image/jpeg' } });
  expect(r.ok).toBe(true);
  expect(r.text).toBe('Otga qarang.');
  const body = calls[0];
  expect(body.messages[0].content[0].type).toBe('image');
  expect(body.system).toMatch(/AYTMA/);
  expect(body.fallbacks).toBe('default');
});

test('kunlik limit ishlaydi', async () => {
  for (let i = 0; i < ai.DAILY_LIMIT; i++) log.push(`ai:9:${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())}:${i}`);
  const r = await ai.ask({ tgId: 9, text: 'x' });
  expect(r).toEqual({ ok: false, reason: 'limit' });
});

test('guruhda faqat /ai, eslatish yoki botga javob qaratilgan', () => {
  const h = require('../src/bot/aiHandler');
  const base = { botInfo: { id: 1, username: 'LivoChess_bot' }, from: { id: 5 } };
  const g = (message) => ({ ...base, chat: { type: 'supergroup' }, message });
  expect(h.addressed(g({ text: 'salom hammaga' }))).toBe(false);
  expect(h.addressed(g({ text: '/ai bu nima?' }))).toBe(true);
  expect(h.addressed(g({ text: '@livochess_bot yordam bering' }))).toBe(true);
  expect(h.addressed(g({ text: 'tushunmadim', reply_to_message: { from: { id: 1 } } }))).toBe(true);
  expect(h.addressed(g({ photo: [{}], caption: 'mana' }))).toBe(false);
  expect(h.addressed(g({ photo: [{}], caption: '/ai tekshiring' }))).toBe(true);
  const p = (message) => ({ ...base, chat: { type: 'private' }, message });
  expect(h.addressed(p({ text: 'salom' }))).toBe(false);
  expect(h.addressed(p({ photo: [{}] }))).toBe(true);
  h._modes.set(5, Date.now() + 60000);
  expect(h.addressed(p({ text: 'salom' }))).toBe(true);
});
