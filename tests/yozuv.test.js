/** Dars yozuvi: rozilik sukut bo'yicha "yo'q", o'quvchilarga faqat ustoz tasdig'idan keyin ketadi, bo'lak ikki marta yuborilmaydi. */
const { Readable } = require('stream');
const fs = require('fs');

const mockKv = new Map();
jest.mock('../src/services/kv', () => ({
  get: async (ns, k) => (mockKv.has(`${ns}|${k}`) ? JSON.parse(mockKv.get(`${ns}|${k}`)) : null),
  put: async (ns, k, d) => { mockKv.set(`${ns}|${k}`, JSON.stringify(d)); },
  many: async () => ({}),
  all: async (ns) => [...mockKv].filter(([k]) => k.startsWith(`${ns}|`)).map(([k, d]) => ({ key: k.split('|')[1], data: JSON.parse(d) }))
}));
const mockTg = { sendVideo: jest.fn(async (_c, s) => { s.source.destroy(); return { video: { file_id: 'F' } }; }), sendMessage: jest.fn(async () => ({})) };
jest.mock('../src/bot', () => ({ bot: { telegram: mockTg } }));
jest.mock('../src/services/staff', () => ({ byId: async () => ({ telegram_id: 900 }), owner: async () => ({ telegram_id: 1 }) }));
let mockLesson = 0;
const mockSchool = { saveVideoDraft: jest.fn(async () => ({ id: `v${(mockLesson += 1)}` })), updateVideo: jest.fn(async () => ({})), deliverVideo: jest.fn(async () => ({})) };
jest.mock('../src/services/school', () => mockSchool);
jest.mock('../src/services/groups', () => ({ get: async () => ({ memberIds: ['a', 'b', 'c'] }) }));
const mockStudents = [{ id: 'a', name: 'Aziza', telegram_id: 11 }, { id: 'b', name: 'Bobur', telegram_id: 12 }, { id: 'c', name: 'Dono', telegram_id: null }];
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ select: () => ({ in: async (_c, ids) => ({ data: mockStudents.filter((s) => ids.includes(s.id)), error: null }) }) }) } }));
jest.mock('../src/play/tahlil/video', () => ({ ffmpegPath: () => mockBin }));
const mockBin = require('path').join(require('os').tmpdir(), `soxta-ffmpeg-${process.pid}`);

const rozilik = require('../src/services/rozilik');
const Y = require('../src/class/yozuv');
const host = { h: 't1', g: 'g1', t: 'Dars' };
const body = (n = 5000) => Readable.from([Buffer.alloc(n)]);
const ID = 'abcdef012345';

beforeAll(() => { fs.writeFileSync(mockBin, '#!/bin/sh\nfor a; do o=$a; done\necho video > "$o"\n', { mode: 0o755 }); });
afterAll(() => fs.rmSync(mockBin, { force: true }));
beforeEach(() => { mockKv.clear(); jest.clearAllMocks(); });

test("rozilik: javob bermagan o'quvchi rozi emas, rozi bo'lish uchun kim va ism shart", async () => {
  expect(await rozilik.allows('a')).toBe(false);
  await expect(rozilik.set('a', { ok: true })).rejects.toThrow(/Kim/);
  await expect(rozilik.set('a', { ok: true, who: 'ota-ona', name: ' ' })).rejects.toThrow(/ism/);
  await rozilik.set('a', { ok: true, who: 'ota-ona', name: 'Dilbar Karimova' });
  expect(await rozilik.allows('a')).toBe(true);
  await rozilik.set('a', { ok: false });
  expect(await rozilik.of('a')).toEqual({ answered: true, ok: false, who: null, name: null });
});

test("matn o'zgarsa eski rozilik hisobga o'tmaydi", () => {
  expect(rozilik._test.isYes({ v: rozilik.VERSION - 1, ok: true })).toBe(false);
  expect(rozilik._test.view({ v: rozilik.VERSION - 1, ok: true }).answered).toBe(false);
});

test("bo'lak faqat ustozga ketadi, qayta yuborilsa ikkinchi marta ketmaydi", async () => {
  await Y.part(body(), host, { id: ID, no: 1, dur: 60, people: ['a'] });
  await new Promise(setImmediate);
  expect(await Y.part(body(), host, { id: ID, no: 1, dur: 60 })).toEqual({ ok: true, again: true });
  expect(mockTg.sendVideo).toHaveBeenCalledTimes(1);
  expect(mockTg.sendVideo.mock.calls[0][0]).toBe(900);
  expect(mockSchool.deliverVideo).not.toHaveBeenCalled();
  expect(mockSchool.updateVideo).not.toHaveBeenCalled();
});

test("noto'g'ri raqam, bo'sh va juda katta bo'lak, boshqa ustozning yozuvi olinmaydi", async () => {
  await expect(Y.part(body(), host, { id: '../x', no: 1 })).rejects.toThrow(/raqami/);
  await expect(Y.part(body(10), host, { id: ID, no: 1 })).rejects.toThrow(/bo'sh/);
  const big = Readable.from((function* g() { for (let i = 0; i < 50; i += 1) yield Buffer.alloc(1048576); }()));
  await expect(Y.part(big, host, { id: ID, no: 1 })).rejects.toMatchObject({ status: 413 });
  await Y.part(body(), host, { id: ID, no: 1 });
  await expect(Y.part(body(), { ...host, h: 't2' }, { id: ID, no: 2 })).rejects.toMatchObject({ status: 403 });
  expect(mockTg.sendVideo).toHaveBeenCalledTimes(1);
});

test("o'quvchilarga faqat o'sha ustoz yoki ega bosgandan keyin, bir marta ketadi", async () => {
  await Y.part(body(), host, { id: ID, no: 1 }); await Y.part(body(), host, { id: ID, no: 2 });
  expect(await Y.finish(host, ID)).toEqual({ ok: true, parts: 2 }); await Y.finish(host, ID);
  expect(mockTg.sendMessage).toHaveBeenCalledTimes(1);
  await expect(Y.decide({ id: 't2', role: 'teacher' }, ID, true)).rejects.toMatchObject({ status: 403 });
  await expect(Y.decide(null, ID, true)).rejects.toMatchObject({ status: 403 });
  expect(mockSchool.deliverVideo).not.toHaveBeenCalled();
  expect(await Y.decide({ id: 't1', role: 'teacher' }, ID, true)).toEqual({ sent: 2, missed: ['Dono'] });
  expect(await Y.decide({ id: 't1', role: 'teacher' }, ID, true)).toMatchObject({ again: true });
  expect(mockSchool.deliverVideo).toHaveBeenCalledTimes(4);
});

test('"Yubormaslik" bosilsa hech kimga ketmaydi', async () => {
  await Y.part(body(), host, { id: ID, no: 1 });
  expect(await Y.decide({ id: 't1', role: 'teacher' }, ID, false)).toEqual({ no: true });
  expect(mockSchool.deliverVideo).not.toHaveBeenCalled();
});

test("90 kundan o'tgan yozuv o'quvchilarga yopiladi, yangisi qoladi", async () => {
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  mockKv.set('yozuv|eski', JSON.stringify({ st: 'sent', at: ago(91), parts: { 1: 'v-eski' } }));
  mockKv.set('yozuv|yangi', JSON.stringify({ st: 'sent', at: ago(10), parts: { 1: 'v-yangi' } }));
  await Y.cleanup(); await Y.cleanup();
  expect(mockSchool.updateVideo.mock.calls).toEqual([['v-eski', { published: false }]]);
});
