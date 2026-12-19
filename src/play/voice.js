const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const logger = require('../utils/logger');

/**
 * LIVO ovozlari.
 *
 * 1) Tayyor gaplar (70 ta): har biri kalit bilan, masalan "07-masalalar".
 *    Qaysi fayl chalinadi (birinchisi topilsa, o'sha):
 *      a) public/ovoz/<kalit>.mp3  — Ustozning o'z yoki klon ovozi (almashtirish uchun)
 *      b) ElevenLabs tarixidan olingan nusxa (server ishga tushganda yuklab olinadi, pul ketmaydi)
 *      c) VOICE_GENERATE=1 bo'lsa, ElevenLabs'da qaytadan yaratiladi (kredit ketadi)
 * 2) Jonli ovozli tahlil: har o'yinga matn serverda shablondan yig'iladi va ElevenLabs
 *    uni ovozga aylantiradi. Kunlik cheklov bor (bepul / Pro / umumiy belgilar).
 *
 * Kalit Render Environment'da: ELEVENLABS_API_KEY. Kalit bo'lmasa faqat a) ishlaydi.
 */

const DATA = require('../../public/play/voice-lines.json');
const LINES = DATA.lines;
const OVERRIDE_DIR = path.join(__dirname, '..', '..', 'public', 'ovoz');
const CACHE_DIR = path.join(require('os').tmpdir(), 'livo-ovoz');
const API = 'https://api.elevenlabs.io/v1';
const DEFAULT_VOICE = 'xYNr7ASOv9x4zO9QtMy8'; // "Akmal", o'zbekcha

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const apiKey = () => env('ELEVENLABS_API_KEY', '');
const voiceId = () => env('ELEVENLABS_VOICE_ID', DEFAULT_VOICE);
const models = () => [env('ELEVENLABS_MODEL', 'eleven_v4'), 'eleven_v3', 'eleven_multilingual_v2']
  .filter((m, i, a) => a.indexOf(m) === i);

const isKey = (k) => typeof k === 'string' && /^[a-z0-9-]{3,40}$/.test(k) && !!LINES[k];
const norm = (t) => String(t || '').replace(/\[[^\]]*\]/g, ' ').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

// ---------------- Tayyor gaplar ----------------

const fileFor = (key) => {
  if (!isKey(key)) return null;
  const own = path.join(OVERRIDE_DIR, `${key}.mp3`);
  if (fs.existsSync(own)) return own;
  const cached = path.join(CACHE_DIR, `${key}.mp3`);
  if (fs.existsSync(cached)) return cached;
  return null;
};

const save = (key, buf) => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(path.join(CACHE_DIR, `${key}.mp3`), buf);
};

const call = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, headers: { 'xi-api-key': apiKey(), ...(opts.headers || {}) } });
  if (!r.ok) { const e = new Error(`ElevenLabs ${r.status}`); e.status = r.status; e.body = await r.text().catch(() => ''); throw e; }
  return r;
};

const tts = async (text) => {
  let last;
  for (const model_id of models()) {
    try {
      const r = await call(`${API}/text-to-speech/${voiceId()}?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id })
      });
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      last = e;
      // Model topilmasa keyingisini sinaymiz; boshqa xatoda to'xtaymiz
      if (![400, 404, 422].includes(e.status)) throw e;
    }
  }
  throw last;
};

// ElevenLabs tarixidagi tayyor ovozlarni matni bo'yicha topib, keshga yuklab olamiz (kredit ketmaydi)
let importing = null;
const importFromHistory = () => {
  if (!apiKey()) return Promise.resolve({ found: 0, missing: Object.keys(LINES).length });
  if (importing) return importing;
  importing = (async () => {
    const want = new Map();
    for (const [k, v] of Object.entries(LINES)) if (!fileFor(k)) want.set(norm(v.text), k);
    let found = 0; let after = null;
    for (let page = 0; page < 20 && want.size; page++) {
      const q = new URLSearchParams({ page_size: '100', voice_id: voiceId() });
      if (after) q.set('start_after_history_item_id', after);
      const r = await call(`${API}/history?${q}`);
      const j = await r.json();
      for (const h of j.history || []) {
        const k = want.get(norm(h.text));
        if (!k) continue;
        try {
          const a = await call(`${API}/history/${h.history_item_id}/audio`);
          save(k, Buffer.from(await a.arrayBuffer()));
          want.delete(norm(h.text)); found++;
        } catch (e) { logger.warn(`Ovoz yuklanmadi ${k}: ${e.message}`); }
      }
      if (!j.has_more) break;
      after = j.last_history_item_id;
    }
    logger.info(`Ovozlar: tarixdan ${found} ta olindi, ${want.size} ta topilmadi`);
    return { found, missing: want.size };
  })().catch((e) => { logger.warn(`Ovoz tarixi: ${e.message}`); return { found: 0, error: e.message }; })
    .finally(() => { setTimeout(() => { importing = null; }, 60000); });
  return importing;
};

const generating = new Map();
// Kalit bo'yicha fayl yo'li; topilmasa tarixdan, kerak bo'lsa yaratib oladi
const ensure = async (key) => {
  if (!isKey(key)) return null;
  let f = fileFor(key);
  if (f) return f;
  if (!apiKey()) return null;
  await importFromHistory();
  f = fileFor(key);
  if (f || env('VOICE_GENERATE', '0') !== '1') return f;
  if (!generating.has(key)) {
    generating.set(key, tts(LINES[key].text).then((buf) => save(key, buf)).finally(() => generating.delete(key)));
  }
  await generating.get(key);
  return fileFor(key);
};

// ---------------- Jonli ovozli tahlil ----------------

const NUM = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz'];
const PIECE = { K: 'shoh', Q: 'ferz', R: 'rux', B: 'fil', N: 'ot', P: 'piyoda' };
const square = (s) => `${s[0]} ${NUM[Number(s[1])] || s[1]}`;

// SAN (masalan "Nxe5+") -> o'zbekcha gap bo'lagi
const sanWords = (san) => {
  const s = String(san || '').replace(/[!?]/g, '');
  const tail = s.endsWith('#') ? ' Mat!' : s.endsWith('+') ? ' Shoh!' : '';
  const core = s.replace(/[+#]/g, '');
  if (/^O-O-O/.test(core)) return `uzun rokirovka qildi.${tail}`;
  if (/^O-O/.test(core)) return `qisqa rokirovka qildi.${tail}`;
  const m = core.match(/^([KQRBN])?([a-h]?[1-8]?)(x)?([a-h][1-8])(=([QRBN]))?$/);
  if (!m) return `${core} yurdi.${tail}`;
  const piece = PIECE[m[1] || 'P'];
  const sq = square(m[4]);
  if (m[6]) return `piyodani ${sq}ga surib, ${PIECE[m[6]]}ga aylantirdi.${tail}`;
  if (m[3]) return `${piece} bilan ${sq}dagi donani oldi.${tail}`;
  return `${piece}ni ${sq}ga surdi.${tail}`;
};

const bestWords = (san) => {
  const core = String(san || '').replace(/[+#!?]/g, '');
  if (/^O-O-O/.test(core)) return 'uzun rokirovka';
  if (/^O-O/.test(core)) return 'qisqa rokirovka';
  const m = core.match(/^([KQRBN])?[a-h]?[1-8]?(x)?([a-h][1-8])/);
  if (!m) return core;
  const piece = PIECE[m[1] || 'P'];
  return m[2] ? `${piece} bilan ${square(m[3])}dagi donani olish` : `${piece}ni ${square(m[3])}ga surish`;
};

const KIND = {
  blunder: "[cautiously] Bu qo'pol xato edi.",
  mistake: 'Bu xato edi.',
  inaccuracy: 'Bu biroz noaniq yurish edi.',
  best: '[excited] Barakalla, eng yaxshi yurish!'
};

/**
 * Tahlil matni (faqat shablondan; foydalanuvchi matni ovozga berilmaydi).
 * input: { opening: 'd01-italyan'|null, moments: [{ n, color: 'w'|'b', san, kind, best }], acc: { w, b } }
 */
const buildNarration = (input = {}) => {
  const parts = ['[warmly]'];
  const op = input.opening && LINES[input.opening]?.name;
  if (op) parts.push(`Bu partiya ${op} bilan boshlandi.`);
  const ms = (Array.isArray(input.moments) ? input.moments : []).filter((m) => m && KIND[m.kind]).slice(0, 3);
  if (!ms.length) parts.push("Jiddiy xato bo'lmadi. Toza o'yin, barakalla!");
  for (const m of ms) {
    const n = Math.max(1, Math.min(300, Math.floor(Number(m.n) || 1)));
    const side = m.color === 'b' ? 'qoralar' : 'oqlar';
    parts.push(`${n}-yurishda ${side} ${sanWords(m.san)}`);
    parts.push(KIND[m.kind]);
    if (m.best && m.kind !== 'best') parts.push(`Yaxshisi: ${bestWords(m.best)}.`);
  }
  const a = input.acc || {};
  const pct = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(100, Math.round(Number(x)))) : null);
  if (pct(a.w) !== null && pct(a.b) !== null) parts.push(`Aniqlik: oqlar ${pct(a.w)} foiz, qoralar ${pct(a.b)} foiz.`);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};

// Kunlik cheklov (server qayta ishga tushsa nolga qaytadi)
let day = '';
let usedChars = 0;
const perUser = new Map();
const today = () => new Date().toISOString().slice(0, 10);
const resetIfNewDay = () => { const t = today(); if (t !== day) { day = t; usedChars = 0; perUser.clear(); } };

const limits = (pro) => ({
  perUser: Number(pro ? env('VOICE_PRO_PER_DAY', '5') : env('VOICE_FREE_PER_DAY', '1')),
  chars: Number(env('VOICE_DAILY_CHARS', '3000'))
});

const cache = new Map(); // matn xeshi -> audio (bir xil tahlil qayta pul olmaydi)
const remember = (k, buf) => { cache.set(k, buf); if (cache.size > 60) cache.delete(cache.keys().next().value); };

const live = async ({ playerId, pro, input }) => {
  if (env('VOICE_LIVE', '0') !== '1' || !apiKey()) { const e = new Error('Jonli ovoz hali yoqilmagan'); e.code = 'off'; throw e; }
  const text = buildNarration(input);
  const h = crypto.createHash('sha1').update(text).digest('hex');
  if (cache.has(h)) return { audio: cache.get(h), text, cached: true };
  resetIfNewDay();
  const lim = limits(pro);
  const mine = perUser.get(playerId) || 0;
  if (mine >= lim.perUser) { const e = new Error(pro ? 'Bugungi jonli tahlillar tugadi' : 'Bugun 1 ta bepul jonli tahlil bor edi. Pro bilan kuniga 5 ta'); e.code = 'limit'; throw e; }
  if (usedChars + text.length > lim.chars) { const e = new Error('Bugungi umumiy ovoz limiti tugadi, ertaga qayta urining'); e.code = 'limit'; throw e; }
  const audio = await tts(text);
  perUser.set(playerId, mine + 1); usedChars += text.length;
  remember(h, audio);
  return { audio, text, cached: false };
};

const stats = () => { resetIfNewDay(); return { day, usedChars, users: perUser.size, ...limits(false), live: env('VOICE_LIVE', '0') === '1' && !!apiKey() }; };

// Server ishga tushganda tarixdagi ovozlarni bir marta yuklab olamiz
const warmup = () => { if (apiKey()) setTimeout(() => importFromHistory(), 5000); };

module.exports = { LINES, isKey, fileFor, ensure, importFromHistory, buildNarration, sanWords, live, stats, warmup, _reset: () => { day = ''; cache.clear(); } };
