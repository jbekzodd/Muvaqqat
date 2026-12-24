const { supabase } = require('../config/database');
const P = require('./players');

/**
 * Promo kodlar: ma'muriyat kod yaratadi (/promo), o'yinchi kiritadi (/kod yoki do'kondagi maydon).
 * Kod Pro (kun) yoki LIVO tangalari beradi. Necha kishi ishlata olishi chegaralanadi,
 * kerak bo'lsa kanalga a'zolik ham tekshiriladi. Har o'yinchi bitta kodni bir marta ishlatadi.
 * Jadvallar: supabase/promo-v1.sql (promo_codes, promo_redemptions).
 */
const KINDS = ['pro', 'coins'];
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
const norm = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
const validCode = (c) => /^[A-Z0-9_-]{3,32}$/.test(c);
const MEMBER = ['member', 'administrator', 'creator', 'restricted'];

const missingTable = (e) => /promo_codes|promo_redemptions|relation .* does not exist|schema cache/i.test(e?.message || '');

const create = async ({ code, kind, amount, maxUses, channel = null, createdBy = null }) => {
  const c = norm(code);
  if (!validCode(c)) fail("Kod 3-32 belgi bo'lsin: harf, raqam, _ yoki -");
  if (!KINDS.includes(kind)) fail("Tur: pro yoki tanga");
  const a = Math.round(Number(amount));
  if (!Number.isFinite(a) || a <= 0 || a > (kind === 'pro' ? 3650 : 100000)) fail(kind === 'pro' ? "Kun soni 1-3650" : 'Tanga soni 1-100000');
  const m = Math.round(Number(maxUses));
  if (!Number.isFinite(m) || m <= 0 || m > 100000) fail('Necha kishi: 1-100000');
  const ch = channel ? String(channel).trim() : null;
  if (ch && !/^@[A-Za-z0-9_]{4,64}$/.test(ch)) fail('Kanal @nom ko\'rinishida bo\'lsin');
  const { data, error } = await supabase.from('promo_codes')
    .insert({ code: c, kind, amount: a, max_uses: m, used: 0, channel: ch, created_by: createdBy })
    .select('*').single();
  if (error) {
    if (missingTable(error)) fail("Promo kod jadvali hali yaratilmagan");
    if (/duplicate|unique/i.test(error.message)) fail('Bunday kod allaqachon bor');
    throw error;
  }
  return data;
};

const addCoins = async (playerId, add) => {
  for (let i = 0; i < 3; i++) {
    const { data: p, error } = await supabase.from('players').select('id, coins').eq('id', playerId).single();
    if (error) throw error;
    const { data, error: e2 } = await supabase.from('players').update({ coins: (p.coins ?? 0) + add })
      .eq('id', playerId).eq('coins', p.coins ?? 0).select('coins');
    if (e2) throw e2;
    if (data?.length) return data[0].coins;
  }
  fail("Qayta urinib ko'ring");
};

const redeem = async ({ player, code, telegram }) => {
  const c = norm(code);
  if (!validCode(c)) fail('Kod noto\'g\'ri yozilgan');
  const { data: row, error } = await supabase.from('promo_codes').select('*').eq('code', c).maybeSingle();
  if (error) { if (missingTable(error)) fail('Promo kodlar hali ishga tushmagan'); throw error; }
  if (!row || row.disabled) fail('Bunday promo kod topilmadi');
  if (row.used >= row.max_uses) fail('Bu kodni ishlatish soni tugagan');
  if (row.channel) {
    let ok = false;
    try { const m = await telegram.getChatMember(row.channel, player.telegram_id); ok = MEMBER.includes(m?.status); } catch (_) { ok = false; }
    if (!ok) fail(`Avval ${row.channel} kanaliga qo'shiling, keyin kodni qayta kiriting`);
  }
  const { error: e1 } = await supabase.from('promo_redemptions').insert({ code: c, player_id: player.id });
  if (e1) { if (/duplicate|unique/i.test(e1.message)) fail('Siz bu kodni allaqachon ishlatgansiz'); throw e1; }
  // Hisobni oshiramiz: bir vaqtda ko'p kishi kiritsa ham chegaradan oshmasin
  let counted = false;
  for (let i = 0; i < 5 && !counted; i++) {
    const { data: cur } = await supabase.from('promo_codes').select('used, max_uses').eq('code', c).single();
    if (!cur || cur.used >= cur.max_uses) break;
    const { data } = await supabase.from('promo_codes').update({ used: cur.used + 1 }).eq('code', c).eq('used', cur.used).select('used');
    counted = !!data?.length;
  }
  if (!counted) {
    await supabase.from('promo_redemptions').delete().eq('code', c).eq('player_id', player.id);
    fail('Bu kodni ishlatish soni tugagan');
  }
  if (row.kind === 'pro') {
    const p = await P.grantPro(player, row.amount);
    return { kind: 'pro', amount: row.amount, until: p.pro_until };
  }
  const coins = await addCoins(player.id, row.amount);
  return { kind: 'coins', amount: row.amount, coins };
};

const text = (r) => (r.kind === 'pro'
  ? `⭐ Promo kod qabul qilindi: ${r.amount} kunlik LIVO Pro${r.until ? ` (${new Date(r.until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' })} gacha)` : ''}.`
  : `🪙 Promo kod qabul qilindi: +${r.amount} LIVO tangasi. Hozir: ${r.coins}.`);

module.exports = { create, redeem, text, norm, KINDS };
