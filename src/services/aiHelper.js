/**
 * LIVO AI yordamchi — o'quvchilarning savollariga javob beradi,
 * masala va daftar rasmini tekshiradi, lekin tayyor javobni aytmaydi.
 *
 * Ishlashi uchun Render'da ANTHROPIC_API_KEY sozlanishi kerak (ega o'zi qo'shadi).
 * Kalit bo'lmasa, yordamchi o'chiq turadi va bot uni ko'rsatmaydi.
 *
 * Ixtiyoriy sozlamalar:
 *   AI_MODEL        — model nomi (standart: claude-opus-5-5)
 *   AI_DAILY_LIMIT  — bir kishiga kuniga nechta savol (standart: 15)
 */
const logger = require('../utils/logger');

const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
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

const enabled = () => !!process.env.ANTHROPIC_API_KEY || !!client;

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

  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType || 'image/jpeg', data: image.data } });
  let prompt = (text || '').trim();
  if (!prompt) prompt = image ? "Mana mening javobim (rasmda). Tekshirib bering, to'g'rimi?" : 'Salom';
  if (context) prompt = `Oldingi xabar: "${String(context).slice(0, 1500)}"\n\n${prompt}`;
  content.push({ type: 'text', text: prompt.slice(0, 3000) });

  try {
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
    await markUsed(tgId).catch(() => {});
    if (res.stop_reason === 'refusal') return { ok: false, reason: 'refusal' };
    const answer = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (!answer) return { ok: false, reason: 'empty' };
    return { ok: true, text: answer, left: Math.max(0, DAILY_LIMIT - used - 1) };
  } catch (e) {
    logger.error(`AI yordamchi xatosi: ${e.status || ''} ${e.message}`);
    return { ok: false, reason: 'error' };
  }
};

module.exports = { ask, enabled, DAILY_LIMIT, MODEL, SYSTEM, _setClient };
