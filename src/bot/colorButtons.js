// Maktab botidagi barcha inline tugmalarni rangli qiladi (Bot API 9.4 "style": primary, success, danger).
// Har bir ekranni alohida bo'yash shart emas: tugmada rang yo'q bo'lsa, matniga qarab avtomatik tanlanadi.
// "Orqaga", "Bosh menyu", "Yordam" va sahifa strelkalari odatiy (kulrang) qoladi.
const NEUTRAL = /^(◀️|▶️|⬅️|➡️|🏠|ℹ️|🔙)|^(◀|▶)$/;
const DANGER = /(✖️|❌|🗑|bekor|rad et|o'chir|chiqib ket|admin panel)/i;
const SUCCESS = /(✅|➕|☑️|^ha\b|tasdiq|bajardim|yana|qo'shish|kirish|boshlash|onlayn|📚|🗓|📅|🎥|▶ )/i;

const pick = (text = '') => {
  const t = String(text).trim();
  if (NEUTRAL.test(t)) return null;
  if (DANGER.test(t)) return 'danger';
  if (SUCCESS.test(t)) return 'success';
  return 'primary';
};

const paintMarkup = (markup) => {
  if (!markup || !Array.isArray(markup.inline_keyboard)) return markup;
  return {
    ...markup,
    inline_keyboard: markup.inline_keyboard.map((row) => row.map((b) => {
      if (!b || b.style || b.pay || b.callback_game) return b;
      const style = pick(b.text);
      return style ? { ...b, style } : b;
    }))
  };
};

const install = (telegram) => {
  const call = telegram.callApi.bind(telegram);
  telegram.callApi = (method, payload, opts) => {
    if (payload && payload.reply_markup && typeof payload.reply_markup === 'object') {
      payload = { ...payload, reply_markup: paintMarkup(payload.reply_markup) };
    }
    return call(method, payload, opts);
  };
};

module.exports = { install, pick, paintMarkup };
