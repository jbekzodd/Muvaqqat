/**
 * O'rganish testlari natijasi: har urinish organish_results jadvaliga yoziladi (supabase/organish-results-v1.sql).
 * Jadval hali ochilmagan bo'lsa, ilova avvalgidek faqat telefonda saqlaydi (ready: false), hech narsa buzilmaydi.
 */
const { supabase } = require('../config/database');

const PASS = 0.7; // public/app/index.html dagi PASS bilan bir xil
const DAY_LIMIT = 300;
const MISSING = ['42P01', 'PGRST205'];
const missing = (e) => !!e && MISSING.includes(e.code);

const clean = (r) => {
  const topic = String(r?.topic || ''); const score = Number(r?.score); const total = Number(r?.total);
  return /^[a-z0-9_]{2,40}$/.test(topic) && Number.isInteger(score) && Number.isInteger(total) && total >= 1 && total <= 60 && score >= 0 && score <= total
    ? { topic, score, total } : null;
};

// Urinishlar (yangisidan eskisiga) -> mavzu bo'yicha: eng yaxshi, oxirgi, necha urinish, topshirilganmi
const summarize = (rows) => {
  const out = {};
  for (const r of rows) {
    const t = (out[r.topic] ||= { best: 0, n: r.total, last: r.score, lastN: r.total, tries: 0, done: false, at: r.created_at });
    if (r.score / r.total > t.best / t.n || !t.tries) { t.best = r.score; t.n = r.total; }
    if (!r.imported) t.tries += 1;
    if (r.score / r.total >= PASS) t.done = true;
  }
  return out;
};

const forStudents = async (ids) => {
  const by = new Map(); if (!ids.length) return { ready: true, by };
  const rows = [];
  for (let from = 0; ; from += 1000) { // Supabase bir so'rovda 1000 qatordan ko'p bermaydi
    const { data, error } = await supabase.from('organish_results').select('id,student_id,topic,score,total,imported,created_at')
      .in('student_id', ids).order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 999);
    if (missing(error)) return { ready: false, by };
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const groups = new Map();
  for (const r of rows) { if (!groups.has(r.student_id)) groups.set(r.student_id, []); groups.get(r.student_id).push(r); }
  for (const [id, list] of groups) by.set(id, summarize(list));
  return { ready: true, by };
};

const forStudent = async (id) => { const { ready, by } = await forStudents([id]); return { ready, results: by.get(id) || {} }; };

const save = async (studentId, body) => {
  const r = clean(body);
  if (!r) return { ok: false };
  const since = new Date(Date.now() - 864e5).toISOString();
  const c = await supabase.from('organish_results').select('id', { count: 'exact', head: true }).eq('student_id', studentId).gte('created_at', since);
  if (missing(c.error)) return { ok: true, saved: false };
  if (c.error) throw c.error;
  if ((c.count || 0) >= DAY_LIMIT) return { ok: true, saved: false };
  const { error } = await supabase.from('organish_results').insert({ student_id: studentId, ...r, imported: body.imported === true });
  if (error?.code === '23505') return { ok: true, saved: true }; // eski natija allaqachon ko'chirilgan
  if (missing(error)) return { ok: true, saved: false };
  if (error) throw error;
  return { ok: true, saved: true };
};

module.exports = { PASS, clean, summarize, forStudents, forStudent, save };
