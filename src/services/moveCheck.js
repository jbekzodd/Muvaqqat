/**
 * O'quvchi yurishini Stockfish bilan tekshirish (Bekzod AI va boshqa AI yordamchilar uchun).
 *
 * AI rasmdan pozitsiya va o'quvchi yozgan yurishni o'qiydi, "to'g'ri yoki xato"ni esa
 * shu yerda dvigatel aniqlaydi. AI o'zi taxmin qilib baho bermasligi uchun.
 *
 * Kirish:
 *   fen    — to'liq FEN yoki faqat donalar joylashuvi ("rnbqkbnr/pppppppp/...")
 *   side   — 'w' | 'b' (ixtiyoriy; bo'lmasa birinchi yurishdan aniqlanadi)
 *   moves  — o'quvchining yechimi: ["Nf3", "g1-f3", "g1f3", {from:'g1', to:'f3'}]
 *            Ketma-ketlik bo'lsa: o'quvchi yurishi, raqib javobi, o'quvchi yurishi...
 * Natija:
 *   { ok: true, fen, side, results: [{ n, san, verdict, loss }], best }  yoki
 *   { ok: false, reason: 'fen' | 'move' | 'engine', detail }
 * verdict: 'togri' | 'yaxshi' (deyarli teng) | 'xato'
 */
const { Chess } = require('chess.js');

const MATE = 9000;
const OK_LOSS = 60;      // shuncha santipeshkagacha yo'qotish — "to'g'ri"
const GOOD_LOSS = 150;   // shuncha — "yaxshi, lekin bundan kuchlirog'i bor"
const MAX_MOVES = 7;

let analyse = (...a) => require('../play/engine').analyse(...a);
const _setAnalyse = (f) => { analyse = f; };

const fullFen = (fen, side) => {
  const f = String(fen || '').trim().split(/\s+/);
  if (!f[0] || f[0].split('/').length !== 8) return null;
  const turn = side === 'b' || side === 'w' ? side : (f[1] === 'b' ? 'b' : 'w');
  return [f[0], turn, f[2] && /^(-|[KQkq]+)$/.test(f[2]) ? f[2] : '-', '-', '0', '1'].join(' ');
};

const load = (fen) => {
  try { return new Chess(fen); } catch (e) { return null; }
};

// Yurishni chess.js obyektiga aylantiradi; noqonuniy bo'lsa null
const parseMove = (game, m) => {
  if (m && typeof m === 'object') {
    try { return game.move({ from: String(m.from || '').toLowerCase(), to: String(m.to || '').toLowerCase(), promotion: m.promotion ? String(m.promotion).toLowerCase() : 'q' }); } catch (_) { return null; }
  }
  const s = String(m || '').trim().replace(/[!?]+$/, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
  const sq = /^([a-h][1-8])\s*[-x:–]?\s*([a-h][1-8])([qrbn])?$/i.exec(s);
  if (sq) {
    try { return game.move({ from: sq[1].toLowerCase(), to: sq[2].toLowerCase(), promotion: (sq[3] || 'q').toLowerCase() }); } catch (_) { return null; }
  }
  try { return game.move(s); } catch (_) { return null; }
};

const uci = (mv) => mv.from + mv.to + (mv.promotion || '');

const check = async ({ fen, side, moves, movetime = 1200 } = {}) => {
  const list = (Array.isArray(moves) ? moves : moves ? [moves] : []).slice(0, MAX_MOVES);
  // Navbat noma'lum bo'lsa: birinchi yurish qaysi tomon uchun qonuniy bo'lsa, o'sha
  let start = null;
  const tries = side === 'w' || side === 'b' ? [side] : (list.length ? ['w', 'b'] : ['w']);
  let fenErr = null;
  const fits = [];
  for (const s of tries) {
    const f = fullFen(fen, s);
    const g = f && load(f);
    if (!g) { fenErr = fenErr || 'pozitsiya qoidaga to\'g\'ri kelmaydi'; continue; }
    if (!list.length) { fits.push(f); break; }
    if (parseMove(new Chess(f), list[0])) fits.push(f);
  }
  // Yurish ikkala tomon uchun ham qonuniy bo'lsa — navbatni taxmin qilmaymiz
  if (fits.length > 1) return { ok: false, reason: 'side', detail: "navbat qaysi tomonda ekani aniq emas (oq yoki qora)" };
  start = fits[0] || null;
  if (!start) {
    const anyFen = tries.map((s) => fullFen(fen, s)).find((f) => f && load(f));
    if (!anyFen) return { ok: false, reason: 'fen', detail: fenErr || 'FEN noto\'g\'ri' };
    return { ok: false, reason: 'move', detail: `"${list[0] && typeof list[0] === 'object' ? `${list[0].from}-${list[0].to}` : list[0]}" bu pozitsiyada qonuniy yurish emas` };
  }

  const game = new Chess(start);
  const turn = game.turn();
  const top = await analyse(game.fen(), { movetime }).catch(() => null);
  if (!top || !top.move) {
    if (game.isGameOver()) return { ok: false, reason: 'move', detail: "pozitsiyada o'yin tugagan" };
    return { ok: false, reason: 'engine', detail: 'Stockfish javob bermadi' };
  }
  const bestSan = (() => { try { return new Chess(start).move({ from: top.move.slice(0, 2), to: top.move.slice(2, 4), promotion: top.move[4] || 'q' }).san; } catch (_) { return top.move; } })();
  const results = [];
  let before = top;
  for (let i = 0; i < list.length; i++) {
    const mine = game.turn() === turn;
    const fenBefore = game.fen();
    const mv = parseMove(game, list[i]);
    if (!mv) {
      results.push({ n: i + 1, san: String(typeof list[i] === 'object' ? `${list[i].from}-${list[i].to}` : list[i]), verdict: 'noqonuniy', mine });
      break;
    }
    if (!mine) { before = null; continue; } // raqib javobi — faqat qo'yamiz
    if (!before) before = await analyse(fenBefore, { movetime }).catch(() => null);
    if (!before || !before.move) return { ok: false, reason: 'engine', detail: 'Stockfish javob bermadi' };
    let after;
    if (game.isCheckmate()) after = { score: -10000 };
    else if (game.isDraw()) after = { score: 0 };
    else after = await analyse(game.fen(), { movetime }).catch(() => null);
    if (!after || after.score == null) return { ok: false, reason: 'engine', detail: 'Stockfish javob bermadi' };
    const best = before.score ?? 0;
    const got = -after.score;
    const loss = Math.max(0, best - got);
    let verdict;
    if (uci(mv) === before.move || game.isCheckmate()) verdict = 'togri';
    else if (best >= MATE) verdict = got >= MATE ? 'togri' : 'xato'; // mat bor edi, o'quvchi uni o'tkazib yubordi
    else if (loss <= OK_LOSS) verdict = 'togri';
    else if (loss <= GOOD_LOSS && got > -100) verdict = 'yaxshi';
    else verdict = 'xato';
    results.push({ n: i + 1, san: mv.san, verdict, loss: best >= MATE || got >= MATE ? null : loss, mate: game.isCheckmate() || undefined });
    before = null;
  }
  return { ok: true, fen: start, side: turn, results, best: bestSan, score: top.score };
};

module.exports = { check, fullFen, parseMove, _setAnalyse };
