/**
 * Lichess va Chess.com ochiq profillari — LIVO profilida ko'rsatish uchun.
 * Ikkalasi ham ochiq (kalitsiz) API. Natija 10 daqiqa keshlanadi.
 */

const TTL = 10 * 60 * 1000;
const cache = new Map(); // `${site}:${user}` -> { at, data }

const UA = { 'User-Agent': 'LIVO-Chess/1.0', Accept: 'application/json' };

const getJson = async (url) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

const cleanName = (s) => String(s || '').trim()
  .replace(/^https?:\/\/(www\.)?(lichess\.org\/@|chess\.com\/member)\//i, '')
  .replace(/[/?#].*$/, '');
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
  const [p, st] = await Promise.all([
    getJson(`https://api.chess.com/pub/player/${encodeURIComponent(name)}`),
    getJson(`https://api.chess.com/pub/player/${encodeURIComponent(name)}/stats`).catch(() => null)
  ]);
  if (!p) return null;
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

// Profildagi asosiy reyting (Lichess: rapid > blitz > classical > bullet)
const mainRating = (p) => {
  if (!p) return null;
  for (const k of ['rapid', 'chess_rapid', 'blitz', 'chess_blitz', 'classical', 'bullet', 'chess_bullet']) {
    const x = p.perfs.find((q) => q.key === k);
    if (x) return x.rating;
  }
  return null;
};

module.exports = { profile, cleanName, validName, mainRating };
