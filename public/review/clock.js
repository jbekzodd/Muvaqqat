// Har yurishga ketgan vaqt: PGN'dagi [%clk] belgilaridan. Doskasiz, sof hisob (testlarda ham ishlaydi).

const parseClk = (s) => { const p = String(s).split(':').map(Number); return p.some(Number.isNaN) ? null : p.reduce((a, x) => a * 60 + x, 0); };

// "0:14:32" ko'rinishi: 5 s, 1:24, 1:02:05
export const fmtTime = (sec) => {
  if (sec == null) return '';
  if (sec < 10) return `${Math.round(sec * 10) / 10} s`.replace('.', ',');
  if (sec < 60) return `${Math.round(sec)} s`;
  const t = Math.round(sec); const h = Math.floor(t / 3600); const m = Math.floor(t % 3600 / 60); const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

// left: har yarim yurishdan keyin soatda qolgan vaqt (s)
export const fromLeft = (base, inc, left) => ({ base, inc, left, used: left.map((v, i) => { const prev = i < 2 ? base : left[i - 2]; return v == null || prev == null ? null : Math.max(0, Math.round((prev - v + (i < 2 ? 0 : inc)) * 10) / 10); }) });
// n: yurishlar soni. Natija: { base, inc, left: [s], used: [s] } yoki null (soat ma'lumoti yo'q)
export const readClocks = (pgn, n) => {
  const main = String(pgn || '');
  const left = [...main.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map((m) => parseClk(m[1])).slice(0, n);
  if (left.length < 2 || left.length < n - 2) return null; // variantli yoki chala PGN: noto'g'ri ko'rsatgandan ko'ra ko'rsatmaymiz
  const tc = /\[TimeControl "(\d+)(?:\+(\d+))?"\]/.exec(main); if (!tc) return null; // kunlik partiyada (1/86400) soat ma'nosiz
  return fromLeft(Number(tc[1]), Number(tc[2] || 0), left);
};

const FAST = 0.25; // o'rtacha imkondan shuncha marta tez yurilgan bo'lsa, "o'ylamay yurgan" deymiz
// Bir yurishga to'g'ri keladigan vaqt: partiya 40 yurish deb olinadi (15 daqiqalik partiyada 22 soniya)
export const budgetOf = (c) => (c.base + 40 * c.inc) / 40;

/**
 * side: 0 — birinchi yurgan tomon, 1 — ikkinchi. kinds: har yurishning bahosi (blunder, mistake, ...).
 * pace: 'fast' | 'ok' | 'slow' — vaqtidan foydalanishiga qarab.
 */
export const paceOf = (c, side, kinds = []) => {
  const list = c.used.map((s, i) => ({ s, i, left: c.left[i], kind: kinds[i] })).filter((x) => x.i % 2 === side && x.s != null);
  if (list.length < 5) return null;
  const b = budgetOf(c); const later = list.slice(4); const avg = (later.length >= 5 ? later : list).reduce((a, x, _, l) => a + x.s / l.length, 0); // birinchi 4 yurish odatda yoddan
  const long = list.reduce((a, x) => (x.s > a.s ? x : a)); const last = list[list.length - 1];
  const bad = list.filter((x) => ['mistake', 'blunder'].includes(x.kind)); const rushed = bad.filter((x) => x.s < Math.max(Math.min(3, b), b * FAST));
  const low = list.some((x) => x.left != null && x.left < Math.min(30, c.base * 0.05));
  const spent = Math.max(0, Math.min(100, Math.round((1 - last.left / (c.base + c.inc * list.length)) * 100)));
  return { avg: Math.round(avg * 10) / 10, budget: Math.round(b), pace: avg < b * 0.4 ? 'fast' : low || avg > b * 1.6 ? 'slow' : 'ok', long, left: last.left, spent, bad: bad.length, rushed: rushed.length, low };
};

// O'qituvchi va o'quvchiga bir-ikki gap
export const paceText = (p, minutes) => {
  const out = [];
  if (p.pace === 'fast') out.push(`Tez o'ynagan: yurishiga o'rtacha ${fmtTime(p.avg)}, ${minutes} daqiqalik partiyada ${p.budget} s gacha o'ylasa bo'ladi.`);
  else if (p.pace === 'slow') out.push(p.low ? `Vaqti yetmay qolgan: soatida ${fmtTime(p.left)} qolgan.` : `Sekin o'ynagan: yurishiga o'rtacha ${fmtTime(p.avg)}.`);
  else out.push(`Vaqtini me'yorida sarflagan: yurishiga o'rtacha ${fmtTime(p.avg)}.`);
  if (p.rushed) out.push(`${p.bad} ta jiddiy xatodan ${p.rushed} tasini o'ylamay, tez yurgan.`);
  return out;
};
