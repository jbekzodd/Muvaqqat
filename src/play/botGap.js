/**
 * Botning o'yin orasidagi qisqa gaplari. Do'stona, kam va o'yinga qarab:
 * bir partiyada ko'pi bilan LIMIT ta, ikki gap orasida kamida GAP yarim yurish.
 * Bot odam deb ko'rsatilmaydi: ismi yonida doim "BOT" belgisi turadi.
 */
const LIMIT = 4; // salomlashuv va xayrlashuv bilan birga
const GAP = 9;   // yarim yurish

const LINES = {
  start: ['Salom! Omad tilayman.', "Salom! Chiroyli o'yin bo'lsin.", "Tayyorman, boshladik!", 'Salom! Shoshilmasdan o\'ynaymiz.'],
  took: ["Bu donani o'tkazib yubordingiz.", 'Ehtiyot bo\'ling, himoyasiz donalar qoldi.', "Endi ustunlik menda, lekin o'yin hali oldinda."],
  lost: ["Zo'r yurish, buni ko'rmabman.", 'Chiroyli urdingiz!', "Hm, bu yerda xato qildim.", 'Yaxshi ko\'rdingiz.'],
  check: ['Shoh! Qayerga qochasiz?', 'Shoh. Diqqat bilan qarang.'],
  checked: ['Shohimni bezovta qildingiz.', 'Yaxshi shoh berdingiz.'],
  castle: ['Shohingiz endi xavfsiz joyda.', "Rokirovka vaqtida bo'ldi."],
  mid: ["Qiziq holat bo'ldi.", "Endi o'ylab ko'ray.", "O'yin qizib ketdi.", 'Markaz kimda bo\'lsa, o\'yin ham o\'shanda.'],
  win: ["Yaxshi o'ynadingiz. Yana bir partiya?", "O'yin uchun rahmat! Tahlilni ko'rib chiqing."],
  loss: ["Tabriklayman, zo'r o'ynadingiz!", "Yutdingiz! Keyingisida qasos olaman."],
  draw: ["Teng kurash bo'ldi, rahmat!", 'Durang ham yaxshi natija.']
};
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Vaziyatdan mavzu: null bo'lsa, bot jim turadi. rnd — sinov uchun almashtiriladi
const topic = (g, botSide, rnd = Math.random) => {
  const ply = g.moves.length;
  if (ply < 6) return null;
  const last = g.chess.history({ verbose: true })[ply - 1];
  if (!last) return null;
  const byBot = (last.color === 'w' ? 'white' : 'black') === botSide;
  const p = rnd();
  if (last.captured && VAL[last.captured] >= 3) return p < 0.45 ? (byBot ? 'took' : 'lost') : null;
  if (/\+/.test(last.san)) return p < 0.4 ? (byBot ? 'check' : 'checked') : null;
  if (!byBot && /^O-O/.test(last.san)) return p < 0.4 ? 'castle' : null;
  return ply >= 16 && p < 0.05 ? 'mid' : null;
};

const pick = (g, kind, rnd = Math.random) => {
  const used = g.gapUsed || (g.gapUsed = new Set());
  const free = LINES[kind].filter((x) => !used.has(x));
  if (!free.length) return null;
  const line = free[Math.floor(rnd() * free.length)];
  used.add(line);
  return line;
};

// Shu lahzada bot nima deydi (matn yoki null). Hisobni ham o'zi yuritadi
const next = (g, botSide, rnd = Math.random) => {
  const ply = g.moves.length;
  g.gapN = g.gapN || 0;
  if (g.status === 'finished') {
    if (g.gapEnd || ply < 6) return null;
    g.gapEnd = true;
    const kind = g.result === '1/2-1/2' ? 'draw' : g.result === (botSide === 'white' ? '1-0' : '0-1') ? 'win' : 'loss';
    return pick(g, kind, rnd);
  }
  if (g.status !== 'active' || g.gapPly === ply) return null;
  if (ply === 1 || ply === 2) {
    if (g.gapHi) return null;
    g.gapHi = true; g.gapPly = ply; g.gapN += 1;
    return pick(g, 'start', rnd);
  }
  if (g.gapN >= LIMIT - 1 || ply - (g.gapPly || 0) < GAP) return null;
  if (g.gapSeen === ply) return null; // bitta yurish uchun bir marta o'ylaydi
  g.gapSeen = ply;
  const kind = topic(g, botSide, rnd);
  const line = kind && pick(g, kind, rnd);
  if (!line) return null;
  g.gapPly = ply; g.gapN += 1;
  return line;
};

module.exports = { next, topic, LINES, LIMIT, GAP };
