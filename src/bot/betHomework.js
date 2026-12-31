const K = require('../services/kitoblar');
const ai = require('../services/aiHelper');
const G = require('../services/groups');
const Student = require('../models/Student');
const school = require('../services/school');
const logger = require('../utils/logger');
const oqish = require('../services/rasmOqish');

/**
 * Kitobdagi QR kod orqali uyga vazifa.
 *   /start bet_<kitob>_<bet>  — o'quvchi QR kodni skanerladi (hw_m2_<kitob>_<varaq kodi> ham ishlaydi)
 *   📷 rasm                   — bot rasmdan faqat O'QUVCHI YOZGANINI o'qiydi (javoblar kaliti AI'ga berilmaydi),
 *                               to'g'ri-noto'g'rini server o'zi kalit bilan solishtiradi
 *   📱 telefonda yechish      — /app/bet.html
 * Bet faqat ustoz tasdiqlagan va shu mavzu ochilgan o'quvchiga ishlaydi.
 */

const START = /^\/start(?:@\w+)?\s+((?:bet_|hw_m\d_)[a-z0-9_-]{3,40})\s*$/;
const WAIT_MS = 30 * 60 * 1000;
const pending = new Map(); // telegram id -> { id, bet, until }
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const siteUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const html = (kb) => ({ parse_mode: 'HTML', ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
const phoneBtn = (id, bet, text = '📱 Telefonda yechish') => (siteUrl().startsWith('https://') ? [[{ text, web_app: { url: `${siteUrl()}/app/bet.html?b=${id}&p=${bet}` } }]] : []);

// Shu o'quvchiga shu bet ochiqmi. Yo'q bo'lsa, sababi oddiy tilda
const access = async (ctx, id, bet) => {
  const b = await K.get(id); const p = b?.pages[bet];
  if (!p) return { why: "Bu QR kod topilmadi. Kitobning shu betidagi kodni qayta skanerlab ko'ring." };
  if (ctx.staff) return { b, p, sid: null };
  const s = await Student.findByTelegramId(ctx.from.id);
  if (!s) return { why: `📖 <b>${K.stageOf(b)}-bosqich, ${esc(b.short)}, ${bet}-bet</b>\n\nUyga vazifa faqat LIVO Chess Maktab o'quvchilariga ochiladi. Avval /start bosib, ro'yxatdan o'ting. Ustozingiz tasdiqlagach, kod ishlaydi.` };
  if (!school.isApproved(s)) return { why: "⏳ Ustozingiz sizni hali tasdiqlamagan. Tasdiqlagach, shu kodni qayta skanerlang." };
  const ids = (await G.groupsOfStudent(s.id)).map((g) => g.id);
  if (!(await K.homeworkOf(s.id, ids)).some((x) => x.id === id && x.bet === Number(bet))) return { why: `🔒 <b>${esc(b.short)}, ${bet}-bet</b> hali ochilmagan. Ustozingiz bu mavzuni darsda o'tgandan keyin ochiladi.` };
  return { b, p, sid: s.id };
};

const card = async (ctx, id, bet) => {
  const x = await access(ctx, id, bet);
  if (x.why) return ctx.reply(x.why, html());
  pending.set(ctx.from.id, { id, bet: Number(bet), until: Date.now() + WAIT_MS });
  const photo = ai.enabled() ? "Kitobda yechib bo'lgan bo'lsangiz, <b>betning rasmini shu yerga yuboring</b>: yorug' joyda, bet to'liq ko'rinsin. Yoki telefonda yeching." : "Pastdagi tugmani bosib, javoblaringizni doskada kiriting.";
  return ctx.reply(`📖 <b>${K.stageOf(x.b)}-bosqich, ${esc(x.b.short)}, ${bet}-bet: ${esc(x.p.title)}</b>\n${x.p.ex.length} ta mashq.\n\n${photo}\n\nBot javoblarni o'zi tekshiradi.`, html(phoneBtn(id, bet)));
};

const startMiddleware = async (ctx, next) => {
  const m = ctx.message?.text && ctx.chat?.type === 'private' && ctx.message.text.match(START);
  if (!m) return next();
  try { const p = await K.resolve(m[1]); if (!p) return next(); await card(ctx, p.id, p.bet); } catch (e) { logger.warn(`QR bet: ${e.message}`); await ctx.reply("Hozir ochib bo'lmadi. Bir daqiqadan keyin qayta skanerlang.").catch(() => {}); }
};
const button = async (ctx) => { await ctx.answerCbQuery().catch(() => {}); return card(ctx, ctx.match[1], Number(ctx.match[2])); };

// ---------------- Rasmdan o'qish ----------------
const PROMPT = (p) => `Rasmda shaxmat ish daftarining bir beti: ${p.ex.length} ta raqamlangan diagramma (1 dan ${p.ex.length} gacha). O'quvchi javobini diagramma ostiga yoki yoniga QO'LDA yozgan yoki taxtaning O'ZIGA chizib ko'rsatgan: strelka, doira, belgi.
Vazifang faqat o'qish. Yechma, to'g'rilama, o'zingdan yurish taklif qilma. O'quvchi nima yozgan bo'lsa, o'shani yoz, xato bo'lsa ham.
Ba'zi mashqda javob yurish emas: dona turgan katak (masalan ♘f6), son yoki bitta so'z bo'ladi. O'shani ham "text"ga yoz.
Taxtaga chizilganini "chizma"ga yoz: strelka bo'lsa {"shakl":"strelka","dan":"dumi turgan katak","ga":"uchi yetgan katak","raqam":0}, doira yoki belgi bo'lsa {"shakl":"doira","ga":"katak"}. Strelka yonida 1, 2 yozilgan bo'lsa, "raqam"ga shuni yoz. Kataklarni chetdagi harf va raqamlardan sana. Kitobning o'zida bosilgan bir tekis strelka chizma emas.
Yozuv xunuk yoki qiyshiq bo'lsa ham eng yaqin o'qilishini yoz va "ishonch"ni pasaytir (0 dan 1 gacha).
Donalar belgi (♔♕♖♗♘) yoki harf bilan yozilishi mumkin: Sh = shoh, F yoki Fz = farzin, R = rux, Fl = fil, O yoki Ot = ot; inglizcha K Q R B N ham bo'ladi. Dona yozilmasa, bu piyoda.
Ba'zi betda "Ha" yoki "Yo'q" so'zi aylana ichiga olingan bo'ladi.
Faqat JSON qaytar, boshqa so'z yozma:
[{"n":1,"text":"aynan yozilgani","role":"shoh|farzin|rux|fil|ot|piyoda","to":"e4","from":"","chizma":[],"ishonch":0.9}]
Yozilmagan va chizilmagan bo'lsa: {"n":1,"empty":true}. O'qib bo'lmasa: {"n":1,"unsure":true}. Ha/Yo'q bo'lsa: {"n":1,"text":"Ha"}.
Rasm shu bet bo'lmasa yoki umuman o'qilmasa: []`;
const parse = (text, n) => {
  const m = String(text || '').match(/\[[\s\S]*\]/); if (!m) return null;
  let list; try { list = JSON.parse(m[0]); } catch (_) { return null; }
  if (!Array.isArray(list) || !list.length) return null;
  const out = Array(n).fill(null); const unsure = [];
  for (const x of list) {
    const i = Number(x?.n) - 1; if (!(i >= 0 && i < n) || x.empty) continue;
    if (x.unsure) { unsure.push(i + 1); continue; }
    const s = (v, k) => String(v ?? '').slice(0, k);
    out[i] = { text: s(x.text, 100), role: s(x.role, 10), from: /^[a-h]?[1-8]?$/.test(x.from || '') ? s(x.from, 2) : '', to: s(x.to, 2) };
    if (Array.isArray(x.chizma) && x.chizma.length) out[i].chizma = x.chizma.slice(0, 30);
    if (x.ishonch !== undefined) out[i].ishonch = Number(x.ishonch) || 0;
  }
  return { out, unsure };
};
// Chizilgan va xunuk yozilgan javob: mumkin yurishlar ichidan topiladi. O'qilishi aniq bo'lmasa va to'g'ri chiqmasa, "xato" emas, "o'qiy olmadim" deyiladi
const settle = (p, { out, unsure }) => {
  const bad = [...unsure];
  const list = out.map((a, i) => {
    const x = p.ex[i]; if (!a) return a; let r = null;
    try { r = oqish.read(x, x.k === 't' ? x.at : x.fen, { yozilgan: a.text, chizma: a.chizma, ishonch: a.ishonch }); } catch (_) { r = null; }
    const plain = { text: a.text, role: a.role, from: a.from, to: a.to }; const good = (b) => { try { return !!b && K.judge(x, b); } catch (_) { return false; } };
    const tries = [a.text || a.to ? plain : null, ...(r ? (r.line.length ? [r.line, ...r.alts].map((l) => ({ uci: l[0] })) : [r.text, ...r.alts].map((t) => ({ text: t }))) : [])].filter(Boolean);
    const hit = tries.find(good); if (hit) return hit;
    if (!r || !r.sure) { if (!r && a.text && !a.chizma && !(a.ishonch < 0.6)) return plain; bad.push(i + 1); return null; }
    return r.line.length ? { uci: r.line[0] } : { text: r.text };
  });
  return { out: list, unsure: bad };
};

const report = (b, p, r, unsure) => {
  const line = r.ok.map((ok, i) => `${i + 1} ${ok ? '✅' : unsure.includes(i + 1) ? '❔' : r.ans[i] || r.now[i] ? '❌' : '➖'}`);
  const rows = []; for (let i = 0; i < line.length; i += 4) rows.push(line.slice(i, i + 4).join('   '));
  const bad = r.ok.map((ok, i) => (ok ? 0 : i + 1)).filter(Boolean);
  const tail = r.full ? "🏆 Hammasi to'g'ri, barakalla!" : r.say
    ? `To'g'ri javoblar:\n${bad.map((n) => `${n}. ${esc(r.say[n - 1])}`).join('\n')}`
    : `Qayta o'ylab ko'ring: ${bad.join(', ')}. Tuzatib, yana rasm yuboring yoki telefonda yeching.${r.left ? ` To'g'ri javoblar yana ${r.left} urinishdan keyin ochiladi.` : " To'g'ri javoblar hamma mashqqa javob yozganingizdan keyin ochiladi."}`;
  const q = unsure.length ? `\n\n❔ belgili javobni o'qiy olmadim: ${unsure.join(', ')}. Aniqroq yozing yoki telefonda kiriting.` : '';
  const WHY = { vazifa: 'uy vazifa topshirildi', alo: "a'lo bajarildi", mavzu: "mavzu to'liq yechildi" }; const coins = (r.coins || []).map((c) => `\n🪙 <b>+${c.n} tanga</b>: ${WHY[c.reason] || c.reason}`).join('');
  return `📖 <b>${K.stageOf(b)}-bosqich, ${esc(b.short)}, ${p.bet}-bet: ${r.n} / ${r.total}</b>${coins}\n\n${rows.join('\n')}\n\n${tail}${q}`.slice(0, 4000);
};

const download = async (ctx, fileId) => {
  const r = await fetch(String(await ctx.telegram.getFileLink(fileId))); if (!r.ok) throw new Error(`rasm yuklanmadi: ${r.status}`);
  return { data: Buffer.from(await r.arrayBuffer()).toString('base64'), mediaType: 'image/jpeg' };
};

/** Rasm kelganda: kitob beti kutilayotgan bo'lsa tekshiradi va true qaytaradi */
const handle = async (ctx) => {
  const w = pending.get(ctx.from?.id);
  if (!w || !ctx.message?.photo || ctx.chat?.type !== 'private') return false;
  if (w.until < Date.now()) { pending.delete(ctx.from.id); return false; }
  const x = await access(ctx, w.id, w.bet); if (x.why) { pending.delete(ctx.from.id); await ctx.reply(x.why, html()); return true; }
  w.until = Date.now() + WAIT_MS; const phone = phoneBtn(w.id, w.bet);
  if (!ai.enabled()) { await ctx.reply("Hozir rasmdan tekshirib bo'lmayapti. Javoblaringizni telefonda kiriting, bot darhol tekshiradi.", html(phone)); return true; }
  const wait = await ctx.reply(`🔎 ${esc(x.b.short)}, ${w.bet}-bet tekshirilyapti…`, html()).catch(() => null);
  const end = async (t, kb) => { if (wait) await ctx.telegram.deleteMessage(ctx.chat.id, wait.message_id).catch(() => {}); await ctx.reply(t, html(kb)); return true; };
  try {
    const photos = ctx.message.photo; const big = photos[photos.length - 1]; // 12 ta kichik javob bor: eng katta nusxa kerak
    const res = await ai.read({ tgId: ctx.from.id, prompt: PROMPT(x.p), image: await download(ctx, big.file_id) });
    if (!res.ok) return end(res.reason === 'limit' ? "Bugungi rasm tekshirish limiti tugadi. Javoblaringizni telefonda kiriting, bu cheklanmagan." : "Rasmni hozir o'qib bo'lmadi. Birozdan keyin qayta yuboring yoki telefonda yeching.", phone);
    const raw = parse(res.text, x.p.ex.length); const got = raw && settle(x.p, raw);
    if (!got || !(got.out.some(Boolean) || got.unsure.length)) return end("Rasmda yozilgan javoblarni topa olmadim. Shu betning o'zini, yorug' joyda va to'liq suratga oling yoki telefonda yeching.", phone);
    const r = await K.grade(x.sid, w.id, w.bet, got.out, { via: 'rasm' });
    if (r.full) pending.delete(ctx.from.id);
    return end(report(x.b, x.p, r, got.unsure.filter((n) => !r.ok[n - 1])), r.full ? null : phoneBtn(w.id, w.bet, '📱 Xatolarni telefonda tuzatish'));
  } catch (e) { logger.warn(`Bet rasmi: ${e.message}`); return end("Tekshirib bo'lmadi. Birozdan keyin qayta yuboring yoki telefonda yeching.", phone); }
};

const install = (bot, safe) => { bot.use(startMiddleware); bot.action(/^bet:([a-z0-9-]{2,20}):(\d{1,3})$/, safe(button)); };
module.exports = { install, startMiddleware, handle, parse, settle, report, _pending: pending };
