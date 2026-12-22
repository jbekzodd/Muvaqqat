const os = require('os');
const path = require('path');

process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-abandon-test-${process.pid}`);

const { EventEmitter } = require('events');
const mockEvents = new EventEmitter();
const mockFinished = [];
jest.mock('../src/play/games', () => ({
  events: mockEvents,
  abort: jest.fn(async (g, reason) => { g.status = 'aborted'; g.reason = reason; mockFinished.push(['abort', g.id, reason]); }),
  finish: jest.fn(async (g, result, reason) => { g.status = 'finished'; g.result = result; g.reason = reason; mockFinished.push(['finish', g.id, result, reason]); mockEvents.emit('finished', g); })
}));

const AB = require('../src/play/abandon');
const store = require('../src/play/tahlil/store');

const game = (id, moves = 10, extra = {}) => ({ id, status: 'active', whiteId: 'W', blackId: 'B', moves: Array(moves).fill('e4'), ...extra });

beforeEach(() => { jest.useFakeTimers(); mockFinished.length = 0; store._reset(); });
afterEach(() => jest.useRealTimers());
beforeAll(() => AB.init());

describe("O'yindan chiqib ketish", () => {
  test('25 s ichida qaytsa — hech narsa bo\'lmaydi', async () => {
    const g = game('g1');
    AB.away(g, 'white');
    expect(AB.view(g).white).toBeGreaterThan(24000);
    jest.advanceTimersByTime(20000);
    AB.back(g, 'white');
    jest.advanceTimersByTime(10000);
    await Promise.resolve();
    expect(mockFinished).toEqual([]);
    expect(AB.view(g)).toBeNull();
  });

  test('qaytmasa — raqib yutadi', async () => {
    const g = game('g2');
    AB.away(g, 'black');
    await jest.advanceTimersByTimeAsync(AB.WAIT_MS + 10);
    expect(mockFinished).toEqual([['finish', 'g2', '1-0', 'abandon']]);
  });

  test('boshlanmagan o\'yin bekor qilinadi', async () => {
    const g = game('g3', 1);
    AB.away(g, 'white');
    await jest.advanceTimersByTimeAsync(AB.WAIT_MS + 10);
    expect(mockFinished).toEqual([['abort', 'g3', 'abandon']]);
  });

  test('ilova yashirilgani va uzilish birga — ikkalasi ham qaytishi kerak', async () => {
    const g = game('g4');
    AB.away(g, 'white', 'hidden');
    AB.away(g, 'white', 'offline');
    AB.back(g, 'white', 'hidden');
    expect(AB.view(g)).not.toBeNull();
    AB.back(g, 'white', 'offline');
    expect(AB.view(g)).toBeNull();
  });

  test('bot bilan o\'yin va "Boshlash" bosqichida qoida ishlamaydi', () => {
    const b = game('g5', 10, { vsBot: true });
    AB.away(b, 'white');
    expect(AB.view(b)).toBeNull();
    const r = game('g6', 0, { ready: new Set() });
    AB.away(r, 'white');
    expect(AB.view(r)).toBeNull();
  });

  test(`ketma-ket ${AB.STREAK} marta — 10 daqiqa pauza, oddiy o'yin ketma-ketlikni nolga tushiradi`, () => {
    const now = Date.now();
    for (let i = 0; i < AB.STREAK - 1; i++) AB.note('P', true, now);
    expect(AB.pausedUntil('P', now)).toBe(0);
    mockEvents.emit('finished', { id: 'x', whiteId: 'P', blackId: 'Q', reason: 'mate' });
    for (let i = 0; i < AB.STREAK - 1; i++) AB.note('P', true, now);
    expect(AB.pausedUntil('P', now)).toBe(0);
    AB.note('P', true, now);
    expect(AB.pausedUntil('P', now)).toBe(now + AB.PAUSE_MS);
    expect(AB.pausedUntil('P', now + AB.PAUSE_MS + 1)).toBe(0);
  });
});
