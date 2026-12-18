const express = require('express');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const { verifyInitData } = require('./auth');

/**
 * Musobaqa e'lonlari: jonli (shahar/viloyatda) va onlayn (Lichess, Chess.com).
 * Ustoz e'lon beradi → ega Play botida "Bir martalik" / "Doimiy ishonch" / "Rad etish".
 * Ishonchli ustozning e'loni darhol chiqadi. Tur jadvallari oddiy rasm sifatida
 * yuklanadi (rasm Telegram'da saqlanadi, bazada faqat file_id turadi).
 * Jadval hali yaratilmagan bo'lsa — bo'sh ro'yxat, ilova buzilmaydi.
 */

const MISSING = ['42P01', 'PGRST205'];
const AGES = { all: 'Barcha uchun', kids: 'Bolalar', teens: "O'smirlar", adults: 'Kattalar' };
const REGIONS = ['Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Xorazm', 'Namangan',
  'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo', 'Onlayn'];

const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const okUrl = (u) => (/^https:\/\/[^\s<>"']{3,300}$/i.test(String(u || '').trim()) ? String(u).trim() : null);
const okDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? d : null);
const okChannel = (c) => {
  const v = String(c || '').trim().replace(/^https:\/\/t\.me\//i, '@').replace(/^([A-Za-z])/, '@$1');
  return /^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(v) ? v : null;
};
const okOrganizer = (c) => {
  const v = String(c || '').trim().replace(/^https:\/\/t\.me\//i, '').replace(/^@/, '');
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(v) ? v : null;
};
const fail = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };

const playBot = () => require('./bot').playBot;
const ownerTg = async () => {
  const o = await require('../services/staff').owner().catch(() => null);
  return o?.telegram_id ? Number(o.telegram_id) : null;
};
const isOwner = async (uid) => Number(uid) === await ownerTg();

// ---------- ma'lumotlar ----------
const view = (e, me) => ({
  id: e.id, kind: e.kind, title: e.title, region: e.region, place: e.place,
  startsOn: e.starts_on, endsOn: e.ends_on, age: e.age_cat, ageName: AGES[e.age_cat] || AGES.all,
  system: e.system, rounds: e.rounds, timeControl: e.time_control,
  organizer: e.organizer, link: e.link, channel: e.channel, resultsLink: e.results_link, note: e.note,
  photos: (e.round_photos || []).map((p) => ({ n: p.n, url: `/api/play/events/photo/${encodeURIComponent(p.f)}` })),
  status: e.status, by: e.created_by_name, source: e.source || null,
  mine: !e.source && !!me && Number(e.created_by) === Number(me)
});

// chess-results va Lichess'dan avtomatik olinganlar (bazada emas, xotirada)
const importedRows = ({ region, month, age } = {}) => {
  let rows = require('./eventsImport').imported();
  if (region && REGIONS.includes(region)) rows = rows.filter((e) => e.region === region);
  if (age && AGES[age] && age !== 'all') rows = rows.filter((e) => [age, 'all'].includes(e.age_cat));
  if (/^\d{4}-\d{2}$/.test(month || '')) rows = rows.filter((e) => (e.starts_on || '').slice(0, 7) <= month && (e.ends_on || e.starts_on || '').slice(0, 7) >= month);
  return rows;
};

const list = async ({ region, month, age } = {}) => {
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  let q = supabase.from('event_posts').select('*').eq('status', 'approved').or(`ends_on.gte.${since},ends_on.is.null`)
    .order('starts_on', { ascending: true }).limit(100);
  if (region && REGIONS.includes(region)) q = q.eq('region', region);
  if (age && AGES[age] && age !== 'all') q = q.in('age_cat', [age, 'all']);
  if (/^\d{4}-\d{2}$/.test(month || '')) {
    const [y, m] = month.split('-').map(Number);
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    q = q.lte('starts_on', end).gte('ends_on', `${month}-01`);
  }
  const { data, error } = await q;
  if (error && !MISSING.includes(error.code)) logger.warn(`Musobaqa e'lonlari: ${error.message}`);
  const own = error ? [] : data;
  const today = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
  // Avval yaqin/davom etayotganlar (sana bo'yicha), keyin tugaganlar
  return [...own, ...importedRows({ region, month, age })]
    .sort((a, b) => ((a.ends_on || a.starts_on) < today) - ((b.ends_on || b.starts_on) < today) || String(a.starts_on).localeCompare(String(b.starts_on)));
};

const byId = async (id) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabase.from('event_posts').select('*').eq('id', id).maybeSingle();
  return data || null;
};

const trusted = async (uid) => {
  const { data } = await supabase.from('event_trust').select('telegram_id').eq('telegram_id', uid).maybeSingle();
  return !!data;
};

const create = async (b, user) => {
  const kind = b.kind === 'online' ? 'online' : 'live';
  const row = {
    kind,
    title: clean(b.title, 120),
    region: kind === 'online' ? 'Onlayn' : (REGIONS.includes(b.region) ? b.region : null),
    place: clean(b.place, 160) || null,
    starts_on: okDate(b.startsOn), ends_on: okDate(b.endsOn) || okDate(b.startsOn),
    age_cat: AGES[b.age] ? b.age : 'all',
    system: clean(b.system, 60) || null,
    rounds: Number.isInteger(+b.rounds) && +b.rounds > 0 && +b.rounds < 30 ? +b.rounds : null,
    time_control: clean(b.timeControl, 40) || null,
    organizer: okOrganizer(b.organizer),
    link: okUrl(b.link), channel: okChannel(b.channel), results_link: okUrl(b.resultsLink),
    note: clean(b.note, 600) || null,
    created_by: user.id,
    created_by_name: clean([user.first_name, user.last_name].filter(Boolean).join(' ') || user.username, 80)
  };
  if (row.title.length < 4) fail("Musobaqa nomini yozing.");
  if (!row.starts_on) fail('Boshlanish sanasini tanlang.');
  if (kind === 'live' && !row.region) fail('Viloyatni tanlang.');
  if (kind === 'online' && !row.link) fail("Onlayn turnir havolasini qo'ying (Lichess yoki Chess.com, https bilan).");
  if (!row.organizer && !row.link) fail("Tashkilotchining Telegram nomini yozing (masalan @ustoz_ali).");
  const auto = await isOwner(user.id) || await trusted(user.id);
  row.status = auto ? 'approved' : 'pending';
  if (auto) { row.approved_by = user.id; row.approved_at = new Date().toISOString(); }
  const { data, error } = await supabase.from('event_posts').insert(row).select('*').single();
  if (error) { if (MISSING.includes(error.code)) fail("Musobaqa e'lonlari hali yoqilmagan.", 503); throw error; }
  if (!auto) notifyOwner(data).catch((e) => logger.warn(`E'lon egaga yuborilmadi: ${e.message}`));
  return data;
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const summary = (e) => [
  `🏆 <b>${esc(e.title)}</b>`,
  `${e.kind === 'online' ? '💻 Onlayn' : `📍 ${esc(e.region || '')}${e.place ? ', ' + esc(e.place) : ''}`}`,
  `📅 ${e.starts_on}${e.ends_on && e.ends_on !== e.starts_on ? ' — ' + e.ends_on : ''} · ${AGES[e.age_cat] || AGES.all}`,
  e.system ? `♟ ${esc(e.system)}${e.rounds ? `, ${e.rounds} tur` : ''}${e.time_control ? ', ' + esc(e.time_control) : ''}` : null,
  e.organizer ? `👤 Tashkilotchi: @${esc(e.organizer)}` : null,
  e.channel ? `📣 Shart: ${esc(e.channel)} kanaliga a'zo bo'lish` : null,
  e.note ? `📝 ${esc(e.note)}` : null,
  `✍️ E'lon bergan: ${esc(e.created_by_name || '—')}`
].filter(Boolean).join('\n');

const notifyOwner = async (e) => {
  const bot = playBot(); const to = await ownerTg();
  if (!bot || !to) return;
  await bot.telegram.sendMessage(to, `🆕 Yangi musobaqa e'loni tasdiq kutyapti\n\n${summary(e)}`, {
    parse_mode: 'HTML', link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [
      [{ text: '✅ Bir martalik tasdiqlash', callback_data: `ev:ok:${e.id}`, style: 'success' }],
      [{ text: '🤝 Doimiy ishonch', callback_data: `ev:tr:${e.id}`, style: 'primary' }],
      [{ text: '❌ Rad etish', callback_data: `ev:no:${e.id}`, style: 'danger' }]
    ] }
  });
};

// Ega tugmani bosganda (Play boti)
const decide = async (ctx, act, id) => {
  if (!await isOwner(ctx.from.id)) return ctx.answerCbQuery("Faqat ega tasdiqlaydi").catch(() => {});
  const e = await byId(id);
  if (!e) return ctx.answerCbQuery("E'lon topilmadi").catch(() => {});
  const status = act === 'no' ? 'rejected' : 'approved';
  await supabase.from('event_posts').update({ status, approved_by: ctx.from.id, approved_at: new Date().toISOString() }).eq('id', id);
  if (act === 'tr' && e.created_by) {
    await supabase.from('event_trust').upsert({ telegram_id: e.created_by, name: e.created_by_name });
  }
  const label = act === 'no' ? '❌ Rad etildi' : act === 'tr' ? `✅ Tasdiqlandi · ${e.created_by_name || 'ustoz'}ga doimiy ishonch berildi` : '✅ Tasdiqlandi (bir martalik)';
  await ctx.answerCbQuery(label.slice(0, 60)).catch(() => {});
  await ctx.editMessageText(`${summary(e)}\n\n<b>${esc(label)}</b>`, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } }).catch(() => {});
  if (e.created_by) {
    const msg = status === 'approved'
      ? `✅ "${e.title}" e'loningiz tasdiqlandi va LIVO Chess Play'da Musobaqalar bo'limida chiqdi.`
      : `"${e.title}" e'loningiz hozircha chiqmadi. Savol bo'lsa ustozga yozing.`;
    playBot()?.telegram.sendMessage(e.created_by, msg).catch(() => {});
  }
};

// ---------- tur jadvali rasmlari ----------
const photoCache = new Map();
const addPhoto = async (e, user, n, dataUrl) => {
  if (Number(e.created_by) !== Number(user.id) && !await isOwner(user.id)) fail("Faqat tashkilotchi rasm qo'sha oladi.", 403);
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) fail('Rasm fayli kerak (JPG yoki PNG).');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) fail('Rasm juda katta (3 MB gacha).');
  const round = Number.isInteger(+n) && +n > 0 && +n < 30 ? +n : (e.round_photos || []).length + 1;
  const bot = playBot(); if (!bot) fail('Bot hozir ishlamayapti.', 503);
  const sent = await bot.telegram.sendPhoto(user.id, { source: buf }, { caption: `${e.title}: ${round}-tur jadvali saqlandi ✅` });
  const f = sent.photo[sent.photo.length - 1].file_id;
  const photos = [...(e.round_photos || []).filter((p) => p.n !== round), { n: round, f }].sort((a, b) => a.n - b.n);
  const { error } = await supabase.from('event_posts').update({ round_photos: photos }).eq('id', e.id);
  if (error) throw error;
  return photos;
};

// ---------- API ----------
const router = express.Router();
// Mini App (initData) yoki Telegram Game (o'yin kartasi belgisi) orqali kirgan odam
const who = (req) => verifyInitData(req.get('x-init-data') || req.body?.initData)
  || require('./gamecard').verify(req.get('x-game-token'))?.u || null;
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (!e.status) logger.error(`Musobaqa e'lonlari: ${e.message}`);
    res.status(e.status || 500).json({ success: false, message: e.status ? e.message : 'Xatolik yuz berdi' });
  }
};

router.get('/', wrap(async (req, res) => {
  const me = who(req)?.id;
  const rows = await list({ region: req.query.region, month: req.query.month, age: req.query.age });
  res.json({ success: true, regions: REGIONS, ages: AGES, events: rows.map((e) => view(e, me)), owner: me ? await isOwner(me) : false });
}));

router.post('/', wrap(async (req, res) => {
  const user = who(req); if (!user) fail("Telegram orqali oching.", 401);
  const e = await create(req.body || {}, user);
  res.json({ success: true, event: view(e, user.id), pending: e.status === 'pending' });
}));

router.post('/:id/photo', wrap(async (req, res) => {
  const user = who(req); if (!user) fail("Telegram orqali oching.", 401);
  const e = await byId(req.params.id); if (!e) fail("E'lon topilmadi", 404);
  const photos = await addPhoto(e, user, req.body?.round, req.body?.image);
  res.json({ success: true, event: view({ ...e, round_photos: photos }, user.id) });
}));

// Kanal sharti: bot kanalda admin bo'lsa tekshiradi, bo'lmasa "unknown" (ilova tugmani ochadi)
router.get('/:id/joined', wrap(async (req, res) => {
  const user = who(req); const e = await byId(req.params.id);
  if (!e?.channel) return res.json({ success: true, joined: true });
  if (!user) return res.json({ success: true, joined: false });
  try {
    const m = await playBot().telegram.getChatMember(e.channel, user.id);
    res.json({ success: true, joined: ['creator', 'administrator', 'member', 'restricted'].includes(m.status) });
  } catch (_) { res.json({ success: true, joined: null }); }
}));

router.get('/photo/:f', wrap(async (req, res) => {
  const f = String(req.params.f);
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(f)) return res.status(404).end();
  let hit = photoCache.get(f);
  if (!hit) {
    const url = await playBot().telegram.getFileLink(f);
    const r = await fetch(url.href);
    if (!r.ok) return res.status(404).end();
    hit = { type: r.headers.get('content-type') || 'image/jpeg', buf: Buffer.from(await r.arrayBuffer()) };
    photoCache.set(f, hit);
    if (photoCache.size > 40) photoCache.delete(photoCache.keys().next().value);
  }
  res.set('Content-Type', hit.type).set('Cache-Control', 'public, max-age=86400').send(hit.buf);
}));

module.exports = { router, decide, AGES, REGIONS, list, create, view };
