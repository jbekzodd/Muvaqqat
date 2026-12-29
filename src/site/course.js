/**
 * Ochiq kurs sahifasi: /kurs (o'zbek lotin), /kurs/kirill (o'zbek kirill), /ru/kurs (rus).
 * Matn serverda HTML bo'lib chiqadi (Google va AI yordamchilar o'qishi uchun).
 * Faqat tasdiqlangan ma'lumotlar: narx, manzil, telefon yozilmagan.
 */
const { toCyrl } = require('./translit');

const PATHS = { 'uz-Latn': '/kurs', 'uz-Cyrl': '/kurs/kirill', ru: '/ru/kurs', en: '/en/chess-course', de: '/de/schachkurs' };

const UZ = {
  lang: 'uz-Latn', htmlLang: 'uz', locale: 'uz_UZ',
  title: "Onlayn shaxmat kursi bolalar va kattalar uchun — LIVO Chess Maktab (ustoz Jovliyev Bekzod)",
  description: "O'zbekistonda onlayn shaxmat kursi va shaxmat darslari: bolalar va kattalar uchun tizimli dastur, kichik guruhlar, ota-onaga hisobot. Bepul diagnostika darsiga yoziling.",
  keywords: "onlayn shaxmat kursi, onlayn shaxmat darsi, shaxmat kurslari, shaxmat kursi Toshkent, bolalar uchun shaxmat, shaxmat to'garagi, shaxmat o'rganish, shahmat kursi, LIVO Chess Maktab, LIVO Chess, shaxmat ustozi Jovliyev Bekzod",
  h1: "Onlayn shaxmat kursi: farzandingiz o'ylashni, diqqatni jamlashni va g'alaba qozonishni o'rganadi",
  lead: "Shaxmat bolani har bir qadamni o'ylab qilishga, diqqatni bir joyga jamlashga va xatodan o'rganishga o'rgatadi. LIVO Chess Maktab darslarida farzandingiz jonli ustoz bilan tizimli dastur bo'yicha o'qiydi, siz esa uning o'sishini raqamlarda ko'rasiz. Darslar onlayn: O'zbekistonning istalgan shahridan, Toshkentdan ham qatnashsa bo'ladi.",
  cta: "Bepul diagnostika darsiga yozilish", cta2: "LIVO Chess Maktab botini ochish",
  closing: "Kichik guruhlarda joylar cheklangan. Birinchi qadam oddiy: bepul diagnostika darsiga yoziling, ustoz farzandingizning darajasini aniqlab, qaysi darajadan boshlashni aytadi.",
  sections: [
    ['Shaxmat farzandingizga nima beradi', [
      "Mantiqiy fikrlash: har bir yurishdan oldin o'ylash va oqibatini hisoblash.",
      "Diqqat va sabr: bir vazifaga uzoq vaqt e'tibor qaratish.",
      "Mustaqil qaror qabul qilish va o'z xatosidan o'rganish.",
      "G'alabani ham, mag'lubiyatni ham to'g'ri qabul qilish.",
    ]],
    ['Nega aynan LIVO Chess Maktab', [
      "Jonli ustoz: darslarni ustoz Jovliyev Bekzod o'zi o'tadi.",
      "O'z tizimimiz: o'quvchi noldan boshlab darajama-daraja o'sadi, har darajada aniq maqsad bor.",
      "Doimiy nazorat: uy vazifasi va kundalik masalalar Telegram'dagi LIVO Chess ilovasida.",
      "Natija raqamlarda: ota-onaga har hafta hisobot yuboriladi.",
      "Kichik guruhlar: har bir o'quvchiga e'tibor beriladi. Individual darslar ham bor.",
      "O'yin orqali mashq: onlayn o'yin, turnirlar, tanga va reyting. Bola o'zi qiziqib mashq qiladi.",
    ]],
    ['Darslar qanday o\'tadi', [
      "1. Bepul diagnostika darsi: ustoz o'quvchining darajasini aniqlaydi.",
      "2. Mos daraja va guruh yoki individual dars tanlanadi.",
      "3. Guruh darslari onlayn, haftasiga 3 kun, har biri 1,5 soat. O'quvchilar kamerani yoqib qatnashadi.",
      "4. Darsdan keyin uy vazifasi va masalalar LIVO Chess ilovasida.",
      "5. Ota-onaga har yakshanba haftalik hisobot: farzandingiz nimani o'rgangani ko'rinib turadi.",
    ]],
    ['Onlayn darsning afzalliklari', [
      "Ustoz har bir bolani ko'rib turadi: darsda kameralar yoqilgan bo'ladi.",
      "Yo'l yurish yo'q: bola uyidan, qishloqdan ham, boshqa shahardan ham o'sha ustozdan o'qiydi.",
      "Vaqt tejaladi: dars tugashi bilan bola uyda, ota-onaga olib borib-olib kelish shart emas.",
      "Hammasi saqlanadi: yechilgan masalalar, uy vazifalari, o'yinlar va reyting LIVO Chess ilovasida ko'rinib turadi.",
      "Darslar orasida ko'proq mashq: har kuni masala va onlayn o'yin bor.",
    ]],
    ['Kurs kimlar uchun', [
      "Shaxmatni noldan boshlayotgan bolalar (5 yoshdan) va kattalar.",
      "Qoidalarni biladigan, lekin tizimli o'rganmagan o'quvchilar.",
      "Turnirlarga tayyorlanayotgan va reytingini oshirmoqchi bo'lgan o'yinchilar.",
      "5-6 yoshli bolalar ota-onasi yonida o'tirib qatnashadi. Undan kichiklar uchun ota-onaga qo'llanma beriladi: avval ustoz bilan maslahatlashing.",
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
    ['Onlayn shaxmat bolaga mos keladimi? Oflayndan yomon emasmi?', "Jonli ustoz bilan o'tadigan onlayn dars oflayndan kam emas: o'quvchilar kamerani yoqib o'tirishadi, ustoz doskada tushuntiradi, savol beradi, uy vazifasi tekshiriladi. Ustunligi ham bor: yo'lga vaqt ketmaydi va bola har kuni ilovada mashq qiladi. 5-6 yoshli bolalar darsda ota-onasi yonida o'tirib qatnashadi."],
    ['Chekka qishloqdamiz yoki boshqa shahardamiz. O\'qisa bo\'ladimi?', "Ha. Darslar onlayn, shuning uchun O'zbekistonning istalgan shahridan, eng chekka qishlog'idan ham, chet eldan ham o'sha ustozdan o'qish mumkin. Yo'lga chiqish shart emas."],
    ['Qancha internet kerak?', "Barqaror mobil internet yoki uy interneti yetadi. Telefon, planshet yoki kompyuterdan qatnashsa bo'ladi."],
    ['Bola onlayn darsda chalg\'imaydimi, rostdan o\'qiydimi?', "Dars jonli va o'quvchilar kamerani yoqib o'tirishadi: ustoz har bir bolaning diqqati shaxmatdami, charchamadimi, ko'rib turadi, savol beradi va masala yechtiradi. Darsdan keyin uy vazifasi tekshiriladi, ota-onaga har hafta hisobot boradi, bola esa ilovadagi masala va o'yinlar orqali qiziqib mashq qiladi. Birinchi haftalarda ota-ona yonida bo'lsa, bola onlayn darsga tezroq ko'nikadi."],
    ['Farzandim shaxmatni umuman bilmaydi. Bo\'ladimi?', "Ha. Dastur shaxmat asoslaridan, ya'ni noldan boshlanadi."],
    ['Shaxmatni necha yoshdan o\'rganish mumkin?', "5 yoshdan. 5-6 yoshli bolalar ota-ona nazoratida, ota-onasi yonida o'tirib o'qiydi. Undan kichik bolalar (taxminan 4 yosh) ota-ona bilan uyda o'rganadi, ota-onaga qo'llanmalar beriladi. Avval ustoz bilan maslahatlashing yoki bepul diagnostika darsiga keling. Kattalar ham o'qiydi."],
    ['Bepul diagnostika darsi nima?', "Birinchi bepul darsda ustoz o'quvchining hozirgi darajasini aniqlaydi va qaysi darajadan boshlashni aytadi."],
    ['Ota-ona natijani qanday ko\'radi?', "Ota-ona LIVO Chess Maktab botiga ulansa, har yakshanba kechqurun haftalik hisobot keladi: o'yinlar, yechilgan masalalar, darsga qatnashish va o'sish raqamlarda."],
    ['LIVO Chess nima?', "LIVO Chess — o'zbek tilidagi shaxmat platformasi va Telegram bot: kundalik masalalar, Stockfish tahlili, onlayn o'yin va turnirlar. LIVO Chess Maktab o'quvchilari darsdan tashqari shu yerda mashq qiladi."],
  ],
  langLabel: { 'uz-Latn': "O'zbekcha", 'uz-Cyrl': 'Ўзбекча', ru: 'Русский', en: 'English', de: 'Deutsch' },
  home: 'Bosh sahifa',
};

const RU = {
  lang: 'ru', htmlLang: 'ru', locale: 'ru_RU',
  title: 'Онлайн курсы шахмат для детей и взрослых в Узбекистане — LIVO Chess Maktab (тренер Жовлиев Бекзод)',
  description: 'Онлайн уроки шахмат в Узбекистане и Ташкенте: системная программа для детей и взрослых, небольшие группы, отчёты для родителей. Запишитесь на бесплатный диагностический урок.',
  keywords: 'онлайн курсы шахмат, уроки шахмат онлайн, шахматы для детей, шахматная школа Ташкент, шахматы Узбекистан, тренер по шахматам онлайн, LIVO Chess Maktab, LIVO Chess, тренер Жовлиев Бекзод',
  h1: 'Онлайн курсы шахмат: ваш ребёнок учится думать, концентрироваться и побеждать',
  lead: 'Шахматы учат ребёнка обдумывать каждый шаг, удерживать внимание и учиться на ошибках. На занятиях LIVO Chess Maktab ребёнок занимается с живым тренером по системной программе, а вы видите его прогресс в цифрах. Занятия онлайн: из любого города Узбекистана, в том числе из Ташкента.',
  cta: 'Записаться на бесплатный диагностический урок', cta2: 'Открыть бот LIVO Chess Maktab',
  closing: 'Места в небольших группах ограничены. Первый шаг простой: запишитесь на бесплатный диагностический урок, тренер определит уровень ребёнка и подскажет, с какого уровня начать.',
  sections: [
    ['Что шахматы дают ребёнку', [
      'Логическое мышление: думать перед каждым ходом и просчитывать последствия.',
      'Внимание и терпение: долго удерживать фокус на одной задаче.',
      'Самостоятельные решения и умение учиться на своих ошибках.',
      'Правильное отношение и к победе, и к поражению.',
    ]],
    ['Почему LIVO Chess Maktab', [
      'Живой тренер: занятия ведёт сам тренер Жовлиев Бекзод.',
      'Своя система: ученик растёт с нуля от уровня к уровню, у каждого уровня ясная цель.',
      'Постоянный контроль: домашние задания и ежедневные задачи в приложении LIVO Chess в Telegram.',
      'Результат в цифрах: каждую неделю отчёт для родителей.',
      'Небольшие группы: внимание каждому ученику. Есть индивидуальные занятия.',
      'Практика через игру: онлайн партии, турниры, монеты и рейтинг. Ребёнок тренируется с интересом.',
    ]],
    ['Как проходят занятия', [
      '1. Бесплатный диагностический урок: тренер определяет уровень ученика.',
      '2. Подбираем уровень и формат: группа или индивидуально.',
      '3. Групповые занятия онлайн 3 раза в неделю по 1,5 часа. Ученики занимаются с включённой камерой.',
      '4. После урока домашнее задание и задачи в приложении LIVO Chess.',
      '5. Каждое воскресенье недельный отчёт для родителей: видно, чему ребёнок научился.',
    ]],
    ['Преимущества онлайн занятий', [
      'Тренер видит каждого ребёнка: на уроке камеры включены.',
      'Никуда не нужно ехать: ребёнок занимается у того же тренера из дома, из села или другого города.',
      'Экономия времени: урок закончился, и ребёнок уже дома, возить его не нужно.',
      'Всё сохраняется: решённые задачи, домашние задания, партии и рейтинг видны в приложении LIVO Chess.',
      'Больше практики между уроками: каждый день задачи и онлайн игра.',
    ]],
    ['Для кого курс', [
      'Дети (с 5 лет) и взрослые, которые начинают с нуля.',
      'Ученики, которые знают правила, но не занимались системно.',
      'Игроки, которые готовятся к турнирам и хотят поднять рейтинг.',
      'Дети 5-6 лет занимаются рядом с родителем. Для малышей помладше родителям даём пособия: сначала посоветуйтесь с тренером.',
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
    ['Подходят ли онлайн шахматы ребёнку? Не хуже ли, чем офлайн?', 'Онлайн урок с живым тренером не хуже офлайн: ученики включают камеру, тренер объясняет на доске, задаёт вопросы, домашнее задание проверяется. Есть и плюсы: не тратится время на дорогу, а ребёнок каждый день тренируется в приложении. Дети 5-6 лет занимаются, сидя рядом с родителем.'],
    ['Мы живём в отдалённом селе или в другом городе. Можно заниматься?', 'Да. Занятия онлайн, поэтому заниматься у того же тренера можно из любого города Узбекистана, даже из самого отдалённого села, и из-за рубежа. Ехать никуда не нужно.'],
    ['Какой нужен интернет?', 'Достаточно стабильного мобильного или домашнего интернета. Заниматься можно с телефона, планшета или компьютера.'],
    ['Не будет ли ребёнок отвлекаться онлайн? Он правда будет учиться?', 'Урок живой, ученики включают камеру: тренер видит, сосредоточен ли каждый ребёнок на шахматах и не устал ли, задаёт вопросы и даёт решать задачи. После урока домашнее задание проверяется, родители каждую неделю получают отчёт, а ребёнок с интересом тренируется на задачах и партиях в приложении. Если в первые недели родитель рядом, ребёнок быстрее привыкает к онлайн занятиям.'],
    ['Ребёнок совсем не умеет играть. Подойдёт?', 'Да. Программа начинается с основ шахмат, то есть с нуля.'],
    ['С какого возраста можно учить шахматы?', 'С 5 лет. Дети 5-6 лет занимаются под присмотром родителя, который сидит рядом. Детей помладше (около 4 лет) учат родители дома, мы даём им пособия. Сначала посоветуйтесь с тренером или приходите на бесплатный диагностический урок. Взрослые тоже занимаются.'],
    ['Что такое бесплатный диагностический урок?', 'На первом бесплатном уроке тренер определяет уровень ученика и подсказывает, с какого уровня начать.'],
    ['Как родители видят результат?', 'Если родитель подключится к боту LIVO Chess Maktab, каждое воскресенье вечером приходит недельный отчёт: партии, решённые задачи, посещаемость и прогресс в цифрах.'],
    ['Что такое LIVO Chess?', 'LIVO Chess — шахматная платформа и Telegram бот на узбекском языке: ежедневные задачи, анализ Stockfish, онлайн игра и турниры. Ученики LIVO Chess Maktab тренируются здесь между уроками.'],
  ],
  langLabel: UZ.langLabel,
  home: 'Главная',
};

const EN = {
  lang: 'en', htmlLang: 'en', locale: 'en_US',
  title: 'Online chess course for kids and adults with a live coach — LIVO Chess Maktab (coach Jovliyev Bekzod)',
  description: 'Online chess lessons with a live coach for children and adults, in Uzbekistan and abroad: a structured programme, small groups, weekly progress reports for parents. Book a free diagnostic lesson.',
  keywords: 'online chess course, online chess lessons, chess lessons for kids, chess coach online, learn chess online, chess school Uzbekistan, Uzbek chess coach, LIVO Chess Maktab, LIVO Chess, coach Jovliyev Bekzod',
  h1: 'Online chess course: your child learns to think, focus and win',
  lead: 'Chess teaches a child to think before every move, to keep their attention on one task and to learn from mistakes. At LIVO Chess Maktab, our online chess school, your child studies with a live coach on a structured programme, and you see their progress in numbers. Lessons are online, so you can join from any city in Uzbekistan or from abroad.',
  cta: 'Book a free diagnostic lesson', cta2: 'Open the LIVO Chess Maktab bot',
  closing: 'Places in small groups are limited. Getting started is simple: book a free diagnostic lesson, and the coach will find your child\'s level and tell you where to start.',
  sections: [
    ['What chess gives your child', [
      'Logical thinking: thinking before every move and working out the consequences.',
      'Focus and patience: keeping attention on one task for a long time.',
      'Making their own decisions and learning from their own mistakes.',
      'Handling both wins and losses well.',
    ]],
    ['Why LIVO Chess Maktab', [
      'A live coach: lessons are taught by coach Jovliyev Bekzod himself.',
      'Our own system: the student grows from zero level by level, with a clear goal at each level.',
      'Constant support: homework and daily puzzles in the LIVO Chess app in Telegram.',
      'Results in numbers: parents get a progress report every week.',
      'Small groups: attention for every student. Individual lessons are also available.',
      'Practice through play: online games, tournaments, coins and rating, so children practise because they enjoy it.',
    ]],
    ['How lessons work', [
      '1. Free diagnostic lesson: the coach finds the student\'s level.',
      '2. We choose the right level and a group or individual lessons.',
      '3. Online group lessons 3 times a week, 1.5 hours each. Students keep their cameras on.',
      '4. After the lesson, homework and puzzles in the LIVO Chess app.',
      '5. A weekly report for parents every Sunday: you can see what your child has learned.',
    ]],
    ['Why online lessons work', [
      'The coach sees every child: cameras are on during the lesson.',
      'No travel: the child learns from the same coach at home, in a village, in another city or abroad.',
      'Time saved: when the lesson ends, the child is already at home.',
      'Everything is kept: solved puzzles, homework, games and rating are visible in the LIVO Chess app.',
      'More practice between lessons: puzzles and online games every day.',
    ]],
    ['Who the course is for', [
      'Children (from age 5) and adults starting chess from zero.',
      'Students who know the rules but have never studied systematically.',
      'Players preparing for tournaments who want to raise their rating.',
      'Children aged 5-6 join with a parent next to them. For younger children we give parents guides: talk to the coach first.',
    ]],
    ['Programme: from zero to a strong level', [
      'Beginner level: the pieces, the rules and first games.',
      'Basic tactics: attack and defence, simple combinations, checkmate patterns.',
      'Practice: full games, reviewing mistakes and first tournaments.',
      'Strong tactics and calculation: complex combinations, seeing variations ahead.',
      'Strategy: positional play, opening, middlegame and endgame.',
      'Every student starts at their own level.',
    ]],
  ],
  faqTitle: 'Questions parents often ask',
  faq: [
    ['How does an online chess lesson work?', 'Lessons take place over the internet, in a group or one to one. The coach explains on the board, students solve puzzles, and homework is given in the LIVO Chess Telegram bot.'],
    ['Is online chess right for my child? Is it worse than in person?', 'An online lesson with a live coach is as good as an in-person one: students keep their cameras on, the coach explains on the board, asks questions and checks homework. It has advantages too: no time lost on travel, and the child practises in the app every day. Children aged 5-6 join with a parent sitting next to them.'],
    ['We live abroad, in another city or in a remote village. Can my child join?', 'Yes. Lessons are online, so you can study with the same coach from any city or village in Uzbekistan and from abroad. No travel needed.'],
    ['What internet connection is needed?', 'A stable mobile or home internet connection is enough. You can join from a phone, tablet or computer.'],
    ['Will my child get distracted online? Will they really learn?', 'The lesson is live and students keep their cameras on: the coach can see whether each child is focused on chess and not tired, asks questions and gives puzzles to solve. After the lesson homework is checked, parents get a weekly report, and the child enjoys practising with puzzles and games in the app. If a parent sits nearby during the first weeks, the child gets used to online lessons faster.'],
    ['My child does not know chess at all. Is that OK?', 'Yes. The programme starts from the basics, that is, from zero.'],
    ['From what age can a child learn chess?', 'From age 5. Children aged 5-6 learn with a parent sitting next to them. Younger children (around 4) learn at home with their parents, and we give parents guides. Talk to the coach first or come to the free diagnostic lesson. Adults are welcome too.'],
    ['What is the free diagnostic lesson?', 'In the first free lesson the coach finds the student\'s current level and tells you which level to start from.'],
    ['How do parents see the results?', 'When a parent connects to the LIVO Chess Maktab bot, a weekly report arrives every Sunday evening: games, solved puzzles, lesson attendance and progress in numbers.'],
    ['What is LIVO Chess?', 'LIVO Chess is an Uzbek-language chess platform and Telegram bot with daily puzzles, Stockfish analysis, online play and tournaments. LIVO Chess Maktab students practise here between lessons.'],
  ],
  home: 'Home',
};

const DE = {
  lang: 'de', htmlLang: 'de', locale: 'de_DE',
  title: 'Online-Schachkurs für Kinder und Erwachsene mit live Trainer — LIVO Chess Maktab (Trainer Jovliyev Bekzod)',
  description: 'Online-Schachunterricht mit live Trainer für Kinder und Erwachsene, in Usbekistan und im Ausland: strukturiertes Programm, kleine Gruppen, wöchentliche Berichte für Eltern. Buchen Sie eine kostenlose Probestunde zur Einstufung.',
  keywords: 'Online Schachkurs, Schachunterricht online, Schach für Kinder, Schachtrainer online, Schach lernen online, Schachschule Usbekistan, LIVO Chess Maktab, LIVO Chess, Trainer Jovliyev Bekzod',
  h1: 'Online-Schachkurs: Ihr Kind lernt zu denken, sich zu konzentrieren und zu gewinnen',
  lead: 'Schach bringt Kindern bei, vor jedem Zug nachzudenken, aufmerksam bei einer Aufgabe zu bleiben und aus Fehlern zu lernen. In der Online-Schachschule LIVO Chess Maktab lernt Ihr Kind mit einem live Trainer nach einem strukturierten Programm, und Sie sehen den Fortschritt in Zahlen. Der Unterricht ist online: aus jeder Stadt Usbekistans oder aus dem Ausland.',
  cta: 'Kostenlose Einstufungsstunde buchen', cta2: 'LIVO Chess Maktab Bot öffnen',
  closing: 'Die Plätze in kleinen Gruppen sind begrenzt. Der erste Schritt ist einfach: Buchen Sie eine kostenlose Einstufungsstunde, der Trainer bestimmt das Niveau Ihres Kindes und sagt, wo es beginnt.',
  sections: [
    ['Was Schach Ihrem Kind gibt', [
      'Logisches Denken: vor jedem Zug nachdenken und die Folgen berechnen.',
      'Konzentration und Geduld: lange bei einer Aufgabe bleiben.',
      'Eigene Entscheidungen treffen und aus eigenen Fehlern lernen.',
      'Mit Sieg und Niederlage richtig umgehen.',
    ]],
    ['Warum LIVO Chess Maktab', [
      'Live Trainer: den Unterricht gibt Trainer Jovliyev Bekzod selbst.',
      'Unser eigenes System: der Schüler wächst von null an Stufe für Stufe, jede Stufe mit einem klaren Ziel.',
      'Ständige Begleitung: Hausaufgaben und tägliche Aufgaben in der LIVO Chess App in Telegram.',
      'Ergebnisse in Zahlen: Eltern erhalten jede Woche einen Bericht.',
      'Kleine Gruppen: Aufmerksamkeit für jeden Schüler. Einzelunterricht ist ebenfalls möglich.',
      'Üben durch Spielen: Online-Partien, Turniere, Münzen und Rating, damit Kinder mit Freude üben.',
    ]],
    ['So läuft der Unterricht', [
      '1. Kostenlose Einstufungsstunde: der Trainer bestimmt das Niveau des Schülers.',
      '2. Wir wählen das passende Niveau und Gruppen- oder Einzelunterricht.',
      '3. Online-Gruppenunterricht 3-mal pro Woche, je 1,5 Stunden. Die Schüler haben die Kamera eingeschaltet.',
      '4. Nach dem Unterricht Hausaufgaben und Aufgaben in der LIVO Chess App.',
      '5. Jeden Sonntag ein Wochenbericht für Eltern: Sie sehen, was Ihr Kind gelernt hat.',
    ]],
    ['Warum Online-Unterricht funktioniert', [
      'Der Trainer sieht jedes Kind: im Unterricht sind die Kameras an.',
      'Keine Anfahrt: Ihr Kind lernt beim selben Trainer von zu Hause, im Dorf, in einer anderen Stadt oder im Ausland.',
      'Zeitersparnis: wenn die Stunde endet, ist das Kind schon zu Hause.',
      'Alles wird gespeichert: gelöste Aufgaben, Hausaufgaben, Partien und Rating sind in der LIVO Chess App sichtbar.',
      'Mehr Übung zwischen den Stunden: jeden Tag Aufgaben und Online-Partien.',
    ]],
    ['Für wen ist der Kurs', [
      'Kinder (ab 5 Jahren) und Erwachsene, die bei null anfangen.',
      'Schüler, die die Regeln kennen, aber nie systematisch gelernt haben.',
      'Spieler, die sich auf Turniere vorbereiten und ihr Rating steigern wollen.',
      'Kinder mit 5-6 Jahren nehmen mit einem Elternteil neben sich teil. Für Jüngere bekommen die Eltern Anleitungen: sprechen Sie zuerst mit dem Trainer.',
    ]],
    ['Programm: von null bis zu einem starken Niveau', [
      'Anfängerniveau: die Figuren, die Regeln und die ersten Partien.',
      'Grundlagen der Taktik: Angriff und Verteidigung, einfache Kombinationen, Mattbilder.',
      'Praxis: ganze Partien, Fehleranalyse und erste Turniere.',
      'Starke Taktik und Berechnung: komplexe Kombinationen, Varianten vorausdenken.',
      'Strategie: Positionsspiel, Eröffnung, Mittelspiel und Endspiel.',
      'Jeder Schüler beginnt auf seinem eigenen Niveau.',
    ]],
  ],
  faqTitle: 'Häufige Fragen von Eltern',
  faq: [
    ['Wie läuft eine Online-Schachstunde ab?', 'Der Unterricht findet über das Internet statt, in der Gruppe oder einzeln. Der Trainer erklärt am Brett, die Schüler lösen Aufgaben, die Hausaufgaben kommen in den LIVO Chess Telegram-Bot.'],
    ['Passt Online-Schach zu meinem Kind? Ist es schlechter als Präsenzunterricht?', 'Eine Online-Stunde mit einem live Trainer ist genauso gut wie Präsenzunterricht: die Schüler haben die Kamera an, der Trainer erklärt am Brett, stellt Fragen und prüft die Hausaufgaben. Es gibt auch Vorteile: keine Zeit für die Anfahrt, und das Kind übt jeden Tag in der App. Kinder mit 5-6 Jahren nehmen mit einem Elternteil neben sich teil.'],
    ['Wir wohnen im Ausland, in einer anderen Stadt oder in einem abgelegenen Dorf. Geht das?', 'Ja. Der Unterricht ist online, daher kann man beim selben Trainer aus jeder Stadt und jedem Dorf in Usbekistan und aus dem Ausland lernen. Keine Anfahrt nötig.'],
    ['Welche Internetverbindung braucht man?', 'Eine stabile mobile oder häusliche Internetverbindung reicht. Man kann mit Handy, Tablet oder Computer teilnehmen.'],
    ['Lässt sich mein Kind online nicht ablenken? Lernt es wirklich?', 'Die Stunde ist live und die Schüler haben die Kamera an: der Trainer sieht, ob jedes Kind beim Schach konzentriert und nicht müde ist, stellt Fragen und lässt Aufgaben lösen. Nach der Stunde werden die Hausaufgaben geprüft, Eltern erhalten jede Woche einen Bericht, und das Kind übt mit Freude mit Aufgaben und Partien in der App. Wenn in den ersten Wochen ein Elternteil in der Nähe ist, gewöhnt sich das Kind schneller an den Online-Unterricht.'],
    ['Mein Kind kann gar kein Schach. Geht das?', 'Ja. Das Programm beginnt mit den Grundlagen, also bei null.'],
    ['Ab welchem Alter kann man Schach lernen?', 'Ab 5 Jahren. Kinder mit 5-6 Jahren lernen mit einem Elternteil neben sich. Jüngere Kinder (etwa 4 Jahre) lernen zu Hause mit den Eltern, die Eltern bekommen von uns Anleitungen. Sprechen Sie zuerst mit dem Trainer oder kommen Sie zur kostenlosen Einstufungsstunde. Auch Erwachsene sind willkommen.'],
    ['Was ist die kostenlose Einstufungsstunde?', 'In der ersten kostenlosen Stunde bestimmt der Trainer das aktuelle Niveau des Schülers und sagt, auf welchem Niveau er beginnt.'],
    ['Wie sehen Eltern die Ergebnisse?', 'Wenn sich ein Elternteil mit dem LIVO Chess Maktab Bot verbindet, kommt jeden Sonntagabend ein Wochenbericht: Partien, gelöste Aufgaben, Anwesenheit und Fortschritt in Zahlen.'],
    ['Was ist LIVO Chess?', 'LIVO Chess ist eine usbekischsprachige Schachplattform und ein Telegram-Bot: tägliche Aufgaben, Stockfish-Analyse, Online-Spiel und Turniere. Die Schüler von LIVO Chess Maktab üben hier zwischen den Stunden.'],
  ],
  home: 'Startseite',
};

EN.langLabel = UZ.langLabel; DE.langLabel = UZ.langLabel;

const cyrl = (o) => (typeof o === 'string' ? toCyrl(o) : Array.isArray(o) ? o.map(cyrl) : o);
const UZC = {
  ...UZ, lang: 'uz-Cyrl', htmlLang: 'uz-Cyrl', locale: 'uz_UZ',
  title: 'Онлайн шахмат курси болалар ва катталар учун — LIVO Chess Maktab (устоз Жовлиев Бекзод)',
  description: cyrl(UZ.description), keywords: cyrl(UZ.keywords) + ', онлайн шахмат дарси',
  h1: cyrl(UZ.h1), lead: cyrl(UZ.lead), cta: cyrl(UZ.cta), cta2: cyrl(UZ.cta2), closing: cyrl(UZ.closing),
  sections: UZ.sections.map(([h, l]) => [cyrl(h), cyrl(l)]),
  faqTitle: cyrl(UZ.faqTitle), faq: UZ.faq.map(([q, a]) => [cyrl(q), cyrl(a)]), home: cyrl(UZ.home),
};


// Ariza formasi va pastki tugmalar (har bir til uchun)
const FORM = {
  'uz-Latn': { title: 'Kursga yozilish', sub: "Ma'lumotlaringizni qoldiring, ustoz o'zi bog'lanadi.", name: 'Ism (o\'quvchi yoki ota-ona)', age: "O'quvchining yoshi", phone: 'Telefon raqami', format: 'Dars turi', online: 'Onlayn', offline: 'Oflayn', send: 'Arizani yuborish', ok: "Rahmat! Arizangiz ustozga yetib bordi, tez orada bog'lanadi.", err: "Yuborib bo'lmadi. Telegram orqali yozing.", bar: ['LIVO Chess Play', 'LIVO Chess Maktab', 'Kursga yozilish'] },
  ru: { title: 'Записаться на курс', sub: 'Оставьте данные, тренер сам свяжется с вами.', name: 'Имя (ученика или родителя)', age: 'Возраст ученика', phone: 'Номер телефона', format: 'Формат занятий', online: 'Онлайн', offline: 'Офлайн', send: 'Отправить заявку', ok: 'Спасибо! Заявка у тренера, он скоро свяжется с вами.', err: 'Не удалось отправить. Напишите в Telegram.', bar: ['LIVO Chess Play', 'LIVO Chess Maktab', 'Записаться'] },
  en: { title: 'Sign up for the course', sub: 'Leave your details and the coach will contact you.', name: 'Name (student or parent)', age: "Student's age", phone: 'Phone number', format: 'Lesson format', online: 'Online', offline: 'In person', send: 'Send application', ok: 'Thank you! The coach has your application and will contact you soon.', err: 'Could not send. Please write on Telegram.', bar: ['LIVO Chess Play', 'LIVO Chess Maktab', 'Sign up'] },
  de: { title: 'Zum Kurs anmelden', sub: 'Hinterlassen Sie Ihre Daten, der Trainer meldet sich.', name: 'Name (Schüler oder Eltern)', age: 'Alter des Schülers', phone: 'Telefonnummer', format: 'Unterrichtsform', online: 'Online', offline: 'Vor Ort', send: 'Anmeldung senden', ok: 'Danke! Der Trainer hat Ihre Anmeldung und meldet sich bald.', err: 'Senden fehlgeschlagen. Bitte schreiben Sie auf Telegram.', bar: ['LIVO Chess Play', 'LIVO Chess Maktab', 'Anmelden'] },
};
FORM['uz-Cyrl'] = Object.fromEntries(Object.entries(FORM['uz-Latn']).map(([k, v]) => [k, cyrl(v)]));
FORM['uz-Cyrl'].bar = ['LIVO Chess Play', 'LIVO Chess Maktab', toCyrl('Kursga yozilish')];

const LANGS = { 'uz-Latn': UZ, 'uz-Cyrl': UZC, ru: RU, en: EN, de: DE };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const render = (key, { site, verify, mainBot, coach, playBot }) => {
  const t = LANGS[key];
  const f = FORM[key];
  const url = site + PATHS[key];
  const ctaHref = coach ? `https://t.me/${coach}` : (mainBot ? `https://t.me/${mainBot}` : null);
  const alt = Object.entries(PATHS).map(([k, p]) => `<link rel="alternate" hreflang="${k === 'uz-Latn' ? 'uz' : k}" href="${esc(site + p)}">`).join('\n')
    + `\n<link rel="alternate" hreflang="x-default" href="${esc(site + PATHS['uz-Latn'])}">`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'EducationalOrganization', name: 'LIVO Chess Maktab', alternateName: ['LIVO Chess', 'Ustoz Jovliyev Bekzod'], url: site + '/', logo: site + '/brand/logo-play.png', founder: { '@type': 'Person', name: 'Jovliyev Bekzod' }, areaServed: { '@type': 'Country', name: 'Uzbekistan' }, ...(coach ? { sameAs: [`https://t.me/${coach}`] } : {}) },
    { '@context': 'https://schema.org', '@type': 'Course', name: t.h1, description: t.description, inLanguage: t.htmlLang, provider: { '@type': 'EducationalOrganization', name: 'LIVO Chess Maktab', url: site + '/' }, hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online' } },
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
<meta property="og:image" content="${esc(site)}/brand/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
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
  form.ariza { display:grid; gap:10px; } form.ariza label { font-size:13px; font-weight:800; color:var(--muted); }
  form.ariza input { width:100%; padding:13px 14px; border-radius:12px; border:1px solid var(--line); background:#07110a; color:var(--text); font:inherit; }
  .fmt { display:flex; gap:8px; } .fmt label { flex:1; display:flex; align-items:center; gap:8px; padding:12px; border:1px solid var(--line); border-radius:12px; color:var(--text); cursor:pointer; }
  form.ariza button { border:0; cursor:pointer; font:inherit; font-weight:800; }
  .hp { position:absolute; left:-9999px; } .msg { font-weight:700; } .msg.ok { color:var(--lime); }
  .bar { position:fixed; left:0; right:0; bottom:0; z-index:5; display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; padding:8px 10px calc(8px + env(safe-area-inset-bottom));
    background:rgba(7,17,10,.94); backdrop-filter:blur(10px); border-top:1px solid var(--line); }
  .bar a { display:flex; align-items:center; justify-content:center; text-align:center; min-height:46px; padding:6px; border-radius:12px; font-weight:800; font-size:13px; line-height:1.2; text-decoration:none; color:#fff; background:var(--surface); border:1px solid var(--line); }
  .bar a.main { background:linear-gradient(140deg,#3fd12a,#16a828 40%,#0a5c19); border:0; }
  body { padding-bottom:84px; }
  @media (min-width:900px) { .bar { left:50%; right:auto; width:720px; margin-left:-360px; bottom:14px; border:1px solid var(--line); border-radius:18px; } }
</style>
</head>
<body>
<main>
  <nav><a class="brand" href="/"><img src="/brand/logo-156.webp" alt="LIVO Chess" width="40" height="40">LIVO Chess</a><span>${langs}</span></nav>
  <h1>${esc(t.h1)}</h1>
  <p class="lead">${esc(t.lead)}</p>
  <div class="btns">${btns}</div>
${t.sections.map(([h, items]) => `  <h2>${esc(h)}</h2>\n  <div class="card"><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('\n')}
  <p class="lead">${esc(t.closing)}</p>
  <div class="btns">${btns}</div>
  <h2 id="ariza">${esc(f.title)}</h2>
  <div class="card">
    <p style="margin:0 0 12px;color:var(--muted)">${esc(f.sub)}</p>
    <form class="ariza" id="arizaForm" data-lang="${esc(key)}">
      <label for="aName">${esc(f.name)}</label><input id="aName" name="name" required maxlength="80" autocomplete="name">
      <label for="aAge">${esc(f.age)}</label><input id="aAge" name="age" required inputmode="numeric" maxlength="3">
      <label for="aPhone">${esc(f.phone)}</label><input id="aPhone" name="phone" required type="tel" inputmode="tel" maxlength="20" placeholder="+998" autocomplete="tel">
      <label>${esc(f.format)}</label>
      <div class="fmt"><label><input type="radio" name="format" value="online" checked> ${esc(f.online)}</label><label><input type="radio" name="format" value="offline"> ${esc(f.offline)}</label></div>
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn" type="submit">${esc(f.send)}</button>
      <div class="msg" id="aMsg" role="status"></div>
    </form>
  </div>
  <h2>${esc(t.faqTitle)}</h2>
${t.faq.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
  <div class="btns">${btns}</div>
  <footer>© LIVO Chess Maktab · LIVO Chess Play · <a href="/">${esc(t.home)}</a> · <a href="/yangilanishlar">${esc(key === 'ru' ? 'Обновления' : key === 'en' ? "What's new" : key === 'de' ? 'Neuigkeiten' : key === 'uz-Cyrl' ? 'Янгиланишлар' : 'Yangilanishlar')}</a></footer>
</main>
<nav class="bar" aria-label="LIVO">
  ${playBot ? `<a href="https://t.me/${esc(playBot)}">${esc(f.bar[0])}</a>` : '<a href="/">' + esc(f.bar[0]) + '</a>'}
  ${mainBot ? `<a href="https://t.me/${esc(mainBot)}">${esc(f.bar[1])}</a>` : ''}
  <a class="main" href="#ariza">${esc(f.bar[2])}</a>
</nav>
<script>
(() => {
  const fm = document.getElementById('arizaForm'), msg = document.getElementById('aMsg');
  fm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = fm.querySelector('button'); b.disabled = true; msg.className = 'msg'; msg.textContent = '…';
    const d = Object.fromEntries(new FormData(fm)); d.lang = fm.dataset.lang; d.page = location.pathname;
    try {
      const r = await fetch('/api/site/ariza', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).then((x) => x.json());
      if (!r.success) throw new Error(r.message || '');
      msg.className = 'msg ok'; msg.textContent = ${JSON.stringify(f.ok)}; fm.reset();
    } catch (err) { msg.textContent = err.message || ${JSON.stringify(f.err)}; b.disabled = false; }
  });
})();
</script>
</body>
</html>`;
};

module.exports = { PATHS, LANGS, render };
