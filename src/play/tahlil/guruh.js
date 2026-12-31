const path = require('path');
const store = require('./store');
const PGN = require('./pgn');
const X = require('./external');
const A = require('./analyzer');
const CAP = require('./caption');
const P = require('../players');
const logger = require('../../utils/logger');

/**
 * /livo: istalgan partiyaning video tahlili.
 *  - guruhda: PGN yoki Lichess / Chess.com havolasi bor xabarga javob qilib /livo yoziladi;
 *  - shaxsiy chatda: PGN, havola yoki .pgn fayl shunchaki tashlanadi.
 * Avval aylanib turgan qum soat keladi, tahlil bitgach o'rniga izohli video. Pro va Max uchun ovozli, qolganlarga ovozsiz.
 */
const n = (k, d) => { const v = Number(process.env[k]); return Number.isFinite(v) && process.env[k] ? v : d; };
const LIMIT = { free: () => n('LIVO_CMD_FREE', 1), pro: () => n('LIVO_CMD_PRO', 3), max: () => n('LIVO_CMD_MAX', 10), own: () => n('LIVO_CMD_STUDENT', 2) }; // own: ustozning o'z o'quvchisi
const CHAT_MAX = () => n('LIVO_CMD_CHAT', 30); // bitta guruhga kuniga
const WAIT_MAX = 6;                            // /livo navbati: bepul server band bo'lib qolmasin
const FILE_MAX = 200 * 1024;
const STICKER = path.join(__dirname, '../../../public/play/ot-stiker.webm'); // o'sib chempion bo'ladigan ot (scripts/stiker/chiz.js)

let D = null; const setup = (deps) => { D = deps; };
const pending = new Map(); // playerId -> { id, chatId } (bir odam bir vaqtda bitta partiya)
const sentFiles = new Map(); // partiya + ovoz -> Telegram fayli: qayta so'ralsa, darhol yuboriladi
let glassFile = null;

const HOW = "🎬 <b>Partiyangiz video tahlili</b>\n\n1. Partiyaning PGN matnini yoki Lichess havolasini shu yerga tashlang.\n2. O'sha xabarga javob qilib <code>/livo</code> deb yozing.\n\nBoshqa botda o'ynagan bo'lsangiz, u yerdan partiyaning PGN'ini nusxalab tashlang.";
const NO_MOVES = "Bu xabarda partiyaning yurishlari yo'q.\n\nPartiyaning PGN matnini nusxalab shu yerga tashlang va o'sha xabarga javob qilib <code>/livo</code> deb yozing. Lichess havolasi ham bo'ladi.";
const err = (text) => Object.assign(new Error(text), { say: text });

// Xabardagi hamma matn: matn, rasm osti yozuvi, ko'rinmas havolalar, iqtibos
const textOf = (m) => {
  if (!m) return '';
  const urls = [...(m.entities || []), ...(m.caption_entities || [])].map((e) => e.url).filter(Boolean);
  const btns = (m.reply_markup?.inline_keyboard || []).flat().map((b) => b.url).filter(Boolean);
  return [m.text, m.caption, m.quote?.text, ...urls, ...btns].filter(Boolean).join('\n');
};
const isPgnFile = (d) => !!d && /\.pgn$/i.test(d.file_name || '') && (d.file_size || 0) <= FILE_MAX;
const fileText = async (doc) => {
  const url = await D.tg().getFileLink(doc.file_id);
  const r = await fetch(String(url), { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(`fayl: ${r.status}`);
  return (await r.text()).slice(0, FILE_MAX);
};

const fromLink = async (l, nicks) => {
  if (l.site === 'lichess') {
    let r; try { r = await X.http(`https://lichess.org/game/export/${l.id}?moves=true&clocks=true&evals=false&opening=false`); } catch (e) { logger.warn(`/livo Lichess ${l.id}: ${e.message}`); throw err("Lichess hozir javob bermadi. Birozdan keyin qayta yozing yoki partiyaning PGN matnini tashlang."); }
    if (!r) throw err("Lichess'da bunday partiya topilmadi. Havolani tekshirib ko'ring.");
    const g = X.fromLichess(await r.json(), '');
    if (!g) throw err("Bu partiyani tahlil qilib bo'lmaydi: u hali tugamagan, juda qisqa yoki oddiy shaxmat emas.");
    return { ...g, id: `lc-${l.id}` };
  }
  // Chess.com bitta partiyani havola bo'yicha bermaydi: faqat niki ma'lum o'yinchining oxirgi partiyalaridan qidiramiz
  const E = require('../../services/external');
  for (const nick of nicks) {
    const raw = (await E.chesscomGames(nick, 60).catch(() => [])).find((g) => E.ccGameId(g) === l.id);
    const g = raw && X.fromChesscom(raw, nick); if (g) return { ...g, id: `cc-${l.id}` };
  }
  throw err("Chess.com havolasidan partiyani o'qib bo'lmaydi.\n\nChess.com'da partiyani oching, Ulashish (Share) ichidan PGN'ni nusxalab shu yerga tashlang va unga javob qilib <code>/livo</code> deb yozing.");
};

const ORD = (g) => `${g.no}-yurish (${g.side === 'w' ? 'oq' : 'qora'}, <code>${CAP.esc(g.san)}</code>)`;
/** Matndan partiya. nicks: Chess.com havolasi uchun ma'lum niklar. Partiya bo'lmasa null, o'qib bo'lmasa .say bilan xato */
const gameOf = async (text, nicks = []) => {
  const g = PGN.parse(text); const l = PGN.linkOf(text);
  if (g && !g.error) {
    const { times } = X.clockTimes(g.clock, g.lefts, g.moves.length);
    return { ...g, times, id: PGN.idOf(g), color: l?.color || null, source: g.site };
  }
  if (l) return { ...(await fromLink(l, nicks)), color: l.color };
  if (!g) return null;
  if (g.error === 'short') throw err("Partiya juda qisqa, tahlil uchun kamida 3 yurish kerak.");
  if (g.error === 'fen') throw err("PGN'dagi boshlang'ich holat noto'g'ri yozilgan.");
  throw err(`PGN'ni oxirigacha o'qiy olmadim: ${ORD(g)} noto'g'ri. To'liq nusxalab, qayta tashlang.`);
};

// ---------------- Matnlar ----------------
const SIGN = { blunder: ['🔴', '??'], mistake: ['🟠', '?'], brilliant: ['✨', '!!'] };
const notesOf = (record) => { const W = require('./words'); return record.plies.map((m, i) => (SIGN[m.cls] ? (m.cls === 'brilliant' ? W.wordsOf(record)[i]?.why || null : W.whyOf(record, i)) : null)); };
const caption = (record, { more = '' } = {}) => {
  const L = [`🎬 <b>Partiya tahlili</b>${record.tc ? ` · ${CAP.esc(record.tc)}` : ''}`];
  for (const c of ['w', 'b']) { const p = record.names[c]; L.push(`${c === 'w' ? '⚪' : '⚫'} <b>${CAP.esc(p.name)}</b>${p.rating ? ` (${p.rating})` : ''} — aniqlik <b>${CAP.fmtAcc((c === 'w' ? record.white : record.black).acc)}</b>`); }
  const over = /^(1-0|0-1|1\/2-1\/2)$/.test(record.result || '');
  L.push(`🏁 ${over ? `${CAP.resultText(record.result)}${record.reason ? ` · ${CAP.reasonText(record.reason).toLowerCase()}` : ''} · ` : ''}${Math.ceil(record.plies.length / 2)} yurish`);
  const key = record.plies.filter((m) => ['mistake', 'blunder'].includes(m.cls) && m.bestSan).sort((a, b) => (b.wpBefore - b.wpAfter) - (a.wpBefore - a.wpAfter)).slice(0, 3).sort((a, b) => a.ply - b.ply);
  const W = require('./words'); const tail = more ? `\n\n${more}` : ''; const room = 1000 - tail.length; let out = L.join('\n');
  key.forEach((m, k) => { const why = W.whyOf(record, m.ply); const line = `${k ? '\n' : '\n\n<b>Hal qiluvchi lahzalar</b>\n'}${SIGN[m.cls][0]} ${CAP.esc(A.moveNo(m.ply, m.san))}${SIGN[m.cls][1]} → <b>${CAP.esc(m.bestSan)}</b>${why ? `. ${CAP.esc(why)}` : ''}`; if (out.length + line.length < room) out += line; });
  const f = record.km?.finest; if (f != null && record.plies[f]?.cls === 'brilliant' && out.length + 80 < room) out += `\n${key.length ? '' : '\n'}✨ Eng chiroyli yurish: <b>${CAP.esc(A.moveNo(f, record.plies[f].san))}</b>`;
  if (!key.length && out.length + 40 < room) out += "\n\n👏 Katta xatosiz partiya.";
  return out + tail;
};

// ---------------- Limit ----------------
const key = (id) => `livo:${id}`;
const quota = async (me) => {
  const ent = await D.entitled(me); const max = await D.isMax(me);
  const own = !ent.unlimited && !max && !!D.isOwn?.(me);
  const cap = ent.unlimited ? Infinity : max ? LIMIT.max() : own ? LIMIT.own() : ent.pro ? LIMIT.pro() : LIMIT.free();
  const used = store.usedToday(key(me.id));
  return { cap, used, left: cap - used, own, voiced: !!(ent.unlimited || max || ent.pro) };
};

// ---------------- Ish ----------------
const waitText = (ahead) => (ahead > 0 ? `⏳ <b>Navbatga qo'yildi.</b> Oldinda ${ahead} ta partiya bor.` : "⏳ <b>Nazoratga olindi.</b> Partiya tahlil qilinyapti…");
// Kutish: harakatli stiker va tagida holat yozuvi. Natija kelgach ikkalasi ham o'chadi. Stiker ketmasa, yozuvning o'zi qoladi.
const showGlass = async (chatId, replyTo, text) => {
  const tg = D.tg(); const reply_parameters = { message_id: replyTo, allow_sending_without_reply: true }; let st = null;
  try {
    st = await D.within(tg.sendSticker(chatId, glassFile || { source: STICKER, filename: 'livo-ot.webm' }, { reply_parameters }), 15000, 'stiker');
    glassFile = st.sticker?.file_id || glassFile;
  } catch (e) { glassFile = null; logger.warn(`Kutish stikeri: ${e.message}`); }
  const m = await tg.sendMessage(chatId, text, { parse_mode: 'HTML', ...(st ? {} : { reply_parameters }) }).catch(() => null);
  return (st || m) && { id: m?.message_id, sticker: st?.message_id };
};
const setGlass = async (chatId, w, text) => { if (w?.id) await D.tg().editMessageText(chatId, w.id, undefined, text, { parse_mode: 'HTML' }).catch(() => {}); };
const dropSticker = async (chatId, w) => { if (w?.sticker) await D.tg().deleteMessage(chatId, w.sticker).catch(() => {}); };
const dropGlass = async (chatId, w) => { await dropSticker(chatId, w); if (w?.id) await D.tg().deleteMessage(chatId, w.id).catch(() => {}); };

const recordOf = async (g, me) => {
  const old = await store.getAnalysis(g.id).catch(() => null);
  if (old?.open) return old;
  const an = await A.analyse({ startFen: g.startFen, moves: g.moves, times: g.times, lefts: g.lefts }, D.engine(g.id), D.opts());
  if (!an.plies.length) throw new Error("yurish yo'q");
  const record = {
    v: 1, gameId: g.id, at: g.at || Date.now(), result: g.result, reason: g.reason || null, tc: g.tc, clock: g.clock || null, rated: !!g.rated, startFen: g.startFen || null,
    names: { w: { name: g.white.name, rating: g.white.rating }, b: { name: g.black.name, rating: g.black.rating } }, km: A.keyMoments(an), focus: {}, full: [me.id], open: true, source: g.source || 'pgn', ...an
  };
  store.saveAnalysis(g.id, record);
  return record;
};

const work = async ({ g, me, chatId, group, replyTo, wait, q }) => {
  const tg = D.tg(); const t0 = Date.now();
  await setGlass(chatId, wait, waitText(0));
  try {
    const record = await recordOf(g, me);
    await setGlass(chatId, wait, "🎬 <b>Tahlil tayyor.</b> Endi video yasalyapti…");
    const left = q.left - 1;
    const more = q.voiced ? '' : "🔊 LIVO Pro'da video ovozli bo'ladi.";
    const bot = D.bot(); const open = group && bot ? { text: '🔍 Tahlilni ochish', url: `https://t.me/${bot}?start=x_${g.id}` } : require('./index').openBtn(g.id);
    await require('./words').ready(record);
    const extra = { caption: caption(record, { more }), parse_mode: 'HTML', reply_markup: { inline_keyboard: [[open]] }, reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } };
    const viewer = g.color === 'b' ? 'b' : 'w';
    const card = await require('./card').render(record, { viewer, neutral: true }).catch((e) => { logger.warn(`/livo kartasi: ${e.message}`); return null; });
    let sent = await D.sendClip(chatId, record, { viewer, card, neutral: true, notes: notesOf(record), sound: q.voiced, extra });
    if (sent) { const f = sent.video || sent.animation; if (f?.file_id) { sentFiles.set(`${g.id}:${viewer}:${q.voiced}`, { id: f.file_id, video: !!sent.video, caption: extra.caption, kb: extra.reply_markup }); if (sentFiles.size > 300) sentFiles.delete(sentFiles.keys().next().value); } }
    if (!sent && card) sent = await D.within(tg.sendPhoto(chatId, { source: card }, extra), 20000, 'rasm').catch(() => null);
    if (!sent) sent = await tg.sendMessage(chatId, extra.caption, { ...extra, caption: undefined });
    store.useOne(key(me.id)); if (group) store.useOne(key(chatId));
    await dropGlass(chatId, wait);
    logger.info(`🎬 /livo: ${g.id} (${Math.round((Date.now() - t0) / 1000)} s, ${q.voiced ? 'ovozli' : 'ovozsiz'}, bugun yana ${left})`);
    return record;
  } catch (e) {
    logger.warn(`/livo (${g.id}): ${e.message}`);
    await dropSticker(chatId, wait);
    await setGlass(chatId, wait, "😕 Bu safar tahlil chiqmadi. Birozdan keyin qayta yozib ko'ring, limitingiz kamaymadi.");
    return null;
  } finally { pending.delete(me.id); }
};

// msg: partiya turgan xabar, ctx: buyruqni yozgan odam
const handle = async (ctx, msg, extraText = '') => {
  const group = ctx.chat.type !== 'private'; const chatId = ctx.chat.id; const replyTo = msg?.message_id || ctx.message.message_id;
  const say = (t) => ctx.reply(t, { parse_mode: 'HTML', reply_parameters: { message_id: ctx.message.message_id, allow_sending_without_reply: true } });
  const me = await P.ensurePlayer(ctx.from);
  if (pending.has(me.id)) return say("⏳ Oldingi partiyangiz hali tahlil qilinyapti. U kelgach, keyingisini yuboring.");
  pending.set(me.id, true); let kept = false;
  try {
    let text = [extraText, textOf(msg)].filter(Boolean).join('\n');
    if (isPgnFile(msg?.document)) text += `\n${await fileText(msg.document).catch((e) => { logger.warn(`PGN fayl: ${e.message}`); return ''; })}`;
    const author = msg?.from && !msg.from.is_bot && msg.from.id !== ctx.from.id ? await P.byTelegram(msg.from.id).catch(() => null) : null;
    const nicks = [me, author].filter(Boolean).map((p) => X.linksOf(p.id).chesscom?.user).filter(Boolean);
    let g; try { g = await gameOf(text, nicks); } catch (e) { if (!e.say) throw e; return await say(`❗ ${e.say}`); }
    if (!g) return await say(msg || extraText ? `❗ ${NO_MOVES}` : HOW);

    const q = await quota(me); const viewer = g.color === 'b' ? 'b' : 'w';
    // Shu video yaqinda yuborilgan bo'lsa: server ishlamaydi, limit ham ketmaydi
    const done = sentFiles.get(`${g.id}:${viewer}:${q.voiced}`);
    if (done) {
      const o = { caption: done.caption, parse_mode: 'HTML', reply_markup: done.kb, reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } };
      const again = await (done.video ? D.tg().sendVideo(chatId, done.id, o) : D.tg().sendAnimation(chatId, done.id, o)).catch(() => null);
      if (again) return again;
    }
    if (q.left <= 0) return await say(`⏳ Bugungi ${q.cap} ta video tahlilingiz ishlatildi, ertaga yana ochiladi.${!q.own && q.cap < LIMIT.pro() ? ` LIVO Pro'da kuniga ${LIMIT.pro()} ta, ovozli.` : ''}`);
    if (group && store.usedToday(key(chatId)) >= CHAT_MAX()) return await say("⏳ Bu guruhning bugungi video tahlillari tugadi, ertaga yana ochiladi.");
    if (pending.size > WAIT_MAX) return await say("⏳ Hozir navbat to'la. Bir necha daqiqadan keyin qayta yozing.");

    const wait = await showGlass(chatId, replyTo, waitText(0));
    const id = `${g.id}-${me.id}`.slice(0, 80);
    kept = D.push({ id, playerId: me.id, queuedAt: Date.now(), run: () => work({ g, me, chatId, group, replyTo, wait, q }) });
    if (!kept) { await dropSticker(chatId, wait); return await setGlass(chatId, wait, "⏳ Hozir navbat to'la. Bir necha daqiqadan keyin qayta yozing."); }
    const ahead = D.ahead(id); if (ahead) await setGlass(chatId, wait, waitText(ahead));
    return wait;
  } finally { if (!kept) pending.delete(me.id); }
};

// Xabarda partiya bormi (oddiy gap yoki nik emas)
const isGame = (m) => { if (PGN.linkOf(textOf(m))) return true; const g = PGN.parse(m.text || ''); return !!g && (!g.error || (g.error === 'move' && g.n >= 4)); };

const registerBot = (bot, { safe }) => {
  bot.command('livo', safe((ctx) => handle(ctx, ctx.message.reply_to_message || null, String(ctx.payload || ctx.message.text.replace(/^\/\S+\s*/, '')))));
  // Shaxsiy chatda PGN yoki partiya havolasi tashlansa: buyruqsiz ham ishlaydi
  bot.on('text', (ctx, next) => {
    const t = ctx.message.text || '';
    if (ctx.chat?.type !== 'private' || t.startsWith('/') || !isGame(ctx.message)) return next();
    return safe((c) => handle(c, c.message))(ctx);
  });
  bot.on('document', (ctx, next) => (ctx.chat?.type === 'private' && isPgnFile(ctx.message.document) ? safe((c) => handle(c, c.message))(ctx) : next()));
};

const _reset = () => { pending.clear(); sentFiles.clear(); glassFile = null; };
module.exports = { setup, registerBot, isGame, handle, gameOf, caption, notesOf, quota, textOf, _reset, LIMIT };
