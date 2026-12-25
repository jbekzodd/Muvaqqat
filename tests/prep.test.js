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

test('ism bilan izlash: kirill, x/kh, q/k va so\'z tartibi farq qilsa ham topiladi', () => {
  expect(C.latin("Ҳамроқулов Ўткир")).toBe('hamroqulov otkir');
  expect(C.nameVariants("Xamroqulov Otabek")).toEqual(expect.arrayContaining(['xamroqulov otabek', 'khamrokulov otabek', 'hamrokulov otabek']));
  expect(C.nameScore('Nodirbek Abdusattorov', 'Abdusattorov, Nodirbek')).toBe(1);
  expect(C.nameScore('Xamroqulov Otabek', 'Khamrakulov, Otabek')).toBe(1);
  expect(C.nameScore('Nodirbek Abdusattorov', 'Yakubboev, Nodirbek')).toBe(0.5);
  expect(C.nameScore('Ali Valiyev', '')).toBe(0);
  expect(decodeURIComponent(C.googleUrl('Ali & Vali'))).toContain('"Ali & Vali"');
});

test('PGN fayl va musobaqa partiyasi: raqibning rangi FIDE ID yoki ismidan topiladi', () => {
  const a = '[Event "Olymp 2026"]\n[White "Svane, Frederik"]\n[Black "Yakubboev, Nodirbek"]\n[Result "1-0"]\n[WhiteElo "2655"]\n[BlackElo "2685"]\n[WhiteFideId "12923044"]\n[BlackFideId "14203987"]\n[UTCDate "2026.09.20"]\n\n1. e4 {[%clk 1:30:00]} c5 2. Nf3! (2. c3 d5 (2... Nf6)) 2... d6 $1 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Bg5 e6 1-0';
  const b = '[Event "Shahar chempionati"]\n[White "Yakubboev Nodirbek"]\n[Black "X"]\n[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 Be7 1/2-1/2';
  const l = C.splitPgn(a + '\n\n' + b); expect(l).toHaveLength(2);
  const x = C.fromPgn(l[0], { fide: 14203987 }); expect(x).toMatchObject({ white: false, res: 'l', rating: 2685, vs: 'Frederik Svane', tc: 'otb' });
  expect(x.moves.join(' ')).toBe('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6');
  const y = C.fromPgn(l[1], { name: 'Nodirbek Yakubboev' }); expect([y.white, y.res, y.moves[8]]).toEqual([true, 'd', 'O-O']);
  const book = C.newBook(); C.addGame(book, y, Chess, OPEN); expect(y.op).toBe('Ruy Lopez');
  expect(C.fromPgn(l[1], { name: 'Ali Valiyev' })).toBeNull(); expect(C.mainPlayer([b, b])).toBe('Yakubboev Nodirbek');
});

test('boshqa turlar (Chess960 va h.k.) sanaladi, daraxtga tushmaydi; oddiy turlar ajratiladi', () => {
  const g = { ...cg('e4 c5 Nf3 d6 d4 cxd4', 'RAQIB', 'Y', 'win', 'resigned'), rules: 'chess960' };
  expect(C.fromChesscom(g, 'raqib')).toBeNull(); expect(C.variantOf(g, 'raqib')).toEqual({ type: 'Chess960', res: 'w' });
  expect(C.variantOf({ ...g, rules: 'chess' }, 'raqib')).toBeNull();
  expect(C.variantOf(lg('1', 'e4 c5', 'black', false, { variant: 'atomic' }), 'raqib')).toEqual({ type: 'Atomic', res: 'w' });
  expect(C.typeCounts([{ tc: 'blitz' }, { tc: 'otb' }, { tc: 'blitz' }])).toEqual([['otb', 'Musobaqa', 1], ['blitz', 'Blits', 2]]);
});

// ---------------- Raqib kartasi ----------------
const gm = (i, o = {}) => ({ id: 'l' + i, white: i % 2 === 0, moves: Array(60).fill('x'), res: i % 2 ? 'w' : 'l', op: 'Italian Game', rating: 1500, vr: 1500, at: i, tc: 'blitz', vs: 'X', how: 'resign', ...o });
const many = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => gm(i, f(i)));

test("nik: Chess.com'ning boshqa ko'rinishdagi havolalari ham olinadi", () => {
  expect(C.cleanNick('https://www.chess.com/ru/member/Ali7?x=1')).toBe('Ali7');
  expect(C.cleanNick('m.chess.com/profile/ali7')).toBe('ali7');
});

test('yutish imkoni: teng kuchda teng, yig\'indi 100, kuchliroqqa qarshi past', () => {
  const a = C.chance(0, 0.1); expect(a.win).toBe(a.loss); expect(a.win + a.draw + a.loss).toBe(100);
  const b = C.chance(-300, 0.1); expect(b.win).toBeLessThan(20); expect(b.loss).toBeGreaterThan(70);
  const z = C.chance(-1200, 0.5); expect(z.win).toBe(1); expect(z.draw).toBeGreaterThanOrEqual(0); expect(z.win + z.draw + z.loss).toBe(100); expect(C.chance(1700).loss).toBeGreaterThanOrEqual(1);
});

test('kuchli raqibda karta maqtamaydi: reytingi baland va xavfli joyi aytiladi', () => {
  const o = C.profileOf(many(40, (i) => ({ rating: 1900, vr: 1900, op: i % 2 ? 'Sicilian Defense' : 'Italian Game', res: i % 2 ? 'w' : i % 4 ? 'd' : 'l' })));
  const m = C.profileOf(many(40, (i) => ({ res: i % 2 ? 'l' : 'd' })));
  const base = { a: 1900, b: 1500, name: 'Lichess blits', rough: false }; const rows = C.compare(o, m, base);
  const v = C.verdict({ o, m, base, rows });
  expect(v.hard[0]).toMatch(/400 ochko baland/); expect(v.hard.join(' ')).toMatch(/"Sicilian Defense"da ehtiyot bo'ling/);
  expect(v.good.join(' ')).toMatch(/"Italian Game" sizga qulay/); expect(v.good.join(' ')).not.toMatch(/siz \d+ ochko kuchlisiz/);
  expect(rows.every((r) => r.gap < 0)).toBe(true);
});

test("har raqibga boshqa xulosa; kam partiyada gap to'qilmaydi", () => {
  const A = C.verdict({ o: C.profileOf(many(40, (i) => ({ op: i % 4 < 2 ? 'Caro-Kann Defense' : 'French Defense', res: i % 4 < 2 ? 'l' : 'w' }))) });
  const B = C.verdict({ o: C.profileOf(many(40, (i) => ({ op: 'Slav Defense', how: i % 4 ? 'resign' : 'time', moves: Array(i % 4 < 2 ? 40 : 100).fill('x'), res: i % 4 < 2 ? 'w' : 'l' }))) });
  expect(A.good).not.toEqual(B.good); expect(A.good.join(' ')).toMatch(/Caro-Kann/); expect(B.good.join(' ')).toMatch(/uzoqqa/);
  const few = C.verdict({ o: C.profileOf(many(3)) }); expect([...few.good, ...few.hard]).toEqual([]);
});

test('umumiy daraja va solishtirish asosi', () => {
  const li = many(10, () => ({ rating: 1700 })); const cc = many(10, (i) => ({ id: 'c' + i, rating: 1450 }));
  expect(C.overall([...li, ...cc])).toBeGreaterThan(1400); expect(C.overall([...li, ...cc])).toBeLessThan(1550);
  expect(C.baseOf({ games: li }, { games: many(10) })).toMatchObject({ a: 1700, b: 1500, name: 'Lichess blits', rough: false });
  expect(C.baseOf({ games: li }, { games: cc }).rough).toBe(true); expect(C.baseOf({ games: li }, { games: [] })).toBe(null);
  expect(C.baseOf({ games: [], fide: { standard: 2100 } }, { games: [], fide: { standard: 1900 } })).toMatchObject({ a: 2100, b: 1900, rough: false });
});

test('uslub: material berib hujum qilgan partiyalar taktik tomonga suradi', () => {
  const legal = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'.split(' '); const f = C.featuresOf({ white: true, moves: legal, res: 'w' }, Chess);
  expect(f).toMatchObject({ len: 7, checks: 2, end: false, res: 'w' });
  const t = C.styleOf(Array.from({ length: 40 }, () => ({ len: 28, checks: 3, sac: true, opp: true, trade: false, end: false, res: 'w' })));
  const q = C.styleOf(Array.from({ length: 40 }, () => ({ len: 50, checks: 1, sac: false, opp: false, trade: true, end: true, res: 'd' })));
  expect([t.label, q.label]).toEqual(['Taktik', 'Pozitsion']); expect(C.styleOf([])).toBe(null);
});

test("vaqt: Chess.com'da ham faqat vaqti tugab yutqazganlari sanaladi", () => {
  const g = (r) => C.fromChesscom(cg('e4 c5 Nf3 d6 d4 cxd4', 'RAQIB', 'Y', r, 'win'), 'raqib');
  const o = C.profileOf([g('timeout'), g('resigned'), g('checkmated')]); expect([o.onTime, o.timed]).toEqual([1, 3]);
});
