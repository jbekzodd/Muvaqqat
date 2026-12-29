const { WebSocketServer } = require('ws');
const logger = require('../utils/logger');
const { verifyInitData, devUser } = require('./auth');
const gamecard = require('./gamecard');
const { ensurePlayer, publicPlayer, topPlayers, refreshPodium } = require('./players');
const P = require('./players');
const games = require('./games');

/**
 * Real vaqt aloqasi: /ws manzilida. Mini App ulanadi, Telegram imzosi
 * bilan o'zini tanitadi, keyin yurish, chat va boshqa harakatlarni yuboradi.
 * Server har o'zgarishda o'yin xonasidagi hammaga yangi holatni yuboradi.
 */

const rooms = new Map(); // gameId -> Set<socket>
const online = new Map(); // playerId -> Set<socket>
const social = require('./social');
const staffSvc = require('../services/staff');
// Admin faqat bazadagi Telegram ID bo'yicha (username bo'yicha emas)
const isAdmin = async (user) => {
  const s = await staffSvc.byTelegramId(user?.id).catch(() => null);
  return !!s && ['owner', 'admin'].includes(s.role);
};

const toPlayer = (playerId, msg) => { for (const ws of online.get(playerId) || []) send(ws, msg); };
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };

// Ikkala o'yinchini yangi o'yinga ulash (raqib topish, qayta o'ynash)
const seat = async (g, ids) => {
  for (const id of ids) {
    for (const ws of online.get(id) || []) { subscribe(ws, g.id); send(ws, { t: 'created', id: g.id }); }
    await games.join(g, id);
  }
};

// ---------------- Raqib topish (navbat) ----------------
const pool = new Map(); // playerId -> { ws, base, inc, rating, at }
const window_ = (w) => 150 + 25 * Math.floor((Date.now() - w.at) / 1000); // kutgan sari oraliq kengayadi
// Odamlar kam: 8 soniya kutgandan keyin vaqt nazorati boshqacha bo'lsa ham juftlaymiz
// (uzoqroq kutganning vaqti olinadi), 15 soniyadan keyin reyting farqiga qaramaymiz.
const FLEX_AFTER = 8000; const ANY_RATING_AFTER = 15000;
const waited = (w) => Date.now() - w.at;
const canPair = (a, b) => {
  const sameTc = a.base === b.base && a.inc === b.inc;
  if (!sameTc && Math.min(waited(a), waited(b)) < FLEX_AFTER) return false;
  if (Math.min(waited(a), waited(b)) >= ANY_RATING_AFTER) return true;
  return Math.abs(a.rating - b.rating) <= Math.min(window_(a), window_(b));
};
const tryMatch = async () => {
  const list = [...pool.entries()].sort((x, y) => x[1].at - y[1].at);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [ia, a] = list[i]; const [ib, b] = list[j];
      if (!pool.has(ia) || !pool.has(ib)) continue;
      if (!canPair(a, b)) continue;
      pool.delete(ia); pool.delete(ib);
      const white = Math.random() < 0.5;
      const g = await games.create({ creatorId: ia, timeBase: a.base, inc: a.inc, whiteId: white ? ia : ib, blackId: white ? ib : ia });
      await seat(g, [ia, ib]);
    }
  }
  // Odam topilmasa ~9 soniyadan keyin LIVO o'yinchisi (robot) qo'shiladi.
  // Bunday o'yin reytingsiz, raqib esa robot rasmi va "LIVO o'yinchisi" yozuvi bilan ko'rinadi.
  for (const [id, w] of [...pool.entries()]) {
    if (Date.now() - w.at < BOT_AFTER || !pool.has(id)) continue;
    pool.delete(id);
    try {
      const B = require('./bots');
      if (!B.pickForMatch(w.rating)) await B.load();
      const b = B.pickForMatch(w.rating);
      if (!b) { pool.set(id, w); continue; }
      if (!lockCreate(id)) { pool.set(id, w); continue; }
      const g = await B.startGame(w.ws.player, b.player.id, w.base, w.inc, { unrated: true, autoMatch: true });
      for (const ws of online.get(id) || []) { subscribe(ws, g.id); send(ws, { t: 'created', id: g.id }); }
      await games.join(g, id);
    } catch (e) { logger.warn(`LIVO o'yinchisi: ${e.message}`); }
  }
  for (const [, w] of pool) send(w.ws, { t: 'seeking', waited: Math.floor((Date.now() - w.at) / 1000), n: pool.size });
};
// Odam topilmasa LIVO o'yinchisi (bot) shuncha kutgandan keyin qo'shiladi
const BOT_AFTER = Number(process.env.PLAY_BOT_AFTER_MS) || 25000;
let matching = false;
const runMatch = () => {
  if (!pool.size || matching) return Promise.resolve();
  matching = true;
  return tryMatch().catch((e) => logger.warn(`Raqib topish: ${e.message}`)).finally(() => { matching = false; });
};
setInterval(runMatch, 2000).unref?.();
// Bir o'yinchi uchun bir necha soniya ichida faqat bitta yangi o'yin (ikki marta bosish yoki takror xabardan)
const creating = new Map();
const lockCreate = (id, ms = 4000) => { const t = creating.get(id); if (t && Date.now() - t < ms) return false; creating.set(id, Date.now()); return true; };

const newLobbyCode = async () => {
  for (let i = 0; i < 8; i++) { const c = social.newCode(); if (!(await games.findByCode(c))) return c; }
  return social.newCode();
};

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

// Holatlar navbat bilan yuboriladi — eski holat yangisidan keyin yetib bormasin
const broadcast = (g) => {
  g.broadcasting = (g.broadcasting || Promise.resolve()).then(async () => {
    const set = rooms.get(g.id);
    if (!set?.size) return;
    const state = await games.view(g);
    for (const ws of set) send(ws, { t: 'state', game: state });
  });
  return g.broadcasting;
};

games.events.on('update', (g) => { broadcast(g).catch((e) => logger.error(`WS: ${e.message}`)); });
// O'yin tugagach tanga beriladi va o'yinchiga darrov aytiladi
games.events.on('finished', (g) => {
  require('./shop').award(g)
    .then((got) => { for (const x of got) toPlayer(x.playerId, { t: 'coins', add: x.add, coins: x.coins }); })
    .catch((e) => logger.warn(`Tanga: ${e.message}`));
});
games.events.on('chat', (g, msg) => {
  for (const ws of rooms.get(g.id) || []) send(ws, { t: 'chat', id: g.id, msg });
});

const subscribe = (ws, id) => {
  if (!rooms.has(id)) rooms.set(id, new Set());
  rooms.get(id).add(ws);
  ws.rooms.add(id);
};

// ---------------- Karta xonasi ----------------
// O'yin kartasi guruhga yoki boshqa odamning chatiga tashlansa: kartani birinchi ochgan ikki kishi
// bitta doskada o'ynaydi, keyin ochganlar shu o'yinni tomosha qiladi va izoh yozadi.
// Botning o'z chatidagi karta (bir o'zi kirgan) oddiy bosh ekranni ochadi.
const cardRooms = new Map(); // kalit -> o'yin id
const cardLocks = new Map(); // bir vaqtda bosilsa ikki o'yin ochilmasin
const cardKey = (t, uid) => {
  if (!t) return null;
  if (t.inline_message_id) return 'i:' + t.inline_message_id;
  if (t.chat_id && t.message_id && Number(t.chat_id) !== Number(uid)) return `c:${t.chat_id}:${t.message_id}`;
  return null;
};
const cardState = async (ws) => {
  const id = cardRooms.get(ws.cardKey);
  const g = id ? await games.get(id) : null;
  if (!g || g.status === 'finished' || g.status === 'aborted') return { state: 'empty' };
  if (games.colorOf(g, ws.player.id)) return { state: 'mine', id: g.id, g };
  return { state: g.status === 'waiting' ? 'waiting' : 'playing', id: g.id, g, tc: [g.timeBase, g.inc] };
};
const withCardLock = async (key, fn) => {
  const prev = cardLocks.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  cardLocks.set(key, run);
  try { return await run; } finally { if (cardLocks.get(key) === run) cardLocks.delete(key); }
};

const handlers = {
  async auth(ws, m) {
    const gt = !m.initData && m.gt ? gamecard.verify(m.gt) : null;
    const user = verifyInitData(m.initData) || gt?.u || devUser(m.dev);
    if (gt) gamecard.remember(gt.u.id, gt.t);
    ws.cardKey = gt ? cardKey(gt.t, gt.u.id) : null;
    if (!user) return send(ws, { t: 'error', code: 'auth', message: 'Ilovani Telegram ichidan oching' });
    ws.player = await ensurePlayer(user);
    if (!online.has(ws.player.id)) online.set(ws.player.id, new Set());
    online.get(ws.player.id).add(ws);
    await refreshPodium();
    const livoId = await social.livoId(ws.player).catch(() => null);
    ws.isAdmin = await isAdmin(user);
    // Ega va adminlar doim Pro (muddati tugagan bo'lsa, 100 yilga yangilanadi)
    if (ws.isAdmin && !P.isPro(ws.player)) ws.player = await P.grantPro(ws.player, 36500).catch(() => ws.player);
    send(ws, { t: 'me', player: { ...publicPlayer(ws.player), max: ws.isAdmin || P.isMax(ws.player), prep: ws.isAdmin || P.canPrep(ws.player), tier: ws.isAdmin ? 'max' : P.tierOfPlayer(ws.player).tier, livoId, games: ws.player.games, coins: ws.player.coins ?? 0, equip: ws.player.equip || {} }, controls: games.TIME_CONTROLS,
      ...(ws.isAdmin ? { admin: true, online: online.size } : {}) });
    if (ws.cardKey) {
      const st = await cardState(ws);
      send(ws, { t: 'cardroom', state: st.state, id: st.id || null, tc: st.tc || null });
    }
  },

  // Karta xonasiga kirish: bo'sh bo'lsa o'yin ochiladi (vaqtni birinchi kirgan tanlaydi),
  // kutayotgan o'yin bo'lsa ikkinchi o'yinchi bo'lib qo'shiladi, o'yin ketayotgan bo'lsa tomosha.
  async card(ws, m) {
    if (!ws.cardKey) fail('Bu karta o\'yini emas');
    return withCardLock(ws.cardKey, async () => {
      const st = await cardState(ws);
      if (st.state === 'empty') {
        const tc = (games.TIME_CONTROLS || []).find((c) => c[0] === Number(m.base) && c[1] === Number(m.inc)) ? [Number(m.base), Number(m.inc)] : [300, 0];
        const g = await games.create({ creatorId: ws.player.id, timeBase: tc[0], inc: tc[1], code: await newLobbyCode() });
        g.cardRoom = true;
        cardRooms.set(ws.cardKey, g.id);
        if (cardRooms.size > 5000) cardRooms.delete(cardRooms.keys().next().value);
        subscribe(ws, g.id);
        await games.join(g, ws.player.id);
        return send(ws, { t: 'created', id: g.id });
      }
      subscribe(ws, st.g.id);
      if (st.state === 'mine' || st.state === 'waiting') await games.join(st.g, ws.player.id);
      return send(ws, { t: 'created', id: st.g.id });
    });
  },

  async create(ws, m) {
    const g = await games.create({ creatorId: ws.player.id, timeBase: Number(m.base), inc: Number(m.inc), code: await newLobbyCode() });
    subscribe(ws, g.id);
    await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
  },

  async open(ws, m) {
    const g = await games.get(m.id);
    if (!g) return send(ws, { t: 'error', message: "O'yin topilmadi" });
    subscribe(ws, g.id);
    // Kirmagan odam (masalan, jadvaldan brauzerda) faqat tomosha qiladi
    const mine = ws.player && games.colorOf(g, ws.player.id);
    if (mine) AB.back(g, mine); // o'yinga qaytdi
    if (ws.player && (g.status === 'waiting' || mine)) await games.join(g, ws.player.id);
    else send(ws, { t: 'state', game: await games.view(g) });
  },

  // "Boshlash": o'yinchi tayyor. Ikkalasi bosgach o'yin boshlanadi.
  async ready(ws, m) { games.markReady(await need(m.id), ws.player.id); },

  async close(ws, m) {
    rooms.get(m.id)?.delete(ws);
    ws.rooms.delete(m.id);
    leftRoom(ws, m.id);
  },
  // Ilova yashirildi (hidden: true) yoki qaytdi — o'yindan chiqib ketish hisobi uchun
  async presence(ws, m) {
    const g = await games.get(m.id); const c = g && games.colorOf(g, ws.player.id);
    if (!c) return;
    if (m.hidden) AB.away(g, c, 'hidden'); else AB.back(g, c, 'hidden');
  },

  async move(ws, m) { await games.move(await need(m.id), ws.player.id, m.uci, m.think); },
  // Ochiq o'yinlar ro'yxati (do'st bilan: kodsiz, bosib kiriladi)
  async lobbies(ws) {
    const list = games.openLobbies().filter((g) => !games.colorOf(g, ws.player.id));
    const ps = await require('./players').getPlayers(list.map((g) => g.whiteId || g.blackId));
    send(ws, { t: 'lobbies', list: list.reverse().map((g) => { const p = ps.get(g.whiteId || g.blackId); return { id: g.id, base: g.timeBase, inc: g.inc, rated: g.rated, host: p ? { id: p.id, name: p.name, rating: p.rating } : null }; }) });
  },
  // Ilova yashirildi/qaytdi (o'yin tahlili va g'irrom nazorati uchun)
  async focus(ws, m) { const g = await games.get(m.id); if (g) require('./tahlil').focus(g, ws.player.id, !!m.away); },
  async resign(ws, m) { await games.resign(await need(m.id), ws.player.id); },
  async draw(ws, m) { await games.offerDraw(await need(m.id), ws.player.id); },
  async decline(ws, m) { await games.declineDraw(await need(m.id), ws.player.id); },
  async chat(ws, m) { await games.chat(await need(m.id), ws.player, m.text, m.sticker); },

  async mine(ws) {
    send(ws, { t: 'mine', games: await games.listForPlayer(ws.player.id) });
  },

  // ----- Promo kod -----
  async promo(ws, m) {
    const promo = require('./promo');
    const r = await promo.redeem({ player: ws.player, code: m.code, telegram: gamecard.telegram() });
    ws.player = (await P.getPlayer(ws.player.id).catch(() => null)) || ws.player;
    send(ws, { t: 'promo', ok: true, text: promo.text(r), kind: r.kind, coins: r.coins ?? null, pro: r.kind === 'pro' });
  },

  // ----- Do'kon: skinlar faqat LIVO tangalariga -----
  async shop(ws) {
    const shop = require('./shop');
    const p = await shop.fresh(ws.player.id);
    send(ws, { t: 'shop', items: shop.ITEMS, ...shop.state(p) });
  },
  async buy(ws, m) {
    const shop = require('./shop');
    const p = await shop.buy(ws.player.id, String(m.id || ''));
    send(ws, { t: 'shop', items: shop.ITEMS, ...shop.state(p), bought: m.id });
  },
  async equip(ws, m) {
    const shop = require('./shop');
    const p = await shop.equip(ws.player.id, String(m.slot || ''), m.id ? String(m.id) : null);
    send(ws, { t: 'shop', items: shop.ITEMS, ...shop.state(p) });
  },

  async gift(ws, m) {
    const shop = require('./shop');
    const r = await shop.gift(ws.player.id, String(m.to || ''), String(m.id || ''));
    send(ws, { t: 'shop', items: shop.ITEMS, ...shop.state(r.from), gifted: { id: r.item.id, to: r.to.name } });
    toPlayer(r.to.id, { t: 'gift', item: r.item.name, from: r.from.name });
  },
  // ----- Kolleksiya: natija uchun ochiladigan sovg'a bezaklar (pulga emas) -----
  async kolleksiya(ws, m) {
    send(ws, { t: 'kolleksiya', ...(await require('./kolleksiya').stats(ws.player.id, m)) });
  },
  async kolwear(ws, m) {
    const shop = require('./shop');
    const p = await require('./kolleksiya').wear(ws.player.id, String(m.id || ''), m);
    send(ws, { t: 'shop', items: shop.ITEMS, ...shop.state(p), kolWorn: String(m.id || '') });
  },
  async league(ws) {
    const L = await require('./league').table();
    const i = L.rows.findIndex((r) => r.id === ws.player.id);
    send(ws, { t: 'league', rows: L.rows.slice(0, 50), from: L.from, ends: L.ends, mine: i >= 0 ? { place: i + 1, ...L.rows[i] } : null });
  },

  // Faqat ega/admin: hozir ilovada turgan haqiqiy o'yinchilar ro'yxati
  async onlinelist(ws) {
    if (!ws.isAdmin) fail("Bu bo'lim faqat admin uchun");
    const busy = new Map();
    for (const [gid, set] of rooms) for (const s of set) if (s.player) busy.set(s.player.id, gid);
    const list = [];
    for (const [pid, set] of online) {
      const s = [...set][0]; const p = s?.player; if (!p || p.is_bot) continue;
      list.push({ ...publicPlayer(p), state: pool.has(pid) ? 'seeking' : busy.has(pid) ? 'game' : 'menu' });
    }
    list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    send(ws, { t: 'onlinelist', players: list });
  },

  async top(ws) {
    send(ws, { t: 'top', players: (await topPlayers(30)).map(publicPlayer) });
  },

  // Botlar ro'yxati va bot bilan o'yin
  // ----- Lenta, jonli o'yinlar, bot zinapoyasi -----
  async feed(ws) { send(ws, { t: 'feed', list: await require('./feed').best(ws.player?.id) }); },
  async comments(ws, m) {
    const r = await require('./feed').comments(m.id);
    send(ws, { t: 'comments', id: r.id, list: r.list });
  },
  async comment(ws, m) {
    const r = await require('./feed').comment(ws.player, m.id, m.text);
    send(ws, { t: 'comments', id: r.id, list: r.list });
    for (const o of r.owners) toPlayer(o, { t: 'toast', text: `💬 ${ws.player.name} partiyangizga izoh yozdi` });
  },
  async like(ws, m) {
    const r = await require('./feed').like(ws.player, m.id);
    send(ws, { t: 'liked', id: r.id, liked: r.liked, likes: r.likes });
    if (r.liked) for (const o of r.owners) toPlayer(o, { t: 'toast', text: `❤ ${ws.player.name} partiyangizni yoqtirdi` });
  },
  async live(ws) { send(ws, { t: 'live', list: await require('./feed').live(ws.player?.id) }); },
  async ladder(ws) { send(ws, { t: 'ladder', steps: await require('./feed').ladder(ws.player.id) }); },
  async bots(ws) {
    send(ws, { t: 'bots', bots: await require('./bots').list() });
  },
  async botgame(ws, m) {
    if (!lockCreate(ws.player.id)) return;
    const g = await require('./bots').startGame(ws.player, m.botId, Number(m.base), Number(m.inc), { color: m.color, casual: !!m.casual });
    subscribe(ws, g.id);
    await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
  },

  // ----- Do'st bilan: 8 xonali kod -----
  async joincode(ws, m) {
    const g = await games.findByCode(m.code);
    if (!g) fail("Bu kod bilan ochiq o'yin topilmadi");
    if (games.colorOf(g, ws.player.id)) fail("Bu o'zingiz ochgan o'yin — kodni do'stingizga bering");
    subscribe(ws, g.id);
    await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
  },

  // ----- Raqib topish -----
  async seek(ws, m) {
    const base = Number(m.base); const inc = Number(m.inc);
    if (!games.TIME_CONTROLS.some(([b, i]) => b === base && i === inc)) fail("Bunday vaqt nazorati yo'q");
    pool.set(ws.player.id, { ws, base, inc, rating: ws.player.rating || 1500, at: Date.now() });
    send(ws, { t: 'seeking', waited: 0, n: pool.size });
    await runMatch();
  },
  async plantick(ws, m) {
    const r = await require('./shop').planTick(ws.player.id, m.item);
    if (r) send(ws, { t: 'plancoins', ...r });
  },
  async unseek(ws) { pool.delete(ws.player.id); send(ws, { t: 'unseeked' }); },

  // ----- O'yin ichida -----
  async rematch(ws, m) {
    const g = await need(m.id);
    if (g.vsBot || [g.whiteId, g.blackId].some((id) => require('./bots').isBot(id))) {
      if (g.rematchGame) { const old = g.rematchGame !== 'pending' ? await games.get(g.rematchGame).catch(() => null) : null; if (old) { subscribe(ws, old.id); send(ws, { t: 'created', id: old.id }); } return; }
      if (!lockCreate(ws.player.id)) return;
      g.rematchGame = 'pending';
      const n = await require('./bots').rematch(g, ws.player).catch((e) => { g.rematchGame = null; throw e; });
      g.rematchGame = n.id;
      subscribe(ws, n.id); await games.join(n, ws.player.id); send(ws, { t: 'created', id: n.id });
      return;
    }
    if (!games.offerRematch(g, ws.player.id)) return;
    if (g.rematchGame) return;
    g.rematchGame = true;
    // Revansh: ikkalasi ham rozi — o'yin darrov ochiladi, "Boshlash" kutilmaydi
    const n = await games.create({ creatorId: ws.player.id, timeBase: g.timeBase, inc: g.inc, whiteId: g.blackId, blackId: g.whiteId, rated: g.rated, ready: false });
    games.startWatch(n);
    await seat(n, [g.whiteId, g.blackId]);
  },
  async hint(ws, m) {
    const uci = await require('./bots').hint(await need(m.id), ws.player.id);
    send(ws, { t: 'hint', id: m.id, uci });
  },
  async takeback(ws, m) { await games.takeback(await need(m.id), ws.player.id); },

  // ----- Profil va statistika -----
  async profile(ws, m) {
    const id = m.id || ws.player.id;
    const { getPlayer } = require('./players');
    const p = await getPlayer(id);
    if (!p) fail("O'yinchi topilmadi");
    const { data } = await require('../config/database').supabase.from('games')
      .select('white_id,black_id,result,white_delta,black_delta,finished_at,rated')
      .or(`white_id.eq.${id},black_id.eq.${id}`).eq('status', 'finished').order('finished_at', { ascending: false }).limit(300);
    const st = { win: 0, draw: 0, loss: 0, games: 0 };
    let r = p.rating; const hist = [{ r, at: Date.now() }];
    for (const g of data || []) {
      const white = g.white_id === id;
      st.games++;
      if (g.result === '1/2-1/2') st.draw++;
      else if ((g.result === '1-0') === white && g.result !== '0-0') st.win++; else st.loss++;
      const d = white ? g.white_delta : g.black_delta;
      if (g.rated && d != null) { r -= d; hist.push({ r, at: new Date(g.finished_at).getTime() }); }
    }
    const livoId = id === ws.player.id ? await social.livoId(ws.player).catch(() => null) : null;
    send(ws, { t: 'profile', player: { ...publicPlayer(p), livoId, since: p.created_at }, stats: st, history: hist.reverse().slice(-60) });
  },

  // ----- Do'stlar va xabarlar -----
  async friends(ws) { send(ws, { t: 'friends', list: await social.list(ws.player.id) }); },
  async friendreq(ws, m) {
    const r = await social.request(ws.player, m.code);
    send(ws, { t: 'toast', text: r.accepted ? `${r.player.name} bilan do'st bo'ldingiz` : `So'rov yuborildi: ${r.player.name}` });
    send(ws, { t: 'friends', list: await social.list(ws.player.id) });
    toPlayer(r.player.id, { t: 'friendsChanged', from: publicPlayer(ws.player), request: !r.accepted });
  },
  async friendresp(ws, m) {
    await social.respond(ws.player.id, m.id, !!m.accept);
    send(ws, { t: 'friends', list: await social.list(ws.player.id) });
    toPlayer(m.id, { t: 'friendsChanged' });
  },
  async unfriend(ws, m) {
    await social.remove(ws.player.id, m.id);
    send(ws, { t: 'friends', list: await social.list(ws.player.id) });
    toPlayer(m.id, { t: 'friendsChanged' });
  },
  async dms(ws, m) { send(ws, { t: 'dms', with: m.with, list: await social.history(ws.player.id, m.with) }); },
  async dm(ws, m) {
    const msg = await social.sendDm(ws.player, m.to, m.text);
    if (!msg) return;
    send(ws, { t: 'dm', msg });
    toPlayer(m.to, { t: 'dm', msg, from: publicPlayer(ws.player) });
  },
  // Do'stni o'yinga chaqirish: ilova ichida (Telegram xabarisiz)
  async invite(ws, m) {
    if (!(await social.areFriends(ws.player.id, m.to))) fail("Faqat do'stni chaqirish mumkin");
    const g = await games.create({ creatorId: ws.player.id, timeBase: Number(m.base), inc: Number(m.inc), code: await newLobbyCode() });
    subscribe(ws, g.id); await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
    toPlayer(m.to, { t: 'invite', from: publicPlayer(ws.player), gameId: g.id, code: g.code, base: g.timeBase, inc: g.inc });
    if (!online.has(m.to)) send(ws, { t: 'toast', text: "Do'stingiz hozir ilovada emas. Kodni unga bering." });
  },

  // ----- Musobaqa: ilovadan ro'yxatdan o'tish -----
  async tjoin(ws, m) {
    const T = require('./tournaments');
    await T.register(m.id, { id: Number(ws.player.telegram_id), first_name: ws.player.name, username: ws.player.username || undefined });
    send(ws, { t: 'toast', text: "✅ Ro'yxatdan o'tdingiz" });
  }
};

const need = async (id) => {
  const g = await games.get(id);
  if (!g) { const e = new Error("O'yin topilmadi"); e.expose = true; throw e; }
  return g;
};

// O'yinchi o'yin xonasidan butunlay chiqdi (oxirgi ulanishi) — 25 s qaytishi kutiladi
const AB = require('./abandon');
const leftRoom = (ws, id) => {
  if (!ws.player) return;
  const still = [...(rooms.get(id) || [])].some((s) => s !== ws && s.player?.id === ws.player.id);
  if (still) return;
  games.get(id).then((g) => { const c = g && games.colorOf(g, ws.player.id); if (c) AB.away(g, c, 'offline'); }).catch(() => {});
};
// Ketma-ket chiqib ketgani uchun pauzadagi o'yinchi odam bilan yangi o'yin boshlay olmaydi (bot bilan mumkin)
const PAUSE_ACTIONS = new Set(['seek', 'create', 'joincode', 'card']);
const pauseText = (until) => `⏸ Siz ketma-ket ${AB.STREAK} ta o'yindan chiqib ketdingiz. Odam bilan yangi o'yin ${new Date(until).toLocaleTimeString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' })} dan keyin. Hozircha bot bilan o'ynashingiz mumkin.`;

const PLAY_ACTIONS = new Set(['seek', 'create', 'botgame', 'joincode', 'card', 'rematch', 'move', 'ready']);

const attach = (server) => {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  AB.init();

  wss.on('connection', (ws) => {
    ws.rooms = new Set();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });

    ws.on('message', async (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch (_) { return; }
      const fn = handlers[m?.t];
      if (!fn) return;
      if (!['auth', 'open', 'close', 'feed', 'live'].includes(m.t) && !ws.player) return send(ws, { t: 'error', code: 'auth', message: 'Avval kiring' });
      // Admin bloklagan o'yinchi (g'irrom) yangi o'yin boshlay olmaydi va yura olmaydi; ko'rish mumkin
      if (ws.player && PAUSE_ACTIONS.has(m.t)) {
        const until = AB.pausedUntil(ws.player.id);
        if (until) return send(ws, { t: 'error', code: 'paused', message: pauseText(until), until, ref: m.ref });
      }
      if (ws.player && PLAY_ACTIONS.has(m.t) && require('./tahlil').isBlocked(ws.player.id)) {
        return send(ws, { t: 'error', code: 'blocked', message: "⛔ Hisobingiz tekshiruv uchun to'xtatilgan. Savol bo'lsa, ustozga yozing.", ref: m.ref });
      }
      try {
        await fn(ws, m);
      } catch (e) {
        if (!e.expose) logger.error(`WS ${m.t}: ${e.message}`);
        send(ws, { t: 'error', message: e.expose ? e.message : 'Xatolik yuz berdi', ref: m.ref });
      }
    });

    ws.on('close', () => {
      for (const id of ws.rooms) { rooms.get(id)?.delete(ws); leftRoom(ws, id); }
      if (ws.player) {
        const set = online.get(ws.player.id); set?.delete(ws);
        if (set && !set.size) online.delete(ws.player.id);
        if (pool.get(ws.player.id)?.ws === ws) pool.delete(ws.player.id);
      }
    });
  });

  // Uzilib qolgan ulanishlarni tozalash
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(ping));

  return wss;
};

module.exports = { attach };
