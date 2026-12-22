const logger = require('../utils/logger');
const games = require('./games');

/**
 * O'yindan chiqib ketish ("Raqib qaytishi kutilmoqda").
 *
 * Odam–odam o'yinida o'yinchi internetdan uzilsa, o'yin oynasini yopsa yoki ilovani yashirsa,
 * WAIT_MS (25 s) kutiladi. Qaytmasa:
 *   - o'yin boshlangan bo'lsa (ikkala tomon yurgan) — raqib yutadi (sabab: 'abandon');
 *   - boshlanmagan bo'lsa — o'yin bekor qilinadi;
 *   - ikkalasi ham chiqib ketgan bo'lsa — bekor qilinadi.
 * Ketma-ket STREAK marta chiqib ketgan o'yinchi PAUSE_MS (10 daqiqa) yangi odam bilan o'yin boshlay olmaydi.
 * Bot bilan o'yinda bu qoida yo'q (bot kutadi).
 */

const WAIT_MS = Number(process.env.ABANDON_WAIT_MS) || 25000;
const STREAK = Number(process.env.ABANDON_STREAK) || 4;
const PAUSE_MS = Number(process.env.ABANDON_PAUSE_MS) || 10 * 60 * 1000;

const side = (c) => (c === 'white' || c === 'w' ? 'white' : 'black');
const other = (c) => (c === 'white' ? 'black' : 'white');

// O'yinchi bo'yicha: { streak, pauseUntil } — tahlil omborining JSON faylida saqlanadi
const store = () => require('./tahlil/store');
const rec = (playerId) => store().meta('abandon', playerId) || { streak: 0, pauseUntil: 0 };
const save = (playerId, r) => store().setMeta('abandon', playerId, r);

// "Boshlash" bosqichi (g.ready) o'z taymeri bilan bekor bo'ladi — u yerda bu qoida ishlamaydi
const applies = (g) => !!g && g.status === 'active' && !g.vsBot && !!g.whiteId && !!g.blackId && !g.ready;

/**
 * why: 'offline' (uzildi / o'yin oynasini yopdi) | 'hidden' (ilova yashirildi)
 */
const away = (g, color, why = 'offline', now = Date.now()) => {
  if (!applies(g) || !color) return;
  color = side(color);
  g.away = g.away || {};
  const a = g.away[color] || (g.away[color] = { why: new Set(), since: now, until: now + WAIT_MS, timer: null });
  a.why.add(why);
  if (!a.timer) {
    a.since = now; a.until = now + WAIT_MS;
    a.timer = setTimeout(() => expire(g, color).catch((e) => logger.warn(`Chiqib ketish: ${e.message}`)), WAIT_MS);
    a.timer.unref?.();
    games.events.emit('update', g);
  }
};

const back = (g, color, why = null) => {
  const a = g?.away?.[side(color)];
  if (!a) return;
  if (why) a.why.delete(why); else a.why.clear();
  if (a.why.size) return;
  clearTimeout(a.timer);
  delete g.away[side(color)];
  games.events.emit('update', g);
};

const clear = (g) => {
  for (const c of ['white', 'black']) clearTimeout(g?.away?.[c]?.timer);
  if (g) g.away = null;
};

const expire = async (g, color) => {
  const a = g.away?.[color];
  if (!a || g.status !== 'active') return;
  const loserId = color === 'white' ? g.whiteId : g.blackId;
  const bothAway = !!g.away?.[other(color)];
  clear(g);
  if (g.moves.length < 2 || bothAway) {
    await games.abort(g, 'abandon');
  } else {
    await games.finish(g, color === 'white' ? '0-1' : '1-0', 'abandon');
  }
  note(loserId, true);
  if (bothAway) note(color === 'white' ? g.blackId : g.whiteId, true);
};

// Natija: chiqib ketgan bo'lsa ketma-ketlik oshadi, oddiy tugagan o'yin uni nolga tushiradi
const note = (playerId, abandoned, now = Date.now()) => {
  if (!playerId) return null;
  const r = rec(playerId);
  if (abandoned) {
    r.streak = (r.streak || 0) + 1;
    if (r.streak >= STREAK) { r.pauseUntil = now + PAUSE_MS; r.streak = 0; logger.info(`⏸ ${playerId}: ketma-ket ${STREAK} marta chiqib ketdi — ${PAUSE_MS / 60000} daqiqa pauza`); }
  } else r.streak = 0;
  save(playerId, r);
  return r;
};

const pausedUntil = (playerId, now = Date.now()) => { const r = rec(playerId); return r.pauseUntil > now ? r.pauseUntil : 0; };

// Mijozga: kim chiqib ketgan va qaytishiga necha ms qoldi (soatlar farqi ta'sir qilmasin)
const view = (g, now = Date.now()) => {
  if (!g?.away) return null;
  const out = {};
  for (const c of ['white', 'black']) if (g.away[c]) out[c] = Math.max(0, g.away[c].until - now);
  return Object.keys(out).length ? out : null;
};

const init = () => {
  games.events.on('finished', (g) => {
    clear(g);
    if (g.reason === 'abandon' || g.vsBot) return;
    // Oddiy yakunlangan o'yin — ikkalasining ketma-ketligi nolga
    for (const id of [g.whiteId, g.blackId]) if (id && rec(id).streak) note(id, false);
  });
};

module.exports = { away, back, clear, expire, note, pausedUntil, view, init, WAIT_MS, STREAK, PAUSE_MS };
