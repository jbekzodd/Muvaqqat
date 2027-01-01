// O'yindan keyingi xabar: butun partiya animatsiyasi, tagida xulosa va tugma. Ketmasa rasm, quruq matn faqat eng oxirida.
const os = require('os'); const fs = require('fs'); const path = require('path');
process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-clip-${process.pid}`);
process.env.EXT_POLL = 'off';
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ limit: async () => ({ error: { message: "yo'q" } }) }) }) } }));
jest.mock('../src/services/staff', () => ({ byTelegramId: async () => null, list: async () => [] }));
const mockMe = { id: 'M', name: 'Max', rating: 1500, telegram_id: 7 };
jest.mock('../src/play/players', () => ({ getPlayers: async () => new Map([['M', mockMe]]), isPro: () => true, hasPro: () => true, isMax: () => true }));
const { Chess } = require('chess.js');
const T = require('../src/play/tahlil'); const store = require('../src/play/tahlil/store'); const clip = require('../src/play/tahlil/clip');

const moves = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6'.split(' ');
const engine = async (fen) => { const c = new Chess(fen); const n = (c.moveNumber() - 1) * 2 + (c.turn() === 'b' ? 1 : 0); const w = n >= 7 ? -500 : 20; const m = c.moves({ verbose: true })[0]; return { move: m.from + m.to, score: c.turn() === 'w' ? w : -w }; };
const game = (id) => ({ source: 'chesscom', extId: id, url: 'https://www.chess.com/game/live/1', startFen: null, moves, times: null, lefts: null, clock: { base: 60, inc: 0 }, tc: '1+0', white: { name: 'Ali', rating: 1500 }, black: { name: 'Vali', rating: 1600 }, me: 'w', result: '0-1', reason: 'resign', rated: true, at: Date.now() });
let sent; let fail;
const put = (k) => async (chat, src, extra) => {
  if (fail.includes(k)) throw new Error('ketmadi');
  sent.push({ k, chat, extra: k === 'msg' ? {} : extra, size: k === 'clip' ? fs.statSync(src.source).size : 0, head: k === 'clip' ? fs.readFileSync(src.source).slice(4, 8).toString() : '', file: src.source });
  return { message_id: 1 };
};
beforeAll(() => T.init({ username: 'TestBot', telegram: { sendVideo: put('clip'), sendAnimation: put('gif'), sendPhoto: put('photo'), sendMessage: put('msg') } }));
beforeEach(() => { sent = []; fail = []; store._reset(); });
const run = (id) => T.processExternal({ id: `cc-${id}`, playerId: 'M', g: game(id), at: Date.now() }, { engine });

test('bitta xabar: animatsiya + xulosa + tugma; boshqa saytga havola yo\'q; vaqtinchalik fayl o\'chiriladi', async () => {
  await run('aaaa1111');
  expect(sent.map((s) => s.k)).toEqual(['clip']);
  expect(sent[0].head).toBe('ftyp'); expect(sent[0].size).toBeGreaterThan(10000);
  expect(sent[0].extra.caption).toMatch(/Aniqligingiz/);
  const kb = JSON.stringify(sent[0].extra.reply_markup); expect(kb).toMatch(/Tahlilni ochish/); expect(kb).not.toMatch(/chess\.com|lichess/);
  await new Promise((r) => setTimeout(r, 50)); expect(fs.existsSync(sent[0].file)).toBe(false);
}, 30000);
test('animatsiya ketmasa rasm keladi, matn emas', async () => { fail = ['clip', 'gif']; await run('bbbb1111'); expect(sent.map((s) => s.k)).toEqual(['photo']); expect(sent[0].extra.caption).toMatch(/Aniqligingiz/); }, 30000);
test('ikkalasi ham ketmasa, tahlil baribir yo\'qolmaydi', async () => { fail = ['clip', 'gif', 'photo']; await run('cccc1111'); expect(sent.map((s) => s.k)).toEqual(['msg']); }, 30000);
test('davomiyligi: uzun partiya ham bir daqiqadan oshmaydi, xatoda to\'xtab turadi', () => {
  const P = (n) => Array.from({ length: n }, (_, i) => ({ san: 'e4', cls: i % 20 === 7 ? 'blunder' : 'good' })); const sec = (n) => clip.plan(P(n)).reduce((a, x) => a + x.sec, 0);
  expect(sec(40)).toBeGreaterThan(20); expect(sec(160)).toBeLessThan(60); const pl = clip.plan(P(40)); expect(pl[7].sec).toBeGreaterThan(pl[8].sec * 2);
});
test('ovoz: har yurishga o\'z tovushi, taslim va natija kuyi; hammasi o\'z vaqtida', () => {
  const plies = [['e4', 'good'], ['e5', 'good'], ['Nf3', 'good'], ['f6', 'blunder'], ['Nxe5', 'brilliant'], ['fxe5', 'mistake'], ['Qh5+', 'best'], ['O-O', 'good']].map(([san, cls]) => ({ san, cls }));
  const k = (o, v = 'w') => { const t = clip.timeline({ plies, evals: [], ...o }, { viewer: v, card: true }); expect(t.events.every((e, i, l) => e.t < t.total && (!i || e.t >= l[i - 1].t))).toBe(true); return t.events.map((e) => e.kind); };
  expect(k({ result: '1-0', reason: 'resign' })).toEqual(['move', 'move', 'move', 'move', 'blunder', 'capture', 'brilliant', 'capture', 'mistake', 'move', 'check', 'castle', 'resign', 'win']);
  expect(k({ result: '1-0', reason: 'timeout' }, 'b').slice(-2)).toEqual(['castle', 'loss']); expect(k({ result: '1/2-1/2', reason: 'agreement' }).pop()).toBe('draw'); expect(k({ result: '*' }).pop()).toBe('castle');
});
test('ovozli video chiqadi: rasm ham, tovush ham bor', async () => {
  const S = require('../src/play/tahlil/sound'); const V = require('../src/play/tahlil/video');
  const wav = await S.mix(6, ['move', 'capture', 'castle', 'check', 'mistake', 'blunder', 'brilliant', 'resign'].map((kind, i) => ({ kind, t: 0.1 + i * 0.25 })).concat({ kind: 'win', t: 2.4 }), V.ffmpegPath());
  expect(wav.length).toBe(44 + 6 * 44100 * 4); const at = (t) => { let m = 0; for (let i = 0; i < 4000; i++) m = Math.max(m, Math.abs(wav.readInt16LE(44 + (Math.round(t * 44100) + i) * 4))); return m; };
  for (let i = 0; i < 8; i++) expect(at(0.1 + i * 0.25)).toBeGreaterThan(1500); expect(at(3.5)).toBeGreaterThan(3000); expect(at(0)).toBeLessThan(400);
}, 30000);
test('limit tugaganda ham quruq matn emas: belgisiz partiya animatsiyasi', async () => {
  const an = { gameId: 'dddd1111', evals: [20, 30, -400], names: { w: { name: 'A' }, b: { name: 'B' } }, plies: [['e4', 'e2', 'e4', 'w', 'good'], ['f6', 'f7', 'f6', 'b', 'blunder']].map(([san, from, to, color, cls]) => ({ san, from, to, color, cls, uci: from + to, best: 'e7e5', bestSan: 'e5' })) };
  const dir = path.join(process.env.TAHLIL_DIR, 'p'); const a = await clip.render(an, { outDir: dir, name: 'a' }); const b = await clip.render(an, { outDir: dir, name: 'b', plain: true });
  expect(b.duration).toBeLessThan(a.duration); expect(fs.statSync(b.mp4).size).toBeGreaterThan(3000); expect(an.plies[1].cls).toBe('blunder');
}, 30000);
test('kichik serverda ikki o\'yinchining videosi birma-bir va 720x960 da tayyorlanadi', async () => {
  const ish = require('../src/play/tahlil/clipIsh'); process.env.SERVER_MEMORY_MB = '512'; const real = ish.render; let now = 0; let most = 0; const got = [];
  const spy = jest.spyOn(ish, 'render').mockImplementation(async (r, o) => { now += 1; most = Math.max(most, now); try { const v = await real(r, o); got.push(`${v.width}x${v.height}`); return v; } finally { now -= 1; } });
  try { await Promise.all([run('dddd1111'), run('dddd2222')]); } finally { spy.mockRestore(); delete process.env.SERVER_MEMORY_MB; }
  expect(most).toBe(1); expect(got).toEqual(['720x960', '720x960']);
}, 60000);
test('video alohida jarayonda tayyorlanadi: server band bo\'lmaydi, xato bo\'lsa ham yiqilmaydi', async () => {
  const ish = require('../src/play/tahlil/clipIsh'); const dir = path.join(process.env.TAHLIL_DIR, 'ish');
  const an = { gameId: 'eeee1111', evals: [20, 30, 25], names: { w: { name: 'A' }, b: { name: 'B' } }, plies: [['e4', 'e2', 'e4', 'w'], ['e5', 'e7', 'e5', 'b']].map(([san, from, to, color]) => ({ san, from, to, color, cls: 'good', uci: from + to })) };
  const u = process.cpuUsage(); const t = Date.now(); const v = await ish.render(an, { outDir: dir, name: 'a', maxScale: 1.2 }); const c = process.cpuUsage(u);
  expect(v.width).toBe(720); expect(fs.statSync(v.mp4).size).toBeGreaterThan(3000); expect((c.user + c.system) / 1000).toBeLessThan((Date.now() - t) * 0.5);
  await expect(ish.render({ ...an, plies: [] }, { outDir: dir, name: 'b' })).rejects.toThrow("yurish yo'q");
}, 30000);
test('server sust bo\'lsa: kadrlar siyraklashadi, video baribir chiqadi va davomiyligi o\'zgarmaydi', async () => {
  const cp = require('child_process'); const V = require('../src/play/tahlil/video'); const c = new Chess();
  const plies = moves.map((m, i) => { const v = c.move(m); return { ply: i, san: v.san, from: v.from, to: v.to, color: v.color, cls: i % 5 === 3 ? 'blunder' : 'good' }; });
  const rec = { gameId: 'sust', plies, evals: moves.map(() => 20).concat(20), names: { w: { name: 'Ali' }, b: { name: 'Vali' } }, result: '1-0', reason: 'resign' };
  const count = (f) => Number(/frame=\s*(\d+)(?![\s\S]*frame=)/.exec(cp.spawnSync(V.ffmpegPath(), ['-i', f, '-map', '0:v', '-vsync', 'passthrough', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1]);
  const o = { outDir: process.env.TAHLIL_DIR, maxScale: 0.9 }; const full = await clip.render(rec, { ...o, name: 'toliq' }); const lite = await clip.render(rec, { ...o, name: 'yengil', lite: true });
  expect(count(lite.mp4)).toBeLessThan(count(full.mp4) / 2); expect(lite.duration).toBe(full.duration); expect(count(lite.mp4)).toBeGreaterThanOrEqual(moves.length);
}, 60000);
test('birinchi urinish yiqilsa, rasm emas, yengil video ketadi', async () => {
  const I = require('../src/play/tahlil/clipIsh'); const real = I.render; const opts = [];
  const spy = jest.spyOn(I, 'render').mockImplementation((r, o) => { opts.push(o); return opts.length === 1 ? Promise.reject(new Error('video juda uzoq tayyorlandi')) : real(r, o); });
  await run('dddd1111'); spy.mockRestore(); expect(opts.map((o) => !!o.lite)).toEqual([false, true]); expect(sent.map((s) => s.k)).toEqual(['clip']);
}, 60000);
test('oxirida foizlar sanab chiqadi: avval o\'ziniki, keyin raqibniki, har biri "ting-ting" va jarang bilan, natija kuyi undan keyin', () => {
  const rec = { plies: [{ san: 'e4', cls: 'good' }], evals: [], result: '1-0', reason: 'timeout', white: { acc: 91.2 }, black: { acc: 40 } };
  const t = clip.timeline(rec, { viewer: 'b', card: true }); const kinds = t.events.map((e) => e.kind).filter((k, i, l) => k !== l[i - 1]);
  expect(kinds).toEqual(['move', 'tick', 'ding', 'tick', 'ding', 'loss']); expect(t.events.every((e, i, l) => e.t < t.total && (!i || e.t >= l[i - 1].t))).toBe(true);
  expect(t.frames.filter((f) => f.up === 1 && f.must)).toHaveLength(1); // sust serverda ham karta kuy bilan birga chiqadi
  const r = t.frames.filter((f) => f.r).map((f) => f.r.v); expect(r[0]).toEqual([0, 0]); expect(r[r.length - 1]).toEqual([1, 1]); expect(r.every(([a, b]) => b === 0 || a === 1)).toBe(true);
  expect(clip.timeline({ ...rec, white: {} }, { card: true }).frames.some((f) => f.r)).toBe(false); expect(clip.timeline(rec, {}).frames.some((f) => f.r)).toBe(false);
});
