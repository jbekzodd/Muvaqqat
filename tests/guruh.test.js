// /livo: guruhdagi PGN yoki havoladan video tahlil; shaxsiy chatga tashlangan PGN.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-guruh-${process.pid}`); process.env.EXT_POLL = 'off';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: "yo'q" } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async () => null, list: async () => [] }));
let mockTier = 'free';
jest.mock('../src/play/players', () => ({ ensurePlayer: async (u) => ({ id: `P${u.id}`, name: 'A', telegram_id: u.id }), byTelegram: async () => null, getPlayers: async () => new Map(), isStudent: () => false, isPro: () => mockTier !== 'free' && mockTier !== 'own', hasPro: () => mockTier !== 'free', isMax: () => mockTier === 'max', tierOfPlayer: () => ({ via: mockTier === 'own' ? 'student' : null }) }));
jest.mock('../src/play/engine', () => ({ analyse: async (fen) => { const { Chess } = require('chess.js'); const c = new Chess(fen); const m = c.moves({ verbose: true })[0]; const w = (c.moveNumber() - 1) * 2 + (c.turn() === 'b' ? 1 : 0) >= 7 ? -500 : 20; if (global.__engineFail) throw new Error('dvigatel'); await global.__gate; return { move: m.from + m.to, score: c.turn() === 'w' ? w : -w }; }, LOW_MAX: 1, setTight: () => {}, start: async () => {} }));
const PGN = require('../src/play/tahlil/pgn'); const T = require('../src/play/tahlil'); const G = require('../src/play/tahlil/guruh'); const store = require('../src/play/tahlil/store');

const body = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+ c6 7. dxc6 bxc6 0-1';
const full = `[Event "Game"]\n[White "Ali"]\n[Black "Vali"]\n[WhiteElo "1500"]\n[Result "0-1"]\n[TimeControl "300+3"]\n[Termination "Vali won by resignation"]\n\n${body}`;
const LIST = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6'.split(' ');

describe('PGN o\'qish', () => {
  test('sarlavhali, sarlavhasiz, izohli, variantli', () => {
    const a = PGN.parse(full); expect(a.moves).toEqual(LIST); expect(a).toMatchObject({ result: '0-1', reason: 'resign', tc: '5+3', white: { name: 'Ali', rating: 1500 } });
    expect(PGN.parse(`mana partiyam:\n${body}\nzo'r-a?`).moves).toEqual(LIST);
    expect(PGN.parse('1. e4 {yaxshi (x)} e5 $1 2. Nf3! (2. f4 exf4 (2... d5) 3. Nf3) 2... Nc6 3. Bc4 Nf6?! 4. Ng5 d5 *').moves).toHaveLength(8);
  });
  test('boshqa yozuvlar: belgili donalar, e2-e4, e2e4, 0-0, ruscha', () => {
    expect(PGN.parse('1. e4 e5 2. ♘f3 ♞c6 3. ♗c4 ♝c5 4. 0-0 ♞f6').moves.slice(-2)).toEqual(['O-O', 'Nf6']);
    expect(PGN.parse('1. e2-e4 e7-e5 2. Ng1-f3 Nb8-c6 3. Bf1-c4 Bf8-c5').moves).toHaveLength(6);
    expect(PGN.parse('1. e2e4 e7e5 2. g1f3 b8c6 3. f1c4 f8c5').moves).toHaveLength(6);
    expect(PGN.parse('1. e4 e5 2. Кf3 Кc6 3. Сc4 Сc5 4. Фe2 Крe7').moves.slice(-2)).toEqual(['Qe2', 'Ke7']);
  });
  test('soatlar: hamma yurishda bo\'lsa olinadi', () => {
    const s = '[White "A"]\n[Black "B"]\n[TimeControl "60"]\n\n1. e4 {[%clk 0:00:59.5]} e5 {[%clk 0:00:58]} 2. Nf3 {[%clk 0:00:57]} Nc6 {[%clk 0:00:55]} 3. Bc4 {[%clk 0:00:50]} Bc5 {[%clk 0:00:49]} *';
    expect(PGN.parse(s).lefts).toEqual([59500, 58000, 57000, 55000, 50000, 49000]);
  });
  test('partiya emas: oddiy gap, sana, ro\'yxat; xato yurish aniq aytiladi', () => {
    for (const t of ['salom', '1. Non oling 2. Sut oling', '26.12.2026 soat 21.30', '1-0 yutdim', '']) expect(PGN.parse(t)).toBeNull();
    expect(PGN.parse('1. e4 e5 2. Nf3 Nc6 3. Qh7 a6')).toMatchObject({ error: 'move', no: 3, side: 'w' });
    expect(PGN.parse('1. e4 e5')).toMatchObject({ error: 'short' });
  });
  test('havolalar', () => {
    expect(PGN.linkOf('qara https://lichess.org/TFLbWJ3c/black#20')).toEqual({ site: 'lichess', id: 'TFLbWJ3c', color: 'b' });
    expect(PGN.linkOf('lichess.org/TFLbWJ3cAbCd').id).toBe('TFLbWJ3c');
    expect(PGN.linkOf('https://www.chess.com/game/live/123456789')).toMatchObject({ site: 'chesscom', id: 'live-123456789' });
    for (const t of ['https://lichess.org/@/dbekzod', 'https://lichess.org/training', 'https://lichess.org/tournament/abcd1234', 'https://chess.com/member/dbekzod']) expect(PGN.linkOf(t)).toBeNull();
  });
});

describe('/livo', () => {
  let out; let fail; const deleted = [];
  const rec = (k) => async (chat, src, extra) => { if (fail.includes(k)) throw new Error('yo\'q'); const r = { k, chat, src: src?.source || src, extra: extra || {}, text: k === 'msg' ? src : extra?.caption }; out.push(r); return { message_id: 100 + out.length, ...(k === 'video' ? { video: { file_id: 'V1' } } : { animation: { file_id: `A${out.length}` } }) }; };
  const tg = { sendVideo: rec('video'), sendAnimation: rec('gif'), sendPhoto: rec('photo'), sendMessage: rec('msg'), sendSticker: rec('sticker'), deleteMessage: async (c, id) => { deleted.push(id); }, editMessageCaption: async (c, id, _, t) => { out.push({ k: 'edit', text: t }); }, editMessageText: async (c, id, _, t) => { out.push({ k: 'edit', text: t }); }, getFileLink: async () => 'http://x/y.pgn' };
  beforeAll(() => T.init({ username: 'TestBot', telegram: tg }));
  beforeEach(() => { out = []; fail = []; mockTier = 'free'; global.__gate = null; global.__engineFail = false; store._reset(); G._reset(); fs.rmSync(process.env.TAHLIL_DIR, { recursive: true, force: true }); });
  const ctx = (id, extra = {}) => ({ chat: { id: -5, type: 'supergroup' }, from: { id }, message: { message_id: 50, text: '/livo', ...extra }, reply: async (t) => { out.push({ k: 'reply', text: t }); return { message_id: 1 }; } });
  const idle = async () => { for (let i = 0; i < 600 && T.queueSize(); i++) await new Promise((r) => setTimeout(r, 25)); await new Promise((r) => setTimeout(r, 30)); };
  const msg = (text = full, more = {}) => ({ message_id: 40, text, from: { id: 9 }, ...more });

  test('harakatli stiker keladi, keyin ovozsiz izohli video, stiker va yozuv o\'chadi', async () => {
    await G.handle(ctx(1), msg()); await idle();
    const sent = out.filter((o) => ['sticker', 'gif', 'video'].includes(o.k)); expect(sent).toHaveLength(2);
    expect(sent[0].src).toMatch(/ot-stiker\.webm$/); expect(out[1].text).toMatch(/Nazoratga olindi/); expect(sent[1].k).toBe('gif');
    expect(sent[1].extra.reply_parameters.message_id).toBe(40); expect(sent[1].text).toMatch(/Ali/); expect(sent[1].text).toMatch(/Hal qiluvchi lahzalar/); expect(sent[1].text).not.toMatch(/[Ss]iz(ning)?\b/); expect(sent[1].text.length).toBeLessThanOrEqual(1024);
    expect(JSON.stringify(sent[1].extra.reply_markup)).toMatch(/t\.me\/TestBot\?start=x_pg-/); expect(deleted).toEqual(expect.arrayContaining([101, 102]));
  }, 40000);
  test('Pro: ovozli video; xuddi shu partiya qayta so\'ralsa darhol, limit ketmaydi', async () => {
    mockTier = 'pro'; await G.handle(ctx(2), msg()); await idle(); expect(out.some((o) => o.k === 'video')).toBe(true); expect((await G.quota({ id: 'P2' })).left).toBe(2);
    out = []; await G.handle(ctx(2), msg()); expect(out.map((o) => [o.k, o.src])).toEqual([['video', 'V1']]); expect((await G.quota({ id: 'P2' })).left).toBe(2);
  }, 40000);
  test('limitlar: bepul 1, Pro 3, Max 10; tugasa aytadi', async () => {
    for (const [t, n, v] of [['free', 1, false], ['pro', 3, true], ['max', 10, true], ['own', 2, true]]) { mockTier = t; expect(await G.quota({ id: 'Q' })).toMatchObject({ cap: n, voiced: v }); }
    mockTier = 'free'; store.useOne('livo:P3'); await G.handle(ctx(3), msg()); expect(out).toHaveLength(1); expect(out[0].text).toMatch(/Bugungi 1 ta/);
  });
  test('bir odam ketma-ket yuborsa kutishini aytadi; dvigatel yiqilsa limit kamaymaydi', async () => {
    let go; global.__gate = new Promise((r) => { go = r; }); const b2 = msg(full.replace('Ali', 'Olim')); await G.handle(ctx(4), b2); await G.handle(ctx(4), b2); expect(out[out.length - 1].text).toMatch(/Oldingi partiyangiz/);
    global.__engineFail = true; go(); await idle(); expect(out[out.length - 1].text).toMatch(/tahlil chiqmadi/); expect((await G.quota({ id: 'P4' })).used).toBe(0);
    global.__engineFail = false; out = []; await G.handle(ctx(4), null); expect(out[0].text).toMatch(/video tahlili/);
  });
  test('yurishsiz xabar va Chess.com havolasi: nima qilishni aytadi', async () => {
    await G.handle(ctx(5), msg('♟ Game Factory Chess', { game: {} })); expect(out[0].text).toMatch(/yurishlari yo'q/);
    await G.handle(ctx(5), msg('https://www.chess.com/game/live/123456789')); expect(out[1].text).toMatch(/Ulashish \(Share\)/);
  });
  test('Lichess havolasi: partiya olinadi; tugamagani olinmaydi', async () => {
    const real = global.fetch; let j = { id: 'TFLbWJ3c', variant: 'standard', status: 'resign', winner: 'black', moves: LIST.join(' '), players: { white: { user: { name: 'Ali' }, rating: 1500 }, black: { user: { name: 'Vali' }, rating: 1600 } }, clock: { initial: 180, increment: 2 } };
    global.fetch = async () => ({ ok: true, status: 200, json: async () => j });
    try {
      expect(await G.gameOf('https://lichess.org/TFLbWJ3c/black')).toMatchObject({ id: 'lc-TFLbWJ3c', color: 'b', result: '0-1', moves: LIST });
      j = { ...j, status: 'started' }; await expect(G.gameOf('lichess.org/TFLbWJ3c')).rejects.toMatchObject({ say: expect.stringMatching(/tugamagan/) });
    } finally { global.fetch = real; }
  });
  test('shaxsiy chat: PGN ushlanadi, oddiy gap keyingisiga o\'tadi', async () => {
    const h = {}; const bot = { command: (c, f) => { h.cmd = f; }, on: (k, f) => { h[k] = f; } }; G.registerBot(bot, { safe: (f) => f });
    const next = jest.fn(); const c = (text, type = 'private') => ({ ...ctx(6), chat: { id: 6, type }, message: { message_id: 7, text } });
    for (const t of ['salom', '1. Non', '/start', '🎮 O\'ynash']) await h.text(c(t), next); await h.text(c(full, 'group'), next); expect(next).toHaveBeenCalledTimes(5);
    await h.text(c(full), next); expect(next).toHaveBeenCalledTimes(5); expect(out[0].src).toMatch(/ot-stiker/); await idle(); expect(JSON.stringify(out.filter((o) => o.k === 'gif').pop().extra.reply_markup)).toMatch(/tz:pg-|tahlil/);
  }, 40000);
});
