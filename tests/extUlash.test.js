// Botda Chess.com / Lichess ulash: /ulash menyusi, tugma, keyin nik yuborish.
const os = require('os');
const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-ext-ulash-${process.pid}`);
process.env.EXT_POLL = 'off';

jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: "yo'q" } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async (id) => (id === 1 ? { role: 'owner' } : null), list: async () => [] }));
jest.mock('../src/play/players', () => ({
  ensurePlayer: async (from) => ({ id: `p${from.id}`, telegram_id: from.id }),
  getPlayers: async () => new Map(), isPro: () => false, hasPro: () => false, isMax: () => false
}));

const T = require('../src/play/tahlil');
const X = require('../src/play/tahlil/external');

// Telegraf o'rniga: handlerlarni yig'ib, qo'lda chaqiramiz
const fakeBot = () => {
  const h = { commands: {}, hears: [], actions: [], text: [] };
  return {
    h,
    command: (names, fn) => [].concat(names).forEach((n) => { h.commands[n] = fn; }),
    hears: (t, fn) => h.hears.push([t, fn]),
    action: (re, fn) => h.actions.push([re, fn]),
    on: (ev, fn) => { if (ev === 'text') h.text.push(fn); }
  };
};
const ctxFor = (id, text, cb) => {
  const out = [];
  return {
    out, from: { id }, chat: { type: 'private' }, message: text != null ? { text } : undefined,
    callbackQuery: cb ? { data: cb } : undefined,
    reply: async (t, o) => { out.push({ t, o }); return {}; }, sendChatAction: async () => {}
  };
};
const safe = (fn) => fn;
const answer = async () => {};

let bot;
beforeAll(() => { bot = fakeBot(); T.registerBot(bot, { safe, answer, sendCard: async () => {} }); });

test('/ulash menyusi tugmalar bilan', async () => {
  const ctx = ctxFor(1, '/ulash');
  await bot.h.commands.ulash(ctx);
  expect(ctx.out[0].t).toMatch(/Chess\.com: ulanmagan/);
  const kb = ctx.out[0].o.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  expect(kb).toEqual(['xl:chesscom', 'xl:lichess']);
});

test('tugma → nik so\'raydi → nik yuborilsa ulaydi', async () => {
  const spy = jest.spyOn(X, 'link').mockImplementation(async (pid, site, u) => ({ ok: true, user: u }));
  const last = jest.spyOn(X, 'lastGame').mockResolvedValue(null);
  const [re, act] = bot.h.actions.find(([r]) => r.test('xl:chesscom'));
  const c1 = ctxFor(1, null, 'xl:chesscom'); c1.match = 'xl:chesscom'.match(re);
  await act(c1);
  expect(c1.out[0].t).toMatch(/nikingizni yuboring/);

  const c2 = ctxFor(1, 'Bekzod_Chess');
  let passed = false;
  await bot.h.text[0](c2, async () => { passed = true; });
  expect(passed).toBe(false);
  expect(spy).toHaveBeenCalledWith('p1', 'chesscom', 'Bekzod_Chess');
  expect(c2.out[0].t).toMatch(/ulandi: <b>Bekzod_Chess/);
  // Ulangan zahoti oxirgi partiyasi qidiriladi
  expect(last).toHaveBeenCalledWith('chesscom', 'Bekzod_Chess');
  expect(c2.out[1].t).toMatch(/partiya topilmadi/);

  // Ulangach oddiy matn botning boshqa qismiga o'tadi
  const c3 = ctxFor(1, 'salom');
  await bot.h.text[0](c3, async () => { passed = true; });
  expect(passed).toBe(true);
  spy.mockRestore(); last.mockRestore();
});

test('Max bo\'lmagan o\'yinchiga qulf xabari', async () => {
  const [re, act] = bot.h.actions.find(([r]) => r.test('xl:lichess'));
  const c = ctxFor(5, null, 'xl:lichess'); c.match = 'xl:lichess'.match(re);
  await act(c);
  expect(c.out[0].t).toMatch(/LIVO Max/);
});

test('ulangan hisob: "Oxirgi partiyam" tugmasi chiqadi va partiyani navbatga qo\'yadi', async () => {
  const store = require('../src/play/tahlil/store');
  store.setMeta('ext', 'p1', { lichess: { user: 'Ali', since: 1 } });
  const ctx = ctxFor(1, '/ulash');
  await bot.h.commands.ulash(ctx);
  expect(ctx.out[0].o.reply_markup.inline_keyboard.flat().map((b) => b.callback_data)).toEqual(['xg:lichess', 'xl:chesscom', 'xu:lichess']);
  const last = jest.spyOn(X, 'lastGame').mockResolvedValue({ source: 'lichess', extId: 'abcd1234', moves: [], me: 'w', at: 5 });
  const [re, act] = bot.h.actions.find(([r]) => r.test('xg:lichess'));
  const c = ctxFor(1, null, 'xg:lichess'); c.match = 'xg:lichess'.match(re);
  await act(c);
  expect(last).toHaveBeenCalledWith('lichess', 'Ali');
  expect(c.out[0].t).toMatch(/oxirgi partiyangizni tahlil qilyapman/);
  last.mockRestore();
});
