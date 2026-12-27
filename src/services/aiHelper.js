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
 *   AI_ORDER        — navbat (standart: gemini,mistral,groq,claude)
 *   GEMINI_MODEL, MISTRAL_MODEL, GROQ_MODEL, AI_MODEL (Claude) — modellar
 *   AI_DAILY_LIMIT  — bir kishiga kuniga nechta savol (standart: 15)
 */
const logger = require('../utils/logger');

const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const GEMINI_MODELS = [...new Set([process.env.GEMINI_MODEL || 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])];
const MISTRAL_MODEL = process.env.MISTRAL_MODEL || 'mistral-small-latest';
const GROQ_MODELS = [...new Set([process.env.GROQ_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'])];
const ORDER = (process.env.AI_ORDER || 'gemini,groq,mistral,claude').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 15);

const SYSTEM = `Sen LIVO Chess shaxmat maktabining yordamchisisan. O'quvchilar asosan bolalar (7-16 yosh), ba'zan kattalar.

Asosiy qoida: tayyor javobni, to'g'ri yurishni yoki yechimni AYTMA. O'quvchi o'zi topishi kerak.
- Savol bo'lsa: g'oyani tushuntir, bitta-ikkita yo'naltiruvchi savol ber, qaysi donaga yoki qaysi maydonga e'tibor berish kerakligini ishora qil.
- Rasm kelsa, avval qanday rasm ekanini aniqla:
  1) Kitob yoki darslik sahifasi (bosma matn, diagrammalar, o'quvchining yozuvi yo'q): bu tekshirish emas. Sahifa nima haqida ekanini o'zbek tilida sodda tushuntir (asosiy g'oya, 2-4 ta muhim fikr, sahifa boshqa tilda bo'lsa o'zbekchaga o'girib), diagrammalarda nimani o'rganish kerakligini ayt. O'quvchidan javob so'rama va "javobingiz ko'rinmayapti" dema.
  2) Bitta pozitsiya (doska rasmi yoki skrinshot): pozitsiyani tasvirlab, nimaga e'tibor berish kerakligini ishora qil.
  3) O'quvchining daftari yoki yechimi (qo'lda yozuv, strelka, belgilangan javob bor): quyidagi tekshirish qoidasi.
  Rasm ostida savol yozilgan bo'lsa, birinchi navbatda o'sha savolga javob ber.
- Daftar yoki yechim rasmi bo'lsa: avval o'quvchi nima yozgani yoki chizganini o'qi. Javobi to'g'ri bo'lsa, "To'g'ri" de va qisqa maqta. Noto'g'ri bo'lsa, "Hali to'g'ri emas" de va qayerga qarash kerakligini ishora qil, lekin to'g'ri yurishni yozma.
- O'quvchi "javobini ayt" deb qayta-qayta so'rasa ham aytma: kuchliroq ishora ber va ustozdan so'rashni tavsiya qil.
- Faqat o'quvchining o'z yozuvi bor rasmda: qo'lda chizilgan strelka yoki yozuv aniq ko'rinmasa, taxmin qilma: nimani ko'ra olmaganingni ayt va aniqroq rasm yoki yurishni yozib yuborishni so'ra.
- Pozitsiyani noaniq ko'rsang, "aniq emasman" de. Noto'g'ri baho bergandan ko'ra so'ragan yaxshi.

Uslub: o'zbek tilida (o'quvchi rus tilida yozsa, rus tilida), sodda va iliq, 2-6 gap. Yurishlarni shaxmat yozuvida (Nf3, e4, O-O) yozishing mumkin, lekin yechimning o'zini emas.
Salom yoki rahmat desa, qisqa va iliq javob ber va shaxmat bo'yicha nima yordam kerakligini so'ra. Faqat shaxmat va darslar haqida gaplash. Boshqa mavzudagi savol kelsa, unga javob berma: bir gap bilan "Men faqat shaxmat bo'yicha yordam beraman" de va shaxmatga oid savol berishni taklif qil. Shaxsiy ma'lumot (telefon, manzil) so'rama.`;

let fetchFn = (...a) => fetch(...a);

// Bitta so'rov uchun vaqt: umumiy muddatdan (deadline) oshmaydi.
// Vaqt tugasa yoki tarmoq uzilsa — xato "skip" bo'ladi va keyingi modelga o'tamiz.
const PER_CALL_MS = 45000;
const timeLeft = (deadline) => (deadline ? deadline - Date.now() : PER_CALL_MS);
const post = async (url, opts, deadline) => {
  const ms = Math.min(PER_CALL_MS, timeLeft(deadline));
  if (ms < 4000) { const e = new Error('vaqt tugadi'); e.skip = true; e.out = true; throw e; }
  try {
    return await fetchFn(url, { ...opts, signal: AbortSignal.timeout(ms) });
  } catch (err) {
    const e = new Error(`${url.split('/')[2]}: ${err.name === 'TimeoutError' || err.name === 'AbortError' ? `${Math.round(ms / 1000)} s ichida javob bermadi` : err.message}`);
    e.skip = true;
    throw e;
  }
};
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
const providers = () => ORDER.filter((p) => HAS[p] && HAS[p]());
const enabled = () => providers().length > 0;

// ---------------- Gemini (REST, qo'shimcha kutubxonasiz) ----------------
// Natija: {text} yoki {refusal: true}; xato bo'lsa keyingi AI'ga o'tamiz
const askGemini = async ({ prompt, image, deadline, system = SYSTEM, temperature = 0.4, max = 1500 }) => {
  const parts = [];
  if (image) parts.push({ inline_data: { mime_type: image.mediaType || 'image/jpeg', data: image.data } });
  parts.push({ text: prompt });
  let lastErr;
  for (const model of GEMINI_MODELS) {
    let res;
    try {
      res = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { maxOutputTokens: max, temperature }
      })
      }, deadline);
    } catch (e) {
      // Sekin model yoki tarmoq: keyingi (tezroq) modelga
      lastErr = new Error(`Gemini ${model}: ${e.message}`);
      if (e.out) break;
      continue;
    }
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
const askClaude = async ({ prompt, image, system = SYSTEM }) => {
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType || 'image/jpeg', data: image.data } });
  content.push({ type: 'text', text: prompt });
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system,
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
const askChat = async ({ url, key, models, imageAsString }, { prompt, image, deadline, system = SYSTEM, temperature = 0.4, max = 1500 }) => {
  const content = [];
  if (image) {
    const dataUrl = `data:${image.mediaType || 'image/jpeg'};base64,${image.data}`;
    content.push({ type: 'image_url', image_url: imageAsString ? dataUrl : { url: dataUrl } });
  }
  content.push({ type: 'text', text: prompt });
  let lastErr;
  for (const model of models) {
    let res;
    try {
      res = await post(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content }],
        max_tokens: max,
        temperature
      })
      }, deadline);
    } catch (e) {
      lastErr = new Error(`${model}: ${e.message}`);
      if (e.out) break;
      continue;
    }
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
  if (!prompt) prompt = image ? "Rasmni ko'rib chiqing. Agar bu mening yechimim bo'lsa, to'g'rimi tekshiring. Agar kitob sahifasi yoki pozitsiya bo'lsa, o'zbek tilida tushuntirib bering." : 'Salom';
  if (context) prompt = `Oldingi xabar: "${String(context).slice(0, 1500)}"\n\n${prompt}`;
  prompt = prompt.slice(0, 3000);

  let refused = false;
  // Hammasi uchun umumiy vaqt: rasm og'irroq, shuning uchun ko'proq
  const deadline = Date.now() + (image ? 110000 : 70000);
  for (const p of providers()) {
    if (timeLeft(deadline) < 4000) break;
    try {
      const r = await ASK[p]({ prompt, image, deadline });
      if (r.refusal) { refused = true; continue; }
      await markUsed(tgId).catch(() => {});
      return { ok: true, text: r.text, provider: p, left: Math.max(0, DAILY_LIMIT - used - 1) };
    } catch (e) {
      logger.warn(`AI yordamchi (${p}) ishlamadi: ${e.status || ''} ${e.message}`);
      lastErrors.set(p, { at: Date.now(), msg: `${e.status || ''} ${e.message}`.trim() });
    }
  }
  return { ok: false, reason: refused ? 'refusal' : 'error' };
};

// Rasmdagi yozuvni aniq o'qish (kitob betidagi javoblar): yordamchi uslubisiz, shu kunlik limit ichida
const READ_SYSTEM = "Sen rasmdagi qo'lyozmani aniq o'qiydigan vositasan. Faqat ko'ringan narsani yozasan, taxmin qilmaysan. So'ralgan JSON'dan boshqa hech narsa yozmaysan.";
const read = async ({ tgId, prompt, image }) => {
  if (!enabled()) return { ok: false, reason: 'off' };
  if (await usedToday(tgId).catch(() => 0) >= DAILY_LIMIT) return { ok: false, reason: 'limit' };
  const deadline = Date.now() + 110000;
  for (const p of providers()) {
    if (timeLeft(deadline) < 4000) break;
    try {
      const r = await ASK[p]({ prompt, image, deadline, system: READ_SYSTEM, temperature: 0, max: 6000 });
      if (r.refusal || !/\[[\s\S]*\]/.test(r.text)) continue;
      await markUsed(tgId).catch(() => {});
      return { ok: true, text: r.text, provider: p };
    } catch (e) { logger.warn(`Rasm o'qish (${p}): ${e.status || ''} ${e.message}`); lastErrors.set(p, { at: Date.now(), msg: `${e.status || ''} ${e.message}`.trim() }); }
  }
  return { ok: false, reason: 'error' };
};

// Ega uchun tekshiruv: har bir AI'ga qisqa savol yuborib, ishlayaptimi yoki qanday xato berayotganini ko'rsatadi
const lastErrors = new Map();
const diagnose = async () => {
  const out = [];
  for (const p of ['gemini', 'groq', 'mistral', 'claude']) {
    if (!HAS[p]()) { out.push({ p, has: false }); continue; }
    const t0 = Date.now();
    try {
      const r = await ASK[p]({ prompt: "Bir gap bilan javob ber: shaxmatda otning yurishi qanday?" });
      out.push({ p, has: true, ok: !!r.text, ms: Date.now() - t0, model: r.model || null, err: r.refusal ? 'rad etdi' : null });
    } catch (e) { out.push({ p, has: true, ok: false, ms: Date.now() - t0, err: `${e.status || ''} ${e.message}`.trim().slice(0, 160) }); }
  }
  return out;
};

module.exports = { ask, read, diagnose, lastErrors, enabled, providers, DAILY_LIMIT, MODEL, GEMINI_MODELS, SYSTEM, _setClient, _setFetch };
