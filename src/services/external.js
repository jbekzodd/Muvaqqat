/**
 * Lichess va Chess.com ochiq profillari — LIVO profilida ko'rsatish uchun.
 * Ikkalasi ham ochiq (kalitsiz) API. Natija 10 daqiqa keshlanadi.
 */

const logger = require('../utils/logger');

const TTL = 10 * 60 * 1000;
const cache = new Map(); // `${site}:${user}` -> { at, data }

const UA = { 'User-Agent': 'LIVO-Chess/1.0', Accept: 'application/json' };

// Lichess umumiy (bulutli) manzillarga /api/user so'rovini juda kam beradi: "Use an oauth token…" (429).
// Render'da LICHESS_TOKEN bo'lsa so'rovlar shu kalit bilan ketadi va chegara ancha kengayadi; kalit shart emas.
const authHeaders = (url) => (process.env.LICHESS_TOKEN && new URL(url).host === 'lichess.org' ? { Authorization: `Bearer ${process.env.LICHESS_TOKEN}` } : {});
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

const getJson = async (url, { retry = true } = {}) => {
  let err;
  for (let i = 0; i < (retry ? 2 : 1); i++) {
    if (i) await wait(700);
    try {
      const r = await fetch(url, { headers: { ...UA, ...authHeaders(url) }, signal: AbortSignal.timeout(8000) });
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
      err = Object.assign(new Error(`${new URL(url).host} ${r.status}`), { status: r.status });
      if (r.status < 500) break; // 429 va 403 darrov qayta so'ralsa foydasi yo'q
    } catch (e) { err = Object.assign(new Error(`${new URL(url).host}: ${e.name === 'TimeoutError' ? 'javob kechikdi' : e.message}`), { status: 0 }); }
  }
  throw err;
};

const getText = async (url) => {
  const r = await fetch(url, { headers: { ...UA, ...authHeaders(url), Accept: 'application/x-chess-pgn, text/plain' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`${new URL(url).host} ${r.status}`), { status: r.status });
  return r.text();
};

// Havola (https bilan yoki usiz), @ yoki bo'sh joy bilan yozilsa ham nikning o'zi olinadi
const cleanName = (s) => String(s || '').trim()
  .replace(/^https?:\/\//i, '')
  .replace(/^(www\.|m\.)?(lichess\.org\/@|chess\.com\/(?:[a-z]{2}\/)?(?:member|profile))\//i, '')
  .replace(/^@/, '').replace(/[/?#\s].*$/, '');
const validName = (s) => /^[A-Za-z0-9_-]{2,30}$/.test(s);

const PERFS = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Klassik', correspondence: 'Kunlik', puzzle: 'Masalalar' };

const lichess = async (user) => {
  const u = await getJson(`https://lichess.org/api/user/${encodeURIComponent(user)}`);
  if (!u || u.disabled || u.closed) return null;
  const perfs = Object.entries(PERFS)
    .filter(([k]) => u.perfs?.[k]?.games || (k === 'puzzle' && u.perfs?.puzzle))
    .map(([k, name]) => ({ key: k, name, rating: u.perfs[k].rating, games: u.perfs[k].games, prov: !!u.perfs[k].prov }));
  return {
    site: 'lichess', username: u.username, title: u.title || null,
    url: `https://lichess.org/@/${encodeURIComponent(u.username)}`,
    createdAt: u.createdAt || null, seenAt: u.seenAt || null,
    games: { all: u.count?.all || 0, win: u.count?.win || 0, loss: u.count?.loss || 0, draw: u.count?.draw || 0 },
    perfs
  };
};

const CC = { chess_rapid: 'Rapid', chess_blitz: 'Blitz', chess_bullet: 'Bullet', chess_daily: 'Kunlik' };

const chesscom = async (user) => {
  const name = user.toLowerCase();
  // Chess.com bir vaqtda kelgan so'rovlarni rad etishi mumkin (429), shuning uchun ketma-ket so'raymiz
  const p = await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(name)}`);
  if (!p) return null;
  const st = await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(name)}/stats`).catch(() => null);
  const games = { all: 0, win: 0, loss: 0, draw: 0 };
  const perfs = [];
  for (const [k, label] of Object.entries(CC)) {
    const s = st?.[k];
    if (!s?.last) continue;
    const rec = s.record || {};
    games.win += rec.win || 0; games.loss += rec.loss || 0; games.draw += rec.draw || 0;
    perfs.push({ key: k, name: label, rating: s.last.rating, best: s.best?.rating || null,
      games: (rec.win || 0) + (rec.loss || 0) + (rec.draw || 0) });
  }
  games.all = games.win + games.loss + games.draw;
  if (st?.tactics?.highest?.rating) perfs.push({ key: 'tactics', name: 'Masalalar', rating: st.tactics.highest.rating, games: null });
  return {
    site: 'chesscom', username: p.username || user, title: p.title || null,
    url: p.url || `https://www.chess.com/member/${encodeURIComponent(name)}`,
    createdAt: p.joined ? p.joined * 1000 : null, seenAt: p.last_online ? p.last_online * 1000 : null,
    games, perfs
  };
};

const SITES = { lichess, chesscom };

const profile = async (site, user) => {
  const fn = SITES[site];
  const name = cleanName(user);
  if (!fn || !validName(name)) return null;
  const key = `${site}:${name.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = await fn(name);
  cache.set(key, { at: Date.now(), data });
  return data;
};

/**
 * Nik bormi? Qaytaradi: { username, profile } yoki null (bunday o'yinchi yo'q). Sayt umuman javob bermasa — xato.
 * To'liq profil berilmasa (429), Lichess'ning yengil holat so'rovi bilan tekshiriladi: ulash profilga bog'lanib qolmasin.
 */
const verify = async (site, user) => {
  const name = cleanName(user);
  if (!SITES[site] || !validName(name)) return null;
  try {
    const p = await profile(site, name);
    return p && { username: p.username, profile: p };
  } catch (e) {
    logger.warn(`${site} profili (${name}): ${e.message}`);
    if (site !== 'lichess') throw e;
    const list = await getJson(`https://lichess.org/api/users/status?ids=${encodeURIComponent(name.toLowerCase())}`);
    const u = (list || []).find((x) => String(x.id).toLowerCase() === name.toLowerCase());
    return u ? { username: u.name, profile: null } : null;
  }
};

// ---------------- Chess.com partiyalari (Maktabdagi tahlil ro'yxati) ----------------
// Chess.com oylik JSON ro'yxatini bir necha daqiqa (ba'zan undan ham ko'p) kechiktiradi, oylik PGN fayli esa partiya tugashi bilan yangilanadi.
// PGN matnidan JSON'dagi bilan bir xil shakldagi yozuvlar yasaymiz. PGN'da havola raqam emas, uuid bilan keladi.
const CC_END = [[/checkmate/i, 'checkmated'], [/on time/i, 'timeout'], [/resignation/i, 'resigned'], [/abandon/i, 'abandoned']];
const CC_DRAWN = [[/stalemate/i, 'stalemate'], [/repetition/i, 'repetition'], [/timeout vs/i, 'timevsinsufficient'], [/insufficient/i, 'insufficient'], [/50/, '50move']];
const ccFromPgn = (text) => String(text || '').split(/\r?\n\r?\n(?=\[Event )/).map((block) => {
  const pgn = block.trim(); const h = (k) => (pgn.match(new RegExp(`^\\[${k} "([^"]*)"\\]`, 'm')) || [])[1] || null;
  const end = Date.parse(`${String(h('EndDate')).replace(/\./g, '-')}T${h('EndTime')}Z`); const url = h('Link'); const res = h('Result');
  if (!url || !Number.isFinite(end) || !['1-0', '0-1', '1/2-1/2'].includes(res)) return null;
  const t = h('Termination') || ''; const find = (l, d) => (l.find(([re]) => re.test(t)) || [0, d])[1];
  const lost = find(CC_END, 'resigned'); const drawn = find(CC_DRAWN, 'agreed'); const tc = h('TimeControl') || '';
  const side = (win, k) => ({ username: h(k), rating: Number(h(`${k}Elo`)) || null, result: res === '1/2-1/2' ? drawn : res === win ? 'win' : lost });
  const base = parseInt(tc, 10); const inc = Number(tc.split('+')[1]) || 0; const est = base + 40 * inc;
  return { url, uuid: url.split('/').pop(), pgn, rules: h('Variant') && !/^standard$/i.test(h('Variant')) ? 'variant' : 'chess', rated: null, end_time: end / 1000, time_control: tc,
    time_class: /\//.test(tc) ? 'daily' : est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid', white: side('1-0', 'White'), black: side('0-1', 'Black') };
}).filter(Boolean);
// JSON va PGN'dagi yozuvlarni birlashtirish: bir partiya bir marta, JSON'dagisi ustun
const ccMerge = (json, fromPgn) => { const have = new Set(json.flatMap((g) => [g.uuid, `${g.end_time}|${String(g.white?.username).toLowerCase()}`])); return [...json, ...fromPgn.filter((g) => !have.has(g.uuid) && !have.has(`${g.end_time}|${String(g.white?.username).toLowerCase()}`))].sort((a, b) => (a.end_time || 0) - (b.end_time || 0)); };

const ccGameId = (g) => { const m = /\/game\/(live|daily)\/([\w-]+)/.exec(g?.url || ''); return m ? `${m[1]}-${m[2]}` : null; };
const ccCache = new Map(); // nik -> { at, list }
// Oxirgi partiyalar, yangisidan eskisiga: oy fayllari ketma-ket olinadi, ko'pi bilan oxirgi 3 ta faol oy
const chesscomGames = async (user, limit = 20) => {
  const name = cleanName(user).toLowerCase(); if (!validName(name)) return [];
  const hit = ccCache.get(name); if (hit && Date.now() - hit.at < 60 * 1000) return hit.list;
  const ar = await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(name)}/games/archives`);
  const list = []; let first = true;
  for (const u of (ar?.archives || []).slice(-3).reverse()) {
    if (!/^https?:\/\/api\.chess\.com\/pub\/player\//.test(u)) continue;
    const url = u.replace(/^http:/, 'https:');
    let { games = [] } = (await getJson(url)) || {};
    if (first) { first = false; games = ccMerge(games, ccFromPgn(await getText(`${url}/pgn`).catch(() => ''))); }
    list.push(...games.filter((g) => g.pgn && g.rules === 'chess' && ccGameId(g)).reverse());
    if (list.length >= limit) break;
  }
  if (ccCache.size > 200) ccCache.clear();
  ccCache.set(name, { at: Date.now(), list: list.slice(0, limit) });
  return list.slice(0, limit);
};
const CC_DRAW = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const ccRow = (g, user) => {
  const white = String(g.white?.username).toLowerCase() === String(user).toLowerCase(); const mine = white ? g.white : g.black; const opp = white ? g.black : g.white;
  const [b, i] = String(g.time_control || '').split('+').map(Number);
  return { source: 'chesscom', id: ccGameId(g), at: g.end_time ? new Date(g.end_time * 1000).toISOString() : null, color: white ? 'oq' : 'qora', opponent: opp?.username || '?',
    result: mine?.result === 'win' ? "g'alaba" : CC_DRAW.includes(mine?.result) ? 'durang' : "mag'lubiyat", speed: Number.isFinite(b) ? `${Math.round(b / 60 * 10) / 10}+${i || 0}` : g.time_class || null };
};
// Telefon yuborgan yozuvda faqat PGN bo'lishi mumkin: vaqt nazorati va tugagan payti sarlavhadan olinadi
const ccHead = (pgn, k) => (String(pgn || '').match(new RegExp(`^\\[${k} "([^"]*)"\\]`, 'm')) || [])[1] || '';
const ccEnd = (pgn) => Date.parse(`${ccHead(pgn, 'EndDate').replace(/\./g, '-')}T${ccHead(pgn, 'EndTime')}Z`) || null;
const ccTc = (g) => { const m = /^(\d+)(?:\+(\d+))?$/.exec(g.time_control || ccHead(g.pgn, 'TimeControl')); return m ? `${Math.round(m[1] / 60 * 10) / 10}+${m[2] || 0}` : null; };
// Tahlil sahifasi uchun partiya. g — Chess.com javobidagi yozuv
const ccReview = (g, user) => ({ id: ccGameId(g), pgn: g.pgn, white: { name: g.white?.username || '?', rating: g.white?.rating || null }, black: { name: g.black?.username || '?', rating: g.black?.rating || null },
  orientation: String(g.black?.username).toLowerCase() === String(user).toLowerCase() ? 'black' : 'white', opening: null, speed: g.time_class || null, tc: ccTc(g), site: 'Chess.com', at: g.end_time ? g.end_time * 1000 : ccEnd(g.pgn), url: g.url });

// Profildagi asosiy reyting (Lichess: rapid > blitz > classical > bullet)
const mainRating = (p) => {
  if (!p) return null;
  for (const k of ['rapid', 'chess_rapid', 'blitz', 'chess_blitz', 'classical', 'bullet', 'chess_bullet']) {
    const x = p.perfs.find((q) => q.key === k);
    if (x) return x.rating;
  }
  return null;
};

module.exports = { ccFromPgn, ccMerge, chesscomGames, ccGameId, ccRow, ccReview, profile, verify, authHeaders, cleanName, validName, mainRating };
