const crypto = require('crypto');
const F = require('./fen');

/**
 * Dars studiyasi: mavzular (boblar), har birida boshlang'ich pozitsiya, yurishlar
 * daraxti (variantlar bilan), qisqa izoh, topshiriq va javob.
 *
 * Xonaning doskasi har doim shu daraxtning bitta nuqtasini ko'rsatadi:
 *   study.cur  — ochiq bob, study.node — shu bobdagi joriy yurish.
 * Birinchi bob har doim "Erkin doska": ustoz bobni buzmasdan istagan holatni qo'yadi.
 *
 * O'quvchiga faqat ustoz ko'rsatib bo'lgan narsa ketadi:
 *   - javob ustoz "Javobni ko'rsatish"ni bosmaguncha yuborilmaydi;
 *   - oldindan kiritilgan yurishlar doskada yurilmaguncha yuborilmaydi (node.seen).
 */

const MAX = { chapters: 64, nodes: 400, title: 80, text: 700, task: 200, shapes: 40, moves: 20 };
const SQ = /^[a-h][1-8]$/;
const BRUSHES = ['green', 'red', 'blue', 'yellow'];
const GLYPHS = ['', '!', '?', '!!', '??', '!?', '?!'];

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const rid = () => crypto.randomBytes(4).toString('hex');
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const text = (s, n) => String(s ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const hostOnly = (pid) => { if (pid !== 'host') fail('Mavzularni faqat ustoz boshqaradi.'); };

const cleanShapes = (list) => (Array.isArray(list) ? list : []).slice(0, MAX.shapes)
  .filter((s) => SQ.test(s?.orig) && (!s.dest || SQ.test(s.dest)))
  .map((s) => ({ orig: s.orig, ...(s.dest ? { dest: s.dest } : {}), brush: BRUSHES.includes(s.brush) ? s.brush : 'green' }));

// ---------------- Yurishlar daraxti ----------------
const newNode = (ch, parent, m, fen) => {
  const n = {
    id: String(ch.uid++), parent, kids: [], fen,
    san: m?.san || null, uci: m ? m.from + m.to + (m.promotion || '') : null,
    comment: '', glyph: '', shapes: [], marks: null, by: null, seen: false
  };
  ch.byId.set(n.id, n);
  return n;
};

const play = (ch, node, m) => {
  const uci = m.from + m.to;
  const r = F.step(node.fen, m, ch.solo);
  if (!r) return null;
  const full = uci + (r.res.promotion || '');
  const old = node.kids.find((k) => k.uci === full);
  if (old) return { node: old, res: r.res, fresh: false };
  if (ch.byId.size >= MAX.nodes) fail(`Bitta bobda ko'pi bilan ${MAX.nodes} ta yurish bo'ladi. Yangi bob oching.`);
  const n = newNode(ch, node, r.res, r.fen);
  node.kids.push(n);
  return { node: n, res: r.res, fresh: true };
};

const pathOf = (n) => { const out = []; for (let x = n; x; x = x.parent) out.unshift(x); return out; };

const uciMove = (u) => {
  const m = String(u || '').match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  return m ? { from: m[1], to: m[2], promotion: m[3] } : null;
};

// ---------------- Bob ----------------
const readAnswer = (raw, ch) => {
  if (!raw || typeof raw !== 'object') return null;
  const a = {
    text: text(raw.text, MAX.text),
    squares: [...new Set((Array.isArray(raw.squares) ? raw.squares : []).filter((s) => SQ.test(s)))],
    moves: [], also: [], // also: boshqa to'g'ri birinchi yurishlar
    keys: (Array.isArray(raw.keys) ? raw.keys : []).slice(0, 8).map((k) => line(k, 60)).filter(Boolean)
  };
  let fen = ch.root.fen;
  for (const u of (Array.isArray(raw.moves) ? raw.moves : []).slice(0, MAX.moves)) {
    const m = uciMove(u);
    const r = m && F.step(fen, m, ch.solo);
    if (!r) fail(`"${ch.title}": javobdagi ${line(u, 10)} yurishi bu pozitsiyada mumkin emas.`);
    a.moves.push(u);
    fen = r.fen;
  }
  for (const u of (Array.isArray(raw.also) ? raw.also : []).slice(0, 12)) if (uciMove(u) && F.step(ch.root.fen, uciMove(u), ch.solo)) a.also.push(u);
  return a.text || a.squares.length || a.moves.length || a.keys.length ? a : null;
};

const readChoices = (list) => (Array.isArray(list) ? list : []).slice(0, 6).map((x) => line(x, 40)).filter(Boolean);
// "Hammaga savol"da o'quvchi nima qiladi: aytilmagan bo'lsa, javob turidan bilinadi
const ASKS = ['move', 'mark', 'text', 'choice'];
const askOf = (ch) => ch.ask || (ch.choices.length ? 'choice' : ch.answer?.moves.length ? 'move' : ch.answer?.squares.length ? 'mark' : ch.answer ? 'text' : 'move');

const readKids = (ch, node, kids) => {
  for (const k of (Array.isArray(kids) ? kids : []).slice(0, 40)) {
    const m = uciMove(k?.uci);
    const r = m && play(ch, node, m);
    if (!r) fail(`"${ch.title}": ${line(k?.san || k?.uci, 10)} yurishini o'qib bo'lmadi.`);
    r.node.comment = text(k.comment, MAX.text);
    r.node.glyph = GLYPHS.includes(k.glyph) ? k.glyph : '';
    r.node.shapes = cleanShapes(k.shapes);
    readKids(ch, r.node, k.kids);
  }
};

const readChapter = (raw = {}) => {
  const ch = {
    id: rid(),
    title: line(raw.title, MAX.title) || 'Yangi bob',
    group: line(raw.group, 60),
    orientation: raw.orientation === 'black' ? 'black' : 'white',
    solo: raw.solo === true,
    coords: raw.coords !== false,
    note: text(raw.note, MAX.text),
    task: line(raw.task, MAX.task),
    ask: ASKS.includes(raw.ask) ? raw.ask : '',
    choices: readChoices(raw.choices),
    answer: null, shown: false, free: false,
    uid: 0, byId: new Map(), root: null
  };
  ch.root = newNode(ch, null, null, F.checkFen(raw.fen));
  ch.root.shapes = cleanShapes(raw.shapes);
  ch.root.comment = text(raw.comment, MAX.text);
  ch.root.seen = true;
  readKids(ch, ch.root, raw.kids);
  ch.answer = readAnswer(raw.answer, ch);
  return ch;
};

const freeChapter = (fen = F.START) => Object.assign(readChapter({ title: 'Erkin doska', fen }), { free: true });

const readChapters = (raw) => {
  const list = Array.isArray(raw?.chapters) ? raw.chapters : null;
  if (!list?.length) fail("Bu faylda mavzular topilmadi.");
  if (list.length > MAX.chapters) fail(`Bitta studiyada ko'pi bilan ${MAX.chapters} ta bob bo'ladi.`);
  return list.map(readChapter);
};

// ---------------- Studiya ----------------
const create = () => {
  const free = freeChapter();
  return { id: rid(), title: '', source: 'free', savedId: null, topic: '', chapters: [free], cur: free, node: free.root, news: { staff: [], students: [] }, dirty: false };
};

const show = (st, n) => {
  for (const x of pathOf(n)) if (!x.seen) { x.seen = true; st.news.students.push(x); }
  st.node = n;
};

const chapterOf = (st, id) => st.chapters.find((c) => c.id === String(id || '')) || fail('Bu bob topilmadi.');
const nodeOf = (ch, id) => ch.byId.get(String(id ?? '')) || fail('Bu yurish topilmadi.');

const topicKey = (t) => (/^[a-z0-9-]{2,20}:\d{1,2}$/.test(t || '') ? t : '');
const go = (st, ch, n = ch.root) => { st.cur = ch; show(st, n); };

// Butun studiyani ochish. append: hozirgilarning oxiriga qo'shish
const replace = (room, pid, raw, { append = false } = {}) => {
  hostOnly(pid);
  const st = room.study;
  const list = readChapters(raw);
  if (append) {
    if (st.chapters.length + list.length > MAX.chapters + 1) fail(`Bitta studiyada ko'pi bilan ${MAX.chapters} ta bob bo'ladi.`);
    st.chapters.push(...list);
    st.dirty = true;
  } else {
    st.chapters = [st.chapters[0], ...list];
    st.id = /^[0-9a-f]{8}$/.test(raw.sid || '') ? raw.sid : rid();
    st.title = line(raw.title, MAX.title) || 'Nomsiz studiya';
    st.source = ['book', 'saved', 'file'].includes(raw.source) ? raw.source : 'file';
    st.savedId = raw.savedId || null;
    st.topic = topicKey(raw.topic); // LIVO kitobi mavzusi bo'lsa: "b2-plus:3"
    st.dirty = false;
  }
  // Server qayta yongandan keyin tiklashda ustoz turgan joy ham qaytadi
  const at = raw.at;
  let ch = list[0]; let n = ch.root;
  if (at && Number.isInteger(at.ch) && list[at.ch]) {
    ch = list[at.ch]; n = ch.root;
    for (const u of Array.isArray(at.path) ? at.path : []) { const k = n.kids.find((x) => x.uci === u); if (!k) break; n = k; }
  }
  go(st, ch, n);
  room.touched = Date.now();
  return st;
};

const outKids = (n) => n.kids.map((k) => ({
  uci: k.uci, san: k.san,
  ...(k.comment ? { comment: k.comment } : {}), ...(k.glyph ? { glyph: k.glyph } : {}), ...(k.shapes.length ? { shapes: k.shapes } : {}),
  ...(k.kids.length ? { kids: outKids(k) } : {})
}));
const outChapter = (c) => ({
  title: c.title, ...(c.group ? { group: c.group } : {}), fen: c.root.fen, orientation: c.orientation,
  ...(c.solo ? { solo: true } : {}), ...(c.coords ? {} : { coords: false }),
  ...(c.note ? { note: c.note } : {}), ...(c.task ? { task: c.task } : {}), ...(c.ask ? { ask: c.ask } : {}), ...(c.choices.length ? { choices: c.choices } : {}), ...(c.answer ? { answer: c.answer } : {}),
  ...(c.root.comment ? { comment: c.root.comment } : {}), ...(c.root.shapes.length ? { shapes: c.root.shapes } : {}),
  ...(c.root.kids.length ? { kids: outKids(c.root) } : {})
});
// Faylga yoki bazaga saqlash uchun to'liq nusxa (faqat ustozga beriladi)
const dump = (room) => {
  const st = room.study;
  const list = st.chapters.filter((c) => !c.free);
  return {
    livo: 1, sid: st.id, title: st.title, source: st.source, savedId: st.savedId, ...(st.topic ? { topic: st.topic } : {}), chapters: list.map(outChapter),
    at: { ch: list.indexOf(st.cur), path: pathOf(st.node).slice(1).map((n) => n.uci) }
  };
};

// ---------------- Boblar ----------------
const goto = (room, pid, { ch, node }) => {
  hostOnly(pid);
  const st = room.study;
  const c = ch ? chapterOf(st, ch) : st.cur;
  const changed = c !== st.cur;
  go(st, c, node === undefined ? c.root : nodeOf(c, node));
  room.touched = Date.now();
  return changed;
};

const add = (room, pid, raw) => {
  hostOnly(pid);
  const st = room.study;
  if (st.chapters.length > MAX.chapters) fail(`Bitta studiyada ko'pi bilan ${MAX.chapters} ta bob bo'ladi.`);
  const ch = readChapter(raw);
  const i = st.cur.free ? st.chapters.length : st.chapters.indexOf(st.cur) + 1;
  if (!ch.group && !st.cur.free) ch.group = st.cur.group;
  st.chapters.splice(i, 0, ch);
  if (!st.title) st.title = 'Yangi studiya';
  st.dirty = true;
  go(st, ch);
  room.touched = Date.now();
  return ch;
};

const edit = (room, pid, m) => {
  hostOnly(pid);
  const st = room.study;
  const ch = chapterOf(st, m.id);
  if (ch.free && m.title !== undefined) fail("Erkin doska nomi o'zgarmaydi. Uni yangi bob qilib saqlang.");
  if (m.title !== undefined) ch.title = line(m.title, MAX.title) || ch.title;
  if (m.group !== undefined) ch.group = line(m.group, 60);
  if (m.note !== undefined) ch.note = text(m.note, MAX.text);
  if (m.task !== undefined) ch.task = line(m.task, MAX.task);
  if (m.orientation !== undefined) ch.orientation = m.orientation === 'black' ? 'black' : 'white';
  if (m.solo !== undefined) ch.solo = m.solo === true;
  if (m.coords !== undefined) ch.coords = m.coords !== false;
  if (m.ask !== undefined) ch.ask = ASKS.includes(m.ask) ? m.ask : '';
  if (m.choices !== undefined) ch.choices = readChoices(m.choices);
  if (m.answer !== undefined) { ch.answer = readAnswer(m.answer, ch); if (!ch.answer) ch.shown = false; }
  st.dirty = true;
  return ch;
};

const remove = (room, pid, id) => {
  hostOnly(pid);
  const st = room.study;
  const ch = chapterOf(st, id);
  if (ch.free) fail("Erkin doska o'chirilmaydi.");
  const i = st.chapters.indexOf(ch);
  st.chapters.splice(i, 1);
  if (st.cur === ch) go(st, st.chapters[Math.min(i, st.chapters.length - 1)]);
  st.dirty = true;
};

const order = (room, pid, id, dir) => {
  hostOnly(pid);
  const st = room.study;
  const i = st.chapters.indexOf(chapterOf(st, id));
  const j = i + (Number(dir) < 0 ? -1 : 1);
  if (i < 1 || j < 1 || j >= st.chapters.length) return false;
  [st.chapters[i], st.chapters[j]] = [st.chapters[j], st.chapters[i]];
  st.chapters[j].group = st.chapters[i].group; // qo'shni bo'limga o'tsa, sarlavhasi ham o'shaniki
  st.dirty = true;
  return true;
};

const rename = (room, pid, title) => {
  hostOnly(pid);
  room.study.title = line(title, MAX.title) || room.study.title;
  room.study.dirty = true;
};

// Ochiq bobning boshlang'ich pozitsiyasini almashtirish (yurishlari va javobi tozalanadi)
const setPosition = (room, pid, fen) => {
  hostOnly(pid);
  const st = room.study;
  const f = F.checkFen(fen);
  const ch = st.cur;
  ch.byId.clear(); ch.uid = 0;
  ch.root = newNode(ch, null, null, f);
  ch.root.seen = true;
  ch.answer = null; ch.shown = false;
  if (!ch.free) st.dirty = true;
  go(st, ch);
};

// Erkin doska: tayyor boblarga tegmasdan istalgan holatni qo'yish
const freeBoard = (room, fen) => {
  const st = room.study;
  const fresh = freeChapter(F.checkFen(fen));
  fresh.id = st.chapters[0].id;
  st.chapters[0] = fresh;
  go(st, fresh);
};

const reveal = (room, pid, on) => {
  hostOnly(pid);
  const ch = room.study.cur;
  if (!ch.answer) fail("Bu bobda javob yozilmagan.");
  ch.shown = on !== false;
};

// ---------------- Yurishlar ----------------
const removeNode = (room, pid, id) => {
  hostOnly(pid);
  const st = room.study;
  const n = nodeOf(st.cur, id);
  if (!n.parent) fail("Boshlang'ich holat o'chirilmaydi.");
  const inside = pathOf(st.node).includes(n);
  n.parent.kids = n.parent.kids.filter((k) => k !== n);
  const drop = (x) => { st.cur.byId.delete(x.id); x.kids.forEach(drop); };
  drop(n);
  if (inside) show(st, n.parent);
  if (!st.cur.free) st.dirty = true;
};

// Variantni asosiy yo'lga chiqarish
const promote = (room, pid, id) => {
  hostOnly(pid);
  const st = room.study;
  for (let x = nodeOf(st.cur, id); x.parent; x = x.parent) x.parent.kids = [x, ...x.parent.kids.filter((k) => k !== x)];
  if (!st.cur.free) st.dirty = true;
};

const annotate = (room, pid, { node, comment, glyph }) => {
  hostOnly(pid);
  const st = room.study;
  const n = nodeOf(st.cur, node);
  if (comment !== undefined) n.comment = text(comment, MAX.text);
  if (glyph !== undefined) n.glyph = GLYPHS.includes(glyph) ? glyph : '';
  if (!st.cur.free) st.dirty = true;
};

const move = (room, pid, m) => {
  const st = room.study;
  const r = play(st.cur, st.node, m);
  if (!r) return null;
  if (r.fresh) {
    r.node.by = pid;
    st.news.staff.push(r.node);
    if (!st.cur.free && pid === 'host') st.dirty = true;
  }
  show(st, r.node);
  return r.res;
};

const back = (room) => {
  const st = room.study;
  if (!st.node.parent) return false;
  st.node = st.node.parent;
  return true;
};

// Mashqda va o'quvchi chizganda belgilar vaqtincha: bobning o'z chizmasi buzilmaydi
const setShapes = (room, pid, list) => {
  const st = room.study;
  const shapes = cleanShapes(list);
  if (pid === 'host' && !st.cur.answer) { st.node.shapes = shapes; st.node.marks = null; } else st.node.marks = shapes;
};
const shapesOf = (n) => n.marks || n.shapes;

// ---------------- Uzatiladigan ko'rinishlar ----------------
const nodeView = (n) => ({ id: n.id, san: n.san, uci: n.uci, fen: n.fen, comment: n.comment, glyph: n.glyph });
const treeView = (n, staff) => ({ ...nodeView(n), kids: n.kids.filter((k) => staff || k.seen).map((k) => treeView(k, staff)) });

const chapterView = (ch, staff) => ({
  id: ch.id, title: ch.title, group: ch.group, free: ch.free, orientation: ch.orientation, solo: ch.solo, coords: ch.coords,
  note: ch.note, task: ch.task, shown: ch.shown, ask: askOf(ch), choices: ch.choices,
  answer: staff || ch.shown ? ch.answer : null,
  root: treeView(ch.root, staff)
});

const view = (room, staff) => {
  const st = room.study;
  const real = st.chapters.filter((c) => !c.free);
  return {
    id: st.id, title: st.title, source: st.source, topic: staff ? st.topic : '', saved: !!st.savedId, dirty: staff && st.dirty,
    place: { n: real.indexOf(st.cur) + 1, of: real.length },
    // O'quvchiga boblar ro'yxati emas, faqat ochiq bob ketadi: keyingi mashqlar oldindan ko'rinmasin
    chapters: staff ? st.chapters.map((c) => ({ id: c.id, title: c.title, group: c.group, free: c.free, task: !!(c.task || c.answer) })) : [],
    chapter: chapterView(st.cur, staff), node: st.node.id
  };
};

// Yurishdan keyin daraxtning faqat yangi qismi yuboriladi
const news = (room) => {
  const { staff, students } = room.study.news;
  room.study.news = { staff: [], students: [] };
  const own = (list) => list.filter((n) => n.parent && room.study.cur.byId.get(n.id) === n).map((n) => ({ parent: n.parent.id, node: nodeView(n) }));
  return { staff: own(staff), students: own(students) };
};

module.exports = {
  create, replace, dump, goto, add, edit, remove, order, rename, setPosition, freeBoard, reveal,
  removeNode, promote, annotate, move, back, setShapes, shapesOf, pathOf, view, news, readChapters, askOf, MAX
};
