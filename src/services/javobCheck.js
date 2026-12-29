/**
 * Bekzod AI uchun: rasmdagi diagrammani kitobdan topish va o'quvchining har bir javobini alohida tekshirish.
 *
 * AI rasmdan pozitsiyani ko'pincha bir-ikki dona adashib o'qiydi. Shuning uchun u o'qigani avval LIVO kitoblaridagi
 * hamma mashq bilan solishtiriladi: kitob beti topilsa, aniq pozitsiya va javob kaliti kitobdan olinadi.
 * Topilmasa, rasmdan o'qilgan pozitsiyani Stockfish tekshiradi.
 *
 * To'g'ri javob hech qachon tashqariga yuborilmaydi: xato yurishga raqibning eng kuchli javobi qaytadi
 * ("Kc4 yursang, raqib Nd6 o'ynasa-chi?"), o'quvchi xatosini o'zi topadi.
 */
const { Chess } = require('chess.js');
const kitob = require('./kitoblar');
const mc = require('./moveCheck');
const oqish = require('./rasmOqish');
const F = require('../class/fen');

const MAX = 24; // bir so'rovda nechta mashq
const NEAR = 7; // AI shuncha katakkacha adashgan bo'lsa ham o'sha mashq deb qaraladi (bet bo'yicha tasdiqlansa)
const MOVETIME = 700;

let analyse = (...a) => require('../play/engine').analyse(...a);
const _setAnalyse = (f) => { analyse = f; mc._setAnalyse(f); };

const load = (fen) => { try { return new Chess(fen); } catch (_) { return null; } };
const loadEx = (fen) => { try { return F.load(fen); } catch (_) { return null; } }; // 1-bosqichda taxtada shoh bo'lmasligi mumkin
const uci = (m) => m.from + m.to + (m.promotion || '');

// "r1bq.../..." -> 64 belgili satr; buzuq bo'lsa null
const cells = (fen) => {
  const rows = String(fen || '').trim().split(/\s+/)[0].split('/'); if (rows.length !== 8) return null;
  const out = rows.map((r) => r.replace(/[1-8]/g, (d) => '.'.repeat(Number(d)))).join('');
  return out.length === 64 && /^[.kqrbnpKQRBNP]+$/.test(out) ? out : null;
};
const count = (s) => s.replace(/\./g, '').length;
// Donasi kam taxtalar bir-biriga o'xshab ketadi: ularda adashishga kamroq yo'l qo'yiladi (3 dona — 1 katak, 6 dona — 3, 12 va ko'p — 7)
const near = (n) => Math.min(NEAR, Math.max(1, Math.floor(n * 0.6)));
const dist = (a, b, max = 64) => { let n = 0; for (let i = 0; i < 64; i++) if (a[i] !== b[i] && ++n > max) return n; return n; };
const turned = (s) => s.split('').reverse().join('');

let index = null; let indexOf = null;
const allEx = async () => {
  const all = await kitob.books(); if (indexOf === all) return index;
  const out = []; for (const b of all.values()) for (const p of Object.values(b.pages)) p.ex.forEach((x, i) => { const c = x && cells(x.fen); if (c && /[^.]/.test(c)) out.push({ id: b.id, bet: p.bet, n: i + 1, c, x, lim: near(count(c)) }); });
  index = out; indexOf = all; return out;
};

const legal = (fen) => { const c = loadEx(fen); return c ? c.moves() : []; };
const item = (b, p, x, i) => {
  const fen = x.k === 't' ? x.at : x.fen;
  return { ref: `${b.id}:${p.bet}:${i + 1}`, n: i + 1, fen, side: fen.split(' ')[1], k: x.k, ...(x.opts ? { opts: x.opts } : {}), legal: x.k === 'm' || x.k === 't' ? legal(fen) : [] };
};

// O'quvchi rasmning o'zida ko'rsatgan javob (strelka, doira, qo'l yozuvi): yurish ro'yxatidan topiladi
const reading = (x, fen, d, k) => { if (!d) return null; try { return tell(oqish.read(x, fen, d, { flip: !!d.flips?.get(k) }), fen); } catch (_) { return null; } };
const tell = (r, fen) => { if (!r) return null; const san = (l) => { const c = F.load(fen); return l.map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); }; return { ...r, line: r.line.length ? san(r.line) : [], alts: r.alts.map((a) => (Array.isArray(a) ? san(a) : a)) }; };
/** Bir mashqqa ikkinchi marta qaralganda: [{n, ref | fen, side, yozilgan, chizma, javob_ishonch}] -> [{n, oq}] */
const reread = async (list) => {
  const out = []; for (const a of (Array.isArray(list) ? list : []).slice(0, MAX)) { const x = await exOf(a?.ref); const fen = x ? (x.k === 't' ? x.at : x.fen) : mc.fullFen(a?.fen, a?.side); out.push({ n: a?.n ?? null, oq: fen ? reading(x || { k: 'm' }, fen, { yozilgan: a.yozilgan, chizma: a.chizma, ishonch: a.javob_ishonch }) : null }); }
  return out;
};

/** diagrams: [{n, fen, side}] — AI o'qigani; bet — sahifa pastidagi raqam. Qaytaradi: {page, items} */
const find = async ({ diagrams, bet } = {}) => {
  const list = (Array.isArray(diagrams) ? diagrams : []).slice(0, MAX).map((d, i) => ({ n: Number(d?.n) || i + 1, fen: String(d?.fen || '').slice(0, 100), side: d?.side, c: cells(d?.fen), yozilgan: d?.yozilgan, chizma: d?.chizma, ishonch: d?.javob_ishonch }));
  const seen = list.filter((d) => d.c && /[^.]/.test(d.c)); const votes = new Map();
  if (seen.length) {
    const ex = await allEx();
    for (const d of seen) {
      const flip = turned(d.c); const best = new Map(); d.flips = new Map(); // bet -> shu diagrammaga eng yaqin mashq
      for (const e of ex) { const r0 = dist(d.c, e.c, e.lim); const r1 = dist(flip, e.c, e.lim); const r = Math.min(r0, r1); if (r > e.lim) continue; const k = `${e.id}:${e.bet}`; const o = best.get(k); if (!o || r < o.r) { best.set(k, { r, n: e.n, lim: e.lim }); d.flips.set(k, r1 < r0 && d.c !== flip); } }
      for (const [k, v] of best) { const o = votes.get(k) || { score: 0, hits: 0, exact: 0 }; o.score += (v.lim + 1 - v.r) * (v.n === d.n ? 1.5 : 1); o.hits += 1; if (v.r <= Math.floor(v.lim / 3)) o.exact += 1; votes.set(k, o); }
    }
  }
  const rank = [...votes].map(([k, v]) => ({ k, ...v, score: v.score + (bet && k.endsWith(`:${Number(bet)}`) ? 6 : 0) })).sort((a, b) => b.score - a.score); const top = rank[0];
  // Bitta diagramma: faqat deyarli aynan bir xil bo'lsa. Bir nechta bo'lsa: yarmidan ko'pi shu betdan chiqishi kerak
  if (top && top.exact && (seen.length === 1 ? true : top.hits * 2 > seen.length) && !(rank[1] && rank[1].score === top.score && seen.length === 1 && !bet)) {
    const [id, no] = top.k.split(':'); const b = await kitob.get(id); const p = b.pages[no];
    return { page: { id, bet: p.bet, book: b.title, title: p.title }, items: p.ex.map((x, i) => (x ? { ...item(b, p, x, i), oq: reading(x, item(b, p, x, i).fen, list.find((d) => d.n === i + 1), top.k) } : { n: i + 1, fen: null, k: 'm', legal: [] })) };
  }
  // Kitobda yo'q: AI o'qigan pozitsiyaning o'zi, qoidaga to'g'ri kelsa
  return { page: null, items: list.map((d) => {
    const fens = (d.side === 'w' || d.side === 'b' ? [d.side] : ['w', 'b']).map((s) => mc.fullFen(d.fen, s)).filter((f) => f && load(f));
    return fens.length ? { n: d.n, fen: fens[0], side: fens.length > 1 ? null : fens[0].split(' ')[1], k: 'm', legal: [...new Set(fens.flatMap(legal))], oq: fens.map((f) => reading({ k: 'm' }, f, d)).find(Boolean) || null } : { n: d.n, fen: null, k: 'm', legal: [] };
  }) };
};

const exOf = async (ref) => { const m = /^([a-z0-9-]{2,20}):(\d{1,3}):(\d{1,2})$/.exec(String(ref || '')); return (m && (await kitob.get(m[1]))?.pages[m[2]]?.ex[Number(m[3]) - 1]) || null; };
const play = (c, text) => {
  let m = mc.parseMove(c, text); if (m) return m;
  const got = kitob.candidates(c.fen(), { text: String(text || '') }); // "Ot c5" kabi yozuv: bitta yurishga mos kelsa
  if (got.length === 1) m = c.move({ from: got[0].slice(0, 2), to: got[0].slice(2, 4), promotion: got[0][4] });
  return m;
};
const kindOf = (c, m) => (m.san.endsWith('#') ? 'mat' : m.captured ? 'urish' : m.piece === 'k' && c.inCheck() ? 'qochish' : 'yurish');
// Raqibning eng kuchli javobi
const answerTo = async (c) => {
  if (!F.isFull(c.fen())) return null; if (c.isStalemate()) return { kind: 'pat' }; if (c.isGameOver()) return null;
  const r = await analyse(c.fen(), { movetime: MOVETIME }).catch(() => null); if (!r?.move) return null;
  const m = new Chess(c.fen()).move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] }); return { san: m.san, to: m.to, kind: kindOf(c, m) };
};

/**
 * Bitta javob. line — o'quvchining qatori: [mening yurishim, raqib, mening yurishim, ...] yoki matn (tanlash, katak).
 * v: 'togri' | 'yaxshi' (bo'ladi, kuchlirog'i bor) | 'xato' | 'yoq' (bunday yurish yo'q) | 'noaniq'
 */
const one = async ({ ref, fen, side, line, text } = {}) => {
  const x = await exOf(ref); const list = (Array.isArray(line) ? line : []).map((s) => String(s).slice(0, 12)).filter(Boolean).slice(0, 9);
  if (x && x.k !== 'm' && x.k !== 't') { const t = String(text || list.join(' ')).slice(0, 80); return t ? { v: kitob.judge(x, { text: t }) ? 'togri' : 'xato' } : { v: 'noaniq' }; }
  if (!list.length) return { v: 'noaniq' };
  let start = x ? (x.k === 't' ? x.at : x.fen) : mc.fullFen(fen, side);
  if (!x && side !== 'w' && side !== 'b') { // navbat noma'lum: yurish faqat bir tomonga to'g'ri kelsa, o'sha
    const fits = ['w', 'b'].map((s) => mc.fullFen(String(fen || '').split(' ')[0], s)).filter((f) => { const g = f && load(f); return g && play(g, list[0]); });
    if (fits.length > 1) return { v: 'navbat' }; if (fits.length) [start] = fits;
  }
  const c = start && loadEx(start); if (!c) return { v: 'noaniq' };
  const me = c.turn(); let prev = null; let first = null;
  for (let i = 0; i < (F.isFull(start) ? list.length : 1); i++) {
    const mine = c.turn() === me; const before = c.fen(); const m = play(c, list[i]);
    if (!m) return i === 0 ? { v: 'yoq', said: list[0] } : { ...first, ...(mine ? { stop: list[i] } : {}) }; // boshi to'g'ri, davomini tushunmadik
    if (!mine) {
      // Raqib uchun o'quvchi kuchsiz javob o'ylagan bo'lsa, kuchlisini so'raymiz
      if (first && !first.ask) { const b = new Chess(before); if (b.moves().length > 1) { const r = await answerTo(b); if (r?.san && r.san !== m.san) first.ask = r; } }
      prev = m.san; continue;
    }
    let v; let slow = false;
    if (i === 0 && x) v = x.ok.includes(uci(m)) ? 'togri' : null;
    if (!v && x && !F.isFull(before)) v = 'xato'; // shohsiz taxta: faqat kitob kaliti
    if (!v) { if (c.isCheckmate()) v = 'togri'; else { const r = await mc.check({ fen: before, side: me, moves: [uci(m)], movetime: MOVETIME }); if (!r.ok) return i === 0 ? { v: 'noaniq', san: m.san } : first; v = r.results[0].verdict; }
      // Mat topshirig'ida uzoqroq mat hisob emas; qatorda bir yurishli matni o'tkazib yuborish ham xato
      if (v !== 'xato' && !c.isCheckmate() && (i === 0 ? x && /#/.test(x.say || '') : new Chess(before).moves().some((q) => q.endsWith('#')))) { v = 'xato'; slow = true; }
      if (i === 0 && x && v === 'togri') v = 'yaxshi'; }
    if (v === 'xato') { const bad = { san: m.san, reply: await answerTo(c), ...(slow ? { slow } : {}) }; return i === 0 ? { v, ...bad } : { ...first, ask: undefined, v: 'yarim', bad: { after: prev, ...bad } }; }
    if (i === 0) first = { v, san: m.san, mate: c.isCheckmate() || undefined };
  }
  return first;
};
// alts: rasmda bir necha strelka chizilgan yoki o'qish ikki xil chiqqan bo'lsa. Bittasi to'g'ri bo'lsa, shu hisob
const GOOD = ['togri', 'yaxshi'];
const best = async ({ alts, ...a } = {}) => {
  const r = await one(a); if (GOOD.includes(r.v) || r.v === 'yarim') return r;
  for (const l of (Array.isArray(alts) ? alts : []).slice(0, 4)) { const q = await one({ ...a, ...(Array.isArray(l) ? { line: l } : { line: [], text: l }) }); if (GOOD.includes(q.v)) return q; }
  return r;
};
const check = async (answers) => { const out = []; for (const a of (Array.isArray(answers) ? answers : []).slice(0, MAX)) { let r; try { r = await best(a); } catch (_) { r = { v: 'noaniq' }; } out.push({ n: a?.n ?? null, ...r }); } return out; };

module.exports = { find, check, reread, cells, _setAnalyse };
