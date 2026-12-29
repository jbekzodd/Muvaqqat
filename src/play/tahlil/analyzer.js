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

// Qurbonlik belgilari (yurishdan keyingi pozitsiyada)
const sacOf = ({ after, mv }) => {
  const pos = new Chess(after); const opp = mv.color === 'w' ? 'b' : 'w';
  const attackedBy = pos.attackers(mv.to, opp).map((sq) => M.VALUE[pos.get(sq).type]);
  return M.isSacrifice({ piece: mv.piece, captured: mv.captured, attackedBy, defended: pos.attackers(mv.to, mv.color).length > 0 });
};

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
  // Foiz: bajarilgan ish / hamma ish. Chuqur tekshiruv sekinroq, shuning uchun vaqti bo'yicha ko'proq og'irlik oladi
  const rf = opts.refine; const all = fens.length * movetime + (rf ? ((rf.max ?? 12) + (rf.edge ?? 5)) * (rf.movetime ?? 1000) : 0); let spent = 0;
  const step = (ms) => { spent += ms; opts.onPct?.(Math.min(99, Math.floor(spent * 100 / all))); };
  for (let i = 0; i < fens.length; i++) {
    const t = i > 0 ? plies[i - 1].terminal : null;
    if (t != null) { evals.push({ move: null, score: t }); step(movetime); continue; }
    const key = bookKey(fens[i]);
    let r = cache.get(key);
    if (!r) {
      r = await engine(fens[i], { movetime, depth, fresh: i === 0 }).catch(() => null);
      if (r && r.score != null) cache.set(key, r);
    }
    evals.push(r && r.score != null ? r : { move: null, score: null });
    opts.onProgress?.(i + 1, fens.length);
    step(movetime);
  }
  // Dvigatel ishlamay qolgan bo'lsa, "100% aniq, xatosiz" degan yolg'on xulosa chiqmasin
  const missed = evals.filter((e) => e.score == null).length;
  if (missed > 2 && missed > evals.length / 4) throw new Error(`dvigatel javob bermadi (${missed}/${evals.length} pozitsiya)`);
  // Oq uchun baho
  const white = evals.map((e, i) => {
    if (e.score == null) return null;
    const turnW = fens[i].split(' ')[1] === 'w';
    return turnW ? e.score : -e.score;
  });
  // Bahosi olinmagan pozitsiyalar qo'shnisidan to'ldiriladi
  for (let i = 0; i < white.length; i++) if (white[i] == null) white[i] = i ? white[i - 1] : 20;
  const shallow = [...white]; let deepSet = null;
  // Ikkinchi o'tish: baho keskin o'zgargan joylar ancha chuqur qayta tekshiriladi (kutish vaqti chegaralangan).
  // Bitta pozitsiya aniqlansa, qo'shni yurishning bahosi ham o'zgaradi, shuning uchun eng shubhalisi har safar qaytadan tanlanadi:
  // yaxshi yurishga "xato" belgisi qo'yilib qolmasin.
  if (opts.refine) {
    const { max = 12, movetime: mt = 1000, depth: dp = 20, from = 4 } = opts.refine;
    const deep = new Set(plies.map((p, i) => (p.terminal != null ? i + 1 : -1)).filter((i) => i >= 0));
    deepSet = deep;
    const lossAt = (i) => { const g = plies[i].mv.color === 'w' ? 1 : -1; return M.winPct(white[i] * g) - M.winPct(white[i + 1] * g); };
    // Avval belgisi shubhali yurishlar (10-25%), keyin aniq qo'pol xatolar, oxirida mayda noaniqliklar
    const rank = (l) => { const a = Math.abs(l); return a >= 10 && a < 25 ? 200 + a : a >= 25 ? 100 + a : a; };
    const check = async (i) => {
      deep.add(i);
      const r = await engine(fens[i], { movetime: mt, depth: dp, fresh: false }).catch(() => null);
      if (r && r.score != null) { evals[i] = r; white[i] = fens[i].split(' ')[1] === 'w' ? r.score : -r.score; }
      step(mt);
    };
    // "Ajoyib" maqtovi ham tekshirilsin: qurbonlik aslida xato bo'lib chiqishi mumkin (ko'pi bilan 2 ta)
    const praise = plies.map((p, i) => i).filter((i) => i >= 6 && Math.abs(lossAt(i)) < 3 && sacOf(plies[i]) && !bookName(plies[i].after)).slice(0, 2);
    let left = max;
    for (const i of praise.flatMap((x) => [x, x + 1])) if (!deep.has(i)) { await check(i); left -= 1; }
    while (left > 0) {
      const next = plies.map((_, i) => ({ i, l: lossAt(i) })).filter((x) => (x.l >= from || x.l <= -from) && !(deep.has(x.i) && deep.has(x.i + 1))).sort((a, b) => rank(b.l) - rank(a.l))[0];
      if (!next) break;
      for (const i of [next.i, next.i + 1]) {
        if (deep.has(i) || left <= 0) continue;
        left -= 1; await check(i);
      }
    }
    // Chegaradagi belgi (?! yoki ?): "o'ynalgan" va "eng yaxshi" yurishdan keyingi pozitsiyalar bir xil chuqurlikda solishtiriladi.
    // Turli pozitsiyalar bahosi 20-40 santipeshkaga tebranadi, shu tebranish uchun yaxshi yurish xato bo'lib qolmasin
    const edge = plies.map((_, i) => ({ i, l: lossAt(i) })).filter((x) => x.l >= 5 && x.l < 13 && deep.has(x.i) && deep.has(x.i + 1)).sort((a, b) => b.l - a.l).slice(0, opts.refine.edge ?? 5);
    for (const { i } of edge) {
      const g = plies[i].mv.color === 'w' ? 1 : -1; const best = evals[i]?.move;
      if (!best || best === plies[i].mv.from + plies[i].mv.to + (plies[i].mv.promotion || '')) continue;
      let c; try { c = new Chess(fens[i]); c.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }); } catch (_) { continue; }
      if (c.isGameOver()) continue;
      const r = await engine(c.fen(), { movetime: mt, depth: dp, fresh: false }).catch(() => null);
      if (r && r.score != null && -r.score < white[i] * g) white[i] = -r.score * g;
      step(mt);
    }
  }
  const wpsWhite = white.map(M.winPct);

  const out = [];
  // Nazariya: nomlangan oxirgi pozitsiyagacha (orasida nomsiz pozitsiya bo'lishi mumkin)
  const lastBook = plies.slice(0, 30).reduce((a, p, i) => (bookName(p.after) ? i : a), -1);
  for (let i = 0; i < plies.length; i++) {
    const p = plies[i]; const mv = p.mv;
    const color = mv.color;
    const sgn = color === 'w' ? 1 : -1;
    const eb = white[i] * sgn; const ea = white[i + 1] * sgn;
    const wpBefore = M.winPct(eb); const wpAfter = M.winPct(ea);
    const uci = mv.from + mv.to + (mv.promotion || '');
    const best = evals[i]?.move || null;
    const isBest = !!best && best === uci;
    let loss = Math.max(0, wpBefore - wpAfter);
    // Ikki tomoni har xil chuqurlikda baholangan yurish: farq chuqurlikdan ham chiqadi, shuning uchun bir xil chuqurlikdagi farqdan oshirmaymiz
    if (deepSet && deepSet.has(i) !== deepSet.has(i + 1)) loss = Math.min(loss, Math.max(0, M.winPct(shallow[i] * sgn) - M.winPct(shallow[i + 1] * sgn)));
    // Chuqur tekshirilmagan mayda farq (5-7%) belgi uchun yetarli dalil emas
    if (deepSet && !(deepSet.has(i) && deepSet.has(i + 1)) && loss >= M.TH.inaccuracy && loss < M.TH.inaccuracy + 2) loss = M.TH.inaccuracy - 0.1;
    const bk = i <= lastBook;
    const sacrifice = sacOf(p);
    const cls = M.classify({ loss, isBest, book: bk, named: bk && !!bookName(p.after), sacrifice, wpBefore, wpAfter });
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
      from: mv.from, to: mv.to,
      // Izoh uchun: eng yaxshi variant va raqib javobining davomi (faqat belgili yurishlarda)
      ...(['inaccuracy', 'mistake', 'blunder'].includes(cls) ? { pv: evals[i]?.pv || null, pvR: evals[i + 1]?.pv || null } : {})
    });
  }
  const wpsMover = wpsWhite;
  const side = (c) => {
    const mine = out.filter((m) => m.color === c).map((m) => ({ ...m, acc: m.acc }));
    return M.summarize(c === 'w' ? wpsMover : wpsMover.map((x) => 100 - x), mine);
  };
  // Ochilish nomi: kitobdagi oxirgi mos pozitsiya
  let opening = null;
  if (lastBook >= 0) opening = bookName(plies[lastBook].after);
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
