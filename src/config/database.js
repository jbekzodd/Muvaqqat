const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Supabase URL yoki KEY topilmadi (.env faylni tekshiring)');
}

const supabase = createClient(supabaseUrl, supabaseKey);

const connectDB = async () => {
  // Supabase REST orqali ishlaydi, doimiy ochiq ulanish talab qilmaydi.
  // Bog‘lanishni tekshirib ko‘ramiz:
  return supabase;
};

module.exports = { supabase, connectDB };