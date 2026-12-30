const crypto = require('crypto');
const F = require('./fen');
const Q = require('./quiz');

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
 *
 * task.quiz bo'lsa, bu "hammaga bitta savol": javoblar yig'iladi, keyin xatosidan boshlab ko'riladi (quiz.js).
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
// Mehmon: havola orqali kirgan, bazada yo'q odam. Darsda o'quvchi kabi qatnashadi, lekin bazaga hech narsasi yozilmaydi
const isGuest = (pid) => typeof pid === 'string' && pid.startsWith('s:m-');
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
  ans: null,         // savolga yuborilgan javob: { moves, squares, text }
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

const start = (room, pid, { fen, solution, title, task = '', solo = false, orientation = null, also = [], quiz = null } = {}) => {
  if (!isHost(pid)) fail('Vazifani faqat ustoz beradi.');
  const c = F.load(F.checkFen(String(fen || '').trim() || room.study.node.fen));
  const q = quiz ? Q.setup(quiz) : null;
  if ((!q || q.ask === 'move') && F.over(c)) fail("Bu pozitsiyada yurish yo'q, shuning uchun uni hammaga vazifa qilib bo'lmaydi.");
  if (q?.ask === 'choice' && q.choices.length < 2) fail('Tanlash uchun kamida ikki variant yozing.');
  const sol = !q || q.ask === 'move' ? parseSolution(c.fen(), solution, solo) : [];
  if (room.wall) archive(room);
  room.wall = {
    id: crypto.randomBytes(4).toString('hex'),
    title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 60) || (q ? 'Savol' : 'Vazifa'),
    task: String(task || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    fen: c.fen(),
    color: c.turn() === 'w' ? 'white' : 'black',
    orientation: orientation || (c.turn() === 'w' ? 'white' : 'black'),
    solo: !!solo,
    solution: sol,
    also: Array.isArray(also) ? also.map(String) : [],
    quiz: q,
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

// ---------------- Hammaga bitta savol ----------------
const open = (room) => { if (room.wall.quiz.phase !== 'ask') fail("Javob berish tugadi: ustoz javoblarni ko'rsatyapti."); };
const send = (room, b, ans) => {
  b.ans = { moves: [], squares: [], text: '', ...ans };
  b.status = Q.judge(room.wall, b.ans);
  b.at = now();
  ev(room, { pid: b.pid, by: b.pid, type: 'answer', text: Q.label(b.ans, room.wall.quiz.ask), status: b.status });
  room.touched = now();
  return b;
};
const quizMove = (room, b, m) => {
  const task = room.wall;
  open(room);
  if (task.quiz.ask !== 'move') fail("Bu savolda yurilmaydi: javobni belgilang yoki yozing.");
  if (b.ans) fail("Javobingiz ketgan. Boshqacha javob bermoqchi bo'lsangiz, \"O'zgartirish\"ni bosing.");
  if (b.moves.length >= 20) fail("Yurishlar juda ko'p. \"O'zgartirish\"ni bosib, boshidan boshlang.");
  const res = play(b, m);
  remember(b, res, b.pid);
  room.touched = now();
  // Bitta yurishlik savolda yurishning o'zi javob; nishonga borishda o'quvchi "Yuborish"ni bosadi
  return task.solo ? b : send(room, b, { moves: b.moves.slice() });
};
const answer = (room, pid, m = {}) => {
  if (!isStudent(pid)) fail("Javobni faqat o'quvchi beradi.");
  const b = boardOf(room, pid);
  const q = room.wall.quiz;
  if (!q) fail("Hozir savol yo'q.");
  open(room);
  if (b.ans) fail("Javobingiz ketgan.");
  if (q.ask === 'mark') {
    const squares = [...new Set((Array.isArray(m.squares) ? m.squares : []).filter((s) => SQ.test(s)))];
    if (!squares.length) fail('Avval doskada katakni belgilang.');
    return send(room, b, { squares });
  }
  if (q.ask === 'move') {
    if (!b.moves.length) fail('Avval doskada yuring.');
    return send(room, b, { moves: b.moves.slice() });
  }
  const text = q.ask === 'choice' ? q.choices[Number(m.choice)] : String(m.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!text) fail(q.ask === 'choice' ? 'Variantlardan birini tanlang.' : 'Avval javobni yozing.');
  return send(room, b, { text });
};

// Doskani yuborilgan javob holatiga qaytarish (ustoz tushuntirib yurgan bo'lishi mumkin)
const restore = (task, b) => {
  let fen = task.fen; b.lastMove = null; b.moves = [];
  for (const x of b.ans?.moves || []) {
    const r = F.step(fen, { from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), promotion: x.uci[4] }, task.solo);
    if (!r) break;
    fen = r.fen; b.lastMove = [r.res.from, r.res.to]; b.moves.push(x);
  }
  b.chess = F.load(fen); b.shapes = [];
};
const quizHost = (room, pid) => {
  if (!isHost(pid)) fail("Javoblarni faqat ustoz ko'rsatadi.");
  if (!room.wall?.quiz) fail("Hozir savol yo'q.");
  room.touched = now();
  return room.wall.quiz;
};
const review = (room, pid, on = true) => {
  const q = quizHost(room, pid);
  if (!on) { Object.assign(q, { phase: 'ask', at: null, reveal: false }); ev(room, { pid, type: 'ask' }); return q; }
  const list = Q.order(room.wall);
  if (!list.length) fail('Hali hech kim javob bermadi.');
  for (const p of list) restore(room.wall, room.wall.boards.get(p));
  Object.assign(q, { phase: 'review', order: list, at: list[0], reveal: false });
  ev(room, { pid, type: 'review' });
  return q;
};
// Keyingi, oldingi yoki tanlangan javob
const look = (room, pid, { pid: target, d } = {}) => {
  const q = quizHost(room, pid);
  if (q.phase !== 'review') fail("Avval \"Javoblarni ko'rish\"ni bosing.");
  const i = target ? q.order.indexOf(String(target)) : q.order.indexOf(q.at) + (Number(d) < 0 ? -1 : 1);
  if (i < 0 || i >= q.order.length) return false;
  restore(room.wall, room.wall.boards.get(q.at));
  q.at = q.order[i]; q.reveal = false;
  return true;
};
const showAnswer = (room, pid, on) => {
  const q = quizHost(room, pid);
  if (q.phase !== 'review') fail("Avval javoblarni yig'ing.");
  q.reveal = on !== false;
};
const showNames = (room, pid, on) => { quizHost(room, pid).names = on === true; };

// O'quvchi faqat o'z doskasida yuradi (pid serverda ulanishdan olinadi)
const studentMove = (room, pid, m) => {
  if (!isStudent(pid)) fail("Bu doska o'quvchi uchun.");
  const task = room.wall;
  const b = boardOf(room, pid);
  if (task.quiz) return quizMove(room, b, m);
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
  } else if (task.solo && sol.length > 1) {
    // "Nishonga eng kam yurishda": boshqa yo'l ham to'g'ri, faqat oxirida tekshiriladi
    b.step += 1;
    const ok = b.step < sol.length ? null : Q.pathOk(b.moves.slice(-sol.length).map((x) => x.uci), sol);
    b.status = ok === null ? 'thinking' : ok ? 'correct' : 'wrong';
    if (ok === false) b.tries += 1;
    ev(room, { ...e, ok: ok !== false });
  } else if (matches(b, res, sol[b.step]) || (sol.length === 1 && task.also.includes(uciOf(res)))) {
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
  if (room.wall.quiz && (room.wall.quiz.phase !== 'review' || room.wall.quiz.at !== b.pid)) fail("Tushuntirish uchun avval \"Javoblarni ko'rish\"ni bosing.");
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
  if (room.wall.quiz?.phase === 'review') {
    // Ko'rib chiqishda "Qaytadan": javob o'chmaydi, doska javob holatiga qaytadi
    if (!isHost(pid)) fail("Javob berish tugadi: ustoz javoblarni ko'rsatyapti.");
    restore(room.wall, b);
    return b;
  }
  b.ans = null;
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
  if (room.wall.quiz && !b.ans) fail("Bu o'quvchi hali javob bermagan.");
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
  shapes: task.quiz ? [...Q.marks(task, b.ans), ...b.shapes] : b.shapes,
  ...(task.quiz ? { answer: Q.label(b.ans, task.quiz.ask) } : {}),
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
    task: task.task,
    orientation: task.orientation,
    ...(task.quiz ? { quiz: { ...task.quiz, shapes: Q.answerShapes(task) } } : {}),
    solution: (() => { let at = task.fen; return task.solution.map((u) => { const r = F.step(at, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }, task.solo); at = r.fen; return r.res.san; }); })(),
    cells: [...task.boards.values()].map((b) => cell(b, task))
  };
};

// Savolda o'quvchi: javob berish paytida bahosini bilmaydi, ko'rib chiqishda ustoz ko'rsatgan javobni ko'radi
const quizView = (task, b) => {
  const q = task.quiz;
  const out = {
    id: task.id, title: task.title, task: task.task, color: task.color, orientation: task.orientation, hasSolution: false,
    quiz: { ask: q.ask, phase: q.phase, choices: q.choices, solo: task.solo },
    board: {
      fen: b.chess.fen(), lastMove: b.lastMove, check: b.chess.inCheck(), moves: b.moves.map((m) => m.san), note: b.note, tries: 0,
      status: b.ans ? 'answered' : 'thinking', answer: Q.label(b.ans, q.ask),
      shapes: (b.ans?.squares || []).map((s) => ({ orig: s, brush: 'blue' }))
    }
  };
  if (q.phase !== 'review') return out;
  if (b.ans) out.board.status = b.status;
  const x = task.boards.get(q.at);
  out.show = q.reveal
    ? { right: true, fen: task.fen, lastMove: null, check: false, shapes: Q.answerShapes(task), answer: q.say || q.keys[0] || '' }
    : { fen: x.chess.fen(), lastMove: x.lastMove, check: x.chess.inCheck(), shapes: [...Q.marks(task, x.ans), ...x.shapes], answer: Q.label(x.ans, q.ask), status: x.status, mine: x === b, name: q.names ? x.name : '' };
  Object.assign(out.show, { n: q.order.indexOf(q.at) + 1, of: q.order.length });
  return out;
};

// O'quvchi faqat o'z doskasini ko'radi; yechim unga yuborilmaydi
const studentView = (room, pid) => {
  const task = room.wall;
  const b = task?.boards.get(pid);
  if (!task || !b) return null;
  if (task.quiz) return quizView(task, b);
  const mine = cell(b, task);
  delete mine.pid; delete mine.name; delete mine.online;
  return { id: task.id, title: task.title, task: task.task, color: task.color, orientation: task.orientation, hasSolution: task.solution.length > 0, board: mine };
};

// 3-bosqich uchun: darsdagi barcha vazifalar va voqealar
const log = (room) => [...(room.wallTasks || []), ...(room.wall ? [room.wall] : [])].map((t) => ({
  id: t.id, title: t.title, fen: t.fen, solution: t.solution, startedAt: t.startedAt, endedAt: t.endedAt, events: t.events.slice()
}));

module.exports = {
  answer, review, look, showAnswer, showNames,
  start, stop, ensureBoard, studentMove, hostMove, retry, mark, note, setShapes, offline, handEvent,
  staffView, studentView, cell, log, parseSolution,
  isHost, isStudent, isGuest, isStaff
};
