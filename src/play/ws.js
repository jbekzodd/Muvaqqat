const { WebSocketServer } = require('ws');
const logger = require('../utils/logger');
const { verifyInitData, devUser } = require('./auth');
const { ensurePlayer, publicPlayer, topPlayers, refreshPodium } = require('./players');
const games = require('./games');

/**
 * Real vaqt aloqasi: /ws manzilida. Mini App ulanadi, Telegram imzosi
 * bilan o'zini tanitadi, keyin yurish, chat va boshqa harakatlarni yuboradi.
 * Server har o'zgarishda o'yin xonasidagi hammaga yangi holatni yuboradi.
 */

const rooms = new Map(); // gameId -> Set<socket>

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
games.events.on('chat', (g, msg) => {
  for (const ws of rooms.get(g.id) || []) send(ws, { t: 'chat', id: g.id, msg });
});

const subscribe = (ws, id) => {
  if (!rooms.has(id)) rooms.set(id, new Set());
  rooms.get(id).add(ws);
  ws.rooms.add(id);
};

const handlers = {
  async auth(ws, m) {
    const user = verifyInitData(m.initData) || devUser(m.dev);
    if (!user) return send(ws, { t: 'error', code: 'auth', message: 'Ilovani Telegram ichidan oching' });
    ws.player = await ensurePlayer(user);
    await refreshPodium();
    send(ws, { t: 'me', player: publicPlayer(ws.player), controls: games.TIME_CONTROLS });
  },

  async create(ws, m) {
    const g = await games.create({ creatorId: ws.player.id, timeBase: Number(m.base), inc: Number(m.inc) });
    subscribe(ws, g.id);
    await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
  },

  async open(ws, m) {
    const g = await games.get(m.id);
    if (!g) return send(ws, { t: 'error', message: "O'yin topilmadi" });
    subscribe(ws, g.id);
    // Kirmagan odam (masalan, jadvaldan brauzerda) faqat tomosha qiladi
    if (ws.player && (g.status === 'waiting' || games.colorOf(g, ws.player.id))) await games.join(g, ws.player.id);
    else send(ws, { t: 'state', game: await games.view(g) });
  },

  async close(ws, m) {
    rooms.get(m.id)?.delete(ws);
    ws.rooms.delete(m.id);
  },

  async move(ws, m) { await games.move(await need(m.id), ws.player.id, m.uci); },
  async resign(ws, m) { await games.resign(await need(m.id), ws.player.id); },
  async draw(ws, m) { await games.offerDraw(await need(m.id), ws.player.id); },
  async decline(ws, m) { await games.declineDraw(await need(m.id), ws.player.id); },
  async chat(ws, m) { await games.chat(await need(m.id), ws.player, m.text); },

  async mine(ws) {
    send(ws, { t: 'mine', games: await games.listForPlayer(ws.player.id) });
  },

  async top(ws) {
    send(ws, { t: 'top', players: (await topPlayers(30)).map(publicPlayer) });
  },

  // Botlar ro'yxati va bot bilan o'yin
  async bots(ws) {
    send(ws, { t: 'bots', bots: await require('./bots').list() });
  },
  async botgame(ws, m) {
    const g = await require('./bots').startGame(ws.player, m.botId, Number(m.base), Number(m.inc));
    subscribe(ws, g.id);
    await games.join(g, ws.player.id);
    send(ws, { t: 'created', id: g.id });
  }
};

const need = async (id) => {
  const g = await games.get(id);
  if (!g) { const e = new Error("O'yin topilmadi"); e.expose = true; throw e; }
  return g;
};

const attach = (server) => {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  wss.on('connection', (ws) => {
    ws.rooms = new Set();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });

    ws.on('message', async (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch (_) { return; }
      const fn = handlers[m?.t];
      if (!fn) return;
      if (!['auth', 'open', 'close'].includes(m.t) && !ws.player) return send(ws, { t: 'error', code: 'auth', message: 'Avval kiring' });
      try {
        await fn(ws, m);
      } catch (e) {
        if (!e.expose) logger.error(`WS ${m.t}: ${e.message}`);
        send(ws, { t: 'error', message: e.expose ? e.message : 'Xatolik yuz berdi', ref: m.ref });
      }
    });

    ws.on('close', () => {
      for (const id of ws.rooms) rooms.get(id)?.delete(ws);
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
