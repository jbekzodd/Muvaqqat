const crypto = require('crypto');
const F = require('./fen');

/**
 * "Doska devori": ustoz vazifa (pozitsiya) beradi, har bir o'quvchi uni
 * o'z doskasida yechadi, ustoz hammaning doskasini bir ekranda ko'radi.
 *
 * Hammasi server xotirasida. Har bir harakat (yurish, qayta urinish, baho,
 * izoh, qo'l ko'tarish) voqea sifatida `task.events` ga yoziladi: keyinchalik
 * (3-bosqich) dars yozuvini o'quvchiga qaytarish uchun shu ro'yxat ishlatiladi.
 *
 * Ruxsat:
 *   'host'   — vazifa beradi/tugatadi, istalgan o'quvchi doskasiga kirib yuradi,
 *              strelka chizadi, izoh yozadi, baho qo'yadi;
 *   'w:<id>' — ega/xodim (kuzatuvchi): faqat ko'radi;
 *   's:<id>' — o'quvchi: faqat o'z doskasida yuradi va qayta urinadi.
 */

const EVENTS_MAX = 4000;    // bitta vazifadagi voqealar
const TASKS_KEEP = 30;      // bitta darsda saqlanadigan tugagan vazifalar
const MOVES_KEEP = 120;     // bitta doskadagi yurishlar
const SOLUTION_MAX = 20;
const MARKS = ['correct', 'wrong', 'thinking'];
const BRUSHES = ['green', 'red', 'blue', 'yellow'];
const SQ = /^[a-h][1-8]$/;

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const now = () => Date.now();

const isHost = (pid) => pid === 'host';
const isStudent = (pid) => typeof pid === 'string' && pid.startsWith('s:');
const isStaff = (pid) => isHost(pid) || (typeof pid === 'string' && pid.startsWith('w:'));

const uciOf = (m) => m.from + m.to + (m.promotion || '');

// "Qxf7+ Kd8 Qf8#" yoki "e2e4 e7e5" — pozitsiyadan o'ynab tekshiriladi
const parseSolution = (fen, text, solo = false) => {
  const parts = String(text || '').replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return [];
  if (parts.length > SOLUTION_MAX) fail(`Yechim juda uzun (ko'pi bilan ${SOLUTION_MAX} yurish).`);
  let at = fen;
  return parts.map((p) => {
    let m = null;
    const u = p.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
    if (u) m = { from: u[1].toLowerCase(), to: u[2].toLowerCase(), promotion: u[3]?.toLowerCase() };
    else { try { m = F.load(at).move(p); } catch (_) { m = null; } }
    const r = m && F.step(at, m, solo);
    if (!r) fail(`Yechimdagi "${p}" yurishi bu pozitsiyada mumkin emas.`);
    at = r.fen;
    return uciOf(r.res);
  });
};

const ev = (room, e) => {
  const task = room.wall;
  if (!task) return;
  task.events.push({ at: now(), ...e });
  if (task.events.length > EVENTS_MAX) task.events.splice(0, task.events.length - EVENTS_MAX);
};

// ---------------- Vazifa ----------------
const newBoard = (task, person) => ({
  pid: person.pid,
  name: person.name,
  chess: F.load(task.fen),
  solo: task.solo,
  lastMove: null,
  moves: [],
  step: 0,           // yechimning nechanchi yurishigacha yetdi
  status: 'thinking',
  tries: 0,          // xato urinishlar soni
  note: '',
  shapes: [],
  online: true,
  at: now()
});

const ensureBoard = (room, person) => {
  const task = room.wall;
  if (!task || !person || !isStudent(person.pid)) return null;
  let b = task.boards.get(person.pid);
  if (!b) {
    b = newBoard(task, person);
    task.boards.set(person.pid, b);
    ev(room, { pid: person.pid, type: 'join' });
  }
  b.online = true;
  b.name = person.name;
  return b;
};

const archive = (room) => {
  const task = room.wall;
  if (!task) return;
  task.endedAt = now();
  room.wallTasks = room.wallTasks || [];
  room.wallTasks.push(task);
  if (room.wallTasks.length > TASKS_KEEP) room.wallTasks.shift();
  room.wall = null;
};

const start = (room, pid, { fen, solution, title, solo = false, orientation = null } = {}) => {
  if (!isHost(pid)) fail('Vazifani faqat ustoz beradi.');
  const c = F.load(F.checkFen(String(fen || '').trim() || room.study.node.fen));
  if (F.over(c)) fail("Bu pozitsiyada yurish yo'q, shuning uchun uni hammaga vazifa qilib bo'lmaydi.");
  const sol = parseSolution(c.fen(), solution, solo);
  if (room.wall) archive(room);
  room.wall = {
    id: crypto.randomBytes(4).toString('hex'),
    title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Vazifa',
    fen: c.fen(),
    color: c.turn() === 'w' ? 'white' : 'black',
    orientation: orientation || (c.turn() === 'w' ? 'white' : 'black'),
    solo: !!solo,
    solution: sol,
    startedAt: now(),
    endedAt: null,
    boards: new Map(),
    events: []
  };
  ev(room, { pid, type: 'start', fen: c.fen(), solution: sol });
  for (const p of room.people.values()) ensureBoard(room, p);
  room.touched = now();
  return room.wall;
};

const stop = (room, pid) => {
  if (!isHost(pid)) fail('Vazifani faqat ustoz tugatadi.');
  if (!room.wall) return false;
  ev(room, { pid, type: 'stop' });
  archive(room);
  room.touched = now();
  return true;
};

const boardOf = (room, pid) => {
  if (!room.wall) fail("Hozir vazifa yo'q.");
  const b = room.wall.boards.get(String(pid || ''));
  if (!b) fail("Bu o'quvchining doskasi yo'q.");
  return b;
};

const play = (b, m) => {
  if (!SQ.test(m?.from) || !SQ.test(m?.to)) fail("Yurish noto'g'ri.");
  const promotion = ['q', 'r', 'b', 'n'].includes(m.promotion) ? m.promotion : undefined;
  const r = F.step(b.chess.fen(), { from: m.from, to: m.to, promotion }, b.solo);
  if (!r) fail("Bu yurish qoidaga to'g'ri kelmaydi.");
  b.chess = F.load(r.fen);
  return r.res;
};
const remember = (b, res, by) => {
  b.lastMove = [res.from, res.to];
  b.moves.push({ san: res.san, uci: uciOf(res), by });
  if (b.moves.length > MOVES_KEEP) b.moves.shift();
  b.shapes = [];
  b.at = now();
};

// Yechimdagi yurish mat bo'lsa, boshqa mat qiluvchi yurish ham to'g'ri hisoblanadi
const matches = (b, res, expected) => {
  if (uciOf(res) === expected) return true;
  if (!b.chess.isCheckmate()) return false;
  const r = F.step(res.before, { from: expected.slice(0, 2), to: expected.slice(2, 4), promotion: expected[4] });
  return !!r && F.load(r.fen).isCheckmate();
};

// O'quvchi faqat o'z doskasida yuradi (pid serverda ulanishdan olinadi)
const studentMove = (room, pid, m) => {
  if (!isStudent(pid)) fail("Bu doska o'quvchi uchun.");
  const task = room.wall;
  const b = boardOf(room, pid);
  if (b.status === 'correct') fail('Siz vazifani yechib bo\'ldingiz. Ustozni kuting.');
  if (b.status === 'wrong') fail("Avval \"Qayta urinish\" tugmasini bosing.");
  const sol = task.solution;
  if (sol.length && (b.chess.turn() === 'w' ? 'white' : 'black') !== task.color) fail('Hozir raqib yuradi, kuting.');
  const res = play(b, m);
  remember(b, res, pid);
  const e = { pid, by: pid, type: 'move', san: res.san, uci: uciOf(res) };
  if (!sol.length) {
    b.status = 'moved';
    ev(room, e);
  } else if (matches(b, res, sol[b.step])) {
    b.step += 1;
    ev(room, { ...e, ok: true });
    if (F.isFull(b.chess.fen()) && b.chess.isGameOver()) b.step = sol.length; // boshqa yo'l bilan mat qildi
    if (b.step < sol.length && !b.solo) {
      // Raqibning javobi avtomatik yuriladi
      const u = sol[b.step];
      const r2 = play(b, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      remember(b, r2, 'auto');
      b.step += 1;
      ev(room, { pid, by: 'auto', type: 'move', san: r2.san, uci: uciOf(r2) });
    }
    b.status = b.step >= sol.length ? 'correct' : 'thinking';
    if (b.status === 'correct') ev(room, { pid, by: 'auto', type: 'status', status: 'correct' });
  } else {
    b.status = 'wrong';
    b.tries += 1;
    ev(room, { ...e, ok: false });
  }
  room.touched = now();
  return b;
};

// Ustoz o'quvchining doskasida ko'rsatadi (holat o'zgarmaydi)
const hostMove = (room, pid, target, m) => {
  if (!isHost(pid)) fail("O'quvchi faqat o'z doskasida yura oladi.");
  const b = boardOf(room, target);
  const res = play(b, m);
  remember(b, res, 'host');
  ev(room, { pid: b.pid, by: 'host', type: 'move', san: res.san, uci: uciOf(res) });
  room.touched = now();
  return b;
};

// Qayta urinish: o'quvchi o'zi yoki ustoz
const retry = (room, pid, target = pid) => {
  if (!isHost(pid) && target !== pid) fail("Faqat o'z doskangizni qaytara olasiz.");
  if (!isHost(pid) && !isStudent(pid)) fail('Kuzatuvchi doskani o\'zgartira olmaydi.');
  const b = boardOf(room, target);
  b.chess = F.load(room.wall.fen);
  b.lastMove = null;
  b.moves = []; // oldingi urinish yurishlari voqealarda qoladi
  b.step = 0;
  b.status = 'thinking';
  b.shapes = [];
  b.at = now();
  ev(room, { pid: b.pid, by: pid, type: 'retry' });
  room.touched = now();
  return b;
};

const mark = (room, pid, target, status) => {
  if (!isHost(pid)) fail('Bahoni faqat ustoz qo\'yadi.');
  if (!MARKS.includes(status)) fail("Holat noto'g'ri.");
  const b = boardOf(room, target);
  b.status = status;
  b.at = now();
  ev(room, { pid: b.pid, by: pid, type: 'status', status });
  return b;
};

const note = (room, pid, target, text) => {
  if (!isHost(pid)) fail("Izohni faqat ustoz yozadi.");
  const b = boardOf(room, target);
  b.note = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  b.at = now();
  ev(room, { pid: b.pid, by: pid, type: 'note', text: b.note });
  return b;
};

const setShapes = (room, pid, target, shapes) => {
  if (!isHost(pid)) fail('Faqat ustoz chiza oladi.');
  const b = boardOf(room, target);
  b.shapes = (Array.isArray(shapes) ? shapes : []).slice(0, 30)
    .filter((s) => SQ.test(s?.orig) && (!s.dest || SQ.test(s.dest)))
    .map((s) => ({ orig: s.orig, ...(s.dest ? { dest: s.dest } : {}), brush: BRUSHES.includes(s.brush) ? s.brush : 'green' }));
  return b;
};

const offline = (room, pid) => {
  const b = room.wall?.boards.get(pid);
  if (!b) return null;
  b.online = false;
  ev(room, { pid, type: 'leave' });
  return b;
};

const handEvent = (room, pid, on) => { if (room.wall?.boards.has(pid)) ev(room, { pid, type: 'hand', on: !!on }); };

// ---------------- Uzatiladigan ko'rinishlar ----------------
// Ustoz/kuzatuvchi uchun bitta katak (kichik: FEN + holat)
const cell = (b, task) => ({
  pid: b.pid,
  name: b.name,
  fen: b.chess.fen(),
  lastMove: b.lastMove,
  status: b.status,
  tries: b.tries,
  step: b.solo ? b.step : Math.ceil(b.step / 2),
  moves: b.moves.slice(-40).map((m) => m.san),
  note: b.note,
  shapes: b.shapes,
  online: b.online,
  check: b.chess.inCheck(),
  total: task.solo ? task.solution.length : Math.ceil(task.solution.length / 2)
});

const staffView = (room) => {
  const task = room.wall;
  if (!task) return null;
  return {
    id: task.id,
    title: task.title,
    fen: task.fen,
    color: task.color,
    hasSolution: task.solution.length > 0,
    orientation: task.orientation,
    solution: (() => { let at = task.fen; return task.solution.map((u) => { const r = F.step(at, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }, task.solo); at = r.fen; return r.res.san; }); })(),
    cells: [...task.boards.values()].map((b) => cell(b, task))
  };
};

// O'quvchi faqat o'z doskasini ko'radi; yechim unga yuborilmaydi
const studentView = (room, pid) => {
  const task = room.wall;
  const b = task?.boards.get(pid);
  if (!task || !b) return null;
  const mine = cell(b, task);
  delete mine.pid; delete mine.name; delete mine.online;
  return { id: task.id, title: task.title, color: task.color, orientation: task.orientation, hasSolution: task.solution.length > 0, board: mine };
};

// 3-bosqich uchun: darsdagi barcha vazifalar va voqealar
const log = (room) => [...(room.wallTasks || []), ...(room.wall ? [room.wall] : [])].map((t) => ({
  id: t.id, title: t.title, fen: t.fen, solution: t.solution, startedAt: t.startedAt, endedAt: t.endedAt, events: t.events.slice()
}));

module.exports = {
  start, stop, ensureBoard, studentMove, hostMove, retry, mark, note, setShapes, offline, handEvent,
  staffView, studentView, cell, log, parseSolution,
  isHost, isStudent, isStaff
};
