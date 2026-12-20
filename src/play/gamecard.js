const crypto = require('crypto');
const logger = require('../utils/logger');
const games = require('./games');
const { getPlayers } = require('./players');

/**
 * Telegram Game (BotFather /newgame) orqali kirish.
 * O'yin tugmasi bosilganda bot imzolangan havola beradi: /play/?gt=...
 * Sahifa shu belgini serverga yuboradi, server foydalanuvchini taniydi.
 * Reytingli o'yin tugagach, o'yinchining reytingi Telegram'dagi
 * "eng yaxshi natijalar" jadvaliga yoziladi (setGameScore).
 */

const SHORT_NAME = process.env.PLAY_GAME_SHORT_NAME || 'livochess';
const TTL = 12 * 3600; // belgi 12 soat amal qiladi

const secret = () => crypto.createHash('sha256')
  .update('livo-game:' + (process.env.PLAY_BOT_TOKEN || process.env.JWT_SECRET || ''))
  .digest();

const b64 = (buf) => Buffer.from(buf).toString('base64url');

const sign = (user, target) => {
  const body = b64(JSON.stringify({
    u: { id: user.id, first_name: user.first_name, last_name: user.last_name, username: user.username },
    t: target,
    e: Math.floor(Date.now() / 1000) + TTL
  }));
  const mac = b64(crypto.createHmac('sha256', secret()).update(body).digest());
  return `${body}.${mac}`;
};

const verify = (token) => {
  if (!token || typeof token !== 'string' || token.length > 2000) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = b64(crypto.createHmac('sha256', secret()).update(body).digest());
  if (want.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p?.u?.id || !p.e || p.e < Date.now() / 1000) return null;
    return p;
  } catch (_) {
    return null;
  }
};

// Telegram id -> o'yin xabari (natija shu xabardagi jadvalga yoziladi)
const targets = new Map();
let telegram = null;

const remember = (tgId, target) => {
  if (!target) return;
  targets.set(Number(tgId), target);
  if (targets.size > 5000) targets.delete(targets.keys().next().value);
};

const pushScore = async (player) => {
  const target = player && targets.get(Number(player.telegram_id));
  if (!telegram || !target) return;
  try {
    await telegram.callApi('setGameScore', { user_id: Number(player.telegram_id), score: Math.max(0, Math.round(player.rating)), force: true, ...target });
  } catch (e) {
    if (!/not modified/i.test(e.message)) logger.warn(`Telegram o'yin natijasi: ${e.message}`);
  }
};

const init = (tg) => {
  telegram = tg;
  games.events.on('finished', async (g) => {
    if (!g.rated || !g.whiteId || !g.blackId) return;
    try {
      const ps = await getPlayers([g.whiteId, g.blackId]);
      for (const p of ps.values()) await pushScore(p);
    } catch (e) {
      logger.warn(`Telegram o'yin natijasi: ${e.message}`);
    }
  });
};

// Tugma bosilganda: qaysi xabardan ochilganini eslab, havola beramiz
const targetOf = (cq) => (cq.inline_message_id
  ? { inline_message_id: cq.inline_message_id }
  : cq.message ? { chat_id: cq.message.chat.id, message_id: cq.message.message_id } : null);

module.exports = { SHORT_NAME, sign, verify, remember, init, targetOf, telegram: () => telegram };
