// Reyting jadvallarida ko'rinmaydigan akkauntlar (egasining sinov akkauntlari).
// Telegram username bo'yicha, katta-kichik harf farqsiz. Render'da HIDDEN_PLAYERS bilan o'zgartirish mumkin.
const DEFAULT = 'Jbc1o,BekzodD_AI,ZR_agent';
const set = () => new Set(String(process.env.HIDDEN_PLAYERS ?? DEFAULT).split(',').map((s) => s.trim().replace(/^@/, '').toLowerCase()).filter(Boolean));
let cache = null;
const isHidden = (p) => {
  if (!cache) cache = set();
  return !!p?.username && cache.has(String(p.username).toLowerCase());
};
const visible = (list) => (list || []).filter((p) => !isHidden(p));
// Maktab reytingi: o'quvchi ismi bo'yicha (sinov akkauntlari). Render'da HIDDEN_STUDENTS bilan o'zgartirish mumkin.
const SDEFAULT = 'JB,B_,nortoy jovliyev';
let scache = null;
const isHiddenStudent = (s) => {
  if (!scache) scache = new Set(String(process.env.HIDDEN_STUDENTS ?? SDEFAULT).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
  const name = String(s?.name || '').trim().toLowerCase();
  // Ustozning o'z akkauntlari: ismida "Jovliyev" borlari ham (Bekzod Jovliyev, Nortoy Jovliyev...). Jovliyeva kabi o'quvchi familiyasi kirmaydi
  return !!name && (scache.has(name) || (process.env.HIDDEN_STUDENTS === undefined && /(^|\s)jovliyev(\s|$)/.test(name)));
};
module.exports = { isHidden, visible, isHiddenStudent };
