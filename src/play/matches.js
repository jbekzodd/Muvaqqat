const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const games = require('./games');
const { getPlayers } = require('./players');

/**
 * Kelishilgan vaqtdagi o'yin ("13:00 da o'ynaymiz").
 *
 *  proposed  — taklif yuborildi, raqib tasdiqlashi kerak
 *  accepted  — ikkalasi rozi; 5 daqiqa oldin eslatma keladi
 *  playing   — vaqti keldi, doska ochildi
 *  done / missed / cancelled
 *
 * Vaqti kelgach raqibni 10 daqiqa kutamiz. O'yin boshlanmagan bo'lsa (2 yurish
 * bo'lmagan): kirgan odam texnik g'alaba (ochko) oladi; hech kim kirmasa — bekor.
 * Vaqtgacha istalgan tomon bekor qila oladi.
 */

const WAIT_MIN = 10;
const REMIND_MIN = 5;

let tg = null;
let url = '';
let botName = '';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fail = (message) => { const e = new Error(message); e.expose = true; throw e; };
const fmtTime = (d) => new Date(d).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const tc = (m) => `${m.time_base / 60}+${m.increment}`;
const gameButton = (gameId) => ({ inline_keyboard: [[{ text: "♟ Doskani ochish", url: `https://t.me/${botName}?start=g_${gameId}` }]] });

const say = (chatId, text, extra = {}) => (tg && chatId > 0
  ? tg.sendMessage(chatId, text, { parse_mode: 'HTML', ...extra }).catch((e) => logger.warn(`Uchrashuv xabari (${chatId}): ${e.message}`))
  : null);

// "13:00", "13.00", "15.12 13:00" -> Date (Toshkent vaqti). Bugun o'tib ketgan bo'lsa — ertaga.
const parseWhen = (text) => {
  const m = String(text).trim().match(/^(?:(\d{1,2})[./-](\d{1,2})\s+)?(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const [, d, mo, h, mi] = m;
  if (Number(h) > 23 || Number(mi) > 59) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date()).split('-');
  let year = Number(today[0]);
  const month = mo ? Number(mo) : Number(today[1]);
  const day = d ? Number(d) : Number(today[2]);
  let date = new Date(`${year}-${pad(month)}-${pad(day)}T${pad(h)}:${pad(mi)}:00+05:00`);
  if (isNaN(date)) return null;
  if (date < new Date()) {
    if (d) { year += 1; date = new Date(`${year}-${pad(month)}-${pad(day)}T${pad(h)}:${pad(mi)}:00+05:00`); }
    else date = new Date(date.getTime() + 864e5);
  }
  return date;
};

const get = async (id) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase.from('matches').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};

const propose = async ({ challenger, base, inc, startAt, chatId = null }) => {
  if (startAt.getTime() - Date.now() < 2 * 60000) fail("Vaqt kamida 2 daqiqa keyin bo'lishi kerak");
  if (startAt.getTime() - Date.now() > 7 * 864e5) fail("Ko'pi bilan 7 kun oldindan kelishish mumkin");
  if (!games.TIME_CONTROLS.some(([b, i]) => b === base && i === inc)) fail("Bunday vaqt nazorati yo'q");
  const { data, error } = await supabase.from('matches').insert({
    challenger_id: challenger.id, time_base: base, increment: inc, start_at: startAt.toISOString(), chat_id: chatId
  }).select('*').single();
  if (error) throw error;
  return data;
};

const accept = async (id, player) => {
  const m = await get(id);
  if (!m) fail('Taklif topilmadi');
  if (m.challenger_id === player.id) fail("Bu o'zingizning taklifingiz — havolani raqibingizga yuboring");
  if (m.status !== 'proposed') fail(m.opponent_id === player.id ? 'Siz allaqachon tasdiqlagansiz' : 'Bu taklifni boshqa odam qabul qilgan yoki bekor qilingan');
  if (new Date(m.start_at) <= new Date()) fail("Taklif vaqti o'tib ketgan");
  const { data, error } = await supabase.from('matches').update({ opponent_id: player.id, status: 'accepted' })
    .eq('id', id).eq('status', 'proposed').select('*').single();
  if (error || !data) fail('Taklifni boshqa odam qabul qildi');
  const ps = await getPlayers([data.challenger_id, data.opponent_id]);
  const c = ps.get(data.challenger_id), o = ps.get(data.opponent_id);
  const cancelKb = { inline_keyboard: [[{ text: '✖️ Bekor qilish', callback_data: `mx:${data.id}` }]] };
  const text = (opp) => `✅ Kelishildi: <b>${esc(opp.name)}</b> bilan <b>${fmtTime(data.start_at)}</b> da, ${tc(data)}.\n\n` +
    `${REMIND_MIN} daqiqa oldin eslataman, vaqti kelganda doska ochiladi. Raqib ${WAIT_MIN} daqiqa ichida kirmasa — g'alaba sizga.`;
  await say(c.telegram_id, text(o), { reply_markup: cancelKb });
  await say(o.telegram_id, text(c), { reply_markup: cancelKb });
  return data;
};

const cancel = async (id, player) => {
  const m = await get(id);
  if (!m) fail('Taklif topilmadi');
  if (![m.challenger_id, m.opponent_id].includes(player.id)) fail('Bu sizning uchrashuvingiz emas');
  if (!['proposed', 'accepted'].includes(m.status)) fail("Endi bekor qilib bo'lmaydi — o'yin boshlangan yoki tugagan");
  await supabase.from('matches').update({ status: 'cancelled' }).eq('id', id);
  const other = m.challenger_id === player.id ? m.opponent_id : m.challenger_id;
  if (other) {
    const o = (await getPlayers([other])).get(other);
    if (o) await say(o.telegram_id, `✖️ <b>${esc(player.name)}</b> ${fmtTime(m.start_at)} dagi o'yinni bekor qildi.`);
  }
  return m;
};

// ---------------- Vaqt nazorati (har 30 soniyada) ----------------

const tick = async () => {
  const now = Date.now();
  const { data, error } = await supabase.from('matches').select('*').in('status', ['proposed', 'accepted', 'playing'])
    .lte('start_at', new Date(now + REMIND_MIN * 60000).toISOString());
  if (error) throw error;

  for (const m of data) {
    const start = new Date(m.start_at).getTime();

    // Hech kim qabul qilmagan taklif eskiradi
    if (m.status === 'proposed') {
      if (now >= start) await supabase.from('matches').update({ status: 'missed' }).eq('id', m.id);
      continue;
    }
    const ps = await getPlayers([m.challenger_id, m.opponent_id]);
    const c = ps.get(m.challenger_id), o = ps.get(m.opponent_id);
    if (!c || !o) continue;

    if (m.status === 'accepted' && now < start && !m.reminded) {
      await supabase.from('matches').update({ reminded: true }).eq('id', m.id);
      for (const [me, opp] of [[c, o], [o, c]]) {
        await say(me.telegram_id, `⏰ ${Math.max(1, Math.round((start - now) / 60000))} daqiqadan keyin <b>${esc(opp.name)}</b> bilan o'yin (${tc(m)}). Tayyor turing!`);
      }
      continue;
    }

    if (m.status === 'accepted' && now >= start) {
      const white = Math.random() < 0.5;
      const g = await games.create({
        creatorId: c.id, timeBase: m.time_base, inc: m.increment,
        whiteId: white ? c.id : o.id, blackId: white ? o.id : c.id, readyMs: 0
      });
      await supabase.from('matches').update({ status: 'playing', game_id: g.id }).eq('id', m.id);
      for (const [me, opp, color] of [[c, o, white ? 'oqlar' : 'qoralar'], [o, c, white ? 'qoralar' : 'oqlar']]) {
        await say(me.telegram_id,
          `♟ Vaqt bo'ldi! <b>${esc(opp.name)}</b> bilan o'yin boshlandi — siz ${color} bilan, ${tc(m)}.\n` +
          `Raqib ${WAIT_MIN} daqiqa ichida kirmasa, texnik g'alaba sizga beriladi.`, { reply_markup: gameButton(g.id) });
      }
      continue;
    }

    if (m.status === 'playing' && m.game_id) {
      const g = await games.get(m.game_id);
      if (!g) continue;
      if (g.status === 'finished' || g.status === 'aborted') {
        await supabase.from('matches').update({ status: 'done' }).eq('id', m.id);
        continue;
      }
      if (now < start + WAIT_MIN * 60000 || g.moves.length >= 2) {
        if (g.moves.length >= 2) await supabase.from('matches').update({ status: 'done' }).eq('id', m.id);
        continue;
      }
      // 10 daqiqa o'tdi, o'yin boshlanmadi: kim kirgan bo'lsa — o'sha yutadi
      const w = g.joined.has(g.whiteId) || g.moves.length >= 1;
      const b = g.joined.has(g.blackId);
      if (w !== b) {
        await games.setResult(g.id, w ? '1-0' : '0-1', 'forfeit');
        const winner = (w ? g.whiteId : g.blackId) === c.id ? c : o;
        const loser = winner === c ? o : c;
        await say(winner.telegram_id, `🏆 <b>${esc(loser.name)}</b> ${WAIT_MIN} daqiqa ichida kirmadi — texnik g'alaba (ochko) sizga.`);
        await say(loser.telegram_id, `⌛ Siz ${WAIT_MIN} daqiqa ichida o'yinga kirmadingiz — <b>${esc(winner.name)}</b>ga texnik g'alaba berildi.`);
        await supabase.from('matches').update({ status: 'done' }).eq('id', m.id);
      } else if (!w && !b) {
        await games.abort(g);
        for (const p of [c, o]) await say(p.telegram_id, `⌛ Hech kim o'yinga kirmadi — ${fmtTime(m.start_at)} dagi o'yin bekor qilindi.`);
        await supabase.from('matches').update({ status: 'missed' }).eq('id', m.id);
      } else {
        // Ikkalasi kirgan, lekin navbatdagi tomon 10 daqiqa yurmadi — u yutqazadi
        await games.setResult(g.id, g.moves.length === 0 ? '0-1' : '1-0', 'forfeit');
        await supabase.from('matches').update({ status: 'done' }).eq('id', m.id);
      }
    }
  }
};

let timer = null;
const init = ({ telegram, username, publicUrl }) => {
  tg = telegram; botName = username; url = publicUrl;
  clearInterval(timer);
  timer = setInterval(() => tick().catch((e) => logger.error(`Uchrashuvlar: ${e.message}`)), 30000);
};
const inviteLink = (m) => `https://t.me/${botName}?start=m_${m.id}`;

module.exports = { init, parseWhen, propose, accept, cancel, get, inviteLink, fmtTime, tc, WAIT_MIN };
