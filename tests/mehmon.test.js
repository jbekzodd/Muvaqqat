// Mehmon havolasi va kameraning zaxira yo'li: kim kiradi, kim kira olmaydi, bazaga mehmon yozilmaydi
const http = require('http'); const WebSocket = require('ws');
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }));
const R = require('../src/class/rooms'); const C = require('../src/class/ws'); const B = require('../src/class/bet');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let srv; let wss; const open = [];
beforeAll((done) => { srv = http.createServer(); wss = C.attach(srv); srv.listen(0, done); });
afterAll((done) => { for (const c of wss.clients) c.terminate(); wss.close(); srv.close(done); });
afterEach(() => { for (const w of open.splice(0)) w.terminate(); for (const r of [...R._rooms.values()]) R.close(r); });
const make = (o = {}) => R.create({ staff: { id: 'h', name: 'Ustoz' }, title: 'Sinov', group: { id: 'g', name: 'G', memberIds: ['a'] }, ...o });
const token = (room) => new URLSearchParams(R.guestLink(room).split('?')[1]).get('m');
const join = async (room, auth) => {
  const w = new WebSocket(`ws://127.0.0.1:${srv.address().port}/class/ws`); open.push(w); w.bin = []; w.js = []; w.on('message', (d, b) => (b ? w.bin.push(d) : w.js.push(JSON.parse(d))));
  await new Promise((r) => { w.on('open', r); }); w.say = (m) => w.send(JSON.stringify(m)); w.last = (t) => w.js.filter((m) => m.t === t).pop(); w.say({ t: 'auth', code: room.code, ...auth }); await wait(60); return w;
};

test('mehmon havola va ism bilan kiradi, kaliti bilan qaytadi, soxta yoki eski havola o\'tmaydi', async () => {
  const room = make(); const h = await join(room, { host: R.hostKey(room) }); const t = token(room); expect(h.last('hello').guest.link).toBe(R.guestLink(room));
  const g = await join(room, { guest: t, name: '  Ali \u202e<b> ' }); const me = g.last('hello').me;
  expect(me).toMatchObject({ name: 'Ali b (mehmon)', role: 'student' }); expect(me.pid).toMatch(/^s:m-/); expect(g.last('hello').guest).toBeUndefined();
  g.terminate(); await wait(40); const back = await join(room, { key: g.last('hello').key }); expect(back.last('hello').me.pid).toBe(me.pid);
  for (const bad of ['x', 'a'.repeat(16), 'ы'.repeat(16), 5]) expect((await join(room, { guest: bad, name: 'Vali' })).last('error').code).toBe('auth');
  expect((await join(room, { guest: t, name: ' ' })).last('error').message).toMatch(/Ismingizni/);
  back.say({ t: 'guest', fresh: true }); await wait(30); expect(token(room)).toBe(t); // mehmon havolani boshqara olmaydi
  h.say({ t: 'guest', fresh: true }); await wait(30); expect(token(room)).not.toBe(t); expect((await join(room, { guest: t, name: 'Vali' })).last('error').message).toMatch(/ishlamaydi/);
  const t2 = token(room); h.say({ t: 'guest', on: false }); await wait(30); expect(h.last('guest').guest.link).toBeNull(); expect((await join(room, { guest: t2, name: 'Vali' })).last('hello')).toBeUndefined();
});
test('ustoz mehmonni chiqaradi, u qaytib kira olmaydi; o\'quvchini bu yo\'l bilan chiqarib bo\'lmaydi', async () => {
  const room = make(); const h = await join(room, { host: R.hostKey(room) }); const a = await join(room, { key: R.studentKey(room, { id: 'a', name: 'A' }) }); const g = await join(room, { guest: token(room), name: 'Ali' }); const { me, key } = g.last('hello');
  a.say({ t: 'kick', pid: me.pid }); await wait(30); expect(room.people.has(me.pid)).toBe(true);
  h.say({ t: 'kick', pid: 's:a' }); await wait(30); expect(room.people.has('s:a')).toBe(true);
  h.say({ t: 'kick', pid: me.pid }); await wait(50); expect(g.last('kicked')).toBeTruthy(); expect(room.people.has(me.pid)).toBe(false); expect((await join(room, { key })).last('error').code).toBe('auth');
});
test('tayyorgarlik xonasida havola yo\'q; server qayta yonsa havola o\'zgarmaydi', async () => {
  expect(R.guestLink(make({ prep: true, group: null }))).toBeNull();
  const room = make(); R.setGuest(room, { fresh: true }); const hk = R.hostKey(room); const link = R.guestLink(room); const st = { guest: { on: room.guest.on, ver: room.guest.ver } };
  R._rooms.clear(); expect(R.guestLink(R.revive(hk, st))).toBe(link);
});
test('mehmonga kitob mashqi ochilmaydi va u natijalar qatoriga tushmaydi', async () => {
  const room = make(); const g = await join(room, { guest: token(room), name: 'Ali' }); const { pid } = g.last('hello').me;
  room.bet = { book: 'x', no: 1, title: 'T', pages: [], total: 0, at: 1, rows: new Map() }; await B.fill(room); expect(room.bet.rows.size).toBe(0); await expect(B.page(room, pid, '')).rejects.toThrow(/maktab/);
  C.betOut(room); await wait(30); expect(g.last('bet').bet).toBeNull();
});
test('kamera kadri faqat zaxira yo\'ldagilarga boradi, juda kattasi tashlanadi', async () => {
  const room = make(); const h = await join(room, { host: R.hostKey(room) }); const a = await join(room, { key: R.studentKey(room, { id: 'a', name: 'A' }) }); const g = await join(room, { guest: token(room), name: 'Ali' });
  const f = Buffer.concat([Buffer.from('LVID'), Buffer.alloc(5000, 1)]); h.send(f); await wait(40); expect([a.bin.length, g.bin.length]).toEqual([0, 0]);
  g.say({ t: 'voice', on: true }); await wait(40); h.send(f); g.send(f); a.send(f); h.send(Buffer.concat([Buffer.from('LVID'), Buffer.alloc(45000)])); await wait(60);
  expect([a.bin.length, g.bin.length, h.bin.length]).toEqual([0, 1, 1]); expect(g.bin[0].subarray(5, 9).toString()).toBe('LVID');
});
