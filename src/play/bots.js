const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const games = require('./games');
const engine = require('./engine');
const { publicPlayer, getPlayer, grantPro } = require('./players');

/**
 * Botlar — har doim o'ynashga tayyor raqiblar. Ular ochiq "bot" belgisi bilan
 * ko'rsatiladi (odam deb aldamaymiz). Har bir bot o'z kuchida o'ynaydi:
 * kuchi reytingiga emas, shu jadvalga bog'langan — yutqazsa ham kuchsizlanib ketmaydi.
 *
 * Bot bilan birinchi to'liq o'yin uchun odamga 10 kunlik Pro beriladi (bir marta).
 */

const STRENGTH = {
  '-1001': 800, '-1002': 950, '-1003': 1100, '-1004': 1200, '-1005': 1300, '-1006': 1400, '-1007': 1500,
  '-1008': 1600, '-1009': 1700, '-1010': 1800, '-1011': 1900, '-1012': 2000, '-1013': 2200, '-1014': 2400
};
const PRO_DAYS = 10;
const PRO_MIN_MOVES = 20; // kamida 10 tadan yurish — darhol taslim bo'lib Pro olib bo'lmasin

let bots = new Map(); // playerId -> { player, elo }

// ---------------- Stockfish darajalari ----------------
// Dvigatelning o'z darajasi (Skill Level 1-20). Har daraja bazada alohida bot: server qayta yonsa ham kuchi yo'qolmaydi.
// Reyting taxminiy: Stockfish'ning UCI_Elo <-> Skill Level formulasidan. Bunday o'yin doim reytingsiz.
const SF_MAX = 20;
const sfTg = (n) => -1200 - n;
const sfLevel = (p) => { const n = -1200 - Number(p?.telegram_id); return p?.is_bot && n >= 1 && n <= SF_MAX ? n : null; };
const sfElo = (n) => {
  const level = (e) => ((37.2473 * e - 40.8525) * e + 22.2943) * e - 0.311438;
  if (n >= SF_MAX) return 3200;
  let a = 0; let b = 1;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (level(m) < n) a = m; else b = m; }
  return Math.round((1320 + 1870 * a) / 50) * 50;
};
let sf = new Map(); // playerId -> { player, level, elo }
const sfList = () => [...sf.values()].sort((a, b) => a.level - b.level).map((x) => ({ id: x.player.id, level: x.level, elo: x.elo, name: x.player.name }));
const ensureSf = async () => {
  const have = new Set([...sf.values()].map((x) => x.level)); const miss = [];
  for (let n = 1; n <= SF_MAX; n++) if (!have.has(n)) miss.push({ telegram_id: sfTg(n), name: `Stockfish ${n}-daraja`, is_bot: true, rating: sfElo(n) });
  if (!miss.length) return;
  const { error } = await supabase.from('players').insert(miss);
  if (error && error.code !== '23505') throw error; // 23505: boshqa jarayon qo'shib ulgurgan
  await load();
};

let tg = null;        // o'yin botining Telegram API'si (Pro xabari uchun)

const load = async () => {
  const { data, error } = await supabase.from('players').select('*').eq('is_bot', true);
  if (error) throw error;
  sf = new Map(data.filter(sfLevel).map((p) => [p.id, { player: p, level: sfLevel(p), elo: sfElo(sfLevel(p)) }]));
  bots = new Map(data.filter((p) => !sfLevel(p)).map((p) => [p.id, { player: p, elo: STRENGTH[String(p.telegram_id)] || p.rating }]));
  return bots;
};

const isBot = (id) => bots.has(id) || sf.has(id);

const list = async () => {
  await load();
  return [...bots.values()]
    .sort((a, b) => a.elo - b.elo)
    .map(({ player, elo }) => ({ ...publicPlayer(player), strength: elo }));
};

// O'yinchi darajasiga eng yaqin bot
// Raqib topishda (odam topilmasa) — darajaga yaqin 3 botdan biri, tasodifiy
const pickForMatch = (rating) => {
  const near = [...bots.values()].sort((a, b) => Math.abs(a.elo - rating) - Math.abs(b.elo - rating)).slice(0, 3);
  return near.length ? near[Math.floor(Math.random() * near.length)] : null;
};
const nearest = (rating) => [...bots.values()].reduce((best, b) => (!best || Math.abs(b.elo - rating) < Math.abs(best.elo - rating) ? b : best), null);
const clampElo = (r) => Math.max(600, Math.min(2400, Math.round(Number(r) || 1200)));

// Odam botni tanlab o'yin boshlaydi.
// botId = 'auto' — "Mening darajam": bot aynan o'yinchi reytingida o'ynaydi.
// opts.color: 'white' | 'black' | (tasodifiy); opts.casual: reytingsiz (qaytarish va maslahat bor)
const HINTS = 3;
const startGame = async (human, botId, base, inc, opts = {}) => {
  if (!bots.size) await load();
  let botElo = null;
  if (botId === 'auto') {
    const b = nearest(human.rating || 1200);
    if (!b) { const e = new Error('Bot topilmadi'); e.expose = true; throw e; }
    botId = b.player.id;
    botElo = clampElo(human.rating);
  }
  if (!isBot(botId)) { const e = new Error('Bot topilmadi'); e.expose = true; throw e; }
  const white = opts.color === 'white' ? true : opts.color === 'black' ? false : Math.random() < 0.5;
  const g = await games.create({
    creatorId: human.id, timeBase: base, inc,
    whiteId: white ? human.id : botId, blackId: white ? botId : human.id,
    rated: !opts.casual && !opts.unrated && !opts.startFen && !sf.has(botId), startFen: opts.startFen || null,
    // Raqib topishda kelgan LIVO o'yinchisi: odam "Boshlash"ni bosguncha kutadi (o'zi tayyor)
    ready: !!opts.autoMatch
  });
  if (g.ready) g.ready.add(botId);
  g.vsBot = true;
  if (botElo) g.botElo = botElo;
  if (opts.casual || sf.has(botId)) g.hints = HINTS;
  g.joined.add(botId);
  maybeMove(g);
  return g;
};

// Bot navbati kelganda: "o'ylash" vaqti soatga mos (bulletda tez)
const maybeMove = (g) => {
  if (g.status !== 'active' || games.pendingReady(g)) return;
  const side = g.chess.turn() === 'w' ? 'white' : 'black';
  const botId = side === 'white' ? g.whiteId : g.blackId;
  if (!isBot(botId)) return;
  const ply = g.moves.length;
  if (g.botPly === ply) return; // shu yurish uchun allaqachon o'ylayapti
  g.botPly = ply;
  const left = side === 'white' ? g.whiteMs : g.blackMs;
  // Odamga o'xshab o'ylash vaqti; dvigatel vaqti shu ichiga kiradi
  const think = ply < 2 ? 700 : Math.min(4000, Math.max(300, left / 45)) * (0.5 + Math.random());
  const level = sf.get(botId)?.level ?? null;
  const elo = g.botElo || (sf.get(botId) || bots.get(botId)).elo;
  setTimeout(async () => {
    try {
      if (g.status !== 'active' || g.moves.length !== ply || games.pendingReady(g)) return;
      const t0 = Date.now();
      const uci = await engine.bestMove(g.chess.fen(), elo, { skill: level });
      const rest = think - (Date.now() - t0);
      if (rest > 0) await new Promise((r) => setTimeout(r, rest));
      if (g.status !== 'active' || g.moves.length !== ply) return;
      // Dvigatel javob bermadi: o'yin qotib qolmasin, birozdan keyin qayta so'raymiz
      if (!uci) { g.botPly = null; setTimeout(() => maybeMove(g), 1500); return; }
      await games.move(g, botId, uci);
    } catch (e) {
      logger.warn(`Bot yurishi (${g.id}): ${e.message}`);
      g.botPly = null;
      setTimeout(() => maybeMove(g), 5000);
    }
  }, 60);
  // Durang taklifiga bot javob bermaydi — taklifni rad etadi
  if (g.drawOffer && g.drawOffer !== side) setTimeout(() => games.declineDraw(g, botId).catch(() => {}), 1200);
};

const onFinished = async (g) => {
  const ids = [g.whiteId, g.blackId];
  const botId = ids.find(isBot);
  const humanId = ids.find((id) => id && !isBot(id));
  if (!botId || !humanId || g.moves.length < PRO_MIN_MOVES) return;
  const h = await getPlayer(humanId);
  if (!h || h.bot_pro_given) return;
  const { data: claimed } = await supabase.from('players').update({ bot_pro_given: true })
    .eq('id', h.id).eq('bot_pro_given', false).select('id');
  if (!claimed?.length) return; // boshqa jarayon allaqachon bergan
  const p = await grantPro(h, PRO_DAYS);
  logger.info(`⭐ ${h.name}: bot bilan o'yin uchun ${PRO_DAYS} kunlik Pro`);
  if (tg) {
    tg.sendMessage(h.telegram_id, `⭐ Tabriklaymiz! Bot bilan birinchi o'yiningiz uchun sizga <b>${PRO_DAYS} kunlik LIVO Pro</b> berildi — ${new Date(p.pro_until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' })} gacha.`,
      { parse_mode: 'HTML' }).catch(() => {});
  }
};

const init = async ({ telegram }) => {
  tg = telegram;
  await load().catch((e) => logger.warn(`Botlar yuklanmadi: ${e.message}`));
  await ensureSf().catch((e) => logger.warn(`Stockfish darajalari: ${e.message}`));
  games.events.on('update', (g) => { try { maybeMove(g); } catch (_) { /* e'tiborsiz */ } });
  games.events.on('finished', (g) => { onFinished(g).catch((e) => logger.warn(`Bot Pro: ${e.message}`)); });
  // Dvigatelni oldindan tayyorlab qo'yamiz — birinchi o'yinchi kutib qolmasin
  if (bots.size) engine.start().catch(() => {});
  // Server qayta ishga tushganda navbati botda turgan o'yinlar davom etsin
  for (const g of games.activeGames()) maybeMove(g);
};

// Reytingsiz bot o'yinida maslahat: eng yaxshi yurish (o'yin boshiga 3 ta)
const hint = async (g, playerId) => {
  const color = games.colorOf(g, playerId);
  const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
  if (!color || g.status !== 'active') fail("Hozir maslahat berib bo'lmaydi");
  if (g.rated || !g.hints) fail(g.rated ? "Reytingli o'yinda maslahat yo'q" : 'Maslahatlar tugadi');
  if ((g.chess.turn() === 'w' ? 'white' : 'black') !== color) fail('Raqib navbati');
  const uci = await engine.bestMove(g.chess.fen(), 2400);
  if (!uci) fail("Maslahat topilmadi");
  g.hints -= 1;
  games.events.emit('update', g);
  return uci;
};

// Bot bilan qayta o'ynash: ranglar almashadi, kuch va tur o'sha-o'sha
const rematch = async (g, human) => {
  const botId = [g.whiteId, g.blackId].find(isBot);
  if (!botId) return null;
  const wasWhite = g.whiteId === human.id;
  const n = await startGame(human, g.botElo ? 'auto' : botId, g.timeBase, g.inc, { color: g.startFen ? (wasWhite ? 'white' : 'black') : wasWhite ? 'black' : 'white', casual: !g.rated, startFen: g.startFen || null });
  return n;
};

module.exports = { init, list, load, startGame, isBot, hint, rematch, nearest, pickForMatch, PRO_DAYS, sfList, sfElo, sfLevel, ensureSf, SF_MAX };
