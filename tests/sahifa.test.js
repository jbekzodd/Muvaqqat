const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const sahifa = require('../src/site/sahifa');

const PUB = path.join(__dirname, '..', 'public');
let srv; let base;
beforeAll((done) => {
  const app = express(); app.use(sahifa.router); app.use((q, r) => r.status(404).end('yoq'));
  srv = http.createServer(app).listen(0, () => { base = `http://127.0.0.1:${srv.address().port}`; done(); });
});
afterAll((done) => { srv.closeAllConnections?.(); srv.close(done); });
const get = (u, o) => fetch(base + u, { redirect: 'manual', ...o });

const PAGES = ['/play/', '/app/', '/app/bet.html', '/class/', '/review/', '/board/', '/admin/'];

test("sahifalarda tashqi saytdan majburiy yuklanadigan fayl yo'q", async () => {
  for (const p of PAGES) {
    const h = await (await get(p)).text();
    expect(h).not.toMatch(/fonts\.googleapis|telegram\.org\/js|chessground@|chess\.js@/);
  }
});

test("har fayl manzili to'g'ri belgi bilan va bir yil saqlanadi, sahifaning o'zi har safar tekshiriladi", async () => {
  for (const p of PAGES) {
    const r = await get(p); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toMatch(/no-cache/);
    const h = await r.text();
    const urls = [...new Set([...h.matchAll(/["'](\/[\w./-]+\.(?:js|css|webp|png)\?v=[0-9a-f]{10})["']/g)].map((m) => m[1]))];
    expect(urls.length).toBeGreaterThan(2);
    for (const u of urls) { const f = await get(u); expect([u, f.status]).toEqual([u, 200]); expect(f.headers.get('cache-control')).toMatch(/immutable/); await f.arrayBuffer(); }
  }
});

test("bir modul ikki xil manzil bilan ikki marta yuklanmaydi", async () => {
  for (const p of PAGES) {
    const h = await (await get(p)).text();
    const pre = [...h.matchAll(/modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
    for (const u of pre) {
      const bare = u.split('?')[0];
      const used = [...h.matchAll(/\bfrom ['"]([^'"]+)['"]/g)].map((m) => m[1]).filter((x) => x.split('?')[0] === bare);
      for (const x of used) expect(x).toBe(u);
      // Sahifaning o'zi olmaydigan fayl boshqa modul ichida qanday yozilgan bo'lsa, shunday turadi
      if (!used.length) { const d = await (await get('/play/doska.js?v=' + sahifa.hashOf('/play/doska.js'))).text(); expect(d).toContain(`'${bare}'`); }
    }
  }
});

test('eskirgan belgi bir yilga saqlanmaydi', async () => {
  const r = await get('/play/doska.js?v=1'); expect(r.status).toBe(404); // keyingi (oddiy) yo'lga o'tadi
  expect((await get('/lib/../../package.json?v=1')).status).toBe(404);
  expect(sahifa.hashOf('/../package.json')).toBeNull();
});

test("Telegram kutubxonasi: olinmagan bo'lsa Telegram'ning o'ziga yo'naltiriladi, olingach o'zimizdan", async () => {
  const real = global.fetch;
  global.fetch = (u, o) => (String(u).startsWith('https://telegram.org') ? Promise.reject(new Error('yopiq')) : real(u, o));
  try {
    const a = await get('/tg/telegram-web-app.js'); expect(a.status).toBe(302); expect(a.headers.get('location')).toBe('https://telegram.org/js/telegram-web-app.js'); expect(a.headers.get('cache-control')).toBe('no-store');
    sahifa.setTg('/* WebApp */');
    const b = await get('/tg/telegram-web-app.js'); expect(b.status).toBe(200); expect(await b.text()).toBe('/* WebApp */');
  } finally { global.fetch = real; }
});

test('sahifalar ishlatadigan rasm va shriftlar joyida', () => {
  const css = fs.readFileSync(path.join(PUB, 'lib', 'shrift-1.css'), 'utf8');
  for (const m of css.matchAll(/url\(([^)]+)\)/g)) expect(fs.existsSync(path.join(PUB, m[1]))).toBe(true);
});
