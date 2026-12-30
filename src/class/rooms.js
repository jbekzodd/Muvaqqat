const crypto = require('crypto');
const W = require('./wall');
const S = require('./study');
const F = require('./fen');

/**
 * Onlayn dars xonasi: doska, navbat, fayllar va chat holati.
 * Hammasi server xotirasida turadi (bazaga hech narsa yozilmaydi).
 * Dars yopilganda yoki 3 soat harakatsiz qolganda xona va fayllar o'chadi.
 *
 * Ishtirokchi "pid" bilan tanilad:
 *   'host'       — darsni ochgan ustoz
 *   's:<id>'     — o'quvchi (students jadvalidagi id)
 *   's:m-<...>'  — mehmon: ustoz bergan havola orqali ismini yozib kirgan odam (bazada yo'q)
 *   'w:<id>'     — ega/xodim, darsni kuzatadi (doska devorini ko'radi, o'zgartirmaydi)
 */

const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const IDLE_MS = 3 * 60 * 60 * 1000;
const KEY_TTL = 6 * 60 * 60 * 1000;
const MAX_ROOMS = 20;
const FILE_MAX = 5 * 1024 * 1024;         // bitta fayl: 5 MB
const ROOM_FILES_MAX = 25 * 1024 * 1024;  // bitta xonada: 25 MB
const ALL_FILES_MAX = 60 * 1024 * 1024;   // hamma xonalarda: 60 MB (bepul serverning xotirasi kichik)
const MAX_FILES = 15;
const CHAT_KEEP = 100;
const AWAY_MS = 3 * 60 * 1000;           // aloqasi uzilgan o'quvchining navbati va qo'li shuncha vaqt saqlanadi

// Ruxsat etilgan fayllar. HTML va SVG yo'q: ular sahifada kod ishlatishi mumkin.
const FILE_TYPES = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pgn: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

const rooms = new Map(); // code -> room

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const now = () => Date.now();

// ---------------- Kalitlar (imzo bilan, bazasiz) ----------------
const sign = (payload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(`class.${body}`).digest('base64url');
  return `${body}.${mac}`;
};
const verify = (key) => {
  if (typeof key !== 'string' || key.length > 1200) return null;
  const [body, mac] = key.split('.');
  if (!body || !mac) return null;
  const good = crypto.createHmac('sha256', SECRET).update(`class.${body}`).digest('base64url');
  if (good.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(mac))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > now() ? p : null;
  } catch (_) { return null; }
};
// Ustoz kalitida darsning o'zi ham yozilgan: server dars o'rtasida qayta yonsa, xona shu kalitdan tiklanadi (revive)
const hostKey = (room) => sign({
  c: room.code, p: 'host', n: room.nonce, exp: now() + KEY_TTL,
  r: { t: room.title, h: room.hostId, hn: room.hostName, g: room.groupId, gn: room.groupName, ...(room.prep ? { pr: 1 } : {}) }
});
const studentKey = (room, student) => sign({ c: room.code, p: `s:${student.id}`, name: student.name, t: student.telegram_id || null, n: room.nonce, exp: now() + KEY_TTL });
const watchKey = (room, staff) => sign({ c: room.code, p: `w:${staff.id}`, name: staff.name, n: room.nonce, exp: now() + KEY_TTL });

// ---------------- Mehmon havolasi ----------------
// Ustoz havolani istagan odamiga tashlaydi: /class/?r=KOD&m=BELGI. Belgi shu darsga bog'langan, dars tugasa ishlamaydi.
// Ustoz havolani yangilasa (ver) yoki o'chirsa (on), eski havoladan yangi odam kira olmaydi.
const GUESTS_MAX = 15;
const guestToken = (room) => crypto.createHmac('sha256', SECRET).update(`mehmon.${room.code}.${room.nonce}.${room.guest.ver}`).digest('base64url').slice(0, 16);
const guestLink = (room) => (room.prep || !room.guest.on ? null : `/class/?r=${room.code}&m=${guestToken(room)}`);
const guestName = (name) => String(name || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 28);
const guestJoin = (room, token, rawName) => {
  if (room.prep) fail('Bu dars hali boshlanmagan.');
  const good = guestToken(room);
  if (!room.guest.on || typeof token !== 'string' || token.length !== good.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(token.replace(/[^\w-]/g, '_')))) fail("Bu havola endi ishlamaydi. Ustozdan yangi havola so'rang.");
  const name = guestName(rawName);
  if (name.length < 2) fail('Ismingizni yozing.');
  if ([...room.people.keys()].filter(W.isGuest).length >= GUESTS_MAX) fail("Darsda mehmonlar soni to'lgan.");
  const pid = `s:m-${crypto.randomBytes(6).toString('hex')}`; const shown = `${name} (mehmon)`;
  return { pid, name: shown, key: sign({ c: room.code, p: pid, name: shown, n: room.nonce, exp: now() + KEY_TTL }) };
};
const setGuest = (room, { on, fresh } = {}) => {
  if (fresh) { room.guest.ver += 1; room.guest.on = true; }
  if (typeof on === 'boolean') room.guest.on = on;
};
// Ustoz mehmonni darsdan chiqaradi: shu kalit bilan qaytib kira olmaydi
const kick = (room, pid, target) => {
  if (pid !== 'host') fail('Bu faqat ustoz uchun.');
  if (!W.isGuest(target)) fail('Faqat mehmonni chiqarish mumkin.');
  room.kicked.add(target);
  return room.people.get(target) || null;
};
// Kalit faqat shu xona uchun va xona qayta ochilsa eskiradi
const checkKey = (room, key) => {
  const p = verify(key);
  return p && p.c === room.code && p.n === room.nonce && !room.kicked.has(p.p) ? p : null;
};

// ---------------- Xona ----------------
const newCode = () => {
  for (let i = 0; i < 20; i++) {
    const c = String(crypto.randomInt(100000, 1000000));
    if (!rooms.has(c)) return c;
  }
  return crypto.randomBytes(4).toString('hex');
};

const filesTotal = () => [...rooms.values()].reduce((s, r) => s + r.filesSize, 0);

// prep: darsga tayyorgarlik xonasi. Taklif yuborilmaydi, o'quvchi kira olmaydi va ochiq darsni yopib qo'ymaydi
const create = ({ staff, title, group = null, code = null, nonce = null, prep = false }) => {
  sweep();
  const mine = [...rooms.values()].filter((r) => r.hostId === staff.id && r.prep === !!prep);
  for (const r of mine) close(r, 'new'); // bitta ustozda bitta faol dars (va bitta tayyorgarlik)
  if (rooms.size >= MAX_ROOMS) fail("Hozir juda ko'p dars ochiq. Birozdan keyin urinib ko'ring.", 429);
  const room = {
    code: code || newCode(),
    nonce: nonce || crypto.randomBytes(6).toString('hex'),
    title: String(title || '').trim().slice(0, 60) || 'Jonli dars',
    hostId: staff.id,
    hostName: staff.name,
    groupId: group?.id || null,
    groupName: group?.name || null,
    memberIds: group ? new Set((group.memberIds || []).map(String)) : null,
    createdAt: now(),
    touched: now(),
    prep: !!prep,
    study: S.create(), // doska: mavzular va yurishlar daraxti (study.js)
    turn: 'host',
    people: new Map(), // pid -> { pid, name, role, sockets: Set, hand, cam, mic, telegramId }
    away: new Map(),   // pid -> { hand, turn, at }: aloqasi uzilgan o'quvchining holati
    guest: { on: true, ver: 0 }, // mehmon havolasi
    kicked: new Set(),           // ustoz chiqargan mehmonlar
    files: [],
    filesSize: 0,
    chat: [],
    wall: null,      // doska devori: joriy vazifa (wall.js)
    rec: null,       // dars yozib olinyaptimi: { id, at } (yozuv.js)
    bet: null,       // darsda yechish: kitob betlari, har kim o'z tezligida (bet.js)
    wallTasks: [],   // tugagan vazifalar va ularning voqealari
    closed: false,
    // Doskaning joriy holati har doim daraxtdagi ochiq nuqtadan olinadi
    get chess() { return F.load(this.study.node.fen); },
    get history() { return S.pathOf(this.study.node).slice(1).map((n) => ({ san: n.san, by: n.by || 'host' })); },
    get lastMove() { const u = this.study.node.uci; return u ? [u.slice(0, 2), u.slice(2, 4)] : null; },
    get shapes() { return S.shapesOf(this.study.node); }
  };
  rooms.set(room.code, room);
  return room;
};

const get = (code) => {
  const r = rooms.get(String(code || ''));
  return r && !r.closed ? r : null;
};

const byHost = (staffId) => [...rooms.values()].filter((r) => !r.closed && r.hostId === staffId);

// Yopilgan darslar: eski kalit bilan qayta "tiklanib" qolmasin
const ended = new Set();
// Xona qanday yopilishidan qat'i nazar darsdagilarga xabar boradi (ws.js shu yerga ulanadi)
const hooks = { onClose: null };

const close = (room, why = 'end') => {
  if (room.closed) return;
  try { hooks.onClose?.(room, why); } catch (_) { /* xabar ketmasa ham xona yopiladi */ }
  room.closed = true;
  ended.add(room.nonce);
  if (ended.size > 500) ended.delete(ended.values().next().value);
  room.files = [];
  room.filesSize = 0;
  rooms.delete(room.code);
};

const sweep = () => {
  for (const r of [...rooms.values()]) if (now() - r.touched > IDLE_MS) close(r, 'idle');
};

// Server qayta yonganda (yangilanish yoki uyg'onish) xotiradagi xonalar yo'qoladi.
// Ustozning imzolangan kaliti hali kuchda bo'lsa, dars o'sha kod bilan tiklanadi:
// o'quvchilarning kalitlari ham ishlayveradi. Tugatilgan dars tiklanmaydi.
const revive = (key, state = {}) => {
  const p = verify(key);
  if (!p || p.p !== 'host' || !p.r || !p.n || ended.has(p.n) || rooms.has(p.c)) return null;
  const { t, h, hn, g, gn, pr } = p.r;
  if ([...rooms.values()].some((r) => r.hostId === h && r.prep === !!pr)) return null; // ustoz boshqa dars ochib bo'lgan
  const room = create({ staff: { id: h, name: hn }, title: t, group: g ? { id: g, name: gn, memberIds: [] } : null, code: p.c, nonce: p.n, prep: !!pr });
  if (state?.guest) { room.guest.on = state.guest.on !== false; room.guest.ver = Math.max(0, Math.min(1e6, Number(state.guest.ver) || 0)); }
  try { if (state?.fen) setFen(room, 'host', String(state.fen).slice(0, 100)); } catch (_) { /* doska boshidan */ }
  return room;
};
// Kalit haqiqiy, lekin xona yo'q: server yangilangan, ustoz qaytishi kutiladi
const awaitsHost = (code, key) => {
  const p = verify(key);
  return !!p && p.c === String(code || '') && !ended.has(p.n);
};

// O'quvchi shu darsga kira oladimi
const mayJoin = (room, student) => {
  if (room.prep) return "Bu dars hali boshlanmagan.";
  if (!student) return "Siz maktab o'quvchilari ro'yxatida topilmadingiz.";
  if (student.status && student.status !== 'approved') return "Ustoz sizni hali tasdiqlamagan.";
  if (room.memberIds && !room.memberIds.has(String(student.id))) return `Bu dars ${room.groupName || 'boshqa'} guruh uchun.`;
  return null;
};

// ---------------- Ishtirokchilar ----------------
const enter = (room, { pid, name, role, telegramId = null }, socket) => {
  let p = room.people.get(pid);
  if (!p) {
    p = { pid, name: String(name || "O'quvchi").slice(0, 40), role, sockets: new Set(), hand: false, cam: false, mic: false, telegramId };
    room.people.set(pid, p);
    // Aloqasi uzilib qaytgan o'quvchi: qo'li va navbati o'z joyida
    const a = room.away.get(pid);
    room.away.delete(pid);
    if (a && now() - a.at < AWAY_MS) {
      p.hand = a.hand;
      if (a.turn && room.turn === 'host') room.turn = pid;
    }
  }
  p.sockets.add(socket);
  W.ensureBoard(room, p);
  room.touched = now();
  return p;
};

// Oxirgi ulanishi yopilsa ishtirokchi chiqib ketgan hisoblanadi
const leave = (room, pid, socket) => {
  const p = room.people.get(pid);
  if (!p) return false;
  p.sockets.delete(socket);
  if (p.sockets.size) return false;
  room.people.delete(pid);
  W.offline(room, pid);
  if (W.isStudent(pid)) room.away.set(pid, { hand: p.hand, turn: room.turn === pid, at: now() });
  if (room.turn === pid) room.turn = 'host';
  return true;
};

const people = (room) => [...room.people.values()].map(({ pid, name, role, hand, cam, mic }) => ({ pid, name, role, hand, cam, mic }));

// ---------------- Doska ----------------
const isHost = (pid) => pid === 'host';
const canMove = (room, pid) => isHost(pid) || room.turn === pid;

const board = (room) => ({
  fen: room.study.node.fen,
  ch: room.study.cur.id,
  node: room.study.node.id,
  lastMove: room.lastMove,
  history: room.history.slice(-200),
  turn: room.turn,
  shapes: room.shapes
});

const move = (room, pid, m) => {
  if (!canMove(room, pid)) fail('Hozir sizning navbatingiz emas.');
  const sq = /^[a-h][1-8]$/;
  if (!sq.test(m?.from) || !sq.test(m?.to)) fail("Yurish noto'g'ri.");
  const promotion = ['q', 'r', 'b', 'n'].includes(m.promotion) ? m.promotion : undefined;
  const res = S.move(room, pid, { from: m.from, to: m.to, promotion });
  if (!res) fail("Bu yurish qoidaga to'g'ri kelmaydi.");
  room.touched = now();
  return res;
};

const undo = (room, pid) => {
  if (!isHost(pid)) fail('Faqat ustoz orqaga qaytara oladi.');
  if (!S.back(room)) return false;
  room.touched = now();
  return true;
};

const setFen = (room, pid, fen) => {
  if (!isHost(pid)) fail("Faqat ustoz holatni o'zgartira oladi.");
  S.freeBoard(room, fen); // tayyor boblar joyida qoladi
  room.touched = now();
};

// Strelka va belgilar: ustoz har doim, o'quvchi faqat navbati kelganda ("katakni belgilang" mashqlari uchun)
const setShapes = (room, pid, shapes) => {
  if (!canMove(room, pid)) fail('Faqat ustoz chiza oladi.');
  S.setShapes(room, pid, shapes);
};

// "Qani Ali, nima yuramiz?" — doskani o'quvchiga berish yoki qaytarib olish
const giveTurn = (room, pid, to) => {
  if (!isHost(pid)) fail('Navbatni faqat ustoz beradi.');
  for (const a of room.away.values()) a.turn = false; // ustoz o'zi qaror qildi, eski navbat qaytmaydi
  if (!to || to === 'host') { room.turn = 'host'; return; }
  if (!room.people.has(to) || !W.isStudent(to)) fail("Bu o'quvchi hozir darsda emas.");
  room.turn = to;
  const p = room.people.get(to);
  p.hand = false;
};

// ---------------- Holat belgilari ----------------
const setFlags = (room, pid, f) => {
  const p = room.people.get(pid);
  if (!p) return null;
  if (typeof f.hand === 'boolean' && W.isStudent(pid) && p.hand !== f.hand) { p.hand = f.hand; W.handEvent(room, pid, f.hand); }
  if (typeof f.cam === 'boolean') p.cam = f.cam;
  if (typeof f.mic === 'boolean') p.mic = f.mic;
  return p;
};

// Ustoz o'quvchining qo'lini tushiradi
const lowerHand = (room, pid, target) => {
  if (!isHost(pid)) fail("Qo'lni faqat ustoz tushiradi.");
  const p = room.people.get(String(target || ''));
  if (!p || !p.hand) return null;
  p.hand = false;
  W.handEvent(room, p.pid, false);
  return p;
};

// O'quvchi ilovasi uchun: shu o'quvchi kira oladigan ochiq guruh darslari.
// Guruhsiz dars (masalan, yakka dars) hammaga ko'rsatilmaydi, unga kod bilan kiriladi.
const openFor = (student) => [...rooms.values()]
  .filter((r) => !r.closed && r.memberIds && mayJoin(r, student) === null)
  .map((r) => ({ code: r.code, title: r.title, hostName: r.hostName }));

// ---------------- Chat ----------------
const say = (room, pid, text) => {
  const p = room.people.get(pid);
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!p || !t) return null;
  const msg = { id: crypto.randomBytes(4).toString('hex'), pid, name: p.name, text: t, at: now() };
  room.chat.push(msg);
  if (room.chat.length > CHAT_KEEP) room.chat.shift();
  room.touched = now();
  return msg;
};

// ---------------- Fayllar ----------------
const extOf = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1];
const cleanName = (name) => String(name || 'fayl').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 80) || 'fayl';

const addFile = (room, pid, { name, buf }) => {
  if (!isHost(pid)) fail('Fayl faqat ustoz yuklaydi.');
  const ext = extOf(name);
  if (!FILE_TYPES[ext]) fail("Bu turdagi faylni yuklab bo'lmaydi. PDF, rasm, PGN, Word, PowerPoint yoki Excel yuklang.");
  if (!buf?.length) fail("Fayl bo'sh.");
  if (buf.length > FILE_MAX) fail('Fayl 5 MB dan katta.', 413);
  if (room.files.length >= MAX_FILES) fail('Bu darsda fayllar soni chegarasiga yetdi (15 ta).', 413);
  if (room.filesSize + buf.length > ROOM_FILES_MAX) fail("Bu darsdagi fayllar hajmi 25 MB dan oshib ketadi.", 413);
  if (filesTotal() + buf.length > ALL_FILES_MAX) fail("Server xotirasi to'lgan. Eski darslarni yoping yoki keyinroq urinib ko'ring.", 507);
  const file = { id: crypto.randomBytes(6).toString('hex'), name: cleanName(name), ext, type: FILE_TYPES[ext], size: buf.length, buf, at: now() };
  room.files.push(file);
  room.filesSize += buf.length;
  room.touched = now();
  return file;
};

const publicFile = ({ id, name, ext, size, at }) => ({ id, name, ext, size, at });

const snapshot = (room, staff = false) => ({
  code: room.code,
  title: room.title,
  hostName: room.hostName,
  groupName: room.groupName,
  prep: room.prep,
  study: S.view(room, staff),
  board: board(room),
  people: people(room),
  files: room.files.map(publicFile),
  chat: room.chat.slice(-50),
  hostOnline: room.people.has('host'),
  rec: !!room.rec
});

const summary = (room) => ({
  code: room.code,
  title: room.title,
  groupId: room.groupId,
  groupName: room.groupName,
  createdAt: new Date(room.createdAt).toISOString(),
  students: [...room.people.keys()].filter(W.isStudent).length,
  wall: !!room.wall,
  prep: room.prep,
  study: room.study.title,
  files: room.files.length
});

setInterval(sweep, 10 * 60 * 1000).unref?.();

module.exports = {
  create, get, byHost, close, sweep, revive, awaitsHost, hooks, openFor, mayJoin, enter, leave, people,
  canMove, board, move, undo, setFen, setShapes, giveTurn, setFlags, lowerHand, say,
  addFile, publicFile, snapshot, summary,
  hostKey, studentKey, watchKey, checkKey, verify,
  guestLink, guestJoin, setGuest, kick,
  FILE_TYPES, FILE_MAX,
  _rooms: rooms
};
