// Havola bilan botga kirish: /start d_, g_, m_ va /taklif haqiqiy bot orqali, Telegram o'rniga yozib oluvchi
process.env.PLAY_BOT_TOKEN = '1:sinov';
const mockKnown = new Set();
jest.mock('../src/config/database', () => ({ supabase: { from: () => { throw new Error('bazaga bormasin'); } } }));
jest.mock('../src/play/players', () => ({ ANON_IDS: new Set(), topPlayers: jest.fn(), findByUsername: jest.fn(), grantPro: jest.fn(), refreshPodium: jest.fn(),
  byTelegram: jest.fn(async (id) => (mockKnown.has(id) ? { id: `p${id}` } : null)),
  ensurePlayer: jest.fn(async (u) => { mockKnown.add(u.id); return { id: `p${u.id}`, name: u.first_name }; }), getPlayer: jest.fn(async (id) => ({ id, name: 'Ali', rating: 1200 })) }));
jest.mock('../src/play/games', () => ({ events: new (require('events'))(), get: jest.fn(async (id) => ({ id, status: id === 'kutadi' ? 'waiting' : 'finished', creatorId: 'host-1', timeBase: 180, inc: 2 })), view: jest.fn(async () => ({ white: { name: 'Ali' } })) }));
jest.mock('../src/play/matches', () => ({ get: jest.fn(async (id) => ({ id, challenger_id: 'host-2', status: 'proposed', start_at: new Date().toISOString() })), fmtTime: () => '18:00', tc: () => '3+2', WAIT_MIN: 5 }));
jest.mock('../src/play/taklif', () => ({ ...jest.requireActual('../src/play/taklif'), register: jest.fn(async (p, id) => ({ id, name: 'Ali <b>' })), state: jest.fn(async () => ({ days: 2, bonus: { 3: 7, 10: 30 }, n: 0, kut: 0, link: 'L', share: 'https://t.me/share' })) }));
const taklif = require('../src/play/taklif');
const { playBot } = require('../src/play/bot');
let out; let n = 0;
beforeEach(() => { out = []; taklif.register.mockClear(); playBot.botInfo = { id: 1, is_bot: true, username: 'LivoChessPlay_bot' };
  const P = Object.getPrototypeOf(Object.getPrototypeOf(playBot.telegram)); jest.spyOn(P, 'callApi').mockImplementation(async (m, a) => { out.push(JSON.stringify(a)); return { message_id: 1 }; }); });
const write = (id, text) => playBot.handleUpdate({ update_id: ++n, message: { message_id: n, date: 1, chat: { id, type: 'private' }, from: { id, first_name: 'Vali', is_bot: false }, text, entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } });

test("yangi odam do'st havolasi bilan kirsa, taklif yoziladi va xabar chiqadi", async () => {
  await write(10, '/start d_host-9'); expect(taklif.register).toHaveBeenCalledWith(expect.objectContaining({ id: 'p10' }), 'host-9');
  expect(out.join()).toContain('Ali &lt;b&gt;'); expect(out.join()).toContain('2 kun LIVO Pro');
});
test('oldin kirgan odam uchun yozilmaydi', async () => { await write(10, '/start d_host-9'); expect(taklif.register).not.toHaveBeenCalled(); });
test("o'yinga chaqiruv havolasi ham taklif hisoblanadi, tugagan o'yinniki emas", async () => {
  await write(11, '/start g_kutadi'); expect(taklif.register).toHaveBeenCalledWith(expect.anything(), 'host-1');
  await write(12, '/start g_tugagan'); expect(taklif.register).toHaveBeenCalledTimes(1);
  await write(13, '/start m_kelishuv'); expect(taklif.register).toHaveBeenLastCalledWith(expect.anything(), 'host-2');
});
test('oddiy /start taklif yozmaydi, /taklif tugma bilan javob beradi', async () => {
  await write(14, '/start'); expect(taklif.register).not.toHaveBeenCalled();
  out = []; await write(14, '/taklif'); expect(out.join()).toContain("Do'stimni chaqirish"); expect(out.join()).toContain('30 kun');
});
