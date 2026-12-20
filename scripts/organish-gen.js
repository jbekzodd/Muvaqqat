/**
 * O'rganish bo'limi: mavzular va testlarni yaratadi va har javobni chess.js bilan tekshiradi.
 * Ishga tushirish: node scripts/organish-gen.js  →  public/app/organish.js
 * Yangi mavzu yoki savol qo'shish: shu fayldagi TOPICS ro'yxatiga yozing va qayta ishga tushiring.
 * Matnlar o'zimizniki; hech qanday boshqa usul nomi yozilmaydi.
 */
const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

const FILES = 'abcdefgh';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// ['Kg1','kg8','Rd1'] → FEN (katta harf oq, kichik qora)
const fen = (list, turn = 'w', castle = '-', ep = '-') => {
  const b = Array.from({ length: 8 }, () => Array(8).fill(''));
  for (const s of list) { const p = s[0], sq = s.slice(1); const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; if (b[r][f]) throw new Error('band katak ' + s); b[r][f] = p; }
  const rows = [];
  for (let r = 7; r >= 0; r--) { let row = '', e = 0; for (let f = 0; f < 8; f++) { if (b[r][f]) { if (e) row += e; e = 0; row += b[r][f]; } else e++; } if (e) row += e; rows.push(row); }
  return rows.join('/') + ` ${turn} ${castle} ${ep} 0 1`;
};
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

// Shohsiz doskada bitta dona yurishi (to'siq va urish bilan)
const soloDests = (f, sq) => {
  const rows = f.split(' ')[0].split('/'); const B = {};
  rows.forEach((row, i) => { let x = 0; for (const c of row) { if (/\d/.test(c)) x += +c; else { B[FILES[x] + (8 - i)] = c; x++; } } });
  const pc = B[sq]; if (!pc) throw new Error('dona yo\'q ' + sq);
  const t = pc.toLowerCase(), white = pc === pc.toUpperCase();
  const fi = FILES.indexOf(sq[0]), ri = +sq[1] - 1, out = [];
  const at = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? FILES[x] + (y + 1) : null);
  const enemy = (s) => B[s] && (B[s] === B[s].toUpperCase()) !== white;
  const step = (x, y) => { const s = at(x, y); if (!s) return false; if (!B[s]) { out.push(s); return true; } if (enemy(s)) out.push(s); return false; };
  const ray = (dx, dy) => { for (let k = 1; k < 8; k++) if (!step(fi + dx * k, ri + dy * k)) break; };
  if (t === 'r' || t === 'q') [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => ray(a, b));
  if (t === 'b' || t === 'q') [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => ray(a, b));
  if (t === 'n') [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([a, b]) => step(fi + a, ri + b));
  if (t === 'k') for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) step(fi + a, ri + b);
  if (t === 'p') {
    const d = white ? 1 : -1; const s1 = at(fi, ri + d);
    if (s1 && !B[s1]) { out.push(s1); const s2 = at(fi, ri + 2 * d); if (((white && ri === 1) || (!white && ri === 6)) && s2 && !B[s2]) out.push(s2); }
    for (const dx of [-1, 1]) { const s = at(fi + dx, ri + d); if (s && enemy(s)) out.push(s); }
  }
  return out.sort();
};

// Shohsiz doska: dona ro'yxati {sq: 'R'}
const boardOf = (f) => { const B = {}; f.split(' ')[0].split('/').forEach((row, i) => { let x = 0; for (const c of row) { if (/\d/.test(c)) x += +c; else { B[FILES[x] + (8 - i)] = c; x++; } } }); return B; };
const fenOf = (B, turn) => { const rows = []; for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const fl of FILES) { const p = B[fl + r]; if (p) { if (e) row += e; e = 0; row += p; } else e++; } if (e) row += e; rows.push(row); } return rows.join('/') + ` ${turn} - - 0 1`; };
const isWhite = (p) => p === p.toUpperCase();
const oppCaptures = (c, sq) => c.moves({ verbose: true }).filter((m) => m.to === sq);
// Bir katakdagi almashuvlar: navbatdagi tomon eng arzon dona bilan uradi; qancha yutishi
const see = (c, sq) => {
  const caps = c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured);
  if (!caps.length) return 0;
  caps.sort((a, b) => VAL[a.piece] - VAL[b.piece]);
  const m = caps[0]; const t = new Chess(c.fen()); t.move(m.san);
  return Math.max(0, VAL[m.captured] - see(t, sq));
};
const mateIn1 = (c) => c.moves({ verbose: true }).some((m) => m.san.endsWith('#'));
const RULES = {
  win_capture: (c, m) => { if (!m.captured) return false; const t = new Chess(c.fen()); t.move(m.san); return VAL[m.captured] - see(t, m.to) > 0; },
  promote: (c, m) => !!m.promotion && m.promotion === 'q',
  mate2: (c, m) => {
    const t = new Chess(c.fen()); t.move(m.san);
    if (t.isGameOver()) return false;
    return t.moves().every((r) => { const u = new Chess(t.fen()); u.move(r); return mateIn1(u); });
  },
  capture_free: (c, m) => { if (!m.captured) return false; const t = new Chess(c.fen()); t.move(m.san); return oppCaptures(t, m.to).length === 0; },
  capture_any: (c, m) => !!m.captured,
  mate: (c, m) => m.san.endsWith('#'),
  check: (c, m) => /[+#]$/.test(m.san),
  legal: () => true,
  attack_safe: (c, m, q) => {
    if (m.captured) return false;
    const t = new Chess(c.fen()); t.move(m.san);
    if (oppCaptures(t, m.to).length) return false;
    const parts = t.fen().split(' '); parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
    let u; try { u = new Chess(parts.join(' ')); } catch (_) { return false; }
    return u.moves({ verbose: true }).some((x) => x.from === m.to && x.captured && x.captured !== 'k' && (!q.t || x.to === q.t));
  },
  save: (c, m, q) => { if (m.from !== q.target) return false; const t = new Chess(c.fen()); t.move(m.san); return oppCaptures(t, m.to).length === 0; },
  protect: (c, m, q) => {
    if (m.from === q.target || m.captured) return false;
    const t = new Chess(c.fen()); t.move(m.san);
    const piece = t.get(q.target); if (!piece) return false;
    const caps = oppCaptures(t, q.target); if (!caps.length) return false;
    for (const x of caps) {
      if (VAL[x.piece] < VAL[piece.type]) return false;
      const u = new Chess(t.fen()); u.move(x.san); if (!oppCaptures(u, q.target).length) return false;
    }
    if (oppCaptures(t, m.to).length) return false;
    return true;
  }
};

const Q = {
  choice: (q, opts, a, f) => ({ k: 'choice', q, opts, a, ...(f ? { fen: f } : {}) }),
  tap: (q, sq, orient = 'white') => ({ k: 'tap', q, sq, fen: EMPTY, orient }),
  tapall: (q, list, from) => { const f = fen(list); return { k: 'tapall', q, fen: f, from, ans: soloDests(f, from), _list: list }; },
  tapallK: (q, list, from, turn = 'w') => { const f = fen(list, turn); const c = new Chess(f); return { k: 'tapall', q, fen: f, from, ans: [...new Set(c.moves({ square: from, verbose: true }).map((m) => m.to))].sort() }; },
  move: (q, list, turn, rule, extra = {}) => {
    const f = fen(list, turn, extra.castle, extra.ep); const c = new Chess(f);
    if (rule === 'mate2' && mateIn1(c)) throw new Error('bir yurishda mat bor: ' + f);
    const all = c.moves({ verbose: true });
    let ans;
    if (rule === 'explicit') { ans = extra.ans; for (const s of ans) if (!all.find((m) => m.san === s)) throw new Error(`noqonuniy javob ${s} ${f}`); }
    else ans = all.filter((m) => RULES[rule](c, m, extra)).map((m) => m.san);
    if (!ans.length) throw new Error(`javob yo'q: ${q} ${f}`);
    if (c.isCheckmate() || c.isStalemate()) throw new Error('yakunlangan pozitsiya ' + f);
    const flip = f.split(' '); flip[1] = turn === 'w' ? 'b' : 'w';
    if (new Chess(flip.join(' ')).inCheck()) throw new Error('navbati yo\'q tomonga shax: ' + f);
    return { k: 'move', q, fen: f, ans };
  },
  // Holat savoli: mat / pat / yurish bor (javob chess.js bilan hisoblanadi)
  state: (list, turn) => {
    const f = fen(list, turn); const c = new Chess(f);
    const a = c.isCheckmate() ? 0 : c.isStalemate() ? 1 : 2;
    const side = turn === 'w' ? 'Oqlar' : 'Qoralar';
    return { k: 'choice', q: `Navbat: ${side}. Bu qanday holat?`, opts: ['Mat', 'Pat (durang)', "Yurish bor, o'yin davom etadi"], a, fen: f };
  },
  // Rokirovka qila oladimi? (javob chess.js bilan)
  castle: (list, turn, rights, side) => {
    const f = fen(list, turn, rights); const c = new Chess(f);
    const can = c.moves().includes(side);
    const who = turn === 'w' ? 'Oqlar' : 'Qoralar'; const kind = side === 'O-O' ? 'kichik' : 'katta';
    return { k: 'choice', q: `${who} ${kind} rokirovka qila oladimi?`, opts: ['Ha', "Yo'q"], a: can ? 0 : 1, fen: f };
  },
  // Shohsiz pozitsiyada yurish (faqat o'tilgan donalar bilan). rule: capture_free | capture_any | explicit
  smove: (q, list, turn, rule, extra = {}) => {
    const f = fen(list, turn); const B = boardOf(f); const white = turn === 'w';
    const dests = {};
    for (const [sq, p] of Object.entries(B)) if (isWhite(p) === white && (!extra.from || extra.from === sq)) { const d = soloDests(f, sq); if (d.length) dests[sq] = d; }
    const moves = []; for (const [o, ds] of Object.entries(dests)) for (const d of ds) moves.push([o, d]);
    const enemyReach = (B2) => { const g = fenOf(B2, white ? 'b' : 'w'); const out = new Set(); for (const [sq, p] of Object.entries(B2)) if (isWhite(p) !== white) soloDests(g, sq).forEach((x) => out.add(x)); return out; };
    let ans;
    if (rule === 'explicit') ans = extra.ans;
    else ans = moves.filter(([o, d]) => {
      if (!B[d]) return false;
      if (rule === 'capture_any') return true;
      const B2 = { ...B }; B2[d] = B2[o]; delete B2[o]; return !enemyReach(B2).has(d);
    }).map(([o, d]) => o + d);
    for (const a of ans) if (!moves.find(([o, d]) => o + d === a)) throw new Error('noqonuniy ' + a + ' ' + f);
    if (!ans.length) throw new Error(`javob yo'q: ${q} ${f}`);
    return { k: 'smove', q, fen: f, dests, ans };
  },
  // Bo'sh doskada belgi (yulduzcha) qaysi katakda?
  mark: (q, sq, opts, orient = 'white') => ({ k: 'choice', q, opts, a: opts.indexOf(sq), fen: EMPTY, mark: sq, orient }),
  collect: (q, p, from, stars) => ({ k: 'collect', q, p, from, stars })
};
const W = 'w', B = 'b';

const TOPICS = [
  // ---------------- 1. Doska ----------------
  { id: 't_doska', sec: 'Boshlang\'ich', t: 'Shaxmat doskasi va kataklar',
    goal: "Doskani to'g'ri qo'yish va har bir katakning nomini topishni o'rganasiz.",
    text: "<p>Shaxmat doskasida <b>64 ta katak</b> bor: 32 tasi oq, 32 tasi qora. Doska shunday qo'yiladi: o'yinchining <b>o'ng pastki burchagida oq katak</b> bo'ladi.</p><p>Pastdagi harflar (<b>a–h</b>) ustunlarni, chetdagi raqamlar (<b>1–8</b>) qatorlarni bildiradi. Katak nomi harf va raqamdan iborat: masalan, <b>e4</b> — e ustuni va 4-qator.</p><p>Bir rangdagi kataklar qiya chiziq bo'ylab tizilsa, bu <b>diagonal</b> deyiladi. Eng uzun diagonallar: a1–h8 va h1–a8.</p>",
    test: [
      Q.choice('Shaxmat doskasida nechta katak bor?', ['32', '64', '100'], 1),
      Q.tap('e4 katagini bosing.', 'e4'),
      Q.tap('b2 katagini bosing.', 'b2'),
      Q.tap('h7 katagini bosing.', 'h7'),
      Q.mark('Sariq belgi qaysi katakda turibdi?', 'c6', ['c6', 'c3', 'f6', 'b6']),
      Q.mark('Sariq belgi qaysi katakda turibdi?', 'd3', ['d6', 'd3', 'e3', 'c3']),
      Q.choice("a1–h8 diagonalida nechta katak bor?", ['6', '7', '8'], 2),
      Q.mark("Doska qoralar tomonidan ko'rsatilgan. Sariq belgi qaysi katakda?", 'g2', ['b7', 'g2', 'b2', 'g7'], 'black'),
      Q.choice("O'yinni kim boshlaydi?", ['Oqlar', 'Qoralar', 'Ikkalasi bir vaqtda'], 0),
      Q.tap("Doska qoralar tomonidan ko'rsatilgan. c7 katagini bosing.", 'c7', 'black')
    ] },
  // ---------------- 2. Rux ----------------
  { id: 't_rux', sec: 'Donalar qanday yuradi', t: 'Rux',
    goal: "Rux qanday yurishi va qanday urib olishini o'rganasiz.",
    text: "<p><b>Rux</b> to'g'ri chiziq bo'ylab yuradi: oldinga, orqaga, chapga va o'ngga, istalgancha katak. Bo'sh doskada u <b>14 ta</b> katakka yura oladi.</p><p>Yo'lida o'z donasi tursa, undan o'tolmaydi. Raqib donasi tursa, uni <b>urib olib</b>, o'rniga turadi.</p>",
    test: [
      Q.choice('Rux qanday yuradi?', ["To'g'ri chiziq bo'ylab: oldinga, orqaga va yonga", "Faqat diagonal bo'ylab", '"G" harfi shaklida'], 0),
      Q.tapall('Rux yura oladigan barcha kataklarni belgilang.', ['Re4'], 'e4'),
      Q.tapall("b2 dagi Rux yura oladigan barcha kataklarni belgilang (urib olish ham hisob).", ['Rb2', 'Rb5', 'rf2'], 'b2'),
      Q.choice("Bo'sh doskada Rux nechta katakka yura oladi?", ['8', '13', '14', '27'], 2),
      Q.smove('Oq Rux bilan qora Ruxni urib oling.', ['Re1', 're6', 'ra5'], W, 'capture_any'),
      Q.smove("a1 dagi Rux qaysi Ruxni ura oladi? Urib oling.", ['Ra1', 'Ra4', 'ra7', 'rd1'], W, 'capture_any', { from: 'a1' }),
      Q.collect("Rux bilan hamma yulduzlarni yig'ing.", 'r', 'a1', ['a6', 'f6', 'f2', 'h2']),
      Q.smove('Qoralar yuradi. c8 dagi qora Rux bilan oq Ruxni urib oling.', ['rc8', 'rf8', 'Rc3', 'Rh8'], B, 'capture_any', { from: 'c8' })
    ] },
  // ---------------- 3. Fil ----------------
  { id: 't_fil', sec: 'Donalar qanday yuradi', t: 'Fil',
    goal: "Fil qanday yurishi va urib olishini o'rganasiz.",
    text: "<p><b>Fil</b> faqat <b>diagonal</b> bo'ylab yuradi: oldinga va orqaga, istalgancha katak.</p><p>Oq katakdagi Fil doim oq kataklarda, qora katakdagi Fil doim qora kataklarda qoladi. Markazda turgan Fil <b>13 ta</b> katakka yura oladi.</p>",
    test: [
      Q.choice('Fil qanday yuradi?', ["Faqat diagonal bo'ylab", "To'g'ri chiziq bo'ylab", '1 katakdan istalgan tomonga'], 0),
      Q.tapall('Fil yura oladigan barcha kataklarni belgilang.', ['Bd5'], 'd5'),
      Q.choice("Oq katakdagi Fil qora katakka o'ta oladimi?", ['Ha', "Yo'q, u doim o'z rangidagi katakda qoladi"], 1),
      Q.tapall("Fil yura oladigan barcha kataklarni belgilang (urib olish ham hisob).", ['Bc1', 'Rb2', 'rh6'], 'c1'),
      Q.smove('Oq Fil bilan qora donani urib oling.', ['Bb2', 'rf6', 'rb5'], W, 'capture_any'),
      Q.smove('Qoralar yuradi. Qora Fil bilan oq donani urib oling.', ['be7', 'Ra3', 'Rh4'], B, 'capture_any'),
      Q.collect("Fil bilan hamma yulduzlarni yig'ing.", 'b', 'c1', ['e3', 'g5', 'e7', 'b4']),
      Q.choice("Bo'sh doskada d4 katagidagi Fil nechta katakka yura oladi?", ['7', '13', '14'], 1)
    ] },
  // ---------------- 4. Ferz ----------------
  { id: 't_ferz', sec: 'Donalar qanday yuradi', t: 'Ferz',
    goal: "Eng kuchli dona — Ferz qanday yurishini o'rganasiz.",
    text: "<p><b>Ferz</b> Rux va Filning yurishini birlashtiradi: to'g'ri chiziq va diagonal bo'ylab, istalgancha katak.</p><p>Markazda turgan Ferz <b>27 ta</b> katakka yura oladi. Shuning uchun u eng kuchli dona.</p>",
    test: [
      Q.choice('Ferz qanday yuradi?', ["Rux va Fil kabi: to'g'ri chiziq va diagonal bo'ylab", 'Faqat 1 katak', '"G" harfi shaklida'], 0),
      Q.tapall('Ferz yura oladigan barcha kataklarni belgilang.', ['Qe5'], 'e5'),
      Q.choice('Eng kuchli dona qaysi?', ['Ferz', 'Rux', 'Fil'], 0),
      Q.tapall("Ferz yura oladigan barcha kataklarni belgilang (urib olish ham hisob).", ['Qd1', 'Rd3', 'bg4', 'ra4'], 'd1'),
      Q.smove('Oq Ferz bilan qora Ferzni urib oling.', ['Qa4', 'qd7'], W, 'capture_any'),
      Q.smove("Ferz bilan himoyasiz donani urib oling (d6 dagi Ruxni d8 dagi Rux himoya qilyapti).", ['Qd1', 'rd6', 'rd8', 'bh5'], W, 'capture_free'),
      Q.collect("Ferz bilan hamma yulduzlarni yig'ing.", 'q', 'd1', ['d5', 'h5', 'e8', 'a4']),
      Q.smove('Qoralar yuradi. Qora Ferz bilan himoyasiz donani urib oling.', ['qc6', 'Bc2', 'Rh1', 'Rg1'], B, 'capture_free')
    ] },
  // ---------------- 5. Ot ----------------
  { id: 't_ot', sec: 'Donalar qanday yuradi', t: 'Ot',
    goal: "Ot qanday sakrashini va urib olishini o'rganasiz.",
    text: "<p><b>Ot</b> \"G\" harfi shaklida yuradi: 2 katak to'g'ri va 1 katak yonga. Har yurishda u katak rangini almashtiradi.</p><p>Ot boshqa donalar ustidan <b>sakray oladi</b>. Markazda u 8 ta katakka, burchakda esa faqat 2 ta katakka yura oladi.</p>",
    test: [
      Q.choice('Ot qanday yuradi?', ["\"G\" harfi shaklida: 2 katak to'g'ri va 1 katak yonga", "Diagonal bo'ylab", "To'g'ri chiziq bo'ylab istalgancha"], 0),
      Q.tapall('Ot yura oladigan barcha kataklarni belgilang.', ['Nd4'], 'd4'),
      Q.choice('Ot boshqa donalar ustidan sakray oladimi?', ['Ha', "Yo'q"], 0),
      Q.tapall("Ot yura oladigan barcha kataklarni belgilang (urib olish ham hisob).", ['Nb1', 'Bd2', 'rc3'], 'b1'),
      Q.tapall('Burchakdagi Ot qaysi kataklarga yura oladi? Hammasini belgilang.', ['Nh8'], 'h8'),
      Q.smove("Ot bilan himoyasiz donani urib oling.", ['Nd4', 're6', 'rf6', 'bb5'], W, 'capture_free'),
      Q.collect("Ot bilan hamma yulduzlarni yig'ing.", 'n', 'b1', ['c3', 'd5', 'f4', 'h5']),
      Q.smove('Qoralar yuradi. Ot bilan eng kuchli oq donani urib oling.', ['nd5', 'Qc3', 'Rf4'], B, 'explicit', { ans: ['d5c3'] })
    ] },
  // ---------------- 6. Shoh ----------------
  { id: 't_shoh', sec: 'Donalar qanday yuradi', t: 'Shoh',
    goal: "Eng muhim dona — Shoh qanday yurishini o'rganasiz.",
    text: "<p><b>Shoh</b> istalgan tomonga yuradi, lekin har safar faqat <b>1 katak</b>.</p><p>Shoh raqib donasi hujum qilib turgan katakka <b>yura olmaydi</b>. Shohni yo'qotib bo'lmaydi: uni himoya qilish butun o'yinning maqsadi.</p>",
    test: [
      Q.choice('Shoh qanday yuradi?', ['Istalgan tomonga, lekin faqat 1 katak', 'Istalgancha katak', 'Faqat oldinga'], 0),
      Q.tapallK('Oq Shoh yura oladigan barcha kataklarni belgilang.', ['Kc3', 'kh8'], 'c3'),
      Q.choice('Shoh hujum ostidagi katakka yura oladimi?', ["Yo'q, bu qoidaga zid", 'Ha, yura oladi'], 0),
      Q.tapallK("Qora Rux hujum qilayotgan kataklarga Shoh yura olmaydi. Oq Shoh yura oladigan kataklarni belgilang.", ['Ke1', 'ke8', 'ra2'], 'e1'),
      Q.tapallK("Qora Fil qaysi kataklarni egallab turibdi? Oq Shoh yura oladigan kataklarni belgilang.", ['Kd4', 'kh8', 'ba8'], 'd4'),
      Q.move('Oq Shoh bilan qora Otni urib oling.', ['Ke4', 'kh8', 'ne5', 'ra8'], W, 'capture_any'),
      Q.move("Shoh faqat himoyasiz donani ura oladi. Urib oling.", ['Ke4', 'kh8', 'nd5', 'nf5', 'rf8'], W, 'capture_any'),
      Q.collect("Shoh bilan hamma yulduzlarni yig'ing.", 'k', 'e1', ['e3', 'f4', 'g4', 'h5'])
    ] },
  // ---------------- 7. Hujum va urib olish ----------------
  { id: 't_hujum', sec: 'Hujum va himoya', t: 'Hujum va urib olish',
    goal: "Raqib donasiga hujum qilish va uni urib olishni o'rganasiz.",
    text: "<p>Dona keyingi yurishda raqib donasini urib ola olsa, u shu donaga <b>hujum qilyapti</b> deyiladi.</p><p>Yaxshi hujum: donangizni raqib ura olmaydigan katakka qo'yib, raqib donasiga tahdid qilish. Yo'lda boshqa dona tursa, hujum to'siladi.</p>",
    test: [
      Q.choice('Oq Rux qaysi donaga hujum qilyapti?', ["d7 dagi Otga", "g7 dagi Filga", 'Hech qaysiga'], 0, fen(['Kh1', 'kh8', 'Rd4', 'nd7', 'bg7'])),
      Q.move("Rux bilan qora Otga hujum qiling. Rux xavfsiz katakda tursin.", ['Kh1', 'kh8', 'Ra1', 'ne5'], W, 'attack_safe', { t: 'e5' }),
      Q.choice("Oq Rux b4 dagi Filni urib ola oladimi?", ["Yo'q, yo'lini o'z Oti to'sib turibdi", 'Ha'], 0, fen(['Kh1', 'kh8', 'Rb1', 'Nb2', 'bb4'])),
      Q.move("Fil bilan qora Ruxga hujum qiling. Fil xavfsiz katakda tursin.", ['Kg1', 'kg8', 'Bf1', 'rb7'], W, 'attack_safe', { t: 'b7' }),
      Q.move('Oq Rux bilan himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Rc1', 'nc7', 'bh6'], W, 'capture_free'),
      Q.move("Qoralar yuradi. Ot bilan oq Ferzga hujum qiling. Ot xavfsiz katakda tursin.", ['Kg1', 'kg8', 'ne8', 'Qe4'], B, 'attack_safe', { t: 'e4' }),
      Q.move('Ferz bilan himoyasiz donani urib oling.', ['Kg1', 'kh8', 'Qb3', 'rb7', 'nf6'], W, 'capture_free'),
      Q.move("Ferz bilan qora Filga hujum qiling. Ferz xavfsiz katakda tursin.", ['Kh1', 'kh8', 'Qd1', 'bb6', 'ra7', 'rc7'], W, 'attack_safe', { t: 'b6' })
    ] },
  // ---------------- 8. Piyoda ----------------
  { id: 't_piyoda', sec: 'Hujum va himoya', t: 'Piyoda',
    goal: "Piyoda qanday yurishi va urib olishini o'rganasiz.",
    text: "<p><b>Piyoda</b> faqat <b>oldinga</b> yuradi, odatda 1 katak. Boshlang'ich joyidan birinchi yurishda 2 katak ham yura oladi. Orqaga yurmaydi.</p><p>Piyoda boshqa donalardan farqli: to'g'riga yuradi, lekin <b>oldinga diagonal bo'ylab 1 katak</b> urib oladi. Oldida dona tursa, to'xtab qoladi.</p>",
    test: [
      Q.choice('Piyoda qanday yuradi?', ['Faqat oldinga, odatda 1 katak', 'Istalgan tomonga 1 katak', 'Orqaga ham yura oladi'], 0),
      Q.tapall("Piyoda yura oladigan barcha kataklarni belgilang.", ['Pe2'], 'e2'),
      Q.choice('Piyoda qanday urib oladi?', ["Oldinga diagonal bo'ylab 1 katak", "To'g'riga oldinga", 'Orqaga'], 0),
      Q.tapall("Oldi to'silgan Piyoda qayerga yura oladi? Hammasini belgilang.", ['Pd4', 'pd5', 'nc5', 'be5'], 'd4'),
      Q.tapall("Piyoda yura oladigan kataklarni belgilang.", ['Pe2', 'ne4'], 'e2'),
      Q.move("Piyoda bilan qaysi donani urish foydaliroq? Urib oling.", ['Kg1', 'kg8', 'Pd4', 're5', 'nc5', 'pd6'], W, 'explicit', { ans: ['dxe5'] }),
      Q.move("Piyoda bilan bir yo'la ikkita donaga hujum qiling.", ['Kg1', 'kg8', 'Pe4', 'Pd4', 'nd6', 'bf6'], W, 'explicit', { ans: ['e5'] }),
      Q.collect("Piyoda bilan yulduzlarni yig'ing.", 'p', 'a2', ['a3', 'a5', 'a7'])
    ] },
  // ---------------- 9. Himoya ----------------
  { id: 't_himoya', sec: 'Hujum va himoya', t: 'Himoya: qochish va himoyalash',
    goal: "Hujum ostidagi donani qutqarishning uch yo'lini o'rganasiz.",
    text: "<p>Donangizga hujum qilinsa, uni qutqarish mumkin:</p><p>1. <b>Qochish</b> — donani xavfsiz katakka olib o'tish.<br>2. <b>Himoya qilish</b> — boshqa dona bilan uni himoyalash.<br>3. <b>Hujumchini urish</b> — hujum qilayotgan donani urib olish.</p><p>Himoya hujumchi qimmatroq bo'lganda yaxshi ishlaydi: Rux Otni urib, o'zi urilsa, raqib yutqazadi.</p>",
    test: [
      Q.choice('Donangizga hujum qilinsa, nima qilish mumkin?', ['Qochish, himoya qilish yoki hujumchini urish', "Hech narsa qilib bo'lmaydi"], 0),
      Q.move("Qora Rux oq Otga hujum qilyapti. Otni xavfsiz katakka olib qoching.", ['Kg1', 'kg8', 'Nd4', 'rd8', 'pc6', 'pe6'], W, 'save', { target: 'd4' }),
      Q.move("Otni joyidan qimirlatmay, uni himoya qiling.", ['Kg1', 'kg8', 'Ne4', 're8', 'Pf2', 'Pd2'], W, 'protect', { target: 'e4' }),
      Q.move("Hujum qilayotgan donani urib oling.", ['Kg1', 'kg8', 'Rc1', 'nd3', 'Pc2'], W, 'explicit', { ans: ['cxd3'] }),
      Q.move("Qoralar yuradi. Ruxni xavfsiz katakka olib qoching.", ['Kg1', 'kg8', 'Bb5', 'rd7', 'Pe2'], B, 'save', { target: 'd7' }),
      Q.choice("Oq Otga qora Rux hujum qilyapti, Otni oq Piyoda himoya qilib turibdi. Rux Otni ursa foydalimi?", ["Yo'q: Ot uchun qimmatroq Ruxni beradi", 'Ha'], 0, fen(['Kg1', 'kg8', 'Ne4', 'Pf3', 're8'])),
      Q.move("Filni joyidan qimirlatmay, uni himoya qiling.", ['Kg1', 'kg8', 'Bc4', 'qc8', 'Ra1', 'pf7'], W, 'protect', { target: 'c4' }),
      Q.move("Qoralar yuradi. Hujum qilayotgan oq donani urib oling.", ['Kg1', 'kg8', 'Nc5', 'rd7', 'pb6'], B, 'explicit', { ans: ['bxc5'] })
    ] },
  // ---------------- 10. Himoyasiz dona ----------------
  { id: 't_himoyasiz', sec: 'Hujum va himoya', t: 'Himoyasiz donani urib olish',
    goal: "Qaysi dona himoyasiz ekanini ko'rish va uni bepul olishni o'rganasiz.",
    text: "<p>Dona hech kim tomonidan himoya qilinmasa, u <b>himoyasiz</b>. Uni urib olsangiz, raqib javob qaytara olmaydi: dona bepul sizniki bo'ladi.</p><p>Urishdan oldin har doim tekshiring: bu donani raqib donasi himoya qilyaptimi?</p>",
    test: [
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Rd1', 'nd6', 'pe7', 'ba1'], W, 'capture_free'),
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Qd4', 'ra7', 'nh8'], W, 'capture_free'),
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Nc3', 'rb5', 'be4', 'pd5'], W, 'capture_free'),
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Bc4', 'ra6', 'pf7', 'pg7'], W, 'capture_free'),
      Q.move('Qoralar yuradi. Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'rd8', 'Nd4', 'Pe3', 'Ra8'], B, 'capture_free'),
      Q.move('Qoralar yuradi. Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'bb7', 'Ne4', 'Pd3', 'Ra6'], B, 'capture_free'),
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kg8', 'Re1', 'Ng2', 're6', 'pf7', 'nh4'], W, 'capture_free'),
      Q.move('Himoyasiz donani urib oling.', ['Kg1', 'kh8', 'Qe2', 'ba6', 'nb8', 'nh5'], W, 'capture_free')
    ] },
  { id: 't_takror1', sec: 'Takrorlash', t: 'Takrorlash va aralash test (1)', goal: "O'tilgan mavzularni bitta testda mustahkamlaysiz.", text: "<p>Donalar yurishi, hujum va himoya bo'yicha aralash savollar.</p>", test: null },
  // ---------------- Shax ----------------
  { id: 't_shax', sec: 'Shax va mat', t: 'Shax va shaxdan qutulish',
    goal: "Shax berish va shaxdan qutulishning uch yo'lini o'rganasiz.",
    text: "<p><b>Shax</b> — Shohga hujum qilish. Shaxda turgan Shoh darhol qutqarilishi kerak, boshqa yurish qilib bo'lmaydi.</p><p>Shaxdan qutulishning 3 yo'li bor:<br>1. Shohni xavfsiz katakka <b>qochirish</b>.<br>2. Shax berayotgan donani <b>urib olish</b>.<br>3. O'rtaga dona qo'yib, yo'lni <b>to'sish</b>.</p>",
    test: [
      Q.choice('Shax nima?', ['Shohga hujum qilish', 'Ferzni urib olish', 'Donani himoya qilish'], 0),
      Q.choice("Shaxdan qutulishning nechta yo'li bor?", ["3 ta: qochish, urib olish, to'sish", "1 ta: faqat qochish"], 0),
      Q.move("Oq Shohga shax! Uni qutqaring.", ['Ke1', 'ke8', 'qd2'], W, 'legal'),
      Q.move("Oq Shohga shax! Uni qutqaring.", ['Ke1', 'ke8', 'ra1'], W, 'legal'),
      Q.move("Oq Shohga shax! Uni qutqaring.", ['Ke1', 'ke8', 'bb4', 'Rh1'], W, 'legal'),
      Q.move("Qora Shohga shax bering.", ['Kg1', 'ke8', 'Ra1', 'pe7', 'pd7', 'pf7'], W, 'check'),
      Q.move("Shax berayotgan donani urib oling.", ['Kg1', 'kh8', 'Re1', 'qe4', 'pg7', 'ph7'], W, 'explicit', { ans: ['Rxe4'] }),
      Q.move("Qoralar yuradi. Qora Shohga shax! Yo'lni to'sib qutqaring.", ['Kg1', 'ke8', 'Ra8', 'nb8', 'pd7', 'pe7', 'pf7', 'bc8'], B, 'legal')
    ] },
  // ---------------- Mat ----------------
  { id: 't_mat1', sec: 'Shax va mat', t: 'Bir yurishda mat',
    goal: "Bir yurishda mat qo'yishni o'rganasiz.",
    text: "<p><b>Mat</b> — Shohga shax berilgan va undan qutulishning hech qanday yo'li yo'q. Mat qo'ygan tomon g'alaba qiladi.</p><p>Mat qidirganda tekshiring: Shoh qochadigan katak bormi, shax beruvchini urib bo'ladimi, yo'lni to'sib bo'ladimi?</p>",
    test: [
      Q.choice('Mat nima?', ["Shohga shax va undan qutulish yo'q", 'Shohga oddiy shax', 'Ferzni yutish'], 0),
      Q.move("Bir yurishda mat qo'ying.", ['Kg1', 'kg8', 'pf7', 'pg7', 'ph7', 'Ra1'], W, 'mate'),
      Q.move("Bir yurishda mat qo'ying.", ['Kg6', 'kg8', 'Ra1'], W, 'mate'),
      Q.move("Bir yurishda mat qo'ying.", ['Kg6', 'kh8', 'Qb1'], W, 'mate'),
      Q.move("Bir yurishda mat qo'ying.", ['Kb6', 'ka8', 'Qh2'], W, 'mate'),
      Q.move("Bir yurishda mat qo'ying.", ['Kg1', 'kg8', 'pf7', 'pg7', 'ph7', 'Qd1', 'rb7'], W, 'mate'),
      Q.move("Bir yurishda mat qo'ying.", ['Kf7', 'kh8', 'Rb1'], W, 'mate'),
      Q.move("Qoralar yuradi. Bir yurishda mat qo'ying.", ['Kg1', 'kg8', 'Pf2', 'Pg2', 'Ph2', 're8'], B, 'mate')
    ] },
  { id: 't_matga', sec: 'Shax va mat', t: 'Matga tayyorgarlik', goal: "Matga olib boradigan yurishni topishni o'rganasiz.", text: "<p>Ba'zan mat darhol chiqmaydi: avval tayyorlovchi yurish kerak.</p>", test: null },
  { id: 't_rokirovka', sec: "O'yin qoidalari", t: 'Rokirovka', goal: "Rokirovka qoidalarini o'rganasiz.", text: "<p>Rokirovka — Shoh va Ruxning bir vaqtdagi yurishi. Shoh yon tomonga 2 katak suriladi, Rux uning ustidan o'tib yoniga turadi.</p>", test: null },
  { id: 't_almash', sec: 'Moddiy ustunlik', t: 'Almashtirish va foydali almashtirish', goal: "Qaysi almashtirish foydali ekanini hisoblashni o'rganasiz.", text: "<p>Donalarning qiymati: Piyoda 1, Ot 3, Fil 3, Rux 5, Ferz 9 ochko. Arzon dona bilan qimmat donani urish foydali.</p>", test: null },
  { id: 't_takror2', sec: 'Takrorlash', t: 'Takrorlash va aralash test (2)', goal: "Mat, shax va almashtirishni mustahkamlaysiz.", text: '<p>Aralash savollar.</p>', test: null },
  { id: 't_ikki', sec: 'Taktika', t: 'Ikki tomonlama hujum', goal: "Bir yurishda ikki donaga hujum qilishni o'rganasiz.", text: "<p>Bitta dona bir vaqtda ikkita raqib donasiga hujum qilsa, raqib ikkalasini qutqara olmaydi.</p>", test: null },
  { id: 't_pat', sec: "O'yin qoidalari", t: 'Durang va pat', goal: "Durang qanday holatlarda bo'lishini o'rganasiz.", text: "<p>Pat — navbat kelgan tomonning Shohi shaxda emas, lekin qonuniy yurish yo'q. Bu durang.</p>", test: null },
  { id: 't_ferzmat', sec: 'Shax va mat', t: 'Ferz bilan mat', goal: "Ferz bilan mat qo'yish usullarini o'rganasiz.", text: '<p>Ferz Shoh yordamida tez mat qo\'ya oladi.</p>', test: null },
  { id: 't_takror3', sec: 'Takrorlash', t: 'Takrorlash va aralash test (3)', goal: "Butun bosqichni yakuniy testda tekshirasiz.", text: '<p>Yakuniy aralash test.</p>', test: null },
  { id: 't_piyoda2', sec: "O'yin qoidalari", t: "O'tib olish va Piyodaning aylanishi", goal: "Piyodaning maxsus yurishlarini o'rganasiz.", text: "<p>Oxirgi qatorga yetgan Piyoda Ferz, Rux, Fil yoki Otga aylanadi. Yonidan 2 katak o'tib ketgan Piyodani o'tib olish mumkin.</p>", test: null },
  { id: 't_notatsiya', sec: "O'yin qoidalari", t: 'Notatsiya: yurishlarni yozish', goal: "O'yiningizni yozib borishni o'rganasiz.", text: "<p>Har bir yurish dona harfi va katak nomi bilan yoziladi: masalan, Of3 yoki e4.</p>", test: null },
  { id: 't_moddiy', sec: 'Moddiy ustunlik', t: 'Moddiy ustunlikka erishish', goal: "Raqibdan ko'proq dona yutishni o'rganasiz.", text: "<p>Moddiy ustunlik — raqibingizdan ko'proq ochkoli donaga ega bo'lish.</p>", test: null }
];

// Bosqichlar (boblar). Hozir 1-bosqich to'liq; keyingilari ustoz ochganda qo'shiladi.
const CHAPTERS = [
  { id: 'b1', t: '1-bosqich', sub: "Doska, donalar, hujum va himoya, shax va mat, o'yin qoidalari", topics: TOPICS.map((t) => t.id) },
  { id: 'b2', t: '2-bosqich', sub: 'Tez orada', topics: [] },
  { id: 'b3', t: '3-bosqich', sub: 'Tez orada', topics: [] }
];
// Mavzu belgisi: dona rasmi yoki oddiy belgi
const ICONS = {
  t_doska: 'board', t_rux: 'rook white', t_fil: 'bishop white', t_ferz: 'queen white', t_ot: 'knight white', t_shoh: 'king white',
  t_hujum: 'knight black', t_piyoda: 'pawn white', t_himoya: 'rook black', t_himoyasiz: 'bishop black', t_takror1: 'star',
  t_shax: 'king black', t_mat1: 'king black', t_matga: 'queen black', t_rokirovka: 'rook white', t_almash: 'knight white',
  t_takror2: 'star', t_ikki: 'rook black', t_pat: 'king white', t_ferzmat: 'queen white', t_takror3: 'star',
  t_piyoda2: 'pawn black', t_notatsiya: 'pen', t_moddiy: 'queen black'
};
for (const t of TOPICS) t.ic = ICONS[t.id] || 'star';

// Tekshiruv va chiqish
let n = 0;
for (const t of TOPICS) {
  if (!t.test) continue;
  for (const q of t.test) {
    n++;
    if (q.k === 'tapall' && !q.ans.length) throw new Error('tapall bo\'sh ' + t.id);
    if (q.k === 'choice' && !(q.a >= 0 && q.a < q.opts.length)) throw new Error('choice ' + q.q);
    delete q._list;
    if (process.argv.includes('-v')) console.log(t.id.padEnd(12), q.k.padEnd(7), (q.ans || q.sq || q.opts?.[q.a] || q.stars || '').toString().slice(0, 70), '|', q.fen || '');
  }
}
const out = `// Avtomatik yaratilgan: node scripts/organish-gen.js (qo'lda o'zgartirmang)\n// O'rganish bo'limi: mavzular, video joyi va testlar.\nexport const CHAPTERS = ${JSON.stringify(CHAPTERS)};\nexport const TOPICS = ${JSON.stringify(TOPICS, null, 1)};\n`;
fs.writeFileSync(path.join(__dirname, '..', 'public', 'app', 'organish.js'), out);
console.log(`${TOPICS.length} mavzu, ${TOPICS.filter((t) => t.test).length} tasida test, ${n} savol tekshirildi.`);
