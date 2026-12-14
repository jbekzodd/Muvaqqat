// Guruhda vazifa rasmi qachon qabul qilinadi
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({}) } }));
const { HW_WORD, handle } = require('../src/bot/groupHomework');

test('izohdagi vazifa so\'zi taniladi', () => {
  for (const t of ['vazifa', '#vazifa', '/vazifa', '/vazifa@LivoChess_bot', 'Uyga vazifa 3-dars', 'mana vazifa!']) expect(HW_WORD.test(t)).toBe(true);
  for (const t of ['', 'salom', 'vazifalar ro\'yxati qani']) expect(HW_WORD.test(t)).toBe(false);
});

test('shaxsiy chatdagi yoki izohsiz rasm guruh vazifasi emas', async () => {
  const base = { from: { id: 5 }, botInfo: { id: 1 } };
  expect(await handle({ ...base, chat: { type: 'private' }, message: { photo: [{}], caption: 'vazifa' } })).toBe(false);
  expect(await handle({ ...base, chat: { type: 'supergroup' }, message: { photo: [{}], caption: 'mana' } })).toBe(false);
  expect(await handle({ ...base, chat: { type: 'supergroup' }, message: { text: 'vazifa' } })).toBe(false);
});

describe('Izohlarda havola taqiqlanadi', () => {
  const { _LINK_RE } = require('../src/play/feed');
  it('havola va @nomni ushlaydi', () => {
    expect(_LINK_RE.test('zo\'r partiya t.me/abc')).toBe(true);
    expect(_LINK_RE.test('@spam_kanal')).toBe(true);
    expect(_LINK_RE.test('https://x.uz')).toBe(true);
    expect(_LINK_RE.test('Ajoyib mat! Of7 kuchli yurish')).toBe(false);
  });
});
