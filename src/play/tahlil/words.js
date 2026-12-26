/** Yurish izohlari: saqlangan tahlildan so'z bilan izoh yasaydi (public/review/explain.js bilan). */
const { Chess } = require('chess.js');
const { explain } = require('../../../public/review/explain');
const logger = require('../../utils/logger');

const cache = new Map(); // gameId -> [izohlar]
const build = (an) => {
  const c = new Chess(an.startFen || undefined); const P = an.plies;
  let last = null;
  return P.map((m, i) => {
    const fen = c.fen(); const prev = last; last = c.move(m.san);
    try {
      return explain(Chess, { fen, move: m.uci, prev, kind: m.cls, best: m.best, pv: m.pv, pvR: m.pvR, reply: P[i + 1]?.best || null, before: m.evalBefore, after: m.evalAfter,
        opening: m.book && !P[i + 1]?.book ? String(an.opening || '').replace(/^[A-E]\d\d /, '') : '' });
    } catch (e) { logger.warn(`Izoh (${i}): ${e.message}`); return { text: '', why: null }; }
  });
};
const wordsOf = (an) => {
  const hit = an.gameId && cache.get(an.gameId); if (hit && hit.length === an.plies.length) return hit;
  let list; try { list = build(an); } catch (_) { list = an.plies.map(() => ({ text: '', why: null })); }
  if (an.gameId) { if (cache.size > 60) cache.clear(); cache.set(an.gameId, list); }
  return list;
};
const whyOf = (an, ply) => (an.plies[ply]?.uci ? wordsOf(an)[ply]?.why || null : null);

module.exports = { wordsOf, whyOf };
