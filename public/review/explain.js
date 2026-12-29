/* Yurishga so'z bilan izoh. Server (Telegram xabari, Play tahlili) va brauzer (Maktab tahlili) bitta fayldan foydalanadi.
 * Faqat doskada tekshirib bo'ladigan narsa aytiladi: mat, dona yutish (almashinuv oxirigacha hisoblanadi), qo'sh hujum, tashlab ketilgan dona.
 * Boshqa hollarda baho qanday o'zgargani aytiladi, sabab to'qilmaydi. */
(function (root, make) { if (typeof module !== 'undefined' && module.exports) module.exports = make(); else root.LivoExplain = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const NAME = { p: 'piyoda', n: 'ot', b: 'fil', r: 'rux', q: 'farzin', k: 'shoh' };
  const SIDE = { w: 'Oq', b: 'Qora' };
  const other = (c) => (c === 'w' ? 'b' : 'w');
  const uci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });

  // Navbatdagi tomonning olish yurishlari. Faqat raqib donasiga hujum qilayotgan donalar yurishi hosil qilinadi:
  // hamma yurishni hosil qilish sekin, 80 yurishli partiya izohi kichik serverni yarim daqiqa band qilardi
  const captures = (c, targets) => {
    const me = c.turn(); const from = new Set(); const ep = c.fen().split(' ')[3];
    for (const q of targets) for (const a of c.attackers(q, me)) from.add(a);
    if (ep !== '-') for (const a of c.attackers(ep, me)) from.add(a);
    return [...from].sort((a, b) => b[1] - a[1] || (a < b ? -1 : 1)).flatMap((q) => c.moves({ square: q, verbose: true })).filter((m) => m.captured);
  };
  const enemy = (c, min = 1) => { const foe = other(c.turn()); const out = []; for (const r of c.board()) for (const p of r) if (p && p.color === foe && p.type !== 'k' && VAL[p.type] >= min) out.push(p.square); return out; };

  // sq katagida navbatdagi tomon eng arzon dona bilan olib, almashinuvni davom ettirsa, qancha yutadi (0 dan kam bo'lmaydi: olmaslik ham mumkin)
  const swap = (Chess, fen, sq, left = 12) => {
    if (!left) return 0;
    const c = new Chess(fen);
    const m = captures(c, [sq]).filter((x) => x.to === sq).sort((a, b) => VAL[a.piece] - VAL[b.piece])[0];
    if (!m) return 0;
    return Math.max(0, VAL[m.captured] - swap(Chess, m.after, sq, left - 1));
  };
  // Shu olish yurishidan sof foyda
  const net = (Chess, m) => (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0) - swap(Chess, m.after, m.to);
  const play = (Chess, fen, u) => { try { return u ? new Chess(fen).move(uci(u)) : null; } catch (_) { return null; } };
  // Navbatni almashtirib ko'rish: raqib hozir yursa, nimaga tahdid bor. Shoh hujumda bo'lsa, ko'rib bo'lmaydi
  const flip = (fen) => { const p = fen.split(' '); p[1] = other(p[1]); p[3] = '-'; return p.join(' '); };
  const threats = (Chess, fen) => {
    try {
      if (new Chess(fen).inCheck()) return [];
      const best = new Map();
      const c = new Chess(flip(fen));
      for (const m of captures(c, enemy(c, 3))) if (VAL[m.captured] >= 3) { const g = net(Chess, m); if (g >= 2 && g > (best.get(m.to)?.g || 0)) best.set(m.to, { g, sq: m.to, piece: m.captured }); }
      return [...best.values()].sort((a, b) => b.g - a.g);
    } catch (_) { return []; }
  };
  // Qo'sh hujum: yurgan dona xavfsiz va kamida ikki qimmat yoki himoyasiz donaga hujum qilyapti
  const fork = (Chess, m) => {
    const c = new Chess(m.after); const foe = other(m.color); const piece = m.promotion || m.piece; const hit = [];
    for (const row of c.board()) for (const p of row) {
      if (!p || p.color !== foe || p.type === 'p' || !c.attackers(p.square, m.color).includes(m.to)) continue;
      if (p.type === 'k' || VAL[p.type] > VAL[piece] || !c.attackers(p.square, foe).length) hit.push(p.type);
    }
    return hit.length >= 2 && !(swap(Chess, m.after, m.to) > 0) ? hit.sort((a, b) => VAL[b] - VAL[a]).slice(0, 2) : null;
  };
  const material = (c, side) => c.board().flat().reduce((a, p) => a + (p && p.type !== 'k' ? VAL[p.type] * (p.color === side ? 1 : -1) : 0), 0);
  // Variant oxirida dona yutiladimi: yurgan tomon foydasi 2 dan kam bo'lmasa va raqib uni darrov qaytarib ololmasa
  const combo = (Chess, fen, pv) => {
    try {
      const c = new Chess(fen); const side = c.turn(); const base = material(c, side); const sans = [];
      for (let i = 0; i < Math.min(7, (pv || []).length); i++) {
        const m = c.move(uci(pv[i])); sans.push(m.san);
        if (i % 2 || i < 2) continue; // bir yurishli yutuq idea() da aytiladi
        const back = c.isGameOver() ? 0 : Math.max(0, ...captures(c, enemy(c)).map((x) => net(Chess, x)));
        const g = material(c, side) - base - back;
        if (g >= 2) return { line: sans.join(' '), what: g >= 3 ? 'dona' : 'material' };
      }
    } catch (_) { /* izohsiz qoladi */ }
    return null;
  };
  const mateIn = (cp) => (Math.abs(cp) >= 9000 ? Math.max(1, 10000 - Math.abs(cp)) : null);
  const level = (cp) => { // oq nuqtai nazaridan baho -> so'z
    const s = cp >= 0 ? 'oqlar' : 'qoralar'; const a = Math.abs(cp);
    return a < 60 ? "o'yin teng" : a < 160 ? `${s} biroz yaxshiroq` : a < 400 ? `${s} ancha ustun` : `${s} yutish yo'lida`;
  };

  // Yurish qanday foyda beradi: "otni yutadi", "farzin va ruxga birdan hujum qiladi" (kim va qaysi yurish so'zlarisiz)
  const idea = (Chess, m, tense) => {
    const T = tense === 'could' ? { mate: 'mat qilardi', win: 'yutardi', fork: 'birdan hujum qilardi' } : { mate: 'mat qiladi', win: 'yutadi', fork: 'birdan hujum qiladi' };
    if (m.san.includes('#')) return T.mate;
    const g = net(Chess, m);
    if (m.captured && g >= 1) return g >= VAL[m.captured] ? `${NAME[m.captured]}ni ${T.win}` : `almashinuvda ${T.win}`;
    const f = fork(Chess, m);
    return f ? `${NAME[f[0]]} va ${NAME[f[1]]}ga ${T.fork}` : null;
  };

  /**
   * fen: yurishdan oldingi pozitsiya, move: UCI, kind: book|brilliant|best|good|inaccuracy|mistake|blunder,
   * best: dvigatel tanlagan yurish, reply: raqibning eng kuchli javobi (UCI), before/after: oq uchun baho.
   * prev: oldingi yurish { to, captured } (almashinuvni ajratish uchun).
 * pv, pvR: eng yaxshi variant va raqib javobining davomi (UCI ro'yxati, bo'lmasa ham ishlaydi).
 * Qaytaradi: { text, why } (why: Telegram uchun qisqa sabab yoki null)
   */
  const explain = (Chess, { fen, move, kind, best, reply, pv, pvR, before, after, opening, prev }) => {
    const m = play(Chess, fen, move); if (!m) return { text: '', why: null };
    const me = SIDE[m.color]; const foe = SIDE[other(m.color)]; const sgn = m.color === 'w' ? 1 : -1;
    const b = best && best !== move ? play(Chess, fen, best) : null;
    if (['inaccuracy', 'mistake', 'blunder'].includes(kind)) {
      const out = []; let why = null;
      const r = play(Chess, m.after, reply);
      const mAgainst = after * sgn < 0 ? mateIn(after) : null; const mFor = before * sgn > 0 ? mateIn(before) : null;
      if (mAgainst) why = r?.san.includes('#') ? `${foe} ${r.san} bilan mat qiladi` : `${foe} mat qilish yo'lini topadi${r ? `: ${r.san}` : ''}`;
      else if (r) {
        const x = idea(Chess, r);
        // Yurgan dona o'zi ham biror narsa olgan bo'lsa, bu oddiy almashinuv bo'lishi mumkin
        if (x && !(m.captured && r.captured && r.to === m.to && net(Chess, r) <= VAL[m.captured])) why = `${foe} ${r.san} bilan ${x}`;
        const k = !why && !m.captured && combo(Chess, m.after, pvR); if (k) why = `${foe} ${k.line} variantida ${k.what} yutadi`;
      }
      if (why) out.push(`${why}.`);
      if (b) {
        let gain = mFor ? (b.san.includes('#') ? 'mat qilardi' : 'mat yo\'lini ochardi') : idea(Chess, b, 'could');
        if (!gain) { const t = threats(Chess, fen)[0]; if (t && !threats(Chess, flip(b.after)).some((z) => z.piece === t.piece)) gain = `hujumdagi ${NAME[t.piece]}ni saqlardi`; }
        const k = !gain && combo(Chess, fen, pv); if (k) { b.san = k.line; gain = `variantida ${k.what} yutardi`; }
        out.push(gain ? `${b.san} ${gain}.` : `Yaxshisi ${b.san} edi.`);
        if (!why && gain) why = `${b.san} ${gain}`;
      }
      const A = level(before); const B = level(after);
      if (A !== B) out.push(`Oldin ${A} edi, endi ${B}.`);
      return { text: out.join(' '), why };
    }
    let text;
    const won = m.captured ? net(Chess, m) : 0; const saved = !m.captured && threats(Chess, fen)[0];
    const f = !m.captured && kind !== 'book' ? fork(Chess, m) : null;
    const back = m.captured && prev?.captured && prev.to === m.to; // raqib shu katakda dona olgan edi: almashinuv
    if (m.san.includes('#')) text = 'Mat!';
    else if (kind === 'book') text = `Nazariya yurishi${opening ? `: ${opening}` : ''}.`;
    else if (kind === 'brilliant') text = `Dona berib, kuchli o'yin olgan yurish.`;
    else if (back && won <= VAL[prev.captured]) text = 'Almashinuv: olingan dona qaytarib olindi.';
    else if (won >= 1) text = won >= VAL[m.captured] ? `${me} ${NAME[m.captured]}ni yutdi.` : `${me} almashinuvda yutdi.`;
    else if (f) text = `${NAME[f[0]][0].toUpperCase()}${NAME[f[0]].slice(1)} va ${NAME[f[1]]}ga birdan hujum.`;
    else if (saved && saved.sq === m.from) text = `Hujumdagi ${NAME[saved.piece]}ni olib qochdi.`;
    else if (/^O-O/.test(m.san)) text = "Shohni xavfsiz joyga olib, ruxni o'yinga qo'shdi.";
    else text = kind === 'best' ? 'Dvigatel ham shu yurishni tanlaydi.' : 'Yaxshi yurish, baho deyarli o\'zgarmadi.';
    if (kind === 'good' && b) text += ` Kuchlirog'i ${b.san} edi.`;
    return { text, why: null };
  };
  return { explain, net, fork, threats, level };
});
