/**
 * Kunlik eslatma: bugun ilovaga kirmagan o'yinchiga kechqurun bitta xabar (rasm, qisqa matn, bitta asosiy tugma).
 * - Kuniga ko'pi bilan bitta; bugun kirgan odamga yuborilmaydi.
 * - Javobsiz qolsa siyraklashadi (KUNLAR), oxirida to'xtaydi. Ilovaga kirsa, hisob boshidan.
 * - O'yinchi xabardagi tugma yoki Profil sozlamasidan o'chiradi.
 * - Faqat shu modul ishga tushgandan keyin ilovaga kirgan o'yinchilar hisobga olinadi: eski ro'yxatga ommaviy xabar ketmaydi.
 * play_kv: ns 'tashrif', kalit — o'yinchi id: { d: oxirgi kun, s: ketma-ket kunlar, off, tg }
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
  return n;
};
const setOff = async (id, off) => { const x = { ...(await kv.get(NS, id) || {}), off: !!off }; await kv.put(NS, id, x); return x; };

/** Bugun shu o'yinchiga qaysi xabar? null — yozilmaydi. rep — bugun takrorlanadigan debyut variantlari soni */
const tanla = (x, bugun, rep = 0) => {
  if (!x || x.off || !x.d || !(x.tg > 0)) return null;
  const n = farq(x.d, bugun); if (!KUNLAR.includes(n)) return null;
  if (n === 1 && x.s >= 2) return { rasm: 'olov', v: 'puzzle', tugma: '🔥 Davom ettirish', matn: `🔥 <b>${x.s} kun ketma-ket kirdingiz. Bugun uzilib qolmasin.</b>\nYarim tungacha bitta masala yeching, hisob davom etadi.` };
  if (n <= 3 && rep > 0) return { rasm: 'ot', v: 'rep', tugma: '♞ Takrorlash', matn: `♞ <b>Bugun ${rep} ta debyut variantingiz takrorlanadi.</b>\nHozir qaytarsangiz, keyingi o'yinda qo'lingiz o'zi yuradi.` };
  if (n === 1) return { rasm: 'vaqt', v: 'plan', tugma: '✅ Vazifalarni ochish', matn: "⏰ <b>Bugungi vazifalar hali turibdi.</b>\nBirini bajaring, tanga oling. Eng osoni bitta masala." };
  if (n === 2) return { rasm: 'shoh', v: 'puzzle', tugma: '🧩 Shohni qutqarish', matn: "🧩 <b>Shohingiz ikki kundan beri shoh ostida turibdi.</b>\nQutqaradigan yurishni faqat siz topasiz." };
  if (n === 3) return { rasm: 'ot', v: '', tugma: "♟ O'yinga qaytish", matn: "♞ <b>Otingiz egarlangan, chavandozi yo'q.</b>\nUch kundan beri kutyapti. Bitta 5 daqiqalik o'yin yetadi." };
  if (n === 5) return { rasm: 'vaqt', v: 'puzzle', tugma: '🧩 Bitta masala', matn: "⏰ <b>Besh kun o'tdi, qo'l sovimasin.</b>\nIsinish uchun bitta oson masala tayyor." };
  if (n === 8) return { rasm: 'olov', v: 'rating', tugma: "📊 O'rnimni ko'rish", matn: "📊 <b>Reytingda o'rningiz hali o'shami?</b>\nBir qarab qo'ying. Yoqmasa, bitta o'yin bilan o'zgartirasiz." };
  if (n === 14) return { rasm: 'shoh', v: '', tugma: '♟ Davom etamiz', matn: "♟ <b>Ikki haftadan beri doskangizda yurish yo'q.</b>\nReytingingiz joyida turibdi, qolgan joyidan davom eting." };
  return { rasm: 'ot', v: '', tugma: "♟ Bir partiya", matn: "♞ <b>Bir oy bo'ldi. Bu oxirgi eslatmamiz.</b>\nXohlagan payt qayting, donalar terilgan." };
};

const rasmId = new Map(); // rasm nomi -> Telegram file_id: har safar qayta yuklanmaydi
const yubor = async (telegram, base, tg, x) => {
  const url = `${base}/play/${x.v ? `#v=${x.v}` : ''}`;
  const reply_markup = { inline_keyboard: [[{ text: x.tugma, style: 'success', ...(base.startsWith('https://') ? { web_app: { url } } : { url }) }], [{ text: "🔕 Eslatma kerak emas", callback_data: 'esl:0', style: 'danger' }]] };
  const photo = rasmId.get(x.rasm) || { source: path.join(__dirname, '../../public/play/eslatma', `${x.rasm}.jpg`) };
  const r = await telegram.sendPhoto(tg, photo, { caption: x.matn, parse_mode: 'HTML', reply_markup });
  const id = r?.photo?.[r.photo.length - 1]?.file_id; if (id) rasmId.set(x.rasm, id);
};

const yoqilgan = () => process.env.ESLATMA === '1'; // ega ko'rib tasdiqlaguncha o'chiq
let ishda = false;
const tick = async ({ telegram, base, now = Date.now(), pauza = 60 }) => {
  if (ishda || !yoqilgan()) return { yuborildi: 0 }; ishda = true;
  const { supabase } = require('../config/database'); const bugun = kun(now); let yuborildi = 0;
  try {
    for (const { key, data } of await kv.all(NS)) {
      if (!tanla(data, bugun)) continue;
      const rep = await require('./repertuar').list(key).then((l) => l.filter((v) => (v.keyin || 0) <= now).length).catch(() => 0);
      const x = tanla(data, bugun, rep);
      const { error } = await supabase.from('reminder_log').insert({ key: `eslatma:${key}:${bugun}` }); if (error) continue; // bugun yuborilgan
      try { await yubor(telegram, base, data.tg, x); yuborildi++; } catch (e) {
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
// Ega uchun namuna: 4 xil eslatma faqat buyruqni yozgan odamning o'ziga boradi (ESLATMA o'chiq bo'lsa ham)
const namuna = async (telegram, base, tg) => {
  const bugun = kun(); const oldin = (n) => kun(Date.now() - n * 864e5);
  const l = [tanla({ d: oldin(1), s: 4, tg }, bugun), tanla({ d: oldin(1), s: 1, tg }, bugun), tanla({ d: oldin(2), s: 1, tg }, bugun), tanla({ d: oldin(3), s: 1, tg }, bugun)];
  for (const x of l) await yubor(telegram, base, tg, x);
  return l.length;
};
const start = (opt) => require('../config/scheduler').registerTask('30 18 * * *', 'Play eslatmasi', () => tick(opt));

module.exports = { yoqilgan, KUNLAR, kun, farq, keldi, tanla, seen, setOff, tick, namuna, tugmalar, start };
