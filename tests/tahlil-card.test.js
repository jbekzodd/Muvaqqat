// Lichess/Chess.com partiyasi: rasmli karta, ko'rinadigan matn, zaxira matn va takror bosish.
const os = require('os');
const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-tahlil-card-${process.pid}`);
process.env.EXT_POLL = 'off';
process.env.TAHLIL_VIDEO = 'off';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: "yo'q" } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async () => null, list: async () => [] }));
const mockMe = { id: 'M', name: 'Max', rating: 1500, telegram_id: 7 };
jest.mock('../src/play/players', () => ({ getPlayers: async () => new Map([['M', mockMe]]), isPro: () => true, hasPro: () => true, isMax: () => true }));

const { Chess } = require('chess.js');
const T = require('../src/play/tahlil');
const store = require('../src/play/tahlil/store');
const E = require('../src/play/engine');
const engineRoute = require('../src/routes/engine');

// Oq 4-yurishda ferzni bepul beradi: baho keskin tushadi
const moves = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6'.split(' ');
let calls = 0;
const engine = async (fen) => {
  calls++;
  const c = new Chess(fen); const n = (c.moveNumber() - 1) * 2 + (c.turn() === 'b' ? 1 : 0);
  const white = n >= 7 ? -500 : 20;
  const m = c.moves({ verbose: true })[0];
  return { move: m.from + m.to, score: c.turn() === 'w' ? white : -white };
};
const game = (id) => ({ source: 'lichess', extId: id, url: `https://lichess.org/${id}`, startFen: null, moves, times: null, lefts: null, white: { name: 'Ali', rating: 1500 }, black: { name: 'Vali', rating: 1600 }, me: 'w', result: '0-1', reason: 'resign', tc: '3+0', rated: true, at: Date.now() });

let sent; let failPhoto;
beforeAll(() => T.init({ username: 'TestBot', telegram: {
  sendPhoto: async (chat, src, extra) => { if (failPhoto) throw new Error('rasm ketmadi'); sent.push({ k: 'photo', chat, img: src.source, ...extra }); return { message_id: 1 }; },
  sendMessage: async (chat, text) => { sent.push({ k: 'msg', chat, text }); return { message_id: 2 }; }
} }));
beforeEach(() => { sent = []; failPhoto = false; calls = 0; store._reset(); });

test('rasm + qisqa matn keladi; xato va yaxshirog\'i ko\'rsatiladi', async () => {
  await T.processExternal({ id: 'lc-aaaa1111', playerId: 'M', g: game('aaaa1111'), at: Date.now() }, { engine });
  expect(sent).toHaveLength(1);
  expect(sent[0].k).toBe('photo');
  expect(sent[0].img.slice(0, 2).toString('hex')).toBe('ffd8'); // JPEG
  expect(sent[0].caption).toMatch(/Lichess'da <b>Vali<\/b> \(1600\) bilan o'ynadingiz va yutqazdingiz/);
  expect(sent[0].caption).toMatch(/4\.Ng5\?\? → <b>/);
  expect(sent[0].caption.length).toBeLessThanOrEqual(1024);
  expect(store.usedToday('M')).toBe(1);
});

test('rasm ketmasa ham to\'liq matnli tahlil yetib boradi', async () => {
  failPhoto = true;
  await T.processExternal({ id: 'lc-bbbb1111', playerId: 'M', g: game('bbbb1111'), at: Date.now() }, { engine });
  expect(sent.map((s) => s.k)).toEqual(['msg']);
  expect(sent[0].text).toMatch(/Partiya tahlili/);
});

test('shu partiya ikkinchi marta so\'ralsa qayta hisoblanmaydi va limit yeyilmaydi; ulangandagi birinchi tahlil ham bepul', async () => {
  const job = { id: 'lc-cccc1111', playerId: 'M', g: game('cccc1111'), at: Date.now(), free: true };
  await T.processExternal(job, { engine });
  expect(store.usedToday('M')).toBe(0);
  const n = calls;
  await T.processExternal(job, { engine });
  expect(calls).toBe(n);
  expect(sent).toHaveLength(2);
});

test('dvigatel: 19 asosiy, 18 zaxira; brauzer uchun ikkalasi ham beriladi', () => {
  expect(E.ENGINES.map((e) => e.major)).toEqual([19, 18]);
  expect(Object.keys(engineRoute.FILES)).toEqual(['sf19.js', 'sf19.wasm', 'sf18.js', 'sf18.wasm']);
  expect(engineRoute.FILES['sf19.wasm'].url).toMatch(/stockfish-19-lite-single\.wasm$/);
});
