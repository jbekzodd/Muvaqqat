const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Supabase URL yoki KEY topilmadi (.env faylni tekshiring)');
}

const supabase = createClient(supabaseUrl, supabaseKey);

const connectDB = async () => {
  // Supabase REST orqali ishlaydi, doimiy ochiq ulanish talab qilmaydi.
  // Kalit noto'g'ri yoki jadvallar yaratilmagan bo'lsa — darhol aytamiz.
  const { error } = await supabase.from('users').select('id', { head: true, count: 'exact' });
  if (error) {
    throw new Error(`Supabase'ga ulanib bo'lmadi: ${error.message} (SUPABASE_KEY va supabase/schema.sql ni tekshiring)`);
  }
  return supabase;
};

module.exports = { supabase, connectDB };