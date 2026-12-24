const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

// Brauzer moduli — "export"larni olib tashlab yuklaymiz (tests/board.test.js dagidek)
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'play', 'prep-core.js'), 'utf8');
const names = [...src.matchAll(/export const (\w+)/g)].map((m) => m[1]);
// eslint-disable-next-line no-new-func
const C = new Function(src.replace(/export /g, '') + `\nreturn { ${names.join(', ')} };`)();
const OPEN = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'board', 'openings.json'), 'utf8'));

const lg = (id, moves, winner, white = true, extra = {}) => ({ id, variant: 'standard', moves, winner, createdAt: 1, players: { white: { user: { name: white ? 'Raqib' : 'X' }, rating: 1500 }, black: { user: { name: white ? 'X' : 'Raqib' }, rating: 1500 } }, ...extra });
const cg = (moves, w, b, wr, br) => ({ rules: 'chess', uuid: moves, url: 'https://www.chess.com/game/live/1', end_time: 5, eco: 'https://www.chess.com/openings/Sicilian-Defense-Open-2...d6', white: { username: w, rating: 1400, result: wr }, black: { username: b, rating: 1450, result: br },
  pgn: `[Event "Live Chess"]\n[ECO "B50"]\n\n${moves.split(' ').map((m, i) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${m} {[%clk 0:03:00]}`).join(' ')} 1-0\n` });

test('nik: havola yoki @ bilan yozilsa ham olinadi', () => {
  expect(C.cleanNick(' https://lichess.org/@/Ali_2012/all ')).toBe('Ali_2012');
  expect(C.cleanNick('@ali')).toBe('ali');
  expect(C.cleanNick('www.chess.com/member/ali-7')).toBe('ali-7');
});

test('ikki sayt partiyasi bitta daraxtga tushadi, debyut nomi bir xil', () => {
  const a = C.fromLichess(lg('1', 'e4 c5 Nf3 d6 d4 cxd4', 'black', false), 'raqib');
  const b = C.fromChesscom(cg('e4 c5 Nf3 d6 d4 cxd4', 'Y', 'RAQIB', 'win', 'resigned'), 'raqib');
  expect([a.res, b.res, a.white, b.white]).toEqual(['w', 'l', false, false]);
  expect(b.moves).toEqual(a.moves);
  const book = C.newBook(); for (const g of [a, b]) C.addGame(book, g, Chess, OPEN);
  expect([a.op, b.op]).toEqual(['Sicilian Defense', 'Sicilian Defense']);
  expect(C.movesAt(book.b, C.START)[0]).toMatchObject({ san: 'e4', n: 2, w: 1, l: 1 });
  expect(C.mainLine(book.b, Chess).map((m) => m.san).join(' ')).toBe('e4 c5 Nf3 d6 d4 cxd4');
});

test('tayyor variant: raqib yomon o\'ynaydigan yo\'l; dvigatel yomon degan yurish tavsiya qilinmaydi', async () => {
  const book = C.newBook();
  const add = (m, res, k) => { for (let i = 0; i < k; i++) C.addGame(book, C.fromLichess(lg(m + res + i, m, res, false), 'raqib'), Chess); }; // raqib qora
  add('e4 e5 Nf3 Nc6', 'black', 5); // 1.e4 ga qarshi yutadi
  add('d4 d5 c4 e6', 'white', 5);   // 1.d4 ga qarshi yutqazadi
  const line = await C.buildPlan({ opp: book, oppWhite: false, Chess });
  expect(line.map((m) => m.san)).toEqual(['d4', 'd5', 'c4']);
  expect(line[0]).toMatchObject({ by: 'me', oppScore: 0 });
  expect(line[1]).toMatchObject({ by: 'opp', share: 100 });
  // 1.d4 yomon desak — boshqa ma'lum yurish (e4) olinadi
  const bad = await C.buildPlan({ opp: book, oppWhite: false, Chess, evalPos: async (fen) => ({ cp: /PPP1PPPP/.test(fen) && / b /.test(fen) && !/4P3/.test(fen) ? 400 : 0, best: null }) });
  expect(bad[0].san).toBe('e4');
});

test('xatolar: faqat raqibniki, yaxshirog\'i bilan; Chess.com partiyasida ham', () => {
  const g = C.fromChesscom(cg('e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', 'Y', 'Raqib', 'win', 'checkmated'), 'raqib');
  g.op = 'x';
  const evals = [20, 20, 0, 0, 0, { mate: 1 }].map((x) => (typeof x === 'number' ? { cp: x } : x)); evals[5] = { cp: 0, best: 'g7g6' }; evals[6] = { mate: 1 }; evals[7] = { mate: 1 };
  const ms = C.mistakesOf(g, evals, Chess);
  expect(ms).toHaveLength(1);
  expect(ms[0]).toMatchObject({ san: 'Nf6', bestSan: 'g6', kind: 'blunder', ply: 5, phase: 'open' });
  expect(C.moveNo(ms[0].ply, ms[0].san)).toBe('3...Nf6');
  const s = C.summarizeMistakes([...ms, ...ms], 2);
  expect(s).toMatchObject({ total: 2, blunders: 2, perGame: 1 }); expect(s.repeated[0].times).toBe(2);
});

test('Lichess\'ning tayyor tahlili o\'qiladi (best — shu yurish o\'rniga)', () => {
  const g = C.fromLichess(lg('9', 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', 'white', false, { analysis: [{ eval: 20 }, { eval: 20 }, { eval: 0 }, { eval: 0 }, { eval: 0 }, { mate: 1, best: 'g7g6' }] }), 'raqib');
  expect(g.ready).not.toBeNull();
  const ms = C.mistakesOf(g, C.evalsFromReady(g), Chess);
  expect(ms.map((m) => [m.san, m.bestSan])).toEqual([['Nf6', 'g6']]);
});

test('egizak: o\'z partiyalaridagi yurishlar, chastotasiga qarab; keyin kuchiga mos tanlov', () => {
  const book = C.newBook();
  for (let i = 0; i < 9; i++) C.addGame(book, C.fromLichess(lg('a' + i, 'e4 e5 Nf3 Nc6', 'white'), 'raqib'), Chess);
  C.addGame(book, C.fromLichess(lg('b', 'c4 e5 Nc3 Nf6', 'white'), 'raqib'), Chess);
  let e4 = 0; for (let i = 0; i < 1000; i++) if (C.twinBook(book, true, C.START) === 'e2e4') e4++;
  expect(e4).toBeGreaterThan(850); expect(e4).toBeLessThan(950);
  expect(C.twinBook(book, true, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 9')).toBeTruthy();
  expect(C.twinBook(book, false, C.START)).toBeNull();
  const cands = [{ uci: 'a', cp: 50 }, { uci: 'b', cp: 0 }, { uci: 'c', cp: -300 }];
  const share = (elo) => { let n = 0; for (let i = 0; i < 2000; i++) if (C.twinChoose(cands, elo) === 'a') n++; return n / 2000; };
  expect(share(2100)).toBeGreaterThan(share(1000) + 0.15);
  expect(C.ratingOf([{ at: 2, rating: 1600 }, { at: 1, rating: 1400 }])).toBe(1500);
  expect(C.ratingOf([], { standard: 1900 })).toBe(1900);
});
