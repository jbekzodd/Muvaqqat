// AI yordamchi: limit, rasm/matn yuborish, guruhda kimga qaratilgani.
// Haqiqiy AI'ga ham, bazaga ham ulanmaydi.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';

const log = [];
jest.mock('../src/config/database', () => ({
  supabase: {
    from: () => ({
      select: () => ({ like: (k, pat) => Promise.resolve({ count: log.filter((x) => x.startsWith(pat.replace('%', ''))).length, error: null }) }),
      insert: (row) => { log.push(row.key); return Promise.resolve({ error: null }); }
    })
  }
}));

const ai = require('../src/services/aiHelper');
const calls = [];
ai._setClient({ beta: { messages: { create: async (body) => { calls.push(body); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Otga qarang.' }] }; } } } });

test('savol va rasm yuboriladi, javob qaytadi', async () => {
  const r = await ai.ask({ tgId: 7, text: 'Qanday yuraman?', image: { data: 'AAA', mediaType: 'image/jpeg' } });
  expect(r.ok).toBe(true);
  expect(r.text).toBe('Otga qarang.');
  const body = calls[0];
  expect(body.messages[0].content[0].type).toBe('image');
  expect(body.system).toMatch(/AYTMA/);
  expect(body.fallbacks).toBe('default');
});

test('kunlik limit ishlaydi', async () => {
  for (let i = 0; i < ai.DAILY_LIMIT; i++) log.push(`ai:9:${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())}:${i}`);
  const r = await ai.ask({ tgId: 9, text: 'x' });
  expect(r).toEqual({ ok: false, reason: 'limit' });
});

test('guruhda faqat /ai, eslatish yoki botga javob qaratilgan', () => {
  const h = require('../src/bot/aiHandler');
  const base = { botInfo: { id: 1, username: 'LivoChess_bot' }, from: { id: 5 } };
  const g = (message) => ({ ...base, chat: { type: 'supergroup' }, message });
  expect(h.addressed(g({ text: 'salom hammaga' }))).toBe(false);
  expect(h.addressed(g({ text: '/ai bu nima?' }))).toBe(true);
  expect(h.addressed(g({ text: '@livochess_bot yordam bering' }))).toBe(true);
  expect(h.addressed(g({ text: 'tushunmadim', reply_to_message: { from: { id: 1 } } }))).toBe(true);
  expect(h.addressed(g({ photo: [{}], caption: 'mana' }))).toBe(false);
  expect(h.addressed(g({ photo: [{}], caption: '/ai tekshiring' }))).toBe(true);
  const p = (message) => ({ ...base, chat: { type: 'private' }, message });
  expect(h.addressed(p({ text: 'salom' }))).toBe(false);
  expect(h.addressed(p({ photo: [{}] }))).toBe(true);
  h._modes.set(5, Date.now() + 60000);
  expect(h.addressed(p({ text: 'salom' }))).toBe(true);
});

describe('Gemini birinchi, tugasa Claude', () => {
  const hits = [];
  let mode = 'ok';
  beforeAll(() => {
    process.env.GEMINI_API_KEY = 'test-gemini';
    ai._setFetch(async (url, opt) => {
      hits.push({ url, body: JSON.parse(opt.body), key: opt.headers['x-goog-api-key'] });
      if (mode === 'limit') return { ok: false, status: 429, json: async () => ({}) };
      if (mode === 'blocked') return { ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) };
      return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Filga qarang.' }] } }] }) };
    });
  });
  afterAll(() => { delete process.env.GEMINI_API_KEY; });

  test('navbat: gemini, claude', () => {
    expect(ai.providers()).toEqual(['gemini', 'claude']);
  });

  test('Gemini javob beradi, rasm ham yuboriladi', async () => {
    calls.length = 0; hits.length = 0; mode = 'ok';
    const r = await ai.ask({ tgId: 21, text: 'Tekshiring', image: { data: 'BBB', mediaType: 'image/png' } });
    expect(r).toMatchObject({ ok: true, provider: 'gemini', text: 'Filga qarang.' });
    expect(hits[0].url).toContain(`${ai.GEMINI_MODELS[0]}:generateContent`);
    expect(hits[0].key).toBe('test-gemini');
    expect(hits[0].body.contents[0].parts[0].inline_data).toEqual({ mime_type: 'image/png', data: 'BBB' });
    expect(hits[0].body.systemInstruction.parts[0].text).toMatch(/AYTMA/);
    expect(calls.length).toBe(0);
  });

  test('Gemini limiti tugasa (429), ikkinchi modelni sinab, Claude javob beradi', async () => {
    calls.length = 0; hits.length = 0; mode = 'limit';
    const r = await ai.ask({ tgId: 22, text: 'Savol' });
    expect(r).toMatchObject({ ok: true, provider: 'claude', text: 'Otga qarang.' });
    expect(hits.length).toBe(ai.GEMINI_MODELS.length);
    expect(calls.length).toBe(1);
  });

  test('Gemini rad etsa ham Claude sinab ko\'riladi', async () => {
    calls.length = 0; mode = 'blocked';
    const r = await ai.ask({ tgId: 23, text: 'Savol' });
    expect(r.provider).toBe('claude');
  });
});

describe('Gemini bo\'lmasa, bepul Mistral javob beradi', () => {
  const hits = [];
  beforeAll(() => {
    process.env.MISTRAL_API_KEY = 'test-mistral';
    ai._setFetch(async (url, opt) => {
      hits.push({ url, body: JSON.parse(opt.body), auth: opt.headers.Authorization });
      return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'Ruxga qarang.' } }] }) };
    });
  });
  afterAll(() => { delete process.env.MISTRAL_API_KEY; });

  test('navbat: mistral, claude', () => {
    expect(ai.providers()).toEqual(['mistral', 'claude']);
  });

  test('Mistral rasm va savolni oladi', async () => {
    calls.length = 0; hits.length = 0;
    const r = await ai.ask({ tgId: 31, text: 'Tekshiring', image: { data: 'CCC', mediaType: 'image/jpeg' } });
    expect(r).toMatchObject({ ok: true, provider: 'mistral', text: 'Ruxga qarang.' });
    expect(hits[0].url).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(hits[0].auth).toBe('Bearer test-mistral');
    expect(hits[0].body.messages[0].content).toMatch(/AYTMA/);
    expect(hits[0].body.messages[1].content[0].image_url).toBe('data:image/jpeg;base64,CCC');
    expect(calls.length).toBe(0);
  });
});

describe('Navbat vazifaga qarab: matn va rasm, limitga yetgani chetga', () => {
  beforeAll(() => { process.env.GEMINI_API_KEY = 'g'; process.env.MISTRAL_API_KEY = 'm'; process.env.GROQ_API_KEY = 'q'; ai._cooling.clear(); });
  afterAll(() => { delete process.env.GEMINI_API_KEY; delete process.env.MISTRAL_API_KEY; delete process.env.GROQ_API_KEY; ai._cooling.clear(); });

  test('matn: Gemini, Groq, Mistral; rasm: Gemini, Mistral, Groq', () => {
    expect(ai.providers()).toEqual(['gemini', 'groq', 'mistral', 'claude']);
    expect(ai.providers(true)).toEqual(['gemini', 'mistral', 'groq', 'claude']);
  });

  test('Gemini limitga yetsa, keyingi savollar Groq bilan boshlanadi', async () => {
    const seen = [];
    ai._setFetch(async (url) => {
      seen.push(url.split('/')[2]);
      if (url.includes('googleapis')) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'Otga qarang.' } }] }) };
    });
    const r1 = await ai.ask({ tgId: 31, text: 'Savol' });
    expect(r1.provider).toBe('groq');
    expect(ai.providers()[0]).toBe('groq');
    seen.length = 0;
    const r2 = await ai.ask({ tgId: 31, text: 'Yana savol' });
    expect(r2.provider).toBe('groq');
    expect(seen).toEqual(['api.groq.com']);
  });

  test('shaxmatdan boshqa mavzuga javob bermaslik qoidasi bor', () => {
    expect(ai.SYSTEM).toMatch(/faqat shaxmat bo'yicha yordam beraman/);
  });
});
