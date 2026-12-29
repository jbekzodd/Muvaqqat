/**
 * Dars yozuvi: video ustozning brauzerida yoziladi (public/class/yozuv.js) va bo'laklab shu yerga keladi.
 * Server videoni qayta chizmaydi: diskka oqim bilan yozadi, ffmpeg faqat o'ramini almashtiradi (rasm nusxa, ovoz AAC),
 * keyin ustozning Telegram'iga yuboradi. Shuning uchun 512 MB xotiraga sig'adi.
 *
 * Telegram bot 50 MB gacha video yubora oladi, bo'laklar undan kichik.
 * Holat play_kv'da (ns 'yozuv', kalit yozuv id): { h, g, t, at, parts: {1: videoId}, a: [darsda bo'lganlar], fin, st }.
 * O'quvchilarga faqat ustoz botdagi tugmani bosgandan keyin ketadi.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const logger = require('../utils/logger');
const kv = require('../services/kv');

const NS = 'yozuv';
const PART_MAX = 48 * 1024 * 1024;
const PARTS = 24;
const ID = /^[a-f0-9]{12}$/;
const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const tg = () => require('../bot').bot.telegram;
const day = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(t)).split('-').reverse().join('.');

// Bitta yozuv ustidagi ishlar navbat bilan: xotira ham, holat ham buzilmasin
let chain = Promise.resolve();
const queue = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
const busy = new Map(); // "id/bo'lak" -> va'da: qayta yuborilgan bo'lak ikki marta ketmasin

const teacherChat = async (staffId) => {
  const S = require('../services/staff');
  const st = await S.byId(staffId).catch(() => null);
  return st?.telegram_id || (await S.owner())?.telegram_id || null;
};

// aac: brauzer ovozni AAC'da yozgan bo'lsa u ham nusxalanadi, aks holda aylantiriladi (Opus iPhone'dagi Telegram'da eshitilmaydi)
const remux = (src, out, aac = false) => new Promise((resolve, reject) => {
  const bin = require('../play/tahlil/video').ffmpegPath();
  if (!bin) return reject(new Error('ffmpeg topilmadi'));
  const p = spawn(bin, ['-y', '-loglevel', 'error', '-threads', '1', '-i', src, '-c:v', 'copy', ...(aac ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '64k', '-ac', '1']), '-movflags', '+faststart', out], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err = (err + d).slice(-600); });
  p.on('error', reject);
  p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}: ${err}`))));
});

// Partiya tahlili ketayotgan bo'lsa kutadi: kichik serverda ikkalasi birga xotirani to'ldirmasin
const quiet = async (max = 90000) => {
  if (process.env.NODE_ENV === 'test') return;
  for (let t = 0; t < max && require('../play/tahlil').queueSize() > 0; t += 1000) await new Promise((r) => { setTimeout(r, 1000); });
};

const save = async (req, file) => {
  let n = 0;
  const cap = new Transform({ transform(c, _e, cb) { n += c.length; cb(n > PART_MAX ? Object.assign(new Error('Bo\'lak juda katta.'), { expose: true, status: 413 }) : null, c); } });
  await pipeline(req, cap, fs.createWriteStream(file));
  if (n < 1000) fail("Yozuv bo'sh keldi.");
  return n;
};

// host: ustoz kalitidagi ma'lumot { h, g, gn, t }; people: hozir darsdagi o'quvchilar id'lari
const part = async (req, host, { id, no, dur, aac = false, people = [] }) => {
  if (!ID.test(id) || !(no >= 1 && no <= PARTS)) fail("Yozuv raqami noto'g'ri.");
  const key = `${id}/${no}`;
  if (busy.has(key)) { req.resume(); return busy.get(key); }
  const job = (async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dars-'));
    try {
      const raw = path.join(dir, 'raw'); const mp4 = path.join(dir, 'dars.mp4');
      const size = await save(req, raw);
      return await queue(async () => {
        const rec = (await kv.get(NS, id)) || { h: host.h, g: host.g || null, t: host.t, at: new Date().toISOString(), parts: {}, a: [] };
        if (String(rec.h) !== String(host.h)) fail("Bu yozuv sizniki emas.", 403);
        if (rec.parts[no]) return { ok: true, again: true };
        const chat = await teacherChat(host.h);
        if (!chat) fail("Telegram'ingiz maktab botiga ulanmagan. Botda /start bosing.");
        await quiet();
        await remux(raw, mp4, aac);
        await fs.promises.rm(raw, { force: true });
        const title = `${rec.t} · ${day(rec.at)} · ${no}-qism`;
        const msg = await tg().sendVideo(chat, { source: fs.createReadStream(mp4), filename: `dars-${no}.mp4` }, {
          caption: `🎥 <b>${esc(title)}</b>`, parse_mode: 'HTML', supports_streaming: true, width: 1280, height: 720, duration: Math.round(dur) || undefined, protect_content: false
        });
        const fileId = msg.video?.file_id || msg.document?.file_id;
        const lesson = await require('../services/school').saveVideoDraft({ fileId, caption: title, duration: Math.round(dur) || null });
        rec.parts[no] = lesson.id;
        rec.a = [...new Set([...rec.a, ...people.map(String)])];
        await kv.put(NS, id, rec);
        logger.info(`Dars yozuvi: ${no}-qism Telegram'ga ketdi (${Math.round(size / 1048576)} MB)`);
        return { ok: true };
      });
    } finally { await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  })();
  busy.set(key, job);
  job.catch(() => {}).finally(() => busy.delete(key));
  return job;
};

const targets = async (rec) => {
  const ids = rec.g ? ((await require('../services/groups').get(rec.g))?.memberIds || []) : rec.a;
  if (!ids.length) return [];
  const { data, error } = await require('../config/database').supabase.from('students').select('*').in('id', ids.map(String));
  if (error) throw error;
  return data || [];
};

const finish = (host, id) => queue(async () => {
  if (!ID.test(id)) fail("Yozuv raqami noto'g'ri.");
  const rec = await kv.get(NS, id);
  if (!rec || String(rec.h) !== String(host.h)) fail('Yozuv topilmadi.', 404);
  const n = Object.keys(rec.parts).length;
  if (rec.fin || !n) return { ok: true, parts: n };
  const chat = await teacherChat(host.h);
  const list = await targets(rec);
  await tg().sendMessage(chat, `✅ <b>${esc(rec.t)}</b> yozuvi tayyor: ${n} qism.\n\nYuqorida ko'rib chiqing. Tugmani bossangiz, ${rec.g ? 'guruhdagi' : 'darsda qatnashgan'} ${list.length} o'quvchiga himoyalangan holda ketadi. Hozircha hech kimga ko'rinmaydi.`, {
    parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: "📤 O'quvchilarga yuborish", callback_data: `yz:y:${id}` }], [{ text: 'Yubormaslik', callback_data: `yz:n:${id}` }]] }
  });
  rec.fin = true;
  await kv.put(NS, id, rec);
  return { ok: true, parts: n };
});

// Botdagi tugma. Faqat darsni o'tgan ustoz yoki ega bosadi (bot/index.js)
const decide = (staff, id, yes) => queue(async () => {
  const rec = ID.test(id) ? await kv.get(NS, id) : null;
  if (!rec) fail('Yozuv topilmadi.', 404);
  if (!staff || (staff.role !== 'owner' && String(staff.id) !== String(rec.h))) fail("Buni faqat darsni o'tgan ustoz hal qiladi.", 403);
  if (rec.st === 'sent') return { again: true, sent: rec.n || 0 };
  if (!yes) { rec.st = 'no'; await kv.put(NS, id, rec); return { no: true }; }
  const school = require('../services/school');
  const list = await targets(rec);
  const parts = Object.keys(rec.parts).map(Number).sort((a, b) => a - b).map((k) => rec.parts[k]);
  for (const v of parts) await school.updateVideo(v, { published: true, access_all: false, student_ids: list.map((s) => s.id) });
  rec.st = 'sent'; rec.n = 0; rec.sentAt = new Date().toISOString();
  await kv.put(NS, id, rec); // avval belgilanadi: tugma ikki marta bosilsa ham ikki marta ketmaydi
  const missed = [];
  for (const s of list) {
    if (!s.telegram_id) { missed.push(s.name); continue; }
    try { for (const v of parts) { await school.deliverVideo(s, v); await new Promise((r) => { setTimeout(r, 60); }); } rec.n += 1; }
    catch (e) { missed.push(s.name); logger.warn(`Dars yozuvi o'quvchiga ketmadi: ${e.message}`); }
  }
  await kv.put(NS, id, rec);
  return { sent: rec.n, missed };
});

// 90 kundan keyin o'quvchilarga yopiladi (o'chirilmaydi, ustozda qoladi)
const cleanup = async () => {
  const till = Date.now() - require('../services/rozilik').KEEP_DAYS * 86400000;
  for (const { key, data } of await kv.all(NS)) {
    if (data?.st !== 'sent' || data.closed || new Date(data.at).getTime() > till) continue;
    for (const v of Object.values(data.parts)) await require('../services/school').updateVideo(v, { published: false }).catch(() => {});
    await kv.put(NS, key, { ...data, closed: true });
  }
};

module.exports = { part, finish, decide, cleanup, PART_MAX, _test: { remux, day } };
