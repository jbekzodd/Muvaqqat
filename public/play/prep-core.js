// LIVO «Musobaqa repertuari»: sof hisob-kitoblar (tarmoq, doska va dvigatelsiz).
// Brauzerda ham, testlarda ham ishlaydi: Chess klassi va dvigatel tashqaridan beriladi.

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const BOOK_PLIES = 24;
export const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
export const uciOf = (m) => m.from + m.to + (m.promotion || '');
export const nameOk = (s) => /^[A-Za-z0-9][\w-]{1,29}$/.test(s);
// Havola, @ yoki bo'sh joy bilan yozilsa ham nikning o'zini oladi
export const cleanNick = (s) => String(s || '').trim().replace(/^https?:\/\//i, '').replace(/^(www\.|m\.)?(lichess\.org\/@|chess\.com\/(?:[a-z]{2}\/)?(?:member|profile))\//i, '').replace(/^@/, '').replace(/[/?#\s].*$/, '');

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
    rating: me?.rating || null, vr: vs?.rating || null, how: g.status === 'outoftime' ? 'time' : g.status || null, vs: vs?.user?.name || 'raqib', at: g.lastMoveAt || g.createdAt || 0,
    tc: g.speed || 'other',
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
    eco: /\[ECO "([A-E]\d\d)"\]/.exec(g.pgn)?.[1] || null, rating: mine.rating || null, vr: vs.rating || null, how: [mine.result, vs.result].includes('timeout') ? 'time' : mine.result || null, vs: vs.username || 'raqib', at: (g.end_time || 0) * 1000, tc: g.time_class || 'other', ready: null
  };
};

// Shaxmatning boshqa turlari (Chess960, Bughouse va h.k.): qoidasi yoki boshlang'ich holati boshqa,
// shuning uchun debyut va xatolarga qo'shilmaydi, faqat soni va natijasi ko'rsatiladi.
const VARIANT = { chess960: 'Chess960', bughouse: 'Bughouse', crazyhouse: 'Crazyhouse', kingofthehill: 'King of the Hill', kingOfTheHill: 'King of the Hill', threecheck: 'Uch shax', threeCheck: 'Uch shax', oddschess: 'Fora bilan', antichess: 'Antichess', atomic: 'Atomic', horde: 'Horde', racingKings: 'Racing Kings', fromPosition: 'Tayyor pozitsiyadan' };
export const variantOf = (g, name) => {
  const low = name.toLowerCase(); const cc = 'rules' in g; const v = cc ? g.rules : g.variant;
  const own = v === 'chess' || v === 'standard'; const setup = cc ? /\[SetUp "1"\]/.test(g.pgn || '') : !!g.initialFen;
  if (own && !setup) return null;
  const nm = (x) => (cc ? x?.username : x?.user?.name) || ''; const side = ['white', 'black'].find((k) => nm(cc ? g[k] : g.players?.[k]).toLowerCase() === low);
  if (!side) return null;
  const res = cc ? (g[side].result === 'win' ? 'w' : CC_DRAW.includes(g[side].result) ? 'd' : 'l') : !g.winner ? 'd' : g.winner === side ? 'w' : 'l';
  return { type: own ? VARIANT.fromPosition : VARIANT[v] || v, res };
};

// ---------------- Ism bilan izlash ----------------
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };
export const latin = (t) => String(t || '').toLowerCase().replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? '').replace(/['’‘`ʻʼ]/g, '').replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ').trim();
// FIDE ro'yxatida o'zbek ismlari har xil yoziladi (Xamroqulov / Khamrakulov / Hamrokulov), shuning uchun bir nechta yozuv sinaladi
export const nameVariants = (t) => {
  const a = latin(t); if (!a) return [];
  const kh = a.replace(/x/g, 'kh').replace(/q/g, 'k'); const h = a.replace(/x/g, 'h').replace(/q/g, 'k');
  const dj = kh.replace(/j/g, 'dj'); const last = a.split(' ').sort((x, y) => y.length - x.length)[0];
  return [...new Set([a, kh, h, dj, kh.replace(/yo/g, 'e'), last, last.replace(/x/g, 'kh').replace(/q/g, 'k')])].filter((x) => x.length >= 3).slice(0, 6);
};
// Ikki yozuv bir ismmi (harf farqlari hisobga olinadi). 0..1: so'rovdagi so'zlarning qancha qismi mos
const fold = (t) => latin(t).replace(/[,-]/g, ' ').replace(/kh|x/g, 'h').replace(/q/g, 'k').replace(/dj|zh/g, 'j').replace(/yo/g, 'e').replace(/iy|yi/g, 'i').replace(/o/g, 'a').split(' ').filter((x) => x.length > 1);
export const nameScore = (query, name) => {
  const q = fold(query); const n = fold(name); if (!q.length || !n.length) return 0;
  // aynan mos so'z 1, oxiri farq qiladigani (Karimov / Karimova) 0.9
  return Math.round(q.reduce((a, x) => a + (n.includes(x) ? 1 : n.some((y) => x.length >= 5 && y.length >= 5 && (y.startsWith(x.slice(0, -1)) || x.startsWith(y.slice(0, -1)))) ? 0.9 : 0), 0) / q.length * 100) / 100;
};
export const googleUrl = (name) => `https://www.google.com/search?q=${encodeURIComponent(`"${String(name).trim()}" shaxmat OR chess (site:chess.com/member OR site:lichess.org OR site:chess-results.com OR site:ratings.fide.com)`)}`;

// ---------------- PGN (musobaqa partiyalari, fayl) ----------------
export const splitPgn = (t) => String(t || '').replace(/\r/g, '').split(/\n(?=\[Event )/).map((x) => x.trim()).filter((x) => /^\[/.test(x));
const tag = (pgn, k) => new RegExp(`\\[${k} "([^"]*)"\\]`).exec(pgn)?.[1] || '';
// who: { fide, name }. Raqib qaysi rangda ekani FIDE ID, bo'lmasa ismi bo'yicha topiladi
export const fromPgn = (pgn, who, extra = {}) => {
  if (/\[SetUp "1"\]/.test(pgn) || /\[Variant "(?!Standard)/i.test(pgn)) return null;
  const side = who.side || ['White', 'Black'].find((k) => (who.fide && tag(pgn, k + 'FideId') === String(who.fide))) || (who.name && ['White', 'Black'].map((k) => [k, nameScore(who.name, tag(pgn, k))]).filter((x) => x[1] >= 0.5).sort((a, b) => b[1] - a[1])[0]?.[0]);
  if (!side) return null;
  let body = pgn.replace(/^\s*\[[^\n]*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  for (let i = 0; i < 6 && /\(/.test(body); i++) body = body.replace(/\([^()]*\)/g, ' '); // qavs ichidagi variantlar
  const moves = pgnMoves(body).map((m) => m.replace(/[!?]+$/, '').replace(/0/g, 'O').replace(/^O-O-O|^O-O/, (x) => x)).map((m) => (/^O-O/.test(m) ? m : m.replace(/O/g, '0')));
  if (moves.length < 4) return null;
  const white = side === 'White'; const r = tag(pgn, 'Result'); const date = tag(pgn, 'UTCDate') || tag(pgn, 'Date');
  return { id: 'p' + (extra.id || tag(pgn, 'Site') + date + moves.slice(0, 12).join('') + tag(pgn, 'Round')), url: extra.url || null, white, moves, res: r === '1/2-1/2' ? 'd' : (r === '1-0') === white ? 'w' : 'l', op: tag(pgn, 'Opening').split(':')[0], eco: tag(pgn, 'ECO') || null,
    rating: Number(tag(pgn, side + 'Elo')) || null, vr: Number(tag(pgn, (white ? 'Black' : 'White') + 'Elo')) || null, vs: tag(pgn, white ? 'Black' : 'White').replace(/^([^,]+), *(.+)$/, '$2 $1') || 'raqib', at: Date.parse(date.replace(/\./g, '-').replace(/\?\?/g, '01')) || 0, tc: extra.tc || 'otb', ready: null };
};
// Faylda eng ko'p uchragan ism (raqib nomi yozilmagan bo'lsa)
export const mainPlayer = (list) => { const m = new Map(); for (const g of list) for (const k of ['White', 'Black']) { const n = tag(g, k); if (n) m.set(n, (m.get(n) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null; };
export const TC = { otb: 'Musobaqa', classical: 'Klassik', rapid: 'Rapid', blitz: 'Blits', bullet: 'Bullet', ultraBullet: 'Ultrabullet', daily: 'Kunlik', correspondence: 'Yozishma', other: 'Boshqa' };
export const typeCounts = (games) => { const m = {}; for (const g of games) m[g.tc] = (m[g.tc] || 0) + 1; return Object.keys(TC).filter((k) => m[k]).map((k) => [k, TC[k], m[k]]); };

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

// ---------------- Raqib kartasi: kuchi, uslubi, zaif va xavfli tomonlari ----------------
// Hamma xulosa partiyalardan hisoblanadi. Kam partiyada son nolga tortiladi: 3 ta partiyadan katta gap chiqmasin.
export const expect = (d) => 1 / (1 + 10 ** (-d / 400));
const perf = (p) => { const x = Math.max(0.05, Math.min(0.95, p)); return 400 * Math.log10(x / (1 - x)); };
const scoreOf = (g) => (g.res === 'w' ? 1 : g.res === 'd' ? 0.5 : 0);
// Kutilganidan necha reyting ochkosi yuqori (+) yoki past (-) o'ynaydi
export const shiftOf = (list) => {
  const n = list.length; if (!n) return { n: 0, s: null, d: 0 };
  const s = list.reduce((a, g) => a + scoreOf(g), 0) / n;
  const e = list.reduce((a, g) => a + (g.rating && g.vr ? expect(g.rating - g.vr) : 0.5), 0) / n;
  return { n, s: Math.round(s * 100), d: Math.round((perf(s) - perf(e)) * n / (n + 15)) };
};
const lenOf = (g) => Math.ceil(g.moves.length / 2);
export const ZONES = [['fast', 'Tez janglar', '25 yurishgacha tugagan', (g) => lenOf(g) <= 25], ['mid', "O'rta uzunlik", '26 dan 40 yurishgacha', (g) => lenOf(g) > 25 && lenOf(g) <= 40], ['long', 'Uzoq partiyalar', '40 yurishdan uzoq', (g) => lenOf(g) > 40]];
export const openingStats = (games, white) => {
  const m = new Map(); for (const g of games) if (g.white === white) { if (!m.has(g.op)) m.set(g.op, []); m.get(g.op).push(g); }
  return [...m.entries()].map(([op, l]) => ({ op, w: l.filter((g) => g.res === 'w').length, d_: l.filter((g) => g.res === 'd').length, ...shiftOf(l) })).sort((a, b) => b.n - a.n);
};
export const WEAK = -20; export const STRONG = 20;
export const profileOf = (games) => {
  const all = shiftOf(games); const lost = games.filter((g) => g.res === 'l'); const oW = openingStats(games, true); const oB = openingStats(games, false);
  const known = [...oW, ...oB].filter((x) => x.n >= 3); // o'zining o'rtachasiga nisbatan
  const rel = (x) => x.n >= 4 && x.d - all.d;
  const timed = lost.filter((g) => g.how); // vaqt haqida ma'lumot bor partiyalar
  return { all, white: shiftOf(games.filter((g) => g.white)), black: shiftOf(games.filter((g) => !g.white)), oW, oB, known: known.length, weak: known.filter((x) => rel(x) <= WEAK || (x.n >= 4 && x.s <= 35)).length,
    zones: ZONES.map(([k, t, sub, f]) => ({ k, t, sub, ...shiftOf(games.filter(f)) })),
    up: shiftOf(games.filter((g) => g.rating && g.vr && g.vr - g.rating >= 100)), down: shiftOf(games.filter((g) => g.rating && g.vr && g.rating - g.vr >= 100)),
    draws: games.length ? games.filter((g) => g.res === 'd').length / games.length : 0, lost: lost.length, onTime: lost.filter((g) => g.how === 'time').length, timed: timed.length };
};
// Bitta partiyaning belgilari (uslub uchun)
export const featuresOf = (g, Chess) => {
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9 }; const c = new Chess(); let me = 39; let his = 39; let npm = 62; let checks = 0; let queens = 2; let qOff = null; let end = false; let run = 0; let sac = false; const castle = {};
  for (let i = 0; i < g.moves.length; i++) {
    let m; try { m = c.move(g.moves[i]); } catch (_) { break; }
    const own = (i % 2 === 0) === g.white;
    if (m.captured) { const v = V[m.captured]; if (own) his -= v; else me -= v; if (m.captured !== 'p') npm -= v; if (m.captured === 'q' && --queens === 0 && qOff == null) qOff = i; }
    if (m.promotion) { const v = V[m.promotion] - 1; if (own) me += v; else his += v; npm += v + 1; if (m.promotion === 'q') queens++; }
    if (/[kq]/.test(m.flags)) castle[m.color] = m.flags.includes('q') ? 'q' : 'k';
    if (own && /[+#]/.test(m.san)) checks++;
    run = me - his <= -2 ? run + 1 : 0; if (run >= 7) sac = true; if (npm <= 26) end = true;
  }
  return { len: lenOf(g), checks, trade: qOff != null && qOff < 50, end, sac: sac && g.res !== 'l', opp: !!(castle.w && castle.b && castle.w !== castle.b), res: g.res };
};
// Solishtirish uchun o'rtacha qiymatlar: Lichess'dagi 8 xil o'yinchining 580 ga yaqin partiyasidan olingan (o'rtacha, tarqoqlik, vazn)
const REF = { checks: [0.68, 0.17, 1], sac: [0.07, 0.05, 1], opp: [0.12, 0.055, 0.7], trade: [0.3, 0.05, -1], len: [39, 8, -0.5] };
export const STYLE_MIN = 15;
export const styleOf = (f) => {
  const n = f.length; if (n < STYLE_MIN) return null; const avg = (h) => f.reduce((a, x) => a + Number(h(x)), 0) / n;
  const v = { checks: avg((x) => x.checks / Math.max(1, x.len) * 10), sac: avg((x) => x.sac), opp: avg((x) => x.opp), trade: avg((x) => x.trade), len: avg((x) => x.len) };
  let z = 0; let w = 0; for (const k of Object.keys(REF)) { const [m, sd, k0] = REF[k]; z += Math.max(-2.5, Math.min(2.5, (v[k] - m) / sd)) * k0; w += Math.abs(k0); }
  const tac = Math.round(Math.max(5, Math.min(95, 50 + 18 * z / w * Math.min(1, n / 40)))); const p = (x) => Math.round(x * 100);
  const facts = [['sac', `Material berib o'ynagan va yutqazmagan partiyalari ${p(v.sac)}%`], ['trade', `Farzinlarni erta almashtiradi: ${p(v.trade)}% partiyada`], ['opp', `Turli tomonga rokirovka: ${p(v.opp)}% partiyada`], ['checks', `Har 10 yurishga ${v.checks.toFixed(1)} ta shax`], ['len', `Partiyasi o'rtacha ${Math.round(v.len)} yurish`]]
    .map(([k, t]) => ({ t, z: Math.abs((v[k] - REF[k][0]) / REF[k][1]) })).sort((a, b) => b.z - a.z).slice(0, 3).map((x) => x.t);
  const s = (l) => (l.length ? Math.round(l.reduce((a, x) => a + scoreOf(x), 0) / l.length * 100) : null); const q1 = f.filter((x) => x.trade); const q0 = f.filter((x) => !x.trade);
  return { n, tac, label: tac >= 58 ? 'Taktik' : tac <= 42 ? 'Pozitsion' : 'Aralash', facts, off: { n: q1.length, s: s(q1) }, on: { n: q0.length, s: s(q0) } };
};

// ---------------- Reyting va yutish imkoni ----------------
const SITE = { l: 'Lichess', c: 'Chess.com', p: 'Musobaqa' };
// Har sayt va vaqt turi bo'yicha hozirgi reyting (oxirgi 10 partiya o'rtachasi)
export const poolsOf = (games) => {
  const m = new Map(); for (const g of [...games].sort((a, b) => b.at - a.at)) { if (!g.rating || g.id[0] === 'p') continue; const k = g.id[0] + ':' + g.tc; if (!m.has(k)) m.set(k, []); m.get(k).push(g.rating); }
  return [...m.entries()].map(([k, l]) => { const r = l.slice(0, 10); const [s, tc] = k.split(':'); return { k, site: SITE[s], tc, name: `${SITE[s]} ${(TC[tc] || tc).toLowerCase()}`, n: l.length, r: Math.round(r.reduce((a, x) => a + x, 0) / r.length) }; }).sort((a, b) => b.n - a.n);
};
// Uch xil shkalani bittaga keltirish: Lichess sonlari pastda ancha baland, yuqorida deyarli teng. Bu aniq formula emas, taxmin.
export const toCommon = (site, r) => (site === 'Lichess' ? Math.round(r - Math.max(0, Math.min(400, (2500 - r) * 0.28))) : r);
export const overall = (games, fide = null) => {
  const l = poolsOf(games).filter((x) => x.n >= 3 && !['ultraBullet', 'daily', 'correspondence'].includes(x.tc)).map((x) => ({ r: toCommon(x.site, x.r), w: Math.min(30, x.n) * (x.tc === 'bullet' ? 0.5 : 1) }));
  if (fide?.standard || fide?.rapid) l.push({ r: fide.standard || fide.rapid, w: 40 });
  const w = l.reduce((a, x) => a + x.w, 0); return w ? Math.round(l.reduce((a, x) => a + x.r * x.w, 0) / w) : null;
};
// Ikkalangizni bir xil o'lchov bilan solishtirish: avval FIDE, keyin bir sayt va bir vaqt, bo'lmasa taxminiy umumiy daraja
export const baseOf = (opp, me) => {
  if (opp.fide?.standard && me.fide?.standard) return { a: opp.fide.standard, b: me.fide.standard, name: 'FIDE klassik', rough: false };
  const A = poolsOf(opp.games); const B = poolsOf(me.games);
  const both = A.map((x) => ({ x, y: B.find((q) => q.k === x.k) })).filter((q) => q.y && Math.min(q.x.n, q.y.n) >= 5).map((q) => ({ ...q, v: Math.min(q.x.n, q.y.n, 30) * ({ classical: 1.6, rapid: 1.5, blitz: 1.2, bullet: 0.6, ultraBullet: 0.3 }[q.x.tc] || 0.5) })).sort((p, q) => q.v - p.v)[0]; // musobaqaga yaqinroq vaqt afzal
  if (both) return { a: both.x.r, b: both.y.r, name: both.x.name, rough: false };
  const a = overall(opp.games, opp.fide); const b = overall(me.games, me.fide);
  return a && b ? { a, b, name: 'umumiy daraja', rough: true } : null;
};
// d: men raqibdan necha ochko kuchliman. draws: durang ulushi. Natija foizda, yig'indisi 100
export const chance = (d, draws = 0.1) => {
  const e = expect(d); const dr = Math.min(draws, 1.6 * Math.min(e, 1 - e)); const draw = Math.round(dr * 100); const win = Math.max(1, Math.min(99 - draw, Math.round((e - dr / 2) * 100))); // 0% yoki 100% deb va'da berilmaydi
  return { win, draw, loss: 100 - win - draw };
};
// Yonma-yon: har bo'limda kim kuchli (asosiy reyting + shu bo'limdagi farq)
export const compare = (o, m, base) => {
  const rows = []; const add = (t, sub, a, b, min) => { if (a.n >= min && b.n >= min) rows.push({ t, sub, opp: a, me: b, gap: Math.round((base.b + b.d) - (base.a + a.d)) }); };
  o.zones.forEach((z, i) => add(z.t, z.sub, z, m.zones[i], 6));
  for (const [mine, his, sub] of [[m.oW, o.oB, 'siz oq'], [m.oB, o.oW, 'siz qora']]) for (const x of mine) { const y = his.find((q) => q.op === x.op); if (y) add(x.op, sub, y, x, 4); }
  return rows.sort((a, b) => b.gap - a.gap);
};

// Qayerda yutsa bo'ladi (good) va nima xavfli (hard). Har gapning ortida shu raqibning o'z soni turadi.
export const verdict = ({ o, sty = null, m = null, base = null, rows = [] }) => {
  const good = []; const hard = []; const pt = (d) => `${Math.abs(d)} ochko`; const rel = (x) => x.d - o.all.d;
  if (base) { const g = base.b - base.a; if (g <= -50) hard.push(`Reytingi sizdan ${-g} ochko baland (${base.name}: ${base.a} va ${base.b}).${g <= -250 ? " Oddiy o'yinda yutish qiyin, durang ham yaxshi natija." : ''}`); else if (g >= 50) good.push(`Reytingingiz undan ${g} ochko baland (${base.name}: ${base.b} va ${base.a}).`); else good.push(`Kuchingiz deyarli teng (${base.name}: siz ${base.b}, u ${base.a}). Tayyorgarlik hal qiladi.`); }
  for (const [list, me, he] of [[o.oB, 'Oq', 'qora'], [o.oW, 'Qora', 'oq']]) {
    const l = list.filter((x) => x.n >= 4).sort((a, b) => rel(a) - rel(b)); const w = l[0]; const s = l[l.length - 1];
    if (w && rel(w) <= WEAK) good.push(`${me} bilan: "${w.op}" ${w.s > 60 ? 'uning nisbatan zaifroq joyi' : 'sizga qulay'}. U ${he} bilan ${w.n} partiyada ${w.s}% olgan, bu o'z darajasidan ${pt(rel(w))} past.`);
    if (s && rel(s) >= STRONG && s.s >= 50) hard.push(`"${s.op}"da ehtiyot bo'ling: u ${he} bilan ${s.n} partiyada ${s.s}% olgan, o'z darajasidan ${pt(rel(s))} baland.`);
  }
  const z = o.zones.filter((x) => x.n >= 6).sort((a, b) => rel(a) - rel(b)); const HOW = { fast: "O'yinni tez keskinlashtiring", mid: "26-40-yurishlar oralig'ida bosimni oshiring", long: "Almashtirib, partiyani uzoqqa cho'zing" }; const BAD = { fast: 'Boshida juda ehtiyot bo\'ling', mid: "26-40-yurishlarda diqqatni bo'shashtirmang", long: "Endshpilga shoshilmang" };
  if (z.length > 1 && rel(z[0]) <= WEAK && z[0].s <= 60) good.push(`${HOW[z[0].k]}: ${z[0].sub} partiyalarida natijasi ${z[0].s}%, umumiy natijasi esa ${o.all.s}%.`);
  if (z.length > 1 && rel(z[z.length - 1]) >= STRONG && z[z.length - 1].s >= 50) hard.push(`${BAD[z[z.length - 1].k]}: ${z[z.length - 1].sub} partiyalarida natijasi ${z[z.length - 1].s}%, umumiy natijasi ${o.all.s}%.`);
  if (o.timed >= 8 && o.onTime / o.timed >= 0.3) good.push(`Mag'lubiyatlarining ${Math.round(o.onTime / o.timed * 100)}% vaqti tugagani uchun. Tez va aniq yuring, vaqtni tejang.`);
  if (sty && sty.off.n >= 8 && sty.on.n >= 8 && Math.abs(sty.off.s - sty.on.s) >= 10) { if (sty.off.s < sty.on.s) good.push(`Farzinlarni almashtiring: shunda uning natijasi ${sty.on.s}% dan ${sty.off.s}% ga tushadi.`); else hard.push(`Farzinlarni erta almashtirmang: farzinsiz o'yinda natijasi ${sty.off.s}%, farzin bilan ${sty.on.s}%.`); }
  if (o.up.n >= 8 && o.up.d >= STRONG && o.up.s >= 40) hard.push(`O'zidan kuchlilarga qarshi ham yaxshi o'ynaydi: ${o.up.n} partiyada ${o.up.s}%.`);
  if (o.down.n >= 8 && o.down.d <= WEAK && o.down.s < 80) good.push(`O'zidan 100 ochko va undan past o'yinchilarga kutilganidan ko'p yutqazadi: ${o.down.n} partiyada ${o.down.s}%.`);
  const last = rows[rows.length - 1]; if (last && last.gap <= -60) hard.push(`Eng qiyin joyingiz: ${last.t} (${last.sub}). Bu yerda u sizdan ${-last.gap} ochko kuchli.`);
  if (m && rows.length > 1 && base && base.b < base.a && rows[0].gap > base.b - base.a + 20) good.push(`Farq eng kichik joy: ${rows[0].t} (${rows[0].sub}).${rows[0].gap > 0 ? ` Bu yerda siz ${rows[0].gap} ochko kuchlisiz.` : " Baribir u kuchliroq, lekin imkon shu yerda ko'proq."}`);
  return { good, hard };
};
// Eng og'ir mag'lubiyatlari: o'zidan kuchsizga yoki juda tez yutqazganlari
export const worstGames = (games, k = 5) => games.filter((g) => g.res === 'l').map((g) => ({ g, len: lenOf(g), low: g.rating && g.vr ? g.rating - g.vr : 0 })).sort((a, b) => (b.low - b.len * 4) - (a.low - a.len * 4)).slice(0, k);
