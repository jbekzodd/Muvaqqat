/**
 * O'ylash sur'ati: o'yinchi vaqt nazoratiga nisbatan tez, sekin yoki me'yorida o'ynaganini aniqlaydi.
 * Tahlil sahifasidagi public/review/clock.js bilan bir xil qoidalar (o'zgarsa, ikkalasi birga o'zgaradi).
 */
const { moveNo } = require('./analyzer');

const fmt = (ms) => {
  const s = ms / 1000;
  if (s < 9.95) return `${Math.round(s * 10) / 10} s`.replace('.', ',');
  if (s < 59.5) return `${Math.round(s)} s`;
  const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const tcName = ({ base, inc }) => `${Math.round(base / 60 * 10) / 10}+${inc || 0}`.replace('.', ',');

// plies: tahlildagi yurishlar (ms, left, cls). clock: { base, inc } soniyada
const paceOf = (plies, color, clock, { timeout = false } = {}) => {
  if (!clock?.base) return null;
  const list = plies.filter((m) => m.color === color && m.ms != null);
  if (list.length < 5) return null;
  const budget = (clock.base + 40 * (clock.inc || 0)) / 40 * 1000; // partiya 40 yurish deb olinadi
  const later = list.slice(4); const use = later.length >= 5 ? later : list; // birinchi 4 yurish odatda yoddan
  const avg = use.reduce((a, m) => a + m.ms, 0) / use.length;
  const long = list.reduce((a, m) => (m.ms > a.ms ? m : a));
  const lefts = list.map((m) => m.left).filter((x) => x != null); const left = lefts.length ? lefts[lefts.length - 1] : null;
  const low = timeout || lefts.some((x) => x < Math.min(30, clock.base * 0.05) * 1000);
  const bad = list.filter((m) => m.cls === 'mistake' || m.cls === 'blunder');
  const rushed = bad.filter((m) => m.ms < Math.max(Math.min(3000, budget), budget * 0.25));
  // Eng ko'p vaqt ketgan 3 yurish butun sarflangan vaqtning qancha qismini olgan
  const top = [...list].sort((a, b) => b.ms - a.ms).slice(0, 3).reduce((a, m) => a + m.ms, 0); const spent = list.reduce((a, m) => a + m.ms, 0);
  return { top, share: Math.round(top / Math.max(1, spent) * 100), pace: avg < budget * 0.4 ? 'fast' : low || avg > budget * 1.6 ? 'slow' : 'ok', avg, budget, long, left, low, timeout, bad: bad.length, rushed: rushed.length };
};

// Telegram xabari uchun 1-3 qator (HTML'siz oddiy matn)
const paceLines = (p, clock) => {
  const head = { fast: "⚡ Tez o'ynadingiz", ok: "👌 O'rta me'yorda o'ynadingiz", slow: "🐢 Ko'p o'ylayapsiz" }[p.pace];
  // Vaqti tugagan, lekin o'rtacha yurishi me'yordan oshmagan bo'lsa, sabab bir necha yurishdagi uzoq o'ylash
  const base = p.pace === 'slow' && p.avg <= p.budget * 1.2 ? `3 ta yurishga ${fmt(p.top)} ketdi, bu sarflagan vaqtingizning ${p.share} foizi` : `yurishga o'rtacha ${fmt(p.avg)}, ${tcName(clock)} da me'yor ${fmt(p.budget)} atrofida`;
  const out = [`${head}: ${base}.`];
  if (p.pace === 'fast') out.push(p.rushed ? `${p.bad} ta jiddiy xatodan ${p.rushed} tasi shoshib yurilgan. Vaqtingiz bor edi, xavfli joyda to'xtab tekshiring.` : "Vaqtingiz ko'p qolgan. Murakkab joylarda uzoqroq o'ylang.");
  else if (p.pace === 'slow') out.push(p.timeout ? "Vaqtingiz tugab qoldi. Ochilishda tezroq yuring, vaqtni qiyin joyga saqlang." : p.low ? `Oxirida soatingizda ${fmt(p.left)} qolgan. Ochilishda tezroq yuring, vaqtni qiyin joyga saqlang.` : "Oddiy yurishlarda tezroq qaror qiling, vaqtni qiyin joyga saqlang.");
  else if (p.rushed) out.push(`Lekin ${p.bad} ta jiddiy xatodan ${p.rushed} tasi shoshib yurilgan.`);
  out.push(`Eng uzoq o'ylaganingiz: ${moveNo(p.long.ply, p.long.san)}, ${fmt(p.long.ms)}.`);
  return out;
};

module.exports = { paceOf, paceLines, fmt };
