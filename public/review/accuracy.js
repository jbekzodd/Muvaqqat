/* Aniqlik foizi: Lichess'ning ochiq formulasi bilan aynan bir xil. Server (Telegram xabari, Play tahlili) va brauzer (tahlil sahifasi, tahlil doskasi)
 * bitta fayldan foydalanadi: bir partiya hamma joyda bir xil foiz ko'rsatadi. */
(function (root, make) { if (typeof module !== 'undefined' && module.exports) module.exports = make(); else root.LivoAcc = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  // cp oq uchun; mat ham ±1000 ga qisqaradi
  const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1000, 1000))) - 1);
  const moveAccuracy = (before, after) => (after >= before ? 100 : clamp(103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411 + 1, 0, 100));
  const stdev = (xs) => { const m = xs.reduce((a, x) => a + x, 0) / xs.length; return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length); };
  /**
   * wps: oq uchun g'alaba ehtimoli qatori (n+1 pozitsiya); moves: bitta o'yinchining yurishlari [{ ply, acc }].
   * Og'irlik: yurishgacha bo'lgan oynadagi tebranish (keskin joydagi xato ko'proq og'iradi). Natija: og'irlikli va garmonik o'rtachaning o'rtasi.
   */
  const gameAccuracy = (wps, moves) => {
    if (!moves.length) return null;
    const size = clamp(Math.floor((wps.length - 1) / 10), 2, 8);
    const weight = (ply) => { const from = clamp(ply - size + 2, 0, Math.max(0, wps.length - size)); return clamp(stdev(wps.slice(from, from + size)), 0.5, 12); };
    let ws = 0; let sum = 0; let inv = 0;
    for (const m of moves) { const w = weight(m.ply); ws += w; sum += w * m.acc; inv += 1 / Math.max(1, m.acc); }
    return clamp((sum / ws + moves.length / inv) / 2, 0, 100);
  };
  // cps: har pozitsiyaning oq uchun bahosi; colorOf(i): i-yurishni kim yurgan
  const sideAccuracy = (cps, color, colorOf = (i) => (i % 2 ? 'b' : 'w')) => {
    const w = cps.map(winPct); const moves = [];
    for (let i = 0; i + 1 < w.length; i++) if (colorOf(i) === color) moves.push({ ply: i, acc: color === 'w' ? moveAccuracy(w[i], w[i + 1]) : moveAccuracy(100 - w[i], 100 - w[i + 1]) });
    return gameAccuracy(w, moves);
  };
  // Belgilar chegarasi (g'alaba ehtimoli yo'qotishi, foizda): Lichess bilan bir xil. checked: chuqur tekshirilganmi; tekshirilmagan mayda farqqa belgi qo'yilmaydi
  const TH = { inaccuracy: 5, mistake: 10, blunder: 15 };
  const kindOf = (loss, checked = false) => (loss >= TH.blunder ? 'blunder' : loss >= TH.mistake ? 'mistake' : loss >= TH.inaccuracy + (checked ? 0 : 2) ? 'inaccuracy' : 'good');
  // Burilish nuqtalari: imkoniyat eng ko'p o'zgargan 3-5 yurish (o'yin tartibida). wps: n+1 pozitsiya, oq uchun foiz. Tekis o'yinda kamroq bo'lishi mumkin
  const turning = (wps, max = 5) => {
    const all = wps.slice(1).map((w, i) => ({ i, d: Math.abs(w - wps[i]) })).filter((x) => Number.isFinite(x.d)).sort((a, b) => b.d - a.d || a.i - b.i); const out = [];
    for (const x of all) { if (out.length >= max || x.d < (out.length < 3 ? TH.inaccuracy : TH.mistake)) break; if (out.every((i) => Math.abs(i - x.i) > 1)) out.push(x.i); }
    return out.sort((a, b) => a - b);
  };
  return { winPct, moveAccuracy, turning, gameAccuracy, sideAccuracy, kindOf, TH };
});
