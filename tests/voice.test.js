// Ovozlar: tahlil matni shablondan yig'iladi, kunlik cheklov ishlaydi, kalitlar to'g'ri
jest.mock('../src/utils/logger', () => ({ info: () => {}, warn: () => {}, error: () => {} }));

const voice = require('../src/play/voice');

describe('voice', () => {
  const OLD = { ...process.env };
  afterEach(() => { process.env = { ...OLD }; voice._reset(); jest.restoreAllMocks(); });

  test('76 ta gap kaliti bor (6 tasi start uchun) va faqat ular qabul qilinadi', () => {
    expect(Object.keys(voice.LINES)).toHaveLength(76);
    expect(voice.isKey('07-masalalar')).toBe(true);
    expect(voice.isKey('d01-italyan')).toBe(true);
    expect(voice.isKey('../secret')).toBe(false);
    expect(voice.isKey('99-yoq')).toBe(false);
  });

  test("yurishlar o'zbekcha o'qiladi", () => {
    expect(voice.sanWords('Nxe5')).toBe("ot bilan e beshdagi donani oldi.");
    expect(voice.sanWords('e4')).toBe("piyodani e to'rtga surdi.");
    expect(voice.sanWords('O-O')).toBe('qisqa rokirovka qildi.');
    expect(voice.sanWords('Qh7#')).toBe('ferzni h yettiga surdi. Mat!');
    expect(voice.sanWords('e8=Q+')).toBe('piyodani e sakkizga surib, ferzga aylantirdi. Shoh!');
  });

  test('tahlil matni debyut, 3 ta lahza va aniqlik bilan', () => {
    const t = voice.buildNarration({
      opening: 'd01-italyan',
      moments: [1, 2, 3, 4].map((n) => ({ n, color: 'b', san: 'Bxd1', kind: 'blunder', best: 'dxe5' })),
      acc: { w: 91.4, b: 72.8 }
    });
    expect(t).toContain('Italyan partiyasi bilan boshlandi');
    expect((t.match(/yurishda/g) || []).length).toBe(3);
    expect(t).toContain('oqlar 91 foiz, qoralar 73 foiz');
  });

  test("foydalanuvchi matni ovozga o'tmaydi", () => {
    const t = voice.buildNarration({ opening: 'yomon matn', moments: [{ n: 1, san: 'salom dunyo', kind: 'hack' }] });
    expect(t).not.toContain('yomon matn');
    expect(t).not.toContain('salom dunyo');
  });

  test("jonli ovoz kalitsiz yoki o'chiq bo'lsa ishlamaydi", async () => {
    delete process.env.ELEVENLABS_API_KEY; process.env.VOICE_LIVE = '1';
    await expect(voice.live({ playerId: 'p1', pro: false, input: {} })).rejects.toMatchObject({ code: 'off' });
  });

  test('bepul foydalanuvchiga kuniga 1 ta jonli tahlil', async () => {
    process.env.ELEVENLABS_API_KEY = 'x'; process.env.VOICE_LIVE = '1';
    global.fetch = jest.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    await voice.live({ playerId: 'p1', pro: false, input: { moments: [] } });
    await expect(voice.live({ playerId: 'p1', pro: false, input: { opening: 'd03-sitsiliya' } })).rejects.toMatchObject({ code: 'limit' });
    // Pro'da 5 ta
    for (let i = 0; i < 5; i++) await voice.live({ playerId: 'p2', pro: true, input: { moments: [{ n: i + 1, color: 'w', san: 'e4', kind: 'mistake' }] } });
    await expect(voice.live({ playerId: 'p2', pro: true, input: { opening: 'd05-karo-kann' } })).rejects.toMatchObject({ code: 'limit' });
  });

  test('bir xil tahlil qayta pul olmaydi (kesh)', async () => {
    process.env.ELEVENLABS_API_KEY = 'x'; process.env.VOICE_LIVE = '1';
    global.fetch = jest.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
    const input = { opening: 'd02-ispan' };
    await voice.live({ playerId: 'p3', pro: false, input });
    const again = await voice.live({ playerId: 'p3', pro: false, input });
    expect(again.cached).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
