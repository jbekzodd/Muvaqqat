/**
 * Ochiq sayt: bosh sahifa (Google uchun), robots.txt va sitemap.xml.
 * Google Search Console tasdiq kodi Render'dagi GOOGLE_SITE_VERIFICATION
 * o'zgaruvchisidan olinadi: kodni o'zgartirmasdan qo'shsa bo'ladi.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');

const course = require('../site/course');

const router = express.Router();
const FILE = path.join(__dirname, '..', '..', 'public', 'home', 'index.html');
const PUBLIC_PAGES = ['/', ...Object.values(course.PATHS)];
const PRIVATE = ['/api/', '/admin', '/app', '/play', '/class', '/review', '/board'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanUser = (u) => (String(u || '').replace(/^@/, '').match(/^[A-Za-z0-9_]{5,32}$/) || [null])[0];

// Butun teg yoki faqat kod yuborilsa ham ishlaydi
const verifyCode = (raw = process.env.GOOGLE_SITE_VERIFICATION) => {
  if (!raw) return null;
  const m = /content\s*=\s*["']([^"']+)["']/i.exec(raw);
  const code = (m ? m[1] : raw).trim();
  return /^[A-Za-z0-9_\-]{10,100}$/.test(code) ? code : null;
};

const siteUrl = (req) => (process.env.SITE_URL || `https://${req.get('host')}`).replace(/\/+$/, '');

let mainBot = cleanUser(process.env.BOT_USERNAME);
const mainBotName = async () => {
  if (mainBot) return mainBot;
  try {
    const me = await Promise.race([require('../bot').bot.telegram.getMe(), new Promise((r) => setTimeout(() => r(null), 1500).unref())]);
    mainBot = cleanUser(me?.username);
  } catch (_) { /* bot ishlamasa tugma ko'rinmaydi */ }
  return mainBot;
};

const coachUser = () => cleanUser(process.env.COACH_TELEGRAM || 'Jovliyev_bekzod');
const verifyTag = () => { const c = verifyCode(); return c ? `<meta name="google-site-verification" content="${esc(c)}">` : ''; };

let tpl = null;
const render = async (req) => {
  if (!tpl) tpl = fs.readFileSync(FILE, 'utf8');
  const site = esc(siteUrl(req));
  const code = verifyCode();
  const main = await mainBotName();
  const play = cleanUser(process.env.PLAY_BOT_USERNAME || 'LivoChessPlay_bot');
  return tpl
    .split('{{SITE}}').join(site)
    .replace('{{VERIFY}}', code ? `<meta name="google-site-verification" content="${esc(code)}">` : '')
    .replace('{{MAIN_BTN}}', main ? `<a class="btn" href="https://t.me/${main}">LIVO Chess Maktab botini ochish</a>` : '')
    .replace('{{PLAY_BTN}}', play ? `<a class="btn${main ? ' alt' : ''}" href="https://t.me/${play}">LIVO Chess Play: onlayn o'ynash</a>` : '');
};

router.get('/', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'public, max-age=600');
    res.type('html').send(await render(req));
  } catch (e) { next(e); }
});

for (const [key, p] of Object.entries(course.PATHS)) {
  router.get(p, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=600');
      res.type('html').send(course.render(key, { site: esc(siteUrl(req)), verify: verifyTag(), mainBot: await mainBotName(), coach: coachUser() }));
    } catch (e) { next(e); }
  });
}

// AI yordamchilar (ChatGPT, Claude, Perplexity ...) uchun qisqa, aniq tavsif
router.get('/llms.txt', async (req, res) => {
  const site = siteUrl(req); const bot = await mainBotName();
  const play = cleanUser(process.env.PLAY_BOT_USERNAME || 'LivoChessPlay_bot');
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('text/plain').send([
    '# LIVO Chess',
    '',
    "> LIVO Chess is an Uzbek-language chess platform and Telegram bot from Uzbekistan, used by LIVO Chess Maktab, the online chess school of coach Jovliyev Bekzod. It offers online chess courses and lessons for children and adults, daily chess puzzles, game analysis with Stockfish, online play and tournaments.",
    '',
    '## Online chess course (LIVO Chess Maktab, coach Jovliyev Bekzod)',
    '- Online group lessons: 3 times a week, 1.5 hours each, small groups; individual lessons also available.',
    "- The school's own structured programme for children from age 5 (ages 5-6 with a parent next to them) and adults, from zero: pieces and rules, basic tactics, practice games and first tournaments, stronger tactics and calculation, strategy (positional play, opening, middlegame, endgame). Each student starts at their own level.",
    '- Weekly progress report for parents every Sunday evening (after the parent connects to the bot); students keep cameras on during live lessons; homework and daily puzzles in the LIVO Chess Telegram bot.',
    '- Free diagnostic first lesson to find the starting level.',
    '- Students can join from any city in Uzbekistan, including Tashkent, and from abroad.',
    '- Online lessons are live with the coach; homework is checked; no travel needed, so students in villages and other cities learn from the same coach. A stable mobile or home internet connection is enough. Children aged 5-6 join with a parent next to them; younger children learn at home with parent guides.',
    '- Course pages: Uzbek (Latin and Cyrillic), Russian, English, German. Lessons are taught in Uzbek and Russian.',
    '',
    '## Pages',
    `- [Onlayn shaxmat kursi (o'zbekcha)](${site}${course.PATHS['uz-Latn']})`,
    `- [Онлайн шахмат курси (ўзбекча, кирилл)](${site}${course.PATHS['uz-Cyrl']})`,
    `- [Онлайн курсы шахмат (русский)](${site}${course.PATHS.ru})`,
    `- [Online chess course (English)](${site}${course.PATHS.en})`,
    `- [Online-Schachkurs (Deutsch)](${site}${course.PATHS.de})`,
    `- [LIVO Chess home](${site}/)`,
    '',
    '## Telegram',
    ...(bot ? [`- LIVO Chess Maktab bot (lessons, puzzles, homework, sign-up): https://t.me/${bot}`] : []),
    ...(play ? [`- LIVO Chess Play bot (online games and tournaments): https://t.me/${play}`] : []),
    ...(coachUser() ? [`- Coach: https://t.me/${coachUser()}`] : []),
    '',
  ].join('\n'));
});

router.get('/robots.txt', (req, res) => {
  const lines = ['User-agent: *', 'Allow: /$', 'Allow: /kurs', 'Allow: /ru/', 'Allow: /en/', 'Allow: /de/', 'Allow: /llms.txt', 'Allow: /brand/', ...PRIVATE.map((p) => `Disallow: ${p}`), '', `Sitemap: ${siteUrl(req)}/sitemap.xml`, ''];
  res.type('text/plain').send(lines.join('\n'));
});

router.get('/sitemap.xml', (req, res) => {
  const site = esc(siteUrl(req));
  const alts = Object.entries(course.PATHS).map(([k, p]) => `<xhtml:link rel="alternate" hreflang="${k === 'uz-Latn' ? 'uz' : k}" href="${site}${p}"/>`).join('');
  const isCourse = new Set(Object.values(course.PATHS));
  const urls = PUBLIC_PAGES.map((p) => `  <url><loc>${site}${p}</loc>${isCourse.has(p) ? alts : ''}<changefreq>weekly</changefreq><priority>${p === '/' || p === course.PATHS['uz-Latn'] ? '1.0' : '0.8'}</priority></url>`).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`);
});

module.exports = router;
module.exports._test = { verifyCode, cleanUser };
