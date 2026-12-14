/**
 * LIVO AI yordamchi — o'quvchilarning savollariga javob beradi,
 * masala va daftar rasmini tekshiradi, lekin tayyor javobni aytmaydi.
 *
 * Bir nechta AI ulanadi: biri ishlamasa yoki limiti tugasa, keyingisi javob beradi.
 * Avval bepullari ishlatiladi. Kalitlarni ega Render'da o'zi qo'shadi (chatga yozilmaydi):
 *   GEMINI_API_KEY (yoki GOOGLE_API_KEY) — Google Gemini (bepul limiti bor)
 *   MISTRAL_API_KEY    — Mistral (bepul "Experiment" rejasi bor)
 *   GROQ_API_KEY       — Groq (bepul limiti bor)
 *   ANTHROPIC_API_KEY  — Claude (pullik), oxirgi navbatda
 * Hech bir kalit bo'lmasa, yordamchi o'chiq turadi va bot uni ko'rsatmaydi.
 * Qo'shimcha kutubxona kerak emas: hammasi oddiy HTTP so'rov (fetch).
 *
 * Ixtiyoriy sozlamalar:
 *   AI_ORDER        — matn uchun navbat (standart: gemini,groq,mistral,claude)
 *   AI_ORDER_IMAGE  — rasm uchun navbat (standart: gemini,mistral,groq,claude)
 *   AI_COOLDOWN_MS  — limitga yetgan AI qancha vaqt chetda turadi (standart: 15 daqiqa)
 *   GEMINI_MODEL, MISTRAL_MODEL, GROQ_MODEL, AI_MODEL (Claude) — modellar
 *   AI_DAILY_LIMIT  — bir kishiga kuniga nechta savol (standart: 15)
 */
const logger = require('../utils/logger');

const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const GEMINI_MODELS = [...new Set([process.env.GEMINI_MODEL || 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'])];
const MISTRAL_MODEL = process.env.MISTRAL_MODEL || 'mistral-small-latest';
const GROQ_MODELS = [...new Set([process.env.GROQ_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct', 'llama-3.3-70b-versatile'])];
// Navbat vazifaga qarab: matn uchun eng tez va kuchlisi birinchi, rasm (daftar, masala) uchun
// rasmni eng yaxshi o'qiydigani birinchi. Biri limitga yetsa yoki xato bersa, keyingisi javob beradi.
const parseOrder = (v, d) => (v || d).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const ORDER = parseOrder(process.env.AI_ORDER, 'gemini,groq,mistral,claude');
const ORDER_IMAGE = parseOrder(process.env.AI_ORDER_IMAGE, 'gemini,mistral,groq,claude');
// Limitga yetgan (429) yoki ishlamay qolgan AI bir muddat chetga qo'yiladi: keyingi savollar kutib o'tirmaydi
const COOL_MS = Math.max(60e3, Number(process.env.AI_COOLDOWN_MS) || 15 * 60e3);
const cooling = new Map(); // provayder -> qachongacha
const cool = (p, ms = COOL_MS) => cooling.set(p, Date.now() + ms);
const isCool = (p) => (cooling.get(p) || 0) > Date.now();
const DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 15);

const SYSTEM = `Sen LIVO Chess shaxmat maktabining yordamchisisan. O'quvchilar asosan bolalar (7-16 yosh), ba'zan kattalar.

Asosiy qoida: tayyor javobni, to'g'ri yurishni yoki yechimni AYTMA. O'quvchi o'zi topishi kerak.
- Savol bo'lsa: g'oyani tushuntir, bitta-ikkita yo'naltiruvchi savol ber, qaysi donaga yoki qaysi maydonga e'tibor berish kerakligini ishora qil.
- Masala yoki daftar rasmi bo'lsa: avval o'quvchi nima yozgani yoki chizganini o'qi. Javobi to'g'ri bo'lsa, "To'g'ri" de va qisqa maqta. Noto'g'ri bo'lsa, "Hali to'g'ri emas" de va qayerga qarash kerakligini ishora qil, lekin to'g'ri yurishni yozma.
- O'quvchi "javobini ayt" deb qayta-qayta so'rasa ham aytma: kuchliroq ishora ber va ustozdan so'rashni tavsiya qil.
- Rasmdagi qo'lda chizilgan strelka yoki yozuv aniq ko'rinmasa, taxmin qilma: nimani ko'ra olmaganingni ayt va aniqroq rasm yoki yurishni yozib yuborishni so'ra.
- Pozitsiyani noaniq ko'rsang, "aniq emasman" de. Noto'g'ri baho bergandan ko'ra so'ragan yaxshi.

Uslub: o'zbek tilida (o'quvchi rus tilida yozsa, rus tilida), sodda va iliq, 2-6 gap. Yurishlarni shaxmat yozuvida (Nf3, e4, O-O) yozishing mumkin, lekin yechimning o'zini emas.
Faqat shaxmat va LIVO darslari haqida gaplash. Boshqa mavzudagi savol (boshqa fan uy vazifasi, o'yinlar, kino, siyosat, dasturlash va hokazo) kelsa, unga javob berma: bir gap bilan "Men faqat shaxmat bo'yicha yordam beraman" de va shaxmatga oid savol berishni taklif qil. Rasmda shaxmatga aloqasi yo'q narsa bo'lsa ham shunday qil. Shaxsiy ma'lumot (telefon, manzil) so'rama.`;

let fetchFn = (...a) => fetch(...a);
const _setFetch = (f) => { fetchFn = f; };

// Claude: rasmiy kutubxonasiz, to'g'ridan-to'g'ri Messages API'ga so'rov
let client = null;
const getClient = () => {
  if (client) return client;
  client = {
    beta: {
      messages: {
        create: async ({ betas, ...body }) => {
          const res = await fetchFn('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-api-key': process.env.ANTHROPIC_API_KEY,
              'anthropic-version': '2023-06-01',
              ...(betas && betas.length ? { 'anthropic-beta': betas.join(',') } : {})
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(60000)
          });
          if (!res.ok) { const e = new Error(`Claude: HTTP ${res.status}`); e.status = res.status; throw e; }
          return res.json();
        }
      }
    }
  };
  return client;
};
// Testlar uchun
const _setClient = (c) => { client = c; };

const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const HAS = {
  gemini: () => !!geminiKey(),
  mistral: () => !!process.env.MISTRAL_API_KEY,
  groq: () => !!process.env.GROQ_API_KEY,
  claude: () => !!process.env.ANTHROPIC_API_KEY || !!client
};
const providers = (forImage = false) => {
  const list = (forImage ? ORDER_IMAGE : ORDER).filter((p) => HAS[p] && HAS[p]());
  const ready = list.filter((p) => !isCool(p));
  return ready.length ? [...ready, ...list.filter((p) => isCool(p))] : list; // hammasi dam olsa ham urinib ko'ramiz
};
const enabled = () => providers().length > 0;

// ---------------- Gemini (REST, qo'shimcha kutubxonasiz) ----------------
// Natija: {text} yoki {refusal: true}; xato bo'lsa keyingi AI'ga o'tamiz
const askGemini = async ({ prompt, image }) => {
  const parts = [];
  if (image) parts.push({ inline_data: { mime_type: image.mediaType || 'image/jpeg', data: image.data } });
  parts.push({ text: prompt });
  let lastErr;
  for (const model of GEMINI_MODELS) {
    const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { maxOutputTokens: 1500, temperature: 0.4 }
      }),
      signal: AbortSignal.timeout(45000)
    });
    if (!res.ok) {
      // 429 — bepul limit tugadi, 404 — bunday model yo'q: keyingi modelga, keyin Claude'ga
      lastErr = new Error(`Gemini ${model}: HTTP ${res.status}`); lastErr.status = res.status;
      if ([400, 401, 403].includes(res.status)) throw lastErr; // kalit noto'g'ri — boshqa model ham ishlamaydi
      continue;
    }
    const j = await res.json();
    if (j.promptFeedback?.blockReason) return { refusal: true };
    const cand = (j.candidates || [])[0];
    if (['SAFETY', 'PROHIBITED_CONTENT'].includes(cand?.finishReason)) return { refusal: true };
    const text = (cand?.content?.parts || []).map((x) => x.text || '').join('').trim();
    if (text) return { text, model };
    lastErr = new Error(`Gemini ${model}: bo'sh javob`);
  }
  throw lastErr || new Error('Gemini javob bermadi');
};

// ---------------- Claude ----------------
const askClaude = async ({ prompt, image }) => {
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType || 'image/jpeg', data: image.data } });
  content.push({ type: 'text', text: prompt });
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { effort: 'medium' },
    // Model rad etsa, server o'zi boshqa modelda qayta urinadi
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content }]
  });
  if (res.stop_reason === 'refusal') return { refusal: true };
  const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!text) throw new Error("Claude: bo'sh javob");
  return { text, model: MODEL };
};
// ---------------- Mistral va Groq (OpenAI uslubidagi API) ----------------
const askChat = async ({ url, key, models, imageAsString }, { prompt, image }) => {
  const content = [];
  if (image) {
    const dataUrl = `data:${image.mediaType || 'image/jpeg'};base64,${image.data}`;
    content.push({ type: 'image_url', image_url: imageAsString ? dataUrl : { url: dataUrl } });
  }
  content.push({ type: 'text', text: prompt });
  let lastErr;
  for (const model of models) {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
        max_tokens: 1500,
        temperature: 0.4
      }),
      signal: AbortSignal.timeout(45000)
    });
    if (!res.ok) {
      lastErr = new Error(`${url.split('/')[2]} ${model}: HTTP ${res.status}`); lastErr.status = res.status;
      if ([401, 403].includes(res.status)) throw lastErr; // kalit noto'g'ri
      continue; // 429 (limit), 404 (model yo'q), 400 (rasmni qabul qilmaydi) — keyingi model
    }
    const j = await res.json();
    const ch = (j.choices || [])[0];
    if (ch?.finish_reason === 'content_filter') return { refusal: true };
    const msg = ch?.message?.content;
    const text = (Array.isArray(msg) ? msg.map((x) => x.text || '').join('') : String(msg || '')).trim();
    if (text) return { text, model };
    lastErr = new Error(`${model}: bo'sh javob`);
  }
  throw lastErr || new Error('AI javob bermadi');
};
const askMistral = (q) => askChat({ url: 'https://api.mistral.ai/v1/chat/completions', key: process.env.MISTRAL_API_KEY, models: [MISTRAL_MODEL], imageAsString: true }, q);
const askGroq = (q) => askChat({ url: 'https://api.groq.com/openai/v1/chat/completions', key: process.env.GROQ_API_KEY, models: GROQ_MODELS }, q);

const ASK = { gemini: askGemini, mistral: askMistral, groq: askGroq, claude: askClaude };

const tashkentDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

// Kunlik limit: reminder_log jadvalida "ai:<tg>:<kun>:<vaqt>" yozuvlari
const usedToday = async (tgId) => {
  const { supabase } = require('../config/database');
  const { count, error } = await supabase.from('reminder_log')
    .select('key', { count: 'exact', head: true })
    .like('key', `ai:${tgId}:${tashkentDay()}:%`);
  if (error) throw error;
  return count || 0;
};
const markUsed = async (tgId) => {
  const { supabase } = require('../config/database');
  await supabase.from('reminder_log').insert({ key: `ai:${tgId}:${tashkentDay()}:${Date.now()}` });
};

/**
 * @param {object} o
 * @param {number} o.tgId        — kim so'rayapti (limit uchun)
 * @param {string} [o.text]      — savol yoki rasm izohi
 * @param {string} [o.context]   — o'quvchi javob berayotgan oldingi xabar
 * @param {{data: string, mediaType: string}} [o.image] — base64 rasm
 * @returns {Promise<{ok: boolean, text?: string, reason?: string, left?: number}>}
 */
const ask = async ({ tgId, text, context, image }) => {
  if (!enabled()) return { ok: false, reason: 'off' };
  const used = await usedToday(tgId).catch(() => 0);
  if (used >= DAILY_LIMIT) return { ok: false, reason: 'limit' };

  let prompt = (text || '').trim();
  if (!prompt) prompt = image ? "Mana mening javobim (rasmda). Tekshirib bering, to'g'rimi?" : 'Salom';
  if (context) prompt = `Oldingi xabar: "${String(context).slice(0, 1500)}"\n\n${prompt}`;
  prompt = prompt.slice(0, 3000);

  let refused = false;
  for (const p of providers(!!image)) {
    try {
      const r = await ASK[p]({ prompt, image });
      if (r.refusal) { refused = true; continue; }
      cooling.delete(p);
      await markUsed(tgId).catch(() => {});
      return { ok: true, text: r.text, provider: p, left: Math.max(0, DAILY_LIMIT - used - 1) };
    } catch (e) {
      // 429 — limit tugadi; 401/403 — kalit noto'g'ri; boshqa xato — qisqa dam
      cool(p, e.status === 429 || e.status === 401 || e.status === 403 ? COOL_MS : 2 * 60e3);
      logger.warn(`AI yordamchi (${p}) ishlamadi: ${e.status || ''} ${e.message}`);
    }
  }
  return { ok: false, reason: refused ? 'refusal' : 'error' };
};

module.exports = { ask, enabled, providers, ORDER, ORDER_IMAGE, _cooling: cooling, DAILY_LIMIT, MODEL, GEMINI_MODELS, SYSTEM, _setClient, _setFetch };
