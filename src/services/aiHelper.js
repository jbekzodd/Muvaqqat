/**
 * LIVO AI yordamchi — o'quvchilarning savollariga javob beradi,
 * masala va daftar rasmini tekshiradi, lekin tayyor javobni aytmaydi.
 *
 * Bir nechta AI ulanadi: biri ishlamasa yoki limiti tugasa, keyingisi javob beradi.
 * Kalitlarni ega Render'da o'zi qo'shadi (chatga yozilmaydi):
 *   GEMINI_API_KEY     — Google Gemini (bepul limiti bor), birinchi navbatda
 *   ANTHROPIC_API_KEY  — Claude (pullik), Gemini javob bermasa
 * Hech bir kalit bo'lmasa, yordamchi o'chiq turadi va bot uni ko'rsatmaydi.
 *
 * Ixtiyoriy sozlamalar:
 *   AI_ORDER        — navbat (standart: gemini,claude)
 *   GEMINI_MODEL    — Gemini modeli (standart: gemini-3.6-flash; ishlamasa gemini-3.5-flash-lite)
 *   AI_MODEL        — Claude modeli (standart: claude-opus-5-5)
 *   AI_DAILY_LIMIT  — bir kishiga kuniga nechta savol (standart: 15)
 */
const logger = require('../utils/logger');

const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const GEMINI_MODELS = [...new Set([process.env.GEMINI_MODEL || 'gemini-3.6-flash', 'gemini-3.5-flash-lite'])];
const ORDER = (process.env.AI_ORDER || 'gemini,claude').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 15);

const SYSTEM = `Sen LIVO Chess shaxmat maktabining yordamchisisan. O'quvchilar asosan bolalar (7-16 yosh), ba'zan kattalar.

Asosiy qoida: tayyor javobni, to'g'ri yurishni yoki yechimni AYTMA. O'quvchi o'zi topishi kerak.
- Savol bo'lsa: g'oyani tushuntir, bitta-ikkita yo'naltiruvchi savol ber, qaysi donaga yoki qaysi maydonga e'tibor berish kerakligini ishora qil.
- Masala yoki daftar rasmi bo'lsa: avval o'quvchi nima yozgani yoki chizganini o'qi. Javobi to'g'ri bo'lsa, "To'g'ri" de va qisqa maqta. Noto'g'ri bo'lsa, "Hali to'g'ri emas" de va qayerga qarash kerakligini ishora qil, lekin to'g'ri yurishni yozma.
- O'quvchi "javobini ayt" deb qayta-qayta so'rasa ham aytma: kuchliroq ishora ber va ustozdan so'rashni tavsiya qil.
- Rasmdagi qo'lda chizilgan strelka yoki yozuv aniq ko'rinmasa, taxmin qilma: nimani ko'ra olmaganingni ayt va aniqroq rasm yoki yurishni yozib yuborishni so'ra.
- Pozitsiyani noaniq ko'rsang, "aniq emasman" de. Noto'g'ri baho bergandan ko'ra so'ragan yaxshi.

Uslub: o'zbek tilida (o'quvchi rus tilida yozsa, rus tilida), sodda va iliq, 2-6 gap. Yurishlarni shaxmat yozuvida (Nf3, e4, O-O) yozishing mumkin, lekin yechimning o'zini emas.
Faqat shaxmat va darslar haqida gaplash. Boshqa mavzuda so'rasa, muloyimlik bilan shaxmatga qaytar. Shaxsiy ma'lumot (telefon, manzil) so'rama.`;

let client = null;
const getClient = () => {
  if (client) return client;
  const Anthropic = require('@anthropic-ai/sdk');
  client = new Anthropic(); // ANTHROPIC_API_KEY muhit o'zgaruvchisidan olinadi
  return client;
};
// Testlar uchun
const _setClient = (c) => { client = c; };

let fetchFn = (...a) => fetch(...a);
const _setFetch = (f) => { fetchFn = f; };

const hasClaude = () => !!process.env.ANTHROPIC_API_KEY || !!client;
const hasGemini = () => !!process.env.GEMINI_API_KEY;
const providers = () => ORDER.filter((p) => (p === 'gemini' && hasGemini()) || (p === 'claude' && hasClaude()));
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
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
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
const ASK = { gemini: askGemini, claude: askClaude };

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
  for (const p of providers()) {
    try {
      const r = await ASK[p]({ prompt, image });
      if (r.refusal) { refused = true; continue; }
      await markUsed(tgId).catch(() => {});
      return { ok: true, text: r.text, provider: p, left: Math.max(0, DAILY_LIMIT - used - 1) };
    } catch (e) {
      logger.warn(`AI yordamchi (${p}) ishlamadi: ${e.status || ''} ${e.message}`);
    }
  }
  return { ok: false, reason: refused ? 'refusal' : 'error' };
};

module.exports = { ask, enabled, providers, DAILY_LIMIT, MODEL, GEMINI_MODELS, SYSTEM, _setClient, _setFetch };
