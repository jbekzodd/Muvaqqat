// Soat: internet kechikishi qaytariladi (oldindan yurish deyarli vaqt olmaydi), do'st o'yini "Boshlash"siz ochiladi
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ upsert: async () => ({}), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }));
jest.mock('../src/play/players', () => ({ getPlayers: async () => new Map(), publicPlayer: (p) => p, applyRating: async () => ({ white: 0, black: 0 }) }));

const G = require('../src/play/games');
const made = [];
const create = G.create;
G.create = async (o) => { const g = await create(o); made.push(g); return g; };
afterAll(() => { for (const g of made) { clearTimeout(g.timer); clearTimeout(g.startTimer); clearTimeout(g.readyTimer); } });

const play = async (g, who, uci, think, at) => {
  const spy = jest.spyOn(Date, 'now').mockReturnValue(at);
  try { await G.move(g, who, uci, think); } finally { spy.mockRestore(); }
};

describe('soat va kechikish', () => {
  test('ikki tomon yurgach soat yuradi; tarmoq kechikishi 1 soniyagacha qaytariladi', async () => {
    const g = await G.create({ creatorId: 'W', timeBase: 180, inc: 0, whiteId: 'W', blackId: 'B', ready: false });
    const t0 = 1_000_000;
    await play(g, 'W', 'e2e4', 0, t0);
    await play(g, 'B', 'e7e5', 0, t0 + 500); // soat shu yerdan yuradi (oq navbatda)
    // Oq telefonida 100 ms o'yladi, lekin server 700 ms keyin oldi (600 ms tarmoq) — faqat 100 ms ketadi
    await play(g, 'W', 'g1f3', 100, t0 + 500 + 700);
    expect(g.whiteMs).toBe(180000 - 100);
    // Kechikish 1 soniyadan ko'p bo'lsa — faqat 1 soniya qaytariladi
    await play(g, 'B', 'b8c6', 0, t0 + 1200 + 3000);
    expect(g.blackMs).toBe(180000 - 2000);
    // think yuborilmasa (eski ilova) — to'liq server vaqti
    await play(g, 'W', 'f1c4', null, t0 + 4200 + 400);
    expect(g.whiteMs).toBe(180000 - 100 - 400);
  });

  test("qoidaga zid yurish soatga ta'sir qilmaydi", async () => {
    const g = await G.create({ creatorId: 'W', timeBase: 60, inc: 2, whiteId: 'W', blackId: 'B', ready: false });
    await play(g, 'W', 'e2e4', 0, 10_000);
    await play(g, 'B', 'e7e5', 0, 10_100);
    await expect(play(g, 'W', 'e1e3', 0, 11_100)).rejects.toThrow();
    expect(g.whiteMs).toBe(60000);
  });

  test("do'st lobbisi: ikkinchi odam kirishi bilan o'yin ochiladi, \"Boshlash\" kutilmaydi", async () => {
    const g = await G.create({ creatorId: 'A', timeBase: 300, inc: 0, code: '12345678' });
    expect(g.status).toBe('waiting');
    await G.join(g, 'Z');
    expect(g.status).toBe('active');
    expect(G.pendingReady(g)).toBe(false);
    expect(G.openLobbies().some((x) => x.id === g.id)).toBe(false);
    clearTimeout(g.startTimer);
  });

  test("ochiq o'yinlar ro'yxatida faqat kutayotgan lobbilar", async () => {
    const g = await G.create({ creatorId: 'A', timeBase: 300, inc: 0, code: '87654321' });
    expect(G.openLobbies().map((x) => x.id)).toContain(g.id);
  });
});
