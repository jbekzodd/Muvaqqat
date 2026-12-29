/**
 * Dars yozuvi shartlari. O'quvchi botda ro'yxatdan o'tayotganda qabul qiladi (manageHandler), dars paytida hech narsa so'ralmaydi.
 * Qabul qilingani play_kv'ga yoziladi: ns 'rozilik', kalit o'quvchi id, { v, at }.
 */
const kv = require('./kv');

const NS = 'rozilik';
const VERSION = 1;
const KEEP_DAYS = 90; // yozuv shuncha kundan keyin o'quvchilarga yopiladi (src/class/yozuv.js, cleanup)

const TITLE = 'Dars yozuvi shartlari';
const TEXT = [
  "LIVO Chess Maktab jonli onlayn darslarini video va ovoz bilan yozib oladi. Yozuvga doska, ustoz, o'quvchining kamerasi, ovozi va ismi kiradi.",
  "Yozuv tushunmay qolgan yoki dars qoldirgan o'quvchi mavzuni qayta ko'rib olishi uchun kerak. Ustoz uni Telegram'ga yuboradi.",
  "Yozuvni faqat shu guruh o'quvchilari, ularning ota-onalari va maktab ustozlari ko'radi. Xabarni boshqaga uzatish va saqlab olish yopib qo'yiladi.",
  "Yozuv reklama yoki ijtimoiy tarmoqlarda ishlatilmaydi va begonalarga berilmaydi. Buning uchun alohida rozilik so'raladi.",
  `Yozuv ${KEEP_DAYS} kundan keyin o'quvchilarga yopiladi. Undan oldin o'chirishni ustozdan so'rash mumkin.`,
  "Botda ro'yxatdan o'tgan o'quvchi shu shartlarga rozi bo'ladi. 18 yoshga to'lmagan o'quvchi ota-onasi yoki vasiysining roziligi bilan ro'yxatdan o'tadi.",
];

const accept = (studentId) => kv.put(NS, studentId, { v: VERSION, at: new Date().toISOString() });

module.exports = { NS, VERSION, KEEP_DAYS, TITLE, TEXT, accept };
