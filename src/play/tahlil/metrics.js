/**
 * O'yin tahlili uchun sof hisob-kitoblar (dvigatelsiz, test qilinadi).
 *
 * Baholar: santipeshka (cp), navbatdagi tomon nuqtai nazaridan; mat ±10000 atrofida.
 * G'alaba ehtimoli va aniqlik formulasi — ochiq (lichess) usulga yaqin:
 *   win% = 50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)
 *   yurish aniqligi = 103.1668·e^(−0.04354·(win%oldin − win%keyin)) − 3.1669 (+1), 0..100
 *   partiya aniqligi = (o'zgaruvchanlik bo'yicha o'rtacha + garmonik o'rtacha) / 2
 */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const MATE = 9000;
// Mat baholari win% uchun ±1500 ga qisqartiriladi (≈99.6%)
const capCp = (cp) => (cp >= MATE ? 1500 : cp <= -MATE ? -1500 : clamp(cp, -1500, 1500));

const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capCp(cp))) - 1);

const moveAccuracy = (wpBefore, wpAfter) => {
  const loss = Math.max(0, wpBefore - wpAfter);
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * loss) - 3.166924740191411;
  return clamp(raw + 1, 0, 100);
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const stdev = (xs) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
};

/**
 * Bitta o'yinchining partiya aniqligi.
 * wps — butun partiyadagi oq uchun win% ketma-ketligi (pozitsiyalar, n+1 ta),
 * moves — shu o'yinchining yurishlari: [{ ply, acc }] (ply = 0 dan).
 */
const gameAccuracy = (wps, moves) => {
  if (!moves.length) return null;
  const win = clamp(Math.floor(wps.length / 10), 2, 8);
  // Har yurish atrofidagi win% o'zgaruvchanligi — og'irlik (keskin joyda xato ko'proq "og'iradi")
  const weightAt = (ply) => {
    const from = clamp(ply - Math.floor(win / 2), 0, Math.max(0, wps.length - win));
    return clamp(stdev(wps.slice(from, from + win)), 0.5, 12);
  };
  let ws = 0; let sum = 0;
  for (const m of moves) { const w = weightAt(m.ply); ws += w; sum += w * m.acc; }
  const weighted = sum / ws;
  const harmonic = moves.length / moves.reduce((a, m) => a + 1 / Math.max(m.acc, 1), 0);
  return clamp((weighted + harmonic) / 2, 0, 100);
};

// ---------------- Yurish sifati ----------------
// Chegaralar yuruvchi uchun win% yo'qotish bo'yicha
const TH = { good: 2, inaccuracy: 5, mistake: 10, blunder: 15 };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Qurbonlik: yurilgan dona (≥3) raqib hujumidagi katakka qo'yildi va
 * himoyasiz yoki arzonroq dona bilan olinadi; olingan donadan qimmatroq.
 * info: { piece, captured, attackedBy: [qiymatlar], defended }
 */
const isSacrifice = (info) => {
  if (!info || VALUE[info.piece] < 3 || !info.attackedBy?.length) return false;
  const gain = info.captured ? VALUE[info.captured] : 0;
  if (gain >= VALUE[info.piece]) return false;
  const cheapest = Math.min(...info.attackedBy);
  return !info.defended || cheapest < VALUE[info.piece];
};

/**
 * Yurish sinfi: book | brilliant | best | good | inaccuracy | mistake | blunder
 */
// named: pozitsiyaning o'zi ochilishlar kitobida nomlangan (masalan Lolli hujumi): bunday yurishga mayda tebranish uchun belgi qo'yilmaydi
const classify = ({ loss, isBest, book, named, sacrifice, wpBefore, wpAfter }) => {
  if (book && loss < (named ? TH.blunder : TH.inaccuracy)) return 'book';
  if (sacrifice && loss < TH.good && wpBefore > 20 && wpBefore < 92 && wpAfter >= 45) return 'brilliant';
  if (isBest || loss < 0.6) return 'best';
  if (loss < TH.inaccuracy) return 'good';
  if (loss < TH.mistake) return 'inaccuracy';
  if (loss < TH.blunder) return 'mistake';
  return 'blunder';
};

const LABEL = {
  book: 'Nazariya', brilliant: 'Ajoyib', best: 'Eng yaxshi', good: 'Yaxshi',
  inaccuracy: 'Noaniq', mistake: 'Xato', blunder: "Qo'pol xato"
};
const SIGN = { book: '', brilliant: '!!', best: '', good: '', inaccuracy: '?!', mistake: '?', blunder: '??' };

// Partiya bosqichi: ochilish / o'rta o'yin / endshpil (donalar qiymati bo'yicha)
const phaseOf = (ply, npm) => (npm <= 26 ? 'endgame' : ply < 20 && npm >= 52 ? 'opening' : 'middlegame');

/**
 * Bitta o'yinchining xulosasi. moves — shu o'yinchining yurish yozuvlari
 * ({ cls, acc, cpLoss, best, ms, complex, phase }), wps — oq uchun win% qatori.
 */
const summarize = (wps, moves) => {
  const counts = { brilliant: 0, best: 0, good: 0, book: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const m of moves) counts[m.cls] = (counts[m.cls] || 0) + 1;
  // Dvigatel bilan moslik va ACPL: nazariya yurishlari hisobga olinmaydi
  const judged = moves.filter((m) => m.cls !== 'book');
  const top1 = judged.length ? (judged.filter((m) => m.isBest).length / judged.length) * 100 : null;
  const acpl = judged.length ? mean(judged.map((m) => Math.min(m.cpLoss, 1000))) : null;
  const acc = gameAccuracy(wps, moves);
  const times = moves.map((m) => m.ms).filter((t) => t != null);
  return {
    acc: acc == null ? null : Math.round(acc * 10) / 10,
    counts,
    correct: counts.brilliant + counts.best + counts.good + counts.book,
    top1: top1 == null ? null : Math.round(top1),
    acpl: acpl == null ? null : Math.round(acpl),
    moves: moves.length,
    judged: judged.length,
    time: timeStats(moves)
  };
};

/**
 * Vaqt sarfi statistikasi (g'irromni aniqlash uchun): o'zgaruvchanlik koeffitsienti
 * va murakkab/oddiy pozitsiyalardagi o'rtacha vaqt nisbati.
 * Ochilishdagi birinchi 8 yarim yurish va juda kam vaqt qolgan yurishlar olinmaydi.
 */
const timeStats = (moves) => {
  const xs = moves.filter((m) => m.ms != null && m.ply >= 8 && !(m.left != null && m.left < 10000));
  if (xs.length < 6) return { n: xs.length, mean: null, cv: null, complexRatio: null };
  const t = xs.map((m) => m.ms);
  const mu = mean(t);
  const cx = xs.filter((m) => m.complex).map((m) => m.ms);
  const sx = xs.filter((m) => !m.complex).map((m) => m.ms);
  return {
    n: xs.length,
    mean: Math.round(mu),
    cv: mu > 0 ? Math.round((stdev(t) / mu) * 100) / 100 : null,
    complexRatio: cx.length >= 3 && sx.length >= 3 && mean(sx) > 0 ? Math.round((mean(cx) / mean(sx)) * 100) / 100 : null
  };
};

module.exports = { winPct, moveAccuracy, gameAccuracy, classify, isSacrifice, phaseOf, summarize, timeStats, mean, stdev, clamp, LABEL, SIGN, TH, VALUE, MATE };
