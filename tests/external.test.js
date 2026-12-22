const os = require('os');
const path = require('path');

process.env.TAHLIL_DIR = path.join(os.tmpdir(), `livo-ext-test-${process.pid}`);

const X = require('../src/play/tahlil/external');
const store = require('../src/play/tahlil/store');

const MOVES = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+';

describe('Lichess / Chess.com partiyalari', () => {
  beforeEach(() => store._reset());

  test('Lichess JSON → umumiy shakl, soatlardan vaqt', () => {
    const g = X.fromLichess({
      id: 'abcd1234', variant: 'standard', status: 'resign', winner: 'black', rated: true, lastMoveAt: 1000,
      players: { white: { user: { name: 'Ali' }, rating: 1500 }, black: { user: { name: 'Vali' }, rating: 1600 } },
      moves: MOVES, clock: { initial: 180, increment: 2 },
      clocks: [18000, 18000, 17500, 17000, 17300, 16000, 17000, 16100, 16500, 15000, 16400, 14800]
    }, 'vali');
    expect(g.me).toBe('b');
    expect(g.result).toBe('0-1');
    expect(g.reason).toBe('resign');
    expect(g.tc).toBe('3+2');
    expect(g.url).toBe('https://lichess.org/abcd1234/black');
    expect(g.moves).toHaveLength(12);
    // 3-yarim yurish (oq): 180 s → 175 s, +2 s qo'shimcha → 7 s
    expect(g.times[2]).toBe(7000);
    expect(g.lefts[2]).toBe(175000);
  });

  test('qisqa, bekor qilingan yoki boshqa turdagi partiya olinmaydi', () => {
    expect(X.fromLichess({ variant: 'standard', status: 'aborted', moves: MOVES })).toBeNull();
    expect(X.fromLichess({ variant: 'chess960', status: 'mate', moves: MOVES })).toBeNull();
    expect(X.fromLichess({ variant: 'standard', status: 'mate', moves: 'e4 e5' }, 'a')).toBeNull();
  });

  test('Chess.com PGN → umumiy shakl', () => {
    const san = MOVES.split(' ');
    const movetext = san.map((m, i) => `${i % 2 === 0 ? `${i / 2 + 1}. ` : ''}${m} {[%clk 0:0${4 - Math.floor(i / 4)}:5${i % 10}]}`).join(' ');
    const pgn = `[Event "Live Chess"]\n[White "Ali"]\n[Black "Vali"]\n[Result "1-0"]\n\n${movetext} 1-0`;
    const g = X.fromChesscom({
      pgn, url: 'https://www.chess.com/game/live/1', uuid: 'u-1', time_control: '300', rules: 'chess', end_time: 5, rated: true,
      white: { username: 'Ali', rating: 1400, result: 'win' }, black: { username: 'Vali', rating: 1390, result: 'resigned' }
    }, 'ALI');
    expect(g.me).toBe('w');
    expect(g.result).toBe('1-0');
    expect(g.reason).toBe('resign');
    expect(g.tc).toBe('5+0');
    expect(g.moves).toEqual(san);
    expect(g.lefts[0]).toBe(290000);
    expect(g.at).toBe(5000);
  });

  test('pollOnce: faqat Max, oxirgi partiya, vaqt belgisi suriladi', async () => {
    store.setMeta('ext', 'P1', { lichess: { user: 'Ali', since: 100 } });
    store.setMeta('ext', 'P2', { chesscom: { user: 'Vali', since: 100 } });
    const got = [];
    const fetch = {
      lichess: async (u, since) => (since < 300 ? [{ at: 200, id: 'a' }, { at: 300, id: 'b' }] : []),
      chesscom: async () => [{ at: 500, id: 'c' }]
    };
    const n = await X.pollOnce({ isAllowed: async (pid) => pid === 'P1', onGame: async (pid, g) => got.push([pid, g.id]), fetch });
    expect(n).toBe(1);
    expect(got).toEqual([['P1', 'b']]);
    expect(X.linksOf('P1').lichess.since).toBe(300);
    // Ikkinchi aylanishda yangi partiya yo'q
    expect(await X.pollOnce({ isAllowed: async () => true, onGame: async (pid, g) => got.push([pid, g.id]), fetch: { ...fetch, chesscom: async () => [] } })).toBe(0);
  });

  test('ulash/uzish', () => {
    store.setMeta('ext', 'P3', { lichess: { user: 'A', since: 1 }, chesscom: { user: 'B', since: 1 } });
    X.unlink('P3', 'lichess');
    expect(X.linksOf('P3')).toEqual({ chesscom: { user: 'B', since: 1 } });
    X.unlink('P3', 'chesscom');
    expect(store.meta('ext', 'P3')).toBeNull();
  });
});
