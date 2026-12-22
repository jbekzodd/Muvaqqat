/**
 * @LivoChessPlay_bot profilidagi matnlar (bot ochilganda "Bu bot nima qila oladi?" va qisqa tavsif).
 * Server ishga tushganda tekshiriladi: Telegram'dagi matn boshqacha bo'lsagina yangilanadi.
 * '' — standart (o'zbekcha, til tanlanmagan foydalanuvchilar), 'uz' va 'ru' — shu tildagi Telegram uchun.
 */

const UZ = {
  short: "♞ Tez va qulay shaxmat: raqib bir zumda topiladi. Do'stingizni chaqiring — kim kuchli, doskada ko'rinadi!",
  description: "♞ LIVO Chess Play — tez va qulay shaxmat.\nRaqib bir zumda topiladi, o'yin Telegram'ning o'zida.\n\n" +
    "⚡ Raqib topish: vaqtni tanlang, o'yin bir zumda boshlanadi\n" +
    "🤝 Do'st bilan: kodni yuboring va o'ynang\n" +
    "🤖 Botlar: 800 dan 2400 gacha, maslahat bilan\n" +
    "🎯 O'rganish yo'li: noldan qadamma-qadam\n" +
    "👥 Guruhda: /oyin 3+2 va /top reytingi\n\n" +
    'Boshlash uchun pastdagi tugmani bosing.'
};

const RU = {
  short: '♞ Быстрые и удобные шахматы: соперник находится мгновенно. Позовите друга — доска покажет, кто сильнее!',
  description: '♞ LIVO Chess Play — быстрые и удобные шахматы.\nСоперник находится мгновенно, игра прямо в Telegram.\n\n' +
    '⚡ Быстрая игра: выберите время, соперник найдётся сразу\n' +
    '🤝 С другом: отправьте код и играйте\n' +
    '🤖 Боты от 800 до 2400, с подсказками\n' +
    '🎯 Путь обучения: с нуля, шаг за шагом\n' +
    '👥 В группе: /oyin 3+2 и рейтинг /top\n\n' +
    'Нажмите кнопку внизу, чтобы начать.'
};

const PROFILE = { '': UZ, uz: UZ, ru: RU };

// Telegram cheklovlari: qisqa tavsif 120, tavsif 512 belgi
const LIMITS = { short: 120, description: 512 };

// Qaysi matnlarni yangilash kerak: current = { '': { short, description }, ru: {...} }
const plan = (current = {}) => {
  const out = [];
  for (const [lang, want] of Object.entries(PROFILE)) {
    const have = current[lang] || {};
    if ((have.short || '') !== want.short) out.push({ lang, kind: 'short', text: want.short });
    if ((have.description || '') !== want.description) out.push({ lang, kind: 'description', text: want.description });
  }
  return out;
};

const sync = async (telegram, logger = console) => {
  const current = {};
  for (const lang of Object.keys(PROFILE)) {
    const q = lang ? { language_code: lang } : {};
    const [s, d] = await Promise.all([
      telegram.callApi('getMyShortDescription', q).catch(() => null),
      telegram.callApi('getMyDescription', q).catch(() => null)
    ]);
    current[lang] = { short: s?.short_description || '', description: d?.description || '' };
  }
  const todo = plan(current);
  for (const t of todo) {
    const q = t.lang ? { language_code: t.lang } : {};
    const call = t.kind === 'short'
      ? telegram.callApi('setMyShortDescription', { ...q, short_description: t.text })
      : telegram.callApi('setMyDescription', { ...q, description: t.text });
    await call.catch((e) => logger.warn?.(`Bot profili (${t.lang || 'standart'} ${t.kind}): ${e.message}`));
  }
  return todo.length;
};

module.exports = { PROFILE, LIMITS, plan, sync };
