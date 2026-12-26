const crypto = require('crypto');
const { Chess } = require('chess.js');

/**
 * Xabardagi partiyani o'qish: PGN (sarlavhali yoki sarlavhasiz), oddiy yurishlar ro'yxati, Lichess yoki Chess.com havolasi.
 * Turli botlar yurishni har xil yozadi: ♘f3, Кf3, e2-e4, e2e4, 0-0 ham tushuniladi.
 */
const MAX = 60000; const MIN_PLIES = 6;
const RESULT = /^(1-0|0-1|1\/2-1\/2|½-½|\*)$/;
const LI_WORDS = new Set(['training', 'analysis', 'practice', 'learning', 'features', 'streamer', 'mobilapp', 'insights', 'location', 'variants', 'opening']);
const FIG = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };

// Havola: { site, id, color } yoki null
const linkOf = (text) => {
  const s = String(text || '').slice(0, MAX);
  for (const m of s.matchAll(/lichess\.org\/(?:embed\/)?(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:\/(white|black))?(?![\w-])/g)) if (!LI_WORDS.has(m[1].toLowerCase())) return { site: 'lichess', id: m[1], color: m[2] === 'black' ? 'b' : m[2] === 'white' ? 'w' : null };
  const c = /chess\.com\/(?:[a-z]{2}\/)?(?:analysis\/)?(?:game\/)?(live|daily)\/(?:game\/)?(\d{5,20})/.exec(s) || /chess\.com\/(?:[a-z]{2}\/)?game\/()(\d{5,20})/.exec(s);
  return c ? { site: 'chesscom', id: `${c[1] || 'live'}-${c[2]}`, color: null } : null;
};

const clkMs = (s) => { const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s); return m ? Math.round((m[1] * 3600 + m[2] * 60 + parseFloat(m[3])) * 1000) : null; };
// Yurishga o'xshaydimi (doskada bo'lishi mumkin emas bo'lsa ham)
const MOVEISH = /^(?:[KQRBN]?[a-h]?[1-8]?[x:-]?[a-h][1-8](?:=?[QRBN])?|O-O(?:-O)?)$/;

/** Matn -> { moves, startFen, white, black, result, lefts, clock, tc } | { error, no } | null (partiya yo'q) */
const parse = (text) => {
  let s = String(text || '').slice(0, MAX).replace(/\r/g, '').replace(/[\u200b\ufe0f\u00a0]/g, ' '); const head = {};
  s = s.replace(/\[\s*(\w+)\s+["“”«]([^"“”»]*)["“”»]\s*\]/g, (_, k, v) => { head[k] = v.trim(); return ' '; });
  const first = /(^|[^\d.])1\s*\.\s*(?=[^\s\d.])/.exec(s); const tagged = Object.keys(head).length >= 2;
  if (!first && !tagged && !head.FEN) return null;
  let body = first ? s.slice(first.index + first[1].length) : s;
  const clocks = []; const parts = [];
  body.replace(/\{([^}]*)\}|([^{]+)/g, (_, c, t) => { if (c !== undefined) { const k = /\[%clk\s+([\d:.]+)\]/.exec(c); if (k) parts.push(` \u0001${clkMs(k[1])} `); } else parts.push(t); return ''; });
  body = parts.join(' ').replace(/;[^\n]*/g, ' '); for (let i = 0; i < 12 && /\([^()]*\)/.test(body); i++) body = body.replace(/\([^()]*\)/g, ' ');
  body = body.replace(/[♔-♟]/g, (c) => FIG[c] ?? '').replace(/\$\d+/g, ' ').replace(/\d+\s*\.(?:\s*\.\s*\.|…)?/g, ' ').replace(/…/g, ' ');
  const fen = head.FEN && head.FEN !== 'startpos' ? head.FEN : null; const chess = new Chess();
  if (fen) try { chess.load(fen); } catch (_) { return { error: 'fen' }; }
  let result = RESULT.test(head.Result || '') ? head.Result : null; let miss = 0;
  for (const raw of body.split(/\s+/)) {
    if (!raw) continue;
    if (raw[0] === '\u0001') { clocks[chess.history().length - 1] = Number(raw.slice(1)) || null; continue; }
    if (RESULT.test(raw)) { result = raw; break; }
    let t = raw.replace(/[!?]+/g, '').replace(/[+#]+$|(?:\+\+|e\.?p\.?)$/g, '').replace(/^[0OОо]-[0OОо]-[0OОо]$/, 'O-O-O').replace(/^[0OОо]-[0OОо]$/, 'O-O').replace(/^(?:Кр|Kр)/, 'K').replace(/^Ф/, 'Q').replace(/^Л/, 'R').replace(/^С/, 'B').replace(/^К/, 'N').replace(/[,;]$/, '').replace(/х/g, 'x');
    if (!t || !MOVEISH.test(t)) { if (chess.history().length && ++miss > 3) break; continue; }
    let ok = null; const full = /^[KQRBN]?([a-h][1-8])[x:-]?([a-h][1-8])=?([QRBN])?$/.exec(t);
    try { ok = chess.move(t); } catch (_) { /* boshqa yozuv */ }
    if (!ok && full) try { ok = chess.move({ from: full[1], to: full[2], promotion: full[3]?.toLowerCase() || 'q' }); } catch (_) { /* yo'q */ }
    if (!ok) { const n = chess.history().length; return n || tagged || first ? { error: 'move', no: chess.moveNumber(), side: chess.turn(), san: raw.slice(0, 12), n } : null; }
    miss = 0; if (chess.history().length >= 400) break;
  }
  const moves = chess.history(); if (!moves.length) return null; if (moves.length < MIN_PLIES) return tagged || first ? { error: 'short', n: moves.length } : null;
  if (chess.isCheckmate()) result = chess.turn() === 'w' ? '0-1' : '1-0'; else if (chess.isStalemate() || chess.isInsufficientMaterial()) result = '1/2-1/2';
  if (result === '½-½') result = '1/2-1/2';
  const pl = (n, e) => ({ name: String(head[n] || '').replace(/^\?+$/, '').slice(0, 40) || (n === 'White' ? 'Oqlar' : 'Qoralar'), rating: Number(head[e]) || null });
  const tcm = /^(\d+)(?:\+(\d+))?$/.exec(head.TimeControl || ''); const clock = tcm ? { base: +tcm[1], inc: +(tcm[2] || 0) } : null;
  const lefts = clocks.filter((x) => x != null).length === moves.length ? clocks.slice(0, moves.length) : null;
  const end = `${head.Termination || ''}`.toLowerCase();
  const reason = chess.isCheckmate() ? 'mate' : chess.isStalemate() ? 'stalemate' : /time/.test(end) ? 'timeout' : /resign/.test(end) ? 'resign' : /abandon/.test(end) ? 'abandon' : null;
  const site = /lichess/i.test(head.Site || '') ? 'lichess' : /chess\.com/i.test(`${head.Site || ''} ${head.Link || ''}`) ? 'chesscom' : 'pgn';
  return { moves, startFen: fen, white: pl('White', 'WhiteElo'), black: pl('Black', 'BlackElo'), result: result || '*', reason, lefts, clock, tc: clock ? `${Math.round(clock.base / 60 * 10) / 10}+${clock.inc}` : null, site };
};
const idOf = (g) => `pg-${crypto.createHash('sha1').update(`${g.startFen || ''}|${g.moves.join(' ')}|${g.white.name}|${g.black.name}`).digest('hex').slice(0, 20)}`;
module.exports = { parse, linkOf, idOf, MIN_PLIES };
