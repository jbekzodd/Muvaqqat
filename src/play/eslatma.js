/**
 * Kunlik eslatma: bugun ilovaga kirmagan o'yinchiga kechqurun bitta xabar (rasm, qisqa matn, bitta asosiy tugma).
 * - Kechqurun 18:30 da bitta; bugun kirgan odamga yuborilmaydi. 21:00 da yana bitta faqat hisobi kuyayotganlarga.
 * - Javobsiz qolsa siyraklashadi (KUNLAR), oxirida to'xtaydi. Ilovaga kirsa, hisob boshidan.
 * - O'yinchi xabardagi tugma yoki Profil sozlamasidan o'chiradi.
 * - Faqat shu modul ishga tushgandan keyin ilovaga kirgan o'yinchilar hisobga olinadi: eski ro'yxatga ommaviy xabar ketmaydi.
 * play_kv: ns 'tashrif', kalit — o'yinchi id: { d: oxirgi kun, s: ketma-ket kunlar, off, tg, o: bosqich -> nechta xabar ketgan (almashish uchun) }
 */
const path = require('path');
const kv = require('../services/kv');
const logger = require('../utils/logger');

const NS = 'tashrif';
const KUNLAR = [1, 2, 3, 5, 8, 14, 30]; // oxirgi kirishdan necha kun o'tgach yoziladi
const kun = (t = Date.now()) => new Date(t + 5 * 3600e3).toISOString().slice(0, 10);
const farq = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Tashrifni hisoblash (sof funksiya): bugun ikkinchi marta kirsa o'zgarmaydi
const keldi = (x, bugun) => { const o = x || {}; if (o.d === bugun) return o; return { ...o, d: bugun, s: o.d && farq(o.d, bugun) === 1 ? (o.s || 1) + 1 : 1 }; };

const seen = async (player) => {
  const old = await kv.get(NS, player.id); const n = { ...keldi(old, kun()), tg: Number(player.telegram_id) };
  if (!old || old.d !== n.d || old.tg !== n.tg) await kv.put(NS, player.id, n);
  const yoq = old?.d ? farq(old.d, n.d) : 0; // necha kundan keyin qaytdi: ilova "yarashdik" deb kutib oladi
  return { ...n, yoq };
};
const setOff = async (id, off) => { const x = { ...(await kv.get(NS, id) || {}), off: !!off }; await kv.put(NS, id, x); return x; };

/**
 * Botning kayfiyati: kirmagan kun ko'paygan sari o'zgaradi. Har bosqichda bir nechta matn bor, navbat bilan almashadi.
 * Kechqurun: 1 kun — xushchaqchaq, 2 — hazil, 3 — xafa, 5 — jahli chiqqan, 8 — portlagan, 14 — sog'ingan, 30 — xayrlashuv.
 * Kech (21:00): faqat 3 kundan beri qoldirmay kirgan, bugun esa hali kirmagan odamga oxirgi ogohlantirish.
 */
const X = (rasm, v, tugma, matn) => ({ rasm, v, tugma, matn });
const BOSQICH = {
  ketma: (s) => [
    X('olov', 'puzzle', '🔥 Davom ettirish', `🔥 <b>${s} kun ketma-ket kirdingiz. Bugun uzilib qolmasin.</b>\nBir daqiqaga kiring, hisob davom etadi.`),
    X('olov', 'puzzle', `🔥 ${s + 1}-kunni ochish`, `🔥 <b>Kecha ${s}-kun edi. Bugun ${s + 1}-kun bo'ladimi?</b>\nBir daqiqa yetadi.`),
    X('vaqt', 'plan', '✅ Bugunni belgilash', `⏰ <b>${s} kundan beri qoldirmay kiryapsiz.</b>\nBugungi vazifalar ham sizni kutib turibdi.`)
  ],
  kech: (s) => [
    X('jahl', 'puzzle', '🔥 Hisobni saqlash', `😤 <b>Soat to'qqiz bo'ldi, siz esa hali yo'qsiz.</b>\n${s} kun qoldirmay kirdingiz, yarim tunda bu hisob kuyadi. Hozir kirsangiz, ulgurasiz.`),
    X('jahl', 'puzzle', "🧩 Bo'pti, kirdim", `😤 <b>${s} kun yig'ib, bir kechada kuydirmoqchimisiz?</b>\nMen bunga qarab turolmayman. Bir daqiqaga kiring.`),
    X('vaqt', 'puzzle', '⏰ Ulguraman', `⏰ <b>Yarim tungacha uch soat qoldi.</b>\n${s} kun qoldirmay kirgansiz. Bir daqiqaga kirsangiz, hisob saqlanadi.`)
  ],
  1: () => [
    X('vaqt', 'plan', '✅ Vazifalarni ochish', "⏰ <b>Bugungi vazifalar hali turibdi.</b>\nBirini bajaring, tanga oling. Eng osoni bitta masala."),
    X('ot', '', '♟ Bir partiya', "♞ <b>Bugun hali bitta ham yurish qilmadingiz.</b>\nBesh daqiqalik bitta o'yin, keyin bemalol dam oling."),
    X('shoh', 'puzzle', '🧩 Masalani ochish', "🧩 <b>Bugungi masala hali yechilmagan.</b>\nBir qarang, balki yechimi darrov ko'zingizga tashlanar.")
  ],
  2: () => [
    X('uyqu', '', "♞ Uyg'otish", "😴 <b>Otingiz sizni kutib uxlab qoldi.</b>\nUyg'otish uchun bitta yurish yetadi."),
    X('shoh', 'puzzle', '🧩 Shohni qutqarish', "🧩 <b>Shohingiz ikki kundan beri shoh ostida turibdi.</b>\nQutqaradigan yurishni faqat siz topasiz."),
    X('ot', '', '♟ Oldinga', "♟ <b>Piyodangiz ikki kundan beri bitta katakda turibdi.</b>\nO'zi yurolmaydi, siz kerak.")
  ],
  3: () => [
    X('xafa', '', '🤝 Yarashamiz', "😒 <b>Uch kun bo'ldi. Men xafaman.</b>\nTeskari o'girilib oldim. Bitta o'yin o'ynasangiz, yarashamiz."),
    X('xafa', 'puzzle', '🧩 Kechirim so\'rash', "😒 <b>Yo'q, xafa emasman. Shunchaki gaplashgim yo'q.</b>\nBitta masala yechsangiz, balki o'ylab ko'rarman."),
    X('ot', '', "♟ O'yinga qaytish", "♞ <b>Otingiz egarlangan, chavandozi yo'q.</b>\nUch kundan beri kutyapti. Bitta 5 daqiqalik o'yin yetadi.")
  ],
  5: () => [
    X('jahl', '', '♟ Raqib bo\'laman', "😤 <b>Besh kun! Men bu yerda yolg'iz o'ynayapman.</b>\nO'zimni o'zim mot qildim. Keling, raqib bo'ling."),
    X('jahl', 'puzzle', '♛ Ferzni qutqarish', "😤 <b>Besh kundan beri jahlimni bosib turibman.</b>\nHozir kirmasangiz, ferzingizni yashirib qo'yaman."),
    X('jahl', 'plan', '✅ Hozir bajaraman', "😤 <b>Vazifalar turibdi, men turibman, siz qanisiz?</b>\nBittasini bajaring, shunda jim bo'laman.")
  ],
  8: () => [
    X('portladi', '', '♜ Donalarni terish', "🌋 <b>Bo'ldi, sabrim tugadi!</b>\nSakkiz kun kutdim va doskani ag'darib yubordim. Kelib terib bering."),
    X('portladi', '', '♟ Tinchlantirish', "🌋 <b>Burnimdan tutun chiqyapti.</b>\nSakkiz kun bo'ldi. Bitta o'yinsiz tinchlanmayman.")
  ],
  14: () => [
    X('yosh', '', '♞ Men qaytdim', "😢 <b>Baqirganim uchun uzr. Sizni sog'indim.</b>\nIkki hafta bo'ldi, reytingingiz joyida turibdi."),
    X('yosh', 'puzzle', '🧩 Bitta masala', "😢 <b>Jahlim ham qolmadi, faqat sog'inch qoldi.</b>\nIkki haftadan beri doskangizda yurish yo'q.")
  ],
  30: () => [
    X('yosh', '', '♟ Bir partiya', "♞ <b>Bir oy bo'ldi. Bu oxirgi eslatmam.</b>\nXohlagan payt qayting, donalar terilgan.")
  ]
};
const debyut = (rep) => X('ot', 'rep', '♞ Takrorlash', `♞ <b>Bugun ${rep} ta debyut variantingiz takrorlanadi.</b>\nHozir qaytarsangiz, keyingi o'yinda qo'lingiz o'zi yuradi.`);

/** Bugun shu o'yinchiga qaysi xabar? null — yozilmaydi. rep — takrorlanadigan debyut variantlari, kech — 21:00 dagi o'tish */
const tanla = (x, bugun, rep = 0, kech = false) => {
  if (!x || x.off || !x.d || !(x.tg > 0)) return null;
  const n = farq(x.d, bugun); if (!KUNLAR.includes(n)) return null;
  if (kech && !(n === 1 && x.s >= 3)) return null;
  const b = kech ? 'kech' : n === 1 && x.s >= 2 ? 'ketma' : String(n);
  const l = BOSQICH[b](x.s || 1); if (!kech && n <= 3 && rep > 0) l.push(debyut(rep));
  return { ...l[(x.o?.[b] || 0) % l.length], b };
};

const rasmId = new Map(); // rasm nomi -> Telegram file_id: har safar qayta yuklanmaydi
const yubor = async (telegram, base, tg, x) => {
  const url = `${base}/play/${x.v ? `#v=${x.v}` : ''}`;
  const reply_markup = { inline_keyboard: [[{ text: x.tugma, style: 'success', ...(base.startsWith('https://') ? { web_app: { url } } : { url }) }], [{ text: "🔕 Eslatma kerak emas", callback_data: 'esl:0', style: 'danger' }]] };
  const photo = rasmId.get(x.rasm) || { source: path.join(__dirname, '../../public/play/eslatma', `${x.rasm}.jpg`) };
  const r = await telegram.sendPhoto(tg, photo, { caption: x.matn, parse_mode: 'HTML', reply_markup });
  const id = r?.photo?.[r.photo.length - 1]?.file_id; if (id) rasmId.set(x.rasm, id);
};

const yoqilgan = () => process.env.ESLATMA !== '0'; // Render'da ESLATMA=0 qo'yilsa to'xtaydi
let ishda = false;
const tick = async ({ telegram, base, now = Date.now(), pauza = 60, kech = false }) => {
  if (ishda || !yoqilgan()) return { yuborildi: 0 }; ishda = true;
  const { supabase } = require('../config/database'); const bugun = kun(now); let yuborildi = 0;
  try {
    for (const { key, data } of await kv.all(NS)) {
      if (!tanla(data, bugun, 0, kech)) continue;
      const rep = await require('./repertuar').list(key).then((l) => l.filter((v) => (v.keyin || 0) <= now).length).catch(() => 0);
      const x = tanla(data, bugun, rep, kech);
      const { error } = await supabase.from('reminder_log').insert({ key: `eslatma${kech ? '-kech' : ''}:${key}:${bugun}` }); if (error) continue; // bugun yuborilgan
      try { await yubor(telegram, base, data.tg, x); yuborildi++; const y = await kv.get(NS, key) || data; await kv.put(NS, key, { ...y, o: { ...(y.o || {}), [x.b]: (y.o?.[x.b] || 0) + 1 } }).catch(() => {}); } catch (e) {
        if (e?.response?.error_code === 403 || e?.code === 403) await setOff(key, true).catch(() => {}); else logger.warn(`Eslatma: ${e.message}`); // 403: botni to'xtatgan
      }
      await new Promise((r) => setTimeout(r, pauza));
    }
  } finally { ishda = false; }
  if (yuborildi) logger.info(`Eslatma: ${yuborildi} ta yuborildi`);
  return { yuborildi };
};

const tugmalar = (bot, safe, answer) => {
  bot.action(/^esl:([01])$/, safe(async (ctx) => {
    const on = ctx.match[1] === '1'; const p = await require('./players').ensurePlayer(ctx.from); await setOff(p.id, !on);
    await answer(ctx, on ? '✅ Eslatma yoqildi' : "✅ Eslatma o'chirildi. Profildan qayta yoqasiz.");
    const rows = (ctx.callbackQuery.message?.reply_markup?.inline_keyboard || []).slice(0, 1);
    await ctx.editMessageReplyMarkup({ inline_keyboard: [...rows, [on ? { text: '🔕 Eslatma kerak emas', callback_data: 'esl:0', style: 'danger' } : { text: '🔔 Eslatmani yoqish', callback_data: 'esl:1', style: 'primary' }]] }).catch(() => {});
  }));
};
// Ega uchun namuna: har kayfiyatdan bittadan, faqat buyruqni yozgan odamning o'ziga. Har safar keyingi matnlar keladi
let navbat = 0;
const namuna = async (telegram, base, tg) => {
  const bugun = kun(); const o = Object.fromEntries(Object.keys(BOSQICH).map((b) => [b, navbat])); navbat++;
  const x = (n, s = 1) => ({ d: kun(Date.now() - n * 864e5), s, tg, o });
  const l = [tanla(x(1, 4), bugun), tanla(x(1, 4), bugun, 0, true), ...[2, 3, 5, 8, 14].map((n) => tanla(x(n), bugun))];
  for (const m of l) await yubor(telegram, base, tg, m);
  return l.length;
};
const start = (opt) => require('../config/scheduler').registerTask('30 18 * * *', 'Play eslatmasi', () => tick(opt)) || require('../config/scheduler').registerTask('0 21 * * *', 'Play kechki eslatmasi', () => tick({ ...opt, kech: true }));

module.exports = { yoqilgan, BOSQICH, debyut, KUNLAR, kun, farq, keldi, tanla, seen, setOff, tick, namuna, tugmalar, start };
