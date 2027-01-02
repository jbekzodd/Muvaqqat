const promo = require('./promo');
const taklif = require('./taklif');
const { Telegraf, Markup } = require('telegraf');
const logger = require('../utils/logger');
const { ensurePlayer, byTelegram, topPlayers, findByUsername, grantPro, refreshPodium } = require('./players');
const games = require('./games');
const T = require('./tournaments');
const M = require('./matches');
const bots = require('./bots');
const gamecard = require('./gamecard');
const LB = require('./leaderboard');

/**
 * LIVO Chess o'yin boti (ommaviy): do'st bilan o'ynash, guruhda
 * tezkor o'yin va turnirlar. PLAY_BOT_TOKEN bo'lmasa — ishga tushmaydi.
 */

const token = process.env.PLAY_BOT_TOKEN;
const bot = token ? new Telegraf(token) : null;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const baseUrl = () => (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');
const appUrl = (hash = '') => `${baseUrl()}/play/${hash}`;
const isHttps = () => baseUrl().startsWith('https://');
const isGroup = (ctx) => ['group', 'supergroup'].includes(ctx.chat?.type);
// Guruhda anonim admin yoki kanal nomidan yozilgan xabar: Telegram haqiqiy odamni ko'rsatmaydi
// ("Group" degan umumiy hisob keladi), shuning uchun bunday xabardan o'yin yoki turnir ochmaymiz.
const { ANON_IDS } = require('./players');
const isAnon = (ctx) => ANON_IDS.has(Number(ctx.from?.id)) || !!ctx.message?.sender_chat;
const ANON_TEXT = "🙈 Siz guruhda anonim admin sifatida yozdingiz, shuning uchun bot sizni taniy olmaydi.\n" +
  "O'z nomingiz bilan yozing: guruh sozlamalari → Administratorlar → o'zingiz → \"Anonim qolish\"ni o'chiring.";
const link = (payload) => `https://t.me/${bot.botInfo.username}?start=${payload}`;

// Rangli tugma (Telegram Bot API: style = success | primary | danger)
const paint = (btn, style) => ({ ...btn, style });
// LIVO o'yin kartasi (Telegram Game): "O'ynash" bosilganda karta chatga tushadi, undagi "Play" bilan o'yin ochiladi.
// Mini App emas — shuning uchun guruhda ham ishlaydi va natijalar kartadagi jadvalga yoziladi.
const playButton = (ctx, text = "♟ O'ynash") => paint(Markup.button.callback(text, 'pg'), 'success');

// Kartani ochgan odam qaysi bo'limga (#g=..., #v=feed) o'tishi kerakligini eslab turamiz
const pendingGo = new Map();
const sendCard = async (ctx, hash = '') => {
  if (hash) pendingGo.set(ctx.from.id, { hash, exp: Date.now() + 2 * 60 * 1000 }); else pendingGo.delete(ctx.from.id);
  try {
    await ctx.replyWithGame(gamecard.SHORT_NAME);
  } catch (e) {
    logger.warn(`O'yin kartasi: ${e.message}`);
    await ctx.reply(`O'yin kartasi hali BotFather'da ochilmagan: /newgame, short name — ${gamecard.SHORT_NAME}`).catch(() => {});
  }
};
const takeGo = (tgId) => {
  const p = pendingGo.get(tgId);
  pendingGo.delete(tgId);
  return p && p.exp > Date.now() ? p.hash.replace(/^#/, '') : '';
};

const answer = async (ctx, text, alert = false) => {
  try { await ctx.answerCbQuery(text, { show_alert: alert }); } catch (_) { /* eski tugma */ }
};

// Xatolarni foydalanuvchiga tushunarli qilib aytish
const safe = (fn) => async (ctx) => {
  try {
    return await fn(ctx);
  } catch (e) {
    if (!e.expose) logger.error(`O'yin boti: ${e.message}`);
    const msg = e.expose ? e.message : "Xatolik yuz berdi, qayta urinib ko'ring";
    if (ctx.callbackQuery) return answer(ctx, msg, true);
    return ctx.reply(`❗ ${msg}`).catch(() => {});
  }
};

const TC = { '1+0': [60, 0], '3+0': [180, 0], '3+2': [180, 2], '5+0': [300, 0], '5+3': [300, 3], '10+0': [600, 0], '10+5': [600, 5], '15+10': [900, 10] };

// =====================================================
// SHAXSIY CHAT
// =====================================================


// Eski pastki tugmalar (ba'zi foydalanuvchilarda hali turgan bo'lishi mumkin) bosilsa: kerakli bo'lim bilan karta yuboriladi.
const KB_TARGET = {
  "♞ O'ynash": ['', "♞ O'yin oynasi"], "🔥 Eng zo'r partiya": ['#v=feed', "🔥 Eng zo'r partiyalar lentasi"], '🧩 Masala': ['#v=puzzle', '🧩 Bugungi masalalar'],
  '📊 Reyting': ['#v=rating', '📊 Haftalik liga va eng kuchlilar'], '📒 Kundalik': ['#v=plan', '📒 Kundalik: bugungi ishlar']
};

// /start: avval qisqa salom (rasm bilan), ikkinchi xabar o'yin kartasi (Telegram Game).
// Kartadagi animatsiya BotFather'da (/editgame) o'rnatiladi; "Play" bosilsa o'yin darhol ochiladi.
const WELCOME_IMG = require('path').join(__dirname, '../../public/brand/play-welcome.png');
let welcomeFileId = null;
const welcomeText = (name) =>
  `Salom${name ? `, <b>${name}</b>` : ''}! 👋\n` +
  `♞ <b>LIVO Chess Play</b> — Telegram ichida jonli shaxmat.\n\n` +
  `⚡ Raqib bir zumda topiladi\n` +
  `🤝 Do'stingizni o'yinga chaqirasiz\n` +
  `🤖 Botlar bilan mashq qilasiz\n` +
  `📊 Haftalik ligada o'rningizni ko'rasiz\n` +
  `🌐 Chess.com / Lichess partiyalaringiz tahlili: /ulash\n\n` +
  `👇 Pastdagi <b>O'ynash</b> tugmasi — ilova.
` +
  `🎮 Kartadagi <b>Play</b> — do'st bilan o'ynash: kartani do'stingizga yoki guruhga yuboring, kim bossa o'sha raqib bo'ladi.`;

const welcome = async (ctx) => {
  const caption = welcomeText(esc(ctx.from?.first_name || ''));
  try {
    // remove_keyboard: eski pastki tugmalar (O'ynash, Eng zo'r partiya...) shu xabar bilan yo'qoladi
    const msg = await ctx.replyWithPhoto(welcomeFileId || { source: WELCOME_IMG }, { caption, parse_mode: 'HTML', reply_markup: { remove_keyboard: true } });
    welcomeFileId = msg.photo?.[msg.photo.length - 1]?.file_id || welcomeFileId;
  } catch (e) {
    logger.warn(`O'yin boti rasmi yuborilmadi: ${e.message}`);
    await ctx.reply(caption, { parse_mode: 'HTML', reply_markup: { remove_keyboard: true } }).catch(() => {});
  }
  return sendCard(ctx);
};

// Pastki tugma bosilsa: shu bo'limni ochadigan tugma
const keyboardText = async (ctx) => {
  const t = (ctx.message?.text || '').trim();
  if (t === '❓') {
    await ctx.reply("❓ <b>Yordam</b>\n♞ O'ynash: raqib, do'st yoki bot bilan o'yin.\n🧩 Masala: darajangizga mos masalalar.\n📊 Reyting: haftalik liga va eng kuchlilar.\n📒 Kundalik: qolgan o'yiningiz va bugungi ishlar.\n\nSavol bo'lsa, ustozga yozing.", { parse_mode: 'HTML' });
    return true;
  }
  const to = KB_TARGET[t];
  if (!to) return false;
  await sendCard(ctx, to[0]);
  return true;
};

const GROUP_HELLO =
  `♞ <b>LIVO Chess guruhda!</b>\n\n` +
  `⚡ <code>/oyin 3+2</code> — tezkor o'yin: kim birinchi bossa, o'sha o'ynaydi.\n` +
  `🏆 <code>/top</code> — guruhdagi va butun LIVO'dagi eng kuchlilar.\n` +
  `🎮 <code>/game</code> — o'yin kartasi va guruh rekordlari.\n` +
  `🎬 <code>/livo</code> — partiya PGN'i yoki Lichess havolasiga javob qilib yozing, video tahlil keladi.`;

const startHandler = async (ctx) => {
  if (isGroup(ctx)) return ctx.reply(GROUP_HELLO, { parse_mode: 'HTML' });
  const payload = ctx.payload || '';
  // Yangi odammi: do'st taklifi faqat botga birinchi marta kirganlarga yoziladi
  const invited = /^[dgm]_[\w-]{4,40}$/.test(payload);
  const isNew = invited && !(await byTelegram(ctx.from.id));
  const player = await ensurePlayer(ctx.from);
  const invitedBy = async (hostId) => {
    const host = isNew && hostId ? await taklif.register(player, hostId) : null;
    if (host) await ctx.reply(`🤝 Sizni <b>${esc(host.name)}</b> taklif qildi.\nBitta o'yinni oxirigacha o'ynang: ikkalangizga <b>${taklif.DAYS} kun LIVO Pro</b> beriladi.`, { parse_mode: 'HTML' }).catch(() => {});
  };

  if (payload.startsWith('d_')) { await invitedBy(payload.slice(2)); return welcome(ctx); }

  // Kitobdagi QR kod adashib shu botni ochsa: uyga vazifa va ro'yxatdan o'tish Maktab botida
  if (/^(bet_|hw_m\d|reg_m\d)/.test(payload)) {
    const school = require('../bot').bot; const u = school.botInfo?.username || (await school.telegram.getMe().catch(() => null))?.username;
    if (u) return ctx.reply("📖 Kitobdagi uyga vazifa LIVO Chess Maktab botida tekshiriladi. Pastdagi tugmani bosing.", { reply_markup: { inline_keyboard: [[{ text: '📖 Maktab botini ochish', url: `https://t.me/${u}?start=${payload}` }]] } });
  }

  if (payload.startsWith('g_')) {
    const g = await games.get(payload.slice(2));
    if (!g) return ctx.reply("❗ O'yin topilmadi yoki eskirgan.");
    if (g.status === 'waiting') await invitedBy(g.creatorId);
    const v = await games.view(g);
    const host = v.white?.name || v.black?.name || "Do'stingiz";
    const text = g.status === 'waiting'
      ? `♟ <b>${esc(host)}</b> sizni o'yinga chaqiryapti · ${g.timeBase / 60}+${g.inc}`
      : `♟ O'yin: ${esc(v.white?.name || '?')} — ${esc(v.black?.name || '?')}`;
    await ctx.reply(text, { parse_mode: 'HTML' });
    return sendCard(ctx, `#g=${g.id}`);
  }

  if (payload.startsWith('p_')) {
    const { supabase } = require('../config/database');
    const { data: p } = await supabase.from('pairings').select('game_id').eq('id', payload.slice(2)).maybeSingle();
    if (!p?.game_id) return ctx.reply("❗ Bu stol hali boshlanmagan.");
    await ctx.reply("♟ Turnir o'yini");
    return sendCard(ctx, `#g=${p.game_id}`);
  }

  if (payload.startsWith('t_')) {
    await ctx.reply('📊 Turnir jadvali');
    return sendCard(ctx, `#t=${payload.slice(2)}`);
  }

  // Guruhdagi video ostidagi tugma: tahlil oynasi shaxsiy chatda ochiladi
  if (/^x_[\w-]{4,40}$/.test(payload)) return sendCard(ctx, `#tahlil=${payload.slice(2)}`);

  if (payload.startsWith('m_')) {
    const m = await M.get(payload.slice(2));
    if (!m) return ctx.reply('❗ Taklif topilmadi.');
    const me = player;
    if (m.status === 'proposed') await invitedBy(m.challenger_id);
    const { getPlayer } = require('./players');
    const host = await getPlayer(m.challenger_id);
    if (m.challenger_id === me.id) {
      return ctx.reply(`Bu sizning taklifingiz (${M.fmtTime(m.start_at)}, ${M.tc(m)}). Havolani raqibingizga yuboring:\n${M.inviteLink(m)}`);
    }
    if (m.status !== 'proposed') return ctx.reply('❗ Bu taklif allaqachon qabul qilingan yoki bekor qilingan.');
    return ctx.reply(
      `♟ <b>${esc(host?.name || "O'yinchi")}</b> (${host?.rating || '?'}) sizni <b>${M.fmtTime(m.start_at)}</b> da o'yinga chaqiryapti · ${M.tc(m)}\n\n` +
      `Tasdiqlasangiz, vaqti kelganda doska ochiladi. Kim ${M.WAIT_MIN} daqiqa ichida kirmasa — raqibiga texnik g'alaba.`,
      { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✅ Tasdiqlayman', `ma:${m.id}`), Markup.button.callback('✖️ Yo\'q', 'mno')]]) });
  }

  if (payload === 'org') {
    return ctx.reply("✅ Tayyor. Endi guruhga qaytib, /turnir ni qayta yozing — qur'alar shu yerga keladi.");
  }
  return welcome(ctx);
};

// =====================================================
// TOP: LIVO va guruh reytingi (hafta / oy / yil / hammasi)
// =====================================================

const MEDALS = ['🥇', '🥈', '🥉'];
const lbText = (rows, { scope, kind, period }) => {
  const where = scope === 'g' ? 'Guruh' : 'LIVO';
  const head = kind === 'g'
    ? `📈 <b>${where}: eng ko'p o'sganlar</b> · ${LB.PERIODS[period].label}`
    : `🏆 <b>${where}: eng kuchlilar</b> · ${LB.PERIODS[period].label}`;
  if (!rows.length) {
    return `${head}\n\n${scope === 'g'
      ? "Bu guruhdan hali hech kim o'ynamagan. <code>/oyin 3+2</code> yozib, birinchi bo'ling!"
      : "Bu davrda hali o'yin bo'lmagan. Birinchi bo'ling!"}`;
  }
  const lines = rows.map((r, i) => `${MEDALS[i] || `<b>${i + 1}.</b>`} ${esc(r.name)} — <b>${kind === 'g' ? '+' : ''}${r.value}</b>`);
  return `${head}\n\n${lines.join('\n')}`;
};

const lbKeyboard = (ctx, { scope, kind, period }) => {
  const on = (cond, text) => (cond ? `• ${text} •` : text);
  const cb = (s, k, p) => `lb:${s}:${k}:${p}`;
  const rows = [
    [
      paint(Markup.button.callback(on(kind === 'r', '🏆 Reyting'), cb(scope, 'r', period)), kind === 'r' ? 'primary' : undefined),
      paint(Markup.button.callback(on(kind === 'g', "📈 O'sish"), cb(scope, 'g', period === 'a' ? 'm' : period)), kind === 'g' ? 'primary' : undefined)
    ],
    ['w', 'm', 'y', ...(kind === 'r' ? ['a'] : [])].map((p) => Markup.button.callback(on(p === period, LB.PERIODS[p].label), cb(scope, kind, p)))
  ];
  if (isGroup(ctx)) {
    rows.push([
      paint(Markup.button.callback(on(scope === 'g', '👥 Shu guruh'), cb('g', kind, period)), scope === 'g' ? 'success' : undefined),
      paint(Markup.button.callback(on(scope === 'a', '🌍 Butun LIVO'), cb('a', kind, period)), scope === 'a' ? 'success' : undefined)
    ]);
  }
  rows.push([playButton(ctx)]);
  return rows.map((r) => r.map((b) => (b.style ? b : (({ style, ...rest }) => rest)(b))));
};

const showBoard = async (ctx, opts) => {
  const rows = await LB.board({ scope: opts.scope === 'g' ? 'group' : 'all', chatId: ctx.chat?.id, kind: opts.kind, period: opts.period });
  const text = lbText(rows, opts);
  const extra = { parse_mode: 'HTML', ...Markup.inlineKeyboard(lbKeyboard(ctx, opts)) };
  if (ctx.callbackQuery) {
    await answer(ctx);
    const m = ctx.callbackQuery.message;
    if (m?.photo) return ctx.reply(text, extra);
    return ctx.editMessageText(text, extra).catch(() => {});
  }
  return ctx.reply(text, extra);
};

const ratingHandler = (ctx) => showBoard(ctx, { scope: isGroup(ctx) ? 'g' : 'a', kind: 'r', period: isGroup(ctx) ? 'm' : 'a' });

// =====================================================
// GURUH: TEZKOR O'YIN
// =====================================================

const quickGame = async (ctx) => {
  if (isAnon(ctx)) return ctx.reply(ANON_TEXT);
  const arg = (ctx.message.text.split(/\s+/)[1] || '3+2').replace(/[^\d+]/g, '');
  const tc = TC[arg];
  if (!tc) return ctx.reply(`Vaqt nazoratini tanlang: ${Object.keys(TC).join(', ')}\nMasalan: /oyin 5+0`);
  const me = await ensurePlayer(ctx.from);
  const g = await games.create({ creatorId: me.id, timeBase: tc[0], inc: tc[1] });
  return ctx.reply(`♟ <b>${esc(me.name)}</b> (${me.rating}) raqib qidiryapti · <b>${arg}</b>\nKim birinchi bossa — o'sha o'ynaydi.`, {
    parse_mode: 'HTML', ...Markup.inlineKeyboard([[paint(Markup.button.url('♟ Qabul qilish', link(`g_${g.id}`)), 'success')]])
  });
};

// =====================================================
// GURUH: TURNIR SOZLASH (bosqichma-bosqich tugmalar)
// =====================================================

const drafts = new Map(); // `${chatId}:${messageId}` -> { organizer, title, system, rounds, tc, minutes }

const isChatAdmin = async (ctx) => {
  try {
    const m = await ctx.telegram.getChatMember(ctx.chat.id, ctx.from.id);
    return ['creator', 'administrator'].includes(m.status);
  } catch (_) { return false; }
};

const wizardText = (d) =>
  `🏆 <b>Yangi turnir: ${esc(d.title)}</b>\n\n` +
  `Tizim: ${d.system ? (d.system === 'swiss' ? 'Shveytsariya' : 'Olimpiya') : '…'}\n` +
  (d.system === 'swiss' ? `Turlar: ${d.rounds || '…'}\n` : '') +
  `Vaqt: ${d.tc || '…'}\nHar tur muddati: ${d.minutes ? (d.minutes >= 60 ? `${d.minutes / 60} soat` : `${d.minutes} daqiqa`) : '…'}`;

const wizardKeyboard = (d) => {
  const row = (items, prefix) => items.map(([label, v]) => Markup.button.callback(label, `tw:${prefix}:${v}`));
  if (!d.system) return [row([['🇨🇭 Shveytsariya', 'swiss'], ['🏟 Olimpiya', 'knockout']], 's')];
  if (d.system === 'swiss' && !d.rounds) return [row([['3', 3], ['5', 5], ['7', 7], ['9', 9]], 'r')];
  if (!d.tc) { const k = Object.keys(TC); return [row(k.slice(0, 4).map((x) => [x, x]), 't'), row(k.slice(4).map((x) => [x, x]), 't')]; }
  if (!d.minutes) return [row([['30 daq', 30], ['1 soat', 60], ['2 soat', 120], ['1 kun', 1440]], 'm')];
  return [];
};

// Bot guruhda admin bo'lmasa turnir o'tkazilmaydi (xabarlarni tahrirlash, belgilash uchun)
const botIsAdmin = async (ctx) => {
  try {
    const m = await ctx.telegram.getChatMember(ctx.chat.id, bot.botInfo.id);
    return m.status === 'administrator';
  } catch (_) { return false; }
};

const turnirCommand = async (ctx) => {
  if (isAnon(ctx)) return ctx.reply(ANON_TEXT);
  if (!isGroup(ctx)) return ctx.reply("Turnir guruhda tuziladi: botni guruhga qo'shing, admin qiling va u yerda /turnir yozing.");
  if (!(await botIsAdmin(ctx))) {
    return ctx.reply("Turnir o'tkazish uchun avval meni shu guruhda <b>admin</b> qiling (Guruh sozlamalari → Administratorlar → Qo'shish). Keyin /turnir ni qayta yozing.", { parse_mode: 'HTML' });
  }
  if (!(await isChatAdmin(ctx))) return ctx.reply('Turnirni faqat guruh adminlari tuza oladi.');
  const active = await T.activeInChat(ctx.chat.id);
  if (active) return ctx.reply(`Bu guruhda “${active.title}” turniri davom etyapti. /jadval — natijalar.`);

  // Qur'alar tashkilotchiga shaxsan keladi — bot unga yoza olishi kerak
  try {
    await ctx.telegram.sendMessage(ctx.from.id, `🏆 “${ctx.chat.title}” guruhida turnir tuzyapsiz. Qur'alar va hakam menyusi shu yerga keladi.`);
  } catch (_) {
    return ctx.reply('Avval menga shaxsiy chatda /start bosing — qur\'alarni sizga yuboraman. Keyin /turnir ni qayta yozing.',
      Markup.inlineKeyboard([[Markup.button.url('🤖 Botni ochish', link('org'))]]));
  }
  const title = (ctx.message.text.split(/\s+/).slice(1).join(' ') || `${ctx.chat.title} turniri`).slice(0, 80);
  const d = { organizer: ctx.from, title };
  const msg = await ctx.reply(wizardText(d) + '\n\nTizimni tanlang:', { parse_mode: 'HTML', ...Markup.inlineKeyboard(wizardKeyboard(d)) });
  drafts.set(`${ctx.chat.id}:${msg.message_id}`, d);
};

const wizardStep = async (ctx) => {
  const key = `${ctx.chat.id}:${ctx.callbackQuery.message.message_id}`;
  const d = drafts.get(key);
  if (!d) return answer(ctx, 'Sozlash eskirgan — /turnir ni qayta yozing', true);
  if (d.organizer.id !== ctx.from.id) return answer(ctx, 'Buni turnirni tuzayotgan admin tanlaydi', true);
  const [, step, value] = ctx.match;
  if (step === 's') d.system = value;
  if (step === 'r') d.rounds = Number(value);
  if (step === 't') d.tc = value;
  if (step === 'm') d.minutes = Number(value);
  await answer(ctx);

  if (!d.system || (d.system === 'swiss' && !d.rounds) || !d.tc || !d.minutes) {
    const hint = !d.system ? 'Tizimni tanlang:' : d.system === 'swiss' && !d.rounds ? 'Nechta tur?' : !d.tc ? 'Vaqt nazorati:' : 'Har tur uchun o\'ynash muddati:';
    return ctx.editMessageText(`${wizardText(d)}\n\n${hint}`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(wizardKeyboard(d)) });
  }
  drafts.delete(key);
  const [base, inc] = TC[d.tc];
  await T.create({
    chatId: ctx.chat.id, chatTitle: ctx.chat.title, organizer: d.organizer, title: d.title,
    system: d.system, rounds: d.rounds || 1, base, inc, minutes: d.minutes, messageId: ctx.callbackQuery.message.message_id
  });
};

const tableCommand = async (ctx) => {
  const t = (await T.activeInChat(ctx.chat.id)) || (await T.lastInChat(ctx.chat.id));
  if (!t) return ctx.reply("Bu guruhda hali turnir bo'lmagan. /turnir — yangi turnir.");
  const text = `📊 <b>${esc(t.title)}</b> · ${t.current_round}/${t.rounds}-tur\n\n${await T.standingsText(t, 15)}`;
  return ctx.reply(text, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.url("📊 To'liq jadval", isHttps() ? appUrl(`#t=${t.id}`) : link(`t_${t.id}`))]]) });
};

// =====================================================
// TASHKILOTCHI: TASDIQLASH VA HAKAM QARORLARI
// =====================================================

// Sabab kutilayotgan qaror: telegramId -> { kind, tid, pairingId, result, playerId }
const pendingReason = new Map();
const RESULT_CODES = { 1: '1-0', 2: '0-1', 3: '1/2-1/2', 4: '0-0' };

const arbiterMenu = async (ctx) => {
  await answer(ctx);
  const t = await T.get(ctx.match[1]);
  if (!t || Number(t.organizer_tg) !== ctx.from.id) return answer(ctx, 'Faqat tashkilotchi uchun', true);
  pendingReason.set(ctx.from.id, { tid: t.id });
  return ctx.reply(`⚖️ <b>Hakam qarori</b> — ${esc(t.title)}\n\nHar bir qaror guruhda sababi bilan e'lon qilinadi.`, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard([
      [Markup.button.callback('🏁 Stol natijasini belgilash', `hr:${t.id}`)],
      [Markup.button.callback("🚫 O'yinchini chetlatish", `hd:${t.id}`)],
      [Markup.button.callback('✖️ Yopish', 'hc')]
    ])
  });
};

const arbiterBoards = async (ctx) => {
  await answer(ctx);
  const t = await T.get(ctx.match[1]);
  if (!t || Number(t.organizer_tg) !== ctx.from.id) return;
  if (t.status !== 'running') return ctx.reply("Natijani tur o'ynalayotganda belgilash mumkin. Avval qur'ani tasdiqlang.");
  const list = (await T.pairingsOf(t.id, t.current_round)).filter((p) => p.black_id);
  const { getPlayers } = require('./players');
  const ps = await getPlayers(list.flatMap((p) => [p.white_id, p.black_id]));
  const rows = list.slice(0, 40).map((p) => [Markup.button.callback(
    `${p.board}. ${ps.get(p.white_id)?.name} – ${ps.get(p.black_id)?.name}${p.result ? ` (${T.RES[p.result]})` : ''}`.slice(0, 60), `hb:${p.id}`)]);
  rows.push([Markup.button.callback('✖️ Yopish', 'hc')]);
  return ctx.reply('Qaysi stol?', Markup.inlineKeyboard(rows));
};

const arbiterResultChoice = async (ctx) => {
  await answer(ctx);
  const pid = ctx.match[1];
  const opts = [[Markup.button.callback("Oqlar yutdi 1–0", `hv:${pid}:1`), Markup.button.callback('Qoralar yutdi 0–1', `hv:${pid}:2`)],
    [Markup.button.callback('Durang ½–½', `hv:${pid}:3`), Markup.button.callback('Ikkalasiga mag\'lubiyat 0–0', `hv:${pid}:4`)],
    [Markup.button.callback('✖️ Yopish', 'hc')]];
  return ctx.reply('Natija:', Markup.inlineKeyboard(opts));
};

const arbiterResultPicked = async (ctx) => {
  await answer(ctx);
  const st = pendingReason.get(ctx.from.id);
  if (!st?.tid) return ctx.reply('Menyu eskirgan — qur\'a xabaridagi “⚖️ Hakam qarori”ni qayta bosing.');
  pendingReason.set(ctx.from.id, { tid: st.tid, kind: 'result', pairingId: ctx.match[1], result: RESULT_CODES[ctx.match[2]] });
  return ctx.reply(`✍️ Natija: <b>${T.RES[RESULT_CODES[ctx.match[2]]]}</b>\n\nEndi <b>sababini yozing</b> (majburiy). Masalan: “Raqib kompyuterdan yordam oldi — dalil: …”`,
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✖️ Bekor qilish', 'hc')]]) });
};

const arbiterPlayers = async (ctx) => {
  await answer(ctx);
  const t = await T.get(ctx.match[1]);
  if (!t || Number(t.organizer_tg) !== ctx.from.id) return;
  pendingReason.set(ctx.from.id, { tid: t.id });
  const list = (await T.members(t.id)).filter((p) => !p.withdrawn).sort((a, b) => a.name.localeCompare(b.name));
  const rows = list.slice(0, 60).map((p) => [Markup.button.callback(`${p.name} (${p.rating})`.slice(0, 60), `hp:${p.id}`)]);
  rows.push([Markup.button.callback('✖️ Yopish', 'hc')]);
  return ctx.reply('Kimni chetlatasiz?', Markup.inlineKeyboard(rows));
};

const arbiterPlayerPicked = async (ctx) => {
  await answer(ctx);
  const st = pendingReason.get(ctx.from.id);
  if (!st?.tid) return ctx.reply('Menyu eskirgan — “⚖️ Hakam qarori”ni qayta bosing.');
  pendingReason.set(ctx.from.id, { tid: st.tid, kind: 'dq', playerId: ctx.match[1] });
  return ctx.reply("✍️ Chetlatish <b>sababini yozing</b> (majburiy). Sabab guruhda e'lon qilinadi.",
    { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✖️ Bekor qilish', 'hc')]]) });
};

// Tashkilotchi sababni yozdi — qaror shu yerda bajariladi
const reasonText = async (ctx) => {
  const st = pendingReason.get(ctx.from.id);
  if (!st?.kind) return false;
  const reason = ctx.message.text.trim();
  if (reason.length < 3) { await ctx.reply('Sabab juda qisqa. Batafsilroq yozing.'); return true; }
  pendingReason.delete(ctx.from.id);
  if (st.kind === 'result') await T.setResult(st.tid, st.pairingId, st.result, reason, ctx.from.id);
  if (st.kind === 'dq') await T.disqualify(st.tid, st.playerId, reason, ctx.from.id);
  await ctx.reply("✅ Qaror qabul qilindi va guruhda e'lon qilindi.");
  return true;
};

// =====================================================
// KELISHILGAN VAQTDAGI O'YIN: /vaqt 13:00 5+0
// =====================================================

const vaqtCommand = async (ctx) => {
  const args = ctx.message.text.split(/\s+/).slice(1);
  const tcArg = args.find((a) => /^\d+\+\d+$/.test(a)) || '5+0';
  const whenArg = args.filter((a) => a !== tcArg).join(' ');
  const tc = TC[tcArg];
  const startAt = M.parseWhen(whenArg);
  if (!tc || !startAt) {
    return ctx.reply(
      `⏰ Kelishilgan vaqtga o'yin.\n\nYozing: <b>/vaqt 13:00 5+0</b>\nyoki sana bilan: <b>/vaqt 15.12 13:00 3+2</b>\n\nVaqt nazorati: ${Object.keys(TC).join(', ')}`,
      { parse_mode: 'HTML' });
  }
  const me = await ensurePlayer(ctx.from);
  const m = await M.propose({ challenger: me, base: tc[0], inc: tc[1], startAt, chatId: isGroup(ctx) ? ctx.chat.id : null });
  const text = `⏰ <b>${esc(me.name)}</b> (${me.rating}) <b>${M.fmtTime(startAt)}</b> da ${tcArg} o'yin taklif qilyapti.`;
  if (isGroup(ctx)) {
    return ctx.reply(`${text}\nKim birinchi tasdiqlasa — o'sha o'ynaydi.`, {
      parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.url('✅ Qabul qilish', M.inviteLink(m))]])
    });
  }
  const share = `https://t.me/share/url?url=${encodeURIComponent(M.inviteLink(m))}&text=${encodeURIComponent(`${M.fmtTime(startAt)} da ${tcArg} shaxmat o'ynaymizmi?`)}`;
  return ctx.reply(`${text}\n\nHavolani raqibingizga yuboring — u tasdiqlagach, ikkalangizga xabar keladi.\n${M.inviteLink(m)}`, {
    parse_mode: 'HTML', disable_web_page_preview: true,
    ...Markup.inlineKeyboard([[Markup.button.url('📤 Raqibga yuborish', share)], [Markup.button.callback('✖️ Bekor qilish', `mx:${m.id}`)]])
  });
};

// =====================================================
// PRO BERISH (faqat LIVO ma'muriyati): /pro @username 30
// =====================================================

const proCommand = async (ctx) => {
  if (!T.isApprover(ctx.from)) return ctx.reply("Bu buyruq faqat LIVO Chess ma'muriyati uchun.");
  const [, who, daysArg] = ctx.message.text.split(/\s+/);
  const days = Number(daysArg);
  if (!who || !Number.isFinite(days) || days < 0 || days > 3650) {
    return ctx.reply("Yozing: /pro @username 30  (kun soni; 0 — Pro'ni olib tashlash)\nO'yinchi avval botda /start bosgan bo'lishi kerak.");
  }
  const p = await findByUsername(who);
  if (!p) return ctx.reply(`❗ ${who} topilmadi — u avval @${bot.botInfo.username} da /start bosishi kerak.`);
  const updated = await grantPro(p, days);
  const date = updated.pro_until && new Date(updated.pro_until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  if (date) ctx.telegram.sendMessage(p.telegram_id, `⭐ Sizga LIVO Pro berildi — ${date} gacha. Rahmat!`).catch(() => {});
  logger.info(`⭐ Play Pro: ${p.name} -> ${date || "o'chirildi"}`);
  return ctx.reply(date ? `✅ ${p.name}ga Pro berildi — ${date} gacha.` : `✅ ${p.name}dan Pro olib tashlandi.`);
};

// Promo kod: ma'muriyat yaratadi, o'yinchi kiritadi
const PROMO_HELP = "Yozing: <code>/promo KOD pro 30 100</code> yoki <code>/promo KOD tanga 50 100</code>\n" +
  "pro — kun soni, tanga — tanga soni, oxirgi raqam — necha kishi ishlata oladi.\n" +
  "Kanalga a'zolik kerak bo'lsa, oxiriga kanalni qo'shing: <code>/promo KOD pro 30 100 @kanal</code>";
const promoCommand = async (ctx) => {
  if (!T.isApprover(ctx.from)) return ctx.reply("Bu buyruq faqat LIVO Chess ma'muriyati uchun.");
  const [, code, kindArg, amount, uses, channel] = ctx.message.text.split(/\s+/);
  const kind = { pro: 'pro', tanga: 'coins', coins: 'coins' }[String(kindArg || '').toLowerCase()];
  if (!code || !kind || !amount || !uses) return ctx.reply(PROMO_HELP, { parse_mode: 'HTML' });
  const row = await promo.create({ code, kind, amount, maxUses: uses, channel, createdBy: ctx.from.id });
  const what = row.kind === 'pro' ? `${row.amount} kunlik Pro` : `${row.amount} tanga`;
  return ctx.reply(`✅ Promo kod tayyor: <code>${esc(row.code)}</code>\n🎁 ${what} · ${row.max_uses} kishi${row.channel ? ` · faqat ${esc(row.channel)} a'zolari` : ''}\n\nO'yinchilar botga <code>/kod ${esc(row.code)}</code> deb yozadi yoki do'konda kiritadi.`, { parse_mode: 'HTML' });
};
const kodCommand = async (ctx) => {
  const [, code] = ctx.message.text.split(/\s+/);
  if (!code) return ctx.reply("Yozing: <code>/kod PROMOKOD</code>", { parse_mode: 'HTML' });
  const player = await ensurePlayer(ctx.from);
  const r = await promo.redeem({ player, code, telegram: ctx.telegram });
  return ctx.reply(promo.text(r));
};

// =====================================================
// RO'YXATDAN YO'LLAR
// =====================================================

if (bot) {
  // Guruhda ko'rilgan o'yinchilarni eslab qolamiz (guruh reytingi uchun)
  bot.use(async (ctx, next) => {
    if (isGroup(ctx) && ctx.from && !ctx.from.is_bot) LB.noteMember(ctx.chat.id, ctx.from.id).catch(() => {});
    return next();
  });

  // Bot guruhga qo'shilganda salom
  bot.on('my_chat_member', async (ctx) => {
    const st = ctx.myChatMember?.new_chat_member?.status;
    const old = ctx.myChatMember?.old_chat_member?.status;
    if (isGroup(ctx) && ['member', 'administrator'].includes(st) && ['left', 'kicked'].includes(old)) {
      await ctx.reply(GROUP_HELLO, { parse_mode: 'HTML' }).catch(() => {});
    }
  });

  bot.action(/^lb:(a|g):(r|g):(w|m|y|a)$/, safe(async (ctx) => {
    const [, scope, kind, period] = ctx.match;
    if (scope === 'g' && !isGroup(ctx)) return answer(ctx, "Guruh reytingi faqat guruhda ko'rinadi");
    return showBoard(ctx, { scope, kind, period: kind === 'g' && period === 'a' ? 'm' : period });
  }));

  // Telegram Game: o'yin kartasidagi "O'ynash" tugmasi (BotFather /newgame)
  bot.on('callback_query', async (ctx, next) => {
    const cq = ctx.callbackQuery;
    if (!cq.game_short_name) return next();
    if (!isHttps()) return answer(ctx, "O'yin hali sozlanmagan", true);
    const target = gamecard.targetOf(cq);
    gamecard.remember(cq.from.id, target);
    const go = takeGo(cq.from.id);
    const url = `${appUrl()}?gt=${gamecard.sign(cq.from, target)}${go ? `&go=${encodeURIComponent(go)}` : ''}`;
    return ctx.answerCbQuery(undefined, { url }).catch((e) => logger.warn(`O'yin havolasi: ${e.message}`));
  });

  // Inline rejim: istalgan chatda @bot yozib, o'yin kartasini yuborish
  bot.on('inline_query', async (ctx) => {
    await ctx.answerInlineQuery([{ type: 'game', id: 'livo', game_short_name: gamecard.SHORT_NAME }], { cache_time: 300 })
      .catch((e) => logger.warn(`Inline o'yin: ${e.message}`));
  });

  bot.action('pg', safe(async (ctx) => { await answer(ctx); return sendCard(ctx); }));

  bot.command('game', safe(async (ctx) => {
    try {
      await ctx.replyWithGame(gamecard.SHORT_NAME);
    } catch (e) {
      logger.warn(`O'yin kartasi: ${e.message}`);
      await ctx.reply("O'yin kartasi hali yoqilmagan. Hozircha pastdagi \"O'ynash\" tugmasidan foydalaning.");
    }
  }));

  bot.start(safe(startHandler));
  bot.command(['oyin', 'play'], safe(async (ctx) => (isGroup(ctx) ? quickGame(ctx) : welcome(ctx))));
  bot.command(['turnir', 'tournament'], safe(turnirCommand));
  bot.command(['jadval', 'table'], safe(async (ctx) => (isGroup(ctx) ? tableCommand(ctx) : ctx.reply('Jadval guruhda: /jadval'))));
  bot.command(['reyting', 'top'], safe(ratingHandler));
  bot.command(['vaqt', 'match'], safe(vaqtCommand));
  bot.command('pro', safe(proCommand));
  bot.command('eslatma', safe(async (ctx) => {
    if (!T.isApprover(ctx.from)) return ctx.reply("Bu buyruq faqat LIVO Chess ma'muriyati uchun.");
    if (ctx.chat.type !== 'private') return ctx.reply("❗ Bu buyruqni menga shaxsiy chatda yozing.");
    return require('./eslatma').namuna(ctx.telegram, baseUrl(), ctx.from.id);
  }));
  bot.command('promo', safe(promoCommand));
  bot.command('kod', safe(kodCommand));
  bot.command('taklif', safe(async (ctx) => {
    if (isGroup(ctx)) return ctx.reply("Do'st taklifi shaxsiy chatda: botga /taklif deb yozing.");
    const s = await taklif.state((await ensurePlayer(ctx.from)).id);
    return ctx.reply(taklif.text(s), { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[paint({ text: "🤝 Do'stimni chaqirish", url: s.share }, 'success')]] } });
  }));

  // Platforma tasdig'i (turnir)
  bot.action(/^pa:(.+)$/, safe(async (ctx) => {
    await T.platformDecision(ctx.match[1], ctx.from, true);
    await answer(ctx, 'Tasdiqlandi');
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
    await ctx.reply('✅ Turnir tasdiqlandi — guruhda ro\'yxat ochildi.');
  }));
  bot.action(/^pr:(.+)$/, safe(async (ctx) => {
    await T.platformDecision(ctx.match[1], ctx.from, false);
    await answer(ctx, 'Rad etildi');
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
  }));

  // Kelishilgan o'yin: tasdiqlash / bekor qilish
  bot.action(/^ma:(.+)$/, safe(async (ctx) => {
    const me = await ensurePlayer(ctx.from);
    await M.accept(ctx.match[1], me);
    await answer(ctx, 'Tasdiqlandi');
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
  }));
  bot.action(/^mx:(.+)$/, safe(async (ctx) => {
    const me = await ensurePlayer(ctx.from);
    await M.cancel(ctx.match[1], me);
    await answer(ctx, 'Bekor qilindi');
    await ctx.editMessageText('✖️ O\'yin bekor qilindi.').catch(() => {});
  }));
  require('./eslatma').tugmalar(bot, safe, answer);
  bot.action('mno', safe(async (ctx) => { await answer(ctx, 'Mayli'); await ctx.deleteMessage().catch(() => {}); }));

  bot.action(/^ev:(ok|tr|no):([0-9a-f-]{36})$/, safe((ctx) => require('./events').decide(ctx, ctx.match[1], ctx.match[2])));
  bot.action(/^tw:(s|r|t|m):(.+)$/, safe(wizardStep));
  bot.action(/^tj:(.+)$/, safe(async (ctx) => { const p = await T.register(ctx.match[1], ctx.from); await answer(ctx, `✅ ${p.name}, ro'yxatdasiz!`); }));
  bot.action(/^tl:(.+)$/, safe(async (ctx) => { await T.leave(ctx.match[1], ctx.from); await answer(ctx, "Ro'yxatdan chiqdingiz"); }));
  bot.action(/^ts:(.+)$/, safe(async (ctx) => { await answer(ctx); await T.start(ctx.match[1], ctx.from.id); }));
  bot.action(/^tx:(.+)$/, safe(async (ctx) => {
    const t = await T.get(ctx.match[1]);
    if (!t || Number(t.organizer_tg) !== ctx.from.id) return answer(ctx, 'Faqat tashkilotchi bekor qila oladi', true);
    await answer(ctx);
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
    await T.cancel(t.id, ctx.from.id);
  }));
  bot.action(/^ta:(.+)$/, safe(async (ctx) => {
    await answer(ctx);
    await T.approve(ctx.match[1], ctx.from.id);
    await ctx.editMessageReplyMarkup({ inline_keyboard: [[{ text: '⚖️ Hakam qarori', callback_data: `th:${ctx.match[1]}` }]] }).catch(() => {});
    await ctx.reply("✅ Tasdiqlandi va guruhga e'lon qilindi.");
  }));
  bot.action(/^th:(.+)$/, safe(arbiterMenu));
  bot.action(/^hr:(.+)$/, safe(arbiterBoards));
  bot.action(/^hb:(.+)$/, safe(arbiterResultChoice));
  bot.action(/^hv:(.+):([1-4])$/, safe(arbiterResultPicked));
  bot.action(/^hd:(.+)$/, safe(arbiterPlayers));
  bot.action(/^hp:(.+)$/, safe(arbiterPlayerPicked));
  bot.action('hc', safe(async (ctx) => {
    await answer(ctx, 'Yopildi');
    const st = pendingReason.get(ctx.from.id);
    if (st) pendingReason.set(ctx.from.id, { tid: st.tid });
    await ctx.deleteMessage().catch(() => {});
  }));

  // O'yin tahlili ("Tahlilni ochish") va g'irrom qarori tugmalari
  require('./tahlil').registerBot(bot, { safe, answer, sendCard });

  bot.on('text', safe(async (ctx) => {
    if (isGroup(ctx)) return;
    if (await reasonText(ctx)) return;
    if (await keyboardText(ctx)) return;
    return welcome(ctx);
  }));

  bot.catch((err) => logger.error(`O'yin boti xatosi: ${err.message}`));
}

const startPlayBot = async () => {
  if (!bot) { logger.info("PLAY_BOT_TOKEN yo'q — o'yin boti o'chiq"); return null; }
  await require('../utils/telegramReady').telegramReady(bot.telegram, "O'yin boti", { totalMs: 60000 });
  bot.botInfo = await bot.telegram.getMe();
  // Turnir buyruqlari ishlaydi, lekin hozircha menyuda ko'rsatilmaydi
  await bot.telegram.setMyCommands([
    { command: 'start', description: "♟ O'ynash va yo'riqnoma" },
    { command: 'top', description: "🏆 Eng kuchli o'yinchilar" },
    { command: 'taklif', description: "🤝 Do'st chaqirish: ikkalangizga 2 kun Pro" },
    { command: 'game', description: "🎮 O'yin kartasi: do'stlarga ulashish" },
    { command: 'ulash', description: '🌐 Chess.com / Lichess hisobini ulash' }
  ]).catch(() => {});
  await bot.telegram.setMyCommands([
    { command: 'oyin', description: "⚡ Tezkor o'yin: /oyin 3+2" },
    { command: 'top', description: "🏆 Guruh va LIVO reytingi" },
    { command: 'game', description: "🎮 O'yin kartasi va guruh rekordlari" },
    { command: 'livo', description: "🎬 Partiyaga javob qilib yozing: video tahlil" },
    { command: 'vaqt', description: "⏰ Kelishilgan vaqtga o'yin: /vaqt 13:00 5+0" }
  ], { scope: { type: 'all_group_chats' } }).catch(() => {});
  await bot.telegram.callApi('setMyName', { name: 'LIVO Chess Play' }).catch(() => {});
  require('../utils/botAvatar').setBotAvatarOnce(bot.telegram, 'play');
  // Profil matnlari (uz + ru): faqat Telegram'dagidan farq qilsa yangilanadi
  await require('./botProfile').sync(bot.telegram, logger).catch((e) => logger.warn(`Bot profili: ${e.message}`));
  // Pastdagi tugma — ilova (Mini App). O'yin kartasi esa do'stni chaqirish uchun (chatga tashlanadi).
  await bot.telegram.setChatMenuButton({ menuButton: isHttps() ? { type: 'web_app', text: "O'ynash", web_app: { url: appUrl() } } : { type: 'commands' } })
    .catch((e) => logger.warn(`O'yin boti menyu tugmasi: ${e.message}`));
  T.init({ telegram: bot.telegram, username: bot.botInfo.username, url: baseUrl() });
  T.startScheduler();
  M.init({ telegram: bot.telegram, username: bot.botInfo.username, publicUrl: baseUrl() });
  await bots.init({ telegram: bot.telegram });
  taklif.init({ telegram: bot.telegram, username: bot.botInfo.username });
  gamecard.init(bot.telegram);
  require('./eslatma').start({ telegram: bot.telegram, base: baseUrl() });
  require('./tahlil').init({ telegram: bot.telegram, username: bot.botInfo.username, url: baseUrl() });
  require('./feed').init({ telegram: bot.telegram, username: bot.botInfo.username });
  refreshPodium().catch(() => {});
  bot.launch().catch((e) => logger.error(`O'yin boti to'xtadi: ${e.message}`));
  logger.success(`✅ O'yin boti ishga tushdi: @${bot.botInfo.username}`);
  return bot;
};

module.exports = { playBot: bot, startPlayBot };
