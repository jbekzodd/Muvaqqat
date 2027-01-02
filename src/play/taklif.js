const kv = require('../services/kv');
const logger = require('../utils/logger');
const P = require('./players');

/**
 * Do'st taklifi (Play): yangi odam havola bilan kelib, bitta to'liq o'yinni tugatsa, ikkalasiga Pro kunlari.
 * play_kv jadvalida turadi (yangi jadval kerak emas):
 *   'taklif'     kaliti do'st  -> { by, at, f (do'stga berildi), done }
 *   'taklif-men' kaliti taklif qilgan -> { kut: [id], f: [{ id, at, d }] }
 */
const NS = 'taklif'; const MEN = 'taklif-men';
const DAYS = 2;
const BONUS = { 3: 7, 10: 30 }; // nechanchi do'st -> qo'shimcha kun
const MIN_MOVES = 20; // ikkala tomon 10 tadan: darhol taslim bo'lib olib bo'lmasin
const MONTH_CAP = 15; // 30 kunda shuncha do'st uchun mukofot
const MONTH = 30 * 864e5;

let tg = null; let botName = null;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const say = (p, text) => { if (tg && p?.telegram_id) tg.sendMessage(p.telegram_id, text, { parse_mode: 'HTML' }).catch(() => {}); };
const link = (id) => (botName ? `https://t.me/${botName}?start=d_${id}` : '');
const shareUrl = (id, text = "Telegram ichida shaxmat o'ynaymizmi? Birinchi o'yiningdan keyin ikkalamizga 2 kun Pro beriladi.") =>
  `https://t.me/share/url?url=${encodeURIComponent(link(id))}&text=${encodeURIComponent(text)}`;

// Bir kalitning yozuvlari navbat bilan
const locks = new Map();
const lock = (key, fn) => {
  const run = (locks.get(key) || Promise.resolve()).catch(() => {}).then(fn);
  locks.set(key, run);
  run.catch(() => {}).finally(() => { if (locks.get(key) === run) locks.delete(key); });
  return run;
};
const men = async (id) => { const d = (await kv.get(MEN, id)) || {}; return { kut: d.kut || [], f: d.f || [] }; };

// Taklif bilan kelmaganlar: har o'yindan keyin bazaga bormaslik uchun eslab qolinadi
const none = new Set();

/** Yangi o'yinchi kimningdir havolasi bilan keldi. Taklif qilgan odamni qaytaradi (yozilmasa null) */
const register = async (friend, inviterId) => {
  try {
    if (!friend?.id || !inviterId || String(friend.id) === String(inviterId)) return null;
    const host = await P.getPlayer(inviterId);
    if (!host || host.is_bot) return null;
    const ok = await lock(`f${friend.id}`, async () => {
      if (await kv.get(NS, friend.id)) return false;
      await kv.put(NS, friend.id, { by: host.id, at: Date.now() });
      none.delete(String(friend.id));
      return true;
    });
    if (!ok) return null;
    await lock(`m${host.id}`, async () => { const d = await men(host.id); await kv.put(MEN, host.id, { ...d, kut: [...d.kut, friend.id].slice(-200) }); });
    return host;
  } catch (e) { logger.warn(`Do'st taklifi yozilmadi: ${e.message}`); return null; }
};

const daysFor = (list, now = Date.now()) => {
  if (list.filter((x) => x.d > 0 && now - x.at < MONTH).length >= MONTH_CAP) return 0;
  return DAYS + (BONUS[list.length + 1] || 0);
};

const reward = (friendId) => lock(`f${friendId}`, async () => {
  const rec = await kv.get(NS, friendId);
  if (!rec || rec.done) { none.add(String(friendId)); return; }
  const ps = await P.getPlayers([friendId, rec.by]);
  const friend = ps.get(friendId); const host = ps.get(rec.by);
  if (!friend) return;
  // Avval belgi, keyin Pro: qayta ishga tushsa ham ikki marta berilmaydi. Berib bo'lmasa, belgi qaytariladi.
  if (!rec.f) {
    await kv.put(NS, friendId, { ...rec, f: Date.now() });
    try { await P.grantPro(friend, DAYS); } catch (e) { await kv.put(NS, friendId, rec); throw e; }
    rec.f = Date.now();
    say(friend, `🎉 Birinchi o'yiningiz tugadi! ${host ? `<b>${esc(host.name)}</b> taklifi uchun sizga` : 'Sizga'} <b>${DAYS} kun LIVO Pro</b> berildi.\n\nSiz ham do'stingizni chaqiring: /taklif`);
  }
  if (host) {
    const got = await lock(`m${host.id}`, async () => {
      const d = await men(host.id);
      if (d.f.some((x) => x.id === friendId)) return null;
      const days = daysFor(d.f);
      await kv.put(MEN, host.id, { kut: d.kut.filter((x) => x !== friendId), f: [...d.f, { id: friendId, at: Date.now(), d: days }] });
      if (days) { try { await P.grantPro(host, days); } catch (e) { await kv.put(MEN, host.id, d); throw e; } }
      return { days, n: d.f.length + 1 };
    });
    if (got?.days) {
      const extra = got.days - DAYS;
      say(host, `🎉 Do'stingiz <b>${esc(friend.name)}</b> birinchi o'yinini tugatdi. Sizga <b>${got.days} kun LIVO Pro</b> berildi${extra ? ` (${got.n}-do'st uchun ${extra} kun sovg'a ham ichida)` : ''}.`);
      logger.info(`🤝 Do'st taklifi: ${host.name} +${got.days} kun (${got.n}-do'st)`);
    }
  }
  await kv.put(NS, friendId, { ...rec, done: Date.now() });
  none.add(String(friendId));
});

const onFinished = async (g) => {
  if (!g || g.result === '0-0' || (g.moves?.length || 0) < MIN_MOVES) return;
  if (none.size > 20000) none.clear();
  for (const id of new Set([g.whiteId, g.blackId])) {
    if (!id || none.has(String(id))) continue;
    await reward(id).catch((e) => logger.warn(`Do'st taklifi mukofoti: ${e.message}`));
  }
};

/** Ilova va /taklif uchun holat */
const state = async (id) => {
  const d = await men(id); const n = d.f.length;
  const next = Object.keys(BONUS).map(Number).sort((a, b) => a - b).find((x) => x > n) || null;
  return { link: link(id), share: shareUrl(id), n, kut: d.kut.length, kun: d.f.reduce((a, x) => a + (x.d || 0), 0), days: DAYS, bonus: BONUS, next, nextDays: next ? BONUS[next] : 0 };
};

const text = (s) => `🤝 <b>Do'stingizni chaqiring, ikkalangizga ${s.days} kun Pro</b>\n\n` +
  `Do'stingiz havolangiz orqali kirib, bitta o'yinni oxirigacha o'ynasa bo'ldi.\n\n` +
  `🎁 3-do'stda yana ${s.bonus[3]} kun, 10-do'stda yana ${s.bonus[10]} kun.\n\n` +
  `O'ynagan do'stlaringiz: <b>${s.n}</b>${s.kut ? `, hali o'ynamagani: <b>${s.kut}</b>` : ''}\n\n${s.link}`;

const init = ({ telegram, username }) => {
  tg = telegram; botName = username;
  require('./games').events.on('finished', (g) => { onFinished(g); });
};

module.exports = { init, register, onFinished, state, text, link, shareUrl, daysFor, DAYS, BONUS, MIN_MOVES, MONTH_CAP };
