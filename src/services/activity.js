const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const { verifyInitData } = require('../play/auth');

/**
 * Faol daqiqalar: foydalanuvchi ilovadan foydalangan har bir daqiqa
 * activity_minutes jadvaliga bitta qator bo'lib yoziladi.
 * "Necha soat faol" = qatorlar soni / 60.
 * Yozuvlar xotirada yig'iladi va daqiqasiga bir marta bazaga yuboriladi.
 */

const SOURCES = ['app', 'play', 'class', 'bot'];
const pending = new Map(); // "tg|minute|source" -> row

const minuteOf = (t = Date.now()) => new Date(Math.floor(t / 60000) * 60000).toISOString();

const touch = (telegramId, source = 'app', t = Date.now()) => {
  const id = Number(telegramId);
  if (!Number.isSafeInteger(id) || id <= 0 || !SOURCES.includes(source)) return;
  const minute = minuteOf(t);
  pending.set(`${id}|${minute}|${source}`, { telegram_id: id, minute, source });
};

const flush = async () => {
  if (!pending.size) return 0;
  const batch = [...pending.values()];
  pending.clear();
  const { error } = await supabase.from('activity_minutes').upsert(batch, { onConflict: 'telegram_id,minute,source', ignoreDuplicates: true });
  if (error) logger.warn(`Faollik yozilmadi: ${error.message}`);
  return batch.length;
};
setInterval(() => { flush().catch(() => {}); }, 60 * 1000).unref?.();

// Mini App so'rovlaridagi Telegram imzosini tekshirib, egasining daqiqasini belgilash.
// Bir xil imzoni qayta-qayta tekshirmaslik uchun natija qisqa vaqt eslab qolinadi.
const seen = new Map(); // initData -> { id, until }
const middleware = (source) => (req, res, next) => {
  try {
    const raw = req.get('X-Telegram-Init-Data');
    if (raw && raw.length < 4096) {
      let hit = seen.get(raw);
      if (!hit || hit.until < Date.now()) {
        const user = verifyInitData(raw);
        hit = { id: user?.id || null, until: Date.now() + 10 * 60 * 1000 };
        if (seen.size > 5000) seen.clear();
        seen.set(raw, hit);
      }
      if (hit.id) touch(hit.id, source);
    }
  } catch (_) { /* faollik yozuvi asosiy ishga xalaqit bermasin */ }
  next();
};

// Bitta odamning so'nggi kunlardagi faol daqiqalari: kunlar va soatlar bo'yicha
const minutesOf = async (telegramId, since) => {
  if (!telegramId) return [];
  const { data, error } = await supabase.from('activity_minutes').select('minute, source')
    .eq('telegram_id', telegramId).gte('minute', since).order('minute', { ascending: false }).limit(20000);
  if (error) { logger.warn(`Faollik o'qilmadi: ${error.message}`); return []; }
  return data || [];
};

module.exports = { touch, flush, middleware, minutesOf, minuteOf, _pending: pending };
