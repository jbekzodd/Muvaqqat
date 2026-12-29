const crypto = require('crypto');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const external = require('./external');
const activity = require('./activity');

/**
 * Ota-onaga haftalik hisobot (yakshanba 19:00, Toshkent vaqti).
 * Faqat haqiqiy ma'lumot: LIVO o'yinlari, masalalar, guruh davomati,
 * ilovadagi faol daqiqalar, Lichess va Chess.com'dagi ochiq partiyalar.
 * Ma'lumot bo'lmasa "ma'lumot yo'q" deyiladi, son o'ylab topilmaydi.
 *
 * Ulanish: ustoz ota-onaga havola beradi (t.me/bot?start=p...). Ota-ona
 * "Roziman" bosadi, keyin ustoz yoki ega tasdiqlaydi. Ikkalasi bo'lmasa hisobot ketmaydi.
 */

const DAY = 24 * 60 * 60 * 1000;
const TZ = 5 * 60 * 60 * 1000; // Toshkent UTC+5
const tashDay = (t) => new Date(new Date(t).getTime() + TZ).toISOString().slice(0, 10);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const missingTable = (e) => e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|Could not find the table/i.test(e.message || ''));

// ---------------- Havola kodi (jadvalsiz, imzoli) ----------------
const SECRET = () => process.env.JWT_SECRET || process.env.BOT_TOKEN || 'livo-parent';
const sig = (id) => crypto.createHmac('sha256', SECRET()).update('parent:' + id).digest('base64url').slice(0, 10);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const linkCode = (studentId) => {
  if (!UUID.test(studentId)) throw new Error("O'quvchi ID noto'g'ri");
  return 'p' + Buffer.from(studentId.replace(/-/g, ''), 'hex').toString('base64url') + sig(studentId.toLowerCase());
};
const readCode = (code) => {
  if (!/^p[A-Za-z0-9_-]{32}$/.test(String(code || ''))) return null;
  const hex = Buffer.from(code.slice(1, 23), 'base64url').toString('hex');
  if (hex.length !== 32) return null;
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const a = Buffer.from(code.slice(23)); const b = Buffer.from(sig(id));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
};

// ---------------- Tashqi saytlar (ochiq ma'lumot) ----------------
const fetchText = async (url, accept = 'application/json') => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'LIVO-Chess/1.0', Accept: accept }, signal: ctl.signal });
    if (!r.ok) return null;
    return await r.text();
  } catch (_) { return null; } finally { clearTimeout(t); }
};
const score = (rec, res) => { rec.games += 1; rec[res] += 1; };
const lichessWeek = async (user, since) => {
  const txt = await fetchText(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?since=${since}&max=100&moves=false`, 'application/x-ndjson');
  if (txt === null) return null;
  const me = user.toLowerCase();
  const rec = { games: 0, win: 0, loss: 0, draw: 0 };
  for (const line of txt.split('\n')) {
    if (!line.trim()) continue;
    let g; try { g = JSON.parse(line); } catch (_) { continue; }
    const side = g.players?.white?.user?.id === me ? 'white' : g.players?.black?.user?.id === me ? 'black' : null;
    if (!side) continue;
    score(rec, !g.winner ? 'draw' : g.winner === side ? 'win' : 'loss');
  }
  return rec;
};
const CC_DRAW = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const chesscomWeek = async (user, since) => {
  const name = user.toLowerCase();
  const months = new Set([new Date(since).toISOString().slice(0, 7), new Date().toISOString().slice(0, 7)]);
  const rec = { games: 0, win: 0, loss: 0, draw: 0 };
  let any = false;
  for (const ym of months) {
    const txt = await fetchText(`https://api.chess.com/pub/player/${encodeURIComponent(name)}/games/${ym.replace('-', '/')}`);
    if (txt === null) continue;
    any = true;
    let data; try { data = JSON.parse(txt); } catch (_) { continue; }
    for (const g of data.games || []) {
      if ((g.end_time || 0) * 1000 < since) continue;
      const side = g.white?.username?.toLowerCase() === name ? g.white : g.black?.username?.toLowerCase() === name ? g.black : null;
      if (!side) continue;
      score(rec, side.result === 'win' ? 'win' : CC_DRAW.has(side.result) ? 'draw' : 'loss');
    }
  }
  return any ? rec : null;
};
const siteRating = async (site, user) => {
  try {
    const p = await external.profile(site, user);
    const perfs = p?.perfs || [];
    const pick = perfs.find((x) => /rapid/i.test(x.key)) || perfs.find((x) => !/puzzle|tactics/.test(x.key));
    return pick ? { rating: pick.rating, kind: pick.name } : null;
  } catch (_) { return null; }
};

// ---------------- Hisobotni yig'ish ----------------
const previous = async (studentId, week) => {
  const { data, error } = await supabase.from('parent_reports').select('week, data').eq('student_id', studentId).lt('week', week).order('week', { ascending: false }).limit(1);
  if (error) return null;
  return data?.[0]?.data || null;
};

const build = async (student, now = Date.now(), { prev = undefined, online = true } = {}) => {
  const since = now - 7 * DAY;
  const sinceIso = new Date(since).toISOString();
  const week = tashDay(now);
  const tg = student.telegram_id;

  const [playerRes, coinRes, attRes] = await Promise.all([
    tg ? supabase.from('players').select('id').eq('telegram_id', tg).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('coin_log').select('amount, reason, created_at').eq('student_id', student.id).gte('created_at', sinceIso),
    supabase.from('group_attendance').select('status, day').eq('student_id', student.id).gte('day', tashDay(since))
  ]);

  const livo = { games: 0, win: 0, loss: 0, draw: 0 };
  if (playerRes.data?.id) {
    const pid = playerRes.data.id;
    const { data: games } = await supabase.from('games').select('white_id, black_id, result, status, finished_at')
      .or(`white_id.eq.${pid},black_id.eq.${pid}`).gte('finished_at', sinceIso).limit(300);
    for (const g of games || []) {
      if (!g.result || g.result === '*') continue;
      const white = g.white_id === pid;
      score(livo, g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === white ? 'win' : 'loss');
    }
  }

  const coins = (coinRes.data || []);
  // Yechilgan masalalar kunma-kun play_kv da (tanga.js); 'puzzle' — eski qoidadagi yozuvlar
  const solved = await require('./tanga').solvedOf(student.id).catch(() => ({ pz: {} }));
  const puzzles = coins.filter((c) => c.reason === 'puzzle').length + Object.entries(solved.pz).reduce((a, [d, n]) => a + (d > tashDay(since) ? n : 0), 0);
  const coinsWeek = coins.reduce((s, c) => s + (Number(c.amount) > 0 ? Number(c.amount) : 0), 0);

  const att = { present: 0, late: 0, absent: 0 };
  for (const a of attRes.data || []) if (att[a.status] !== undefined) att[a.status] += 1;

  let minutes = { total: 0, days: 0, app: 0, play: 0, class: 0 };
  if (tg) {
    try {
      const rows = await activity.minutesOf(tg, new Date(since));
      const seen = new Set(); const days = new Set();
      for (const r of rows) {
        minutes[r.source] = (minutes[r.source] || 0) + 1;
        const k = String(r.minute).slice(0, 16);
        if (!seen.has(k)) { seen.add(k); minutes.total += 1; }
        days.add(tashDay(r.minute));
      }
      minutes.days = days.size;
    } catch (_) { minutes = null; }
  }

  const lichess = student.lichess_id && online
    ? { user: student.lichess_id, week: await lichessWeek(student.lichess_id, since), ...(await siteRating('lichess', student.lichess_id)) } : null;
  const chesscom = student.chess_com_id && online
    ? { user: student.chess_com_id, week: await chesscomWeek(student.chess_com_id, since), ...(await siteRating('chesscom', student.chess_com_id)) } : null;

  const before = prev === undefined ? await previous(student.id, week) : prev;
  return {
    v: 1, week, from: tashDay(since), name: student.name,
    attendance: att, minutes, livo, puzzles, puzzleRating: student.puzzle_rating || null, puzzlesTotal: student.puzzles_solved || 0,
    coins: coinsWeek, streak: student.streak || 0, lichess, chesscom,
    prev: before ? { puzzleRating: before.puzzleRating, lichess: before.lichess?.rating ?? null, chesscom: before.chesscom?.rating ?? null } : null
  };
};

// ---------------- Matn ----------------
const dayLabel = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d}-${MONTHS[m - 1]}`; };
const delta = (now, before) => (now && before ? ` (${now - before >= 0 ? '+' : ''}${now - before})` : '');
const wld = (r) => `${r.win} g'alaba, ${r.draw} durang, ${r.loss} mag'lubiyat`;
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} soat ${min % 60} daqiqa` : `${min} daqiqa`);

const advice = (d) => {
  const tips = [];
  const marked = d.attendance.present + d.attendance.late + d.attendance.absent;
  const games = d.livo.games + (d.lichess?.week?.games || 0) + (d.chesscom?.week?.games || 0);
  const pzUp = d.prev?.puzzleRating && d.puzzleRating ? d.puzzleRating - d.prev.puzzleRating : 0;
  if (d.attendance.absent) tips.push(`${d.attendance.absent} ta darsga kelmadi. O'tilgan mavzuni ustozdan so'rab olishi foydali.`);
  if (d.puzzles < 5 && games < 3) tips.push("Bu hafta mashq kam bo'ldi. Har kuni 15 daqiqa masala yechish natijani tez oshiradi.");
  if (pzUp >= 30) tips.push(`Masala reytingi ${pzUp} ochkoga o'sdi. Maqtab qo'ying!`);
  if (!tips.length && (d.puzzles >= 15 || games >= 5)) tips.push('Yaxshi ishladi. Shu tempni saqlash muhim.');
  if (!tips.length && marked && !d.attendance.absent) tips.push("Darslarga qoldirmay keldi. Uyda ham ozgina masala yechib tursa, o'sish tezlashadi.");
  if (!tips.length) tips.push("Uyda kuniga 15 daqiqa masala yoki bitta partiya o'ynash tavsiya qilinadi.");
  return tips;
};

const render = (d) => {
  const L = [];
  L.push(`👪 <b>${esc(d.name)} — haftalik hisobot</b>`);
  L.push(`${dayLabel(d.from)} – ${dayLabel(d.week)}`);
  L.push('');
  const a = d.attendance; const marked = a.present + a.late + a.absent;
  L.push(`🎓 <b>Darslar:</b> ${marked ? `${a.present} ta keldi${a.late ? `, ${a.late} ta kechikdi` : ''}${a.absent ? `, ${a.absent} ta kelmadi` : ''}` : 'bu hafta davomat belgilanmagan'}`);
  if (d.minutes && d.minutes.total) L.push(`⏱ <b>LIVO'da mashq vaqti:</b> ${hm(d.minutes.total)}, ${d.minutes.days} kun faol`);
  else if (d.minutes) L.push("⏱ <b>LIVO'da mashq vaqti:</b> bu hafta qayd etilmadi");
  L.push(`🧩 <b>Masalalar:</b> ${d.puzzles} ta yechdi${d.puzzleRating ? ` · reyting ${d.puzzleRating}${delta(d.puzzleRating, d.prev?.puzzleRating)}` : ''}`);
  L.push(`♟ <b>LIVO'da partiyalar:</b> ${d.livo.games ? `${d.livo.games} ta (${wld(d.livo)})` : "bu hafta o'ynamadi"}`);
  for (const [site, x] of [['Lichess', d.lichess], ['Chess.com', d.chesscom]]) {
    if (!x) continue;
    const games = x.week ? (x.week.games ? `${x.week.games} ta partiya (${wld(x.week)})` : "bu hafta o'ynamadi") : "ma'lumot olinmadi";
    const rating = x.rating ? ` · ${x.kind || 'reyting'} ${x.rating}${delta(x.rating, d.prev?.[site === 'Lichess' ? 'lichess' : 'chesscom'])}` : '';
    L.push(`🌐 <b>${site}</b> (${esc(x.user)}): ${games}${rating}`);
  }
  if (d.coins) L.push(`🪙 <b>Tangalar:</b> +${d.coins}${d.streak > 1 ? ` · ${d.streak} kunlik seriya` : ''}`);
  L.push('');
  L.push('💡 <b>Tavsiya:</b>');
  for (const t of advice(d)) L.push('• ' + esc(t));
  L.push('');
  L.push('<i>Hisobotni to\'xtatish: /hisobot_toxtat</i>');
  return L.join('\n');
};

// ---------------- Ulanishlar ----------------
const links = async (studentId) => {
  const { data, error } = await supabase.from('parent_links').select('id, parent_telegram_id, parent_name, consent_at, approved_at, stopped_at, created_at').eq('student_id', studentId).order('created_at');
  if (error) { if (missingTable(error)) return null; throw error; }
  return data || [];
};

// Ota-ona "Roziman" bosganda: ulanish yoziladi, tasdiq ustozdan kutiladi
const consent = async ({ studentId, parentId, parentName }) => {
  const { data, error } = await supabase.from('parent_links')
    .upsert({ student_id: studentId, parent_telegram_id: parentId, parent_name: String(parentName || '').slice(0, 60), consent_at: new Date().toISOString(), stopped_at: null }, { onConflict: 'student_id,parent_telegram_id' })
    .select('id, approved_at').maybeSingle();
  if (error) throw error;
  return data;
};
const approve = async (linkId, staffId, ok) => {
  const patch = ok ? { approved_at: new Date().toISOString(), approved_by: staffId } : { approved_at: null, stopped_at: new Date().toISOString(), approved_by: staffId };
  const { data, error } = await supabase.from('parent_links').update(patch).eq('id', linkId).select('id, student_id, parent_telegram_id').maybeSingle();
  if (error) throw error;
  return data;
};
const stop = async (parentId) => {
  const { data, error } = await supabase.from('parent_links').update({ stopped_at: new Date().toISOString() }).eq('parent_telegram_id', parentId).is('stopped_at', null).select('id');
  if (error) { if (missingTable(error)) return 0; throw error; }
  return (data || []).length;
};

// ---------------- Yakshanba 19:00: hammasiga yuborish ----------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sendWeekly = async (now = Date.now(), send = null) => {
  const tgSend = send || ((id, text) => require('../bot').bot.telegram.sendMessage(id, text, { parse_mode: 'HTML', disable_web_page_preview: true }));
  const { data: rows, error } = await supabase.from('parent_links').select('id, student_id, parent_telegram_id')
    .not('consent_at', 'is', null).not('approved_at', 'is', null).is('stopped_at', null);
  if (error) {
    if (missingTable(error)) { logger.warn("Ota-ona hisoboti: jadval hali yaratilmagan, o'tkazib yuborildi"); return { students: 0, sent: 0, skipped: 'no-table' }; }
    throw error;
  }
  const byStudent = new Map();
  for (const r of rows || []) { if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, []); byStudent.get(r.student_id).push(r); }
  if (!byStudent.size) return { students: 0, sent: 0 };
  const { data: students, error: se } = await supabase.from('students')
    .select('id, name, telegram_id, lichess_id, chess_com_id, puzzle_rating, puzzles_solved, streak, status').in('id', [...byStudent.keys()]);
  if (se) throw se;
  const week = tashDay(now);
  let sent = 0; let done = 0;
  for (const st of students || []) {
    if (st.status === 'rejected') continue;
    const { data: old } = await supabase.from('parent_reports').select('sent_count').eq('student_id', st.id).eq('week', week).maybeSingle();
    if (old?.sent_count) continue; // bu hafta allaqachon yuborilgan
    try {
      const d = await build(st, now);
      const text = render(d);
      await supabase.from('parent_reports').upsert({ student_id: st.id, week, data: d, sent_count: 0 }, { onConflict: 'student_id,week' });
      let n = 0;
      for (const link of byStudent.get(st.id)) {
        try { await tgSend(link.parent_telegram_id, text); n += 1; } catch (e) {
          logger.warn(`Ota-onaga hisobot ketmadi (${st.name}): ${e.message}`);
          if (e.response?.error_code === 403) await supabase.from('parent_links').update({ stopped_at: new Date().toISOString() }).eq('id', link.id);
        }
        await sleep(60);
      }
      await supabase.from('parent_reports').update({ sent_count: n }).eq('student_id', st.id).eq('week', week);
      sent += n; done += 1;
    } catch (e) { logger.error(`Ota-ona hisoboti (${st.name}): ${e.message}`); }
  }
  logger.info(`✅ Ota-ona hisobotlari: ${done} o'quvchi, ${sent} xabar`);
  return { students: done, sent };
};

module.exports = { linkCode, readCode, build, render, advice, links, consent, approve, stop, sendWeekly, missingTable, tashDay };
