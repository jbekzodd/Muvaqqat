const logger = require('../utils/logger');

/**
 * Musobaqalar ro'yxatini avtomatik to'ldirish:
 *  - chess-results.com: O'zbekiston federatsiyasi (UZB) turnirlari — yaqin va davom etayotganlari
 *  - Lichess: rasmiy jadvaldagi onlayn turnirlar (kunlik, haftalik, oylik, marafon, Shield)
 * Ma'lumot bazaga yozilmaydi: xotirada saqlanadi va 6 soatda bir yangilanadi.
 * Har bir e'lon manbaga havola bilan chiqadi. EVENTS_IMPORT=off bo'lsa o'chadi.
 */

const UA = { 'User-Agent': 'LIVO-Chess-Play/1.0 (turnirlar ro\'yxati, 6 soatda bir marta)' };
const TTL = 6 * 3600 * 1000;
const MAX_DETAILS = 30;
const enabled = () => String(process.env.EVENTS_IMPORT || 'on').toLowerCase() !== 'off';

const REGION_KEYS = [
  ['Toshkent shahri', /toshkent (sh|city)|tashkent city|toshkent shahri|ташкент(?! обл)/i],
  ['Toshkent viloyati', /toshkent vil|tashkent reg|ташкентская/i],
  ['Andijon', /andij|андижан/i], ['Buxoro', /bux[oa]r|bukhar|бухар/i], ["Farg'ona", /farg|fergan|ферган|qo'qon|kokand|marg'ilon/i],
  ['Jizzax', /jizz|джизак/i], ['Xorazm', /xorazm|khorezm|urganch|urgench|хорезм/i], ['Namangan', /namangan|наманган/i],
  ['Navoiy', /navoi|навои/i], ['Qashqadaryo', /qashqa|kashkad|qarshi|karshi|кашкад/i],
  ["Qoraqalpog'iston", /qoraqalp|karakalp|nukus|каракалп/i], ['Samarqand', /samar|самарк/i],
  ['Sirdaryo', /sirdar|syrdar|guliston|сырдар/i], ['Surxondaryo', /surx|surkh|termiz|termez|сурхан/i]
];
const regionOf = (s) => (REGION_KEYS.find(([, re]) => re.test(s)) || [null])[0];
const ageOf = (s) => {
  if (/\bu-?(6|7|8|9|10|11|12)\b|bolalar|kids|children|детск|maktab o'quvchi/i.test(s)) return 'kids';
  if (/\bu-?(13|14|15|16|17|18|19|20)\b|o'smir|yoshlar|junior|youth|юнош|юниор/i.test(s)) return 'teens';
  if (/veteran|senior|kattalar|ayollar|erkaklar|women|men\b/i.test(s)) return 'adults';
  return 'all';
};
const decode = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'")
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/\s+/g, ' ').trim();

const get = async (url, type = 'text') => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return type === 'json' ? r.json() : r.text();
};

// ---------- chess-results ----------
const parseList = (html) => {
  const out = []; const seen = new Set();
  const re = /href="(?:https:\/\/(?:s\d\.)?chess-results\.com\/)?tnr(\d+)\.aspx[^"]*"[^>]*>([^<]{3,200})<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]); out.push({ id: m[1], title: decode(m[2]) });
  }
  return out;
};
const field = (html, ...labels) => {
  for (const l of labels) {
    const m = new RegExp(`<td[^>]*>\\s*${l}\\s*</td>\\s*<td[^>]*>([\\s\\S]{1,300}?)</td>`, 'i').exec(html);
    if (m) return decode(m[1]);
  }
  return null;
};
const parseDetail = (html) => {
  let dateTxt = field(html, 'Date', 'Datum', 'Дата', 'Sana') || '';
  if (!/\d{4}\/\d{2}\/\d{2}/.test(dateTxt)) {
    const t = /Date\s*:?\s*(\d{4}\/\d{2}\/\d{2}(?:\s*(?:to|-)\s*\d{4}\/\d{2}\/\d{2})?)/i.exec(decode(html));
    dateTxt = t ? t[1] : '';
  }
  const ds = [...dateTxt.matchAll(/(\d{4})\/(\d{2})\/(\d{2})/g)].map((x) => `${x[1]}-${x[2]}-${x[3]}`);
  const tc = field(html, 'Time control[^<]{0,30}', 'Bedenkzeit[^<]{0,30}');
  const tcName = (/<td[^>]*>\s*Time control \(([^)]+)\)/i.exec(html) || [])[1] || null;
  return {
    startsOn: ds[0] || null, endsOn: ds[1] || ds[0] || null,
    place: field(html, 'Location', 'Ort', 'Место'),
    rounds: Number((field(html, 'Number of rounds', 'Anzahl Runden') || '').match(/\d+/)?.[0]) || null,
    system: field(html, 'Tournament type', 'Turnierart'),
    timeControl: [tcName, tc].filter(Boolean).join(': ').slice(0, 40) || null,
    organizer: field(html, 'Organizer\\(s\\)', 'Veranstalter')
  };
};
const fromChessResults = async () => {
  const list = parseList(await get('https://chess-results.com/fed.aspx?lan=1&fed=UZB'));
  const today = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
  const out = [];
  for (const t of list.slice(0, MAX_DETAILS)) {
    try {
      const d = parseDetail(await get(`https://chess-results.com/tnr${t.id}.aspx?lan=1`));
      if (!d.startsOn || (d.endsOn || d.startsOn) < today) continue; // tugaganlarini ko'rsatmaymiz
      const text = `${t.title} ${d.place || ''}`;
      const online = /online|onlayn|lichess|chess\.com/i.test(text);
      out.push({
        id: `cr-${t.id}`, source: 'chess-results', kind: online ? 'online' : 'live',
        title: t.title.slice(0, 120), region: online ? 'Onlayn' : regionOf(text), place: (d.place || '').slice(0, 160) || null,
        starts_on: d.startsOn, ends_on: d.endsOn, age_cat: ageOf(t.title),
        system: d.system ? d.system.slice(0, 60) : null, rounds: d.rounds, time_control: d.timeControl,
        organizer: null, link: null, channel: null, note: d.organizer ? `Tashkilotchi: ${d.organizer.slice(0, 120)}` : null,
        results_link: `https://chess-results.com/tnr${t.id}.aspx?lan=1`, round_photos: [], status: 'approved',
        created_by: null, created_by_name: 'chess-results.com'
      });
    } catch (e) { logger.warn(`chess-results tnr${t.id}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 1200)); // saytga yuk bermaslik uchun
  }
  return out;
};

// ---------- Lichess ----------
const FREQ = { hourly: 'Har soatlik', eastern: 'Kunlik', daily: 'Kunlik', weekly: 'Haftalik', monthly: 'Oylik', yearly: 'Yillik', marathon: 'Marafon', shield: 'Shield', unique: 'Maxsus' };
const SPEED = { bullet: 'Bullet', blitz: 'Blits', rapid: 'Rapid', classical: 'Klassik', hyperBullet: 'Bullet', superBlitz: 'Blits' };
const fromLichess = async () => {
  const j = await get('https://lichess.org/api/tournament', 'json');
  const horizon = Date.now() + 3 * 86400000;
  const soon = Date.now() + 6 * 3600000;
  const seen = new Map();
  return [...(j.started || []), ...(j.created || [])]
    .filter((t) => t.variant?.key === 'standard' && FREQ[t.schedule?.freq] && t.startsAt < horizon && !t.hasMaxRating)
    // Har soatlik turnirlar juda ko'p: faqat blits/rapid/klassik, yaqin 6 soatdagilar, bir xil nomdan 2 tadan
    .filter((t) => t.schedule.freq !== 'hourly' || (['blitz', 'superBlitz', 'rapid', 'classical'].includes(t.schedule.speed) && t.startsAt < soon))
    .filter((t) => { const n = seen.get(t.fullName) || 0; seen.set(t.fullName, n + 1); return n < 2; })
    .sort((a, b) => (a.schedule.freq === 'hourly') - (b.schedule.freq === 'hourly') || a.startsAt - b.startsAt)
    .slice(0, 15)
    .map((t) => {
      const day = (ms) => new Date(ms + 5 * 3600 * 1000).toISOString().slice(0, 10);
      const hm = new Date(t.startsAt + 5 * 3600 * 1000).toISOString().slice(11, 16);
      const tc = t.clock ? `${Math.round(t.clock.limit / 60)}+${t.clock.increment}` : null;
      return {
        id: `li-${t.id}`, source: 'lichess', kind: 'online',
        title: `${t.fullName}`.slice(0, 120), region: 'Onlayn', place: 'lichess.org',
        starts_on: day(t.startsAt), ends_on: day(t.finishesAt || t.startsAt), age_cat: 'all',
        system: `Arena · ${FREQ[t.schedule.freq]}`, rounds: null,
        time_control: [SPEED[t.schedule?.speed], tc].filter(Boolean).join(' '),
        organizer: null, link: `https://lichess.org/tournament/${t.id}`, channel: null,
        note: `Boshlanishi: ${hm} (Toshkent vaqti), ${t.minutes} daqiqa. Lichess akkaunti kerak.`,
        results_link: null, round_photos: [], status: 'approved', created_by: null, created_by_name: 'Lichess'
      };
    });
};

// ---------- kesh ----------
let cache = { at: 0, rows: [] };
let running = null;
const refresh = async () => {
  if (!enabled()) return [];
  if (running) return running;
  running = (async () => {
    const [cr, li] = await Promise.allSettled([fromChessResults(), fromLichess()]);
    if (cr.status === 'rejected') logger.warn(`chess-results ro'yxati: ${cr.reason?.message}`);
    if (li.status === 'rejected') logger.warn(`Lichess turnirlari: ${li.reason?.message}`);
    const rows = [...(cr.value || []), ...(li.value || [])];
    if (rows.length || !cache.rows.length) cache = { at: Date.now(), rows };
    logger.info(`Musobaqalar yangilandi: chess-results ${cr.value?.length ?? 0}, Lichess ${li.value?.length ?? 0}`);
    return cache.rows;
  })().finally(() => { running = null; });
  return running;
};

// Ro'yxat so'ralganda: kesh eskirgan bo'lsa fon rejimida yangilaymiz, foydalanuvchini kuttirmaymiz
const imported = () => {
  if (enabled() && Date.now() - cache.at > TTL) refresh().catch(() => {});
  return cache.rows;
};
const start = () => {
  if (!enabled()) return;
  setTimeout(() => refresh().catch(() => {}), 15000);
  setInterval(() => refresh().catch(() => {}), TTL).unref?.();
};

module.exports = { imported, refresh, start, parseList, parseDetail, regionOf, ageOf };
