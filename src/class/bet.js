const K = require('../services/kitoblar');

/**
 * "Darsda yechish": ustoz kitobning betlarini ochadi, har o'quvchi o'z ekranida o'z tezligida yechadi.
 *  - har javob darrov tekshiriladi va o'quvchining yozuviga (play_kv 'betlar') saqlanadi;
 *  - to'xtatilsa yoki dars tugasa ham yo'qolmaydi: keyingi safar har kim o'zi qolgan mashqdan davom etadi;
 *  - ustoz har o'quvchi nechta yechganini va hozir qaysi mashqda turganini jonli ko'radi.
 * Xonada: room.bet = { book, no, title, pages: [{id, name, n}], total, at, rows: Map(pid -> qator) }
 */

const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const sidOf = (pid) => pid.slice(2);
const isStudent = (pid) => /^s:(?!m-)/.test(String(pid)); // mehmonning (s:m-…) bazada yozuvi yo'q

const start = async (room, { book, no, pages } = {}) => {
  if (room.prep) fail("Tayyorgarlikda o'quvchi yo'q. Bu tugma jonli darsda ishlaydi.");
  const all = await K.books(); const b = all.get(String(book || '')); const t = K.topicOf(b, no); if (!t) fail('Bu mavzu topilmadi.', 404);
  const want = Array.isArray(pages) && pages.length ? pages.map(String) : t.pages.map((p) => `${b.id}:${p}`);
  const list = [...new Set(want)].slice(0, 12).map((id) => { const [bid, bet] = id.split(':'); const x = all.get(bid); const p = x?.pages[bet]; return p ? { id, name: `${x.short} ${bet}-bet`, n: p.ex.length } : null; }).filter(Boolean);
  if (!list.length) fail('Kamida bitta betni belgilang.');
  room.bet = { book: b.id, no: t.no, title: `${t.no}. ${t.title}`, stage: K.stageOf(b), pages: list, total: list.reduce((a, p) => a + p.n, 0), at: Date.now(), rows: new Map() };
  await fill(room);
  return room.bet;
};
const stop = (room) => { const had = !!room.bet; room.bet = null; return had; };

// Darsdagi o'quvchilarning avvalgi natijalari
const fill = async (room) => {
  const bet = room.bet; if (!bet) return;
  const who = [...room.people.values()].filter((p) => isStudent(p.pid) && !bet.rows.has(p.pid)); if (!who.length) return;
  const got = await K.stateOf(who.map((p) => sidOf(p.pid)), bet.pages.map((p) => p.id));
  for (const p of who) if (!bet.rows.has(p.pid)) bet.rows.set(p.pid, make(bet, p, got[sidOf(p.pid)]));
};
const make = (bet, p, st) => {
  const row = { pid: p.pid, name: p.name, by: {}, cur: null, open: false, at: 0 };
  for (const g of bet.pages) row.by[g.id] = { ok: Array.from({ length: g.n }, (_, i) => !!st?.[g.id]?.ok[i]), t: Array.from({ length: g.n }, (_, i) => st?.[g.id]?.t[i] || 0) };
  return row;
};

// Ustoz ko'radigan qator: nechta yechdi, hozir qaysi mashqda, shu mashqda necha marta xato qildi
const view = (room, row) => {
  const bet = room.bet; const n = bet.pages.reduce((a, g) => a + row.by[g.id].ok.filter(Boolean).length, 0);
  const g = row.cur && bet.pages.find((p) => p.id === row.cur.p); const s = g && row.by[g.id];
  return {
    pid: row.pid, name: row.name, n, total: bet.total, open: row.open, online: room.people.has(row.pid), at: row.at, done: n === bet.total,
    cur: g ? { p: g.id, name: g.name, i: row.cur.i + 1 } : null, miss: s && !s.ok[row.cur.i] ? s.t[row.cur.i] : 0,
    pages: bet.pages.map((p) => ({ id: p.id, name: p.name, n: p.n, ok: row.by[p.id].ok.filter(Boolean).length, hard: row.by[p.id].t.map((t, i) => (t >= 2 || (t && !row.by[p.id].ok[i]) ? i + 1 : 0)).filter(Boolean) }))
  };
};
const rowView = (room, pid) => { const r = room.bet?.rows.get(pid); return r ? view(room, r) : null; };
const staffView = (room) => (room.bet ? { book: room.bet.book, no: room.bet.no, title: room.bet.title, stage: room.bet.stage, pages: room.bet.pages, total: room.bet.total, at: room.bet.at, rows: [...room.bet.rows.values()].map((r) => view(room, r)) } : null);
const studentView = (room) => (room.bet ? { title: room.bet.title, at: room.bet.at } : null);

const rowOf = async (room, pid) => {
  if (!room.bet) fail("Ustoz bu mashqlarni yopdi.", 409);
  if (!isStudent(pid)) fail("Bu mashqlar maktab o'quvchilari uchun.", 403);
  if (!room.bet.rows.has(pid)) await fill(room);
  return room.bet?.rows.get(pid) || fail("Avval darsga kiring.", 403);
};
// O'quvchining beti: so'ralgani yoki birinchi tugallanmagani
const page = async (room, pid, id) => {
  const row = await rowOf(room, pid); const { pages, title } = room.bet; const left = (g) => row.by[g.id].ok.some((v) => !v);
  const g = pages.find((p) => p.id === id) || pages.find(left) || pages[0];
  const [bid, bet] = g.id.split(':'); const v = await K.pageView(bid, bet, sidOf(pid));
  const key = (await K.get(bid)).pages[bet].ex; const s = row.by[g.id];
  row.open = true; row.at = Date.now();
  v.ex.forEach((x, i) => { x.ok = s.ok[i] ? true : s.t[i] ? false : null; delete x.say; if (s.ok[i] || s.t[i] >= K.SHOW_AFTER) x.say = key[i].say; });
  return { title, id: g.id, pages: pages.map((p) => ({ id: p.id, name: p.name, n: p.n, ok: row.by[p.id].ok.filter(Boolean).length })), page: v };
};
const answer = async (room, pid, { p, i, a }) => {
  const row = await rowOf(room, pid); const g = room.bet.pages.find((x) => x.id === p); const k = Number(i);
  if (!g || !(k >= 0 && k < g.n) || typeof a !== 'string' || !a || a.length > 120) fail("Javob noto'g'ri yuborildi.");
  const [bid, bet] = g.id.split(':');
  const r = await K.one(sidOf(pid), bid, bet, k, /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(a) ? { uci: a } : { text: a });
  row.by[g.id].ok[k] = r.done; row.by[g.id].t[k] = r.tries; row.cur = { p: g.id, i: k }; row.open = true; row.at = Date.now(); room.touched = Date.now();
  return r;
};
// O'quvchi boshqa mashqqa o'tdi
const look = (room, pid, { p, i } = {}) => {
  const row = room.bet?.rows.get(pid); const g = room.bet?.pages.find((x) => x.id === p); const k = Number(i);
  if (!row || !g || !(k >= 0 && k < g.n)) return false;
  if (row.open && row.cur?.p === p && row.cur.i === k) return false;
  row.cur = { p, i: k }; row.open = true; row.at = Date.now(); return true;
};

module.exports = { start, stop, fill, staffView, studentView, rowView, page, answer, look };
