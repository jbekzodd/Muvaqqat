/**
 * O'yinchi rasmlari: Telegram profil rasmi bot orqali olinadi va serverdan beriladi
 * (bot tokeni brauzerga chiqmaydi). Natija xotirada saqlanadi: rasm 6 soat, "rasm yo'q" 1 soat.
 * GET /api/play/ava/:playerId  ->  image/jpeg yoki 404
 */
const https = require('https');
const logger = require('../utils/logger');

const OK_TTL = 6 * 3600e3;
const NONE_TTL = 3600e3;
const MAX = 400;
const cache = new Map(); // tgId -> { at, buf | null }
const pending = new Map();

const remember = (k, v) => {
  cache.delete(k); cache.set(k, v);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
};

const download = (url) => new Promise((resolve, reject) => {
  https.get(url, { timeout: 8000 }, (res) => {
    if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
    const parts = []; let n = 0;
    res.on('data', (c) => { n += c.length; if (n > 600e3) { res.destroy(); reject(new Error('katta')); } else parts.push(c); });
    res.on('end', () => resolve(Buffer.concat(parts)));
  }).on('error', reject).on('timeout', function () { this.destroy(new Error('timeout')); });
});

// Eng kichik o'lchamdagi (>=160px) rasmni tanlaymiz: tez yuklanadi, avatar uchun yetarli
const pickSize = (sizes = []) => sizes.find((s) => s.width >= 160) || sizes[sizes.length - 1] || null;

const fetchPhoto = async (telegram, tgId) => {
  const r = await telegram.getUserProfilePhotos(tgId, 0, 1);
  const size = pickSize(r?.photos?.[0]);
  if (!size) return null;
  const link = await telegram.getFileLink(size.file_id);
  return download(String(link));
};

const photo = async (telegram, tgId, now = Date.now()) => {
  const k = String(tgId);
  const hit = cache.get(k);
  if (hit && now - hit.at < (hit.buf ? OK_TTL : NONE_TTL)) return hit.buf;
  if (pending.has(k)) return pending.get(k);
  const job = fetchPhoto(telegram, tgId)
    .catch((e) => { logger.debug?.(`Avatar ${k}: ${e.message}`); return null; })
    .then((buf) => { remember(k, { at: Date.now(), buf }); pending.delete(k); return buf; });
  pending.set(k, job);
  return job;
};

const handler = async (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[\w-]{1,64}$/.test(id)) return res.status(404).end();
  const telegram = require('./bot').playBot?.telegram;
  const p = await require('./players').getPlayer(id).catch(() => null);
  if (!p || p.is_bot) return res.status(404).end();
  const PR = require('./profil'); await PR.load([id]).catch(() => {}); // server qayta yongan bo'lsa xotira bo'sh turadi
  const own = PR.peek(id).rasm ? await PR.getRasm(id) : null; // o'zi yuklagan rasm
  if (!own && (!telegram || !p.telegram_id)) return res.status(404).end();
  const buf = own || await photo(telegram, p.telegram_id);
  if (!buf) { res.set('Cache-Control', 'public, max-age=3600'); return res.status(404).end(); }
  res.set('Cache-Control', 'public, max-age=21600');
  res.type('image/jpeg').send(buf);
};

module.exports = { photo, pickSize, handler, _cache: cache };
