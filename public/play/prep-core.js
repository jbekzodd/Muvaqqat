// LIVO «Musobaqa repertuari»: sof hisob-kitoblar (tarmoq, doska va dvigatelsiz).
// Brauzerda ham, testlarda ham ishlaydi: Chess klassi va dvigatel tashqaridan beriladi.

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const BOOK_PLIES = 24;
export const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
export const uciOf = (m) => m.from + m.to + (m.promotion || '');
export const nameOk = (s) => /^[A-Za-z0-9][\w-]{1,29}$/.test(s);
// Havola, @ yoki bo'sh joy bilan yozilsa ham nikning o'zini oladi
export const cleanNick = (s) => String(s || '').trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?(lichess\.org\/@|chess\.com\/member)\//i, '').replace(/^@/, '').replace(/[/?#\s].*$/, '');

// ---------------- Partiyalarni bir xil shaklga keltirish ----------------
// { id, url, white (raqib oqmi), moves: [san], res: 'w'|'d'|'l' (raqib uchun), op, eco, rating, vs, at, ready }
// ready — saytning o'z tahlili: [{ cp, mate, best }] (cp — oq uchun, yurishdan keyin)
export const fromLichess = (g, name) => {
  if (!g || g.variant !== 'standard' || g.initialFen) return null;
  const low = name.toLowerCase();
  const white = (g.players?.white?.user?.name || '').toLowerCase() === low;
  if (!white && (g.players?.black?.user?.name || '').toLowerCase() !== low) return null;
  const moves = (g.moves || '').split(' ').filter(Boolean);
  if (moves.length < 4) return null;
  const me = g.players[white ? 'white' : 'black']; const vs = g.players[white ? 'black' : 'white'];
  return {
    id: 'l' + g.id, url: `https://lichess.org/${g.id}${white ? '' : '/black'}`, white, moves,
    res: !g.winner ? 'd' : (g.winner === 'white') === white ? 'w' : 'l', op: (g.opening?.name || '').split(':')[0], eco: g.opening?.eco || null,
    rating: me?.rating || null, vs: vs?.user?.name || 'raqib', at: g.lastMoveAt || g.createdAt || 0,
    ready: Array.isArray(g.analysis) && g.analysis.length >= moves.length - 1
      ? g.analysis.map((a) => ({ cp: a.eval ?? null, mate: a.mate ?? null, best: a.best || null })) : null
  };
};
const CC_DRAW = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
export const pgnMoves = (pgn) => String(pgn || '').replace(/^\s*\[[^\n]*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ')
  .split(/\s+/).filter((x) => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x) && !/^\$/.test(x));
export const fromChesscom = (g, name) => {
  if (!g?.pgn || g.rules !== 'chess' || /\[SetUp "1"\]/.test(g.pgn)) return null;
  const white = (g.white?.username || '').toLowerCase() === name.toLowerCase();
  const mine = white ? g.white : g.black; const vs = white ? g.black : g.white;
  const moves = pgnMoves(g.pgn);
  if (moves.length < 4) return null;
  return {
    id: 'c' + (g.uuid || g.url), url: g.url, white, moves,
    res: mine.result === 'win' ? 'w' : CC_DRAW.includes(mine.result) ? 'd' : 'l',
    op: decodeURIComponent((g.eco || '').split('/openings/')[1] || '').replace(/-/g, ' ').replace(/\s\d.*$/, '').split(' ').slice(0, 2).join(' '),
    eco: /\[ECO "([A-E]\d\d)"\]/.exec(g.pgn)?.[1] || null, rating: mine.rating || null, vs: vs.username || 'raqib', at: (g.end_time || 0) * 1000, ready: null
  };
};

// ---------------- Debyut daraxti ----------------
const cell = () => ({ n: 0, w: 0, d: 0, l: 0 });
export const newBook = () => ({ w: new Map(), b: new Map(), n: 0 }); // raqib oq / raqib qora bo'lgan partiyalar
// Bitta partiyani daraxtga qo'shadi va debyut nomini o'z bazamizdan topadi (ikki saytda nomlar bir xil chiqsin)
export const addGame = (book, g, Chess, names = null) => {
  const c = new Chess(); const side = g.white ? book.w : book.b; let op = null;
  for (let i = 0; i < Math.min(g.moves.length, BOOK_PLIES); i++) {
    const key = epd(c.fen()); let m;
    try { m = c.move(g.moves[i]); } catch (_) { break; }
    if (!m) break;
    let node = side.get(key); if (!node) side.set(key, node = { n: 0, moves: new Map() });
    node.n++;
    const u = uciOf(m); let v = node.moves.get(u); if (!v) node.moves.set(u, v = { ...cell(), san: m.san });
    v.n++; v[g.res]++;
    if (names) { const k = epd(c.fen()); op = names[k] || names[k.replace(/ [a-h][36]$/, ' -')] || op; }
  }
  if (op) { const x = /^([A-E]\d\d) (.*)$/.exec(op); g.eco = x ? x[1] : g.eco; g.op = (x ? x[2] : op).split(/[:,]/)[0]; }
  g.op = g.op || "Noma'lum debyut";
  book.n++;
  return g;
};
export const movesAt = (side, fen) => [...(side.get(epd(fen))?.moves.entries() || [])].map(([uci, v]) => ({ uci, ...v })).sort((a, b) => b.n - a.n);
export const pct = (v) => Math.round((v.w + v.d / 2) / Math.max(1, v.n) * 100);

// Raqib eng ko'p o'ynaydigan yo'l (ikkala tomonning eng ko'p uchragan yurishlari)
export const mainLine = (side, Chess, max = 12) => {
  const c = new Chess(); const out = [];
  while (out.length < max) {
    const list = movesAt(side, c.fen()); const total = list.reduce((a, v) => a + v.n, 0);
    if (!list.length || (out.length && list[0].n < 2)) break;
    out.push({ uci: list[0].uci, san: list[0].san, n: list[0].n, share: Math.round(list[0].n / total * 100) });
    c.move(list[0].san);
  }
  return out;
};

/**
 * Raqibga qarshi tayyor variant. oppWhite — raqib oq bilan o'ynaydimi.
 * Raqib navbatida — uning eng ko'p yurishi; mening navbatimda — u eng yomon natija ko'rsatgan javob
 * (o'zim o'ynaydigan yo'l bo'lsa afzal). evalPos bo'lsa, har yurishim dvigatelda tekshiriladi:
 * yomon yurish tavsiya qilinmaydi, o'rniga dvigatelning yurishi qo'yiladi.
 * evalPos(fen) -> { cp (navbatdagi tomon uchun), best (uci) }
 */
export const buildPlan = async ({ opp, mine = null, oppWhite, Chess, evalPos = null, max = 12 }) => {
  const side = oppWhite ? opp.w : opp.b; const own = mine ? (oppWhite ? mine.b : mine.w) : null; // men teskari rangdaman
  const c = new Chess(); const out = [];
  while (out.length < max) {
    const oppTurn = (c.turn() === 'w') === oppWhite; const fen = c.fen();
    const list = movesAt(side, fen); const total = list.reduce((a, v) => a + v.n, 0);
    if (oppTurn) {
      if (!list.length || (out.length > 1 && list[0].n < 2)) break;
      const m = c.move(list[0].san);
      out.push({ by: 'opp', san: m.san, uci: uciOf(m), n: list[0].n, share: Math.round(list[0].n / total * 100) });
      continue;
    }
    const known = own ? movesAt(own, fen) : [];
    const cand = list.filter((v) => v.n >= (out.length < 2 ? 3 : 2)).map((v) => {
      const mineN = known.find((x) => x.uci === v.uci)?.n || 0;
      return { ...v, mineN, s: (v.w + v.d / 2 + 2) / (v.n + 4) - (mineN >= 2 ? 0.1 : 0) }; // kam partiya — ishonch kam
    }).sort((a, b) => a.s - b.s);
    let pick = cand[0] || null; let engine = false; let cp = null;
    if (evalPos) {
      const before = await evalPos(fen);
      const good = async (v) => { const t = new Chess(fen); t.move(v.san); if (t.isGameOver()) return 0; const a = await evalPos(t.fen()); return a?.cp == null ? null : -a.cp; };
      pick = null;
      for (const v of cand.slice(0, 3)) {
        const after = await good(v);
        if (after == null || before?.cp == null || winPct(before.cp) - winPct(after) < 6) { pick = v; cp = after; break; }
      }
      if (!pick && before?.best) { pick = { uci: before.best, n: 0, mineN: 0 }; engine = true; cp = before.cp; }
    }
    if (!pick) break;
    const m = c.move({ from: pick.uci.slice(0, 2), to: pick.uci.slice(2, 4), promotion: pick.uci[4] });
    out.push({ by: 'me', san: m.san, uci: uciOf(m), n: pick.n, oppScore: pick.n ? pct(pick) : null, mineN: pick.mineN || 0, engine, cp });
    if (engine && !side.has(epd(c.fen()))) break; // raqib bu yerda hali bo'lmagan — undan keyingisini bilmaymiz
  }
  // Oxirgi so'z mening yurishimda tugasin
  while (out.length && out[out.length - 1].by === 'opp') out.pop();
  return out;
};

// ---------------- Xatolar ----------------
export const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
const cpOf = (e) => (e?.mate != null ? (e.mate > 0 ? 10000 : -10000) : e?.cp ?? null);
export const phaseOf = (ply, fen) => {
  const v = { q: 9, r: 5, b: 3, n: 3 }; let npm = 0; for (const ch of fen.split(' ')[0].toLowerCase()) npm += v[ch] || 0;
  return npm <= 26 ? 'end' : ply < 20 && npm >= 52 ? 'open' : 'mid';
};
/**
 * evals: 0..n pozitsiyalar uchun { cp|mate — OQ uchun, best — shu pozitsiyadagi eng yaxshi yurish (uci) }.
 * Raqibning har xatosi: qayerda, nima yurdi, nima yaxshiroq edi, qanchalik og'ir.
 */
export const mistakesOf = (g, evals, Chess) => {
  const c = new Chess(); const out = [];
  for (let i = 0; i < g.moves.length; i++) {
    const fen = c.fen(); let m;
    try { m = c.move(g.moves[i]); } catch (_) { break; }
    if ((i % 2 === 0) !== g.white) continue;
    const sgn = g.white ? 1 : -1; const a = cpOf(evals[i]); const b = c.isCheckmate() ? 10000 * sgn : cpOf(evals[i + 1]);
    if (a == null || b == null) continue;
    const loss = winPct(a * sgn) - winPct(b * sgn); const best = evals[i]?.best || null;
    if (loss < 10 || best === uciOf(m)) continue;
    let bestSan = null;
    if (best) { try { bestSan = new Chess(fen).move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }).san; } catch (_) { /* e'tiborsiz */ } }
    out.push({ game: g.id, url: g.url, vs: g.vs, white: g.white, ply: i, fen, san: m.san, uci: uciOf(m), best, bestSan, loss: Math.round(loss), kind: loss >= 15 ? 'blunder' : 'mistake', phase: phaseOf(i, fen), op: g.op });
  }
  return out;
};
// Sayt tahlili (yurishdan keyingi baholar) -> pozitsiyalar qatori
export const evalsFromReady = (g) => {
  const out = [{ cp: 20, best: g.ready[0]?.best || null }];
  for (let i = 0; i < g.moves.length; i++) { const a = g.ready[i]; out.push({ cp: a?.cp ?? null, mate: a?.mate ?? null, best: g.ready[i + 1]?.best || null }); }
  return out;
};
export const moveNo = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}${san}`;
export const summarizeMistakes = (list, games) => {
  const ph = { open: 0, mid: 0, end: 0 }; const rep = new Map();
  for (const m of list) { ph[m.phase]++; const k = epd(m.fen) + m.uci; const r = rep.get(k) || { ...m, times: 0 }; r.times++; rep.set(k, r); }
  return { total: list.length, blunders: list.filter((m) => m.kind === 'blunder').length, perGame: games ? Math.round(list.length / games * 10) / 10 : 0, phase: ph,
    repeated: [...rep.values()].filter((r) => r.times >= 2).sort((a, b) => b.times - a.times || b.loss - a.loss) };
};

// ---------------- Egizak bot ----------------
// Raqib shu pozitsiyada bo'lgan bo'lsa — o'zi o'ynagan yurishlardan, qanchalik ko'p o'ynagan bo'lsa shuncha ehtimol bilan
export const twinBook = (book, twinWhite, fen, rnd = Math.random) => {
  const list = movesAt(twinWhite ? book.w : book.b, fen); const total = list.reduce((a, v) => a + v.n, 0);
  if (!total || (total < 2 && Number(fen.split(' ')[5]) > 6)) return null;
  let r = rnd() * total;
  for (const v of list) { r -= v.n; if (r <= 0) return v.uci; }
  return list[0].uci;
};
// Kuch: serverdagi botlar bilan bir xil egri chiziq (src/play/engine.js), lekin yengillashtirilmagan
const CURVE = [[600, 320, 0.16], [800, 260, 0.12], [1000, 200, 0.085], [1200, 150, 0.06], [1400, 110, 0.04], [1600, 80, 0.025], [1800, 55, 0.015], [2000, 35, 0.008], [2100, 28, 0.005]];
export const HUMAN_MAX = 2100;
export const strength = (elo) => {
  const e = Math.max(600, Math.min(2100, elo));
  for (let i = 1; i < CURVE.length; i++) { const [e1, t1, b1] = CURVE[i]; const [e0, t0, b0] = CURVE[i - 1]; if (e <= e1) { const k = (e - e0) / (e1 - e0); return { temp: t0 + k * (t1 - t0), blunder: b0 + k * (b1 - b0), depth: e < 1000 ? 6 : e < 1500 ? 8 : 10 }; } }
  return { temp: 28, blunder: 0.005, depth: 10 };
};
// cands: [{ uci, cp }] — yaxshidan yomonga
export const twinChoose = (cands, elo, rnd = Math.random) => {
  if (!cands.length) return null;
  const { temp, blunder } = strength(elo); const best = cands[0].cp;
  if (cands.length > 1 && best < 9000 && rnd() < blunder) { const pool = cands.slice(1).filter((x) => best - x.cp >= 80 && best - x.cp <= 450); if (pool.length) return pool[Math.floor(rnd() * pool.length)].uci; }
  const w = cands.map((x) => Math.exp(-Math.max(0, best - x.cp) / temp)); let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) return cands[i].uci; }
  return cands[0].uci;
};
// Raqibning kuchi: oxirgi 30 partiyadagi reytinglar o'rtachasi (yo'q bo'lsa FIDE)
export const ratingOf = (games, fide = null) => {
  const r = [...games].sort((a, b) => b.at - a.at).map((g) => g.rating).filter(Boolean).slice(0, 30);
  if (r.length) return Math.round(r.reduce((a, x) => a + x, 0) / r.length);
  return fide?.standard || fide?.rapid || fide?.blitz || null;
};
