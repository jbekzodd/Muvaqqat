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
  h1: "Onlayn shaxmat kursi: farzandingiz o'ylashni, diqqatni jamlashni va g'alaba qozonishni o'rganadi",
  lead: "Shaxmat bolani har bir qadamni o'ylab qilishga, diqqatni bir joyga jamlashga va xatodan o'rganishga o'rgatadi. BEKZODCHESS shaxmat maktabida farzandingiz jonli ustoz bilan tizimli dastur bo'yicha o'qiydi, siz esa uning o'sishini raqamlarda ko'rasiz. Darslar onlayn: O'zbekistonning istalgan shahridan, Toshkentdan ham qatnashsa bo'ladi.",
  cta: "Bepul diagnostika darsiga yozilish", cta2: "LIVO Chess botini ochish",
  closing: "Kichik guruhlarda joylar cheklangan. Birinchi qadam oddiy: bepul diagnostika darsiga yoziling, ustoz farzandingizning darajasini aniqlab, qaysi darajadan boshlashni aytadi.",
  sections: [
    ['Shaxmat farzandingizga nima beradi', [
      "Mantiqiy fikrlash: har bir yurishdan oldin o'ylash va oqibatini hisoblash.",
      "Diqqat va sabr: bir vazifaga uzoq vaqt e'tibor qaratish.",
      "Mustaqil qaror qabul qilish va o'z xatosidan o'rganish.",
      "G'alabani ham, mag'lubiyatni ham to'g'ri qabul qilish.",
    ]],
    ['Nega aynan BEKZODCHESS va LIVO Chess', [
      "Jonli ustoz: darslarni ustoz Jovliyev Bekzod o'zi o'tadi.",
      "O'z tizimimiz: o'quvchi noldan boshlab darajama-daraja o'sadi, har darajada aniq maqsad bor.",
      "Doimiy nazorat: uy vazifasi va kundalik masalalar Telegram'dagi LIVO Chess ilovasida.",
      "Natija raqamlarda: ota-onaga muntazam hisobot yuboriladi.",
      "Kichik guruhlar: har bir o'quvchiga e'tibor beriladi. Individual darslar ham bor.",
      "O'yin orqali mashq: onlayn o'yin, turnirlar, tanga va reyting. Bola o'zi qiziqib mashq qiladi.",
    ]],
    ['Darslar qanday o\'tadi', [
      "1. Bepul diagnostika darsi: ustoz o'quvchining darajasini aniqlaydi.",
      "2. Mos daraja va guruh yoki individual dars tanlanadi.",
      "3. Guruh darslari onlayn, haftasiga 3 kun, har biri 1,5 soat.",
      "4. Darsdan keyin uy vazifasi va masalalar LIVO Chess ilovasida.",
      "5. Ota-onaga muntazam hisobot: farzandingiz nimani o'rgangani ko'rinib turadi.",
    ]],
    ['Onlayn darsning afzalliklari', [
      "Yo'l yurish yo'q: bola uyidan, qishloqdan ham, boshqa shahardan ham o'sha ustozdan o'qiydi.",
      "Vaqt tejaladi: dars tugashi bilan bola uyda, ota-onaga olib borib-olib kelish shart emas.",
      "Hammasi saqlanadi: yechilgan masalalar, uy vazifalari, o'yinlar va reyting LIVO Chess ilovasida ko'rinib turadi.",
      "Darslar orasida ko'proq mashq: har kuni masala va onlayn o'yin bor.",
    ]],
    ['Kurs kimlar uchun', [
      "Shaxmatni noldan boshlayotgan bolalar (7 yoshdan) va kattalar.",
      "Qoidalarni biladigan, lekin tizimli o'rganmagan o'quvchilar.",
      "Turnirlarga tayyorlanayotgan va reytingini oshirmoqchi bo'lgan o'yinchilar.",
      "Kichikroq bolalar bilan ham ishlaymiz: ular uchun ota-ona bilan birga ishlanadigan alohida daftar tayyorlanmoqda.",
    ]],
    ['O\'quv dasturi: noldan yuqori darajagacha', [
      "Boshlang'ich daraja: donalar, qoidalar va birinchi partiyalar.",
      "Asosiy taktika: hujum va himoya, oddiy kombinatsiyalar, mat qo'yish usullari.",
      "Amaliyot: to'liq partiyalar, xatolarni tahlil qilish va ilk turnirlar.",
      "Kuchli taktika va hisoblash: murakkab kombinatsiyalar, variantlarni oldindan ko'rish.",
      "Strategiya: pozitsion o'yin, debyut, o'rta o'yin va endshpil.",
      "Har bir o'quvchi o'z darajasidan boshlaydi.",
    ]],
  ],
  faqTitle: 'Ota-onalar ko\'p beradigan savollar',
  faq: [
    ['Onlayn shaxmat darsi qanday o\'tadi?', "Darslar internet orqali, guruhda yoki individual o'tadi. Ustoz doskada tushuntiradi, o'quvchilar masala yechadi, uy vazifasi LIVO Chess Telegram botida beriladi."],
    ['Onlayn shaxmat bolaga mos keladimi? Oflayndan yomon emasmi?', "Maktab yoshidagi bolalar uchun jonli ustoz bilan o'tadigan onlayn dars oflayndan kam emas: ustoz doskada tushuntiradi, savol beradi, uy vazifasi tekshiriladi. Ustunligi ham bor: yo'lga vaqt ketmaydi va bola har kuni ilovada mashq qiladi. 7 yoshgacha bo'lgan kichik bolalarga esa yonida kattalar bo'lishi kerak, shuning uchun ular bilan ota-ona birga qatnashadi."],
    ['Qishloqdamiz yoki boshqa shahardamiz. O\'qisa bo\'ladimi?', "Ha. Darslar onlayn, shuning uchun O'zbekistonning istalgan shahri va qishlog'idan, chet eldan ham o'sha ustozdan o'qish mumkin. Yo'lga chiqish shart emas."],
    ['Qancha internet kerak?', "Barqaror mobil internet yoki uy interneti yetadi. Telefon, planshet yoki kompyuterdan qatnashsa bo'ladi."],
    ['Bola onlayn darsda chalg\'imaydimi, rostdan o\'qiydimi?', "Dars jonli: ustoz har bir o'quvchiga savol beradi va masala yechtiradi. Darsdan keyin uy vazifasi tekshiriladi, ota-onaga muntazam hisobot boradi, bola esa ilovadagi masala va o'yinlar orqali qiziqib mashq qiladi. Birinchi haftalarda ota-ona yonida bo'lsa, bola onlayn darsga tezroq ko'nikadi."],
    ['Farzandim shaxmatni umuman bilmaydi. Bo\'ladimi?', "Ha. Dastur shaxmat asoslaridan, ya'ni noldan boshlanadi."],
    ['Shaxmatni necha yoshdan o\'rganish mumkin?', "Asosiy dastur 7 yoshdan katta bolalar va kattalar uchun. Kichikroq bolalar bilan ham ishlaymiz, ular uchun ota-ona bilan ishlanadigan alohida daftar tayyorlanmoqda."],
    ['Bepul diagnostika darsi nima?', "Birinchi bepul darsda ustoz o'quvchining hozirgi darajasini aniqlaydi va qaysi darajadan boshlashni aytadi."],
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
  h1: 'Онлайн курсы шахмат: ваш ребёнок учится думать, концентрироваться и побеждать',
  lead: 'Шахматы учат ребёнка обдумывать каждый шаг, удерживать внимание и учиться на ошибках. В шахматной школе BEKZODCHESS ребёнок занимается с живым тренером по системной программе, а вы видите его прогресс в цифрах. Занятия онлайн: из любого города Узбекистана, в том числе из Ташкента.',
  cta: 'Записаться на бесплатный диагностический урок', cta2: 'Открыть бот LIVO Chess',
  closing: 'Места в небольших группах ограничены. Первый шаг простой: запишитесь на бесплатный диагностический урок, тренер определит уровень ребёнка и подскажет, с какого уровня начать.',
  sections: [
    ['Что шахматы дают ребёнку', [
      'Логическое мышление: думать перед каждым ходом и просчитывать последствия.',
      'Внимание и терпение: долго удерживать фокус на одной задаче.',
      'Самостоятельные решения и умение учиться на своих ошибках.',
      'Правильное отношение и к победе, и к поражению.',
    ]],
    ['Почему BEKZODCHESS и LIVO Chess', [
      'Живой тренер: занятия ведёт сам тренер Жовлиев Бекзод.',
      'Своя система: ученик растёт с нуля от уровня к уровню, у каждого уровня ясная цель.',
      'Постоянный контроль: домашние задания и ежедневные задачи в приложении LIVO Chess в Telegram.',
      'Результат в цифрах: регулярные отчёты для родителей.',
      'Небольшие группы: внимание каждому ученику. Есть индивидуальные занятия.',
      'Практика через игру: онлайн партии, турниры, монеты и рейтинг. Ребёнок тренируется с интересом.',
    ]],
    ['Как проходят занятия', [
      '1. Бесплатный диагностический урок: тренер определяет уровень ученика.',
      '2. Подбираем уровень и формат: группа или индивидуально.',
      '3. Групповые занятия онлайн 3 раза в неделю по 1,5 часа.',
      '4. После урока домашнее задание и задачи в приложении LIVO Chess.',
      '5. Регулярный отчёт для родителей: видно, чему ребёнок научился.',
    ]],
    ['Преимущества онлайн занятий', [
      'Никуда не нужно ехать: ребёнок занимается у того же тренера из дома, из села или другого города.',
      'Экономия времени: урок закончился, и ребёнок уже дома, возить его не нужно.',
      'Всё сохраняется: решённые задачи, домашние задания, партии и рейтинг видны в приложении LIVO Chess.',
      'Больше практики между уроками: каждый день задачи и онлайн игра.',
    ]],
    ['Для кого курс', [
      'Дети (с 7 лет) и взрослые, которые начинают с нуля.',
      'Ученики, которые знают правила, но не занимались системно.',
      'Игроки, которые готовятся к турнирам и хотят поднять рейтинг.',
      'Занимаемся и с малышами: для них готовится отдельная тетрадь для занятий вместе с родителями.',
    ]],
    ['Программа: с нуля до высокого уровня', [
      'Начальный уровень: фигуры, правила и первые партии.',
      'Базовая тактика: атака и защита, простые комбинации, приёмы мата.',
      'Практика: полные партии, разбор ошибок и первые турниры.',
      'Сильная тактика и расчёт: сложные комбинации, умение видеть варианты вперёд.',
      'Стратегия: позиционная игра, дебют, миттельшпиль и эндшпиль.',
      'Каждый ученик начинает со своего уровня.',
    ]],
  ],
  faqTitle: 'Частые вопросы родителей',
  faq: [
    ['Как проходит онлайн урок шахмат?', 'Занятия проходят через интернет, в группе или индивидуально. Тренер объясняет на доске, ученики решают задачи, домашнее задание приходит в Telegram бот LIVO Chess.'],
    ['Подходят ли онлайн шахматы ребёнку? Не хуже ли, чем офлайн?', 'Для детей школьного возраста онлайн урок с живым тренером не хуже офлайн: тренер объясняет на доске, задаёт вопросы, домашнее задание проверяется. Есть и плюсы: не тратится время на дорогу, а ребёнок каждый день тренируется в приложении. Малышам до 7 лет нужен взрослый рядом, поэтому с ними занимается и родитель.'],
    ['Мы живём в селе или в другом городе. Можно заниматься?', 'Да. Занятия онлайн, поэтому заниматься у того же тренера можно из любого города и села Узбекистана и из-за рубежа. Ехать никуда не нужно.'],
    ['Какой нужен интернет?', 'Достаточно стабильного мобильного или домашнего интернета. Заниматься можно с телефона, планшета или компьютера.'],
    ['Не будет ли ребёнок отвлекаться онлайн? Он правда будет учиться?', 'Урок живой: тренер задаёт вопросы каждому ученику и даёт решать задачи. После урока домашнее задание проверяется, родители регулярно получают отчёт, а ребёнок с интересом тренируется на задачах и партиях в приложении. Если в первые недели родитель рядом, ребёнок быстрее привыкает к онлайн занятиям.'],
    ['Ребёнок совсем не умеет играть. Подойдёт?', 'Да. Программа начинается с основ шахмат, то есть с нуля.'],
    ['С какого возраста можно учить шахматы?', 'Основная программа для детей старше 7 лет и взрослых. С малышами тоже занимаемся, для них готовится отдельная тетрадь для занятий с родителями.'],
    ['Что такое бесплатный диагностический урок?', 'На первом бесплатном уроке тренер определяет уровень ученика и подсказывает, с какого уровня начать.'],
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
  h1: cyrl(UZ.h1), lead: cyrl(UZ.lead), cta: cyrl(UZ.cta), cta2: cyrl(UZ.cta2), closing: cyrl(UZ.closing),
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
    { '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: 'BEKZODCHESS', alternateName: ['LIVO Chess', 'Ustoz Jovliyev Bekzod'], url: site + '/', logo: site + '/brand/logo-play.png', founder: { '@type': 'Person', name: 'Jovliyev Bekzod' }, areaServed: { '@type': 'Country', name: 'Uzbekistan' }, ...(coach ? { sameAs: [`https://t.me/${coach}`] } : {}) },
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
  <p class="lead">${esc(t.closing)}</p>
  <div class="btns">${btns}</div>
  <h2>${esc(t.faqTitle)}</h2>
${t.faq.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
  <div class="btns">${btns}</div>
  <footer>© BEKZODCHESS · LIVO Chess · <a href="/">${esc(t.home)}</a></footer>
</main>
</body>
</html>`;
};

module.exports = { PATHS, LANGS, render };
