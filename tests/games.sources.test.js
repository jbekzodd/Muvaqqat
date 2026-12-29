// Tahlil tugmasi: uchala manba, o'ynalgan vaqt va vaqt nazorati; Play botida ulangan nik Maktabda ham ishlaydi.
const E = require('../src/services/external');
const pgn = '[Event "Live Chess"]\n[White "Ali7"]\n[Black "Vali"]\n[Result "1-0"]\n[TimeControl "180+2"]\n[EndDate "2026.12.25"]\n[EndTime "09:49:25"]\n[Link "https://www.chess.com/game/live/123456789"]\n\n1. e4 {[%clk 0:02:58]} e5 {[%clk 0:02:55]} 1-0';
test('Chess.com partiyasi: sayt, vaqt nazorati va tugagan payti beriladi', () => {
  const g = { url: 'https://www.chess.com/game/live/123456789', pgn, white: { username: 'Ali7' }, black: { username: 'Vali' }, time_class: 'blitz' };
  expect(E.ccReview({ ...g, end_time: 1798192165, time_control: '180+2' }, 'ali7')).toMatchObject({ site: 'Chess.com', tc: '3+2', at: 1798192165000 });
  // telefon yuborgan yozuvda bu maydonlar yo'q: PGN sarlavhasidan olinadi
  expect(E.ccReview(g, 'ali7')).toMatchObject({ tc: '3+2', at: Date.parse('2026-12-25T09:49:25Z') });
  expect(E.ccReview({ ...g, pgn: '1. e4 e5 *' }, 'ali7')).toMatchObject({ tc: null, at: null });
});
