const { WebSocketServer } = require('ws');
const logger = require('../utils/logger');
const R = require('./rooms');
const W = require('./wall');
const S = require('./study');
const B = require('./bet');
const { verifyInitData, devUser } = require('../play/auth');
const activity = require('../services/activity');

/**
 * Dars xonasining real vaqt aloqasi: /class/ws.
 *  - ustoz darsni ochganda olgan "host" kaliti bilan kiradi;
 *  - o'quvchi Telegram Mini App imzosi bilan (yoki shu imzodan keyin
 *    berilgan kalit bilan brauzerda) kiradi.
 * Video to'g'ridan-to'g'ri ustoz ↔ o'quvchi o'rtasida yuradi (WebRTC),
 * server faqat ularni bir-biriga tanishtiradi va video o'tmaydi.
 * Mobil internet bunga yo'l qo'ymasa, ovoz (ovoz.js, 8 KB/s) va kamera (kadr.js, 20 KB/s atrofida) shu ulanishning o'zidan o'tadi.
 */

const PATH = '/class/ws';
const PRESENT_EVERY = 5000; const GONE = 32000; const GONE_HIDDEN = 150000; const SIT = 30 * 60000;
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
  if (room.wall.quiz?.phase === 'review') return wallAll(room); // hamma bitta javobga qarab turibdi
  toStaff(room, { t: 'wcell', cell: W.cell(b, room.wall) });
  myWall(room, b.pid);
};
const hostOnly = (ws) => { if (!W.isHost(ws.pid)) fail('Bu faqat ustoz uchun.'); };

const boardMsg = (room) => ({ t: 'board', ...R.board(room) });
// Doska: yangi yurishlar daraxtga qo'shib yuboriladi. O'quvchiga faqat ko'rsatilgan yurishlar boradi (study.js)
const boardOut = (room, extra = {}) => {
  const add = S.news(room);
  const base = { ...boardMsg(room), ...extra };
  for (const p of room.people.values()) {
    const msg = { ...base, add: W.isStaff(p.pid) ? add.staff : add.students };
    for (const s of p.sockets) send(s, msg);
  }
};
// Bob almashdi yoki tahrirlandi: ochiq bob to'liq yuboriladi
const studyOut = (room) => {
  S.news(room);
  const board = R.board(room);
  const staff = S.view(room, true); const students = S.view(room, false);
  for (const p of room.people.values()) {
    const msg = { t: 'study', study: W.isStaff(p.pid) ? staff : students, board };
    for (const s of p.sockets) send(s, msg);
  }
};
// Darsda yechish: ustozga hamma qatorlar, o'quvchiga faqat "ochiq yoki yopiq"
const betOut = (room) => {
  const staff = B.staffView(room); const students = B.studentView(room);
  for (const p of room.people.values()) for (const s of p.sockets) send(s, { t: 'bet', bet: W.isStaff(p.pid) ? staff : W.isGuest(p.pid) ? null : students });
};
const betRow = (room, pid) => { const row = B.rowView(room, pid); if (row) toStaff(room, { t: 'brow', row }); };
const recOut = (room) => toRoom(room, { t: 'rec', on: !!room.rec });
const peopleMsg = (room) => ({ t: 'people', list: R.people(room), hostOnline: room.people.has('host') });

// Xabarlar chegarasi. Video tanishtiruv (sig) alohida hisoblanadi: to'la guruh birdan ulanganda
// ustozdan sekundiga yuzlab "sig" chiqadi, ular tashlab yuborilsa ba'zi o'quvchilarning videosi ulanmay qolardi.
const LIMITS = { sig: { burst: 3000, rate: 600 }, voice: { burst: 60, rate: 25 }, frame: { burst: 12, rate: 8 }, other: { burst: 120, rate: 40 } };
const limited = (ws, kind) => {
  const { burst, rate } = LIMITS[kind];
  const t = Date.now();
  const b = ws.budget[kind] || (ws.budget[kind] = { left: burst, at: t });
  b.left = Math.min(burst, b.left + ((t - b.at) / 1000) * rate);
  b.at = t;
  if (b.left < 1) return true;
  b.left -= 1;
  return false;
};

// Bitta odam bitta joydan kiradi: yangi ulanish eskisining o'rnini oladi. Aks holda video ikki
// qurilma orasida chalkashadi, telefonda jim uzilgan eski ulanish esa yangisining videosiga xalaqit beradi.
const takeOver = (room, pid, ws) => {
  const p = room.people.get(pid);
  let took = false;
  for (const old of [...(p?.sockets || [])]) {
    if (old === ws) continue;
    p.sockets.delete(old);
    send(old, { t: 'replaced' });
    old.close(4001, 'replaced');
    took = true;
  }
  if (took) { p.cam = false; p.mic = false; } // yangi qurilmada kamera hali yoqilmagan
  return took;
};

// Guruh a'zolari ro'yxatini bazadan yangilash (baza javob bermasa eski ro'yxat qoladi)
const freshMembers = async (room) => {
  if (!room.groupId) return;
  try {
    const g = await require('../services/groups').get(room.groupId);
    if (g) room.memberIds = new Set(g.memberIds.map(String));
  } catch (e) { logger.warn(`Guruh ro'yxati yangilanmadi: ${e.message}`); }
};

// ---------------- Ovozning zaxira yo'li ----------------
// Ustozga: qaysi o'quvchilarga ovoz shu yo'ldan ketishi kerak
const voiceNeed = (room) => toPid(room, 'host', { t: 'vneed', list: [...room.people.values()].filter((p) => p.voice).map((p) => p.pid) });
const FRAME_MAX = 40 * 1024; const FRAME_LAG = 12 * 1024;
const VOICE_MAX = 1200; const VOICE_LAG = 48 * 1024; // orqada qolgan telefonga eski ovoz yig'ilmaydi
const voice = (ws, data) => {
  const room = ws.room; if (!room || room.closed || data.length < 8) return;
  // Ovoz bo'lagi doim 483 bayt. Kamera kadri (JPEG) "LVID" belgisi bilan boshlanadi
  const frame = data.length !== 483 && data.toString('latin1', 0, 4) === 'LVID';
  if (data.length > (frame ? FRAME_MAX : VOICE_MAX) || limited(ws, frame ? 'frame' : 'voice')) return;
  const lag = frame ? FRAME_LAG : VOICE_LAG; // internet sust bo'lsa avval kadr tashlanadi, ovoz emas
  const host = ws.pid === 'host'; if (!host && !room.people.get(ws.pid)?.voice) return;
  const pid = Buffer.from(ws.pid, 'latin1'); if (pid.length > 120) return;
  const out = Buffer.concat([Buffer.from([pid.length]), pid, data]);
  for (const p of host ? [...room.people.values()].filter((x) => x.voice) : [room.people.get('host')]) for (const s of p?.sockets || []) if (s.readyState === 1 && s.bufferedAmount < lag) s.send(out, { binary: true });
};

const guestInfo = (room) => ({ link: R.guestLink(room), on: room.guest.on, ver: room.guest.ver });

const handlers = {
  async auth(ws, m) {
    if (ws.room) return;
    let room = R.get(m.code);
    if (!room && m.host && (room = R.revive(m.host, m.state))) {
      logger.info(`Jonli dars tiklandi: ${room.title}`);
      await freshMembers(room);
      if (m.state?.bet) await B.start(room, m.state.bet).catch((e) => logger.warn(`Darsda yechish tiklanmadi: ${e.message}`));
    }
    if (!room) {
      if (m.key && R.awaitsHost(m.code, m.key)) return send(ws, { t: 'wait', message: 'Server yangilandi. Ustoz darsga qaytishi bilan davom etadi…' });
      fail('Bu dars topilmadi yoki tugagan.');
    }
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
    } else if (m.guest) {
      const g = R.guestJoin(room, m.guest, m.name);
      who = { pid: g.pid, name: g.name, role: 'student' };
      key = g.key;
      logger.info(`Jonli darsga mehmon kirdi: ${room.title}`);
    } else {
      const user = verifyInitData(m.initData) || devUser(m.dev);
      if (!user) fail("Darsni maktab botidagi tugma orqali oching.");
      const st = await findStudent(user.id);
      let why = R.mayJoin(room, st);
      if (why && st && room.groupId && !room.memberIds.has(String(st.id))) {
        // Dars ochilgandan keyin guruhga qo'shilgan bo'lishi mumkin: ro'yxat yangilanadi
        await freshMembers(room);
        why = R.mayJoin(room, st);
      }
      if (why) fail(why);
      who = { pid: `s:${st.id}`, name: st.name, role: 'student', telegramId: st.telegram_id };
      key = R.studentKey(room, st);
    }
    // Tekshiruv paytida aloqa uzilgan yoki dars yopilgan bo'lsa, ro'yxatda "soya" qolmasin
    if (ws.readyState !== 1) return;
    if (room.closed) fail('Bu dars topilmadi yoki tugagan.');
    ws.room = room;
    ws.pid = who.pid;
    ws.tg = who.telegramId || null; // o'quvchining darsdagi faol daqiqalari
    const fresh = !room.people.has(who.pid);
    const took = !who.pid.startsWith('w:') && takeOver(room, who.pid, ws);
    const turn = room.turn;
    R.enter(room, who, ws);
    const wall = W.isStaff(who.pid) ? W.staffView(room) : W.studentView(room, who.pid);
    send(ws, { t: 'hello', me: { pid: who.pid, name: who.name, role: who.role }, key, ice: iceServers(), room: R.snapshot(room, W.isStaff(who.pid)), wall, bet: W.isStaff(who.pid) ? B.staffView(room) : W.isGuest(who.pid) ? null : B.studentView(room), ...(who.pid === 'host' ? { guest: guestInfo(room) } : {}) });
    if (room.bet && W.isStudent(who.pid) && !W.isGuest(who.pid)) B.fill(room).then(() => betRow(room, who.pid)).catch((e) => logger.warn(`Darsda yechish: ${e.message}`));
    if (room.turn !== turn) toRoom(room, boardMsg(room), ws); // uzilib qaytgan o'quvchining navbati tiklandi
    if (fresh || took) toRoom(room, peopleMsg(room), ws);
    if (took && W.isStudent(who.pid)) toPid(room, 'host', { t: 'peer', pid: who.pid }); // ustoz videoni qaytadan ulaydi
    if (room.wall && W.isStudent(who.pid)) toStaff(room, { t: 'wcell', cell: W.cell(room.wall.boards.get(who.pid), room.wall) });
    if (who.pid === 'host') { toRoom(room, { t: 'host', on: true }, ws); voiceNeed(room); }
  },

  move(ws, m) {
    const res = R.move(ws.room, ws.pid, m);
    boardOut(ws.room, { san: res.san });
  },
  undo(ws) { if (R.undo(ws.room, ws.pid)) boardOut(ws.room); },
  fen(ws, m) { R.setFen(ws.room, ws.pid, m.fen); studyOut(ws.room); },
  shapes(ws, m) { R.setShapes(ws.room, ws.pid, m.shapes); toRoom(ws.room, { t: 'shapes', shapes: ws.room.shapes }, ws); },

  // ---------- Studiya: mavzular va yurishlar (hammasi faqat ustoz uchun, study.js tekshiradi) ----------
  goto(ws, m) { if (S.goto(ws.room, ws.pid, m)) studyOut(ws.room); else boardOut(ws.room); },
  chadd(ws, m) { S.add(ws.room, ws.pid, m.chapter); studyOut(ws.room); },
  chedit(ws, m) { S.edit(ws.room, ws.pid, m); studyOut(ws.room); },
  chdel(ws, m) { S.remove(ws.room, ws.pid, m.id); studyOut(ws.room); },
  chorder(ws, m) { if (S.order(ws.room, ws.pid, m.id, m.dir)) studyOut(ws.room); },
  stname(ws, m) { S.rename(ws.room, ws.pid, m.title); studyOut(ws.room); },
  position(ws, m) { S.setPosition(ws.room, ws.pid, m.fen); studyOut(ws.room); },
  reveal(ws, m) { S.reveal(ws.room, ws.pid, m.on); studyOut(ws.room); },
  ndel(ws, m) { S.removeNode(ws.room, ws.pid, m.node); studyOut(ws.room); },
  nup(ws, m) { S.promote(ws.room, ws.pid, m.node); studyOut(ws.room); },
  nnote(ws, m) { S.annotate(ws.room, ws.pid, m); studyOut(ws.room); },
  turn(ws, m) {
    R.giveTurn(ws.room, ws.pid, m.to);
    toRoom(ws.room, boardMsg(ws.room));
    toRoom(ws.room, peopleMsg(ws.room));
  },

  flags(ws, m) {
    if (R.setFlags(ws.room, ws.pid, m)) toRoom(ws.room, peopleMsg(ws.room));
  },
  // Mehmon havolasi: yangilash (fresh), o'chirish yoki yoqish (on)
  guest(ws, m) {
    hostOnly(ws);
    R.setGuest(ws.room, { on: m.on, fresh: m.fresh === true });
    send(ws, { t: 'guest', guest: guestInfo(ws.room) });
  },
  kick(ws, m) {
    const p = R.kick(ws.room, ws.pid, String(m.pid || ''));
    for (const s of [...(p?.sockets || [])]) { send(s, { t: 'kicked' }); s.close(4002, 'kicked'); onClose(s); }
  },
  // Ustoz o'quvchining qo'lini tushiradi
  lower(ws, m) {
    if (R.lowerHand(ws.room, ws.pid, m.pid)) toRoom(ws.room, peopleMsg(ws.room));
  },

  saved(ws) { hostOnly(ws); ws.room.study.dirty = false; studyOut(ws.room); }, // brauzerda yoki faylda saqlandi

  // ---------- Doska devori ----------
  wstart(ws, m) {
    // chapter: ochiq bobning topshirig'i hamma o'quvchiga beriladi (javobi serverdan olinadi)
    const ch = m.chapter ? ws.room.study.cur : null;
    W.start(ws.room, ws.pid, ch
      ? { fen: ch.root.fen, solution: (ch.answer?.moves || []).join(' '), title: ch.title, task: ch.task, solo: ch.solo, orientation: ch.orientation, also: ch.answer?.also,
        quiz: m.quiz ? { ask: S.askOf(ch), choices: ch.choices, squares: ch.answer?.squares, keys: ch.answer?.keys, say: ch.answer?.text } : null }
      : { fen: m.fen, solution: m.solution, title: m.title, task: m.task,
        quiz: m.quiz && typeof m.quiz === 'object' ? { ask: m.quiz.ask, choices: [].concat(m.quiz.choices || []), squares: [].concat(m.quiz.squares || []), keys: [].concat(m.quiz.keys || []), say: m.quiz.say } : null });
    wallAll(ws.room);
  },
  // Hammaga bitta savol: o'quvchi javobini yuboradi, ustoz javoblarni xatosidan boshlab ko'rsatadi
  wans(ws, m) { cellOut(ws.room, W.answer(ws.room, ws.pid, m)); },
  wreview(ws, m) { W.review(ws.room, ws.pid, m.on !== false); wallAll(ws.room); },
  wlook(ws, m) { if (W.look(ws.room, ws.pid, m)) wallAll(ws.room); },
  wright(ws, m) { W.showAnswer(ws.room, ws.pid, m.on); wallAll(ws.room); },
  wnames(ws, m) { W.showNames(ws.room, ws.pid, m.on); wallAll(ws.room); },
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
    studyOut(ws.room);
  },
  // ---------- Darsda yechish ----------
  bstop(ws) { hostOnly(ws); if (B.stop(ws.room)) betOut(ws.room); },
  bcur(ws, m) { if (W.isStudent(ws.pid) && B.look(ws.room, ws.pid, m)) betRow(ws.room, ws.pid); },
  // Dars yozuvi boshlandi yoki to'xtadi: hammaning ekranida belgi turadi
  rec(ws, m) {
    hostOnly(ws);
    if (ws.room.prep && m.on) fail("Tayyorgarlik yozib olinmaydi.");
    ws.room.rec = m.on ? { id: String(m.id || ''), at: Date.now() } : null;
    recOut(ws.room);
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

  // Sahifa vaqti-vaqti bilan "tirikman" yuboradi: faol vaqt hisobi, xona yopilib qolmasligi va
  // telefon jim uzilishni o'zi sezishi uchun (javob kelmasa qayta ulanadi)
  // h: oyna yashirin (kompyuterda boshqa oynaga o'tilgan): brauzer taymerni sekinlashtiradi, shunga ko'proq kutamiz
  ping(ws, m) { ws.room.touched = Date.now(); ws.hiddenTab = !!m.h; send(ws, { t: 'pong' }); },
  // To'g'ridan-to'g'ri ulanmagan o'quvchi ovozni zaxira yo'ldan so'raydi (yoki ulangach, bekor qiladi)
  voice(ws, m) { const p = ws.room.people.get(ws.pid); if (!p || !W.isStudent(ws.pid) || !!p.voice === !!m.on) return; p.voice = !!m.on; voiceNeed(ws.room); },
  // Sahifa yopilyapti yoki telefon yig'ib qo'yildi: darrov ro'yxatdan chiqadi
  bye(ws) { ws.close(1000, 'bye'); onClose(ws); },

  end(ws) {
    if (ws.pid !== 'host') return;
    R.close(ws.room);
  }
};

const onClose = (ws) => {
  const room = ws.room;
  if (!room || room.closed) return;
  ws.room = null; // ikkinchi marta chaqirilsa, qayta kirgan o'quvchini chiqarib yubormasin
  if (R.leave(room, ws.pid, ws)) {
    toRoom(room, peopleMsg(room)); voiceNeed(room);
    const b = room.wall?.boards.get(ws.pid);
    if (b) toStaff(room, { t: 'wcell', cell: W.cell(b, room.wall) });
    toRoom(room, boardMsg(room));
    betRow(room, ws.pid);
    if (ws.pid === 'host') { toRoom(room, { t: 'host', on: false }); if (room.rec) { room.rec = null; recOut(room); } } // sahifa yopilsa yozuv ham to'xtaydi
  }
};

// Xona yopilganda (ustoz saytidan) ulanganlarga xabar berish
R.hooks.onClose = (room, why) => toRoom(room, { t: 'closed', why });
const closeRoom = (room) => R.close(room);
const announceFile = (room, file) => toRoom(room, { t: 'file', file: R.publicFile(file) });

const attach = (server) => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.budget = {};
    ws.warned = 0;
    ws.on('pong', () => { ws.alive = true; });
    ws.seen = Date.now();
    ws.on('message', async (raw, isBinary) => {
      ws.seen = Date.now();
      if (isBinary) return voice(ws, raw);
      let m;
      try { m = JSON.parse(raw); } catch (_) { return; }
      const fn = Object.hasOwn(handlers, String(m?.t)) ? handlers[m.t] : null;
      if (!fn) return;
      if (limited(ws, m.t === 'sig' ? 'sig' : 'other')) {
        // Jim tashlab yuborilmaydi: aytiladi va doska serverdagi holatga qaytadi
        if (Date.now() - ws.warned > 1000 && ws.room) {
          ws.warned = Date.now();
          send(ws, { t: 'error', code: 'limit', message: "Juda tez bosyapsiz, bir soniya kuting." });
          send(ws, boardMsg(ws.room));
        }
        return;
      }
      if (ws.tg) activity.touch(ws.tg, 'class');
      if (m.t !== 'auth' && (!ws.room || ws.room.closed)) return m.t === 'ping' ? undefined : send(ws, { t: 'error', code: 'auth', message: 'Avval darsga kiring' });
      try {
        await fn(ws, m);
      } catch (e) {
        if (!e.expose) logger.error(`Dars WS ${m.t}: ${e.message}`);
        // retry: bu vaqtinchalik xato (masalan, baza javob bermadi), sahifa o'zi qayta urinadi
        send(ws, { t: 'error', code: m.t, message: e.expose ? e.message : 'Xatolik yuz berdi', ...(e.expose ? {} : { retry: true }) });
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

  // Sahifa har 12 soniyada "tirikman" deydi. Telefon yopilgan yoki uzilgan o'quvchi ro'yxatda osilib qolmasin.
  // Shu yerda jonli darsda o'tirgan daqiqalar ham sanaladi: 30 daqiqadan keyin dars tangasi o'zi tushadi
  const present = setInterval(() => {
    const t = Date.now();
    for (const ws of wss.clients) {
      if (ws.room && t - ws.seen > (ws.hiddenTab ? GONE_HIDDEN : GONE)) { ws.terminate(); continue; }
      const room = ws.room; if (!room?.groupId || room.prep || !W.isStudent(ws.pid) || W.isGuest(ws.pid) || !room.people.has('host')) continue;
      room.sat = room.sat || new Map(); const ms = (room.sat.get(ws.pid) || 0) + PRESENT_EVERY; room.sat.set(ws.pid, ms);
      if (ms >= SIT && ms - PRESENT_EVERY < SIT) require('../services/tanga').lesson(ws.pid.slice(2), { id: room.groupId, name: room.groupName || 'Jonli dars' }).then((n) => { if (n) send(ws, { t: 'coin', n }); });
    }
  }, PRESENT_EVERY);
  present.unref?.();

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

module.exports = { attach, closeRoom, announceFile, studyOut, betOut, betRow, handlers, PATH };
