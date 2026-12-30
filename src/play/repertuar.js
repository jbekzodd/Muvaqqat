// Debyut repertuarlarim: o'yinchi o'zi yig'gan variantlar (oq yoki qora uchun), ilovada takrorlanadi. play_kv: ns 'repertuar'
const { Chess } = require('chess.js'); const crypto = require('crypto'); const kv = require('../services/kv');
const fail = (m) => { const e = new Error(m); e.expose = true; throw e; };
const MAX = 40; const PLIES = 40; const chain = new Map();
const list = async (id) => (await kv.get('repertuar', id))?.list || [];
const change = (id, fn) => { const run = (chain.get(id) || Promise.resolve()).catch(() => {}).then(async () => { const l = await fn(await list(id)); await kv.put('repertuar', id, { list: l }); return l; }); chain.set(id, run); run.catch(() => {}).finally(() => { if (chain.get(id) === run) chain.delete(id); }); return run; };
const clean = (moves) => { const c = new Chess(); for (const m of (Array.isArray(moves) ? moves : []).slice(0, PLIES)) { try { c.move(String(m)); } catch (_) { fail("Variantda noto'g'ri yurish bor"); } } const h = c.history(); if (h.length < 4) fail('Kamida 2 yurish kiriting'); return h; };
const save = async (id, m) => {
  const moves = clean(m.moves); const nom = String(m.nom || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Nomsiz variant'; const rang = m.rang === 'b' ? 'b' : 'w';
  return change(id, (l) => {
    if (m.id) { if (!l.some((x) => x.id === m.id)) fail('Variant topilmadi'); return l.map((x) => (x.id === m.id ? { ...x, nom, rang, moves } : x)); }
    if (l.length >= MAX) fail(`Ko'pi bilan ${MAX} ta variant saqlanadi`); if (l.some((x) => x.rang === rang && x.moves.join() === moves.join())) fail('Bu variant allaqachon bor');
    return [...l, { id: crypto.randomBytes(5).toString('hex'), nom, rang, moves, daraja: 0, keyin: 0, at: Date.now() }];
  });
};
const remove = (id, rid) => change(id, (l) => l.filter((x) => x.id !== rid));
// Oraliqli takrorlash: xatosiz o'tsa oraliq uzayadi, xato bo'lsa ertaga yana chiqadi
const KUN = [1, 2, 4, 8, 16, 32];
const result = (id, rid, m) => change(id, (l) => l.map((x) => { if (x.id !== rid) return x; const d = m.ok ? Math.min((x.daraja || 0) + 1, KUN.length) : 0; return { ...x, daraja: d, keyin: Date.now() + KUN[Math.max(0, d - 1)] * 864e5 - 4 * 3600e3, oxirgi: Date.now() }; }));
module.exports = { list, save, remove, result, KUN };
