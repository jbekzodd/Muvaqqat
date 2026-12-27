// Kichik yozuvlar: play_kv jadvali (yangi jadval kerak emas)
const db = () => require('../config/database').supabase;

const get = async (ns, key) => {
  const { data, error } = await db().from('play_kv').select('data').eq('ns', ns).eq('key', String(key)).maybeSingle();
  if (error) throw error;
  return data?.data ?? null;
};
const many = async (ns, keys) => {
  if (!keys.length) return new Map();
  const { data, error } = await db().from('play_kv').select('key,data').eq('ns', ns).in('key', keys.map(String));
  if (error) throw error;
  return new Map((data || []).map((x) => [x.key, x.data]));
};
const all = async (ns) => {
  const { data, error } = await db().from('play_kv').select('key,data').eq('ns', ns);
  if (error) throw error;
  return data || [];
};
const put = async (ns, key, data) => {
  const { error } = await db().from('play_kv').upsert({ ns, key: String(key), data, updated_at: new Date().toISOString() });
  if (error) throw error;
};

module.exports = { get, many, all, put };
