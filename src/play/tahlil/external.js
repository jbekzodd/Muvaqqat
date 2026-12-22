const { Chess } = require('chess.js');
const logger = require('../../utils/logger');
const store = require('./store');

/**
 * Max: Lichess va Chess.com partiyalarini avtomatik tahlil qilish.
 *
 * O'yinchi bot orqali hisobini ulaydi (/lichess <nik>, /chesscom <nik>). Server har POLL_MS da
 * ulangan hisoblarning ochiq API'sini tekshiradi; yangi tugagan partiya bo'lsa — tahlil navbatiga
 * qo'yadi va video + xulosa o'yinchining shaxsiy chatiga keladi.
 * Ulanishlar store.meta('ext', playerId) da: { lichess: { user, since }, chesscom: { user, since } }.
 */

const POLL_MS = Number(process.env.EXT_POLL_MS) || 2 * 60 * 1000;
const MIN_PLIES = 10;
const UA = 'LIVO-Chess-Play/1.0';
const SITES = {
  lichess: { name: 'Lichess', re: /^[A-Za-z0-9][\w-]{1,29}$/ },
  chesscom: { name: 'Chess.com', re: /^[A-Za-z0-9][\w-]{2,24}$/ }
};

const http = async (url, accept = 'application/json') => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host}: ${r.status}`);
  return r;
};

// ---------------- Lichess ----------------
const LICHESS_REASON = { mate: 'mate', resign: 'resign', outoftime: 'timeout', timeout: 'abandon', stalemate: 'stalemate', draw: 'draw', repetition: 'repetition', insufficientMaterialClaim: 'material' };

// Bitta Lichess partiyasi (JSON) → umumiy shakl
const fromLichess = (j, user) => {
  if (!j || j.variant !== 'standard' || ['aborted', 'noStart', 'created', 'started'].includes(j.status)) return null;
  const san = String(j.moves || '').trim().split(/\s+/).filter(Boolean);
  if (san.length < MIN_PLIES) return null;
  const pl = (c) => ({ name: j.players?.[c]?.user?.name || (j.players?.[c]?.aiLevel ? `Stockfish ${j.players[c].aiLevel}` : '?'), rating: j.players?.[c]?.rating || null });
  const me = String(j.players?.white?.user?.name || '').toLowerCase() === user.toLowerCase() ? 'w' : 'b';
  const clk = j.clock ? { base: j.clock.initial, inc: j.clock.increment } : null;
  const { times, lefts } = clockTimes(clk, Array.isArray(j.clocks) ? j.clocks.map((c) => c * 10) : null, san.length);
  return {
    source: 'lichess', extId: j.id, url: `https://lichess.org/${j.id}${me === 'b' ? '/black' : ''}`,
    startFen: j.initialFen && j.initialFen !== 'startpos' ? j.initialFen : null, moves: san, times, lefts,
    white: pl('white'), black: pl('black'), me,
    result: j.winner === 'white' ? '1-0' : j.winner === 'black' ? '0-1' : '1/2-1/2',
    reason: LICHESS_REASON[j.status] || (j.winner ? 'resign' : 'draw'),
    tc: clk ? `${Math.round(clk.base / 60)}+${clk.inc}` : null, rated: !!j.rated, at: j.lastMoveAt || j.createdAt || Date.now()
  };
};

const lichessGames = async (user, since) => {
  const q = new URLSearchParams({ since: String(since + 1), max: '3', moves: 'true', clocks: 'true', opening: 'false', finished: 'true' });
  const r = await http(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, 'application/x-ndjson');
  if (!r) return [];
  const text = await r.text();
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
    .filter(Boolean).map((j) => fromLichess(j, user)).filter(Boolean);
};

// ---------------- Chess.com ----------------
const CC_REASON = { checkmated: 'mate', resigned: 'resign', timeout: 'timeout', abandoned: 'abandon', stalemate: 'stalemate', repetition: 'repetition', insufficient: 'material', timevsinsufficient: 'material', agreed: 'draw', '50move': 'draw' };

const parseClk = (s) => { const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s); return m ? Math.round(((+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3])) * 1000) : null; };

const fromChesscom = (j, user) => {
  if (!j?.pgn || (j.rules && j.rules !== 'chess')) return null;
  const c = new Chess();
  try { c.loadPgn(j.pgn); } catch (_) { return null; }
  const san = c.history();
  if (san.length < MIN_PLIES) return null;
  const head = c.getHeaders ? c.getHeaders() : {};
  const fen = head.SetUp === '1' && head.FEN ? head.FEN : null;
  const clocks = [...j.pgn.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map((m) => parseClk(m[1]));
  const [b, i] = String(j.time_control || '').split('+').map(Number);
  const clk = Number.isFinite(b) && !String(j.time_control).includes('/') ? { base: b, inc: i || 0 } : null;
  const { times, lefts } = clockTimes(clk, clocks.length === san.length ? clocks : null, san.length);
  const me = String(j.white?.username || '').toLowerCase() === user.toLowerCase() ? 'w' : 'b';
  const res = head.Result || (j.white?.result === 'win' ? '1-0' : j.black?.result === 'win' ? '0-1' : '1/2-1/2');
  const loser = j.white?.result === 'win' ? j.black?.result : j.white?.result;
  return {
    source: 'chesscom', extId: String(j.uuid || j.url || j.end_time), url: j.url,
    startFen: fen, moves: san, times, lefts,
    white: { name: j.white?.username || '?', rating: j.white?.rating || null }, black: { name: j.black?.username || '?', rating: j.black?.rating || null }, me,
    result: res === '1-0' || res === '0-1' ? res : '1/2-1/2', reason: CC_REASON[loser] || 'draw',
    tc: clk ? `${Math.round(clk.base / 60)}+${clk.inc}` : null, rated: !!j.rated, at: (j.end_time || 0) * 1000
  };
};

const chesscomGames = async (user, since) => {
  const d = new Date();
  const months = [[d.getUTCFullYear(), d.getUTCMonth() + 1]];
  if (new Date(since).getUTCMonth() !== d.getUTCMonth()) {
    const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
    months.unshift([p.getUTCFullYear(), p.getUTCMonth() + 1]);
  }
  const out = [];
  for (const [y, m] of months) {
    const r = await http(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/${y}/${String(m).padStart(2, '0')}`);
    if (!r) continue;
    const { games = [] } = await r.json();
    for (const j of games) if ((j.end_time || 0) * 1000 > since) out.push(j);
  }
  return out.map((j) => fromChesscom(j, user)).filter(Boolean);
};

// Soatlardan har yurishga ketgan vaqt (ms) va qolgan vaqt (ms)
function clockTimes(clk, left, n) {
  if (!left || !clk) return { times: null, lefts: null };
  const times = []; const base = clk.base * 1000; const inc = clk.inc * 1000;
  for (let k = 0; k < n; k++) {
    const prev = k < 2 ? base : left[k - 2];
    const t = prev == null || left[k] == null ? null : Math.max(0, prev - left[k] + (k < 2 ? 0 : inc));
    times.push(t);
  }
  return { times, lefts: left.slice(0, n) };
}

// ---------------- Ulanishlar ----------------
const linksOf = (playerId) => store.meta('ext', playerId) || {};

// Hisob mavjudligini tekshiradi va ulaydi. Eski partiyalar emas, faqat bundan keyingilari tahlil qilinadi.
const link = async (playerId, site, user) => {
  if (!SITES[site]) throw new Error('site');
  user = String(user || '').trim().replace(/^@/, '').replace(/^https?:\/\/\S+\/(@\/)?/i, '');
  if (!SITES[site].re.test(user)) return { ok: false, code: 'bad' };
  const url = site === 'lichess' ? `https://lichess.org/api/user/${encodeURIComponent(user)}` : `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
  const r = await http(url);
  if (!r) return { ok: false, code: 'none' };
  const j = await r.json().catch(() => ({}));
  const name = j.username || j.name || user;
  const L = { ...linksOf(playerId), [site]: { user: name, since: Date.now() } };
  store.setMeta('ext', playerId, L);
  return { ok: true, user: name };
};

const unlink = (playerId, site) => {
  const L = { ...linksOf(playerId) };
  delete L[site];
  store.setMeta('ext', playerId, Object.keys(L).length ? L : null);
};

// ---------------- Tekshiruv ----------------
let timer = null; let polling = false;
const fetchers = { lichess: lichessGames, chesscom: chesscomGames };

/**
 * Bitta aylanish: ulangan har hisobning yangi partiyalarini topib, onGame(playerId, game) ga beradi.
 * isAllowed(playerId) — hozir Max'mi (Max tugagan bo'lsa tekshirilmaydi).
 */
const pollOnce = async ({ isAllowed, onGame, fetch: F = fetchers } = {}) => {
  if (polling) return 0;
  polling = true; let n = 0;
  try {
    for (const [playerId, L] of Object.entries(store.metaAll('ext'))) {
      if (isAllowed && !(await isAllowed(playerId))) continue;
      for (const site of Object.keys(SITES)) {
        const acc = L?.[site]; if (!acc?.user) continue;
        let list = [];
        try { list = await F[site](acc.user, acc.since || Date.now()); } catch (e) { logger.warn(`${SITES[site].name} (${acc.user}): ${e.message}`); continue; }
        if (!list.length) continue;
        list.sort((a, b) => a.at - b.at);
        // Oxirgi partiya tahlil qilinadi; vaqt belgisi hammasidan keyinga suriladi
        const last = list[list.length - 1];
        const cur = linksOf(playerId);
        if (cur[site]) store.setMeta('ext', playerId, { ...cur, [site]: { ...cur[site], since: Math.max(...list.map((g) => g.at)) } });
        await onGame(playerId, last);
        n++;
      }
    }
  } finally { polling = false; }
  return n;
};

const start = (opts) => {
  if (timer || process.env.EXT_POLL === 'off') return;
  timer = setInterval(() => pollOnce(opts).catch((e) => logger.warn(`Tashqi partiyalar: ${e.message}`)), POLL_MS);
  timer.unref?.();
};

module.exports = { SITES, POLL_MS, link, unlink, linksOf, pollOnce, start, fromLichess, fromChesscom, clockTimes };
