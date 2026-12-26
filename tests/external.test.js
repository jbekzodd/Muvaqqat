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

  describe('tez kuzatuvchi', () => {
    let t; let got; let st; let games; let calls;
    const make = (over = {}) => X.watcher({
      isAllowed: async (pid) => pid !== 'FREE', onGame: async (pid, g) => { got.push([pid, g.id]); },
      now: () => t, wait: async (ms) => { t += ms; },
      api: {
        status: async (users) => { calls.push(['status', ...users]); return new Map(Object.entries(st)); },
        lichess: async (u, since) => { calls.push(['lichess', u]); return games.filter((g) => g.at > since); },
        chesscom: async (u, since) => { calls.push(['chesscom', u]); return games.filter((g) => g.at > since); }, ...over
      }
    });
    beforeEach(() => {
      t = 1e6; got = []; games = []; calls = []; st = { ali: { playing: false } };
      store.setMeta('ext', 'P1', { lichess: { user: 'Ali', since: 100 } });
      store.setMeta('ext', 'FREE', { lichess: { user: 'Vali', since: 100 }, chesscom: { user: 'Vali', since: 100 } });
    });

    test('Lichess: partiya tugashi bilan olinadi, ro\'yxatga kechikib tushsa qayta so\'raladi', async () => {
      const w = make({ lichess: async (u, since) => { calls.push(['lichess', u]); return t >= 1e6 + 8000 + 3000 ? [{ id: 'g1', at: 500 }].filter((g) => g.at > since) : []; } });
      st = { ali: { playing: true, gameId: 'g1' } };
      await w.tickLichess(); // birinchi ko'rish: to'liq tekshiruv, hali yangi partiya yo'q
      expect(got).toEqual([]);
      t = 1e6 + 8000; st = { ali: { playing: false } };
      await w.tickLichess();
      expect(got).toEqual([['P1', 'g1']]);
      expect(X.linksOf('P1').lichess.since).toBe(500);
      const n = calls.filter((c) => c[0] === 'lichess').length;
      t += 8000; await w.tickLichess(); // o'ynamayapti — partiyalar qayta so'ralmaydi, xabar takrorlanmaydi
      expect(calls.filter((c) => c[0] === 'lichess')).toHaveLength(n);
      expect(got).toHaveLength(1);
      expect(calls.flat()).not.toContain('Vali'); // Max emas — tekshirilmaydi
    });

    test('Lichess: partiya ketidan partiya (o\'yin raqami almashdi) ham ushlanadi', async () => {
      const w = make();
      st = { ali: { playing: true, gameId: 'g1' } }; await w.tickLichess();
      games = [{ id: 'g1', at: 700 }]; st = { ali: { playing: true, gameId: 'g2' } }; t += 8000;
      await w.tickLichess();
      expect(got).toEqual([['P1', 'g1']]);
    });

    test('birdaniga bir nechta partiya: oxirgi 3 tasi, eskidan yangiga; ikkinchi marta kelmaydi', async () => {
      store.setMeta('ext', 'P2', { chesscom: { user: 'Sami', since: 100 } });
      games = [5, 3, 2, 4].map((k) => ({ id: `c${k}`, at: k * 100 }));
      const w = make();
      await w.tickChesscom(); await w.tickChesscom();
      expect(got).toEqual([['P2', 'c3'], ['P2', 'c4'], ['P2', 'c5']]);
      expect(calls.filter((c) => c[1] === 'Vali')).toHaveLength(0);
    });

    test('sayt 429 qaytarsa bir daqiqa to\'xtaydi', async () => {
      let n = 0;
      const w = make({ status: async () => { n++; throw Object.assign(new Error('429'), { status: 429 }); } });
      await w.tickLichess(); t += 8000; await w.tickLichess();
      expect(n).toBe(1);
      t += 65000; await w.tickLichess();
      expect(n).toBe(2);
    });

    test('kutish paytida hisob uzilsa partiya yuborilmaydi', async () => {
      const w = make({ lichess: async () => { X.unlink('P1', 'lichess'); return [{ id: 'x', at: 900 }]; } });
      await w.tickLichess();
      expect(got).toEqual([]);
    });
  });

  test('Chess.com ro\'yxati: ETag bilan so\'raladi, 304 da oldingi partiyalar qoladi', async () => {
    const san = MOVES.split(' ');
    const pgn = `[White "Ali"]\n[Black "Vali"]\n[Result "1-0"]\n\n${san.map((m, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}${m}`).join(' ')} 1-0`;
    const end = Math.floor(Date.now() / 1000);
    const real = global.fetch; const heads = [];
    global.fetch = async (url, o) => {
      if (/\/stats$/.test(url)) return { ok: true, status: 200, json: async () => ({}) };
      if (/\/pgn$/.test(url)) return { ok: true, status: 200, text: async () => '' };
      heads.push(o.headers['If-None-Match'] || null);
      if (o.headers['If-None-Match'] === 'e1') return { ok: false, status: 304 };
      return { ok: true, status: 200, headers: new Map([['etag', 'e1']]), json: async () => ({ games: [{ pgn, uuid: 'u', rules: 'chess', time_control: '60', end_time: end, white: { username: 'Ali', result: 'win' }, black: { username: 'Vali', result: 'resigned' } }] }) };
    };
    try {
      for (const id of ['A', 'B']) store.setMeta('ext', id, { chesscom: { user: 'Ali', since: end * 1000 - 5000 } });
      const got = [];
      await X.watcher({ onGame: async (pid, g) => got.push([pid, g.extId]) }).tickChesscom();
      expect(heads).toEqual([null, 'e1']);
      expect(got).toEqual([['A', 'u'], ['B', 'u']]);
    } finally { global.fetch = real; }
  });

  test("Chess.com JSON ro'yxati kechiksa, partiya PGN faylidan olinadi va ikkinchi marta yuborilmaydi", async () => {
    const san = MOVES.split(' '); const end = Math.floor(Date.now() / 1000) - 5; const iso = new Date(end * 1000).toISOString();
    const one = (o = {}) => `[Event "Live Chess"]\n[White "Ali"]\n[Black "Vali"]\n[Result "0-1"]\n${o.variant ? '[Variant "Chess960"]\n' : ''}[WhiteElo "1900"]\n[BlackElo "1950"]\n[TimeControl "60"]\n[Termination "Vali won on time"]\n[EndDate "${iso.slice(0, 10).replace(/-/g, '.')}"]\n[EndTime "${iso.slice(11, 19)}"]\n[Link "https://www.chess.com/game/live/${o.id || 'aa-bb-cc'}"]\n\n${san.map((m, i) => `${i % 2 ? `${(i + 1) / 2}...` : `${i / 2 + 1}.`} ${m} {[%clk 0:00:${58 - i}]}`).join(' ')} 0-1\n`;
    const real = global.fetch; const urls = []; let json = []; let pgn = '';
    global.fetch = async (url) => {
      urls.push(url);
      if (/\/stats$/.test(url)) return { ok: true, status: 200, json: async () => ({ chess_bullet: { last: { date: end } } }) };
      if (/\/pgn$/.test(url)) return { ok: true, status: 200, text: async () => pgn };
      return { ok: true, status: 200, headers: new Map(), json: async () => ({ games: json }) };
    };
    try {
      store.setMeta('ext', 'Q', { chesscom: { user: 'ALI', since: end * 1000 - 60000 } });
      const got = []; const w = X.watcher({ onGame: async (pid, g) => got.push(g) });
      await w.tickChesscom(); expect(got).toHaveLength(0); // hali hech qayerda yo'q
      pgn = `${one({ variant: true, id: 'x9' })}\n${one()}`;
      await w.tickChesscom();
      expect(got).toHaveLength(1);
      expect(got[0]).toMatchObject({ extId: 'aa-bb-cc', me: 'w', result: '0-1', reason: 'timeout', tc: '1+0', at: end * 1000, white: { name: 'Ali', rating: 1900 } });
      expect(got[0].times.every((x) => x != null)).toBe(true);
      json = [{ pgn: one(), uuid: 'aa-bb-cc', rules: 'chess', time_control: '60', end_time: end, white: { username: 'Ali', result: 'timeout' }, black: { username: 'Vali', result: 'win' } }];
      await w.tickChesscom(); expect(got).toHaveLength(1);
      const n = urls.filter((u) => /\/pgn$/.test(u)).length; await w.tickChesscom(); await w.tickChesscom();
      expect(urls.filter((u) => /\/pgn$/.test(u)).length).toBe(n); // yangi partiya bo'lmasa, katta fayl qayta-qayta yuklanmaydi
    } finally { global.fetch = real; }
  });

  test('ulash/uzish', () => {
    store.setMeta('ext', 'P3', { lichess: { user: 'A', since: 1 }, chesscom: { user: 'B', since: 1 } });
    X.unlink('P3', 'lichess');
    expect(X.linksOf('P3')).toEqual({ chesscom: { user: 'B', since: 1 } });
    X.unlink('P3', 'chesscom');
    expect(store.meta('ext', 'P3')).toBeNull();
  });
});
