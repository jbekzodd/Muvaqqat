/**
 * G'irrom (dvigatel yordami) shubhasi: 0–100 ball. Faqat belgilaydi — hech qachon o'zi bloklamaydi.
 *
 * Bitta partiyada tasodifan zo'r o'ynash mumkin, shuning uchun o'yinchining oxirgi N partiyasi
 * (profil) birga ko'riladi va kam ma'lumotda ball kamaytiriladi.
 *
 * Belgilar (har biri o'z ulushini beradi):
 *  1. Aniqlik o'yinchi reytingidan kutilganidan ancha yuqori          ≤ 25
 *  2. Yurishlarning Stockfish 1-tanlovi bilan mosligi (%)             ≤ 22
 *  3. O'rtacha yo'qotish (ACPL) reytingga nisbatan juda past          ≤ 15
 *  4. Vaqt sarfi bir xil: murakkab va oddiy joyda deyarli teng        ≤ 14
 *  5. O'z navbatida ilovadan chiqib ketish (boshqa oynaga)            ≤ 18
 *  6. Natija reytingdan ancha yuqori (performance)                    ≤ 10
 *  7. Yangi hisob — faqat boshqa belgilar bo'lsa kuchaytiradi          ≤ 6
 */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

const N_GAMES = 10;
const LEVEL = { high: 70, watch: 45 };

// Reytingga qarab kutiladigan blits aniqligi va ACPL (taxminiy, ehtiyotkor)
const expectedAcc = (r) => clamp(58 + ((r || 1200) - 800) * 0.02, 55, 90);
const expectedAcpl = (r) => clamp(110 - (r || 1200) * 0.04, 25, 80);

/**
 * games: oxirgi partiyalar (yangisi oxirida), har biri:
 *   { acc, top1, acpl, judged, time: { cv, mean, n, complexRatio }, focus: { count, ms }, oppRating, score (1/0.5/0) }
 * player: { rating, priorGames }
 */
const score = (games, player = {}) => {
  const gs = (games || []).filter((g) => g && g.acc != null && g.judged >= 8).slice(-N_GAMES);
  const reasons = [];
  if (!gs.length) return { score: 0, level: 'clean', reasons, stats: null };
  const rating = player.rating || 1200;
  const moves = gs.reduce((a, g) => a + g.judged, 0);
  const w = (g) => g.judged; // ko'p yurishli partiya ko'proq og'irlik
  const wmean = (key) => gs.reduce((a, g) => a + (g[key] ?? 0) * w(g), 0) / Math.max(1, gs.reduce((a, g) => a + (g[key] != null ? w(g) : 0), 0));
  const acc = wmean('acc'); const top1 = wmean('top1'); const acpl = wmean('acpl');
  let pts = 0;

  // 1. Aniqlik
  const ex = acc - expectedAcc(rating);
  const p1 = Math.max(clamp((ex - 5) * 1.6, 0, 25), acc >= 97 && gs.length >= 3 ? 20 : 0);
  if (p1 > 0) reasons.push({ key: 'acc', pts: p1, text: `O'rtacha aniqlik ${acc.toFixed(1)}% (reytingi ${rating} uchun odatda ~${Math.round(expectedAcc(rating))}%)` });
  pts += p1;

  // 2. Stockfish 1-tanlovi
  const p2 = clamp((top1 - 45) * 0.8, 0, 22);
  if (p2 > 0) reasons.push({ key: 'top1', pts: p2, text: `Yurishlarning ${Math.round(top1)}% i Stockfish'ning 1-tanlovi` });
  pts += p2;

  // 3. ACPL
  const ea = expectedAcpl(rating);
  const p3 = clamp(((ea - acpl) / ea) * 20, 0, 15);
  if (p3 > 3) reasons.push({ key: 'acpl', pts: p3, text: `O'rtacha yo'qotish ${Math.round(acpl)} santipeshka (kutilgani ~${Math.round(ea)})` });
  pts += p3 > 3 ? p3 : 0;

  // 4. Vaqt bir xilligi
  const tg = gs.filter((g) => g.time && g.time.cv != null && g.time.n >= 12 && g.time.mean > 1500);
  if (tg.length) {
    const cv = mean(tg.map((g) => g.time.cv));
    const cr = tg.map((g) => g.time.complexRatio).filter((x) => x != null);
    let p4 = clamp((0.6 - cv) * 30, 0, 10);
    if (cr.length && mean(cr) < 1.05) p4 += 4;
    if (p4 > 0) reasons.push({ key: 'time', pts: p4, text: `Yurish vaqti juda bir xil (o'zgaruvchanlik ${cv.toFixed(2)}${cr.length ? `, murakkab/oddiy joy ${mean(cr).toFixed(2)}×` : ''})` });
    pts += p4;
  }

  // 5. Ilovadan chiqib ketish (o'z navbatida)
  const fg = gs.filter((g) => g.focus);
  if (fg.length) {
    const avg = mean(fg.map((g) => g.focus.count || 0));
    const awaySec = mean(fg.map((g) => (g.focus.ms || 0) / 1000));
    const p5 = avg >= 1 ? clamp(avg * 3.5 + (awaySec > 20 ? 2 : 0), 0, 18) : 0;
    if (p5 > 0) reasons.push({ key: 'focus', pts: p5, text: `O'z navbatida ilovadan o'rtacha ${avg.toFixed(1)} marta chiqib ketgan (~${Math.round(awaySec)} s)` });
    pts += p5;
  }

  // 6. Performance
  const rg = gs.filter((g) => g.oppRating && g.score != null);
  if (rg.length >= 3) {
    const n = rg.length; const s = rg.reduce((a, g) => a + g.score, 0);
    const perf = mean(rg.map((g) => g.oppRating)) + (400 * (2 * s - n)) / n;
    const d = perf - rating;
    const p6 = clamp((d - 200) / 20, 0, 10);
    if (p6 > 0) reasons.push({ key: 'perf', pts: p6, text: `Natijasi reytingidan ${Math.round(d)} ochko yuqori` });
    pts += p6;
  }

  // 7. Yangi hisob — faqat boshqa belgilar bor bo'lsa
  if (pts >= 25 && player.priorGames != null && player.priorGames < 20) {
    const p7 = player.priorGames < 5 ? 6 : 3;
    reasons.push({ key: 'new', pts: p7, text: `Yangi hisob: oldin ${player.priorGames} ta partiya` });
    pts += p7;
  }

  // Kam ma'lumot — kamroq ishonch
  const conf = clamp(moves / 60, 0.35, 1);
  const total = Math.round(clamp(pts * conf, 0, 100));
  const level = total >= LEVEL.high ? 'high' : total >= LEVEL.watch ? 'watch' : 'clean';
  reasons.sort((a, b) => b.pts - a.pts);
  return {
    score: total, level, reasons: reasons.map((r) => ({ ...r, pts: Math.round(r.pts) })),
    stats: { games: gs.length, moves, acc: Math.round(acc * 10) / 10, top1: Math.round(top1), acpl: Math.round(acpl), conf: Math.round(conf * 100) / 100 }
  };
};

module.exports = { score, expectedAcc, expectedAcpl, LEVEL, N_GAMES };
