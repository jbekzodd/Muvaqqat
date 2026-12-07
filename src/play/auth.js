const crypto = require('crypto');

/**
 * Telegram Mini App'dan kelgan initData'ni tekshiradi.
 * Imzo bot tokeni bilan qo'yiladi — ilova ikkala botdan ham ochilishi
 * mumkin, shuning uchun har bir token bilan sinab ko'ramiz.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */

const MAX_AGE = 7 * 24 * 3600; // soniya

const tokens = () => [process.env.PLAY_BOT_TOKEN, process.env.BOT_TOKEN].filter(Boolean);

const verifyInitData = (initData) => {
  if (!initData || typeof initData !== 'string') return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const ok = tokens().some((token) => {
    const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    const sign = crypto.createHmac('sha256', secret).update(check).digest('hex');
    return sign.length === hash.length && crypto.timingSafeEqual(Buffer.from(sign), Buffer.from(hash));
  });
  if (!ok) return null;

  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE) return null;

  try {
    const user = JSON.parse(params.get('user'));
    return user?.id ? user : null;
  } catch (_) {
    return null;
  }
};

// Kompyuterda sinash uchun: ?dev=Ali — faqat production bo'lmaganda
const devUser = (name) => {
  if (process.env.NODE_ENV === 'production' || !name) return null;
  const id = 9e9 + [...String(name)].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % 1e6;
  return { id, first_name: String(name).slice(0, 30) };
};

module.exports = { verifyInitData, devUser };
