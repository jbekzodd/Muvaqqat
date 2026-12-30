// Ega va adminlar uchun: istalgan tugagan o'yin (arxivdan) tahlil qilinib, videosi ularning Telegramiga boradi.
// O'yinchining kunlik limitiga va g'irrom bahosiga ta'sir qilmaydi.
const { supabase } = require('../../config/database');
const store = require('./store'); const A = require('./analyzer'); const P = require('../players'); const logger = require('../../utils/logger');
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
const busy = new Set();

const recordOf = async (g, { engine, opts }) => {
  const old = await store.getAnalysis(g.id).catch(() => null); if (old?.plies?.length) return old;
  const ps = await P.getPlayers([g.white_id, g.black_id]); const w = ps.get(g.white_id) || {}; const b = ps.get(g.black_id) || {};
  const an = await A.analyse({ startFen: g.start_fen, moves: g.moves }, engine(g.id), opts());
  if (!an.plies.length) throw new Error("yurish yo'q");
  const nm = (p, delta) => ({ id: p.id, name: p.is_bot ? "LIVO o'yinchisi" : p.name || '?', rating: p.rating, bot: !!p.is_bot, delta });
  const record = { v: 1, gameId: g.id, at: new Date(g.finished_at || Date.now()).getTime(), result: g.result, reason: g.reason, tc: g.time_base ? `${Math.round(g.time_base / 60)}+${g.increment || 0}` : null,
    clock: g.time_base ? { base: g.time_base, inc: g.increment || 0 } : null, rated: !!g.rated, startFen: g.start_fen || null, names: { w: nm(w, g.white_delta), b: nm(b, g.black_delta) }, km: A.keyMoments(an), focus: {}, full: [], ...an };
  store.saveAnalysis(g.id, record); return record;
};

/** chatId: eganing Telegram raqami, player: kimning profilidan ochilgan (video o'sha tomondan ko'rsatiladi). Navbatga qo'yib, darrov javob qaytaradi. */
const request = async ({ gameId, chatId, player = null }, D) => {
  const id = String(gameId || ''); if (!/^[\w-]{4,40}$/.test(id)) fail("O'yin topilmadi");
  if (!chatId) fail("Telegram hisobingiz ulanmagan");
  const { data: g } = await supabase.from('games').select('*').eq('id', id).maybeSingle();
  if (!g) fail("O'yin topilmadi"); if (g.status !== 'finished') fail("O'yin hali tugamagan"); if ((g.moves || []).length < 6) fail("O'yin juda qisqa, tahlil uchun kamida 3 yurish kerak");
  const k = `${id}:${chatId}`; if (busy.has(k)) fail('Bu video allaqachon tayyorlanyapti');
  busy.add(k);
  const run = async () => {
    try {
      const record = await recordOf(g, D); const viewer = player && String(g.black_id) === String(player) ? 'b' : 'w'; const me = record.names[viewer]; const opp = record.names[viewer === 'w' ? 'b' : 'w'];
      const esc = require('./caption').esc;
      await D.sendReport(chatId, record, { viewer, head: `🎬 <b>${esc(me.name)}</b> va <b>${esc(opp.name)}</b> o'yini, ${new Date(record.at).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' })}.`, kb: { inline_keyboard: [[D.openBtn(id)]] } });
    } catch (e) {
      logger.warn(`Ega videosi (${id}): ${e.message}`);
      await D.tg()?.sendMessage(chatId, "😕 Bu o'yinning videosi chiqmadi. Birozdan keyin qayta bosib ko'ring.").catch(() => {});
    } finally { busy.delete(k); }
  };
  if (!D.push({ id: `ega-${id}`.slice(0, 80), playerId: `ega:${chatId}`, queuedAt: Date.now(), run })) { busy.delete(k); fail("Hozir navbat to'la. Birozdan keyin qayta bosing"); }
  return { ahead: D.ahead(`ega-${id}`.slice(0, 80)) };
};
module.exports = { request };
