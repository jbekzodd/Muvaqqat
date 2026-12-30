/**
 * O'yinchining o'zi tahrirlaydigan profili: ism, familiya, tug'ilgan yil, davlat, viloyat, rasm, ko'rinish va kartalar.
 * play_kv jadvalida turadi (yangi jadval kerak emas): ns 'profil' (ma'lumot), 'profil-rasm' (rasm).
 * Yoshi faqat o'ziga ko'rinadi: o'quvchilarning ko'pi bola.
 */
const kv = require('../services/kv');
const K = require('../../public/play/kartalar.js');
const TTL = 10 * 60 * 1000; const cache = new Map(); // id -> { at, d }
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };

const load = async (ids) => {
  const now = Date.now(); const miss = [...new Set(ids.filter(Boolean).map(String))].filter((id) => !(now - (cache.get(id)?.at || 0) < TTL));
  if (!miss.length) return;
  const got = await kv.many('profil', miss).catch(() => null);
  if (cache.size > 5000) cache.clear();
  for (const id of miss) cache.set(id, { at: got ? now : now - TTL + 30000, d: got?.get(id) || cache.get(id)?.d || {} });
};
const peek = (id) => cache.get(String(id))?.d || {};
const fresh = async (id) => { const d = (await kv.get('profil', id)) || {}; cache.set(String(id), { at: Date.now(), d }); return d; };
// Bir odamning yozuvlari navbat bilan: karta ochish va ism saqlash bir-birini o'chirmasin
const locks = new Map();
const update = (id, fn) => {
  const k = String(id); const run = (locks.get(k) || Promise.resolve()).catch(() => {}).then(async () => { const d = await fn({ ...(await fresh(id)) }); await kv.put('profil', id, d); cache.set(k, { at: Date.now(), d }); return d; });
  locks.set(k, run); run.catch(() => {}).finally(() => { if (locks.get(k) === run) locks.delete(k); }); return run;
};

const NAME_RE = /^[\p{L}][\p{L}\p{M} .'ʻʼ‘’-]*$/u;
const word = (v, what, need) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); if (!t) { if (need) fail(`${what}ingizni yozing`); return ''; } if (t.length > 24) fail(`${what} 24 harfdan oshmasin`); if (!NAME_RE.test(t)) fail(`${what}da faqat harf bo'lsin`); return t; };

/** Tahrirni tekshiradi va saqlaydi. Yangi to'liq ismni qaytaradi (players.name ga yoziladi) */
const save = async (id, m) => {
  const ism = word(m.ism, 'Ism', true); const fam = word(m.fam, 'Familiya', false); const year = new Date().getFullYear();
  const yil = m.yil === '' || m.yil == null ? null : Number(m.yil); if (yil != null && !(Number.isInteger(yil) && yil >= year - 100 && yil <= year - 3)) fail("Tug'ilgan yil noto'g'ri");
  const davlat = String(m.davlat || 'UZ'); if (!K.DAVLAT[davlat]) fail('Davlatni ro\'yxatdan tanlang');
  const viloyat = davlat === 'UZ' && K.VILOYAT.includes(m.viloyat) ? m.viloyat : null;
  const d = await update(id, (x) => ({ ...x, ism, fam, yil, davlat, viloyat }));
  return { d, name: [ism, fam].filter(Boolean).join(' ') };
};
const setFon = (id, fon, tier) => { const f = K.FON.find((x) => x.id === fon); if (!f) fail("Bunday ko'rinish yo'q"); if (f.tier === 'max' && tier !== 'max') fail("Bu ko'rinish LIVO Max'da ochiladi"); if (f.tier === 'pro' && tier === 'free') fail("Bu ko'rinish LIVO Pro'da ochiladi"); return update(id, (x) => ({ ...x, fon })); };

// ---------------- Rasm ----------------
const RASM_MAX = 70 * 1024;
const setRasm = async (id, b64) => {
  const buf = Buffer.from(String(b64 || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  if (buf.length < 500 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) fail('Rasm ochilmadi, boshqasini tanlang');
  if (buf.length > RASM_MAX) fail('Rasm juda katta');
  await kv.put('profil-rasm', id, { b: buf.toString('base64') }); return update(id, (x) => ({ ...x, rasm: Date.now() }));
};
const getRasm = async (id) => { const r = await kv.get('profil-rasm', id).catch(() => null); return r?.b ? Buffer.from(r.b, 'base64') : null; };
const dropRasm = async (id) => { await kv.put('profil-rasm', id, {}); return update(id, (x) => { const { rasm, ...rest } = x; return rest; }); };

/** Hammaga ko'rinadigan qismi (publicPlayer ichiga qo'shiladi) */
const pub = (p) => { if (p.is_bot) return {}; const d = peek(p.id); return { davlat: d.davlat || 'UZ', ...(d.viloyat ? { viloyat: d.viloyat } : {}), ...(d.rasm ? { rasm: d.rasm } : {}), unvon: K.unvonOf(p.rating, p.games || 0)?.n || null }; };
const own = (id) => { const d = peek(id); return { ism: d.ism || '', fam: d.fam || '', yil: d.yil || null, davlat: d.davlat || 'UZ', viloyat: d.viloyat || '', rasm: d.rasm || null, fon: d.fon || null }; };

// ---------------- O'yinchi kartasi: qobiliyatlar haqiqiy tahlil qilingan partiyalardan ----------------
const avg = (l) => { const v = l.filter((x) => Number.isFinite(x)); return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null; };
const cap = (x) => (x == null ? null : Math.max(1, Math.min(99, Math.round(x))));
const kuch = (list) => {
  const n = list.length; if (n < 3) return { n, need: 3 };
  const ph = (k) => cap(avg(list.map((e) => e.phaseAcc?.[k]))); const moves = list.reduce((a, e) => a + (e.moves || 0), 0) || 1; const cnt = (k) => list.reduce((a, e) => a + (e.counts?.[k] || 0), 0);
  const acc = list.map((e) => e.acc).filter(Number.isFinite); const m = avg(acc) || 0; const sd = Math.sqrt(avg(acc.map((x) => (x - m) ** 2)) || 0);
  const s = { debyut: ph('opening'), orta: ph('middlegame'), endshpil: ph('endgame'), hushyor: cap(100 - (cnt('blunder') * 100 + cnt('mistake') * 45) / moves * 3), topqir: cap((cnt('best') + cnt('brilliant') * 2) / Math.max(1, moves - cnt('book')) * 130), barqaror: cap(100 - sd * 2.6) };
  const have = Object.entries(s).filter(([, v]) => v != null).sort((a, b) => a[1] - b[1]);
  return { n, acc: Math.round(m * 10) / 10, s, umumiy: cap(avg(have.map((x) => x[1]))), zaif: have[0]?.[0] || null, kuchli: have[have.length - 1]?.[0] || null };
};
const skills = async (id) => {
  const store = require('./tahlil/store'); const ichki = await store.profile(id).catch(() => []); const tashqi = store.meta('kuch', id) || [];
  const src = { livo: ichki.length, lichess: tashqi.filter((e) => e.src === 'lichess').length, chesscom: tashqi.filter((e) => e.src === 'chesscom').length };
  return { ...kuch([...ichki, ...tashqi]), src };
};
// Lichess va Chess.com partiyalari ham kartaga kiradi (g'irrom bahosiga emas)
const addExternal = (id, e) => { const store = require('./tahlil/store'); const l = (store.meta('kuch', id) || []).filter((x) => x.gameId !== e.gameId); l.push(e); store.setMeta('kuch', id, l.slice(-30)); };

// ---------------- Grossmeyster kartalari ----------------
const quti = (wins, d) => ({ wins, bor: d.gm || [], ochiq: Math.max(0, Math.min(K.GM.length, Math.floor(wins / K.GM_HAR)) - (d.gm || []).length), keyingi: K.GM_HAR - (wins % K.GM_HAR) });
const kartalar = async (id) => { const [wins, d] = await Promise.all([require('./kolleksiya').wins(id), fresh(id)]); return quti(wins, d); };
const kartaOch = async (id) => {
  const wins = await require('./kolleksiya').wins(id); let got = null;
  const d = await update(id, (x) => {
    if (!quti(wins, x).ochiq) fail(`Yangi karta uchun yana ${K.GM_HAR - (wins % K.GM_HAR)} ta g'alaba kerak`);
    const left = K.GM.filter((c) => !(x.gm || []).includes(c.id)); const w = { oddiy: 6, nodir: 3, afsona: 1 }; let r = Math.random() * left.reduce((a, c) => a + w[c.daraja], 0);
    got = left.find((c) => (r -= w[c.daraja]) < 0) || left[left.length - 1]; return { ...x, gm: [...(x.gm || []), got.id] };
  });
  return { got: got.id, ...quti(wins, d) };
};

module.exports = { load, peek, fresh, update, save, setFon, setRasm, getRasm, dropRasm, pub, own, kuch, skills, addExternal, kartalar, kartaOch };
