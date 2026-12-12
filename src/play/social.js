const crypto = require('crypto');
const { supabase } = require('../config/database');
const logger = require('../utils/logger');
const { getPlayers, publicPlayer } = require('./players');

/**
 * Do'stlar va xabarlar.
 * - Har o'yinchining 8 xonali LIVO ID raqami bor — do'st shu raqam bilan qo'shiladi.
 * - So'rov qabul qilingandan keyingina do'st bo'ladi.
 * - Xabar faqat do'stlar orasida yoziladi (bolalar xavfsizligi uchun begonaga yozib bo'lmaydi).
 */

const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const MISSING = ['42P01', 'PGRST205', '42703'];
const notReady = (error) => { if (MISSING.includes(error?.code)) fail("Bu bo'lim hali ishga tushmagan"); if (error) throw error; };

const newCode = () => String(10000000 + crypto.randomInt(90000000));

// O'yinchining LIVO ID raqami (birinchi so'rovda yaratiladi)
const livoId = async (player) => {
  if (player.livo_id) return player.livo_id;
  for (let i = 0; i < 6; i++) {
    const code = newCode();
    const { data, error } = await supabase.from('players').update({ livo_id: code }).eq('id', player.id).is('livo_id', null).select('livo_id');
    if (!error && data?.length) { player.livo_id = code; return code; }
    if (error && MISSING.includes(error.code)) return null;
    if (!error) { // boshqa jarayon allaqachon bergan
      const { data: p } = await supabase.from('players').select('livo_id').eq('id', player.id).single();
      if (p?.livo_id) { player.livo_id = p.livo_id; return p.livo_id; }
    }
  }
  return null;
};

const relation = async (me, other) => {
  const [a, b] = pair(me, other);
  const { data, error } = await supabase.from('friends').select('*').eq('a', a).eq('b', b).maybeSingle();
  notReady(error);
  return data;
};
const areFriends = async (me, other) => (await relation(me, other))?.status === 'accepted';

const list = async (playerId) => {
  const { data, error } = await supabase.from('friends').select('*').or(`a.eq.${playerId},b.eq.${playerId}`);
  notReady(error);
  const ids = data.map((r) => (r.a === playerId ? r.b : r.a));
  const ps = await getPlayers(ids);
  // O'qilmagan xabarlar soni
  const unread = {};
  const { data: un } = await supabase.from('dms').select('from_id').eq('to_id', playerId).is('read_at', null).limit(500);
  for (const r of un || []) unread[r.from_id] = (unread[r.from_id] || 0) + 1;
  return data.map((r) => {
    const id = r.a === playerId ? r.b : r.a;
    return {
      player: publicPlayer(ps.get(id)), status: r.status,
      incoming: r.status === 'pending' && r.requested_by !== playerId,
      unread: unread[id] || 0
    };
  }).filter((f) => f.player);
};

const request = async (me, code) => {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 8) fail("LIVO ID 8 ta raqamdan iborat");
  const { data: other, error } = await supabase.from('players').select('*').eq('livo_id', c).maybeSingle();
  notReady(error);
  if (!other) fail("Bunday LIVO ID topilmadi");
  if (other.id === me.id) fail("Bu sizning o'zingizning raqamingiz");
  if (other.is_bot) fail('Botni do\'st qilib bo\'lmaydi');
  const rel = await relation(me.id, other.id);
  if (rel?.status === 'accepted') fail('Siz allaqachon do\'stsiz');
  const [a, b] = pair(me.id, other.id);
  if (rel && rel.requested_by !== me.id) { // u ham so'rov yuborgan — darhol do'st
    await supabase.from('friends').update({ status: 'accepted' }).eq('a', a).eq('b', b);
    return { player: other, accepted: true };
  }
  const { error: e2 } = await supabase.from('friends').upsert({ a, b, requested_by: me.id, status: 'pending' }, { onConflict: 'a,b' });
  notReady(e2);
  return { player: other, accepted: false };
};

const respond = async (me, otherId, accept) => {
  const rel = await relation(me, otherId);
  if (!rel || rel.status !== 'pending' || rel.requested_by === me) fail("So'rov topilmadi");
  const [a, b] = pair(me, otherId);
  if (accept) await supabase.from('friends').update({ status: 'accepted' }).eq('a', a).eq('b', b);
  else await supabase.from('friends').delete().eq('a', a).eq('b', b);
};

const remove = async (me, otherId) => {
  const [a, b] = pair(me, otherId);
  await supabase.from('friends').delete().eq('a', a).eq('b', b);
};

const history = async (me, otherId) => {
  if (!(await areFriends(me, otherId))) fail('Xabar faqat do\'stlar orasida');
  const { data, error } = await supabase.from('dms').select('id,from_id,to_id,text,created_at')
    .or(`and(from_id.eq.${me},to_id.eq.${otherId}),and(from_id.eq.${otherId},to_id.eq.${me})`)
    .order('created_at', { ascending: false }).limit(60);
  notReady(error);
  await supabase.from('dms').update({ read_at: new Date().toISOString() }).eq('to_id', me).eq('from_id', otherId).is('read_at', null);
  return data.reverse();
};

const sendDm = async (me, otherId, text) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!clean) return null;
  if (!(await areFriends(me.id, otherId))) fail('Xabar faqat do\'stlar orasida');
  const { data, error } = await supabase.from('dms').insert({ from_id: me.id, to_id: otherId, text: clean }).select('id,from_id,to_id,text,created_at').single();
  notReady(error);
  return data;
};

module.exports = { livoId, list, request, respond, remove, history, sendDm, areFriends, newCode, logger };
