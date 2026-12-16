// AI_BOT yozilsa: maktab botidagi AI o'chadi, shaxsiy chatda Bekzod AI ga yo'naltiradi, guruhda jim turadi
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';
process.env.AI_BOT = '@BekzodAI_bot';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({}) } }));
const aiBot = require('../src/bot/aiHandler');
const groupHw = require('../src/bot/groupHomework');

const ctxOf = (chatType, text) => {
  const replies = [];
  return { replies, from: { id: 5 }, chat: { id: 5, type: chatType }, botInfo: { id: 1, username: 'maktab_bot' },
    message: { message_id: 1, text }, reply: async (t, extra) => { replies.push({ t, extra }); } };
};

afterAll(() => { delete process.env.AI_BOT; });

test('shaxsiy chatda /ai — Bekzod AI ga havola', async () => {
  const ctx = ctxOf('private', '/ai salom');
  expect(await aiBot.handle(ctx)).toBe(true);
  expect(ctx.replies[0].t).toContain('@BekzodAI_bot');
  expect(JSON.stringify(ctx.replies[0].extra)).toContain('https://t.me/BekzodAI_bot');
});

test('guruhda maktab boti AI javob bermaydi va vazifa rasmini tekshirmaydi', async () => {
  const ctx = ctxOf('supergroup', '/ai savol');
  expect(await aiBot.handle(ctx)).toBe(false);
  expect(ctx.replies.length).toBe(0);
  ctx.message.photo = [{ file_id: 'x' }]; ctx.message.caption = 'vazifa';
  expect(await groupHw.handle(ctx)).toBe(false);
});

test('AI tugmasi bosilsa ham yo\'naltiradi', async () => {
  const ctx = ctxOf('private', '');
  await aiBot.start(ctx);
  expect(ctx.replies[0].t).toContain('@BekzodAI_bot');
});
