/**
 * Ochiq sayt: bosh sahifa (Google uchun), robots.txt va sitemap.xml.
 * Google Search Console tasdiq kodi Render'dagi GOOGLE_SITE_VERIFICATION
 * o'zgaruvchisidan olinadi: kodni o'zgartirmasdan qo'shsa bo'ladi.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');

const course = require('../site/course');
const logger = require('../utils/logger');

const router = express.Router();
const FILE = path.join(__dirname, '..', '..', 'public', 'home', 'index.html');
const PUBLIC_PAGES = ['/', ...Object.values(course.PATHS), '/yangilanishlar'];
// Sahifa matni oxirgi marta o'zgargan kun (Google sitemap'dagi lastmod'ga qaraydi). Matn o'zgarsa, sanani ham yangilang
const LASTMOD = { '/': '2026-12-27', '/yangilanishlar': require('../site/updates').UPDATES[0].date };
const COURSE_LASTMOD = '2026-12-27';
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
      res.type('html').send(course.render(key, { site: esc(siteUrl(req)), verify: verifyTag(), mainBot: await mainBotName(), coach: coachUser(), playBot: cleanUser(process.env.PLAY_BOT_USERNAME || 'LivoChessPlay_bot') }));
    } catch (e) { next(e); }
  });
}

// AI yordamchilar (ChatGPT, Claude, Perplexity ...) uchun qisqa, aniq tavsif

// ---------- Kursga ariza: ustozning Telegram'iga (maktab boti orqali) yuboriladi ----------
const arizaHits = new Map();
const arizaLimit = (ip) => {
  const now = Date.now(); const list = (arizaHits.get(ip) || []).filter((t) => now - t < 3600000);
  list.push(now); arizaHits.set(ip, list);
  if (arizaHits.size > 2000) arizaHits.clear();
  return list.length <= 5;
};
const ARIZA_ERR = { uz: "Ism, yosh va telefon raqamini to'g'ri yozing.", ru: 'Проверьте имя, возраст и телефон.', en: 'Please check the name, age and phone number.', de: 'Bitte Name, Alter und Telefon prüfen.' };
router.post('/api/site/ariza', express.json({ limit: '10kb' }), async (req, res) => {
  const b = req.body || {};
  const lang = String(b.lang || 'uz-Latn'); const short = lang.startsWith('uz') ? 'uz' : (ARIZA_ERR[lang] ? lang : 'uz');
  if (b.website) return res.json({ success: true }); // bot-to'ldirgan forma
  const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const age = Number(String(b.age || '').trim());
  const phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 16);
  if (name.length < 2 || !(age >= 3 && age <= 99) || phone.replace(/\D/g, '').length < 9) return res.status(400).json({ success: false, message: ARIZA_ERR[short] });
  if (!arizaLimit(req.ip)) return res.status(429).json({ success: false, message: ARIZA_ERR[short] });
  const format = b.format === 'offline' ? 'Oflayn' : 'Onlayn';
  const row = { name, age, phone, format: format.toLowerCase(), lang: lang.slice(0, 8), page: String(b.page || '').slice(0, 60) };
  const { supabase } = require('../config/database');
  const ins = await supabase.from('course_applications').insert(row);
  if (ins.error && !['42P01', 'PGRST205'].includes(ins.error.code)) logger.warn(`Ariza bazaga yozilmadi: ${ins.error.message}`);
  try {
    const owner = await require('../services/staff').owner();
    const to = owner?.telegram_id;
    if (!to) throw new Error('ega Telegram ID yo\'q');
    const e = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    await require('../bot').bot.telegram.sendMessage(to,
      `📝 <b>Yangi ariza: kursga yozilish</b>\n\n👤 ${e(name)}\n🎂 ${age} yosh\n📞 ${e(phone)}\n🏫 ${format}\n🌐 ${e(row.lang)} sahifa\n\nTelefon qiling yoki Telegram'da yozing.`,
      { parse_mode: 'HTML' });
  } catch (err) {
    logger.error(`Ariza ustozga yuborilmadi: ${err.message}`);
    if (ins.error) return res.status(503).json({ success: false });
  }
  res.json({ success: true });
});

// ---------- Yangilanishlar ----------
router.get('/yangilanishlar', (req, res) => {
  res.type('html').send(require('../site/updates').render({ site: siteUrl(req) }));
});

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
    '- Course pages: Uzbek (Latin and Cyrillic), Russian, English, German.',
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

// Google Search Console egalikni tasdiqlash fayli (ega yuklagan, aynan shu matn)
router.get('/googlecc426f1cb5a89f29.html', (req, res) => {
  res.type('text/html').send('google-site-verification: googlecc426f1cb5a89f29.html');
});

router.get('/robots.txt', (req, res) => {
  const lines = ['User-agent: *', 'Allow: /$', 'Allow: /kurs', 'Allow: /ru/', 'Allow: /en/', 'Allow: /de/', 'Allow: /llms.txt', 'Allow: /yangilanishlar', 'Allow: /brand/', ...PRIVATE.map((p) => `Disallow: ${p}`), '', `Sitemap: ${siteUrl(req)}/sitemap.xml`, ''];
  res.type('text/plain').send(lines.join('\n'));
});

router.get('/sitemap.xml', (req, res) => {
  const site = esc(siteUrl(req));
  const alts = Object.entries(course.PATHS).map(([k, p]) => `<xhtml:link rel="alternate" hreflang="${k === 'uz-Latn' ? 'uz' : k}" href="${site}${p}"/>`).join('');
  const isCourse = new Set(Object.values(course.PATHS));
  const urls = PUBLIC_PAGES.map((p) => `  <url><loc>${site}${p}</loc>${isCourse.has(p) ? alts : ''}<lastmod>${LASTMOD[p] || COURSE_LASTMOD}</lastmod></url>`).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`);
});

module.exports = router;
module.exports._test = { verifyCode, cleanUser };
