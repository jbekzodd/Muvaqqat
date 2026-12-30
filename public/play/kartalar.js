/* Kartalar, unvonlar, davlatlar va ko'rinishlar: sahifa va server uchun bitta ro'yxat. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.LivoKarta = m; })(typeof self !== 'undefined' ? self : this, () => {
  // LIVO unvonlari (rasmiy FIDE unvoni emas). Kamida 10 ta o'yindan keyin beriladi
  const UNVON = [[2200, 'LIVO grossmeysteri', 'gm'], [2000, 'Katta usta', 'ku'], [1850, 'Usta', 'us'], [1700, 'Ustalikka nomzod', 'un'], [1600, "1-razryad", 'r1'], [1500, "2-razryad", 'r2'], [1400, '3-razryad', 'r3'], [0, 'Shogird', 'sh']];
  const unvonOf = (r, games = 0) => { if (games < 10) return null; const u = UNVON.find((x) => (r || 0) >= x[0]); return { from: u[0], n: u[1], k: u[2] }; };
  const keyingiUnvon = (r) => { const i = UNVON.findIndex((x) => (r || 0) >= x[0]); return i > 0 ? { from: UNVON[i - 1][0], n: UNVON[i - 1][1] } : null; };
  const DAVLAT = { UZ: "O'zbekiston", KZ: "Qozog'iston", KG: "Qirg'iziston", TJ: 'Tojikiston', TM: 'Turkmaniston', RU: 'Rossiya', TR: 'Turkiya', AZ: 'Ozarbayjon', KR: 'Janubiy Koreya', US: 'AQSH', DE: 'Germaniya', GB: 'Buyuk Britaniya', FR: 'Fransiya', IT: 'Italiya', PL: 'Polsha', UA: 'Ukraina', SE: 'Shvetsiya', NO: 'Norvegiya', HU: 'Vengriya', AE: 'BAA', IN: 'Hindiston', CN: 'Xitoy', JP: 'Yaponiya', XX: 'Boshqa davlat' };
  const VILOYAT = ['Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Xorazm', 'Namangan', 'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo'];
  // Ko'rinishlar: bepul bitta, Pro va Max'da qo'shimcha
  const FON = [{ id: 'tun', n: "To'q ko'k", tier: 'free', c: ['#1b2658', '#10162b'] }, { id: 'orol', n: 'Zumrad orol', tier: 'pro', c: ['#0d6a5c', '#08201f'] }, { id: 'shafaq', n: 'Shafaq', tier: 'pro', c: ['#8a3a72', '#22123a'] }, { id: 'koinot', n: 'Koinot', tier: 'max', c: ['#5630c4', '#0b0a26'] }, { id: 'olov', n: "Lochin", tier: 'max', c: ['#a43c2a', '#23101c'] }];
  const KUCH = { debyut: ['Debyut', "Debyutda ko'p adashyapsiz. Bitta debyutni tanlab, \"Debyut repertuarlarim\"da har kuni takrorlang."], orta: ["O'rta o'yin", "O'rta o'yinda reja yetishmayapti. Yurishdan oldin eng yomon turgan donangizni toping va uni yaxshilang."], endshpil: ['Endshpil', "Endshpilda ochko yo'qotyapsiz. Shoh va piyoda endshpillaridan boshlang, shohingizni erta markazga chiqaring."], hushyor: ['Hushyorlik', "Donalarni bekorga berib qo'yyapsiz. Har yurishdan oldin so'rang: raqib endi nimani oladi?"], topqir: ['Topqirlik', "Eng yaxshi yurishni ko'p o'tkazib yuboryapsiz. Har kuni 5-10 ta masala yeching."], barqaror: ['Barqarorlik', "Bir o'yin zo'r, bir o'yin bo'sh chiqyapti. Charchaganda o'ynamang, sekinroq vaqtni tanlang."] };
  // Grossmeysterlar: faqat aniq ma'lum faktlar. d: davlat bayrog'i (tarixiy davlat bo'lsa ko'rsatilmaydi)
  const GM_HAR = 5; // har shuncha g'alabaga bitta karta
  const GM = [
    { id: 'carlsen', n: 'Magnus Carlsen', d: 'NO', daraja: 'afsona', dona: 'king', fakt: "Jahon chempioni, 2013-2023. Tarixdagi eng yuqori reyting: 2882.", us: "Endshpilda suvdan quruq chiqadi" },
    { id: 'kasparov', n: 'Garri Kasparov', d: null, daraja: 'afsona', dona: 'queen', fakt: "Jahon chempioni, 1985-2000. Eng yuqori reytingi 2851.", us: "Hujum va chuqur debyut tayyorgarligi" },
    { id: 'fischer', n: 'Bobbi Fisher', d: 'US', daraja: 'afsona', dona: 'king', fakt: "Jahon chempioni, 1972-1975. Eng yuqori reytingi 2785.", us: "Aniq va murosasiz o'yin" },
    { id: 'tal', n: 'Mixail Tal', d: null, daraja: 'afsona', dona: 'knight', fakt: "Jahon chempioni, 1960-1961. Laqabi: Rigalik sehrgar.", us: "Qurbonliklar va kombinatsiyalar" },
    { id: 'abdusattorov', n: 'Nodirbek Abdusattorov', d: 'UZ', daraja: 'nodir', dona: 'king', fakt: "Rapid bo'yicha jahon chempioni, 2021: 17 yoshida. 2022-yilgi olimpiada g'olibi.", us: "Sovuqqonlik va kuchli hisob" },
    { id: 'sindarov', n: 'Javohir Sindarov', d: 'UZ', daraja: 'nodir', dona: 'rook', fakt: "2025-yilgi Jahon kubogi g'olibi, 2022-yilgi olimpiada chempioni.", us: "Tez va dadil o'yin" },
    { id: 'qosimjonov', n: 'Rustam Qosimjonov', d: 'UZ', daraja: 'nodir', dona: 'bishop', fakt: "2004-yilda FIDE jahon chempioni bo'lgan.", us: "Puxta debyut tayyorgarligi" },
    { id: 'karpov', n: 'Anatoliy Karpov', d: null, daraja: 'nodir', dona: 'rook', fakt: "Jahon chempioni, 1975-1985.", us: "Raqibni sekin-asta siqib qo'yadi" },
    { id: 'capablanca', n: 'Xose Raul Kapablanka', d: null, daraja: 'nodir', dona: 'bishop', fakt: "Jahon chempioni, 1921-1927.", us: "Sodda va toza endshpil" },
    { id: 'anand', n: 'Vishvanatan Anand', d: 'IN', daraja: 'nodir', dona: 'knight', fakt: "Jahon chempioni, 2007-2013. Hindistonning birinchi grossmeysteri.", us: "Tez fikrlash" },
    { id: 'polgar', n: 'Yudit Polgar', d: 'HU', daraja: 'nodir', dona: 'queen', fakt: "Tarixdagi eng kuchli shaxmatchi ayol, eng yuqori reytingi 2735.", us: "Shohga keskin hujum" },
    { id: 'gukesh', n: 'Gukesh Dommaraju', d: 'IN', daraja: 'nodir', dona: 'king', fakt: "2024-yilda 18 yoshida jahon chempioni bo'lgan.", us: "Chuqur hisob va bardosh" },
    { id: 'kramnik', n: 'Vladimir Kramnik', d: null, daraja: 'oddiy', dona: 'rook', fakt: "Jahon chempioni, 2000-2007. 2000-yilda Kasparovni yenggan.", us: "Berlin himoyasi va mustahkam o'yin" },
    { id: 'nakamura', n: 'Hikaru Nakamura', d: 'US', daraja: 'oddiy', dona: 'knight', fakt: "AQSH chempionatini bir necha bor yutgan, blitsning eng kuchlilaridan.", us: "Blits va himoya" },
    { id: 'caruana', n: 'Fabiano Karuana', d: 'US', daraja: 'oddiy', dona: 'bishop', fakt: "Eng yuqori reytingi 2844. 2018-yilda jahon chempionligi uchun o'ynagan.", us: "Aniq hisob" },
    { id: 'ding', n: 'Ding Liren', d: 'CN', daraja: 'oddiy', dona: 'queen', fakt: "Jahon chempioni, 2023-2024. Xitoyning birinchi jahon chempioni.", us: "Moslashuvchan o'rta o'yin" }
  ];
  const DARAJA = { oddiy: 'Oddiy', nodir: 'Nodir', afsona: 'Afsona' };
  // ISO kodidan bayroq rasmi
  const bayroq = (c) => (/^[A-Z]{2}$/.test(c || '') ? `/play/bayroq/${c.toLowerCase()}.svg` : null);
  return { UNVON, unvonOf, keyingiUnvon, DAVLAT, VILOYAT, FON, KUCH, GM, GM_HAR, DARAJA, bayroq };
});
