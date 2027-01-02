const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');
const games = require('../games');
const P = require('../players');
const store = require('./store');
const A = require('./analyzer');
const SUS = require('./suspicion');
const CAP = require('./caption');

/**
 * O'yin tahlili xizmati.
 *
 * O'yin tugagach (kamida 10 yarim yurish, kamida bitta odam) partiya navbatga qo'yiladi.
 * Bir vaqtda nechta partiya tahlil qilinishi Stockfish soniga bog'liq (STOCKFISH_COUNT; bittasi jonli o'yinlarga qoladi): dvigatel tahlili → saqlash →
 * g'irrom bahosi → o'yinchilarga rasmli xabar (kunlik limit bo'yicha; video keyinroq) → kerak bo'lsa adminga ogohlantirish.
 */

const MIN_PLIES = 10;
const QUEUE_MAX = 40;
const FREE_PER_DAY = Number(process.env.TAHLIL_FREE_PER_DAY ?? 1);
// Pro va Max: kuniga 10 tagacha to'liq tahlil (LIVO + Lichess + Chess.com birga). Admin — cheksiz.
// LIVO o'quvchisi (Pro bo'lmasa ham): kuniga shuncha partiyaning to'liq tahlil videosi keladi
const STUDENT_PER_DAY = Number(process.env.TAHLIL_STUDENT_PER_DAY ?? 5);
const PAID_PER_DAY = Number(process.env.TAHLIL_PAID_PER_DAY ?? 10);
const ENGINE = {
  movetime: Number(process.env.TAHLIL_MOVETIME) || 120, // Stockfish 19 shu vaqtda avvalgi 250 ms dan aniqroq
  depth: Number(process.env.TAHLIL_DEPTH) || 14,
  maxPlies: 160
};
// Xatolarni chuqur qayta tekshirish: ko'pi bilan 12 pozitsiya, 1 soniyadan. Navbat uzun bo'lsa o'tkazib yuboriladi: hech kim kutib qolmasin
const REFINE = { max: Number(process.env.TAHLIL_REFINE ?? 16), movetime: 1000, depth: 18 };
const engineOpts = () => (REFINE.max > 0 && queue.length < 3 ? { ...ENGINE, refine: REFINE } : ENGINE);
const DEEP = { movetime: Number(process.env.TAHLIL_DEEP_MOVETIME) || 1500, depth: 20, maxPlies: 200 };

let telegram = null;
// Tugma tahlilni darrov ochadi (bir bosishda). Havola https bo'lmasa (sinov) eski yo'l: o'yin kartasi orqali
let webUrl = '';
const openBtn = (id) => ({ text: '🔍 Tahlilni ochish', style: 'primary', ...(webUrl ? { web_app: { url: `${webUrl}/play/?go=${encodeURIComponent(`tahlil=${id}`)}` } } : { callback_data: `tz:${id}` }) });
let botUsername = null;
const queue = [];
const active = new Set(); // hozir tahlil qilinayotgan partiyalar
let enabled = process.env.TAHLIL !== 'off';

// ---------------- Fokus (ilovadan chiqib ketish) ----------------
// Mijoz har safar ilova yashirinsa/qaytsa xabar beradi. Server o'zi navbat kimdaligini tekshiradi.
const focus = (g, playerId, away) => {
  const color = games.colorOf(g, playerId);
  if (!color || g.status !== 'active') return;
  g.focus = g.focus || { white: { count: 0, ms: 0 }, black: { count: 0, ms: 0 } };
  const f = g.focus[color]; const now = Date.now();
  const myTurn = (g.chess.turn() === 'w' ? 'white' : 'black') === color;
  if (away) {
    if (f.since) return; // takror xabar
    f.since = now; f.ownTurn = myTurn;
    if (myTurn) f.count += 1;
  } else if (f.since) {
    // Raqib navbatida chiqib, o'z navbatida qaytgan bo'lsa ham hisoblanadi
    if (!f.ownTurn && myTurn) f.count += 1;
    if (f.ownTurn || myTurn) f.ms += now - f.since;
    f.since = null;
  }
};
const focusOf = (g, color) => {
  const f = g.focus?.[color === 'w' ? 'white' : 'black'];
  if (!f) return null;
  if (f.since) { f.ms += Date.now() - f.since; f.since = null; }
  return { count: f.count, ms: Math.round(f.ms) };
};

// ---------------- Navbat ----------------
const humanIds = (g, ps) => [g.whiteId, g.blackId].filter((id) => id && ps.get(id) && !ps.get(id).is_bot);

const onFinished = async (g) => {
  if (!enabled || g.status !== 'finished' || (g.moves || []).length < MIN_PLIES) return;
  if (queue.length >= QUEUE_MAX) { logger.warn(`Tahlil navbati to'la — ${g.id} o'tkazib yuborildi`); return; }
  // O'yin ma'lumotini darhol nusxalaymiz (xotiradan o'chib ketmasin)
  queue.push({
    id: g.id, whiteId: g.whiteId, blackId: g.blackId, startFen: g.startFen, moves: [...g.moves],
    times: g.times ? [...g.times] : null, lefts: g.lefts ? [...g.lefts] : null,
    focus: { w: focusOf(g, 'w'), b: focusOf(g, 'b') },
    result: g.result, reason: g.reason, rated: g.rated, timeBase: g.timeBase, inc: g.inc,
    whiteDelta: g.whiteDelta, blackDelta: g.blackDelta, tournamentId: g.tournamentId, at: Date.now()
  });
  pump();
};

const pump = () => {
  while (queue.length && active.size < require('../engine').LOW_MAX) {
    // Bitta o'yinchining ikki partiyasi birga olinmaydi: kunlik limit va profil hisobi adashmasin
    const i = queue.findIndex((j) => ![...active].some((a) => a.id === j.id || peopleOf(a).some((p) => peopleOf(j).includes(p))));
    if (i < 0) return;
    const [job] = queue.splice(i, 1);
    active.add(job);
    (job.run ? job.run() : job.ext ? processExternal(job) : process_(job)).catch((e) => logger.warn(`Tahlil (${job.id}): ${e.message}`)).finally(() => { active.delete(job); setImmediate(pump); setImmediate(pumpVideo); });
  }
};
// Foydalanuvchiga aytiladigan son: hali boshlanmagan bo'lsa, oldindagi partiyalar
const waitingFor = (id) => (queue.some((j) => j.id === id) ? aheadOf(id) : 0);
const peopleOf = (j) => (j.ext || j.run ? [j.playerId] : [j.whiteId, j.blackId]).filter(Boolean);

// Partiya navbatdami: oldinda nechta partiya bor (0 — hozir tahlil qilinyapti). Navbatda bo'lmasa null
const aheadOf = (id) => {
  if ([...active].some((j) => j.id === id)) return 0;
  const i = queue.findIndex((j) => j.id === id);
  return i < 0 ? null : active.size + i;
};

// Hozir tahlil qilinayotgan partiya necha foiz bo'ldi (0-99). Tahlil saqlangach yoki navbatda bo'lsa null
const pctOf = (id) => { const j = [...active].find((x) => x.id === id && !x.run); return j && !j.saved ? j.pct || 0 : null; };

const engineFn = (key) => {
  const E = require('../engine');
  return (fen, o) => E.analyse(fen, { ...o, key, low: true });
};

const tcText = (j) => (j.timeBase ? `${Math.round(j.timeBase / 60)}+${j.inc || 0}` : null);

// Bitta partiya: tahlil + saqlash + profil + g'irrom + xabarlar
const process_ = async (job, { engine = engineFn(job.id), notify = true } = {}) => {
  const ps = await P.getPlayers([job.whiteId, job.blackId]);
  const humans = humanIds(job, ps);
  if (!humans.length) return null;
  const t0 = Date.now();
  const an = await A.analyse(job, engine, { ...engineOpts(), onPct: (n) => { job.pct = n; } });
  const km = A.keyMoments(an);
  const w = ps.get(job.whiteId) || {}; const b = ps.get(job.blackId) || {};
  const names = {
    w: { id: w.id, name: w.name, rating: w.rating, bot: !!w.is_bot, delta: job.whiteDelta },
    b: { id: b.id, name: b.name, rating: b.rating, bot: !!b.is_bot, delta: job.blackDelta }
  };
  const record = {
    v: 1, gameId: job.id, at: job.at, result: job.result, reason: job.reason, tc: tcText(job), clock: job.timeBase ? { base: job.timeBase, inc: job.inc || 0 } : null, rated: !!job.rated,
    startFen: job.startFen || null, names, km, focus: job.focus, full: [], ...an
  };
  store.saveAnalysis(job.id, record); job.saved = true;
  logger.info(`📊 Tahlil tayyor: ${job.id} (${an.plies.length} yarim yurish, ${Math.round((Date.now() - t0) / 1000)} s)`);

  // Profil va g'irrom bahosi — faqat odamlar
  const kuchlar = [];
  for (const id of humans) {
    const c = id === job.whiteId ? 'w' : 'b';
    const opp = ps.get(c === 'w' ? job.blackId : job.whiteId) || {};
    const me = ps.get(id);
    const s = c === 'w' ? an.white : an.black;
    const sc = job.result === '1/2-1/2' ? 0.5 : (job.result === '1-0') === (c === 'w') ? 1 : 0;
    const entry = {
      gameId: job.id, at: job.at, color: c, acc: s.acc, top1: s.top1, acpl: s.acpl, judged: s.judged, moves: s.moves,
      counts: s.counts, time: s.time, focus: job.focus[c] || null, phaseAcc: phaseAcc(an, c),
      oppRating: opp.rating || null, oppBot: !!opp.is_bot, score: sc, rated: !!job.rated, tc: record.tc,
      ratingBefore: me ? me.rating - ((c === 'w' ? job.whiteDelta : job.blackDelta) || 0) : null
    };
    store.addProfile(id, entry); if (me) kuchlar.push([id, s]);
    if (me) mistakes(me, record, c);
    if (!opp.is_bot) await review(me).catch((e) => logger.warn(`G'irrom bahosi: ${e.message}`));
  }

  // 90% dan yuqori aniqlik uchun tanga: faqat odam bilan o'yinda va shubha bo'lmasa
  if (humans.length === 2) for (const [id, s] of kuchlar) if (!['watch', 'high'].includes(store.getFlag(id)?.level)) await require('../shop').accuracyBonus(id, job.id, s).then((x) => x && games.events.emit('tanga', x)).catch((e) => logger.warn(`Aniqlik tangasi: ${e.message}`));

  if (notify) await sendAll(job, record, ps, humans).catch((e) => logger.warn(`Tahlil xabari: ${e.message}`));
  return record;
};

// Xatolardan shaxsiy masalalar (Maktab ilovasi, "Xatolarim")
const mistakes = (me, record, c) => { require('../../services/xatolar').fromAnalysis(me, record, c).catch((e) => logger.warn(`Xatolarim: ${e.message}`)); };

// ---------------- Max: Lichess / Chess.com partiyalari ----------------
const X = require('./external');
const extGameId = (g) => `${g.source === 'lichess' ? 'lc' : 'cc'}-${String(g.extId).replace(/[^\w-]/g, '').slice(-24)}`;

// opts.free — kunlik limitga kirmaydi (hisob ulanganda ko'rsatiladigan birinchi tahlil)
const enqueueExternal = (playerId, g, opts = {}) => {
  if (!enabled) return false;
  const id = extGameId(g);
  if (queue.some((j) => j.ext && j.id === id && j.playerId === playerId)) return true;
  if (queue.length >= QUEUE_MAX) { logger.warn(`Tahlil navbati to'la — ${g.source} partiyasi o'tkazib yuborildi`); return false; }
  queue.push({ ext: true, id, playerId, g, free: !!opts.free, at: g.at || Date.now(), queuedAt: Date.now() });
  pump();
  return true;
};

const isMaxId = async (playerId) => {
  const p = (await P.getPlayers([playerId])).get(playerId);
  return !!p && (P.isMax(p) || (await isAdminTg(p.telegram_id)));
};

const processExternal = async (job, { engine = engineFn(job.id), notify = true } = {}) => {
  const { g } = job;
  const me = (await P.getPlayers([job.playerId])).get(job.playerId);
  if (!me) return null;
  // Shu partiya avval tahlil qilingan bo'lsa (masalan, tugma ikkinchi marta bosildi) — tayyorini yuboramiz
  const old = await store.getAnalysis(job.id).catch(() => null);
  if (old && (old.full || []).includes(job.playerId)) {
    if (notify) await sendExternal(me, old, g, { video: false });
    return old;
  }
  const ent = await entitled(me);
  if (!ent.full && !job.free) {
    // Limit tugagan kuni bir marta ogohlantiramiz, keyingilari jim o'tkaziladi
    if (notify && telegram && me.telegram_id && store.usedToday(me.id) === ent.cap) {
      store.useOne(me.id);
      await telegram.sendMessage(me.telegram_id, `⏳ Bugungi ${ent.cap} ta tahlil limiti tugadi. ${X.SITES[g.source].name}'dagi keyingi partiyalaringiz ertaga yana tahlil qilinadi.`).catch(() => {});
    }
    return null;
  }
  if (!ent.unlimited && !job.free) store.useOne(me.id);
  const t0 = Date.now();
  const an = await A.analyse({ startFen: g.startFen, moves: g.moves, times: g.times, lefts: g.lefts }, engine, { ...engineOpts(), onPct: (n) => { job.pct = n; } });
  const km = A.keyMoments(an);
  const names = { w: { name: g.white.name, rating: g.white.rating }, b: { name: g.black.name, rating: g.black.rating } };
  const record = {
    v: 1, gameId: job.id, at: job.at, result: g.result, reason: g.reason, tc: g.tc, clock: g.clock || null, rated: g.rated,
    startFen: g.startFen || null, names, km, focus: {}, full: [job.playerId], source: g.source, url: g.url, ...an
  };
  store.saveAnalysis(job.id, record); job.saved = true;
  logger.info(`📊 ${X.SITES[g.source].name} tahlili tayyor: ${job.id} (${me.name}): ${an.plies.length} yarim yurish, tahlil ${Math.round((Date.now() - t0) / 1000)} s, partiya tugaganidan beri ${Math.round((Date.now() - job.at) / 1000)} s`);
  mistakes(me, record, g.me);
  { const s = g.me === 'b' ? an.black : an.white; try { require('../profil').addExternal(me.id, { gameId: job.id, at: job.at, src: g.source, acc: s.acc, moves: s.moves, counts: s.counts, phaseAcc: phaseAcc(an, g.me === 'b' ? 'b' : 'w') }); } catch (e) { logger.warn(`Karta kuchi: ${e.message}`); } }
  if (notify) await sendExternal(me, record, g).catch((e) => logger.warn(`Tashqi tahlil xabari: ${e.message}`));
  return record;
};

const extHead = (g, viewer) => {
  const opp = viewer === 'w' ? g.black : g.white;
  const sc = g.result === '1/2-1/2' ? 'durang' : (g.result === '1-0') === (viewer === 'w') ? "yutdingiz" : "yutqazdingiz";
  return `🌐 Siz ${X.SITES[g.source].name}'da <b>${CAP.esc(opp.name)}</b>${opp.rating ? ` (${opp.rating})` : ''} bilan o'ynadingiz va ${sc}.`;
};

// Asosiy xabar: butun partiya videosi (oxirida tahlil kartasi), tagida qisqa xulosa va tugmalar.
// Video tayyor bo'lmasa yoki ketmasa: kartaning rasmi (ikki marta urinamiz). Quruq matn faqat Telegram rasmni ham qabul qilmasa ketadi.
const PHOTO_TIMEOUT = Number(process.env.TAHLIL_PHOTO_TIMEOUT_MS) || 20000;
const CLIP_TIMEOUT = Number(process.env.TAHLIL_CLIP_TIMEOUT_MS) || 150000;
// Fayl yuklash osilib qolsa (Node 26 + Telegraf'da shunday bo'lgan), uzoq kutmay keyingi yo'lga o'tamiz
const within = (promise, ms, what) => {
  promise.catch?.(() => {});
  let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what} osilib qoldi`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(t));
};
// Bitta video 1080x1440 da 512 MB li serverga sig'maydi (27-dekabrda server shundan o'chib yongan).
// Shuning uchun videolar birma-bir tayyorlanadi, kichik serverda o'lchami 720x960 bo'ladi.
let clipChain = Promise.resolve();
const sendClip = (...a) => { const p = clipChain.then(() => sendClipNow(...a)); clipChain = p.catch(() => {}); return p; };
// Partiya videosi (ovozli). Bo'lmasa null qaytadi (chaqiruvchi keyingi yo'lga o'tadi)
const sendClipNow = async (chatId, record, { viewer, card = null, plain = false, extra, ...more }) => {
  if (!telegram.sendVideo || !telegram.sendAnimation || process.env.TAHLIL_CLIP === 'off') return null;
  const E = require('../engine'); let clip = null;
  try {
    E.setTight?.(true); const t0 = Date.now();
    const make = (o) => require(process.env.TAHLIL_CLIP_ISHCHI === 'off' ? './clip' : './clipIsh').render(record, { viewer, card, plain, outDir: path.join(store.DIR, 'video'), name: `${record.gameId}-${viewer}-klip`, timeout: CLIP_TIMEOUT, ...(E.small?.() ? { maxScale: 1.2 } : {}), ...more, ...o });
    // Birinchi urinish chiqmasa (vaqt yoki xotira yetmasa), yengil nusxasi yasaladi: rasm faqat eng oxirgi yo'l
    clip = await make().catch((e) => { logger.warn(`Partiya videosi (${record.gameId}), yengil nusxasi yasaladi: ${e.message}`); return make({ lite: true, maxScale: 0.9 }); });
    const opt = { ...extra, width: clip.width, height: clip.height, duration: Math.round(clip.duration), thumbnail: { source: clip.thumb } }; const file = { source: clip.mp4, filename: 'livo-partiya.mp4' };
    // Ovozli bo'lsa oddiy video, ovozsiz qolsa GIF kabi animatsiya bo'lib ketadi
    const sent = await within(clip.sound ? telegram.sendVideo(chatId, file, { ...opt, supports_streaming: true }) : telegram.sendAnimation(chatId, file, opt), PHOTO_TIMEOUT * 3, 'video yuborish');
    logger.info(`🎬 Partiya videosi yuborildi: ${record.gameId} (${Math.round((Date.now() - t0) / 1000)} s)`);
    return sent;
  } catch (e) { logger.warn(`Partiya videosi (${record.gameId}): ${e.message}`); return null; } finally {
    E.setTight?.(false);
    for (const f of [clip?.mp4, clip?.thumb]) if (f) fs.unlink(f, () => {});
  }
};
const sendReport = async (chatId, record, { viewer, head, kb }) => {
  const base = { an: record, km: record.km, names: record.names, result: record.result, reason: record.reason, viewer, head };
  const extra = { caption: CAP.cardCaption(base), parse_mode: 'HTML', reply_markup: kb };
  const warn = (what) => (e) => { logger.warn(`${what} (${record.gameId}): ${e.message}`); return null; };
  const img = process.env.TAHLIL_CARD === 'off' ? null : await require('./card').render(record, { viewer }).catch(warn('Tahlil kartasi'));
  const sent = await sendClip(chatId, record, { viewer, card: img, extra });
  if (sent) return sent;
  if (img && telegram.sendPhoto) for (let k = 0; k < 2; k++) {
    const sent = await within(telegram.sendPhoto(chatId, { source: img }, extra), PHOTO_TIMEOUT, 'rasm yuborish').catch(warn('Tahlil rasmi'));
    if (sent) return sent;
  }
  return telegram.sendMessage(chatId, CAP.fullCaption({ ...base, tc: record.tc }), { parse_mode: 'HTML', reply_markup: kb });
};

const sendExternal = async (me, record, g, { video = true } = {}) => {
  if (!telegram || !me.telegram_id) return;
  const viewer = g.me;
  const kb = { inline_keyboard: [[openBtn(record.gameId)]] }; // tahlil faqat LIVO ichida ochiladi, boshqa saytga havola qo'yilmaydi
  const sent = await sendReport(me.telegram_id, record, { viewer, head: extHead(g, viewer), kb }).catch((e) => { logger.warn(`Tashqi tahlil xabari: ${e.message}`); return null; });
  if (video && sent) queueVideo({ record, chatId: me.telegram_id, viewer, replyTo: sent.message_id, kb });
};

// ---------------- Videolar: alohida navbat ----------------
// Rasmli tahlil o'yin tugashi bilan keladi. Video (sekin serverda bir necha daqiqa) tayyor bo'lgach
// o'sha xabarga javob qilib yuboriladi va keyingi partiyalar tahlilini to'xtatib turmaydi.
const videoQueue = [];
let videoRunning = false;
const VIDEO_MAX = 20;
const queueVideo = (job) => {
  if (process.env.TAHLIL_VIDEO !== 'full') return; // partiya animatsiyasi asosiy xabarning o'zida; alohida uzun video faqat shu sozlama bilan
  if (videoQueue.length >= VIDEO_MAX) { logger.warn(`Video navbati to'la — ${job.record.gameId} videosiz qoldi`); return; }
  videoQueue.push(job);
  pumpVideo();
};
const pumpVideo = () => {
  // Tahlil navbati bo'sh bo'lmasa video kutadi: sekin serverda ular bir-birini to'xtatib qo'ymasin
  if (videoRunning || !videoQueue.length || active.size || queue.length) return;
  videoRunning = true; require('../engine').setTight(true);
  const job = videoQueue.shift();
  sendVideoFor(job).catch((e) => logger.warn(`Tahlil videosi (${job.record.gameId}): ${e.message}`)).finally(() => { videoRunning = false; require('../engine').setTight(false); setImmediate(pumpVideo); });
};
const VIDEO_TIMEOUT = Number(process.env.TAHLIL_VIDEO_TIMEOUT_MS) || 10 * 60 * 1000;
const sendVideoFor = async ({ record, chatId, viewer, replyTo, kb }) => {
  const t0 = Date.now();
  // Video osilib qolsa navbat to'xtab qolmasin
  const media = await Promise.race([renderFor(record, viewer),
    new Promise((_, no) => { const t = setTimeout(() => no(new Error('video juda uzoq tayyorlandi')), VIDEO_TIMEOUT); t.unref?.(); })]);
  const extra = {
    caption: "🎬 <b>Partiya videosi</b> — eng muhim lahzalar. Do'stlaringizga ham yuboring!", parse_mode: 'HTML', reply_markup: kb,
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {})
  };
  try {
    if (media?.mp4) await telegram.sendVideo(chatId, { source: media.mp4 }, { ...extra, supports_streaming: true, width: 720, height: 1280, duration: Math.round(media.duration), thumbnail: media.poster ? { source: media.poster } : undefined });
    else if (media?.gif) await telegram.sendAnimation(chatId, { source: media.gif }, extra);
    logger.info(`🎬 Tahlil videosi yuborildi: ${record.gameId} (${Math.round((Date.now() - t0) / 1000)} s)`);
  } finally {
    for (const f of [media?.mp4, media?.gif, media?.poster]) if (f) fs.unlink(f, () => {});
  }
};

const phaseAcc = (an, c) => require('./card').phaseAcc(an.plies, c, an.evals);

// ---------------- G'irrom bahosi ----------------
const review = async (player) => {
  if (!player) return null;
  const prof = (await store.profile(player.id)).filter((e) => !e.oppBot);
  const sus = SUS.score(prof, { rating: player.rating, priorGames: Math.max(0, (player.games || 0) - prof.length) });
  const old = store.getFlag(player.id);
  if (sus.level === 'clean' && !old) return sus;
  if (old?.status === 'blocked' && old.until && old.until <= Date.now()) { old.status = 'open'; old.until = null; }
  const flag = {
    ...(old || {}), score: sus.score, level: sus.level, reasons: sus.reasons, stats: sus.stats,
    games: prof.slice(-10).map((e) => ({ gameId: e.gameId, at: e.at, acc: e.acc, top1: e.top1, acpl: e.acpl, focus: e.focus?.count || 0, score: e.score })),
    name: player.name, username: player.username || null, rating: player.rating, totalGames: player.games || 0,
    updatedAt: Date.now(), status: old?.status || 'open'
  };
  // "Toza" deb belgilangan bo'lsa — ball 10 dan ko'p oshgandagina qayta ochiladi
  if (old?.status === 'clean' && sus.score >= SUS.LEVEL.high && sus.score >= (old.clearedAt || 0) + 10) flag.status = 'open';
  store.setFlag(player.id, flag);
  const alerted = old?.alertedScore || 0;
  if (sus.level === 'high' && flag.status === 'open' && sus.score >= alerted + 10) {
    flag.alertedScore = sus.score;
    if (process.env.JARIMA === '1') await punish(player, flag).catch((e) => logger.warn(`Jarima: ${e.message}`));
    store.setFlag(player.id, flag);
    await alertAdmins(player, sus, flag.games).catch((e) => logger.warn(`Adminga ogohlantirish: ${e.message}`));
  }
  return sus;
};

// Avtomatik chora: birinchi marta ogohlantirish va tanga jarimasi, shundan keyin ham davom etsa 3 kunlik blok.
// 30 kunlik va butunlay bloklash faqat ega yoki admin qarori bilan. "Toza" deyilsa, jarima qaytariladi.
const FINE = 10; const DAY = 864e5;
const tell = async (playerId, text) => { const p = await P.getPlayer(playerId).catch(() => null); if (telegram && p?.telegram_id && !p.is_bot) await telegram.sendMessage(p.telegram_id, text, { parse_mode: 'HTML' }).catch(() => {}); };
const punish = async (player, flag) => {
  const took = await require('../shop').fine(player.id, FINE).catch(() => 0); flag.fined = (flag.fined || 0) + took; const coins = took ? ` Hisobingizdan ${took} tanga olindi.` : '';
  if (!flag.warnedAt) {
    flag.warnedAt = Date.now(); flag.auto = 'ogohlantirildi';
    return tell(player.id, `⚠️ <b>Ogohlantirish</b>\nO'yinlaringizda kompyuter yordamiga o'xshash belgilar ko'rindi.${coins}\n\nYana takrorlansa, hisob 3 kunga to'xtatiladi. Halol o'ynagan bo'lsangiz, ustozga yozing: tekshirib, tangani qaytaramiz.`);
  }
  flag.status = 'blocked'; flag.until = Date.now() + 3 * DAY; flag.decidedBy = 'avtomatik'; flag.decidedAt = Date.now(); flag.auto = '3 kunga bloklandi';
  return tell(player.id, `⛔ <b>Hisobingiz 3 kunga to'xtatildi</b>\nOgohlantirishdan keyin ham kompyuter yordamiga o'xshash o'yinlar davom etdi.${coins}\n\nNorozi bo'lsangiz, ustozga yozing.`);
};

const admins = async () => {
  const staff = await require('../../services/staff').list().catch(() => []);
  return staff.filter((s) => s.active && s.telegram_id && ['owner', 'admin'].includes(s.role));
};
const isAdminTg = async (tgId) => {
  const s = await require('../../services/staff').byTelegramId(tgId).catch(() => null);
  return !!s && ['owner', 'admin'].includes(s.role);
};

const flagButtons = (playerId) => ({
  inline_keyboard: [[
    { text: '✅ Tekshirildi — toza', callback_data: `gr:c:${playerId}`, style: 'success' },
  ], [
    { text: '3 kunga', callback_data: `gr:3:${playerId}`, style: 'danger' },
    { text: '30 kunga', callback_data: `gr:30:${playerId}`, style: 'danger' },
    { text: '⛔ Butunlay', callback_data: `gr:b:${playerId}`, style: 'danger' }
  ]]
});

const alertAdmins = async (player, sus, gamesRow) => {
  if (!telegram) return;
  const auto = store.getFlag(player.id)?.auto; const text = CAP.alertText({ player, sus, games: gamesRow }) + (auto ? `\n\n🤖 Bot o'zi: <b>${auto}</b>. Xato bo'lsa, "toza"ni bosing: jarima qaytadi.` : '');
  for (const a of await admins()) {
    await telegram.sendMessage(a.telegram_id, text, { parse_mode: 'HTML', reply_markup: flagButtons(player.id) }).catch(() => {});
  }
};

// Admin qarori (Telegram tugmasi yoki /admin sahifasi)
const decide = async (playerId, status, by, days = null) => {
  const f = store.getFlag(playerId);
  if (!f) { const e = new Error('Bayroq topilmadi'); e.expose = true; throw e; }
  const next = { ...f, status, decidedBy: by || null, decidedAt: Date.now(), until: status === 'blocked' && days ? Date.now() + days * DAY : null };
  if (status === 'clean') { next.clearedAt = f.score; next.warnedAt = null; next.auto = null; if (f.fined) { await require('../shop').refund(playerId, f.fined).then(() => { next.fined = 0; }).catch((e) => logger.warn(`Jarimani qaytarish: ${e.message}`)); } }
  store.setFlag(playerId, next);
  if (status === 'blocked') await tell(playerId, `⛔ <b>Hisobingiz ${days ? `${days} kunga` : 'butunlay'} to'xtatildi</b>\nSababi: o'yinlarda kompyuter yordami. Savol bo'lsa, ustozga yozing.`);
  else if (f.status === 'blocked' || f.fined) await tell(playerId, `✅ <b>Hisobingiz tekshirildi, hammasi joyida</b>\nYana o'ynashingiz mumkin.${f.fined && !next.fined ? ` ${f.fined} tanga qaytarildi.` : ''}`);
  logger.info(`🛡 G'irrom qarori: ${f.name} → ${status} (${by || '?'})`);
  return next;
};

// ---------------- Kunlik limit ----------------
const entitled = async (player) => {
  if (await isAdminTg(player.telegram_id)) return { full: true, pro: true, unlimited: true, cap: Infinity };
  const pro = P.isPro(player) || P.hasPro(player);
  const cap = pro ? PAID_PER_DAY : P.isStudent(player) ? Math.max(STUDENT_PER_DAY, FREE_PER_DAY) : FREE_PER_DAY;
  return { full: store.usedToday(player.id) < cap, pro, cap };
};

// ---------------- Xabarlar ----------------
const renderFor = async (record, viewer) => {
  const V = require('./video');
  const outDir = path.join(store.DIR, 'video');
  const spec = {
    startFen: record.startFen, plies: record.plies, flip: viewer === 'b', timeControl: record.tc, opening: record.opening,
    white: { ...record.names.w, acc: record.white.acc, counts: record.white.counts },
    black: { ...record.names.b, acc: record.black.acc, counts: record.black.counts },
    decisive: record.km.decisive, finest: record.km.finest, moments: record.km.moments,
    resultText: CAP.resultText(record.result), reasonText: CAP.reasonText(record.reason),
    botUsername, moveNo: A.moveNo
  };
  return V.render(spec, { outDir, name: `${record.gameId}-${viewer}`, busy: () => active.size > 0 || queue.length > 0 });
};

// Havola o'yinchining o'ziniki: undan kelgan do'st uchun ikkalasiga Pro kunlari (taklif.js)
const shareUrl = (playerId) => {
  const link = botUsername ? `https://t.me/${botUsername}?start=${playerId ? `d_${playerId}` : 'tahlil'}` : '';
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Men LIVO Chess Play'da o'ynadim — partiyam tahlili. Siz ham sinab ko'ring!")}`;
};

const buttons = (gameId, playerId) => ({
  inline_keyboard: [
    [openBtn(gameId)],
    ...(botUsername ? [[{ text: "👥 Do'stlarga yuborish", url: shareUrl(playerId) }]] : [])
  ]
});

const sendAll = async (job, record, ps, humans) => {
  if (!telegram) return;
  await require('./words').ready(record);
  for (const id of humans) {
    const p = ps.get(id); if (!p?.telegram_id) continue;
    const viewer = id === job.whiteId ? 'w' : 'b';
    const ent = await entitled(p);
    if (!ent.full) {
      const short = CAP.shortCaption({ an: record, names: record.names, result: record.result, reason: record.reason, viewer }); const opt = { parse_mode: 'HTML', reply_markup: buttons(job.id, id) };
      if (!(await sendClip(p.telegram_id, record, { viewer, plain: true, extra: { ...opt, caption: short } }))) await telegram.sendMessage(p.telegram_id, short, opt).catch(() => {});
      continue;
    }
    if (!ent.unlimited) store.useOne(id);
    record.full = [...new Set([...(record.full || []), id])];
    store.saveAnalysis(job.id, record);
    const sent = await sendReport(p.telegram_id, record, { viewer, kb: buttons(job.id, id) })
      .catch((e) => { logger.warn(`Tahlil yuborilmadi (${p.name}): ${e.message}`); return null; });
    if (sent) logger.info(`📨 Tahlil yuborildi: ${job.id} → ${p.name}`);
    queueVideo({ record, chatId: p.telegram_id, viewer, replyTo: sent?.message_id, kb: buttons(job.id, id) });
  }
};

// ---------------- Mijoz uchun ko'rinish ----------------
// To'liq yurishlar faqat to'liq tahlil olgan o'yinchiga, Pro'ga yoki adminga; qolganlarga qisqa xulosa
const LA = require('../../../public/review/accuracy');
const viewFor = async (gameId, player) => {
  const r = await store.getAnalysis(gameId);
  if (!r) return null;
  let full = !!r.open || !!player && ((r.full || []).includes(player.id) || P.isPro(player));
  if (player && !full) full = await isAdminTg(player.telegram_id);
  const base = {
    gameId: r.gameId, at: r.at || null, source: r.source || 'livo', result: r.result, reason: r.reason, tc: r.tc, clock: r.clock || null, opening: r.opening, names: r.names,
    white: r.white, black: r.black, km: r.km, startFen: r.startFen, resultText: CAP.resultText(r.result), reasonText: CAP.reasonText(r.reason)
  };
  if (!full) return { ...base, locked: true, plies: r.plies.map((m) => ({ san: m.san, color: m.color })) };
  const words = await require('./words').ready(r);
  return { ...base, locked: false, turning: LA.turning([r.plies[0]?.evalBefore ?? 20, ...r.plies.map((m) => m.evalAfter)].map(LA.winPct)), plies: r.plies.map((m, i) => ({ why: words[i]?.text || '', san: m.san, uci: m.uci, color: m.color, cls: m.cls, acc: m.acc, best: m.best, bestSan: m.bestSan, evalAfter: m.evalAfter, from: m.from, to: m.to, ms: m.ms, left: m.left })), evals: r.evals };
};

// Admin: chuqur qayta tekshirish (oxirgi 3 partiya, kuchliroq dvigatel bilan) — navbat bo'sh paytda
const deepRecheck = async (playerId) => {
  const prof = (await store.profile(playerId)).filter((e) => !e.oppBot).slice(-3);
  const out = [];
  for (const e of prof) {
    const r = await store.getAnalysis(e.gameId);
    if (!r) continue;
    const an = await A.analyse({ startFen: r.startFen, moves: r.plies.map((m) => m.san), times: r.plies.map((m) => m.ms), lefts: r.plies.map((m) => m.left) }, engineFn(e.gameId), DEEP);
    const s = e.color === 'w' ? an.white : an.black;
    out.push({ gameId: e.gameId, acc: s.acc, top1: s.top1, acpl: s.acpl, depth: DEEP.depth });
  }
  const f = store.getFlag(playerId);
  if (f) store.setFlag(playerId, { ...f, deep: { at: Date.now(), games: out } });
  return out;
};

// ---------------- Bot tugmalari ----------------
// /lichess <nik>, /chesscom <nik>, "... off" — Max uchun hisob ulash
const EXT_BUTTON = '🌐 Chess.com / Lichess';
const EXT_LOCKED = "🔒 Lichess va Chess.com partiyalaringizni avtomatik tahlil qilish — <b>LIVO Max</b> imkoniyati.\nBatafsil bilish uchun ustozga yozing.";
const EXT_SPEED = "Lichess'dan odatda yarim daqiqa atrofida, Chess.com'dan 1-2 daqiqada; video keyinroq keladi.";
// Nik kutilayotgan o'yinchilar: tgId -> { site, at } (10 daqiqa amal qiladi)
const waitingNick = new Map();
const NICK_TTL = 10 * 60 * 1000;

// "/ulash" va "🌐 Chess.com / Lichess" tugmasi: ikkala sayt holati + tugmalar
const extMenu = async (ctx) => {
  const me = await P.ensurePlayer(ctx.from);
  const L = X.linksOf(me.id);
  const allowed = P.isMax(me) || (await isAdminTg(ctx.from.id));
  const line = (site) => {
    if (!L[site]) return `${X.SITES[site].name}: ulanmagan`;
    const h = X.health[site];
    const down = h.err && Date.now() - h.okAt > 5 * 60 * 1000;
    return `${X.SITES[site].name}: <b>${CAP.esc(L[site].user)}</b> ${down ? "⚠️ sayt hozir javob bermayapti, o'zi qayta urinadi" : '✅'}`;
  };
  const text = `🌐 <b>Chess.com va Lichess</b>\n\nU yerda o'ynagan har partiyangizning tahlili shu chatga o'zi keladi. ${EXT_SPEED}\n\n` +
    `${line('chesscom')}\n${line('lichess')}` + (allowed ? '' : `\n\n${EXT_LOCKED}`);
  const row = (site) => L[site]
    ? [{ text: `✖️ ${X.SITES[site].name}ni uzish`, callback_data: `xu:${site}` }]
    : [{ text: `🔗 ${X.SITES[site].name}ni ulash`, callback_data: `xl:${site}` }];
  const last = allowed ? Object.keys(X.SITES).filter((s) => L[s]).map((s) => [{ text: `📊 Oxirgi ${X.SITES[s].name} partiyam`, callback_data: `xg:${s}`, style: 'primary' }]) : [];
  return ctx.reply(text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: [...last, row('chesscom'), row('lichess')] } });
};

// Nik qabul qilib ulaydi (buyruqdan ham, tugmadan keyingi xabardan ham)
const linkNick = async (ctx, me, site, nick) => {
  const S = X.SITES[site];
  await ctx.sendChatAction('typing').catch(() => {});
  let r;
  try { r = await X.link(me.id, site, nick); } catch (e) {
    // Sayt serverimizga javob bermadi: nikni rad etmaymiz, saqlab qo'yamiz. Sayt javob bergach partiyalari o'zi topiladi.
    logger.warn(`${S.name} ulash (${nick}): ${e.message}`);
    r = X.linkUnchecked(me.id, site, nick);
    if (r.ok) {
      waitingNick.delete(ctx.from.id);
      return ctx.reply(`✅ Nikingiz saqlandi: <b>${CAP.esc(r.user)}</b>\n${S.name} hozir tekshirishga javob bermadi. Nik saytdagidek yozilganini ko'rib chiqing; xato bo'lsa, /ulash orqali o'zgartirasiz. Keyingi partiyangiz tahlili o'zi keladi.`, { parse_mode: 'HTML' });
    }
  }
  if (!r.ok) {
    waitingNick.set(ctx.from.id, { site, at: Date.now() });
    return ctx.reply(r.code === 'none' ? `❗ ${S.name}'da "${CAP.esc(nick)}" degan o'yinchi topilmadi. Nikni tekshirib, qayta yuboring.` : `❗ Nik noto'g'ri yozilgan. Faqat nikni yuboring, masalan: <code>Magnus</code>`, { parse_mode: 'HTML' });
  }
  waitingNick.delete(ctx.from.id);
  await ctx.reply(`✅ ${S.name} hisobingiz ulandi: <b>${CAP.esc(r.user)}</b>
Endi u yerda o'ynagan har partiyangizning tahlili shu yerga o'zi keladi. ${EXT_SPEED}

Hozir oxirgi partiyangizni ko'rsataman.`, { parse_mode: 'HTML' });
  return sendLast(ctx, me, site, { free: true, user: r.user });
};

// Oxirgi tugagan partiyani topib tahlilga qo'yadi (ulanganda — limitga kirmaydi)
const sendLast = async (ctx, me, site, { free = false, user = X.linksOf(me.id)[site]?.user } = {}) => {
  const S = X.SITES[site];
  if (!user) return askNick(ctx, site);
  let g;
  try { g = await X.lastGame(site, user); } catch (e) {
    logger.warn(`${S.name} oxirgi partiya: ${e.message}`);
    return ctx.reply(`⚠️ ${S.name} hozir javob bermadi. Birozdan keyin qayta urinib ko'ring.`);
  }
  if (!g) return ctx.reply(`${S.name}'da tahlil qilsa bo'ladigan partiya topilmadi. Bitta partiya o'ynang, tahlili o'zi keladi.`);
  if (!free) {
    const ent = await entitled(me); const old = await store.getAnalysis(extGameId(g)).catch(() => null);
    if (!ent.full && !(old?.full || []).includes(me.id)) return ctx.reply(`⏳ Bugungi ${ent.cap} ta tahlil limiti tugadi. Ertaga yana tahlil qilinadi.`);
  }
  const queued = enqueueExternal(me.id, g, { free });
  const ahead = queued ? waitingFor(extGameId(g)) : 0;
  if (queued && ahead) await ctx.reply(`⏳ Partiyangiz navbatga qo'yildi, oldingizda <b>${ahead} ta</b> partiya bor. Tahlil tayyor bo'lishi bilan shu yerga o'zi keladi.`, { parse_mode: 'HTML' });
  else if (queued && !free) await ctx.reply(`🔎 ${S.name}'dagi oxirgi partiyangizni tahlil qilyapman.`);
  if (!queued) return ctx.reply("⚠️ Hozir navbat to'la. Birozdan keyin qayta urinib ko'ring.");
};

// Maktab ilovasida ulangan (yoki uzilgan) nikni Play'dagi avtomatik tahlilga ham ulaydi.
// Max bo'lsa, oxirgi partiyasi darhol tahlil qilinadi — ulanish ishlaganini o'zi ko'radi.
const adoptLink = async (tgId, site, username, old = null) => {
  const p = await P.byTelegram(tgId);
  if (!p) return false; // Play'da hali o'ynamagan
  const cur = X.linksOf(p.id)[site]?.user;
  const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  if (!username) { if (cur && same(cur, old)) X.unlink(p.id, site); return true; } // Play'da boshqa nik ulangan bo'lsa tegilmaydi
  if (same(cur, username)) return true;
  X.setLink(p.id, site, username);
  if (await isMaxId(p.id)) {
    const g = await X.lastGame(site, username);
    if (g) enqueueExternal(p.id, g, { free: true });
  }
  return true;
};

const askNick = (ctx, site) => {
  waitingNick.set(ctx.from.id, { site, at: Date.now() });
  const ex = site === 'chesscom' ? 'chess.com/member/Magnus' : 'lichess.org/@/Magnus';
  return ctx.reply(`✍️ ${X.SITES[site].name}dagi nikingizni yuboring.\nProfil havolasi ham bo'ladi, masalan: <code>${ex}</code>`, { parse_mode: 'HTML' });
};

const extCommand = async (ctx, site) => {
  const S = X.SITES[site];
  const me = await P.ensurePlayer(ctx.from);
  const arg = String(ctx.message?.text || '').split(/\s+/).slice(1).join(' ').trim();
  const cur = X.linksOf(me.id)[site];
  if (/^(off|o'chirish|uzish)$/i.test(arg)) {
    X.unlink(me.id, site);
    return ctx.reply(`✅ ${S.name} hisobi uzildi. Endi u yerdagi partiyalar tahlil qilinmaydi.`);
  }
  if (!(P.isMax(me) || (await isAdminTg(ctx.from.id)))) return ctx.reply(EXT_LOCKED, { parse_mode: 'HTML' });
  if (!arg) {
    if (cur) return extMenu(ctx);
    return askNick(ctx, site);
  }
  return linkNick(ctx, me, site, arg);
};

const registerBot = (bot, { safe, answer, sendCard }) => {
  for (const site of Object.keys(X.SITES)) {
    bot.command(site === 'chesscom' ? ['chesscom', 'chess'] : site, safe(async (ctx) => {
      if (ctx.chat?.type !== 'private') return;
      await extCommand(ctx, site);
    }));
  }
  bot.command(['ulash', 'hisob'], safe(async (ctx) => { if (ctx.chat?.type === 'private') await extMenu(ctx); }));
  bot.hears(EXT_BUTTON, safe(async (ctx) => { if (ctx.chat?.type === 'private') await extMenu(ctx); }));
  bot.action(/^x(l|u|g):(lichess|chesscom)$/, safe(async (ctx) => {
    await answer(ctx);
    const site = ctx.match[2];
    const me = await P.ensurePlayer(ctx.from);
    if (ctx.match[1] === 'u') {
      X.unlink(me.id, site);
      return ctx.reply(`✅ ${X.SITES[site].name} hisobi uzildi.`);
    }
    if (!(P.isMax(me) || (await isAdminTg(ctx.from.id)))) return ctx.reply(EXT_LOCKED, { parse_mode: 'HTML' });
    if (ctx.match[1] === 'g') return sendLast(ctx, me, site);
    return askNick(ctx, site);
  }));
  // Tugmadan keyin yuborilgan nik (buyruq bo'lmasa)
  bot.on('text', async (ctx, next) => {
    const w = ctx.chat?.type === 'private' && waitingNick.get(ctx.from.id);
    const t = String(ctx.message.text || '').trim();
    if (!w || t.startsWith('/') || Date.now() - w.at > NICK_TTL || G.isGame(ctx.message)) return next();
    return safe(async () => linkNick(ctx, await P.ensurePlayer(ctx.from), w.site, t))(ctx);
  });
  // Guruhda /livo (partiyaga javob qilib) va shaxsiy chatga tashlangan PGN
  G.registerBot(bot, { safe });
  bot.action(/^tz:([\w-]{4,40})$/, safe(async (ctx) => {
    await answer(ctx);
    await sendCard(ctx, '#tahlil=' + ctx.match[1]);
  }));
  bot.action(/^gr:(c|b|3|30):([0-9a-f-]{36})$/, safe(async (ctx) => {
    if (!(await isAdminTg(ctx.from.id))) return answer(ctx, 'Bu tugma faqat LIVO Chess ma\'muriyati uchun.', true);
    const kun = Number(ctx.match[1]) || null; const blok = ctx.match[1] !== 'c'; const f = await decide(ctx.match[2], blok ? 'blocked' : 'clean', ctx.from.username || String(ctx.from.id), kun);
    await answer(ctx, blok ? '⛔ Bloklandi' : '✅ Toza deb belgilandi');
    const note = blok ? `\n\n⛔ <b>${kun ? `${kun} kunga` : 'Butunlay'} bloklandi</b> — ${CAP.esc(f.decidedBy)}` : `\n\n✅ <b>Tekshirildi — toza</b> — ${CAP.esc(f.decidedBy)}`;
    const msg = ctx.callbackQuery.message;
    await ctx.editMessageText(CAP.esc(msg.text || '') + note, { parse_mode: 'HTML' }).catch(() => {});
  }));
};

// ---------------- /livo: istalgan partiya (PGN yoki havola) ----------------
const G = require('./guruh');
G.setup({
  tg: () => telegram, bot: () => botUsername, engine: (id) => engineFn(id), opts: engineOpts, sendClip, within, entitled,
  isMax: async (p) => P.isMax(p) || (await isAdminTg(p.telegram_id)),
  isOwn: (p) => P.tierOfPlayer?.(p).via === 'student' && !P.isPro(p), // Pro'si faqat o'quvchi bo'lgani uchun
  push: (job) => { if (!enabled || queue.length >= QUEUE_MAX) return false; queue.push(job); pump(); return true; }, ahead: waitingFor
});

const init = ({ telegram: tg, username, url }) => {
  webUrl = /^https:\/\//.test(url || '') ? url : '';
  telegram = tg; botUsername = username || null;
  store.init().catch(() => {});
  games.events.on('finished', (g) => { onFinished(g).catch((e) => logger.warn(`Tahlil navbati: ${e.message}`)); });
  // Dvigatel oldindan tayyor tursin: birinchi tahlil yuklanishni kutib qolmaydi
  if (process.env.NODE_ENV !== 'test') require('../engine').start().catch(() => {});
  X.start({ isAllowed: isMaxId, onGame: async (pid, g) => { enqueueExternal(pid, g); } });
};

// Ega yoki admin: arxivdagi o'yin videosini o'z Telegramiga oladi
const egaVideo = (a) => require('./egaga').request(a, { tg: () => telegram, engine: engineFn, opts: engineOpts, sendReport, openBtn, ahead: waitingFor, push: (job) => { if (!enabled || !telegram || queue.length >= QUEUE_MAX) return false; queue.push(job); pump(); return true; } });

const setEnabled = (v) => { enabled = v; };

module.exports = {
  init, registerBot, openBtn, extMenu, adoptLink, EXT_BUTTON, focus, onFinished, process_, processExternal, enqueueExternal, isMaxId, review, decide, viewFor, deepRecheck, entitled, renderFor,
  egaVideo, isBlocked: store.isBlocked, setEnabled, queueSize: () => queue.length + active.size, aheadOf, pctOf, FREE_PER_DAY, PAID_PER_DAY, ENGINE
};
