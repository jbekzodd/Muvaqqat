const { Chess } = require('chess.js');
const logger = require('../../utils/logger');
const store = require('./store');
const { verify, authHeaders, cleanName, ccFromPgn, ccMerge } = require('../../services/external');

/**
 * Max: Lichess va Chess.com partiyalarini avtomatik tahlil qilish.
 *
 * O'yinchi bot orqali hisobini ulaydi (/ulash). Partiya tugashini iloji boricha tez bilish uchun:
 *  - Lichess: har LICHESS_MS da hamma ulangan niklarning holati BITTA so'rovda olinadi (users/status);
 *    "o'ynayapti" → "o'ynamayapti" bo'lsa yoki partiya almashsa — partiya darhol yuklab olinadi.
 *  - Chess.com: tugagan partiyalar ro'yxati har CHESSCOM_MS da so'raladi (o'zgarmagan bo'lsa sayt 304
 *    qaytaradi, hech narsa yuklanmaydi). Chess.com ro'yxatni o'zi qachon yangilashi bizga bog'liq emas.
 *  - Har ehtimolga qarshi Lichess partiyalari vaqti-vaqti bilan to'g'ridan-to'g'ri ham tekshiriladi.
 * Ulanishlar store.meta('ext', playerId) da: { lichess: { user, since }, chesscom: { user, since } }.
 */

const LICHESS_MS = Number(process.env.EXT_LICHESS_MS) || 8000;
const CHESSCOM_MS = Number(process.env.EXT_CHESSCOM_MS) || 20000;
const FULL_MS = 3 * 60 * 1000;      // holatdan bexabar qolgan bo'lsak — partiyalarni o'zini tekshirish
const PAUSE_MS = 65 * 1000;         // sayt "sekinroq" (429) desa — shuncha kutamiz
const RETRY = [0, 3000, 6000, 12000, 25000]; // partiya tugadi, lekin ro'yxatda hali yo'q bo'lsa
const PER_CHECK = 3;                // birdaniga topilgan partiyalardan oxirgi 3 tasi tahlil qilinadi
const MIN_PLIES = 7;                // 4 yurishlik mat ham tahlil qilinsin
const PGN_MS = 2 * 60 * 1000;       // Chess.com PGN faylini reytingsiz partiyalar uchun shuncha vaqtda bir marta ko'rish
const PGN_TRIES = 6;                // statistikada yangi partiya bor, PGN'da hali yo'q bo'lsa — shuncha marta urinamiz
const UA = 'LIVO-Chess-Play/1.0';
const SITES = {
  lichess: { name: 'Lichess', re: /^[A-Za-z0-9][\w-]{1,29}$/ },
  chesscom: { name: 'Chess.com', re: /^[A-Za-z0-9][\w-]{2,24}$/ }
};

const http = async (url, accept = 'application/json', headers = {}) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept, ...authHeaders(url), ...headers }, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (r.status === 304) return r;
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host}: ${r.status}`), { status: r.status });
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
    clock: clk, tc: clk ? `${Math.round(clk.base / 60 * 10) / 10}+${clk.inc}` : null, rated: !!j.rated, at: j.lastMoveAt || j.createdAt || Date.now()
  };
};

const lichessList = async (user, params) => {
  const q = new URLSearchParams({ moves: 'true', clocks: 'true', opening: 'false', finished: 'true', ...params });
  const r = await http(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, 'application/x-ndjson');
  if (!r) return [];
  const text = await r.text();
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
    .filter(Boolean).map((j) => fromLichess(j, user)).filter(Boolean);
};
// Lichess "since" ni partiya BOSHLANGAN vaqtga qo'llaydi. Shuning uchun kengroq so'raymiz va tugagan vaqti bo'yicha saralaymiz:
// aks holda ulanishdan oldin boshlangan uzun partiya hech qachon topilmasdi.
const lichessGames = async (user, since) =>
  (await lichessList(user, { since: String(Math.max(0, since - 6 * 3600e3)), max: '5' })).filter((g) => g.at > since);

// Bir so'rovda 100 tagacha nikning holati: { nik(kichik): { playing, gameId } }
const lichessStatus = async (users) => {
  const out = new Map();
  for (let i = 0; i < users.length; i += 100) {
    const ids = users.slice(i, i + 100).map((u) => encodeURIComponent(u.toLowerCase())).join(',');
    const r = await http(`https://lichess.org/api/users/status?ids=${ids}&withGameIds=true`);
    for (const x of (r && (await r.json())) || []) out.set(String(x.id).toLowerCase(), { online: !!x.online, playing: !!x.playing || !!x.playingId, gameId: x.playingId || null });
  }
  return out;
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
    clock: clk, tc: clk ? `${Math.round(clk.base / 60 * 10) / 10}+${clk.inc}` : null, rated: !!j.rated, at: (j.end_time || 0) * 1000
  };
};

const ccBase = (user) => `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`;
const ccSeen = new Map(); // oylik ro'yxat manzili -> { etag, mod, games } (o'zgarmagan bo'lsa qayta yuklanmaydi)
const ccMonth = async (user, y, m, { fresh = false } = {}) => {
  const url = `${ccBase(user)}/games/${y}/${String(m).padStart(2, '0')}`;
  const c = fresh ? null : ccSeen.get(url);
  const r = await http(url, 'application/json', { ...(c?.etag ? { 'If-None-Match': c.etag } : {}), ...(c?.mod ? { 'If-Modified-Since': c.mod } : {}) });
  if (!r) return [];
  if (r.status === 304) return c?.games || [];
  const { games = [] } = await r.json();
  if (!fresh) {
    if (ccSeen.size > 500) ccSeen.clear();
    ccSeen.set(url, { etag: r.headers?.get?.('etag') || null, mod: r.headers?.get?.('last-modified') || null, games: games.slice(-10) });
  }
  return games;
};
// Oylik PGN fayli: JSON ro'yxatidan oldin yangilanadi, lekin har safar to'liq yuklanadi. Shuning uchun faqat kerak bo'lganda olinadi.
const ccPgn = async (user, y, m) => { const r = await http(`${ccBase(user)}/games/${y}/${String(m).padStart(2, '0')}/pgn`, 'application/x-chess-pgn'); return r ? ccFromPgn(await r.text()) : []; };
const ccPeek = new Map(); // nik -> { last, tries, at }
/**
 * Yangi partiya bordek ko'rinsa, PGN faylidan olamiz. Belgisi: statistika (kichik javob) oxirgi reytingli partiya vaqtini darrov ko'rsatadi.
 * Reytingsiz partiya statistikada ko'rinmaydi, shuning uchun PGN_MS da bir marta baribir qaraymiz.
 */
const ccQuick = async (user, since, [y, m]) => {
  const k = user.toLowerCase(); const p = ccPeek.get(k) || { last: 0, tries: 0, at: 0 };
  const r = await http(`${ccBase(user)}/stats`); const st = r ? await r.json() : {};
  const last = Math.max(0, ...Object.values(st).map((x) => (x?.last?.date || 0) * 1000));
  if (last !== p.last) { p.last = last; p.tries = 0; }
  const hot = last > since && p.tries < PGN_TRIES; const due = Date.now() - p.at >= PGN_MS;
  if (hot) p.tries += 1;
  if (hot || due) p.at = Date.now();
  if (ccPeek.size > 1000) ccPeek.clear();
  ccPeek.set(k, p);
  return hot || due ? ccPgn(user, y, m) : [];
};
const chesscomGames = async (user, since) => {
  const d = new Date();
  const months = [[d.getUTCFullYear(), d.getUTCMonth() + 1]];
  // Oy almashganda oxirgi partiya oldingi oyda qolgan bo'lishi mumkin (yangi oyning birinchi 2 kunida tekshiriladi)
  if (new Date(since).getUTCMonth() !== d.getUTCMonth() && d.getUTCDate() <= 2) {
    const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
    months.unshift([p.getUTCFullYear(), p.getUTCMonth() + 1]);
  }
  const out = [];
  const isNew = (j) => (j.end_time || 0) * 1000 > since;
  for (const [y, m] of months) out.push(...(await ccMonth(user, y, m)).filter(isNew));
  if (!out.length) {
    // Qo'shimcha yo'l ishlamasa, asosiysi to'xtab qolmasin (429 dan tashqari: sayt "sekinroq" desa, kutamiz)
    try { out.push(...(await ccQuick(user, since, months[months.length - 1])).filter(isNew)); } catch (e) { if (e.status === 429) throw e; logger.warn(`Chess.com PGN (${user}): ${e.message}`); }
  }
  return out.map((j) => fromChesscom(j, user)).filter(Boolean);
};

// Eng oxirgi tugagan partiya (hisob ulangan zahoti yoki tugma bosilganda)
const lastGame = async (site, user) => {
  if (site === 'lichess') return (await lichessList(user, { max: '5' })).sort((a, b) => b.at - a.at)[0] || null;
  const r = await http(`${ccBase(user)}/games/archives`);
  const { archives = [] } = r ? await r.json() : {}; let out = false;
  for (const url of archives.slice(-2).reverse()) {
    const [y, m] = String(url).split('/').slice(-2).map(Number);
    if (!y || !m) continue;
    const quick = out ? [] : await ccPgn(user, y, m).catch(() => []); out = true;
    const list = ccMerge(await ccMonth(user, y, m, { fresh: true }), quick).sort((a, b) => (b.end_time || 0) - (a.end_time || 0));
    for (const j of list.slice(0, 10)) { const g = fromChesscom(j, user); if (g) return g; }
  }
  return null;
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

const setLink = (playerId, site, name) => store.setMeta('ext', playerId, { ...linksOf(playerId), [site]: { user: name, since: Date.now() } });

// Hisob mavjudligini tekshiradi va ulaydi. Eski partiyalar emas, faqat bundan keyingilari tahlil qilinadi.
const link = async (playerId, site, user) => {
  if (!SITES[site]) throw new Error('site');
  user = cleanName(user);
  if (!SITES[site].re.test(user)) return { ok: false, code: 'bad' };
  const v = await verify(site, user);
  if (!v) return { ok: false, code: 'none' };
  const name = v.username;
  setLink(playerId, site, name);
  return { ok: true, user: name };
};

// Sayt tekshirishga javob bermaganda: faqat yozilishi to'g'ri nik saqlanadi
const linkUnchecked = (playerId, site, user) => {
  user = cleanName(user);
  if (!SITES[site]?.re.test(user)) return { ok: false, code: 'bad' };
  setLink(playerId, site, user);
  return { ok: true, user };
};

const unlink = (playerId, site) => {
  const L = { ...linksOf(playerId) };
  delete L[site];
  store.setMeta('ext', playerId, Object.keys(L).length ? L : null);
};

// ---------------- Tekshiruv ----------------
// Topilgan yangi partiyalarni topshiradi. Vaqt belgisi hammasidan keyinga suriladi — bitta partiya ikki marta kelmaydi.
const deliver = async (playerId, site, list, onGame, max = PER_CHECK) => {
  const acc = linksOf(playerId)[site];
  const fresh = list.filter((g) => acc && (acc.since == null || g.at > acc.since)).sort((a, b) => a.at - b.at);
  if (!fresh.length) return 0;
  const cur = linksOf(playerId);
  store.setMeta('ext', playerId, { ...cur, [site]: { ...cur[site], since: fresh[fresh.length - 1].at } });
  const take = fresh.slice(-max);
  for (const g of take) await onGame(playerId, g);
  return take.length;
};

// Saytlar serverimizga javob beryaptimi — /ulash menyusida ko'rinadi
const health = { lichess: { okAt: Date.now(), err: null }, chesscom: { okAt: Date.now(), err: null } };

/**
 * Tez kuzatuvchi: ikkita mustaqil aylanish (Lichess holati va Chess.com ro'yxati).
 * Tarmoq va vaqt tashqaridan berilishi mumkin — testlarda haqiqiy saytlarga chiqilmaydi.
 */
const watcher = ({ isAllowed, onGame, api = {}, now = Date.now, wait = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); }) } = {}) => {
  const F = { lichess: lichessGames, chesscom: chesscomGames, status: lichessStatus, ...api };
  const seen = new Map();    // playerId -> { user, playing, gameId, fullAt }
  const allow = new Map();   // playerId -> { ok, at }
  const busy = new Set();    // hozir partiyasi kutilayotganlar
  const pause = { lichess: 0, chesscom: 0 };
  const okNow = (site) => { health[site] = { okAt: now(), err: null }; };
  const fail = (site, user, e) => {
    health[site] = { ...health[site], err: e.message };
    if (e.status === 429) pause[site] = now() + PAUSE_MS;
    logger.warn(`${SITES[site].name} (${user}): ${e.message}`);
  };
  const allowed = async (id) => {
    const c = allow.get(id);
    if (c && now() - c.at < 60000) return c.ok;
    const ok = !isAllowed || !!(await isAllowed(id));
    allow.set(id, { ok, at: now() });
    return ok;
  };
  const accounts = async (site) => {
    const out = [];
    for (const [id, L] of Object.entries(store.metaAll('ext'))) if (L?.[site]?.user && (await allowed(id))) out.push({ id, user: L[site].user, since: L[site].since || 0 });
    return out;
  };
  // Partiya endi tugadi: ro'yxatda paydo bo'lguncha bir necha marta so'raymiz
  const fetchFinished = async (a, delays) => {
    if (busy.has(a.id)) return 0;
    busy.add(a.id);
    try {
      for (const d of delays) {
        if (d) await wait(d);
        const since = linksOf(a.id).lichess?.since; // shu orada uzilgan yoki boshqa yo'l bilan topilgan bo'lishi mumkin
        if (since == null || now() < pause.lichess) return 0;
        const n = await deliver(a.id, 'lichess', await F.lichess(a.user, since), onGame);
        if (n) return n;
      }
      return 0;
    } catch (e) { fail('lichess', a.user, e); return 0; } finally { busy.delete(a.id); }
  };
  const tickLichess = async () => {
    if (now() < pause.lichess) return;
    const acc = await accounts('lichess');
    if (!acc.length) return;
    let st;
    try { st = await F.status(acc.map((a) => a.user)); okNow('lichess'); } catch (e) { fail('lichess', 'holat', e); return; }
    const jobs = [];
    for (const a of acc) {
      const s = st.get(a.user.toLowerCase()) || { playing: false, gameId: null };
      let p = seen.get(a.id);
      if (!p || p.user !== a.user) { p = { user: a.user, playing: false, gameId: null, fullAt: 0 }; }
      const ended = p.playing && (!s.playing || (p.gameId && s.gameId && p.gameId !== s.gameId));
      const full = now() - p.fullAt >= FULL_MS;
      seen.set(a.id, { user: a.user, playing: s.playing, gameId: s.gameId, fullAt: ended || full ? now() : p.fullAt });
      if (ended) jobs.push(fetchFinished(a, RETRY)); else if (full) jobs.push(fetchFinished(a, [0]));
    }
    return Promise.all(jobs);
  };
  const tickChesscom = async () => {
    for (const a of await accounts('chesscom')) { // Chess.com qoidasi: so'rovlar bittalab
      if (now() < pause.chesscom) return;
      try { await deliver(a.id, 'chesscom', await F.chesscom(a.user, a.since), onGame); okNow('chesscom'); } catch (e) { fail('chesscom', a.user, e); }
    }
  };
  return { tickLichess, tickChesscom };
};

let timers = null;
const start = (opts) => {
  if (timers || process.env.EXT_POLL === 'off') return;
  const w = watcher(opts);
  // Lichess: partiyani kutish (RETRY) keyingi holat tekshiruvini to'xtatib turmaydi. Chess.com: oldingisi tugamasa yangisi boshlanmaydi.
  const every = (fn, ms, single) => {
    let on = false;
    const t = setInterval(() => {
      if (single && on) return;
      on = true;
      fn().catch((e) => logger.warn(`Tashqi partiyalar: ${e.message}`)).finally(() => { on = false; });
    }, ms);
    t.unref?.();
    return t;
  };
  timers = [every(w.tickLichess, LICHESS_MS, false), every(w.tickChesscom, CHESSCOM_MS, true)];
};

module.exports = { SITES, LICHESS_MS, CHESSCOM_MS, link, linkUnchecked, setLink, unlink, linksOf, health, watcher, start, lastGame, fromLichess, fromChesscom, clockTimes, http };
