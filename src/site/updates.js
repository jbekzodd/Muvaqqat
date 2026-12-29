/**
 * "Yangilanishlar" sahifasi: har bir chiqarilgan yangilanish ro'yxati.
 * Yangi narsa joylanganda shu ro'yxatning boshiga bitta qator qo'shiladi.
 */

const UPDATES = [
  { date: '2026-12-29', title: "Raqib repertuari va video tahlil o'quvchilarga ochiq", items: [
    "Maktab o'quvchilari Play'da raqibining debyutlari, uslubi va xatolarini ko'ra oladi.",
    "Maktab o'quvchisi kuniga 2 ta partiyasiga ovozli video tahlil oladi: botga partiya havolasini yoki yozuvini yuborsa bo'ldi.",
  ] },
  { date: '2026-12-29', title: "Kitob topshiriqlari: bet raqami va yangi mashqlar", items: [
    "Har topshiriqda kitobning nechanchi beti ekani va sarlavhasi ko'rinadi.",
    "Plus kitobi yangilandi: har mavzuga bir nechta bet, mashqlari qiyinroq, matdan himoya mashqlari almashtirildi.",
  ] },
  { date: '2026-12-29', title: "Sahifalar tezroq ochiladi", items: [
    "Play, Maktab va jonli dars sahifalari yengillashdi: ikkinchi marta ochganda deyarli kutilmaydi.",
    "\"Eng zo'r partiyalar\" ro'yxati darrov chiqadi.",
  ] },
  { date: '2026-12-29', title: "Play: yangi ko'rinish", items: [
    "Bosh ekranda har kuni bir yurishda mat masalasi, ostida vaqtlar. Vaqtni bossangiz, o'yin boshlanadi.",
    "Donalar va doska yangidan chizildi: uch xil dona, to'rt xil doska va 3D ko'rinish bor.",
    "O'yin tugagach natija butun ekranda chiqadi, o'z kuyimiz bilan. Ovozini shu yerning o'zida o'chirsa bo'ladi.",
    "Botlarning reytingi har reytingli o'yindan keyin o'zgaradi, o'yin orasida qisqa gap yozadi. Gapini sozlamadan o'chirsa bo'ladi.",
    "Profilda sokin musiqa bor, sozlamadan yoqiladi va o'chiriladi.",
    "Yurishlar yozuvida harf o'rniga dona rasmi turadi.",
  ] },
  { date: '2026-12-29', title: "Tangalar tartibi va barqaror jonli dars", items: [
    "Tanga ustiga bosilsa, nima uchun nechta tanga berilishi, bugun nechta yig'ilgani va qayerdan olingani ko'rinadi.",
    "Tanga darsga qatnashish, uy vazifa, to'liq yechilgan mavzu, dars videosi va masalalar uchun beriladi. Reytingda shu oyda yig'ilgan tangalar turadi.",
    "Internet kamerani o'tkazmasa ham, ustoz va o'quvchi bir-birini eshitadi: ovoz zaxira yo'l bilan boradi.",
    "Darsdan chiqqan o'quvchi ro'yxatda qolib ketmaydi, qaytib kirsa o'z joyidan davom etadi.",
    "\"Xatolarim\" va partiya tahlili tezroq ochiladi.",
    "Kompyuterda o'yin paytidagi chat doskaning yonida to'liq ko'rinadi.",
  ] },
  { date: '2026-12-29', title: "Darsda har kim o'z tezligida yechadi", items: [
    "Jonli darsda kitob mashqlari har o'quvchining o'z ekranida ochiladi. Javob darrov tekshiriladi, keyingi mashq o'zi chiqadi.",
    "Yechilganlari saqlanadi: keyingi darsda yoki uyda har kim o'zi qolgan mashqdan davom etadi.",
    "Ustoz kim nechta yechganini va kimga yordam kerakligini darsning o'zida ko'radi.",
    "Rasmdagi javob strelka yoki doira bilan chizilgan bo'lsa ham o'qiladi. Aniq ko'rinmasa, bot \"xato\" demaydi, qayta so'raydi.",
  ] },
  { date: '2026-12-28', title: "Jonli darsni yozib olish", items: [
    "Ustoz jonli darsni yozib oladi: doska, yurishlar, kameralar va ovoz bitta videoda.",
    "Yozuv dars tugagach Telegram'ga keladi. Tushunmay qolgan mavzuni guruh o'quvchilari qayta ko'rib oladi.",
    "Dars yozuvi shartlari ro'yxatdan o'tishda va ilovaning Profil bo'limida turadi.",
  ] },
  { date: '2026-12-27', title: "Donani bosib yurish, tahlil foizi va kitobdan uyga vazifa", items: [
    "Donani surish ham, bosib keyin katakni bosish ham birdek ishlaydi.",
    "O'yin kartasidan kirganda Telegram'ning yuborish oynasi endi o'zi ochilmaydi.",
    "Partiya tahlil bo'layotganda ot animatsiyasi va necha foizi tayyorligi ko'rinadi.",
    "Kitobdagi QR kod orqali uyga vazifa: mashqlar ilovada ochiladi, javoblar darrov tekshiriladi.",
  ] },
  { date: '2026-12-26', title: "Xatolarim va partiya videosi", items: [
    "Yangi bo'lim \"Xatolarim\": o'z partiyalaringizdagi xatolar masala bo'lib chiqadi. Uch urinish, yordam va o'zbekcha izoh bor. Har kim faqat o'zinikini ko'radi.",
    "O'yindan keyin Telegram'ga butun partiya ovozli video bo'lib keladi: yurish tovushlari, xato va ajoyib yurishga effekt, oxirida natija kuyi. Tagida xulosa va \"Tahlilni ochish\" tugmasi.",
    "Aniqlik foizi Lichess formulasi bilan hisoblanadi: Telegram'da, tahlil sahifasida va doskada bir xil.",
    "Baho grafigida eng muhim burilish nuqtalari raqam bilan belgilangan, bossangiz o'sha yurish ochiladi.",
    "Tahlil ro'yxatida Chess.com, Lichess va LIVO partiyalari o'ynalgan vaqti bilan. Hammasi LIVO ichida ochiladi.",
    "Bosh ekranda Chess.com hisobini ham ulash mumkin.",
  ] },
  { date: '2026-12-26', title: "Yangi dars xonasi", items: [
    "Jonli darsda studiya: boblar, variantlar, izohlar, doska tahriri, tahlil taxtasi va debyutlar bazasi.",
    "Hammaga bitta savol: har o'quvchi o'z doskasida javob beradi, keyin javoblar birga ko'riladi.",
    "Tahlil navbati qotib qolmaydi: osilgan dvigatel o'zi almashadi, bot yurishi tahlilni kutmaydi.",
  ] },
  { date: '2026-12-26', title: "O'rganish natijalari va tez ochilish", items: [
    "O'rganish testlari natijasi saqlanadi: ustoz ko'radi, o'quvchi boshqa telefondan kirsa ham o'rni yo'qolmaydi.",
    "Tugagan o'yin ochilganda doska darrov ko'rinadi.",
    "Sayt bosh sahifasining tepasida bepul diagnostika darsiga yozilish tugmasi.",
  ] },
  { date: '2026-12-25', title: "Vaqt tahlili va chuqurroq dvigatel", items: [
    "Har yurishga ketgan vaqt yurish yonida ko'rinadi, vaqt sarfi alohida chizmada.",
    "Telegram xabarida o'yin sur'ati: tez o'ynadingiz, o'rta me'yorda yoki ko'p o'ylayapsiz. Partiyaning vaqtiga qarab baholanadi.",
    "Chess.com partiyalari Maktabdagi tahlilda ham ochiladi, yangi partiya tezroq topiladi.",
    "Belgilar aniqroq: shubhali yurishlar ikkinchi marta, chuqurroq tekshiriladi, nazariya yurishlariga xato belgisi qo'yilmaydi.",
    "Har yurishga o'zbekcha izoh va baho grafigi.",
    "\"Tahlilni ochish\" tugmasi tahlilni bir bosishda ochadi.",
    "O'yin tugagach yangi natija ekrani: natija, vaqt sarfi va \"O'yinni tahlil qilish\" tugmasi.",
  ] },
  { date: '2026-12-25', title: "Raqib kartasi", items: [
    "Raqibni ism-familiyasi bilan izlash: FIDE ro'yxati, Lichess va Chess.com'dagi o'xshash niklar, kerak bo'lsa Google (LIVO Max).",
    "Raqib kartasi: uslubi, debyutlari, xavfli va zaif tomonlari, eng yomon partiyalari. Hammasi o'z partiyalaridan.",
    "Yutish imkoni foizda va ikkalangizning solishtiruvingiz. Raqib kuchli bo'lsa, ochiq aytiladi.",
    "\"Mening kartam\": Lichess, Chess.com va FIDE reytinglaringiz bir joyda, umumiy daraja bilan.",
    "Musobaqa partiyalari va PGN fayl qo'shiladi, o'yin turini tanlash mumkin.",
  ] },
  { date: '2026-12-25', title: "Yangi musobaqa repertuari", items: [
    "Raqibni Lichess, Chess.com yoki FIDE ID orqali o'rganing: partiyalari qo'shib tahlil qilinadi (LIVO Max).",
    "Raqibga qarshi tayyor variant: doskada yurishma-yurish, Stockfish 19 bilan tekshirilgan.",
    "Raqibning xatolari doskada: qayerda xato qilgan, nima yaxshiroq edi, qaysi xato takrorlanadi.",
    "Egizak bot: debyutda raqibingizning yurishlarini, keyin uning kuchida o'ynaydi.",
    "Lichess hisobini ulash ishonchliroq bo'ldi.",
  ] },
  { date: '2026-12-24', title: "Tez tahlil, Stockfish 19 va yangi testlar", items: [
    "Chess.com va Lichess'dagi partiyalaringiz tahlili botga o'zi keladi: aniqlik, yurishlar jadvali va eng muhim xato bitta rasmda. Hisobni /ulash orqali ulaysiz (LIVO Max).",
    "\"Oxirgi partiyam\" tugmasi: oxirgi partiyangizni xohlagan paytda tahlil qildirasiz.",
    "Dvigatel yangilandi: tahlil va botlar endi Stockfish 19 bilan ishlaydi.",
    "Maktab ilovasida O'rganish bo'limi yangilandi: har mavzuda test bor.",
    "LIVO Chess Play'da promo kod kiritish mumkin.",
    "Ochiq o'yinlar ro'yxati, bir nechta oldindan yurish va o'yindan keyin erkin doska.",
  ] },
  { date: '2026-12-13', title: 'Musobaqalar, ariza formasi, Maktab animatsiyasi', items: [
    "LIVO Chess Play'da \"Jonli va onlayn\" musobaqalar: viloyat, oy va yosh bo'yicha saralash.",
    "Ustozlar musobaqa e'lon qila oladi, e'lon tasdiqlangach chiqadi. Tur jadvallari rasm sifatida qo'shiladi.",
    "LIVO Chess Maktab ilovasida Musobaqalar tugmasi va yangi kirish animatsiyasi.",
    "Kurs sahifasida pastki tugmalar: LIVO Chess Play, LIVO Chess Maktab, Kursga yozilish.",
    "Kursga yozilish formasi: ism, yosh, telefon, onlayn yoki oflayn. Ariza ustozga darhol boradi.",
    "\"Bot bilan\" tugmasida belgi yozuv ustiga chiqmaydi.",
    "Tangalar adolatliroq: odam bilan o'yinda yutish +3, durang +2, mag'lubiyat +1, kuniga 15 tagacha. Bot bilan o'yin tanga bermaydi.",
    "Maktabda yordamsiz yechilgan masala +1 tanga, kuniga 10 tagacha.",
  ] },
  { date: '2026-12-13', title: 'Google uchun ochiq sahifalar', items: [
    "Onlayn shaxmat kursi sahifalari: o'zbek (lotin va kirill), rus, ingliz va nemis tillarida.",
    "Ota-onalar uchun savol-javoblar, onlayn dars haqida.",
  ] },
  { date: '2026-12-13', title: 'Tezroq va qulayroq Play', items: [
    "Telegram Desktop va macOS'da to'liq ekran.",
    "Botlar odamga o'xshab o'ynaydi, AI yordamchi maslahat beradi.",
  ] },
  { date: '2026-12-12', title: 'Yangi dizayn va logotip', items: [
    "To'q yashil dizayn, yangi ot logotipi, kirish animatsiyasi.",
    "O'quvchilar uchun kuniga 50 ta masala, uy vazifasini rasm bilan yuborish.",
    "Tahlil doskasida 3 ta dvigatel varianti.",
  ] },
];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => { const [y, m, dd] = d.split('-'); return `${+dd}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][+m - 1]}, ${y}`; };

const render = ({ site = '' } = {}) => `<!doctype html>
<html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Yangilanishlar — LIVO Chess: shaxmat boti va onlayn o'yin yangiliklari</title>
<meta name="description" content="LIVO Chess Maktab va LIVO Chess Play'dagi yangiliklar: partiya tahlili, onlayn o'yin, masalalar va dars xonasiga nima qo'shilgani.">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${esc(site)}/yangilanishlar">
<link rel="icon" href="/brand/favicon-64.png">
<style>
  :root { --bg:#07110a; --surface:#0e1a12; --line:#213426; --text:#eef3ef; --muted:#8fa596; --lime:#5bea3a; }
  body { margin:0; background:var(--bg); color:var(--text); font:500 16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  main { max-width:720px; margin:0 auto; padding:22px 20px 48px; }
  a { color:var(--muted); } .brand { display:flex; align-items:center; gap:10px; color:var(--text); text-decoration:none; font-weight:800; font-size:18px; }
  .brand img { width:40px; height:40px; border-radius:11px; }
  h1 { font-size:30px; margin:26px 0 6px; } .sub { color:var(--muted); margin:0 0 20px; }
  .u { position:relative; background:var(--surface); border:1px solid var(--line); border-radius:18px; padding:16px 18px; margin:12px 0; }
  .u time { color:var(--lime); font-weight:800; font-size:13px; } .u h2 { font-size:18px; margin:2px 0 8px; }
  ul { margin:0; padding-left:20px; } li { margin:4px 0; }
</style></head>
<body><main>
  <a class="brand" href="/"><img src="/brand/logo-156.webp" alt="LIVO Chess" width="40" height="40">LIVO Chess</a>
  <h1>Yangilanishlar</h1>
  <p class="sub">LIVO Chess Maktab va LIVO Chess Play'ga nima qo'shildi.</p>
${UPDATES.map((u) => `  <section class="u"><time datetime="${u.date}">${fmt(u.date)}</time><h2>${esc(u.title)}</h2><ul>${u.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('\n')}
  <p class="sub" style="margin-top:24px"><a href="/kurs">Onlayn shaxmat kursi</a> · <a href="/">Bosh sahifa</a></p>
</main></body></html>`;

module.exports = { UPDATES, render };
