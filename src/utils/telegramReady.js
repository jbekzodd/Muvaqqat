const logger = require('./logger');

/**
 * Ishga tushishda Telegram bir muddat javob bermasligi mumkin (27-dekabrda ikki marta bo'ldi). Shunda darrov o'chib qolmay,
 * birinchi so'rovni qayta-qayta yuboramiz: orasi 2 dan 15 soniyagacha, jami 8 daqiqagacha. Shu payt eski nusxa ishlab turadi.
 */
const telegramReady = async (telegram, who, { totalMs = 8 * 60000, stepMs = 2000, maxMs = 15000 } = {}) => {
  const until = Date.now() + totalMs;
  for (let i = 1; ; i += 1) {
    try { return await telegram.deleteWebhook({ drop_pending_updates: true }); } catch (e) {
      logger.warn(`${who}: Telegram javob bermadi (${i}): ${e.message}`);
      const wait = Math.max(Math.min(i * stepMs, maxMs), (e.parameters?.retry_after || e.response?.parameters?.retry_after || 0) * 1000);
      if (Date.now() + wait > until) throw e;
      await new Promise((r) => { setTimeout(r, wait); });
    }
  }
};
module.exports = { telegramReady };
