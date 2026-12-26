Object.assign(process.env, { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'k', BOT_TOKEN: '1:TEST' });
const g = { url: 'https://www.chess.com/game/live/123456789', pgn: '[TimeControl "900+10"]\n\n1. e4 {[%clk 0:15:00]} e5 {[%clk 0:14:59]} 1-0', rules: 'chess', time_class: 'rapid', time_control: '900+10', end_time: 1797000000,
  white: { username: 'Ali7', rating: 1200, result: 'win' }, black: { username: 'Vali', rating: 1250, result: 'resigned' } };
const old = global.fetch;
afterEach(() => { global.fetch = old; jest.resetModules(); });

test("Chess.com partiyalari Maktab ro'yxatiga chiqadi, so'rovlar ketma-ket", async () => {
  let busy = 0; let max = 0; const urls = [];
  global.fetch = async (u) => { urls.push(u); busy++; max = Math.max(max, busy); await new Promise((r) => setTimeout(r, 5)); busy--; return { ok: true, status: 200, text: async () => '', json: async () => (/archives$/.test(u) ? { archives: ['http://api.chess.com/pub/player/ali7/games/2026/12'] } : { games: [{ ...g, rules: 'chess960', url: 'https://www.chess.com/game/live/9' }, g] }) }; };
  const E = require('../src/services/external');
  const l = await E.chesscomGames('ali7');
  expect(l).toHaveLength(1); expect(max).toBe(1); expect(urls.every((u) => u.startsWith('https://'))).toBe(true);
  expect(E.ccRow(l[0], 'ALI7')).toMatchObject({ source: 'chesscom', id: 'live-123456789', color: 'oq', opponent: 'Vali', result: "g'alaba", speed: '15+10' });
  expect(E.ccReview(l[0], 'vali')).toMatchObject({ orientation: 'black', white: { name: 'Ali7', rating: 1200 } });
});

test("ommaviy lentada familiya ko'rinmaydi", () => {
  const F = require('../src/play/feed'); const p = { name: 'Aziz Namunayev', username: 'aziz', ava: true };
  expect(F.anon(p)).toMatchObject({ name: 'Aziz', username: null, ava: false }); expect(F.anon({ name: 'LIVO Bot', bot: true }).name).toBe('LIVO Bot');
  expect(F.anonText('Aziz Namunayev 20-yurishda yutdi', p, null)).toBe('Aziz 20-yurishda yutdi');
});

test('xato yurishlar chuqur qayta tekshiriladi, ortiqcha pozitsiya olinmaydi', async () => {
  const A = require('../src/play/tahlil/analyzer'); const calls = [];
  // 2-yurish (qora) birinchi qarashda qo'pol xato, chuqurroq qarashda xato emas
  const eng = async (fen, o) => { calls.push(o.depth); const w = fen.split(' ')[1] === 'w' ? 1 : -1; const after = /^rnbqkbnr\/pppp1ppp/.test(fen); return { move: 'a2a3', score: (o.depth === 20 ? 20 : after ? 600 : 20) * w }; };
  const an = await A.analyse({ moves: ['e4', 'e5', 'Nf3', 'Nc6'] }, eng, { depth: 14, refine: { max: 4, movetime: 10, depth: 20 } });
  expect(calls.filter((d) => d === 20).length).toBeGreaterThan(0); expect(calls.filter((d) => d === 20).length).toBeLessThanOrEqual(4);
  expect(an.plies[1].cls).not.toBe('blunder');
});
