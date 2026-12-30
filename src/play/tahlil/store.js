const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');

/**
 * Tahlil va g'irrom ma'lumotlari ombori.
 *
 * Supabase'da `supabase/tahlil-v1.sql` jadvallari bo'lsa — o'sha yerga ham yoziladi (doimiy).
 * Bo'lmasa — xotira + JSON fayllar (data/tahlil). Render'da fayllar qayta deployda o'chadi,
 * shuning uchun SQL qo'llanguncha tarix va bloklar vaqtinchalik.
 */

const DIR = process.env.TAHLIL_DIR || path.join(process.cwd(), 'data', 'tahlil');
const GAMES_DIR = path.join(DIR, 'games');
const STATE = path.join(DIR, 'state.json');
const MAX_GAMES = 400;
const PROFILE_N = 20;

let db = null; // { supabase } — jadvallar bor bo'lsa
let state = null; // { profiles: {pid: [entry]}, flags: {pid: flag}, usage: {pid: {day, n}} }
const mem = new Map(); // gameId -> analysis (oxirgilari)

const ensureDir = () => { try { fs.mkdirSync(GAMES_DIR, { recursive: true }); } catch (_) { /* faqat xotira */ } };
const load = () => {
  if (state) return state;
  state = { profiles: {}, flags: {}, usage: {} };
  try { Object.assign(state, JSON.parse(fs.readFileSync(STATE, 'utf8'))); } catch (_) { /* yangi */ }
  return state;
};
let saveTimer = null;
const persist = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    ensureDir();
    fs.writeFile(STATE, JSON.stringify(state), () => {});
  }, 300);
  saveTimer.unref?.();
};

// Supabase jadvallari bormi — bir marta tekshiriladi
const init = async () => {
  load();
  try {
    const { supabase } = require('../../config/database');
    const { error } = await supabase.from('play_flags').select('player_id').limit(1);
    if (!error) {
      db = supabase;
      // Bayroqlarni bazadan tiklash
      const { data } = await supabase.from('play_flags').select('player_id,data,status');
      for (const r of data || []) state.flags[r.player_id] = { ...(r.data || {}), status: r.status };
      logger.info('🛡 Tahlil: Supabase jadvallari ulandi');
    }
  } catch (_) { /* jadval yo'q — fayl rejimi */ }
  // Kichik yozuvlar (chiqib ketish hisobi, Lichess/Chess.com ulanishlari) — play_kv jadvali bo'lsa
  try {
    const { supabase } = require('../../config/database');
    const { data, error } = await supabase.from('play_kv').select('ns,key,data').neq('ns', 'xatolar'); // xatolar: faqat kerak bo'lganda o'qiladi
    if (!error) {
      kv = supabase;
      state.meta = state.meta || {};
      for (const r of data || []) (state.meta[r.ns] = state.meta[r.ns] || {})[r.key] = r.data;
    }
  } catch (_) { /* jadval yo'q */ }
};
let kv = null;

const dbWrite = (fn) => { if (db) fn(db).then(({ error } = {}) => { if (error) logger.warn(`Tahlil bazasi: ${error.message}`); }).catch(() => {}); };

// ---------------- Partiya tahlili ----------------
const saveAnalysis = (gameId, data) => {
  mem.set(gameId, data);
  if (mem.size > 60) mem.delete(mem.keys().next().value);
  ensureDir();
  fs.writeFile(path.join(GAMES_DIR, `${gameId}.json`), JSON.stringify(data), () => prune());
  dbWrite((s) => s.from('play_analyses').upsert({ game_id: gameId, data, created_at: new Date().toISOString() }));
};
const safeId = (id) => /^[\w-]{4,40}$/.test(String(id || ''));
const getAnalysis = async (gameId) => {
  if (!safeId(gameId)) return null;
  if (mem.has(gameId)) return mem.get(gameId);
  try { return JSON.parse(fs.readFileSync(path.join(GAMES_DIR, `${gameId}.json`), 'utf8')); } catch (_) { /* yo'q */ }
  if (db) {
    const { data } = await db.from('play_analyses').select('data').eq('game_id', gameId).maybeSingle();
    if (data?.data) { mem.set(gameId, data.data); return data.data; }
  }
  return null;
};
let pruning = false;
const prune = () => {
  if (pruning) return; pruning = true;
  fs.readdir(GAMES_DIR, (err, files) => {
    pruning = false;
    if (err || files.length <= MAX_GAMES) return;
    const list = files.map((f) => ({ f, t: fs.statSync(path.join(GAMES_DIR, f)).mtimeMs })).sort((a, b) => a.t - b.t);
    for (const x of list.slice(0, list.length - MAX_GAMES)) fs.unlink(path.join(GAMES_DIR, x.f), () => {});
  });
};

// ---------------- O'yinchi profili (oxirgi partiyalar ko'rsatkichlari) ----------------
const addProfile = (playerId, entry) => {
  load();
  const list = (state.profiles[playerId] || []).filter((e) => e.gameId !== entry.gameId);
  list.push(entry);
  state.profiles[playerId] = list.slice(-PROFILE_N);
  persist();
  dbWrite((s) => s.from('play_player_metrics').upsert({ player_id: playerId, game_id: entry.gameId, data: entry, created_at: new Date().toISOString() }, { onConflict: 'player_id,game_id' }));
};
const profile = async (playerId) => {
  load();
  if (!state.profiles[playerId] && db) {
    const { data } = await db.from('play_player_metrics').select('data').eq('player_id', playerId).order('created_at', { ascending: false }).limit(PROFILE_N);
    if (data?.length) state.profiles[playerId] = data.map((r) => r.data).reverse();
  }
  return state.profiles[playerId] || [];
};

// ---------------- G'irrom bayroqlari ----------------
// status: open (ko'rib chiqilmagan) | clean (tekshirildi — toza) | blocked
const getFlag = (playerId) => load().flags[playerId] || null;
const setFlag = (playerId, flag) => {
  load();
  state.flags[playerId] = flag;
  persist();
  dbWrite((s) => s.from('play_flags').upsert({ player_id: playerId, data: flag, status: flag.status, updated_at: new Date().toISOString() }));
  return flag;
};
const listFlags = () => Object.entries(load().flags).map(([playerId, f]) => ({ playerId, ...f }))
  .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.score - a.score);
const isBlocked = (playerId) => { const f = getFlag(playerId); return f?.status === 'blocked' && (!f.until || f.until > Date.now()); }; // until bo'lmasa: butunlay

// ---------------- Kunlik bepul tahlil hisobi ----------------
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); // Toshkent kuni
const usedToday = (playerId) => { const u = load().usage[playerId]; return u && u.day === today() ? u.n : 0; };
const useOne = (playerId) => {
  load();
  const n = usedToday(playerId) + 1;
  state.usage[playerId] = { day: today(), n };
  persist();
  return n;
};

// ---------------- Boshqa kichik yozuvlar (masalan, chiqib ketish hisobi) ----------------
const meta = (ns, key) => load().meta?.[ns]?.[key] ?? null;
const setMeta = (ns, key, val) => {
  load();
  state.meta = state.meta || {};
  state.meta[ns] = state.meta[ns] || {};
  if (val == null) delete state.meta[ns][key]; else state.meta[ns][key] = val;
  persist();
  if (kv) {
    const q = val == null ? kv.from('play_kv').delete().eq('ns', ns).eq('key', String(key))
      : kv.from('play_kv').upsert({ ns, key: String(key), data: val, updated_at: new Date().toISOString() });
    q.then(({ error } = {}) => { if (error) logger.warn(`play_kv: ${error.message}`); }).catch(() => {});
  }
  return val;
};

const metaAll = (ns) => ({ ...(load().meta?.[ns] || {}) });

// Testlar uchun
const _reset = () => { state = { profiles: {}, flags: {}, usage: {}, meta: {} }; mem.clear(); db = null; };

module.exports = { meta, setMeta, metaAll, init, saveAnalysis, getAnalysis, addProfile, profile, getFlag, setFlag, listFlags, isBlocked, usedToday, useOne, today, _reset, DIR };
