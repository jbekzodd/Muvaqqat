// Ovozning zaxira yo'li: siqish va ochish, server faqat so'raganlarga yuboradi, jim qolgan va "bye" degan o'quvchi ro'yxatdan chiqadi
const fs = require('fs'); const vm = require('vm'); const path = require('path'); const http = require('http'); const WebSocket = require('ws');
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }));
const P = path.join(__dirname, '../public/class');
const decode = (() => { const s = fs.readFileSync(path.join(P, 'ovoz.js'), 'utf8').replace(/export /g, '').replace(/const createVoice[\s\S]*$/, ''); return vm.runInNewContext(`${s}; decode`, { Float32Array, Math }); })();
const encoder = (rate) => {
  let K; vm.runInNewContext(fs.readFileSync(path.join(P, 'ovoz-ishchi.js'), 'utf8'), { AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (b) => this.out.push(new Uint8Array(b)) }; this.out = []; } }, registerProcessor: (_, k) => { K = k; }, sampleRate: rate, Int16Array, Uint8Array, Math });
  return new K();
};
test('siqilgan ovoz asliga yaqin ochiladi, jimlik yuborilmaydi', () => {
  const e = encoder(48000); const f = (t) => 0.4 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * 1300 * t); let k = 0;
  for (let b = 0; b < 375; b++) { const x = new Float32Array(128); for (let i = 0; i < 128; i++) x[i] = f(k++ / 48000); e.process([[x]]); }
  expect(e.out).toHaveLength(16); expect(e.out[0]).toHaveLength(483); const y = e.out.flatMap((b) => [...decode(b)]);
  let sig = 0; let err = 0; for (let i = 2000; i < 15000; i++) { const s = f((i * 3 + 1) / 48000); sig += s * s; err += (s - y[i]) ** 2; } expect(10 * Math.log10(sig / err)).toBeGreaterThan(18);
  e.out.length = 0; for (let b = 0; b < 1500; b++) e.process([[new Float32Array(128)]]); expect(e.out.length).toBeLessThan(15);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
test('server: ovoz faqat zaxira yo\'lni so\'ragan o\'quvchiga boradi; "bye" darrov chiqaradi', async () => {
  const R = require('../src/class/rooms'); const C = require('../src/class/ws'); const srv = http.createServer(); const wss = C.attach(srv); await new Promise((r) => srv.listen(0, r));
  const room = R.create({ staff: { id: 'h', name: 'Ustoz' }, title: 'Sinov' }); const hostKey = R.hostKey(room); const join = async (auth) => { const w = new WebSocket(`ws://127.0.0.1:${srv.address().port}/class/ws`); w.bin = []; w.js = []; w.on('message', (d, b) => (b ? w.bin.push(d) : w.js.push(JSON.parse(d)))); await new Promise((r) => w.on('open', r)); w.send(JSON.stringify({ t: 'auth', code: room.code, ...auth })); await wait(60); return w; };
  const h = await join({ host: hostKey }); const a = await join({ key: R.studentKey(room, { id: 'a', name: 'Ali' }) }); const v = await join({ key: R.studentKey(room, { id: 'v', name: 'Vali' }) });
  const f = Buffer.alloc(483, 7); h.send(f); await wait(40); expect([a.bin.length, v.bin.length]).toEqual([0, 0]);
  a.send(JSON.stringify({ t: 'voice', on: true })); await wait(40); expect(h.js.filter((m) => m.t === 'vneed').pop().list).toEqual(['s:a']);
  h.send(f); v.send(f); a.send(f); await wait(40); expect([a.bin.length, v.bin.length, h.bin.length]).toEqual([1, 0, 1]); expect(h.bin[0].subarray(1, 1 + h.bin[0][0]).toString()).toBe('s:a'); expect(a.bin[0].subarray(5 + 0).length).toBe(483);
  a.send(JSON.stringify({ t: 'bye' })); await wait(60); expect([...room.people.keys()]).toEqual(['host', 's:v']); expect(h.js.filter((m) => m.t === 'vneed').pop().list).toEqual([]); expect(h.js.filter((m) => m.t === 'people').pop().list).toHaveLength(2);
  const a2 = await join({ key: R.studentKey(room, { id: 'a', name: 'Ali' }) }); expect(room.people.has('s:a')).toBe(true);
  for (const w of [h, a2, v]) w.terminate(); R.close(room); wss.close(); srv.close();
});
