const { Chess } = require('chess.js');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const games = require('./games');
const B = require('./bots');
const { getPlayers, publicPlayer } = require('./players');

/**
 * Lenta va tomosha:
 *  - best(): so'nggi partiyalardan eng qiziqlari (layk, uzunlik, reyting, mot, yangilik bo'yicha)
 *  - live(): hozir ketayotgan o'yinlar (tomosha uchun)
 *  - ladder(): 5 bosqichli bot zinapoyasi — oldingi botni yutsa, keyingisi ochiladi
 *  - like(): partiyani yoqtirish; 10, 50, 100 laykda o'yinchiga Telegram xabari (kuniga bittadan)
 */

let tg = null; // { telegram, username }
const init = (o) => { tg = o; };

const REASON = {
  mate: 'Mot bilan', timeout: 'Vaqt tugadi', resign: 'Taslim bo\'ldi', stalemate: 'Pat',
  repetition: 'Uch marta takror', material: 'Dona yetmadi', draw: 'Kelishilgan durang'
};

const replay = (startFen, moves) => {
  const c = new Chess(startFen || undefined);
  for (const san of moves || []) { try { c.move(san); } catch (_) { break; } }
  const h = c.history({ verbose: true });
  const last = h[h.length - 1];
  return { fen: c.fen(), lastMove: last ? [last.from, last.to] : null, lastSan: last?.san || null };
};

const likeCounts = async (ids) => {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from('game_likes').select('game_id,player_id').in('game_id', ids);
  if (error) { logger.warn(`Layklar: ${error.message}`); return new Map(); }
  const m = new Map();
  for (const r of data) { const x = m.get(r.game_id) || { n: 0, by: new Set() }; x.n++; x.by.add(r.player_id); m.set(r.game_id, x); }
  return m;
};

// ---------------- Eng zo'r partiyalar ----------------
const first = (n) => String(n || '').trim().split(/\s+/)[0] || "O'yinchi";
const anon = (p) => (p && !p.bot ? { ...p, name: first(p.name), username: null, ava: false } : p);
const anonText = (t, ...ps) => ps.reduce((a, p) => (p && !p.bot && p.name ? a.split(p.name).join(first(p.name)) : a), t);
let bestCache = { at: 0, list: [] };
const BEST_TTL = 5 * 60 * 1000;
let bestBusy = null;

// Partiyani qayta o'ynab chiqish og'ir ish: tugagan partiya o'zgarmaydi, natijasi saqlanadi.
// Har partiyadan keyin server boshqa so'rovlarga ham navbat beradi.
const replays = new Map(); // gameId -> { fen, lastMove, lastSan }
const breathe = () => new Promise((r) => setImmediate(r));
const replayOnce = async (g) => {
  if (!replays.has(g.id)) {
    replays.set(g.id, replay(g.start_fen, g.moves));
    if (replays.size > 200) replays.delete(replays.keys().next().value);
    await breathe();
  }
  return replays.get(g.id);
};

const refreshBest = async () => {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data, error } = await supabase.from('games')
    .select('id,white_id,black_id,result,reason,time_base,increment,start_fen,moves,finished_at,rated')
    .eq('status', 'finished').gte('finished_at', since).order('finished_at', { ascending: false }).limit(300);
  if (error) throw error;
  const rows = (data || []).filter((g) => (g.moves || []).length >= 30 && g.result !== '0-0');
  const ps = await getPlayers(rows.flatMap((g) => [g.white_id, g.black_id]));
  const likes = await likeCounts(rows.map((g) => g.id));
  const scored = rows.map((g) => {
    const w = ps.get(g.white_id); const b = ps.get(g.black_id);
    if (!w || !b) return null;
    const humans = (w.is_bot ? 0 : 1) + (b.is_bot ? 0 : 1);
    if (!humans) return null;
    const n = likes.get(g.id)?.n || 0;
    const ageH = (Date.now() - new Date(g.finished_at).getTime()) / 36e5;
    const pts = n * 3 + Math.min(g.moves.length, 120) / 20 + ((w.rating + b.rating) / 2) / 400 +
      (g.reason === 'mate' ? 3 : 0) + (humans === 2 ? 4 : 0);
    return { g, w, b, score: pts / Math.pow(ageH + 2, 0.35) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 20);
  const played = new Map();
  for (const { g } of scored) played.set(g.id, await replayOnce(g));
  bestCache = {
    at: Date.now(),
    list: scored.map(({ g, w, b }) => {
      const r = played.get(g.id);
      const winner = g.result === '1-0' ? w : g.result === '0-1' ? b : null;
      const why = winner
        ? `${winner.name} ${Math.ceil(g.moves.length / 2)}-yurishda yutdi: ${(REASON[g.reason] || g.reason || '').toLowerCase()}${r.lastSan ? `. Oxirgi yurish: ${r.lastSan}` : ''}.`
        : `Durang, ${Math.ceil(g.moves.length / 2)} yurish: ${(REASON[g.reason] || '').toLowerCase()}.`;
      return {
        id: g.id, white: publicPlayer(w), black: publicPlayer(b), result: g.result, reason: g.reason,
        base: g.time_base, inc: g.increment, plies: g.moves.length, fen: r.fen, lastMove: r.lastMove, why,
        finishedAt: g.finished_at
      };
    })
  };
};
const refresh = () => { bestBusy = bestBusy || refreshBest().finally(() => { bestBusy = null; }); return bestBusy; };

// Layk va izohlar soni 15 soniya saqlanadi (layk yoki izoh qo'shilsa darrov yangilanadi)
let counts = { at: 0, key: '', p: null };
const countsOf = (ids) => {
  const key = ids.join();
  if (counts.key !== key || Date.now() - counts.at > 15e3) counts = { at: Date.now(), key, p: Promise.all([likeCounts(ids), commentCounts(ids)]) };
  return counts.p;
};
const dropCounts = () => { counts = { at: 0, key: '', p: null }; };

const best = async (meId) => {
  // Eski ro'yxat bo'lsa kuttirmay beriladi, yangisi orqada tayyorlanadi
  if (Date.now() - bestCache.at > BEST_TTL) {
    const p = refresh();
    if (!bestCache.at) await p; else p.catch((e) => logger.warn(`Lenta: ${e.message}`));
  }
  const [likes, coms] = await countsOf(bestCache.list.map((x) => x.id));
  // Kirmagan odamga (oddiy brauzer, qidiruv botlari) familiya, username va rasm berilmaydi: faqat ismning birinchi so'zi
  const list = meId ? bestCache.list : bestCache.list.map((x) => ({ ...x, white: anon(x.white), black: anon(x.black), why: anonText(x.why, x.white, x.black) }));
  return list.map((x) => ({ ...x, likes: likes.get(x.id)?.n || 0, liked: !!(meId && likes.get(x.id)?.by.has(meId)), comments: coms.get(x.id) || 0 }));
};

// ---------------- Izohlar (komment) ----------------
// Jadval hali qo'shilmagan bo'lsa ham lenta ishlayveradi: izohlar soni 0 ko'rinadi.
const commentCounts = async (ids) => {
  const m = new Map();
  if (!ids.length) return m;
  const { data, error } = await supabase.from('game_comments').select('game_id').in('game_id', ids).limit(5000);
  if (error) return m;
  for (const r of data) m.set(r.game_id, (m.get(r.game_id) || 0) + 1);
  return m;
};
const fail = (msg) => { const e = new Error(msg); e.expose = true; throw e; };
const comments = async (gameId) => {
  const id = String(gameId || '').slice(0, 40);
  const { data, error } = await supabase.from('game_comments').select('id,player_id,text,created_at')
    .eq('game_id', id).order('created_at', { ascending: false }).limit(50);
  if (error) fail("Izohlar hali yoqilmagan");
  const ps = await getPlayers([...new Set((data || []).map((r) => r.player_id))]);
  return { id, list: (data || []).reverse().map((r) => ({ id: r.id, text: r.text, at: r.created_at, by: publicPlayer(ps.get(r.player_id)) })) };
};
const lastComment = new Map(); // playerId -> [vaqt, bugun, soni]
const LINK_RE = /(https?:\/\/|www\.|t\.me|@\w{3,}|\.(com|uz|ru|org|net)\b)/i;
const comment = async (player, gameId, text) => {
  const id = String(gameId || '').slice(0, 40);
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) fail('Izoh bo\'sh');
  if (t.length > 200) fail('Izoh 200 harfdan oshmasin');
  if (LINK_RE.test(t)) fail('Izohda havola yoki @nom bo\'lmasin');
  const day = new Date().toISOString().slice(0, 10);
  const prev = lastComment.get(player.id) || [0, day, 0];
  const n = prev[1] === day ? prev[2] : 0;
  if (Date.now() - prev[0] < 8000) fail('Biroz kuting, keyin yozing');
  if (n >= 30) fail('Bugunga izohlar yetarli, ertaga yozing');
  const { data: g } = await supabase.from('games').select('id,white_id,black_id,status').eq('id', id).maybeSingle();
  if (!g || g.status !== 'finished') fail('Partiya topilmadi');
  const { error } = await supabase.from('game_comments').insert({ game_id: id, player_id: player.id, text: t });
  if (error) fail("Izohlar hali yoqilmagan");
  lastComment.set(player.id, [Date.now(), day, n + 1]);
  dropCounts();
  return { owners: [g.white_id, g.black_id].filter((x) => x && x !== player.id), ...(await comments(id)) };
};

// ---------------- Layk ----------------
const notified = new Map(); // playerId -> kun (kuniga bitta Telegram xabari)
const MILESTONES = [10, 50, 100];

const like = async (player, gameId) => {
  const id = String(gameId || '').slice(0, 40);
  const { data: g } = await supabase.from('games').select('id,white_id,black_id,status').eq('id', id).maybeSingle();
  if (!g || g.status !== 'finished') { const e = new Error('Partiya topilmadi'); e.expose = true; throw e; }
  const { data: had } = await supabase.from('game_likes').select('game_id').eq('game_id', id).eq('player_id', player.id).maybeSingle();
  if (had) await supabase.from('game_likes').delete().eq('game_id', id).eq('player_id', player.id);
  else {
    const { error } = await supabase.from('game_likes').insert({ game_id: id, player_id: player.id });
    if (error) throw error;
  }
  dropCounts();
  const { count } = await supabase.from('game_likes').select('game_id', { count: 'exact', head: true }).eq('game_id', id);
  const owners = [g.white_id, g.black_id].filter((x) => x && x !== player.id);
  if (!had && MILESTONES.includes(count)) notifyMilestone(owners, id, count).catch((e) => logger.warn(`Layk xabari: ${e.message}`));
  return { id, liked: !had, likes: count || 0, owners };
};

const notifyMilestone = async (owners, gameId, count) => {
  if (!tg?.telegram) return;
  const ps = await getPlayers(owners);
  const day = new Date().toISOString().slice(0, 10);
  for (const p of ps.values()) {
    if (p.is_bot || !p.telegram_id || notified.get(p.id) === day) continue;
    notified.set(p.id, day);
    await tg.telegram.sendMessage(p.telegram_id,
      `❤ <b>O'yiningiz ${count} ta layk oldi!</b>\nPartiyangiz LIVO o'yinchilariga yoqdi.`,
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '♞ Partiyani ochish', url: `https://t.me/${tg.username}?start=g_${gameId}` }]] } }
    ).catch(() => {});
  }
};

// ---------------- Jonli o'yinlar ----------------
const live = async (meId) => {
  const list = games.activeGames().filter((g) => !(games.isStuck && games.isStuck(g)) && (g.moves || []).length >= 2 && !games.pendingReady?.(g)); // ikkala tomon yurgan, haqiqatan ketayotgan o'yinlar
  const out = [];
  for (const g of list) {
    const v = await games.view(g);
    if (!v.white || !v.black || !(v.moves || []).length) continue; // hali yurish qilinmagan o'yinlarni ko'rsatmaymiz
    out.push({ id: v.id, white: meId ? v.white : anon(v.white), black: meId ? v.black : anon(v.black), fen: v.fen, lastMove: v.lastMove, plies: (v.moves || []).length,
      base: v.timeBase, inc: v.inc, bot: !!(v.white.bot || v.black.bot), eyes: require('./tomosha').count(v.id) });
  }
  // Odam bilan odam va kuchlilar yuqorida
  return out.sort((a, b) => (a.bot - b.bot) || ((b.white.rating + b.black.rating) - (a.white.rating + a.black.rating))).slice(0, 15);
};

// ---------------- Bot zinapoyasi ----------------
const LADDER = [800, 1100, 1400, 1700, 2000];
const ladder = async (playerId) => {
  const all = await B.list();
  const steps = [];
  for (const target of LADDER) {
    const b = all.filter((x) => !steps.some((s) => s.id === x.id))
      .reduce((best, x) => (!best || Math.abs(x.strength - target) < Math.abs(best.strength - target) ? x : best), null);
    if (b) steps.push(b);
  }
  const ids = new Set(steps.map((s) => s.id));
  const { data } = await supabase.from('games').select('white_id,black_id,result')
    .eq('status', 'finished').or(`white_id.eq.${playerId},black_id.eq.${playerId}`).limit(1000);
  const beat = new Set();
  for (const g of data || []) {
    const white = g.white_id === playerId;
    const opp = white ? g.black_id : g.white_id;
    if (ids.has(opp) && ((white && g.result === '1-0') || (!white && g.result === '0-1'))) beat.add(opp);
  }
  let open = true;
  return steps.map((b, i) => {
    const won = beat.has(b.id);
    const st = won ? 'beat' : open ? 'next' : 'lock';
    if (!won) open = false;
    return { step: i + 1, bot: b, state: st };
  });
};

module.exports = { anon, anonText, init, best, like, comments, comment, live, ladder, LADDER, _LINK_RE: LINK_RE };
