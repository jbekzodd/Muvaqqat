const { telegramReady } = require('../src/utils/telegramReady');
const tg = (fails) => { let n = 0; return { get n() { return n; }, deleteWebhook: async () => { n += 1; if (n <= fails) throw new Error('ETIMEDOUT'); return true; } }; };
test('Telegram kech javob bersa ham ishga tushadi', async () => { const t = tg(7); expect(await telegramReady(t, 'x', { stepMs: 1, totalMs: 2000 })).toBe(true); expect(t.n).toBe(8); });
test('umuman javob bermasa, muddat tugagach xato qaytadi', async () => { await expect(telegramReady(tg(1e9), 'x', { stepMs: 5, maxMs: 10, totalMs: 60 })).rejects.toThrow('ETIMEDOUT'); });
