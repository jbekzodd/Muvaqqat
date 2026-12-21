const { WebSocketServer } = require('ws');
const logger = require('../utils/logger');
const R = require('./rooms');
const W = require('./wall');
const { verifyInitData, devUser } = require('../play/auth');
const activity = require('../services/activity');

/**
 * Dars xonasining real vaqt aloqasi: /class/ws.
 *  - ustoz darsni ochganda olgan "host" kaliti bilan kiradi;
 *  - o'quvchi Telegram Mini App imzosi bilan (yoki shu imzodan keyin
 *    berilgan kalit bilan brauzerda) kiradi.
 * Video to'g'ridan-to'g'ri ustoz ↔ o'quvchi o'rtasida yuradi (WebRTC),
 * server faqat ularni bir-biriga tanishtiradi va video o'tmaydi.
 */

const PATH = '/class/ws';
const findStudent = async (telegramId) => {
  const { supabase } = require('../config/database');
  const { data, error } = await supabase.from('students').select('id, name, status, telegram_id').eq('telegram_id', telegramId).maybeSingle();
  if (error) throw error;
  return data;
};

// Ixtiyoriy: Render'da TURN_URL, TURN_USERNAME, TURN_CREDENTIAL qo'yilsa,
// qattiq tarmoqlarda ham video ulanadi. Bo'lmasa faqat bepul STUN ishlatiladi.
const iceServers = () => {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (process.env.TURN_URL) {
    list.push({ urls: process.env.TURN_URL.split(',').map((s) => s.trim()), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  return list;
};

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const toRoom = (room, msg, except = null) => {
  for (const p of room.people.values()) for (const s of p.sockets) if (s !== except) send(s, msg);
};
const toPid = (room, pid, msg) => { for (const s of room.people.get(pid)?.sockets || []) send(s, msg); };
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };

// Doska devori: kataklar faqat ustoz va kuzatuvchilarga, o'quvchiga faqat o'z doskasi
const toStaff = (room, msg) => { for (const p of room.people.values()) if (W.isStaff(p.pid)) for (const s of p.sockets) send(s, msg); };
const myWall = (room, pid) => toPid(room, pid, { t: 'mywall', wall: W.studentView(room, pid) });
const wallAll = (room) => {
  toStaff(room, { t: 'wall', wall: W.staffView(room) });
  for (const p of room.people.values()) if (W.isStudent(p.pid)) myWall(room, p.pid);
};
const cellOut = (room, b) => {
  if (!room.wall || !b) return;
  toStaff(room, { t: 'wcell', cell: W.cell(b, room.wall) });
  myWall(room, b.pid);
};
const hostOnly = (ws) => { if (!W.isHost(ws.pid)) fail('Bu faqat ustoz uchun.'); };

const boardMsg = (room) => ({ t: 'board', ...R.board(room) });
const peopleMsg = (room) => ({ t: 'people', list: R.people(room), hostOnline: room.people.has('host') });

// Har ulanishga sekundiga ko'pi bilan ~40 xabar (video ulanishda ko'p xabar bo'ladi)
const limited = (ws) => {
  const t = Date.now();
  if (t - ws.win > 1000) { ws.win = t; ws.count = 0; }
  ws.count += 1;
  return ws.count > 40;
};

const handlers = {
  async auth(ws, m) {
    if (ws.room) return;
    const room = R.get(m.code);
    if (!room) fail("Bu dars topilmadi yoki yopilgan.");
    let who = null;
    let key = null;
    if (m.host) {
      const p = R.checkKey(room, m.host);
      if (!p || p.p !== 'host') fail('Ustoz kaliti eskirgan. Darsni ustoz saytidan qayta oching.');
      who = { pid: 'host', name: room.hostName, role: 'host' };
    } else if (m.watch) {
      const p = R.checkKey(room, m.watch);
      if (!p || !p.p.startsWith('w:')) fail('Kuzatish havolasi eskirgan. Ustoz saytidan qayta oching.');
      who = { pid: p.p, name: p.name, role: 'staff' };
    } else if (m.key) {
      const p = R.checkKey(room, m.key);
      if (!p || !p.p.startsWith('s:')) fail("Havola eskirgan. Darsni Telegram'dan qayta oching.");
      who = { pid: p.p, name: p.name, role: 'student', telegramId: p.t || null };
    } else {
      const user = verifyInitData(m.initData) || devUser(m.dev);
      if (!user) fail("Darsni maktab botidagi tugma orqali oching.");
      const st = await findStudent(user.id);
      const why = R.mayJoin(room, st);
      if (why) fail(why);
      who = { pid: `s:${st.id}`, name: st.name, role: 'student', telegramId: st.telegram_id };
      key = R.studentKey(room, st);
    }
    ws.room = room;
    ws.pid = who.pid;
    ws.tg = who.telegramId || null; // o'quvchining darsdagi faol daqiqalari
    const fresh = !room.people.has(who.pid);
    R.enter(room, who, ws);
    const wall = W.isStaff(who.pid) ? W.staffView(room) : W.studentView(room, who.pid);
    send(ws, { t: 'hello', me: { pid: who.pid, name: who.name, role: who.role }, key, ice: iceServers(), room: R.snapshot(room), wall });
    if (fresh) toRoom(room, peopleMsg(room), ws);
    if (room.wall && W.isStudent(who.pid)) toStaff(room, { t: 'wcell', cell: W.cell(room.wall.boards.get(who.pid), room.wall) });
    if (who.pid === 'host') toRoom(room, { t: 'host', on: true }, ws);
  },

  move(ws, m) {
    const res = R.move(ws.room, ws.pid, m);
    toRoom(ws.room, { ...boardMsg(ws.room), san: res.san });
  },
  undo(ws) { if (R.undo(ws.room, ws.pid)) toRoom(ws.room, boardMsg(ws.room)); },
  fen(ws, m) { R.setFen(ws.room, ws.pid, m.fen); toRoom(ws.room, boardMsg(ws.room)); },
  shapes(ws, m) { R.setShapes(ws.room, ws.pid, m.shapes); toRoom(ws.room, { t: 'shapes', shapes: ws.room.shapes }, ws); },
  turn(ws, m) {
    R.giveTurn(ws.room, ws.pid, m.to);
    toRoom(ws.room, boardMsg(ws.room));
    toRoom(ws.room, peopleMsg(ws.room));
  },

  flags(ws, m) {
    if (R.setFlags(ws.room, ws.pid, m)) toRoom(ws.room, peopleMsg(ws.room));
  },
  // Ustoz o'quvchining qo'lini tushiradi
  lower(ws, m) {
    if (R.lowerHand(ws.room, ws.pid, m.pid)) toRoom(ws.room, peopleMsg(ws.room));
  },

  // ---------- Doska devori ----------
  wstart(ws, m) {
    W.start(ws.room, ws.pid, { fen: m.fen, solution: m.solution, title: m.title });
    wallAll(ws.room);
  },
  wstop(ws) { if (W.stop(ws.room, ws.pid)) wallAll(ws.room); },
  // O'quvchi — faqat o'z doskasida (pid ulanishdan olinadi), ustoz — tanlangan o'quvchinikida
  wmove(ws, m) {
    const b = W.isHost(ws.pid) ? W.hostMove(ws.room, ws.pid, m.pid, m) : W.studentMove(ws.room, ws.pid, m);
    cellOut(ws.room, b);
  },
  wretry(ws, m) { cellOut(ws.room, W.retry(ws.room, ws.pid, W.isHost(ws.pid) ? m.pid : ws.pid)); },
  wmark(ws, m) { cellOut(ws.room, W.mark(ws.room, ws.pid, m.pid, m.status)); },
  wnote(ws, m) { cellOut(ws.room, W.note(ws.room, ws.pid, m.pid, m.text)); },
  wshapes(ws, m) { cellOut(ws.room, W.setShapes(ws.room, ws.pid, m.pid, m.shapes)); },
  // O'quvchining doskasini umumiy doskaga chiqarish (devor yopiladi, hamma birga muhokama qiladi)
  wshow(ws, m) {
    hostOnly(ws);
    const b = ws.room.wall?.boards.get(String(m.pid || ''));
    if (!b) fail("Bu o'quvchining doskasi yo'q.");
    R.setFen(ws.room, ws.pid, b.chess.fen());
    W.stop(ws.room, ws.pid);
    wallAll(ws.room);
    toRoom(ws.room, boardMsg(ws.room));
  },
  // Ustoz o'quvchining mikrofonini o'chirishni so'raydi (o'chirish o'quvchi qurilmasida bo'ladi)
  mute(ws, m) {
    if (ws.pid !== 'host') return;
    toPid(ws.room, String(m.pid || ''), { t: 'mute' });
  },
  chat(ws, m) {
    const msg = R.say(ws.room, ws.pid, m.text);
    if (msg) toRoom(ws.room, { t: 'chat', msg });
  },

  // WebRTC tanishtiruv xabarlari: faqat ustoz ↔ o'quvchi o'rtasida
  sig(ws, m) {
    const to = String(m.to || '');
    if (ws.pid !== 'host' && to !== 'host') return;
    if (!ws.room.people.has(to)) return;
    const data = m.data;
    if (!data || typeof data !== 'object') return;
    toPid(ws.room, to, { t: 'sig', from: ws.pid, data });
  },

  // Darsda o'tirgan o'quvchi har daqiqada bir "tirikman" yuboradi (faol vaqt hisobi uchun)
  ping() {},

  end(ws) {
    if (ws.pid !== 'host') return;
    const room = ws.room;
    toRoom(room, { t: 'closed' });
    R.close(room);
  }
};

const onClose = (ws) => {
  const room = ws.room;
  if (!room || room.closed) return;
  if (R.leave(room, ws.pid, ws)) {
    toRoom(room, peopleMsg(room));
    const b = room.wall?.boards.get(ws.pid);
    if (b) toStaff(room, { t: 'wcell', cell: W.cell(b, room.wall) });
    toRoom(room, boardMsg(room));
    if (ws.pid === 'host') toRoom(room, { t: 'host', on: false });
  }
};

// Xona yopilganda (ustoz saytidan) ulanganlarga xabar berish
const closeRoom = (room) => {
  toRoom(room, { t: 'closed' });
  R.close(room);
};
const announceFile = (room, file) => toRoom(room, { t: 'file', file: R.publicFile(file) });

const attach = (server) => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.win = Date.now();
    ws.count = 0;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', async (raw) => {
      if (limited(ws)) return;
      let m;
      try { m = JSON.parse(raw); } catch (_) { return; }
      const fn = handlers[m?.t];
      if (!fn) return;
      if (ws.tg) activity.touch(ws.tg, 'class');
      if (m.t !== 'auth' && (!ws.room || ws.room.closed)) return send(ws, { t: 'error', code: 'auth', message: 'Avval darsga kiring' });
      try {
        await fn(ws, m);
      } catch (e) {
        if (!e.expose) logger.error(`Dars WS ${m.t}: ${e.message}`);
        send(ws, { t: 'error', code: m.t, message: e.expose ? e.message : 'Xatolik yuz berdi' });
      }
    });
    ws.on('close', () => onClose(ws));
  });

  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30000);
  ping.unref?.();

  // O'yin serveri (/ws) va dars xonasi (/class/ws) bitta portda ishlaydi.
  // Ikkalasi ham "upgrade" so'rovini tinglaydi, shuning uchun so'rovni
  // manzili bo'yicha bitta joydan tarqatamiz: /class/ws — bizga, qolgani — o'yinga.
  const others = server.listeners('upgrade');
  server.removeAllListeners('upgrade');
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === PATH) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
      return;
    }
    for (const fn of others) fn.call(server, req, socket, head);
  });

  return wss;
};

module.exports = { attach, closeRoom, announceFile, handlers, PATH };
