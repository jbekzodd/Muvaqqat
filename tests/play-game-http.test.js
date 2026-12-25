// Tugagan partiyani oddiy so'rov bilan olish: ilova jonli ulanishni kutmasdan doskani ko'rsatadi.
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_KEY ||= 'test-key';
process.env.BOT_TOKEN ||= '123456:TEST';
process.env.EXT_POLL = 'off';
const mockGames = {
  done12345: { id: 'done12345', status: 'finished' }, live12345: { id: 'live12345', status: 'active' }
};
jest.mock('../src/play/games', () => ({ ...jest.requireActual('../src/play/games'),
  get: async (id) => mockGames[id] || null,
  view: async (g) => ({ id: g.id, status: g.status, moves: ['e4'], fen: 'x', white: { id: '1', name: 'Ali Valiyev', rating: 1500 }, black: { id: '2', name: 'Hasan Husanov', rating: 1400 }, chat: [{ text: 'salom' }] }) }));

let server; let base;
beforeAll(async () => { server = require('../src/app').listen(0); base = `http://127.0.0.1:${server.address().port}/api/play/game/`; });
afterAll(() => server.close());

test('tugagan partiya: kirmagan odamga familiya va chat ko\'rinmaydi', async () => {
  const r = await fetch(base + 'done12345'); const j = await r.json();
  expect(r.status).toBe(200); expect(j.game.moves).toEqual(['e4']); expect(j.game.chat).toEqual([]);
  expect(JSON.stringify(j)).not.toMatch(/Valiyev|Husanov|salom/);
});
test('ilovaga kirgan o\'yinchiga to\'liq ko\'rinadi', async () => {
  const j = await (await fetch(base + 'done12345', { headers: { 'x-dev': 'Ali' } })).json();
  expect(j.game.white.name).toBe('Ali Valiyev'); expect(j.game.chat).toHaveLength(1);
});
test('davom etayotgan, yo\'q va buzuq partiya berilmaydi', async () => {
  for (const id of ['live12345', 'yoq12345', 'a%27b--%20x']) expect((await fetch(base + id)).status).toBe(404);
});
