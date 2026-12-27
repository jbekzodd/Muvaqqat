// O'yin kartasidan ochilganda Telegram'ning ulashish oynasi o'zi chiqib ketmasin (Android)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PUB = path.join(__dirname, '..', 'public');
const src = fs.readFileSync(path.join(PUB, 'brand', 'tg-oyna.js'), 'utf8');

const open = ({ hash = '', stored = null, proxy = true } = {}) => {
  const sent = [];
  const native = { postEvent: (n) => sent.push(n) };
  const window = proxy ? { TelegramWebviewProxy: native } : {};
  vm.runInNewContext(src, { window, location: { hash }, sessionStorage: { getItem: () => stored } });
  const say = (n) => window.TelegramWebviewProxy?.postEvent(n, '""');
  return { sent, say };
};

test("o'yin oynasida yuklanish xabarlari o'tmaydi, haqiqiy ulashish o'tadi", () => {
  const w = open({ hash: '#tgShareScoreUrl=tg%3A%2F%2Fx' });
  ['web_app_ready', 'web_app_expand', 'web_app_request_theme'].forEach(w.say);
  expect(w.sent).toEqual([]);
  w.say('share_game'); w.say('share_score');
  expect(w.sent).toEqual(['share_game', 'share_score']);
});

test("Mini App'da hamma xabar o'tadi: ochilganda ham, ichki sahifaga o'tganda ham", () => {
  for (const o of [{ hash: '#tgWebAppData=a&tgWebAppVersion=9.1' }, { stored: '{"tgWebAppVersion":"9.1"}' }]) {
    const w = open(o); w.say('web_app_ready'); expect(w.sent).toEqual(['web_app_ready']);
  }
});

test('oddiy brauzerda xato bermaydi', () => { expect(() => open({ proxy: false })).not.toThrow(); });

test("telegram-web-app.js bor har sahifada himoya undan oldin turadi", () => {
  const pages = fs.readdirSync(PUB, { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => [f, fs.readFileSync(path.join(PUB, f), 'utf8')]).filter(([, h]) => h.includes('telegram-web-app.js"'));
  expect(pages.length).toBeGreaterThanOrEqual(6);
  for (const [, h] of pages) { const a = h.indexOf('/brand/tg-oyna.js'); expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(h.indexOf('telegram-web-app.js"')); }
});
