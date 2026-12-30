const crypto = require('crypto');
const EventEmitter = require('events');
const { Chess } = require('chess.js');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const { getPlayers, publicPlayer, applyRating } = require('./players');

/**
 * Onlayn o'yinlar. Holat xotirada turadi (tez ishlashi uchun) va har
 * o'zgarishda bazaga yoziladi — server qayta ishga tushsa, bazadan tiklanadi.
 * Soatni faqat server hisoblaydi: o'yinchi vaqtni aldab bo'lmaydi.
 *
 * Hodisalar: 'update' (game) — holat o'zgardi, 'finished' (game) — o'yin tugadi.
 */

const events = new EventEmitter();
const live = new Map(); // id -> game

const CHAT_LIMIT = 100;
const newId = () => crypto.randomBytes(6).toString('base64url');

// Vaqt tanlovlari, stikerlar va chat cheklovi sahifa bilan bitta fayldan olinadi
const KIT = require('../../public/play/play-kit.js');
const TIME_CONTROLS = KIT.TIME_CONTROLS;
const chatLimiter = KIT.createChatLimiter();

// ---------------- Bazaga yozish (navbat bilan, aralashib ketmasligi uchun) ----------------

const row = (g) => ({
  id: g.id,
  white_id: g.whiteId,
  black_id: g.blackId,
  creator_id: g.creatorId,
  status: g.status,
  time_base: g.timeBase,
  increment: g.inc,
  start_fen: g.startFen,
  moves: g.moves,
  white_ms: Math.round(g.whiteMs),
  black_ms: Math.round(g.blackMs),
  turn_started_at: g.turnStartedAt ? new Date(g.turnStartedAt).toISOString() : null,
  result: g.result,
  reason: g.reason,
  rated: g.rated,
  white_delta: g.whiteDelta,
  black_delta: g.blackDelta,
  chat: g.chat,
  tournament_id: g.tournamentId,
  code: g.code || null,
  finished_at: g.finishedAt ? new Date(g.finishedAt).toISOString() : null
});

const save = (g) => {
  g.saving = (g.saving || Promise.resolve()).then(async () => {
    const { error } = await supabase.from('games').upsert(row(g));
    if (error) logger.error(`O'yinni saqlashda xato (${g.id}): ${error.message}`);
  });
  return g.saving;
};

const fromRow = (r) => {
  const chess = new Chess(r.start_fen || undefined);
  for (const san of r.moves || []) chess.move(san);
  return {
    id: r.id,
    whiteId: r.white_id,
    blackId: r.black_id,
    creatorId: r.creator_id,
    status: r.status,
    timeBase: r.time_base,
    inc: r.increment,
    startFen: r.start_fen,
    moves: r.moves || [],
    whiteMs: r.white_ms,
    blackMs: r.black_ms,
    turnStartedAt: r.turn_started_at ? new Date(r.turn_started_at).getTime() : null,
    result: r.result,
    reason: r.reason,
    rated: r.rated,
    whiteDelta: r.white_delta,
    blackDelta: r.black_delta,
    chat: r.chat || [],
    tournamentId: r.tournament_id,
    code: r.code || null,
    finishedAt: r.finished_at ? new Date(r.finished_at).getTime() : null,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : null,
    chess,
    joined: new Set(),
    drawOffer: null,
    timer: null
  };
};

// ---------------- O'yinni olish / yaratish ----------------

const get = async (id) => {
  if (!id || typeof id !== 'string') return null;
  if (live.has(id)) return live.get(id);
  const { data, error } = await supabase.from('games').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const g = fromRow(data);
  live.set(id, g);
  if (g.status === 'active') schedule(g);
  return g;
};

const create = async ({ creatorId, timeBase, inc, whiteId = null, blackId = null, tournamentId = null, rated = true, code = null, ready = true, readyMs = null, startFen = null }) => {
  const valid = TIME_CONTROLS.some(([b, i]) => b === timeBase && i === inc);
  if (!valid) throw new Error("Bunday vaqt nazorati yo'q");
  // Do'stlik o'yinida rang tasodifiy
  if (!whiteId && !blackId && creatorId) {
    if (crypto.randomInt(2)) whiteId = creatorId; else blackId = creatorId;
  }
  const g = {
    id: newId(),
    whiteId, blackId, creatorId,
    status: whiteId && blackId ? 'active' : 'waiting',
    timeBase, inc,
    startFen,
    moves: [],
    whiteMs: timeBase * 1000,
    blackMs: timeBase * 1000,
    turnStartedAt: null,
    result: null, reason: null, rated,
    whiteDelta: null, blackDelta: null,
    chat: [],
    tournamentId,
    code,
    finishedAt: null,
    createdAt: Date.now(),
    chess: new Chess(startFen || undefined),
    joined: new Set(),
    drawOffer: null,
    timer: null
  };
  if (whiteId && blackId && ready) askReady(g, readyMs ?? (tournamentId ? 0 : READY_MS));
  live.set(g.id, g);
  await save(g);
  return g;
};

// ---------------- Soat ----------------

const clockRunning = (g) => g.status === 'active' && g.moves.length >= 2;
const sideToMove = (g) => (g.chess.turn() === 'w' ? 'white' : 'black');

const remaining = (g, side, now = Date.now()) => {
  const base = side === 'white' ? g.whiteMs : g.blackMs;
  if (clockRunning(g) && sideToMove(g) === side && g.turnStartedAt) return base - (now - g.turnStartedAt);
  return base;
};

// Faqat shoh qolgan bo'lsa — vaqti tugagan raqibni yuta olmaydi (durang)
const onlyKing = (g, color) => !g.chess.board().flat().some((p) => p && p.color === color && p.type !== 'k');

const schedule = (g) => {
  clearTimeout(g.timer);
  if (!clockRunning(g)) return;
  const side = sideToMove(g);
  const ms = Math.max(0, remaining(g, side)) + 300; // yo'ldagi (kechikkan) yurishga ozgina imkon
  g.timer = setTimeout(() => {
    if (g.status !== 'active' || sideToMove(g) !== side || remaining(g, side) > 0) return schedule(g);
    if (side === 'white') g.whiteMs = 0; else g.blackMs = 0;
    const opponent = side === 'white' ? 'b' : 'w';
    if (onlyKing(g, opponent)) return finish(g, '1/2-1/2', 'timeout');
    return finish(g, side === 'white' ? '0-1' : '1-0', 'timeout');
  }, Math.min(ms, 2 ** 31 - 1));
};

// ---------------- Harakatlar ----------------

const colorOf = (g, playerId) => (g.whiteId === playerId ? 'white' : g.blackId === playerId ? 'black' : null);

const fail = (message) => { const e = new Error(message); e.expose = true; throw e; };

// ---------------- Tayyorlik ("Boshlash") ----------------
// Raqib topilgach o'yin darrov boshlanmaydi: ikkala o'yinchi "Boshlash"ni bosishi kerak.
// Shu paytgacha doska yopiq, yurib bo'lmaydi, soat yurmaydi. Belgilangan vaqtda
// bosilmasa — o'yin reytingsiz bekor qilinadi (turnir va kelishilgan o'yinda bekor qilinmaydi,
// u yerda o'z kelmaganlik qoidalari bor).
const READY_MS = 25000;
const askReady = (g, ms) => {
  g.ready = new Set();
  g.readyBy = ms ? Date.now() + ms : null;
  clearTimeout(g.readyTimer);
  if (ms) {
    g.readyTimer = setTimeout(() => {
      if (g.ready && g.status === 'active' && g.moves.length === 0) { g.noReady = true; abort(g).catch(() => {}); }
    }, ms);
    g.readyTimer.unref?.();
  }
};
const markReady = (g, playerId) => {
  if (!g.ready || !colorOf(g, playerId)) return false;
  g.ready.add(playerId);
  if (g.ready.has(g.whiteId) && g.ready.has(g.blackId)) { g.ready = null; g.readyBy = null; clearTimeout(g.readyTimer); g.lastAt = Date.now(); }
  events.emit('update', g);
  return true;
};
const pendingReady = (g) => !!g.ready && g.status === 'active';
// Do'stlik o'yinida birinchi yurishlar qilinmasa, o'yin ilinib qolmasin
const START_MS = Number(process.env.PLAY_START_MS) || 3 * 60 * 1000;
const startWatch = (g) => {
  clearTimeout(g.startTimer);
  g.startTimer = setTimeout(() => { if (g.status === 'active' && g.moves.length < 2) abort(g).catch(() => {}); }, START_MS);
  g.startTimer.unref?.();
};

// Ochiq taklifga ikkinchi o'yinchi qo'shiladi
const join = async (g, playerId) => {
  g.joined.add(playerId);
  if (g.status === 'waiting' && !colorOf(g, playerId)) {
    if (!g.whiteId) g.whiteId = playerId; else g.blackId = playerId;
    g.status = 'active';
    // Do'st bilan o'yin: ikkinchi odam kirishi bilan o'yin ochiladi ("Boshlash" kutilmaydi).
    // Soat ikkala tomon birinchi yurishini qilgach yuradi; hech kim yurmasa — bekor qilinadi.
    startWatch(g);
    await save(g);
    events.emit('joined', g, playerId);
  }
  events.emit('update', g);
};

// Internet kechikishi uchun kompensatsiya: o'yinchi o'z telefonida o'ylagan vaqti (think) bilan
// server o'lchagan vaqt orasidagi farq — tarmoqda ketgan vaqt. Uni bir yurishga 1 soniyagacha qaytaramiz
// (lichess'dagi kabi), shunda oldindan qo'yilgan yurish deyarli vaqt olmaydi.
const LAG_MAX = Number(process.env.PLAY_LAG_MAX_MS) || 1000;
const lagCredit = (g, think, now) => {
  if (think == null || think === '') return 0;
  const t = Number(think);
  if (!g.turnStartedAt || !Number.isFinite(t) || t < 0) return 0;
  const elapsed = now - g.turnStartedAt;
  return Math.max(0, Math.min(LAG_MAX, elapsed - t));
};

const move = async (g, playerId, uci, think = null) => {
  const color = colorOf(g, playerId);
  if (g.status !== 'active') fail("O'yin faol emas");
  if (!color) fail('Siz bu o\'yinda emassiz');
  if (pendingReady(g)) fail("O'yin hali boshlanmadi — ikkalangiz ham \"Boshlash\"ni bosing");
  if (sideToMove(g) !== color) fail('Hozir raqibning navbati');
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(uci))) fail("Noto'g'ri yurish");

  const now = Date.now();
  let newMs = null;
  if (clockRunning(g)) {
    const left = remaining(g, color, now) + lagCredit(g, think, now);
    if (left <= 0) { schedule(g); fail('Vaqtingiz tugadi'); }
    newMs = left + g.inc * 1000;
  }
  // Piyoda oxirgi qatorga yetmasa, promotion berilmaydi (aks holda xato)
  const piece = g.chess.get(uci.slice(0, 2));
  const promoting = piece?.type === 'p' && /[18]$/.test(uci.slice(2, 4));
  let m;
  try {
    m = g.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promoting ? (uci[4] || 'q') : undefined });
  } catch (_) {
    m = null;
  }
  if (!m) fail("Bu yurish qoidaga zid");
  if (newMs != null) { if (color === 'white') g.whiteMs = newMs; else g.blackMs = newMs; }
  // Tahlil uchun: har yurishga sarflangan vaqt va qolgan soat (faqat xotirada)
  g.times = g.times || []; g.lefts = g.lefts || [];
  g.times[g.moves.length] = g.lastAt ? now - g.lastAt : null;
  g.lefts[g.moves.length] = clockRunning(g) ? Math.round(color === 'white' ? g.whiteMs : g.blackMs) : null;
  g.lastAt = now;
  g.moves.push(m.san);
  g.drawOffer = null;
  g.turnStartedAt = g.moves.length >= 2 ? now : null;

  if (g.chess.isCheckmate()) return finish(g, color === 'white' ? '1-0' : '0-1', 'mate');
  if (g.chess.isStalemate()) return finish(g, '1/2-1/2', 'stalemate');
  if (g.chess.isThreefoldRepetition()) return finish(g, '1/2-1/2', 'repetition');
  if (g.chess.isInsufficientMaterial()) return finish(g, '1/2-1/2', 'material');
  if (g.chess.isDraw()) return finish(g, '1/2-1/2', 'draw');

  schedule(g);
  save(g);
  events.emit('update', g);
};

const resign = async (g, playerId) => {
  const color = colorOf(g, playerId);
  if (!color) fail('Siz bu o\'yinda emassiz');
  if (g.status === 'waiting') return abort(g);
  if (g.status !== 'active') fail("O'yin faol emas");
  // Ikki yurish bo'lmasdan chiqib ketsa — do'stlik o'yini bekor qilinadi
  if (g.moves.length < 2 && !g.tournamentId) return abort(g);
  return finish(g, color === 'white' ? '0-1' : '1-0', 'resign');
};

const offerDraw = async (g, playerId) => {
  const color = colorOf(g, playerId);
  if (!color || g.status !== 'active') fail("Durang taklif qilib bo'lmaydi");
  if (g.drawOffer && g.drawOffer !== color) return finish(g, '1/2-1/2', 'draw');
  g.drawOffer = color;
  events.emit('update', g);
};

const declineDraw = async (g, playerId) => {
  const color = colorOf(g, playerId);
  if (!color || !g.drawOffer || g.drawOffer === color) return;
  g.drawOffer = null;
  events.emit('update', g);
};

// sticker: play-kit.js dagi stiker id si (matn o'rniga yuboriladi)
const chat = async (g, player, text, sticker = null) => {
  const st = sticker ? KIT.stickerById(String(sticker)) : null;
  if (sticker && !st) return;
  const clean = st ? st.t : String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!clean) return;
  const watcher = !colorOf(g, player.id);
  // Tomoshabinlar ham izoh yozadi, lekin o'yin ketayotganda yurish o'rgatib bo'lmaydi
  if (watcher && g.status === 'waiting') fail("O'yin boshlangach yozasiz");
  if (watcher && g.status === 'active' && !st && KIT.teachesMove(clean)) fail("O'yin ketyapti: yurish aytib berish mumkin emas");
  if (!chatLimiter.take(`${g.id}:${player.id}`, Date.now(), !!st).ok) fail('Juda tez yozyapsiz, biroz kuting');
  const msg = { from: player.id, name: player.name, text: clean, at: Date.now(), ...(st ? { sticker: st.id } : {}), ...(watcher ? { watcher: true } : {}) };
  g.chat.push(msg);
  if (g.chat.length > CHAT_LIMIT) g.chat.splice(0, g.chat.length - CHAT_LIMIT);
  save(g);
  events.emit('chat', g, msg);
};

// Reytingsiz bot o'yinida yurishni qaytarish (bolalar uchun): o'yinchining navbati qaytadi
const takeback = async (g, playerId) => {
  const color = colorOf(g, playerId);
  if (!color || g.status !== 'active') fail("Hozir qaytarib bo'lmaydi");
  if (g.rated) fail("Reytingli o'yinda yurish qaytarilmaydi");
  const mine = color === 'white' ? 'w' : 'b';
  // Kamida bitta o'z yurishini qaytaramiz va navbat o'yinchiga qaytadi
  const hist = g.chess.history({ verbose: true });
  let n = 0;
  for (let i = hist.length - 1; i >= 0; i--) { n++; if (hist[i].color === mine) break; }
  if (!hist.length || hist.every((h) => h.color !== mine)) fail("Qaytaradigan yurish yo'q");
  for (let i = 0; i < n; i++) { g.chess.undo(); g.moves.pop(); g.times?.splice(g.moves.length); g.lefts?.splice(g.moves.length); }
  g.lastAt = Date.now();
  g.drawOffer = null;
  g.botPly = null;
  g.takebacks = (g.takebacks || 0) + 1;
  g.turnStartedAt = g.moves.length >= 2 ? Date.now() : null;
  schedule(g);
  save(g);
  events.emit('update', g);
};

// O'yin tugagach "Yana o'ynaymiz" taklifi (ikkalasi bossa — yangi o'yin)
const offerRematch = (g, playerId) => {
  const color = colorOf(g, playerId);
  if (!color || (g.status !== 'finished' && g.status !== 'aborted')) fail('Avval o\'yin tugasin');
  g.rematch = g.rematch || [];
  if (!g.rematch.includes(color)) g.rematch.push(color);
  events.emit('update', g);
  return g.rematch.length === 2;
};

// Ochiq o'yinlar (lobbi): kod kerak emas — ro'yxatdan bosib kiriladi
const openLobbies = () => [...live.values()]
  .filter((g) => g.status === 'waiting' && g.code && !g.cardRoom && !g.tournamentId && (g.whiteId || g.blackId))
  .slice(-30);

const findByCode = async (code) => {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 8) return null;
  for (const g of live.values()) if (g.code === c && g.status === 'waiting') return g;
  const { data } = await supabase.from('games').select('id').eq('code', c).eq('status', 'waiting').order('created_at', { ascending: false }).limit(1);
  return data?.[0] ? get(data[0].id) : null;
};

const abort = async (g, reason = 'abort') => {
  if (g.status === 'finished' || g.status === 'aborted') return;
  clearTimeout(g.timer); clearTimeout(g.readyTimer); clearTimeout(g.startTimer);
  g.status = 'aborted';
  g.reason = reason;
  g.finishedAt = Date.now();
  await save(g);
  events.emit('update', g);
};

// O'yinni tugatish: natija, reyting, bazaga yozish, turnirga xabar
const finish = async (g, result, reason) => {
  if (g.status === 'finished' || g.status === 'aborted') return;
  clearTimeout(g.timer);
  const now = Date.now();
  // Tugash paytidagi aniq vaqtni saqlaymiz
  if (clockRunning(g)) {
    const side = sideToMove(g);
    const left = Math.max(0, remaining(g, side, now));
    if (side === 'white') g.whiteMs = left; else g.blackMs = left;
  }
  g.status = 'finished';
  g.result = result;
  g.reason = reason;
  g.finishedAt = now;
  g.drawOffer = null;
  // Natijani darhol ko'rsatamiz; reyting bazaga yozilgach yana yangilanadi
  events.emit('update', g);

  if (g.rated && g.whiteId && g.blackId && g.moves.length >= 2 && result !== '0-0') {
    try {
      const ps = await getPlayers([g.whiteId, g.blackId]);
      const d = await applyRating(ps.get(g.whiteId), ps.get(g.blackId), result);
      g.whiteDelta = d.white; g.blackDelta = d.black;
    } catch (e) {
      logger.error(`Reytingni yangilashda xato: ${e.message}`);
    }
  }
  await save(g);
  events.emit('update', g);
  events.emit('finished', g);
};

// Hakam yoki turnir muddati: natijani tashqaridan belgilash
const setResult = async (id, result, reason) => {
  const g = await get(id);
  if (!g) return null;
  if (g.status === 'waiting' || g.status === 'active') {
    if (!g.whiteId || !g.blackId) { await abort(g); return g; }
    await finish(g, result, reason);
  }
  return g;
};

// ---------------- Mijozga yuboriladigan ko'rinish ----------------

const view = async (g) => {
  // O'yinchilar har yurishda bazadan so'ralmasin — o'zgarganda yangilanadi
  const key = `${g.whiteId}|${g.blackId}|${g.whiteDelta}`;
  if (g.psKey !== key) { g.ps = await getPlayers([g.whiteId, g.blackId]); g.psKey = key; }
  const ps = g.ps;
  const hist = g.chess.history({ verbose: true });
  const last = hist[hist.length - 1];
  return {
    id: g.id,
    status: g.status,
    cardRoom: !!g.cardRoom,
    // Kutilayotgan o'yin: kirmoqchi bo'lgan odam qaysi rangda o'ynaydi
    seat: g.status === 'waiting' ? (g.whiteId ? 'black' : 'white') : null,
    white: publicPlayer(ps.get(g.whiteId)),
    black: publicPlayer(ps.get(g.blackId)),
    creatorId: g.creatorId,
    timeBase: g.timeBase,
    inc: g.inc,
    finishedAt: g.finishedAt || null,
    fen: g.chess.fen(),
    moves: g.moves,
    lastMove: last ? [last.from, last.to] : null,
    check: g.chess.inCheck(),
    turn: sideToMove(g),
    clock: { white: Math.max(0, remaining(g, 'white')), black: Math.max(0, remaining(g, 'black')), running: clockRunning(g) ? sideToMove(g) : null },
    serverNow: Date.now(),
    result: g.result,
    reason: g.reason,
    drawOffer: g.drawOffer,
    whiteDelta: g.whiteDelta,
    blackDelta: g.blackDelta,
    rated: g.rated,
    tournamentId: g.tournamentId,
    code: g.status === 'waiting' ? g.code : null,
    friend: !!g.code,
    rematch: g.rematch || [],
    hints: g.hints ?? null,
    takebacks: g.takebacks || 0,
    vsBot: !!g.vsBot,
    ready: pendingReady(g) ? { white: g.ready.has(g.whiteId), black: g.ready.has(g.blackId), until: g.readyBy } : null,
    noReady: !!g.noReady,
    // O'yindan chiqib ketgan tomon: qachongacha qaytishi kutiladi (ms)
    away: require('./abandon').view(g),
    chat: g.chat.slice(-50),
    // Yakunlangan o'yin: har yurishga ketgan vaqt va soatda qolgani (ms). Server qayta yonsa, eski o'yinlarda bo'lmaydi
    times: g.status === 'finished' && g.times?.length ? g.times.slice(0, g.moves.length) : null,
    lefts: g.status === 'finished' && g.lefts?.length ? g.lefts.slice(0, g.moves.length) : null,
    pgn: g.chess.pgn()
  };
};

// Server ishga tushganda: davom etayotgan o'yinlarni tiklash (soat taymerlari)
const restore = async () => {
  const { data, error } = await supabase.from('games').select('*').eq('status', 'active');
  if (error) { logger.error(`O'yinlarni tiklashda xato: ${error.message}`); return; }
  for (const r of data) {
    if (live.has(r.id)) continue;
    const g = fromRow(r);
    live.set(g.id, g);
    schedule(g);
  }
  if (data.length) logger.info(`♟ ${data.length} ta davom etayotgan o'yin tiklandi`);
};

// O'yinchining oxirgi o'yinlari
const listForPlayer = async (playerId, limit = 15) => {
  const { data, error } = await supabase
    .from('games').select('id,status,white_id,black_id,result,reason,time_base,increment,created_at,tournament_id,white_delta,black_delta')
    .or(`white_id.eq.${playerId},black_id.eq.${playerId}`)
    .neq('status', 'aborted')
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  const ps = await getPlayers(data.flatMap((r) => [r.white_id, r.black_id]));
  return data.map((r) => ({
    id: r.id, status: r.status, result: r.result, reason: r.reason,
    timeBase: r.time_base, inc: r.increment, tournamentId: r.tournament_id,
    white: publicPlayer(ps.get(r.white_id)), black: publicPlayer(ps.get(r.black_id)),
    delta: r.white_id === playerId ? r.white_delta : r.black_delta
  }));
};

// Qotib qolgan o'yinlar: hech kim yurmagan (soat ham yurmaydi) yoki vaqti allaqachon tugagan. Turnirning o'z qoidasi bor
const STUCK_MS = 10 * 60 * 1000; const LOBBY_MS = 6 * 3600 * 1000;
const isStuck = (g, now = Date.now()) => {
  if (g.tournamentId) return false;
  const last = g.lastAt || g.turnStartedAt || g.createdAt || 0;
  if (g.status === 'waiting') return now - (g.createdAt || 0) > LOBBY_MS;
  return g.status === 'active' && (clockRunning(g) ? remaining(g, sideToMove(g), now) < -60000 : now - last > STUCK_MS);
};
const sweep = async (now = Date.now()) => {
  let n = 0;
  for (const g of [...live.values()]) {
    if (!isStuck(g, now)) continue;
    n++; if (g.status === 'active' && clockRunning(g)) schedule(g); else await abort(g, 'stuck');
  }
  if (n) logger.info(`🧹 ${n} ta qotib qolgan o'yin yopildi`);
  return n;
};
if (process.env.NODE_ENV !== 'test') setInterval(() => sweep().catch((e) => logger.warn(`O'yinlarni tozalash: ${e.message}`)), 60000).unref?.();

const activeGames = () => [...live.values()].filter((g) => g.status === 'active');

module.exports = {
  events, get, create, join, startWatch, openLobbies, markReady, pendingReady, move, resign, offerDraw, declineDraw, chat, abort, finish, setResult, takeback, offerRematch, findByCode,
  view, restore, listForPlayer, isStuck, sweep, colorOf, activeGames, TIME_CONTROLS
};
