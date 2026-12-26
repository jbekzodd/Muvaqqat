const fs = require('fs');
const path = require('path');
const { readChapters } = require('./study');

/**
 * Studiyalar kutubxonasi:
 *   - "b:<fayl>" — LIVO kitoblarining tayyor mavzulari (src/class/books/*.json).
 *     Javoblari bor, shuning uchun fayl saytda ochiq turmaydi, faqat ustoz kaliti bilan beriladi.
 *   - "s:<id>"   — ustozning o'zi saqlaganlari (studies jadvali, supabase/studies-v1.sql).
 * Jadval hali ochilmagan bo'lsa ready: false qaytadi va sahifa studiyani
 * ustozning brauzerida yoki faylda saqlashni taklif qiladi.
 */

const DIR = process.env.LIVO_BOOKS_DIR || path.join(__dirname, 'books');
const MISSING = ['42P01', 'PGRST205'];
const UUID = /^[0-9a-f-]{36}$/i;
const SAVED_MAX = 100;
const fail = (message, status = 400) => { const e = new Error(message); e.expose = true; e.status = status; throw e; };
const db = () => require('../config/database').supabase;

let cache = null;
const books = () => {
  if (cache) return cache;
  cache = new Map();
  let files = [];
  try { files = fs.readdirSync(DIR).filter((f) => /^[\w-]+\.json$/.test(f)).sort(); } catch (_) { /* papka yo'q: kitobsiz ishlaydi */ }
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    readChapters(data); // buzuq fayl darrov bilinsin
    cache.set(`b:${f.slice(0, -5)}`, { ...data, source: 'book' });
  }
  return cache;
};

const list = async (staffId) => {
  const out = { books: [...books()].map(([id, b]) => ({ id, title: b.title, about: b.about || '', chapters: b.chapters.length })), saved: [], ready: true };
  const { data, error } = await db().from('studies').select('id, title, chapters, updated_at').eq('staff_id', String(staffId)).order('updated_at', { ascending: false }).limit(SAVED_MAX);
  if (error) {
    if (!MISSING.includes(error.code)) throw error;
    out.ready = false;
  } else out.saved = data.map((s) => ({ id: `s:${s.id}`, title: s.title, chapters: s.chapters, at: s.updated_at }));
  return out;
};

const get = async (staffId, id) => {
  const key = String(id || '');
  if (key.startsWith('b:')) return books().get(key) || fail('Bu kitob mavzusi topilmadi.', 404);
  const sid = key.slice(2);
  if (!key.startsWith('s:') || !UUID.test(sid)) fail('Studiya topilmadi.', 404);
  const { data, error } = await db().from('studies').select('id, data').eq('id', sid).eq('staff_id', String(staffId)).maybeSingle();
  if (error) throw error;
  if (!data) fail('Studiya topilmadi.', 404);
  return { ...data.data, source: 'saved', savedId: data.id };
};

const save = async (staffId, study) => {
  if (!study.chapters.length) fail("Saqlash uchun kamida bitta bob qo'shing.");
  const { at, sid, source, savedId, ...data } = study;
  const row = { staff_id: String(staffId), title: study.title || 'Nomsiz studiya', chapters: study.chapters.length, data, updated_at: new Date().toISOString() };
  const own = savedId && UUID.test(savedId);
  const q = own
    ? db().from('studies').update(row).eq('id', savedId).eq('staff_id', String(staffId))
    : db().from('studies').insert(row);
  const { data: got, error } = await q.select('id').maybeSingle();
  if (error) {
    if (MISSING.includes(error.code)) fail("Saytda saqlash hali yoqilmagan. Studiyani faylga saqlab qo'ying.", 503);
    throw error;
  }
  if (!got) return save(staffId, { ...study, savedId: null }); // eskisi o'chirilgan: yangi nusxa
  return got.id;
};

const remove = async (staffId, id) => {
  const sid = String(id || '').slice(2);
  if (!UUID.test(sid)) fail('Studiya topilmadi.', 404);
  const { error } = await db().from('studies').delete().eq('id', sid).eq('staff_id', String(staffId));
  if (error) throw error;
};

module.exports = { list, get, save, remove, books };
