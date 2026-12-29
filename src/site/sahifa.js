/**
 * Sahifalarni tez berish.
 *
 * 1) Ilova sahifalaridagi (app, play, class, review, board, admin) o'z fayllarimiz manziliga ichidagisidan olingan
 *    belgi (?v=...) qo'yiladi. Fayl o'zgarsa belgi ham o'zgaradi, shuning uchun brauzer uni bir yil saqlayveradi
 *    va ikkinchi ochishda serverdan qayta so'ramaydi. Belgi qo'lda yozilgan yoki eskirgan bo'lsa, odatdagidek tekshiriladi.
 * 2) telegram-web-app.js Telegram saytidan server orqali olinib, o'zimizdan beriladi (har 12 soatda yangilanadi).
 *    Olib bo'lmasa, brauzer uni to'g'ridan-to'g'ri Telegram'dan oladi.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const logger = require('../utils/logger');

const PUB = path.join(__dirname, '..', '..', 'public');
const PAGES = ['app', 'play', 'class', 'review', 'board', 'admin'];
const YEAR = 'public, max-age=31536000, immutable';
const CHECK = 'no-cache, must-revalidate';

const read = new Map(); // fayl -> { m, hash }
const stat = (file) => { try { const s = fs.statSync(file); return s.isFile() ? s : null; } catch (_) { return null; } };
const inPub = (url) => {
  const file = path.join(PUB, path.normalize(decodeURIComponent(url.split('?')[0])));
  return file.startsWith(PUB + path.sep) ? file : null;
};
const hashOf = (url) => {
  let file; try { file = inPub(url); } catch (_) { return null; }
  const s = file && stat(file); if (!s) return null;
  const old = read.get(file); const m = s.mtimeMs + ':' + s.size;
  if (old && old.m === m) return old.hash;
  const hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
  read.set(file, { m, hash });
  return hash;
};

const EXT = '\\.(?:js|css|png|webp|svg|jpg)';
const TAG = new RegExp(`((?:src|href)=")(/[\\w./-]+${EXT})(?:\\?v=[\\w.-]+)?(")`, 'g');
const MOD = new RegExp(`(\\bfrom |\\bimport\\()(['"])(/[\\w./-]+\\.js)(?:\\?v=[\\w.-]+)?\\2`, 'g');
const stamp = (html) => html
  .replace(TAG, (all, a, url, z) => { const h = hashOf(url); return h ? `${a}${url}?v=${h}${z}` : all; })
  .replace(MOD, (all, a, q, url) => { const h = hashOf(url); return h ? `${a}${q}${url}?v=${h}${q}` : all; });

const built = new Map(); // fayl -> { m, at, html }
const page = (file) => {
  const s = stat(file); if (!s) return null;
  const m = s.mtimeMs + ':' + s.size; const old = built.get(file);
  // Ishlab turgan serverda fayllar o'zgarmaydi; sinovda boshqa fayl o'zgargan bo'lishi mumkin
  if (old && old.m === m && process.env.NODE_ENV === 'production') return old.html;
  const html = stamp(fs.readFileSync(file, 'utf8'));
  built.set(file, { m, html });
  return html;
};

const router = express.Router();

router.get(PAGES.flatMap((p) => [`/${p}/`, `/${p}/:name.html`]), (req, res, next) => {
  const dir = req.path.split('/')[1];
  // "/app" (oxirida chiziqsiz) avvalgidek "/app/" ga o'tadi
  if (req.path === `/${dir}`) return next();
  const name = req.params.name || 'index';
  if (!/^[\w-]+$/.test(name)) return next();
  const html = page(path.join(PUB, dir, `${name}.html`));
  if (!html) return next();
  res.set('Cache-Control', CHECK).type('html').send(html);
});

// To'g'ri belgi bilan so'ralgan fayl o'zgarmaydi: bir yil saqlansin
router.use((req, res, next) => {
  const v = req.query.v;
  if (typeof v === 'string' && req.method === 'GET' && /\.\w+$/.test(req.path) && !req.path.startsWith('/api/') && hashOf(req.path) === v) {
    const file = inPub(req.path);
    return res.sendFile(file, { cacheControl: false, headers: { 'Cache-Control': YEAR } });
  }
  next();
});

// Kutubxona va shriftlar: nomida versiyasi bor, o'zgarmaydi
router.use('/lib', express.static(path.join(PUB, 'lib'), { setHeaders: (res) => res.setHeader('Cache-Control', YEAR) }));

// ---------------- Telegram kutubxonasi ----------------
const TG_URL = 'https://telegram.org/js/telegram-web-app.js';
const TTL = 12 * 3600e3;
let tg = { body: null, at: 0, busy: null };
const loadTg = () => {
  if (tg.busy) return tg.busy;
  tg.busy = (async () => {
    try {
      const r = await fetch(TG_URL, { signal: AbortSignal.timeout(8000) });
      const body = r.ok ? await r.text() : '';
      if (body.length > 20000 && body.includes('WebApp') && !/^\s*</.test(body)) tg.body = body;
      else logger.warn(`telegram-web-app.js kutilgandek kelmadi (${r.status}, ${body.length})`);
    } catch (e) { logger.warn(`telegram-web-app.js: ${e.message}`); }
    tg.at = Date.now(); tg.busy = null;
  })();
  return tg.busy;
};
router.get('/tg/telegram-web-app.js', (req, res) => {
  if (Date.now() - tg.at > (tg.body ? TTL : 60e3)) loadTg();
  if (!tg.body) return res.set('Cache-Control', 'no-store').redirect(302, TG_URL);
  res.set('Cache-Control', 'public, max-age=86400').type('application/javascript').send(tg.body);
});

module.exports = { router, stamp, hashOf, loadTg, setTg: (body) => { tg = { body, at: Date.now(), busy: null }; } };
