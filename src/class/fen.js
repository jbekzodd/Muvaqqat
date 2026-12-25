const { Chess } = require('chess.js');

/**
 * Dars pozitsiyalari bilan ishlash. O'yindan farqi: boshlang'ich darslarda
 * taxtada shoh bo'lmasligi mumkin (bo'sh taxta, bitta rux, faqat oq donalar).
 * chess.js bunday FEN'ni rad etadi, shuning uchun hamma joyda shu yordamchilar ishlatiladi.
 */

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const BAD = "FEN noto'g'ri yozilgan.";

const boardOf = (fen) => fen.split(' ')[0];
const count = (fen, ch) => boardOf(fen).split(ch).length - 1;
const isFull = (fen) => count(fen, 'K') === 1 && count(fen, 'k') === 1; // odatdagi pozitsiya: ikkala shoh bor

// Matnni tekshirib, to'liq FEN qaytaradi. Bo'sh matn: boshlang'ich holat.
const checkFen = (text) => {
  const s = String(text || '').trim();
  if (!s) return START;
  if (s.length > 120) fail(BAD);
  const p = s.split(/\s+/);
  const rows = p[0].split('/');
  const ok = rows.length === 8 && rows.every((r) => /^[pnbrqkPNBRQK1-8]+$/.test(r) && [...r].reduce((n, c) => n + (Number(c) || 1), 0) === 8);
  const turn = p[1] || 'w';
  if (!ok || !['w', 'b'].includes(turn)) fail(BAD);
  if (count(p[0], 'K') > 1 || count(p[0], 'k') > 1) fail("Har tomonda bittadan ortiq shoh bo'lmaydi.");
  if (/[pP]/.test(rows[0] + rows[7])) fail("Piyoda birinchi va sakkizinchi qatorda turolmaydi.");
  if (isFull(p[0])) {
    try { return new Chess([p[0], turn, p[2] || '-', p[3] || '-', p[4] || '0', p[5] || '1'].join(' ')).fen(); } catch (_) { return fail(BAD); }
  }
  return [p[0], turn, '-', '-', '0', '1'].join(' ');
};

const load = (fen) => {
  if (isFull(fen)) return new Chess(fen);
  const c = new Chess();
  c.load(fen, { skipValidation: true });
  return c;
};

const flip = (fen) => {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
};

// Shohsiz pozitsiyada chess.js "durang" deb o'ylashi mumkin, shuning uchun alohida qaraladi
const over = (c) => (isFull(c.fen()) ? c.isGameOver() : c.moves().length === 0);

/**
 * Bitta yurish. solo: mashqda faqat bir tomon yuradi (masalan, "ot yulduzgacha necha yurish?").
 * Raqibning donasi umuman bo'lmasa ham navbat o'sha tomonda qoladi.
 * Qaytaradi: { res, fen } yoki noto'g'ri yurishda null.
 */
const step = (fen, { from, to, promotion }, solo = false) => {
  const c = load(fen);
  let res;
  try { res = c.move({ from, to, promotion }); } catch (_) { return null; }
  if (!res) return null;
  let next = c.fen();
  const theirs = next.split(' ')[1] === 'w' ? /[A-Z]/ : /[a-z]/;
  if (solo || !theirs.test(boardOf(next))) next = flip(next);
  return { res, fen: next };
};

module.exports = { START, checkFen, load, flip, over, step, isFull };
