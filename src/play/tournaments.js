const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const games = require('./games');
const { getPlayers, ensurePlayer } = require('./players');
const P = require('./pairing');

/**
 * Guruh turnirlari: Shveytsariya va Olimpiya tizimi.
 *
 * Hayot yo'li: registration → (tashkilotchi "Boshlash") → pending (qur'a
 * tashkilotchiga tasdiqlashga yuborildi) → running (tur o'ynalmoqda) →
 * tur tugadi → yana pending … → finished.
 *
 * Hakam qarorlari (natijani belgilash, chetlatish) faqat tashkilotchiga
 * ruxsat etiladi va sababsiz qabul qilinmaydi — guruhda e'lon qilinadi.
 */

let tg = null;        // Telegram API (o'yin boti)
let botName = null;   // @username, havolalar uchun
let publicUrl = null; // https://… — jadval sahifasi

const init = ({ telegram, username, url }) => { tg = telegram; botName = username; publicUrl = url; };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Guruhda o'yinchini belgilash (bosilsa profili ochiladi, unga bildirishnoma boradi)
const mention = (p) => (Number(p?.telegram_id) > 0
  ? `<a href="tg://user?id=${p.telegram_id}">${esc(p.name)}</a>`
  : esc(p?.name || '?'));
const tc = (t) => `${t.time_base / 60}+${t.increment}`;
const sysName = (t) => (t.system === 'swiss' ? `Shveytsariya, ${t.rounds} tur` : 'Olimpiya tizimi');
const fmtMin = (m) => (m >= 1440 ? `${m / 1440} kun` : m >= 60 ? `${m / 60} soat` : `${m} daqiqa`);
const RES = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '0-0': '0–0', bye: 'bay' };
const startLink = (payload) => `https://t.me/${botName}?start=${payload}`;
const tableUrl = (t) => (publicUrl ? `${publicUrl}/play/#t=${t.id}` : startLink(`t_${t.id}`));

const say = (chatId, text, extra = {}) =>
  tg.sendMessage(chatId, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra })
    .catch((e) => { logger.warn(`Turnir xabari yuborilmadi (${chatId}): ${e.message}`); return null; });

const fail = (message) => { const e = new Error(message); e.expose = true; throw e; };

// Bitta turnirdagi o'zgarishlar navbat bilan bajariladi: ikki o'yin bir
// vaqtda tugasa ham keyingi tur ikki marta tuzilmaydi
const queues = new Map();
const locked = (fn) => (tid, ...args) => {
  const prev = queues.get(tid) || Promise.resolve();
  const run = prev.catch(() => {}).then(() => fn(tid, ...args));
  queues.set(tid, run.finally(() => { if (queues.get(tid) === run) queues.delete(tid); }));
  return run;
};

// ---------------- Bazadan o'qish ----------------

const get = async (id) => {
  const { data, error } = await supabase.from('tournaments').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};

const activeInChat = async (chatId) => {
  const { data, error } = await supabase.from('tournaments').select('*')
    .eq('chat_id', chatId).in('status', ['review', 'registration', 'pending', 'running'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
};

const lastInChat = async (chatId) => {
  const { data } = await supabase.from('tournaments').select('*').eq('chat_id', chatId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data;
};

const members = async (tid) => {
  const { data, error } = await supabase.from('tournament_players').select('*').eq('tournament_id', tid);
  if (error) throw error;
  const ps = await getPlayers(data.map((r) => r.player_id));
  return data.map((r) => ({ ...ps.get(r.player_id), withdrawn: r.withdrawn, eliminated: r.eliminated, joinedAt: r.joined_at }))
    .filter((p) => p.id);
};

const pairingsOf = async (tid, round = null) => {
  let q = supabase.from('pairings').select('*').eq('tournament_id', tid);
  if (round) q = q.eq('round', round);
  const { data, error } = await q.order('round').order('board');
  if (error) throw error;
  return data;
};

const table = async (t) => P.standings(await members(t.id), await pairingsOf(t.id));

// ---------------- Yaratish va ro'yxatdan o'tish ----------------

const registrationText = (t, list, organizerName) =>
  `🏆 <b>${esc(t.title)}</b>\n\n` +
  `Tizim: ${sysName(t)}\nVaqt nazorati: ${tc(t)}\nHar tur uchun muddat: ${fmtMin(t.round_minutes)}\n` +
  `Tashkilotchi: ${esc(organizerName)}\n\n` +
  `<b>Qatnashchilar (${list.length}):</b>\n` +
  (list.length ? list.map((p, i) => `${i + 1}. ${esc(p.name)} (${p.rating})`).join('\n') : '— hali hech kim —') +
  `\n\n“Qatnashaman” tugmasini bosing.`;

const registrationKeyboard = (t) => ({
  inline_keyboard: [
    [{ text: '✅ Qatnashaman', callback_data: `tj:${t.id}` }, { text: '🚪 Chiqish', callback_data: `tl:${t.id}` }],
    [{ text: '▶️ Boshlash', callback_data: `ts:${t.id}` }, { text: '✖️ Bekor qilish', callback_data: `tx:${t.id}` }]
  ]
});

const refreshRegistration = async (t) => {
  if (!t.message_id) return;
  const list = (await members(t.id)).sort((a, b) => b.rating - a.rating);
  const org = (await getPlayers([t.organizer_id])).get(t.organizer_id);
  await tg.editMessageText(t.chat_id, t.message_id, undefined, registrationText(t, list, org?.name), {
    parse_mode: 'HTML', reply_markup: registrationKeyboard(t)
  }).catch(() => {});
};

// ---------------- Platforma tasdig'i ----------------
// Har bir yangi turnir avval LIVO egasiga (PLATFORM_ADMINS) boradi. Tasdiqlansa — ro'yxat ochiladi.
const approverNames = () => (process.env.PLATFORM_ADMINS || 'bekzodd_AI,jovliyev_bekzod')
  .split(',').map((s) => s.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
const isApprover = (tgUser) => !!tgUser?.username && approverNames().includes(tgUser.username.toLowerCase());

const approvers = async () => {
  const names = approverNames();
  if (!names.length) return [];
  const { data, error } = await supabase.from('players').select('*').eq('is_bot', false).not('username', 'is', null);
  if (error) throw error;
  return data.filter((p) => names.includes(String(p.username).toLowerCase()));
};

const reviewText = (t, org) =>
  `🆕 <b>Yangi turnir tasdiqlash uchun</b>\n\n<b>${esc(t.title)}</b>\nGuruh: ${esc(t.chat_title)}\n` +
  `Tashkilotchi: ${mention(org)}${org?.username ? ` (@${esc(org.username)})` : ''}\n` +
  `Tizim: ${sysName(t)} · ${tc(t)} · har tur ${fmtMin(t.round_minutes)}`;

const create = async ({ chatId, chatTitle, organizer, title, system, rounds, base, inc, minutes, messageId }) => {
  if (await activeInChat(chatId)) fail("Bu guruhda tugallanmagan turnir bor. Avval uni yakunlang yoki bekor qiling.");
  const org = await ensurePlayer(organizer);
  const selfApproved = isApprover(organizer);
  const { data: t, error } = await supabase.from('tournaments').insert({
    chat_id: chatId, chat_title: chatTitle, organizer_id: org.id, organizer_tg: organizer.id,
    title, system, rounds, time_base: base, increment: inc, round_minutes: minutes, message_id: messageId,
    status: selfApproved ? 'registration' : 'review', approved_by: selfApproved ? organizer.id : null
  }).select('*').single();
  if (error) throw error;
  logger.info(`🏆 Turnir yaratildi: ${title} (${chatTitle})${selfApproved ? '' : ' — tasdiq kutilmoqda'}`);
  if (selfApproved) { await refreshRegistration(t); return t; }

  const list = await approvers();
  await tg.editMessageText(t.chat_id, t.message_id, undefined,
    `🏆 <b>${esc(t.title)}</b>\n\n⏳ Turnir LIVO Chess tomonidan tasdiqlanishini kutmoqda. Tasdiqlangach shu yerda ro'yxat ochiladi.`,
    { parse_mode: 'HTML' }).catch(() => {});
  let sent = 0;
  for (const a of list) {
    const ok = await say(a.telegram_id, reviewText(t, org), { reply_markup: { inline_keyboard: [
      [{ text: '✅ Tasdiqlash', callback_data: `pa:${t.id}` }, { text: '✖️ Rad etish', callback_data: `pr:${t.id}` }]
    ] } });
    if (ok) sent++;
  }
  if (!sent) logger.warn(`Turnir tasdiqlovchisi topilmadi: ${approverNames().join(', ')} o'yin botida /start bosishi kerak`);
  return t;
};

const platformDecision = async (tid, tgUser, ok) => {
  if (!isApprover(tgUser)) fail("Turnirni faqat LIVO Chess ma'muriyati tasdiqlaydi");
  const t = await get(tid);
  if (!t) fail('Turnir topilmadi');
  if (t.status !== 'review') fail(t.status === 'cancelled' ? 'Bu turnir rad etilgan' : 'Bu turnir allaqachon tasdiqlangan');
  if (!ok) {
    await supabase.from('tournaments').update({ status: 'cancelled', approved_by: tgUser.id }).eq('id', tid);
    await tg.editMessageText(t.chat_id, t.message_id, undefined, `✖️ <b>${esc(t.title)}</b> turniri tasdiqlanmadi.`, { parse_mode: 'HTML' }).catch(() => {});
    await say(t.organizer_tg, `✖️ “${esc(t.title)}” turniringiz LIVO Chess tomonidan tasdiqlanmadi.`);
    return t;
  }
  const { data: t2 } = await supabase.from('tournaments').update({ status: 'registration', approved_by: tgUser.id }).eq('id', tid).select('*').single();
  await refreshRegistration(t2);
  await say(t.organizer_tg, `✅ “${esc(t.title)}” turniringiz tasdiqlandi — guruhda ro'yxat ochildi.`);
  return t2;
};

const register = async (tid, tgUser) => {
  const t = await get(tid);
  if (!t || t.status !== 'registration') fail("Ro'yxatdan o'tish yopilgan");
  const p = await ensurePlayer(tgUser);
  const { error } = await supabase.from('tournament_players')
    .upsert({ tournament_id: tid, player_id: p.id }, { onConflict: 'tournament_id,player_id', ignoreDuplicates: true });
  if (error) throw error;
  await refreshRegistration(t);
  return p;
};

const leave = async (tid, tgUser) => {
  const t = await get(tid);
  if (!t || t.status !== 'registration') fail("Turnir boshlangan — endi chiqib bo'lmaydi");
  const p = await ensurePlayer(tgUser);
  await supabase.from('tournament_players').delete().eq('tournament_id', tid).eq('player_id', p.id);
  await refreshRegistration(t);
};

const assertOrganizer = (t, tgId) => {
  if (!t) fail('Turnir topilmadi');
  if (Number(t.organizer_tg) !== Number(tgId)) fail('Buni faqat tashkilotchi qila oladi');
};

const cancel = async (tid, tgId) => {
  const t = await get(tid);
  assertOrganizer(t, tgId);
  if (t.status === 'finished' || t.status === 'cancelled') return;
  await supabase.from('tournaments').update({ status: 'cancelled' }).eq('id', tid);
  for (const p of await pairingsOf(tid, t.current_round)) {
    if (p.game_id && p.status === 'playing') await games.setResult(p.game_id, '0-0', 'abort').catch(() => {});
  }
  await say(t.chat_id, `✖️ <b>${esc(t.title)}</b> bekor qilindi.`);
};

// ---------------- Qur'a ----------------

// Shveytsariya uchun har bir o'yinchining tarixi
const history = (list, allPairings) => {
  const map = new Map(list.map((p) => [p.id, { ...p, opponents: new Set(), colors: [], hadBye: false }]));
  for (const g of allPairings) {
    const w = map.get(g.white_id), b = map.get(g.black_id);
    if (!g.black_id) { if (w) w.hadBye = true; continue; }
    if (w) { w.opponents.add(g.black_id); w.colors.push('w'); }
    if (b) { b.opponents.add(g.white_id); b.colors.push('b'); }
  }
  return map;
};

const winnerOf = (p) => (p.result === '1-0' || p.result === 'bye' ? p.white_id : p.result === '0-1' ? p.black_id : null);

const makeRound = async (t) => {
  const all = await pairingsOf(t.id);
  const list = (await members(t.id)).filter((p) => !p.withdrawn && !p.eliminated);
  let games_;
  if (t.system === 'swiss') {
    const scores = new Map((await table(t)).map((r) => [r.id, r.score]));
    const hist = history(list, all);
    games_ = P.swissPairings([...hist.values()].map((p) => ({ ...p, score: scores.get(p.id) || 0 })), t.current_round);
  } else if (t.current_round === 1) {
    games_ = P.knockoutFirstRound(list);
  } else {
    const prev = all.filter((p) => p.round === t.current_round - 1).sort((a, b) => a.board - b.board);
    const alive = new Set(list.map((p) => p.id));
    const byId = history(list, all); // ranglar navbatlanishi uchun tarix bilan
    const winners = prev.map(winnerOf).filter((id) => id && alive.has(id)).map((id) => byId.get(id));
    games_ = P.knockoutNextRound(winners, t.current_round);
  }
  const rows = games_.map((g, i) => ({
    tournament_id: t.id, round: t.current_round, board: i + 1,
    white_id: g.white.id, black_id: g.black ? g.black.id : null,
    status: 'proposed'
  }));
  if (rows.length) {
    const { error } = await supabase.from('pairings').insert(rows);
    if (error) throw error;
  }
  return pairingsOf(t.id, t.current_round);
};

const pairingLines = async (t, list) => {
  const ps = await getPlayers(list.flatMap((p) => [p.white_id, p.black_id]));
  const scores = new Map((await table(t)).map((r) => [r.id, r.score]));
  const nm = (id) => `${mention(ps.get(id))} (${scores.get(id) || 0})`;
  return list.map((p) => (p.black_id
    ? `${p.board}-stol: ${nm(p.white_id)} — ${nm(p.black_id)}${p.result ? `  <b>${RES[p.result]}</b>` : ''}`
    : `${p.board}. Bay (raqibsiz, +1): ${nm(p.white_id)}`)).join('\n');
};

// Qur'ani tashkilotchiga shaxsiy xabarda yuborish
const propose = async (t) => {
  const list = await pairingsOf(t.id, t.current_round);
  if (!list.length) return finishTournament(t);
  await say(t.organizer_tg,
    `📋 <b>${esc(t.title)}</b> — ${t.current_round}-tur qur'asi\n\n${await pairingLines(t, list)}\n\n` +
    `Tekshirib, tasdiqlang. Tasdiqlangandan keyin guruhga e'lon qilinadi.`,
    { reply_markup: { inline_keyboard: [
      [{ text: '✅ Tasdiqlash', callback_data: `ta:${t.id}` }],
      [{ text: '⚖️ Hakam qarori', callback_data: `th:${t.id}` }]
    ] } });
};

const start = async (tid, tgId) => {
  const t = await get(tid);
  assertOrganizer(t, tgId);
  if (t.status !== 'registration') fail('Turnir allaqachon boshlangan');
  const list = await members(tid);
  if (list.length < 2) fail("Kamida 2 ta qatnashchi kerak");
  const rounds = t.system === 'knockout' ? P.knockoutRounds(list.length) : Math.min(t.rounds, Math.max(1, list.length - 1 + (list.length % 2)));
  const { data: t2 } = await supabase.from('tournaments')
    .update({ status: 'pending', current_round: 1, rounds }).eq('id', tid).select('*').single();
  if (t.message_id) {
    await tg.editMessageReplyMarkup(t.chat_id, t.message_id, undefined, { inline_keyboard: [] }).catch(() => {});
  }
  await say(t.chat_id, `🏁 <b>${esc(t.title)}</b> boshlandi! Qatnashchilar: ${list.length}, turlar: ${rounds}.\nQur'a tashkilotchiga tasdiqlashga yuborildi.`);
  await makeRound(t2);
  await propose(t2);
};

// Tasdiqlash: o'yinlar yaratiladi, guruhga e'lon, o'yinchilarga xabar
const approve = async (tid, tgId) => {
  const t = await get(tid);
  assertOrganizer(t, tgId);
  if (t.status !== 'pending') fail("Tasdiqlanadigan qur'a yo'q");
  let list = await pairingsOf(tid, t.current_round);
  if (!list.length) {
    // Qur'a qandaydir sabab bilan tuzilmay qolgan — qaytadan tuzib, yana tasdiqlatamiz
    await makeRound(t);
    await propose(t);
    fail("Qur'a qayta tuzildi — tekshirib, yana tasdiqlang");
  }
  const now = new Date();
  for (const p of list) {
    if (p.status !== 'proposed') continue;
    if (!p.black_id) {
      await supabase.from('pairings').update({ result: 'bye', status: 'done' }).eq('id', p.id);
      continue;
    }
    const g = await games.create({ timeBase: t.time_base, inc: t.increment, whiteId: p.white_id, blackId: p.black_id, tournamentId: t.id });
    await supabase.from('pairings').update({ game_id: g.id, status: 'playing' }).eq('id', p.id);
  }
  const { data: t2 } = await supabase.from('tournaments')
    .update({ status: 'running', round_started_at: now.toISOString() }).eq('id', tid).select('*').single();

  const fresh = await pairingsOf(tid, t.current_round);
  const deadline = new Date(now.getTime() + t.round_minutes * 60000)
    .toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const ps = await getPlayers(fresh.flatMap((p) => [p.white_id, p.black_id]));
  const nm = (id) => ps.get(id)?.name || '?';
  const buttons = fresh.filter((p) => p.black_id).slice(0, 50).map((p) => [{
    text: `${p.board}. ${nm(p.white_id)} – ${nm(p.black_id)}`.slice(0, 60), url: startLink(`p_${p.id}`)
  }]);
  buttons.push([{ text: '📊 Jadval', url: tableUrl(t2) }]);
  await say(t.chat_id,
    `♟ <b>${esc(t.title)}</b> — ${t.current_round}-tur boshlandi\n` +
    `Vaqt: ${tc(t)} · o'ynash muddati: <b>${deadline}</b> gacha\n\n${await pairingLines(t2, fresh)}\n\n` +
    `O'z stolingizni bosing 👇 Muddatda o'ynamagan o'yinchiga texnik mag'lubiyat beriladi.`,
    { reply_markup: { inline_keyboard: buttons } });

  // O'yinchilarga shaxsan (botni ochgan bo'lsalar)
  for (const p of fresh.filter((x) => x.game_id)) {
    for (const [me, opp, color] of [[p.white_id, p.black_id, 'oqlar'], [p.black_id, p.white_id, 'qoralar']]) {
      const pl = ps.get(me);
      if (!pl) continue;
      say(pl.telegram_id,
        `♟ <b>${esc(t.title)}</b>, ${t.current_round}-tur\nRaqib: <b>${esc(nm(opp))}</b> · siz ${color} bilan\nMuddat: ${deadline} gacha`,
        { reply_markup: { inline_keyboard: [[{ text: "♟ O'yinni ochish", web_app: { url: `${publicUrl}/play/#g=${p.game_id}` } }]] } });
    }
  }
  return t2;
};

// ---------------- O'yin tugaganda ----------------

const onGameFinished = async (g) => {
  if (!g.tournamentId) return;
  return gameFinishedLocked(g.tournamentId, g);
};

const gameFinishedLocked = locked(async (tid, g) => {
  const { data: p } = await supabase.from('pairings').select('*').eq('game_id', g.id).maybeSingle();
  if (!p || p.status === 'done') return; // hakam allaqachon natija qo'ygan
  const t = await get(p.tournament_id);
  if (!t || t.status !== 'running') return;

  // Olimpiya tizimida durang bo'lmaydi — ranglar almashib qayta o'ynaladi
  if (t.system === 'knockout' && (g.result === '1/2-1/2')) {
    const re = await games.create({ timeBase: t.time_base, inc: t.increment, whiteId: p.black_id, blackId: p.white_id, tournamentId: t.id });
    await supabase.from('pairings').update({ game_id: re.id, white_id: p.black_id, black_id: p.white_id }).eq('id', p.id);
    const ps = await getPlayers([p.white_id, p.black_id]);
    for (const id of [p.white_id, p.black_id]) {
      const pl = ps.get(id);
      if (pl) say(pl.telegram_id, `🔁 Durang bo'ldi — olimpiya tizimida qayta o'ynaysiz, ranglar almashdi.`,
        { reply_markup: { inline_keyboard: [[{ text: "♟ Qayta o'yin", web_app: { url: `${publicUrl}/play/#g=${re.id}` } }]] } });
    }
    return;
  }
  await supabase.from('pairings').update({ result: g.result, status: 'done' }).eq('id', p.id);
  await afterResult(t);
});

const afterResult = async (t) => {
  const list = await pairingsOf(t.id, t.current_round);
  if (list.some((p) => p.status !== 'done')) return;

  // Olimpiya: yutqazganlar chiqib ketadi
  if (t.system === 'knockout') {
    for (const p of list) {
      const w = winnerOf(p);
      const losers = [p.white_id, p.black_id].filter((id) => id && id !== w);
      if (losers.length) await supabase.from('tournament_players').update({ eliminated: true }).eq('tournament_id', t.id).in('player_id', losers);
    }
  }
  const alive = (await members(t.id)).filter((p) => !p.withdrawn && !p.eliminated);
  const lastRound = t.system === 'swiss' ? t.current_round >= t.rounds : alive.length <= 1;

  await say(t.chat_id, `✅ <b>${esc(t.title)}</b> — ${t.current_round}-tur yakunlandi\n\n${await pairingLines(t, list)}\n\n${await standingsText(t, 10)}`,
    { reply_markup: { inline_keyboard: [[{ text: '📊 To\'liq jadval', url: tableUrl(t) }]] } });

  if (lastRound) return finishTournament(t);
  const { data: t2 } = await supabase.from('tournaments')
    .update({ status: 'pending', current_round: t.current_round + 1, round_started_at: null }).eq('id', t.id).select('*').single();
  await makeRound(t2);
  await propose(t2);
};

const standingsText = async (t, limit = 10) => {
  const rows = (await table(t)).slice(0, limit);
  const medal = ['🥇', '🥈', '🥉'];
  return `<b>Jadval:</b>\n` + rows.map((r, i) =>
    `${medal[i] || `${i + 1}.`} ${esc(r.name)} — <b>${r.score}</b>${t.system === 'swiss' ? ` (Bx ${r.buchholz})` : ''}${r.withdrawn ? ' · chetlatilgan' : ''}`).join('\n');
};

const finishTournament = async (t) => {
  await supabase.from('tournaments').update({ status: 'finished' }).eq('id', t.id);
  const rows = (await table(t)).filter((r) => !r.withdrawn);
  let podium;
  if (t.system === 'knockout') {
    const champ = rows.find((r) => !r.eliminated) || rows[0];
    podium = champ ? `🏆 G'olib: <b>${mention(champ)}</b>` : '';
  } else {
    podium = rows.slice(0, 3).map((r, i) => `${['🥇', '🥈', '🥉'][i]} <b>${mention(r)}</b> — ${r.score}`).join('\n');
  }
  await say(t.chat_id, `🏁 <b>${esc(t.title)}</b> yakunlandi!\n\n${podium}\n\nBarchaga rahmat!`,
    { reply_markup: { inline_keyboard: [[{ text: '📊 Yakuniy jadval', url: tableUrl(t) }]] } });
  logger.info(`🏁 Turnir yakunlandi: ${t.title}`);
};

// ---------------- Hakam qarorlari (sabab majburiy) ----------------

const logAction = async (t, action, { playerId = null, pairingId = null, detail, reason }) => {
  const { error } = await supabase.from('tournament_actions').insert({
    tournament_id: t.id, round: t.current_round, action, player_id: playerId, pairing_id: pairingId, detail, reason: reason.trim()
  });
  if (error) throw error;
};

const checkReason = (reason) => {
  if (!reason || reason.trim().length < 3) fail("Sabab yozilishi shart (kamida 3 ta belgi)");
  return reason.trim().slice(0, 500);
};

// Joriy turdagi stol natijasini belgilash
const setResult = async (tid, pairingId, result, reason, tgId) => {
  const t = await get(tid);
  assertOrganizer(t, tgId);
  reason = checkReason(reason);
  if (!['1-0', '0-1', '1/2-1/2', '0-0'].includes(result)) fail("Noto'g'ri natija");
  if (t.system === 'knockout' && (result === '1/2-1/2' || result === '0-0')) fail("Olimpiya tizimida g'olib bo'lishi shart");
  const { data: p } = await supabase.from('pairings').select('*').eq('id', pairingId).maybeSingle();
  if (!p || p.tournament_id !== tid || p.round !== t.current_round || !p.black_id) fail('Stol topilmadi');
  if (t.status !== 'running') fail("Natijani tur o'ynalayotganda belgilash mumkin");

  // Avval stolni yopamiz — o'yin tugash hodisasi natijani qayta yozmasin
  await supabase.from('pairings').update({ result, status: 'done' }).eq('id', p.id);
  if (p.game_id) await games.setResult(p.game_id, result, 'arbiter');

  const ps = await getPlayers([p.white_id, p.black_id]);
  const detail = `${p.board}-stol: ${ps.get(p.white_id)?.name} — ${ps.get(p.black_id)?.name}: ${RES[result]}`;
  await logAction(t, 'result', { pairingId: p.id, detail, reason });
  await say(t.chat_id, `⚖️ <b>Hakam qarori</b> (${esc(t.title)})\n${esc(detail)}\n<b>Sabab:</b> ${esc(reason)}`);
  await afterResult(t);
};

// O'yinchini chetlatish: joriy o'yini raqibga beriladi, keyingi turlarga qo'shilmaydi
const disqualify = async (tid, playerId, reason, tgId) => {
  const t = await get(tid);
  assertOrganizer(t, tgId);
  reason = checkReason(reason);
  if (!['pending', 'running'].includes(t.status)) fail('Turnir faol emas');
  const pl = (await getPlayers([playerId])).get(playerId);
  if (!pl) fail("O'yinchi topilmadi");
  await supabase.from('tournament_players').update({ withdrawn: true }).eq('tournament_id', tid).eq('player_id', playerId);
  await logAction(t, 'disqualify', { playerId, detail: pl.name, reason });
  await say(t.chat_id, `🚫 <b>Hakam qarori</b> (${esc(t.title)})\n<b>${esc(pl.name)}</b> turnirdan chetlatildi.\n<b>Sabab:</b> ${esc(reason)}`);

  const current = await pairingsOf(tid, t.current_round);
  if (t.status === 'pending') {
    // Qur'a hali tasdiqlanmagan — qaytadan tuzamiz
    await supabase.from('pairings').delete().eq('tournament_id', tid).eq('round', t.current_round);
    await makeRound(t);
    return propose(t);
  }
  const p = current.find((x) => x.status !== 'done' && (x.white_id === playerId || x.black_id === playerId));
  if (p) {
    const result = !p.black_id ? 'bye' : p.white_id === playerId ? '0-1' : '1-0';
    await supabase.from('pairings').update({ result: result === 'bye' ? '0-0' : result, status: 'done' }).eq('id', p.id);
    if (p.game_id) await games.setResult(p.game_id, result, 'arbiter');
  }
  await afterResult(t);
};

// ---------------- Muddat nazorati ----------------

const checkDeadlines = async () => {
  const { data } = await supabase.from('tournaments').select('*').eq('status', 'running');
  for (const t of data || []) {
    if (!t.round_started_at) continue;
    if (Date.now() < new Date(t.round_started_at).getTime() + t.round_minutes * 60000) continue;
    for (const p of await pairingsOf(t.id, t.current_round)) {
      if (p.status !== 'playing' || !p.game_id) continue;
      const g = await games.get(p.game_id);
      if (!g || g.status !== 'active' || g.moves.length >= 2) continue; // boshlangan o'yin soat bilan davom etadi
      // Kim o'yinga kirgan bo'lsa yutadi; hech kim kirmagan bo'lsa — ikkalasiga mag'lubiyat
      const w = g.joined.has(p.white_id) || g.moves.length >= 1;
      const b = g.joined.has(p.black_id);
      let result = w && !b ? '1-0' : b && !w ? '0-1' : '0-0';
      if (result === '0-0' && t.system === 'knockout') {
        // Olimpiyada kimdir o'tishi kerak — tashkilotchi hal qiladi
        await say(t.organizer_tg, `⏰ ${esc(t.title)}: ${p.board}-stolda hech kim o'ynamadi. “⚖️ Hakam qarori” orqali g'olibni belgilang.`,
          { reply_markup: { inline_keyboard: [[{ text: '⚖️ Hakam qarori', callback_data: `th:${t.id}` }]] } });
        continue;
      }
      await games.setResult(p.game_id, result, 'forfeit');
    }
  }
};

let timer = null;
const startScheduler = () => {
  games.events.on('finished', (g) => { onGameFinished(g).catch((e) => logger.error(`Turnir: ${e.message}`)); });
  timer = setInterval(() => checkDeadlines().catch((e) => logger.error(`Muddat tekshiruvi: ${e.message}`)), 60000);
};
const stopScheduler = () => clearInterval(timer);

// ---------------- Ommaviy ko'rinish (jadval sahifasi uchun) ----------------

const publicView = async (tid) => {
  const t = await get(tid);
  if (!t) return null;
  const [rows, all, acts] = await Promise.all([
    table(t), pairingsOf(tid),
    supabase.from('tournament_actions').select('*').eq('tournament_id', tid).order('created_at').then((r) => r.data || [])
  ]);
  const ps = await getPlayers(all.flatMap((p) => [p.white_id, p.black_id]));
  const nm = (id) => (id ? { id, name: ps.get(id)?.name || '?', rating: ps.get(id)?.rating } : null);
  const rounds = {};
  for (const p of all) {
    (rounds[p.round] ||= []).push({ board: p.board, white: nm(p.white_id), black: nm(p.black_id), result: p.result, status: p.status, gameId: p.game_id });
  }
  return {
    id: t.id, title: t.title, chat: t.chat_title, system: t.system, rounds: t.rounds, timeBase: t.time_base, inc: t.increment,
    status: t.status, currentRound: t.current_round, roundMinutes: t.round_minutes, roundStartedAt: t.round_started_at,
    standings: rows.map((r) => ({ id: r.id, name: r.name, rating: r.rating, score: r.score, buchholz: r.buchholz, withdrawn: r.withdrawn, eliminated: r.eliminated })),
    pairings: Object.entries(rounds).map(([round, list]) => ({ round: Number(round), list })),
    actions: acts.map((a) => ({ round: a.round, action: a.action, detail: a.detail, reason: a.reason, at: a.created_at }))
  };
};

// Ilovadagi "Musobaqalar" bo'limi: tasdiqlangan turnirlar (ko'rib chiqilayotgan va bekor qilinganlar yo'q)
const listPublic = async () => {
  const { data, error } = await supabase.from('tournaments')
    .select('id,title,chat_title,system,rounds,time_base,increment,status,current_round,created_at')
    .in('status', ['registration', 'pending', 'running', 'finished'])
    .order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  const ids = data.map((t) => t.id);
  const counts = {};
  if (ids.length) {
    const { data: tp } = await supabase.from('tournament_players').select('tournament_id').in('tournament_id', ids);
    for (const r of tp || []) counts[r.tournament_id] = (counts[r.tournament_id] || 0) + 1;
  }
  const order = { running: 0, pending: 0, registration: 1, finished: 2 };
  return data
    .map((t) => ({
      id: t.id, title: t.title, chat: t.chat_title, system: t.system, rounds: t.rounds,
      timeBase: t.time_base, inc: t.increment, status: t.status, currentRound: t.current_round,
      players: counts[t.id] || 0, createdAt: t.created_at
    }))
    .sort((a, b) => order[a.status] - order[b.status])
    .filter((t, i, all) => t.status !== 'finished' || all.filter((x) => x.status === 'finished').indexOf(t) < 8);
};

module.exports = {
  init, create, platformDecision: locked(platformDecision), isApprover,
  register: locked(register), leave: locked(leave), start: locked(start), approve: locked(approve),
  cancel: locked(cancel), setResult: locked(setResult), disqualify: locked(disqualify),
  get, activeInChat, lastInChat, members, pairingsOf, standingsText, publicView, listPublic,
  startScheduler, stopScheduler, RES
};
