/** Yurish izohlari: saqlangan tahlildan so'z bilan izoh yasaydi (public/review/explain.js bilan). */
const { Chess } = require('chess.js');
const { explain } = require('../../../public/review/explain');
const logger = require('../../utils/logger');

const cache = new Map(); // gameId -> [izohlar]
const EMPTY = { text: '', why: null };
// Har yurishning izohi alohida qadam: kerak bo'lsa oralarida serverga navbat beriladi
const steps = function* (an) {
  const c = new Chess(an.startFen || undefined); const P = an.plies; let last = null;
  for (let i = 0; i < P.length; i++) {
    const m = P[i]; const fen = c.fen(); const prev = last; last = c.move(m.san); let r = EMPTY;
    try {
      r = explain(Chess, { fen, move: m.uci, prev, kind: m.cls, best: m.best, pv: m.pv, pvR: m.pvR, reply: P[i + 1]?.best || null, before: m.evalBefore, after: m.evalAfter,
        opening: m.book && !P[i + 1]?.book ? String(an.opening || '').replace(/^[A-E]\d\d /, '') : '' });
    } catch (e) { logger.warn(`Izoh (${i}): ${e.message}`); }
    yield r;
  }
};
const known = (an) => { const hit = an.gameId && cache.get(an.gameId); return hit && hit.length === an.plies.length ? hit : null; };
const keep = (an, list) => { if (an.gameId) { if (cache.size > 60) cache.clear(); cache.set(an.gameId, list); } return list; };
const none = (an) => an.plies.map(() => EMPTY);
const wordsOf = (an) => known(an) || keep(an, (() => { try { return [...steps(an)]; } catch (_) { return none(an); } })());
/** Xuddi shu, lekin serverni band qilmaydi: har yurishdan keyin boshqa ishlarga navbat beradi. Xabar va sahifadan oldin shu chaqiriladi */
const ready = async (an) => {
  if (known(an)) return known(an);
  const list = [];
  try { for (const r of steps(an)) { list.push(r); await new Promise((ok) => setImmediate(ok)); } } catch (_) { return keep(an, none(an)); }
  return keep(an, list);
};
const whyOf = (an, ply) => (an.plies[ply]?.uci ? wordsOf(an)[ply]?.why || null : null);

module.exports = { wordsOf, whyOf, ready };
