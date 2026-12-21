jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ upsert: async () => ({ error: null }), select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }));
jest.mock('../src/utils/logger', () => ({ info: () => {}, warn: () => {}, error: () => {}, success: () => {} }));
const K = require('../public/play/play-kit.js');
const profile = require('../src/play/botProfile');

describe('Vaqt tanlash', () => {
  test('daqiqa va qoʻshimcha soniya hamma kombinatsiyasi bor', () => {
    expect(K.MINUTES).toEqual([1, 3, 5, 10, 15, 30]);
    expect(K.INCS).toEqual([0, 2, 5]);
    expect(K.PICKER).toHaveLength(18);
    for (const m of K.MINUTES) for (const i of K.INCS) expect(K.isValidTc(m * 60, i)).toBe(true);
  });
  test('eski tanlovlar ham haqiqiy, notoʻgʻrisi yoʻq', () => {
    expect(K.isValidTc(300, 3)).toBe(true);
    expect(K.isValidTc(900, 10)).toBe(true);
    expect(K.isValidTc(420, 0)).toBe(false);
    expect(K.isValidTc(300, 1)).toBe(false);
    expect(new Set(K.TIME_CONTROLS.map((c) => c.join('+'))).size).toBe(K.TIME_CONTROLS.length);
  });
  test('saqlangan tanlov tanlagichga moslanadi', () => {
    expect(K.normalizeTc([300, 3])).toEqual([300, 2]);
    expect(K.normalizeTc([900, 10])).toEqual([900, 5]);
    expect(K.normalizeTc([1800, 0])).toEqual([1800, 0]);
    expect(K.normalizeTc(null)).toEqual([300, 0]);
    expect(K.normalizeTc(['x', 1])).toEqual([300, 0]);
  });
  test('server ham shu roʻyxatni ishlatadi', () => {
    expect(require('../src/play/games').TIME_CONTROLS).toBe(K.TIME_CONTROLS);
  });
});

describe('Chat cheklovi', () => {
  test('10 soniyada 5 tadan koʻp yozib boʻlmaydi', () => {
    const L = K.createChatLimiter();
    let t = 1000;
    for (let i = 0; i < 5; i++) { expect(L.take('g:p', t).ok).toBe(true); t += 800; }
    expect(L.take('g:p', t).ok).toBe(false);
    expect(L.take('g:p', 1000 + 10001).ok).toBe(true);
  });
  test('juda tez ketma-ket va stiker oraligʻi', () => {
    const L = K.createChatLimiter();
    expect(L.take('a', 0).ok).toBe(true);
    expect(L.take('a', 300).ok).toBe(false);
    expect(L.take('b', 0, true).ok).toBe(true);
    const r = L.take('b', 1000, true);
    expect(r.ok).toBe(false); expect(r.wait).toBe(1000);
    expect(L.take('b', 1000, false).ok).toBe(true);
    expect(L.take('b', 2100, true).ok).toBe(true);
  });
  test('har oʻyinchi alohida sanaladi', () => {
    const L = K.createChatLimiter({ max: 1 });
    expect(L.take('g:1', 0).ok).toBe(true);
    expect(L.take('g:2', 0).ok).toBe(true);
    expect(L.take('g:1', 5000).ok).toBe(false);
  });
  test('stikerlar va iboralar', () => {
    expect(K.QUICK.length).toBeGreaterThanOrEqual(6);
    expect(K.QUICK.length).toBeLessThanOrEqual(10);
    expect(K.stickerById('gg')?.t).toBeTruthy();
    expect(K.stickerById('yoq')).toBeNull();
    expect(new Set(K.STICKERS.map((s) => s.id)).size).toBe(K.STICKERS.length);
  });
});

describe('Oʻyin chatida stiker va spam', () => {
  const games = require('../src/play/games');
  const g = { id: 'tchat1', whiteId: 'w', blackId: 'b', chat: [], status: 'active' };
  test('stiker yuboriladi, notanish stiker eʼtiborsiz qoladi, tez yozish toʻxtatiladi', async () => {
    const sent = [];
    games.events.on('chat', (_, m) => sent.push(m));
    await games.chat(g, { id: 'w', name: 'Ali' }, '', 'omad');
    expect(sent[0]).toMatchObject({ sticker: 'omad', text: 'Omad!' });
    await games.chat(g, { id: 'w', name: 'Ali' }, '', 'boshqa');
    expect(sent).toHaveLength(1);
    await expect(games.chat(g, { id: 'w', name: 'Ali' }, 'salom')).rejects.toThrow('Juda tez');
    await games.chat(g, { id: 'b', name: 'Vali' }, 'salom');
    expect(sent).toHaveLength(2);
  });
});

describe('Oʻyin boshidagi ovoz', () => {
  test('navbat bilan aylanadi va rangga mos', () => {
    const w = new Set(); const b = new Set();
    for (let n = 0; n < 10; n++) { w.add(K.pickStartLine('white', n)); b.add(K.pickStartLine('black', n)); }
    expect(w.has('32-start-oq')).toBe(true); expect(w.has('33-start-qora')).toBe(false);
    expect(b.has('33-start-qora')).toBe(true); expect(b.has('32-start-oq')).toBe(false);
    expect(w.size).toBe(5);
    expect(K.pickStartLine('white', 0)).not.toBe(K.pickStartLine('white', 1));
  });
  test('har gap ovozlar roʻyxatida bor', () => {
    const voice = require('../src/play/voice');
    for (const l of K.START_LINES) expect(voice.isKey(l.key)).toBe(true);
    expect(K.START_LINES.length).toBeGreaterThanOrEqual(5);
  });
});

describe('Katakni top', () => {
  test('bosqichga qarab vaqt', () => {
    expect(K.cgSeconds(1)).toBe(60);
    expect(K.cgSeconds(2)).toBe(45);
    expect(K.cgSeconds(3)).toBe(45);
    expect(K.cgSeconds(0)).toBe(60);
    expect(K.cgGoalText(1)).toContain('60 soniyada 10 ta');
  });
  test('rekord har bosqich uchun alohida', () => {
    let r = {};
    r = K.cgRecord(r, 1, 8); expect(r).toEqual({ 1: 8 });
    expect(K.cgRecord(r, 1, 7)).toBeNull();
    r = K.cgRecord(r, 2, 3); expect(r).toEqual({ 1: 8, 2: 3 });
  });
});

describe('Yoʻl-yoʻlakay', () => {
  test('har bosqich yechiladi va par toʻgʻri', () => {
    for (const lv of K.ROAD) {
      expect(K.roadSolve(lv)).toBe(lv.par);
      expect(K.roadDanger(lv).has(lv.to)).toBe(false);
    }
  });
  test('xavf va yurishlar', () => {
    const lv = { p: 'r', from: 'a1', to: 'a8', enemies: [['r', 'h4']] };
    const d = K.roadDanger(lv);
    expect(d.has('a4')).toBe(true); expect(d.has('h8')).toBe(true); expect(d.has('b5')).toBe(false);
    // Rux a4 ga yura oladi (xavfli bo'lsa ham), lekin qora dona ustidan o'tolmaydi
    const m = K.roadMoves({ p: 'r', from: 'a1', to: 'a8', enemies: [['n', 'a3']] }, 'a1');
    expect(m).toContain('a2'); expect(m).not.toContain('a3'); expect(m).not.toContain('a4');
    expect(K.roadSolve(lv)).toBe(1); // xavfli katak ustidan o'tish mumkin, faqat to'xtab bo'lmaydi
    expect(K.roadFen(lv, 'a1')).toBe('8/8/8/8/7r/8/8/R7 w - - 0 1');
  });
});

describe('Bot profili', () => {
  test('matnlar Telegram chegarasida', () => {
    for (const p of Object.values(profile.PROFILE)) {
      expect(p.short.length).toBeLessThanOrEqual(profile.LIMITS.short);
      expect(p.description.length).toBeLessThanOrEqual(profile.LIMITS.description);
    }
  });
  test('faqat farq qilsa yangilanadi', () => {
    expect(profile.plan({})).toHaveLength(6);
    const same = Object.fromEntries(Object.entries(profile.PROFILE).map(([k, v]) => [k, { short: v.short, description: v.description }]));
    expect(profile.plan(same)).toHaveLength(0);
    same.ru = { ...same.ru, short: 'eski' };
    expect(profile.plan(same)).toEqual([{ lang: 'ru', kind: 'short', text: profile.PROFILE.ru.short }]);
  });
  test('sync faqat kerakligini yozadi', async () => {
    const calls = [];
    const telegram = { callApi: async (m, q) => { calls.push([m, q]); if (m === 'getMyShortDescription') return { short_description: profile.PROFILE[q.language_code || ''].short }; if (m === 'getMyDescription') return { description: 'eski' }; return true; } };
    const n = await profile.sync(telegram, { warn() {} });
    expect(n).toBe(3);
    expect(calls.filter(([m]) => m === 'setMyDescription')).toHaveLength(3);
    expect(calls.filter(([m]) => m === 'setMyShortDescription')).toHaveLength(0);
  });
});
