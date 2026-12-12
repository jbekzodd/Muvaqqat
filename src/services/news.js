const { supabase } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Yangiliklar: ustoz panelidan joylanadi, akademiya ilovasida,
 * o'yin ilovasida va botlarning /start xabarida ko'rinadi.
 * Jadval hali yaratilmagan bo'lsa — bo'sh ro'yxat (ilova buzilmasin).
 */

const MISSING = ['42P01', 'PGRST205'];
let cache = { at: 0, list: [] };

const clean = (s, n) => String(s ?? '').replace(/\s+\n/g, '\n').trim().slice(0, n);
const okLink = (u) => (/^https:\/\/[^\s<>"']+$/i.test(String(u || '').trim()) ? String(u).trim().slice(0, 300) : null);

const list = async (limit = 10) => {
  if (Date.now() - cache.at < 30000) return cache.list.slice(0, limit);
  const { data, error } = await supabase.from('news').select('id,title,body,emoji,link,pinned,created_at')
    .order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(20);
  if (error) {
    if (!MISSING.includes(error.code)) logger.warn(`Yangiliklar: ${error.message}`);
    return [];
  }
  cache = { at: Date.now(), list: data };
  return data.slice(0, limit);
};

const create = async ({ title, body, emoji, link, pinned }, by) => {
  const t = clean(title, 120);
  if (t.length < 3) { const e = new Error('Sarlavha kamida 3 ta harf bo\'lsin.'); e.status = 400; throw e; }
  const { data, error } = await supabase.from('news').insert({
    title: t, body: clean(body, 1500) || null, emoji: clean(emoji, 8) || null,
    link: okLink(link), pinned: !!pinned, created_by: by || null
  }).select('*').single();
  if (error) throw error;
  cache.at = 0;
  return data;
};

const remove = async (id) => {
  const { error } = await supabase.from('news').delete().eq('id', id);
  if (error) throw error;
  cache.at = 0;
};

// Botning /start xabari uchun bitta qator
const headline = async () => {
  const [n] = await list(1);
  return n ? `${n.emoji || '📢'} <b>Yangilik:</b> ${String(n.title).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}` : '';
};

module.exports = { list, create, remove, headline };
