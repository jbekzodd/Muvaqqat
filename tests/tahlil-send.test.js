// O'yindan keyingi tahlil xabarlari: matn darhol keladi, video keyin (o'sha xabarga javob qilib).
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-tahlil-send-${process.pid}`);
process.env.EXT_POLL = 'off';
process.env.TAHLIL_CLIP = 'off'; // animatsiya tests/clip.test.js da
process.env.TAHLIL_VIDEO = 'full';

jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: 'yo\'q' } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async () => null, list: async () => [] }));
const mockPlayers = new Map([
  ['W', { id: 'W', name: 'Oq', rating: 1500, telegram_id: 11, pro_until: new Date(Date.now() + 864e5).toISOString() }],
  ['B', { id: 'B', name: 'Qora', rating: 1400, telegram_id: 22, pro_until: null }]
]);
jest.mock('../src/play/players', () => ({
  getPlayers: async (ids) => new Map(ids.filter((i) => mockPlayers.has(i)).map((i) => [i, mockPlayers.get(i)])),
  isPro: (p) => !!p?.pro_until, hasPro: (p) => !!p?.pro_until, isMax: () => false, isStudent: (p) => !!p?.student
}));
var mockDelay = 0;
jest.mock('../src/play/tahlil/video', () => ({
  render: async (spec, { outDir, name }) => {
    const fs = require('fs'); const path = require('path');
    await new Promise((r) => setTimeout(r, mockDelay));
    fs.mkdirSync(outDir, { recursive: true });
    const mp4 = path.join(outDir, name + '.mp4'); fs.writeFileSync(mp4, 'x');
    return { mp4, duration: 12 };
  }
}));

const { Chess } = require('chess.js');
const store = require('../src/play/tahlil/store');
const T = require('../src/play/tahlil');

const engine = async (fen) => {
  const c = new Chess(fen); const first = c.moves({ verbose: true })[0];
  return { move: first ? first.from + first.to : null, score: 0 };
};
const moves = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4'.split(' ');
const job = (id) => ({ id, whiteId: 'W', blackId: 'B', moves, result: '1-0', reason: 'resign', rated: true, timeBase: 300, inc: 0, focus: { w: null, b: null }, at: Date.now() });

describe('tahlil xabarlari', () => {
  let calls;
  const tg = {
    sendMessage: async (chat, text) => { calls.push({ k: 'msg', chat, at: Date.now() }); return { message_id: 100 + calls.length }; },
    sendVideo: async (chat, src, extra) => { calls.push({ k: 'video', chat, reply: extra.reply_parameters?.message_id }); },
    sendAnimation: async () => {}
  };
  beforeAll(() => T.init({ telegram: tg, username: 'TestBot' }));
  beforeEach(() => { calls = []; store._reset(); mockDelay = 0; });

  test('matn videoni kutmaydi; video keyin o\'sha xabarga javob bo\'lib keladi', async () => {
    mockDelay = 400;
    await T.process_(job('g1'), { engine });
    // process_ tugaganda ikkala o'yinchiga matn ketgan, video hali yo'q
    expect(calls.filter((c) => c.k === 'msg').map((c) => c.chat).sort()).toEqual([11, 22]);
    expect(calls.some((c) => c.k === 'video')).toBe(false);
    await new Promise((r) => setTimeout(r, 1200));
    const vids = calls.filter((c) => c.k === 'video');
    expect(vids.map((v) => v.chat).sort()).toEqual([11, 22]);
    expect(vids.every((v) => v.reply >= 101)).toBe(true);
  });

  test('Pro: kuniga 10 ta to\'liq tahlil, keyin qisqa xulosa', async () => {
    for (let i = 0; i < 10; i++) store.useOne('W');
    await T.process_(job('g2'), { engine });
    await new Promise((r) => setTimeout(r, 300));
    // Oq (Pro) limitni tugatgan — faqat qisqa xabar, video yo'q; Qora (bepul) — bugungi 1 tasi
    expect(calls.filter((c) => c.chat === 11 && c.k === 'video')).toHaveLength(0);
    expect(calls.filter((c) => c.chat === 22 && c.k === 'video')).toHaveLength(1);
  });
  test("o'quvchiga kuniga 5 ta to'liq tahlil, oddiy bepul o'yinchiga 1 ta", async () => {
    const st = { id: 'OQ', telegram_id: 900001, student: true }; const fr = { id: 'BP', telegram_id: 900002 };
    expect((await T.entitled(st)).cap).toBe(5); expect((await T.entitled(fr)).cap).toBe(1);
    for (let i = 0; i < 5; i++) { expect((await T.entitled(st)).full).toBe(true); store.useOne('OQ'); }
    expect((await T.entitled(st)).full).toBe(false);
  });
});
