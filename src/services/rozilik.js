/**
 * Dars yozuviga rozilik (ofertaning yozib olish bandi).
 * Rozilik bo'lmasa o'quvchi darsda qatnashaveradi, lekin kamerasi va ovozi yozuvga KIRMAYDI (public/class/yozuv.js).
 * Matn o'zgarsa VERSION oshiriladi: hamma qaytadan rozilik beradi. Saqlanadi: play_kv, ns 'rozilik', kalit o'quvchi id.
 */
const kv = require('./kv');

const NS = 'rozilik';
const VERSION = 1;
const KEEP_DAYS = 90; // yozuv shuncha kundan keyin o'quvchilarga yopiladi (src/class/yozuv.js, cleanup)

const TITLE = 'Dars yozuvi shartlari';
const TEXT = [
  "LIVO Chess Maktab jonli onlayn darslarini video va ovoz bilan yozib oladi. Yozuvga doska, ustoz, o'quvchining kamerasi, ovozi va ismi kiradi. Yozuv boshlanganda hammaning ekranida “Yozib olinmoqda” belgisi turadi.",
  "Yozuv dars qoldirgan yoki mavzuni takrorlamoqchi bo'lgan o'quvchi uchun va ustoz dars sifatini tekshirishi uchun kerak.",
  "Yozuvni faqat shu guruh o'quvchilari, ularning ota-onalari va maktab ustozlari ko'radi. U Telegram botda yuboriladi, xabarni boshqaga uzatish va saqlab olish yopib qo'yiladi.",
  "Yozuv reklama yoki ijtimoiy tarmoqlarda ishlatilmaydi va begonalarga berilmaydi. Buning uchun alohida rozilik so'raladi.",
  `Yozuv ${KEEP_DAYS} kundan keyin o'quvchilarga yopiladi.`,
  "Rozi bo'lmasangiz ham darsda to'liq qatnashasiz: kamerangiz va ovozingiz yozuvga kirmaydi. Fikringizni istalgan payt o'zgartirishingiz va bor yozuvni o'chirishni ustozdan so'rashingiz mumkin.",
  "18 yoshga to'lmagan o'quvchi uchun rozilikni ota-onasi yoki vasiysi beradi.",
];

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const isYes = (r) => !!r && r.v === VERSION && r.ok === true;
const view = (r) => ({ answered: !!r && r.v === VERSION, ok: isYes(r), who: r?.v === VERSION ? r.who : null, name: r?.v === VERSION ? r.name : null });

const of = async (studentId) => view(await kv.get(NS, studentId));
const allows = async (studentId) => isYes(await kv.get(NS, studentId));

const set = async (studentId, { ok, who, name } = {}) => {
  if (typeof ok !== 'boolean') fail('Rozi yoki rozi emasligingizni tanlang.');
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (ok && !['ota-ona', 'katta'].includes(who)) fail("Kim rozilik berayotganini tanlang.");
  if (ok && n.length < 3) fail('Rozilik berayotgan kishining ism-familiyasini yozing.');
  const rec = { v: VERSION, ok, who: ok ? who : null, name: ok ? n : null, at: new Date().toISOString() };
  await kv.put(NS, studentId, rec);
  return view(rec);
};

module.exports = { NS, VERSION, KEEP_DAYS, TITLE, TEXT, of, allows, set, _test: { isYes, view } };
