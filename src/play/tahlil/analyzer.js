const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');
const M = require('./metrics');

/**
 * Partiyani dvigatel bilan yurishma-yurish baholaydi.
 *
 * Har yarim yurish uchun yozuv (keyinchalik o'yinchi kartalari uchun ham qayta ishlatiladi):
 *   { ply, san, uci, color, evalBefore, evalAfter (oq uchun cp), best, bestSan, isBest,
 *     cls, acc, cpLoss, wpBefore, wpAfter (yuruvchi uchun), ms, left, phase, book, complex }
 *
 * Dvigatel so'rovlari bittalab navbatga qo'yiladi, shuning uchun botlarning yurishlari
 * tahlil orasida kutib qolmaydi.
 */

// ---------------- Ochilishlar kitobi (public/board/openings.json) ----------------
let BOOK = null;
const book = () => {
  if (BOOK) return BOOK;
  try {
    BOOK = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'public', 'board', 'openings.json'), 'utf8'));
  } catch (_) { BOOK = {}; }
  return BOOK;
};
const bookKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
const bookName = (fen) => {
  const b = book(); const k = bookKey(fen);
  if (b[k]) return b[k];
  const noEp = k.replace(/ [a-h][36]$/, ' -');
  return b[noEp] || null;
};

const npmOf = (chess) => chess.board().flat().reduce((a, p) => a + (p && p.type !== 'p' && p.type !== 'k' ? M.VALUE[p.type] : 0), 0);

// Dvigatel natijasi: { move, score } — score navbatdagi tomon uchun
const terminalScore = (chess) => (chess.isCheckmate() ? -10000 : 0);

/**
 * game: { startFen, moves: [san], times?: [ms], lefts?: [ms] }
 * engine: async (fen, opts) => { move, score }
 * opts: { movetime, depth, maxPlies, onProgress, refine: { max, movetime, depth } }
 */
const analyse = async (game, engine, opts = {}) => {
  const { movetime = 250, depth = 14, maxPlies = 200 } = opts;
  const chess = new Chess(game.startFen || undefined);
  const plies = [];
  for (const san of (game.moves || []).slice(0, maxPlies)) {
    const before = chess.fen();
    const legal = chess.moves().length;
    const prev = chess.history({ verbose: true }).slice(-1)[0];
    let mv;
    try { mv = chess.move(san); } catch (_) { break; }
    const after = chess.fen();
    plies.push({ before, after, mv, legal, prev, npm: npmOf(chess), terminal: chess.isGameOver() ? terminalScore(chess) : null });
  }
  // Pozitsiyalar bahosi: 0..n (n — oxirgi pozitsiya)
  const fens = [plies[0]?.before || chess.fen(), ...plies.map((p) => p.after)];
  const cache = new Map();
  const evals = [];
  for (let i = 0; i < fens.length; i++) {
    const t = i > 0 ? plies[i - 1].terminal : null;
    if (t != null) { evals.push({ move: null, score: t }); continue; }
    const key = bookKey(fens[i]);
    let r = cache.get(key);
    if (!r) {
      r = await engine(fens[i], { movetime, depth, fresh: i === 0 }).catch(() => null);
      if (r && r.score != null) cache.set(key, r);
    }
    evals.push(r && r.score != null ? r : { move: null, score: null });
    opts.onProgress?.(i + 1, fens.length);
  }
  // Oq uchun baho
  const white = evals.map((e, i) => {
    if (e.score == null) return null;
    const turnW = fens[i].split(' ')[1] === 'w';
    return turnW ? e.score : -e.score;
  });
  // Bahosi olinmagan pozitsiyalar qo'shnisidan to'ldiriladi
  for (let i = 0; i < white.length; i++) if (white[i] == null) white[i] = i ? white[i - 1] : 20;
  // Ikkinchi o'tish: xato bo'lib ko'ringan yurishlar ancha chuqur qayta tekshiriladi (kutish vaqti chegaralangan)
  if (opts.refine) {
    const { max = 12, movetime: mt = 1000, depth: dp = 20 } = opts.refine;
    const bad = plies.map((p, i) => { const g = p.mv.color === 'w' ? 1 : -1; return { i, l: M.winPct(white[i] * g) - M.winPct(white[i + 1] * g) }; }).filter((x) => x.l >= 7).sort((a, b) => b.l - a.l);
    const todo = [...new Set(bad.flatMap((x) => [x.i, x.i + 1]))].filter((i) => i === 0 || plies[i - 1].terminal == null).slice(0, max);
    for (const i of todo) {
      const r = await engine(fens[i], { movetime: mt, depth: dp, fresh: false }).catch(() => null);
      if (r && r.score != null) { evals[i] = r; white[i] = fens[i].split(' ')[1] === 'w' ? r.score : -r.score; }
    }
  }
  const wpsWhite = white.map(M.winPct);

  const out = [];
  let inBook = true;
  for (let i = 0; i < plies.length; i++) {
    const p = plies[i]; const mv = p.mv;
    const color = mv.color;
    const sgn = color === 'w' ? 1 : -1;
    const eb = white[i] * sgn; const ea = white[i + 1] * sgn;
    const wpBefore = M.winPct(eb); const wpAfter = M.winPct(ea);
    const uci = mv.from + mv.to + (mv.promotion || '');
    const best = evals[i]?.move || null;
    const isBest = !!best && best === uci;
    const loss = Math.max(0, wpBefore - wpAfter);
    const bk = inBook && i < 30 && !!bookName(p.after);
    if (!bk) inBook = false;
    // Qurbonlik belgilari (yurishdan keyingi pozitsiyada)
    const pos = new Chess(p.after);
    const opp = color === 'w' ? 'b' : 'w';
    const attackers = pos.attackers(mv.to, opp).map((sq) => M.VALUE[pos.get(sq).type]);
    const sacrifice = M.isSacrifice({ piece: mv.piece, captured: mv.captured, attackedBy: attackers, defended: pos.attackers(mv.to, color).length > 0 });
    const cls = M.classify({ loss, isBest, book: bk, sacrifice, wpBefore, wpAfter });
    let bestSan = null;
    if (best && !isBest) {
      try { const c = new Chess(p.before); bestSan = c.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }).san; } catch (_) { /* e'tiborsiz */ }
    }
    const recapture = !!(p.prev && p.prev.captured && p.prev.to === mv.to);
    out.push({
      ply: i, san: mv.san, uci, color,
      evalBefore: Math.round(white[i]), evalAfter: Math.round(white[i + 1]),
      best, bestSan, isBest, cls,
      acc: Math.round(M.moveAccuracy(wpBefore, wpAfter) * 10) / 10,
      cpLoss: Math.max(0, Math.round(Math.min(eb, 1000) - Math.min(ea, 1000))),
      wpBefore: Math.round(wpBefore * 10) / 10, wpAfter: Math.round(wpAfter * 10) / 10,
      ms: game.times?.[i] ?? null, left: game.lefts?.[i] ?? null,
      phase: M.phaseOf(i, p.npm), book: bk,
      complex: p.legal >= 28 && !recapture && !mv.san.includes('+'),
      check: mv.san.includes('+') || mv.san.includes('#'), capture: !!mv.captured,
      from: mv.from, to: mv.to
    });
  }
  const wpsMover = wpsWhite;
  const side = (c) => {
    const mine = out.filter((m) => m.color === c).map((m) => ({ ...m, acc: m.acc }));
    return M.summarize(c === 'w' ? wpsMover : wpsMover.map((x) => 100 - x), mine);
  };
  // Ochilish nomi: kitobdagi oxirgi mos pozitsiya
  let opening = null;
  for (const p of plies.slice(0, 30)) { const n = bookName(p.after); if (n) opening = n; else break; }
  return {
    v: 1,
    plies: out,
    white: side('w'),
    black: side('b'),
    opening,
    evals: white.map((x) => Math.round(x)),
    depth, movetime
  };
};

/**
 * Asosiy lahzalar: hal qiluvchi xato, eng chiroyli yurish va video uchun 2-4 lahza.
 */
const keyMoments = (an) => {
  const P = an.plies;
  const bad = P.filter((m) => m.cls === 'blunder' || m.cls === 'mistake')
    .map((m) => ({ ...m, swing: m.wpBefore - m.wpAfter })).sort((a, b) => b.swing - a.swing);
  const decisive = bad[0] || null;
  // Eng chiroyli: "ajoyib" yurish, bo'lmasa — o'z holatini eng ko'p yaxshilagan eng yaxshi yurish
  const gainOf = (m) => {
    const prevOwn = P.slice(0, m.ply).reverse().find((x) => x.color === m.color);
    return m.wpAfter - (prevOwn ? prevOwn.wpAfter : 50);
  };
  const brill = P.filter((m) => m.cls === 'brilliant').sort((a, b) => gainOf(b) - gainOf(a));
  const goodOnes = P.filter((m) => (m.cls === 'best') && !m.book && m.ply >= 6)
    .map((m) => ({ m, g: gainOf(m) + (m.check ? 2 : 0) + (m.capture ? 1 : 0) })).sort((a, b) => b.g - a.g);
  const finest = brill[0] || (goodOnes[0] && goodOnes[0].g > 4 ? goodOnes[0].m : null);
  const picks = new Map();
  if (decisive) picks.set(decisive.ply, decisive);
  if (finest) picks.set(finest.ply, finest);
  for (const m of brill.slice(0, 2)) picks.set(m.ply, m);
  for (const m of bad.slice(0, 3)) if (picks.size < 4) picks.set(m.ply, m);
  const moments = [...picks.values()].sort((a, b) => a.ply - b.ply).slice(0, 4).map((m) => m.ply);
  return { decisive: decisive ? decisive.ply : null, finest: finest ? finest.ply : null, moments };
};

// "14...Bd7" ko'rinishida yozish
const moveNo = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}${san}`;

module.exports = { analyse, keyMoments, moveNo, bookName };
