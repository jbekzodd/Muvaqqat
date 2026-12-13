/**
 * Ochiq kurs sahifasi: /kurs (o'zbek lotin), /kurs/kirill (o'zbek kirill), /ru/kurs (rus).
 * Matn serverda HTML bo'lib chiqadi (Google va AI yordamchilar o'qishi uchun).
 * Faqat tasdiqlangan ma'lumotlar: narx, manzil, telefon yozilmagan.
 */
const { toCyrl } = require('./translit');

const PATHS = { 'uz-Latn': '/kurs', 'uz-Cyrl': '/kurs/kirill', ru: '/ru/kurs' };

const UZ = {
  lang: 'uz-Latn', htmlLang: 'uz', locale: 'uz_UZ',
  title: "Onlayn shaxmat kursi bolalar va kattalar uchun — LIVO Chess (BEKZODCHESS)",
  description: "O'zbekistonda onlayn shaxmat kursi va shaxmat darslari: bolalar va kattalar uchun tizimli dastur, kichik guruhlar, ota-onaga hisobot. Bepul diagnostika darsiga yoziling.",
  keywords: "onlayn shaxmat kursi, onlayn shaxmat darsi, shaxmat kurslari, shaxmat kursi Toshkent, bolalar uchun shaxmat, shaxmat to'garagi, shaxmat o'rganish, shahmat kursi, LIVO Chess, BEKZODCHESS",
  h1: "Onlayn shaxmat kursi — bolalar va kattalar uchun",
  lead: "LIVO Chess va BEKZODCHESS shaxmat maktabi: O'zbekistonning istalgan shahridan, Toshkentdan ham, onlayn shaxmat darslari. Farzandingiz tizimli dastur bo'yicha o'qiydi, siz esa natijani raqamlarda ko'rasiz.",
  cta: "Bepul diagnostika darsiga yozilish", cta2: "LIVO Chess botini ochish",
  sections: [
    ['Kurs kimlar uchun', [
      "Shaxmatni noldan boshlayotgan bolalar (7 yoshdan) va kattalar.",
      "Qoidalarni biladigan, lekin tizimli o'rganmagan o'quvchilar.",
      "Turnirlarga tayyorlanayotgan va reytingini oshirmoqchi bo'lgan o'yinchilar.",
      "Kichik yoshdagi bolalar bilan ham ishlaymiz: ular uchun ota-ona bilan birga ishlanadigan alohida daftar tayyorlanmoqda.",
    ]],
    ['Darslar qanday o\'tadi', [
      "Onlayn guruh darslari: haftasiga 3 kun, har dars 1 soat.",
      "Kichik guruhlar: har bir o'quvchiga e'tibor beriladi.",
      "Individual darslar ham bor.",
      "Narx bepul diagnostika darsidan keyin aytiladi.",
      "Darsdan keyin uy vazifasi va kundalik masalalar Telegram botda: LIVO Chess.",
      "Ota-onaga muntazam hisobot: farzandingiz nimani o'rgangani raqamlarda ko'rinadi.",
    ]],
    ['O\'quv dasturi: 7 bosqich', [
      "1. Shaxmat asoslari", "2. Hujum va himoya", "3. Taktik imkoniyatlar", "4. Hisoblash mahorati",
      "5. Pozitsion o'yin", "6. Debyut va o'rta o'yin", "7. Endshpil va partiya tahlili",
    ]],
    ['LIVO Chess ilovasi', [
      "Kundalik shaxmat masalalari va reyting.",
      "Partiyalarni Stockfish bilan tahlil qilish: Lichess va Chess.com partiyalaringiz ham.",
      "Onlayn o'yin, do'st bilan o'ynash va turnirlar.",
      "Hammasi o'zbek tilida, Telegram ichida.",
    ]],
  ],
  faqTitle: 'Ko\'p beriladigan savollar',
  faq: [
    ['Onlayn shaxmat darsi qanday o\'tadi?', "Darslar internet orqali, guruhda yoki individual o'tadi. Ustoz doskada tushuntiradi, o'quvchilar masala yechadi, uy vazifasi LIVO Chess Telegram botida beriladi."],
    ['Shaxmatni necha yoshdan o\'rganish mumkin?', "Asosiy dastur 7 yoshdan katta bolalar va kattalar uchun. Kichikroq bolalar bilan ham ishlaymiz, ular uchun ota-ona bilan ishlanadigan alohida daftar tayyorlanmoqda."],
    ['Bepul diagnostika darsi nima?', "Birinchi bepul darsda ustoz o'quvchining hozirgi darajasini aniqlaydi va qaysi bosqichdan boshlashni aytadi."],
    ['Toshkentda bo\'lmasam ham o\'qisa bo\'ladimi?', "Ha. Darslar onlayn, shuning uchun O'zbekistonning istalgan shahridan va chet eldan ham qatnashish mumkin."],
    ['Ota-ona natijani qanday ko\'radi?', "Ota-onaga muntazam hisobot yuboriladi: yechilgan masalalar, uy vazifalari va o'sish raqamlarda ko'rsatiladi."],
    ['LIVO Chess nima?', "LIVO Chess — o'zbek tilidagi shaxmat platformasi va Telegram bot: kundalik masalalar, Stockfish tahlili, onlayn o'yin va turnirlar. BEKZODCHESS o'quvchilari darsdan tashqari shu yerda mashq qiladi."],
  ],
  langLabel: { 'uz-Latn': "O'zbekcha", 'uz-Cyrl': 'Ўзбекча', ru: 'Русский' },
  home: 'Bosh sahifa',
};

const RU = {
  lang: 'ru', htmlLang: 'ru', locale: 'ru_RU',
  title: 'Онлайн курсы шахмат для детей и взрослых в Узбекистане — LIVO Chess (BEKZODCHESS)',
  description: 'Онлайн уроки шахмат в Узбекистане и Ташкенте: системная программа для детей и взрослых, небольшие группы, отчёты для родителей. Запишитесь на бесплатный диагностический урок.',
  keywords: 'онлайн курсы шахмат, уроки шахмат онлайн, шахматы для детей, шахматная школа Ташкент, шахматы Узбекистан, тренер по шахматам онлайн, LIVO Chess, BEKZODCHESS',
  h1: 'Онлайн курсы шахмат для детей и взрослых',
  lead: 'LIVO Chess и шахматная школа BEKZODCHESS: онлайн уроки шахмат из любого города Узбекистана, в том числе Ташкента. Ребёнок занимается по системной программе, а вы видите результат в цифрах.',
  cta: 'Записаться на бесплатный диагностический урок', cta2: 'Открыть бот LIVO Chess',
  sections: [
    ['Для кого курс', [
      'Дети (с 7 лет) и взрослые, которые начинают с нуля.',
      'Ученики, которые знают правила, но не занимались системно.',
      'Игроки, которые готовятся к турнирам и хотят поднять рейтинг.',
      'Занимаемся и с малышами: для них готовится отдельная тетрадь для занятий вместе с родителями.',
    ]],
    ['Как проходят занятия', [
      'Онлайн занятия в группе: 3 раза в неделю по 1 часу.',
      'Небольшие группы: внимание каждому ученику.',
      'Есть индивидуальные занятия.',
      'Стоимость сообщаем после бесплатного диагностического урока.',
      'Домашние задания и ежедневные задачи в Telegram боте LIVO Chess.',
      'Регулярные отчёты для родителей: прогресс ребёнка в цифрах.',
    ]],
    ['Программа: 7 ступеней', [
      '1. Основы шахмат', '2. Атака и защита', '3. Тактические возможности', '4. Мастерство расчёта',
      '5. Позиционная игра', '6. Дебют и миттельшпиль', '7. Эндшпиль и анализ партий',
    ]],
    ['Приложение LIVO Chess', [
      'Ежедневные шахматные задачи и рейтинг.',
      'Анализ партий движком Stockfish, в том числе ваших партий с Lichess и Chess.com.',
      'Онлайн игра, игра с другом и турниры.',
      'Всё внутри Telegram, на узбекском языке.',
    ]],
  ],
  faqTitle: 'Частые вопросы',
  faq: [
    ['Как проходит онлайн урок шахмат?', 'Занятия проходят через интернет, в группе или индивидуально. Тренер объясняет на доске, ученики решают задачи, домашнее задание приходит в Telegram бот LIVO Chess.'],
    ['С какого возраста можно учить шахматы?', 'Основная программа для детей старше 7 лет и взрослых. С малышами тоже занимаемся, для них готовится отдельная тетрадь для занятий с родителями.'],
    ['Что такое бесплатный диагностический урок?', 'На первом бесплатном уроке тренер определяет уровень ученика и подсказывает, с какой ступени начать.'],
    ['Можно ли заниматься, если я не в Ташкенте?', 'Да. Занятия онлайн, поэтому можно заниматься из любого города Узбекистана и из-за рубежа.'],
    ['Как родители видят результат?', 'Родители регулярно получают отчёт: решённые задачи, домашние задания и прогресс в цифрах.'],
    ['Что такое LIVO Chess?', 'LIVO Chess — шахматная платформа и Telegram бот на узбекском языке: ежедневные задачи, анализ Stockfish, онлайн игра и турниры. Ученики BEKZODCHESS тренируются здесь между уроками.'],
  ],
  langLabel: UZ.langLabel,
  home: 'Главная',
};

const cyrl = (o) => (typeof o === 'string' ? toCyrl(o) : Array.isArray(o) ? o.map(cyrl) : o);
const UZC = {
  ...UZ, lang: 'uz-Cyrl', htmlLang: 'uz-Cyrl', locale: 'uz_UZ',
  title: 'Онлайн шахмат курси болалар ва катталар учун — LIVO Chess (BEKZODCHESS)',
  description: cyrl(UZ.description), keywords: cyrl(UZ.keywords) + ', онлайн шахмат дарси',
  h1: cyrl(UZ.h1), lead: cyrl(UZ.lead), cta: cyrl(UZ.cta), cta2: cyrl(UZ.cta2),
  sections: UZ.sections.map(([h, l]) => [cyrl(h), cyrl(l)]),
  faqTitle: cyrl(UZ.faqTitle), faq: UZ.faq.map(([q, a]) => [cyrl(q), cyrl(a)]), home: cyrl(UZ.home),
};

const LANGS = { 'uz-Latn': UZ, 'uz-Cyrl': UZC, ru: RU };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const render = (key, { site, verify, mainBot, coach }) => {
  const t = LANGS[key];
  const url = site + PATHS[key];
  const ctaHref = coach ? `https://t.me/${coach}` : (mainBot ? `https://t.me/${mainBot}` : null);
  const alt = Object.entries(PATHS).map(([k, p]) => `<link rel="alternate" hreflang="${k === 'uz-Latn' ? 'uz' : k}" href="${esc(site + p)}">`).join('\n')
    + `\n<link rel="alternate" hreflang="x-default" href="${esc(site + PATHS['uz-Latn'])}">`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: 'BEKZODCHESS', alternateName: ['LIVO Chess', 'Bekzod ustoz'], url: site + '/', logo: site + '/brand/logo-play.png', founder: { '@type': 'Person', name: 'Jovliyev Bekzod' }, areaServed: { '@type': 'Country', name: 'Uzbekistan' }, ...(coach ? { sameAs: [`https://t.me/${coach}`] } : {}) },
    { '@context': 'https://schema.org', '@type': 'Course', name: t.h1, description: t.description, inLanguage: t.htmlLang, provider: { '@type': 'EducationalOrganization', name: 'BEKZODCHESS', url: site + '/' }, hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const btns = [ctaHref ? `<a class="btn" href="${esc(ctaHref)}">${esc(t.cta)}</a>` : '', coach && mainBot ? `<a class="btn alt" href="https://t.me/${esc(mainBot)}">${esc(t.cta2)}</a>` : ''].join('');
  const langs = Object.entries(PATHS).map(([k, p]) => (k === key ? `<b>${esc(t.langLabel[k])}</b>` : `<a href="${esc(p)}" hreflang="${k === 'uz-Latn' ? 'uz' : k}">${esc(t.langLabel[k])}</a>`)).join(' · ');
  return `<!doctype html>
<html lang="${t.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.description)}">
<meta name="keywords" content="${esc(t.keywords)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${esc(url)}">
${alt}
<meta property="og:type" content="website">
<meta property="og:site_name" content="LIVO Chess">
<meta property="og:locale" content="${t.locale}">
<meta property="og:title" content="${esc(t.title)}">
<meta property="og:description" content="${esc(t.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(site)}/brand/logo-play.png">
<meta name="twitter:card" content="summary">
${verify}
<link rel="icon" href="/brand/favicon-64.png">
<link rel="apple-touch-icon" href="/brand/apple-touch-180.png">
${ld.map((o) => `<script type="application/ld+json">${json(o)}</script>`).join('\n')}
<style>
  :root { --bg:#07110a; --surface:#0e1a12; --line:#213426; --text:#eef3ef; --muted:#8fa596; --lime:#5bea3a; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:500 16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  main { max-width:760px; margin:0 auto; padding:22px 20px 48px; }
  nav { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; font-size:14px; color:var(--muted); }
  nav a { color:var(--muted); } nav .brand { display:flex; align-items:center; gap:10px; color:var(--text); text-decoration:none; font-weight:800; font-size:18px; }
  nav img { width:40px; height:40px; border-radius:11px; }
  h1 { font-size:32px; line-height:1.15; margin:30px 0 12px; }
  h2 { font-size:21px; margin:32px 0 10px; }
  .lead { color:var(--muted); font-size:18px; }
  .btns { display:flex; flex-wrap:wrap; gap:10px; margin:20px 0 6px; }
  .btn { display:inline-block; padding:14px 18px; border-radius:14px; font-weight:800; text-decoration:none; color:#fff; background:linear-gradient(140deg,#3fd12a,#16a828 40%,#0a5c19); }
  .btn.alt { background:var(--surface); border:1px solid var(--line); }
  ul { margin:0; padding-left:20px; } li { margin:4px 0; }
  .card { background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:16px 18px; }
  details { background:var(--surface); border:1px solid var(--line); border-radius:14px; padding:12px 16px; margin:8px 0; }
  summary { font-weight:800; cursor:pointer; } details p { color:var(--muted); margin:8px 0 0; }
  footer { margin-top:40px; color:var(--muted); font-size:13px; } footer a { color:var(--muted); }
</style>
</head>
<body>
<main>
  <nav><a class="brand" href="/"><img src="/brand/logo-play.png" alt="LIVO Chess" width="40" height="40">LIVO Chess</a><span>${langs}</span></nav>
  <h1>${esc(t.h1)}</h1>
  <p class="lead">${esc(t.lead)}</p>
  <div class="btns">${btns}</div>
${t.sections.map(([h, items]) => `  <h2>${esc(h)}</h2>\n  <div class="card"><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('\n')}
  <h2>${esc(t.faqTitle)}</h2>
${t.faq.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
  <div class="btns">${btns}</div>
  <footer>© BEKZODCHESS · LIVO Chess · <a href="/">${esc(t.home)}</a></footer>
</main>
</body>
</html>`;
};

module.exports = { PATHS, LANGS, render };
