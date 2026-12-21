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
 * Navbat bittalab ishlaydi (Render bepul tarifi uchun): dvigatel tahlili → saqlash →
 * g'irrom bahosi → o'yinchilarga xabar (video bilan, kunlik limit bo'yicha) → kerak bo'lsa adminga ogohlantirish.
 */

const MIN_PLIES = 10;
const QUEUE_MAX = 40;
const FREE_PER_DAY = Number(process.env.TAHLIL_FREE_PER_DAY ?? 1);
const ENGINE = {
  movetime: Number(process.env.TAHLIL_MOVETIME) || 250,
  depth: Number(process.env.TAHLIL_DEPTH) || 14,
  maxPlies: 160
};
const DEEP = { movetime: Number(process.env.TAHLIL_DEEP_MOVETIME) || 1500, depth: 20, maxPlies: 200 };

let telegram = null;
let botUsername = null;
const queue = [];
let running = false;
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
  if (running || !queue.length) return;
  running = true;
  const job = queue.shift();
  process_(job).catch((e) => logger.warn(`Tahlil (${job.id}): ${e.message}`)).finally(() => { running = false; setImmediate(pump); });
};

const engineFn = () => {
  const E = require('../engine');
  return (fen, o) => E.analyse(fen, o);
};

const tcText = (j) => (j.timeBase ? `${Math.round(j.timeBase / 60)}+${j.inc || 0}` : null);

// Bitta partiya: tahlil + saqlash + profil + g'irrom + xabarlar
const process_ = async (job, { engine = engineFn(), notify = true } = {}) => {
  const ps = await P.getPlayers([job.whiteId, job.blackId]);
  const humans = humanIds(job, ps);
  if (!humans.length) return null;
  const t0 = Date.now();
  const an = await A.analyse(job, engine, ENGINE);
  const km = A.keyMoments(an);
  const w = ps.get(job.whiteId) || {}; const b = ps.get(job.blackId) || {};
  const names = {
    w: { id: w.id, name: w.name, rating: w.rating, bot: !!w.is_bot, delta: job.whiteDelta },
    b: { id: b.id, name: b.name, rating: b.rating, bot: !!b.is_bot, delta: job.blackDelta }
  };
  const record = {
    v: 1, gameId: job.id, at: job.at, result: job.result, reason: job.reason, tc: tcText(job), rated: !!job.rated,
    startFen: job.startFen || null, names, km, focus: job.focus, full: [], ...an
  };
  store.saveAnalysis(job.id, record);
  logger.info(`📊 Tahlil tayyor: ${job.id} (${an.plies.length} yarim yurish, ${Math.round((Date.now() - t0) / 1000)} s)`);

  // Profil va g'irrom bahosi — faqat odamlar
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
    store.addProfile(id, entry);
    if (!opp.is_bot) await review(me).catch((e) => logger.warn(`G'irrom bahosi: ${e.message}`));
  }

  if (notify) await sendAll(job, record, ps, humans).catch((e) => logger.warn(`Tahlil xabari: ${e.message}`));
  return record;
};

// Bosqichlar bo'yicha aniqlik (keyinchalik o'yinchi kartasi uchun)
const phaseAcc = (an, c) => {
  const out = {};
  for (const ph of ['opening', 'middlegame', 'endgame']) {
    const xs = an.plies.filter((m) => m.color === c && m.phase === ph).map((m) => m.acc);
    if (xs.length >= 3) out[ph] = Math.round(xs.reduce((a, x) => a + x, 0) / xs.length);
  }
  return out;
};

// ---------------- G'irrom bahosi ----------------
const review = async (player) => {
  if (!player) return null;
  const prof = (await store.profile(player.id)).filter((e) => !e.oppBot);
  const sus = SUS.score(prof, { rating: player.rating, priorGames: Math.max(0, (player.games || 0) - prof.length) });
  const old = store.getFlag(player.id);
  if (sus.level === 'clean' && !old) return sus;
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
    store.setFlag(player.id, flag);
    await alertAdmins(player, sus, flag.games).catch((e) => logger.warn(`Adminga ogohlantirish: ${e.message}`));
  }
  return sus;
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
    { text: '⛔ Bloklash', callback_data: `gr:b:${playerId}`, style: 'danger' }
  ]]
});

const alertAdmins = async (player, sus, gamesRow) => {
  if (!telegram) return;
  const text = CAP.alertText({ player, sus, games: gamesRow });
  for (const a of await admins()) {
    await telegram.sendMessage(a.telegram_id, text, { parse_mode: 'HTML', reply_markup: flagButtons(player.id) }).catch(() => {});
  }
};

// Admin qarori (Telegram tugmasi yoki /admin sahifasi)
const decide = async (playerId, status, by) => {
  const f = store.getFlag(playerId);
  if (!f) { const e = new Error('Bayroq topilmadi'); e.expose = true; throw e; }
  const next = { ...f, status, decidedBy: by || null, decidedAt: Date.now() };
  if (status === 'clean') next.clearedAt = f.score;
  store.setFlag(playerId, next);
  logger.info(`🛡 G'irrom qarori: ${f.name} → ${status} (${by || '?'})`);
  return next;
};

// ---------------- Kunlik limit ----------------
const entitled = async (player) => {
  if (P.isPro(player) || (await isAdminTg(player.telegram_id))) return { full: true, pro: true };
  if (store.usedToday(player.id) < FREE_PER_DAY) return { full: true, pro: false };
  return { full: false, pro: false };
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
  return V.render(spec, { outDir, name: `${record.gameId}-${viewer}` });
};

const shareUrl = () => {
  const link = botUsername ? `https://t.me/${botUsername}?start=tahlil` : '';
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Men LIVO Chess Play'da o'ynadim — partiyam tahlili. Siz ham sinab ko'ring!")}`;
};

const buttons = (gameId) => ({
  inline_keyboard: [
    [{ text: '🔍 Tahlilni ochish', callback_data: `tz:${gameId}`, style: 'primary' }],
    ...(botUsername ? [[{ text: "👥 Do'stlarga yuborish", url: shareUrl() }]] : [])
  ]
});

const sendAll = async (job, record, ps, humans) => {
  if (!telegram) return;
  for (const id of humans) {
    const p = ps.get(id); if (!p?.telegram_id) continue;
    const viewer = id === job.whiteId ? 'w' : 'b';
    const ent = await entitled(p);
    if (!ent.full) {
      await telegram.sendMessage(p.telegram_id, CAP.shortCaption({ an: record, names: record.names, result: record.result, reason: record.reason, viewer }),
        { parse_mode: 'HTML', reply_markup: buttons(job.id) }).catch(() => {});
      continue;
    }
    if (!ent.pro) store.useOne(id);
    record.full = [...new Set([...(record.full || []), id])];
    store.saveAnalysis(job.id, record);
    const caption = CAP.fullCaption({ an: record, km: record.km, names: record.names, result: record.result, reason: record.reason, tc: record.tc, viewer });
    let media = null;
    try { media = await renderFor(record, viewer); } catch (e) { logger.warn(`Tahlil videosi: ${e.message}`); }
    const extra = { caption, parse_mode: 'HTML', reply_markup: buttons(job.id) };
    try {
      if (media?.mp4) {
        await telegram.sendVideo(p.telegram_id, { source: media.mp4 }, { ...extra, supports_streaming: true, width: 720, height: 1280, duration: Math.round(media.duration), thumbnail: media.poster ? { source: media.poster } : undefined });
      } else if (media?.gif) {
        await telegram.sendAnimation(p.telegram_id, { source: media.gif }, extra);
      } else {
        await telegram.sendMessage(p.telegram_id, caption, { parse_mode: 'HTML', reply_markup: buttons(job.id) });
      }
    } catch (e) {
      logger.warn(`Tahlil yuborilmadi (${p.name}): ${e.message}`);
    } finally {
      for (const f of [media?.mp4, media?.gif, media?.poster]) if (f) fs.unlink(f, () => {});
    }
  }
};

// ---------------- Mijoz uchun ko'rinish ----------------
// To'liq yurishlar faqat to'liq tahlil olgan o'yinchiga, Pro'ga yoki adminga; qolganlarga qisqa xulosa
const viewFor = async (gameId, player) => {
  const r = await store.getAnalysis(gameId);
  if (!r) return null;
  let full = !!player && ((r.full || []).includes(player.id) || P.isPro(player));
  if (player && !full) full = await isAdminTg(player.telegram_id);
  const base = {
    gameId: r.gameId, result: r.result, reason: r.reason, tc: r.tc, opening: r.opening, names: r.names,
    white: r.white, black: r.black, km: r.km, startFen: r.startFen, resultText: CAP.resultText(r.result), reasonText: CAP.reasonText(r.reason)
  };
  if (!full) return { ...base, locked: true, plies: r.plies.map((m) => ({ san: m.san, color: m.color })) };
  return { ...base, locked: false, plies: r.plies.map((m) => ({ san: m.san, uci: m.uci, color: m.color, cls: m.cls, acc: m.acc, best: m.best, bestSan: m.bestSan, evalAfter: m.evalAfter, from: m.from, to: m.to, ms: m.ms })), evals: r.evals };
};

// Admin: chuqur qayta tekshirish (oxirgi 3 partiya, kuchliroq dvigatel bilan) — navbat bo'sh paytda
const deepRecheck = async (playerId) => {
  const prof = (await store.profile(playerId)).filter((e) => !e.oppBot).slice(-3);
  const out = [];
  for (const e of prof) {
    const r = await store.getAnalysis(e.gameId);
    if (!r) continue;
    const an = await A.analyse({ startFen: r.startFen, moves: r.plies.map((m) => m.san), times: r.plies.map((m) => m.ms), lefts: r.plies.map((m) => m.left) }, engineFn(), DEEP);
    const s = e.color === 'w' ? an.white : an.black;
    out.push({ gameId: e.gameId, acc: s.acc, top1: s.top1, acpl: s.acpl, depth: DEEP.depth });
  }
  const f = store.getFlag(playerId);
  if (f) store.setFlag(playerId, { ...f, deep: { at: Date.now(), games: out } });
  return out;
};

// ---------------- Bot tugmalari ----------------
const registerBot = (bot, { safe, answer, sendCard }) => {
  bot.action(/^tz:([\w-]{4,40})$/, safe(async (ctx) => {
    await answer(ctx);
    await sendCard(ctx, '#tahlil=' + ctx.match[1]);
  }));
  bot.action(/^gr:(c|b):([0-9a-f-]{36})$/, safe(async (ctx) => {
    if (!(await isAdminTg(ctx.from.id))) return answer(ctx, 'Bu tugma faqat LIVO Chess ma\'muriyati uchun.', true);
    const f = await decide(ctx.match[2], ctx.match[1] === 'b' ? 'blocked' : 'clean', ctx.from.username || String(ctx.from.id));
    await answer(ctx, ctx.match[1] === 'b' ? '⛔ Bloklandi' : '✅ Toza deb belgilandi');
    const note = ctx.match[1] === 'b' ? `\n\n⛔ <b>Bloklandi</b> — ${CAP.esc(f.decidedBy)}` : `\n\n✅ <b>Tekshirildi — toza</b> — ${CAP.esc(f.decidedBy)}`;
    const msg = ctx.callbackQuery.message;
    await ctx.editMessageText(CAP.esc(msg.text || '') + note, { parse_mode: 'HTML' }).catch(() => {});
  }));
};

const init = ({ telegram: tg, username }) => {
  telegram = tg; botUsername = username || null;
  store.init().catch(() => {});
  games.events.on('finished', (g) => { onFinished(g).catch((e) => logger.warn(`Tahlil navbati: ${e.message}`)); });
};

const setEnabled = (v) => { enabled = v; };

module.exports = {
  init, registerBot, focus, onFinished, process_, review, decide, viewFor, deepRecheck, entitled, renderFor,
  isBlocked: store.isBlocked, setEnabled, queueSize: () => queue.length + (running ? 1 : 0), FREE_PER_DAY, ENGINE
};
