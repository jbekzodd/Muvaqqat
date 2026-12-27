/**
 * O'rganish: 2-bosqich mavzulari. Matnlar o'zimizniki, pozitsiyalar scripts/organish-b2.json da (haqiqiy partiyalar va hisoblangan endshpillar).
 * Bu pozitsiyalar LIVO kitoblarida YO'Q: kitob javoblari saytda ochilib qolmaydi.
 * misol: shu mavzuni darsda tushuntirish uchun namuna (studiyaning birinchi bobi).
 */
const POS = require('./organish-b2.json');
const SEC = { mat: 'Mat', takt: 'Taktika', end: 'Endshpil', deb: 'Debyut' };
const side = (f) => (f.split(' ')[1] === 'w' ? 'Oqlar' : 'Qoralar');

module.exports = (Q) => {
  const strip = (s) => s.replace(/[+#]$/, '');
  const san = (x) => { const c = new (require('chess.js').Chess)(x.fen); return x.ans.map((a) => c.moves().find((m) => strip(m) === strip(a)) || a); };
  // Har mavzu savollari: bitta bilim savoli va pozitsiyalar
  const pos = (no, ask) => POS[no].map((x) => ('ushlaydi' in x
    ? Q.choice(`Oq shoh yordam bera olmaydi. ${side(x.fen)} yuradi. Qora shoh piyodani ushlaydimi?`, ['Ha, ushlaydi', "Yo'q, piyoda farzin bo'ladi"], x.ushlaydi ? 0 : 1, x.fen)
    : x.last ? { ...Q.moveFen(ask(x), x.fen, san(x)), last: x.last } : Q.moveFen(ask(x), x.fen, san(x))));
  const say = (t) => (x) => `${side(x.fen)} yuradi. ${t}`;
  const mat = (x) => (x.m === 2 ? `${side(x.fen)} yuradi. Ikki yurishda mat: birinchi yurishni toping.` : `${side(x.fen)} yuradi. Bir yurishda mat qo'ying.`);
  // To'g'ri javob doim birinchi turmasin
  const turn = (no, [q, opts, a]) => { const k = no % opts.length; const o = opts.map((_, i) => opts[(i + k) % opts.length]); return [q, o, o.indexOf(opts[a])]; };
  const T = (no, sec, t, ic, goal, text, know, ask, misol) => ({ id: `t2_${no}`, no, sec: SEC[sec], t, goal, text, ic, misol, test: [Q.choice(...turn(no, know)), ...pos(no, ask)] });

  return [
    T(1, 'mat', 'Bir yurishda mat', 'queen white', "Shoh beradigan ko'p yurish ichidan matni topishni o'rganasiz.",
      "<p><b>Mat</b>: shohga shoh berilgan va undan qutulishning uch yo'li ham yopiq: <b>qochish</b>, <b>urib olish</b>, <b>to'sish</b>.</p><p>Shoh beradigan har bir yurishni birma-bir tekshiring. Har biridan keyin raqib uchun uch yo'lni so'rang. Uchalasi ham yo'q bo'lsa, bu mat.</p>",
      ["Raqib shohdan qaysi uch yo'l bilan qutuladi?", ["Qochish, urib olish, to'sish", 'Qochish, rokirovka, almashtirish', "Faqat qochish"], 0], mat,
      { fen: '6k1/5ppp/8/8/8/5Q2/5PPP/1B4K1 w - - 0 1', moves: ['Qa8#'], note: "Farzin orqa qatorga chiqadi. Qora shohning qochish kataklarini o'z piyodalari yopgan, to'sadigan dona yo'q." }),
    T(2, 'mat', 'Orqa qatordagi mat', 'rook white', "Shoh o'z piyodalari orqasida qamalib qolganda mat qo'yishni o'rganasiz.",
      "<p>Rokirovkadan keyin shoh ko'pincha orqa qatorda, uch piyoda orqasida turadi. Shu qatorga <b>rux yoki farzin</b> chiqsa, shohga qochadigan joy qolmaydi.</p><p>Avval so'rang: orqa qatorni kim himoya qilyapti? Himoyachini chalg'itsangiz yoki almashtirsangiz, mat ochiladi. O'z shohingizga ham <b>darcha</b> oching: bitta piyodani bir katak yuring.</p>",
      ["Orqa qatordagi matdan qanday saqlanasiz?", ['Shoh oldidagi piyodani yurib, darcha ochaman', 'Hamma donani oldinga chiqaraman', "Hech narsa qilib bo'lmaydi"], 0], mat,
      { fen: '3r2k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1', moves: ['Qxd8#'], note: "Farzin ruxni oladi va orqa qatorda mat bo'ladi. Qora shohning darchasi yo'q." }),
    T(3, 'mat', 'Matdan himoya', 'king white', "Raqibning mat tahdidini ko'rib, undan qutulishni o'rganasiz.",
      "<p>Har yurishdan oldin o'zingizdan so'rang: <b>raqib hozir yursa, mat qo'ya oladimi?</b> Ha bo'lsa, boshqa hamma ish kutib turadi.</p><p>Himoyaning yo'llari: mat qo'yadigan donani <b>urib olish</b>, uning yo'lini <b>to'sish</b>, shohga <b>joy ochish</b> yoki shohni oldindan olib qochish.</p>",
      ["Raqib mat bilan tahdid qilyapti. Birinchi navbatda nima qilasiz?", ['Tahdidni topaman va uni to\'xtataman', 'Farzin yutadigan yurishni qidiraman', 'Tezroq rokirovka qilaman'], 0], say('Raqib mat bilan tahdid qilyapti. Yagona himoyani toping.'),
      { fen: '6k1/5ppp/8/8/8/7P/1r3PP1/3R2K1 b - - 0 1', moves: ['h6'], note: "Oq Rd8 bilan mat qo'ymoqchi. Qora piyoda bir katak yuradi va shohga darcha ochadi." }),
    T(4, 'mat', 'Ikki yurishda mat', 'queen black', "Avval tayyorlovchi yurishni, keyin matni topishni o'rganasiz.",
      "<p>Ikki yurishda matda birinchi yurishdan keyin raqib <b>qanday javob bermasin</b>, siz mat qo'yasiz.</p><p>Avval shoh beradigan yurishlardan boshlang: raqibda javob kam qoladi. Topmasangiz, tinch yurishni qidiring: u shohning qochadigan kataklarini yopadi. Har bir javobni tekshirmaguningizcha yechim tugamagan.</p>",
      ["Ikki yurishda mat to'g'ri topilganini qanday bilasiz?", ['Raqibning har javobiga mat bor', 'Raqibning bitta javobiga mat bor', 'Birinchi yurish shoh beradi'], 0], say('Ikki yurishda mat: birinchi yurishni toping.'),
      { fen: '7k/8/5K2/8/8/8/8/R7 w - - 0 1', moves: ['Kf7', 'Kh7', 'Rh1#'], note: "Oq shoh qochish kataklarini yopadi. Qora shohda bitta yurish qoladi, keyin rux mat qo'yadi." }),
    T(5, 'mat', 'Farzin bilan mat', 'queen white', "Yolg'iz shohga farzin va shoh yordamida mat qo'yishni o'rganasiz.",
      "<p>Reja: farzin raqib shohini <b>chetga siqadi</b>, sizning shohingiz yordamga keladi, keyin mat.</p><p><b>Patdan ehtiyot bo'ling!</b> Raqib shohida yurish qolmasa-yu, shoh berilmagan bo'lsa, o'yin durang. Farzinni shohdan ot yurishi masofasida ushlab tursangiz, qatorma-qator siqish oson.</p>",
      ["Farzin bilan mat qo'yishda eng katta xavf nima?", ["Pat bo'lib qolishi", 'Farzinning sekin yurishi', "Raqibning rokirovkasi"], 0], mat,
      { fen: '4k3/8/3K4/8/8/8/6Q1/8 w - - 0 1', moves: ['Qg8#'], note: "Oq shoh d7 va e7 kataklarini yopgan. Farzin orqa qatorni va f7 ni oladi: mat." }),
    T(6, 'mat', 'Rux bilan mat', 'rook white', "Yolg'iz shohga rux bilan mat qo'yishni o'rganasiz.",
      "<p>Rux bilan mat faqat <b>doskaning chetida</b> bo'ladi. Shohingiz raqib shohining ro'parasiga, orada <b>bitta katak</b> qolib turadi, rux esa chetdan shoh beradi.</p><p>Kerakli holat chiqmasa, rux bilan <b>kutish yurishi</b> qiling: raqib shohi o'zi noqulay katakka boradi.</p>",
      ["Rux bilan mat qayerda bo'ladi?", ['Doskaning chetida', 'Doskaning markazida', 'Istalgan joyda'], 0], mat,
      { fen: '3k4/8/3K4/8/8/8/8/R7 w - - 0 1', moves: ['Ra8#'], note: "Shohlar ro'parama-ro'para, orada bitta katak. Rux chetdan shoh beradi: mat." }),
    T(7, 'mat', "Ikki og'ir dona bilan mat", 'rook black', "Ikki rux yoki rux va farzin bilan narvon usulida mat qo'yishni o'rganasiz.",
      "<p><b>Narvon usuli</b>: bitta dona qatorni yopib turadi, ikkinchisi keyingi qatorda shoh beradi. Donalar navbat bilan oldinga chiqadi, shoh yordami shart emas.</p><p>Raqib shohi ruxga yaqinlashib qolsa, uni shu qatorning <b>narigi chetiga</b> olib qoching.</p>",
      ["Narvon usulida raqib shohi ruxingizga yaqin keldi. Nima qilasiz?", ["Ruxni shu qatorning narigi chetiga olib qochaman", 'Ruxni qurbon qilaman', "Shohimni yuraman"], 0], mat,
      { fen: '8/4k3/R7/1R6/8/8/8/6K1 w - - 0 1', moves: ['Rb7+', 'Kd8', 'Ra8#'], note: "Bitta rux qatorni yopadi, ikkinchisi keyingi qatordan shoh beradi." }),
    T(8, 'takt', "Bog'lash", 'bishop white', "Raqib donasini orqasidagi qimmatroq donaga bog'lab, material yutishni o'rganasiz.",
      "<p><b>Bog'lash</b>: fil, rux yoki farzin raqib donasiga hujum qiladi, uning orqasida esa <b>qimmatroq dona yoki shoh</b> turadi. Oldingi dona qochsa, orqadagisi yo'qoladi.</p><p>Orqada shoh tursa, bog'langan dona umuman yurolmaydi. Bitta chiziqda turgan ikki donani qidiring.</p>",
      ["Bog'langan donaning orqasida shoh tursa, u yura oladimi?", ["Yo'q, chiziqdan chiqolmaydi", 'Ha, istalgan joyga', 'Faqat oldinga'], 0], say("Bog'lash bilan material yuting."),
      { fen: '4k3/8/8/4q3/8/8/5PPP/R4K2 w - - 0 1', moves: ['Re1'], note: "Rux farzinga hujum qildi, orqasida shoh. Farzin chiziqdan qocholmaydi. Ruxni olsa, shoh uni qaytarib oladi." }),
    T(9, 'takt', "Bog'langan donaga hujum", 'knight black', "Bog'langan donadan foydalanib material yutishni o'rganasiz.",
      "<p>Bog'langan dona <b>qocha olmaydi</b>, shuning uchun unga yana bir dona bilan hujum qiling. Eng yaxshisi <b>piyoda</b> bilan.</p><p>Bog'langan dona <b>yomon himoyachi</b>: u himoya qilayotgandek ko'ringan donani ko'pincha bemalol olish mumkin.</p>",
      ["Bog'langan otga nima bilan hujum qilish eng foydali?", ['Piyoda bilan', 'Farzin bilan', 'Shoh bilan'], 0], say("Bog'langan donadan foydalanib material yuting."),
      { fen: '4k3/8/8/4n3/8/8/3P2PP/4R1K1 w - - 0 1', moves: ['d4'], note: "Ot shohga bog'langan, qocholmaydi. Piyoda unga hujum qiladi va keyingi yurishda oladi." }),
    T(10, 'takt', 'Chiziqli hujum', 'rook white', "Oldindagi qimmat donani qochirib, orqasidagini olishni o'rganasiz.",
      "<p><b>Chiziqli hujum</b> bog'lashning teskarisi: oldinda <b>qimmat dona</b> (shoh yoki farzin), orqasida boshqa dona turadi. Oldingisi qochadi, orqadagisi sizniki.</p><p>Bir chiziqda turgan shoh va farzin, shoh va ruxni qidiring.</p>",
      ["Chiziqli hujumda oldinda qaysi dona turadi?", ['Qimmatrog\'i: shoh yoki farzin', 'Piyoda', "Farqi yo'q"], 0], say('Chiziqli hujum bilan material yuting.'),
      { fen: 'r7/8/8/3k4/8/8/P4P1P/5BK1 w - - 0 1', moves: ['Bg2+'], note: "Fil shohga shoh beradi. Shoh qochadi, orqasidagi rux olinadi." }),
    T(11, 'takt', 'Ochiq hujum', 'knight white', "Bitta yurish bilan ikki hujum yaratishni o'rganasiz.",
      "<p><b>Ochiq hujum</b>: siz bitta donani yurasiz, u yo'lni ochadi va <b>orqadagi</b> fil, rux yoki farzin hujumga chiqadi.</p><p>Yurgan donaning o'zi ham hujum qilsa yoki shoh bersa, raqib ikki tahdidga birdan javob berolmaydi.</p>",
      ["Ochiq hujumda kim hujum qiladi?", ["Yurgan dona ortidagi uzun dona", 'Faqat piyoda', 'Shoh'], 0], say('Ochiq hujum bilan material yuting.'),
      { fen: '4q1k1/5p1p/8/8/4N3/8/5PPP/4R1K1 w - - 0 1', moves: ['Nf6+'], note: "Ot shoh beradi va yo'lni ochadi: rux farzinga hujum qiladi." }),
    T(12, 'takt', "Qo'sh hujum", 'knight white', "Bitta dona bilan ikki nishonga birdan hujum qilishni o'rganasiz.",
      "<p><b>Qo'sh hujum</b>: bitta dona birdan <b>ikki nishonga</b> hujum qiladi. Raqib bittasini qutqaradi, ikkinchisi sizniki.</p><p>Avval nishonlarni sanang: shoh, farzin, <b>himoyasiz</b> donalar. Keyin ikkalasiga yetadigan va siz uchun xavfsiz katakni qidiring.</p>",
      ["Qo'sh hujum uchun eng yaxshi nishonlar qaysilar?", ['Shoh va himoyasiz donalar', 'Himoyalangan piyodalar', "Faqat fillar"], 0], say("Qo'sh hujum bilan material yuting."),
      { fen: 'r3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1', moves: ['Nc7+'], note: "Ot shohga ham, ruxga ham hujum qildi. Shoh qochadi, rux olinadi." }),
    T(13, 'end', 'Kvadrat qoidasi', 'pawn white', "Shoh piyodaga yetib oladimi, sanamasdan bilishni o'rganasiz.",
      "<p>Piyodadan farzin bo'ladigan katakkacha <b>kvadrat</b> chizing. Raqib shohi o'z navbatida shu kvadrat ichiga kira olsa, piyodani ushlaydi. Kirolmasa, piyoda farzin bo'ladi.</p><p>Boshlang'ich joydagi piyoda birinchi yurishda <b>ikki katak</b> yuradi: kvadratni bitta oldingi qatordan chizing.</p>",
      ["Raqib shohi kvadrat ichida. Piyodani ushlay oladimi?", ['Ha, ushlaydi', "Yo'q, kech qoldi"], 0], say(''),
      { fen: '8/8/8/2P4k/8/8/8/7K w - - 0 1', moves: ['c6'], note: "Kvadrat c5 dan c8 gacha: c, d, e, f ustunlari. Qora shoh h5 da, tashqarida: piyoda farzin bo'ladi." }),
    T(14, 'end', 'Oppozitsiya', 'king black', "Shoh va piyoda endshpilida shohlar kurashini o'rganasiz.",
      "<p>Shohlar bir chiziqda, orada <b>bitta katak</b> bo'lib tursa, bu <b>oppozitsiya</b>. U navbat <b>raqibda</b> bo'lgan tomonniki: raqib yon berishga majbur.</p><p>Piyodasi bor tomon shohini piyoda <b>oldiga</b> olib chiqadi. Himoyadagi tomon oppozitsiyani olib, durang saqlaydi.</p>",
      ["Shohlar orasida bitta katak bor. Oppozitsiya kimda?", ["Navbat raqibida bo'lgan tomonda", 'Navbat o\'zida bo\'lgan tomonda', 'Piyodasi bor tomonda'], 0], (x) => (x.fen.split(' ')[1] === 'w' ? 'Oqlar yuradi. Yutadigan yagona yurishni toping.' : 'Qoralar yuradi. Durangni saqlaydigan yagona yurishni toping.'),
      { fen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1', moves: ['Ke6'], note: "Oq shoh oldinga chiqdi va oppozitsiyani oldi. Qora shoh yon beradi, piyoda o'tadi." }),
    T(15, 'end', 'Piyoda endshpili', 'pawn black', "Faqat shoh va piyodalar qolganda yutadigan yurishni topishni o'rganasiz.",
      "<p>Piyoda endshpilida <b>har yurish hal qiladi</b>. Avval sanang: kim tezroq farzin bo'ladi, raqib shohi o'tgan piyodangizni ushlay oladimi?</p><p>Shoh endi kuchli dona: uni oldinga olib chiqing. Shoshib piyoda yurmang, piyoda orqaga qaytmaydi.</p>",
      ["Piyoda endshpilida shohni qanday ishlatasiz?", ['Oldinga, piyodalarga olib chiqaman', 'Burchakka yashiraman', 'Joyidan qimirlatmayman'], 0], say('Yutadigan yagona yurishni toping.'),
      { fen: '8/1k6/8/1K6/8/1P6/8/8 w - - 0 1', moves: ['b4'], note: "Bitta kutish yurishi: endi navbat qorada, oppozitsiya oqda. Qora shoh yon beradi va oq shoh oldinga o'tadi." }),
    T(16, 'deb', 'Debyutdagi xato', 'pen', "Partiya boshida raqibning xatosidan foydalanishni o'rganasiz.",
      "<p>Raqibning <b>oxirgi yurishiga</b> qarang. U nimani ochib qo'ydi? Qaysi donasi himoyasiz qoldi? Debyutdagi xatolar ko'pincha shu ikki savol bilan topiladi.</p><p>Urishdan oldin tekshiring: donani olganingizdan keyin raqib sizni qaytarib ura oladimi yoki mat qo'ya oladimi?</p>",
      ["Debyutda raqib yurdi. Birinchi savolingiz qaysi?", ["Bu yurish nimani ochib qo'ydi?", 'Qachon farzin almashaman?', "Nechta piyodam bor?"], 0], say("Raqibning oxirgi yurishi xato. Material yutadigan yurishni toping."),
      { fen: 'rnbqkb1r/pppp1ppp/8/4p3/4n3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 1', moves: ['Nxe4'], note: "Qora ot piyodani oldi, lekin e4 da himoyasiz qoldi. Uni olamiz." })
  ];
};
