const F = require('../class/fen');

/**
 * O'quvchi javobini rasmda KO'RSATGAN bo'lsa ham o'qish: taxtaga chizilgan strelka, doira, belgi va xunuk yozuv.
 *
 * AI faqat ko'rganini aytadi: yozilgan: "O f6" va chizma: [{shakl:'strelka', dan:'g8', ga:'f6', raqam:1}].
 * Qaysi yurish ekanini shu yerda, mumkin bo'lgan yurishlar ro'yxatidan topamiz: qo'lda chizilgan strelka
 * yonidagi katakka tushib qolishi mumkin. Kitobning o'zida bosilgan strelka javob hisoblanmaydi.
 *
 * Qaytaradi: null yoki { how: 'yozuv'|'chizma', line: [uci...], alts: [[uci]], text, sure }
 *   sure=false — o'qish aniq emas: xato chiqsa, "xato" deyilmaydi, o'quvchidan so'raladi.
 */
const SQ = /^[a-h][1-8]$/;
const uci = (m) => m.from + m.to + (m.promotion || '');
const far = (a, b) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a[1] - b[1]));
const turn = (q) => (SQ.test(q) ? String.fromCharCode(201 - q.charCodeAt(0)) + (9 - q[1]) : q); // taxta teskari o'qilgan bo'lsa

const KIRIL = { а: 'a', б: 'b', в: 'b', с: 'c', ц: 'c', д: 'd', е: 'e', э: 'e', ф: 'f', ж: 'g', г: 'g', н: 'h', х: 'h', ш: 'sh', ч: 'ch', о: 'o', т: 't', к: 'k', р: 'r', у: 'u', л: 'l', и: 'i', з: 'z', п: 'p' };
const DONA = { '♔': 'k', '♚': 'k', '♕': 'q', '♛': 'q', '♖': 'r', '♜': 'r', '♗': 'b', '♝': 'b', '♘': 'n', '♞': 'n', '♙': 'p', '♟': 'p' };
const ROLE = [[/^(sh|shoh|k|kr|korol|king)$/, 'k'], [/^(f|fz|frz|farzin|ferz|q|queen)$/, 'q'], [/^(r|rx|rux|l|ld|ladya|rook)$/, 'r'], [/^(fl|fil|s|sl|slon|bishop)$/, 'b'], [/^(o|ot|n|kn|kon|knight)$/, 'n'], [/^(p|pi|piyoda|peshka|pawn)$/, 'p']];
const roleOf = (w) => { const s = w.toLowerCase(); return w === 'B' ? 'b' : ROLE.find(([r]) => r.test(s))?.[1] || null; };
// Xunuk yozuvda ko'p adashtiriladigan belgilar
const OXSHASH = ['17', '38', '5s', '49', 'ad', 'ce', 'gq', '6b', 'fh', '2z', 'gs', 'bh'];
const alike = (a, b) => a === b || OXSHASH.some((p) => p.includes(a) && p.includes(b));

const oson = (raw) => {
  const s = String(raw || '').replace(/кон[ьъ]?(?![а-я])/gi, 'N').replace(/слон/gi, 'Fl').replace(/лад[а-я]*/gi, 'R').replace(/ферз[а-я]*/gi, 'F').replace(/корол[а-я]*/gi, 'Sh').replace(/[♔-♟]/g, (c) => ` ${{ k: 'K', q: 'Q', r: 'R', b: 'fil ', n: 'N', p: '' }[DONA[c]]}`);
  return [...s].map((c) => { const k = KIRIL[c.toLowerCase()]; return k ? (c !== c.toLowerCase() ? k[0].toUpperCase() + k.slice(1) : k) : c; }).join('').replace(/[ьъʻʼ‘’'`]/g, '').replace(/(^|[\s,;])\d{1,2}\s*[.)…]+/g, '$1 ')
    .replace(/(^|[^A-Za-z])sh(?=[\s.:x-]*[a-h][1-8]?[\s.:x-]*(?:[a-h]?\s?[1-8]))/gi, '$1K').trim(); // Sh — shoh, "S" fil emas
};
const ROK = /^[0Oo]\s*[-–—]\s*[0Oo](\s*[-–—]\s*[0Oo])?\s*[+#!]*$/;
const YUR = '([A-Za-z]{0,7}?)\\s*[.:]?\\s*([a-h]?[1-8]?|[A-H][1-8])\\s*(?:[-–—:>→×*xX]|dan|\\s)*([a-hA-H])\\s?([1-8])\\s*(?:(?:=|\\()\\s*([A-Za-z]{1,7})\\)?|([QFRBNO])(?=$|[\\s+#]))?';
const BIR = new RegExp(`^${YUR}[\\s+#!?.,)]*$`); const KOP = /[0Oo]-[0Oo](?:-[0Oo])?|(?:[A-Za-z]{1,7}[ .]?)?(?:[a-h]?[1-8]?)[-–—:>→×x]?[a-h][1-8](?:=?[A-Z][a-z]{0,6})?[+#]?/g;
/** Bitta yozilgan yurish -> {moves, sure}. Belgisiz ham o'qiladi: "ot f6", "Of6", "g8-f6", "Л d8" */
const word = (all, raw) => {
  const s = oson(raw); const rok = ROK.exec(s);
  if (rok) return { moves: all.filter((x) => x.san.replace(/[+#]/g, '') === (rok[1] ? 'O-O-O' : 'O-O')), sure: true };
  const m = BIR.exec(s); if (!m) return { moves: [], sure: false };
  const [, w, fr, f, r, p1, p2] = m; const from = fr.toLowerCase(); const to = f.toLowerCase() + r; const role = w ? roleOf(w) : null; const want = roleOf(p1 || p2 || '');
  if (w && !role && !SQ.test(from)) return { moves: [], sure: false };
  const up = (l) => (l.some((x) => x.promotion) ? l.filter((x) => x.promotion === (want || 'q')) : l);
  let hit = up(all.filter((x) => x.to === to && (!from || x.from.includes(from)) && (!role || x.piece === role)));
  if (!hit.length && !w && /^[fb]$/.test(from)) hit = up(all.filter((x) => x.to === to && x.piece === (from === 'f' ? 'q' : 'b'))); // kichik "f" — farzin, "b" — fil
  if (!role && !SQ.test(from) && !/^[fb]$/.test(from)) { const pawn = hit.filter((x) => x.piece === 'p'); return pawn.length ? { moves: pawn, sure: pawn.length === 1 } : { moves: hit, sure: false }; }
  if (hit.length) return { moves: hit, sure: hit.length === 1 };
  // Bunday yurish yo'q: bitta belgi boshqasiga o'xshab ketgan bo'lishi mumkin
  const near = up(all.filter((x) => (!role || x.piece === role) && (!SQ.test(from) || x.from === from) && alike(x.to[0], to[0]) && alike(x.to[1], to[1])));
  return { moves: near.length === 1 ? near : [], sure: false };
};
/** Yozilgan javob: bitta yurish yoki qator ("1. Fe8 Shh7 2. Fh5#") */
const written = (fen, text) => {
  const c = F.load(fen); const one = word(c.moves({ verbose: true }), text);
  if (one.moves.length) return { line: [uci(one.moves[0])], alts: one.moves.slice(1, 4).map((m) => [uci(m)]), sure: one.sure };
  const line = []; let sure = true;
  for (const t of oson(text).match(KOP) || []) {
    const r = word(c.moves({ verbose: true }), t); if (r.moves.length !== 1) break;
    const [m] = r.moves; sure = sure && r.sure; line.push(uci(m)); c.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  return line.length ? { line, alts: [], sure } : null;
};

/** Strelka -> yurish. Uchi yoki dumi qo'shni katakka tushgan bo'lsa ham, yagona mos yurish olinadi */
const arrow = (all, a) => {
  const list = all.filter((m) => !m.promotion || m.promotion === 'q'); const pick = (l) => (new Set(l.map(uci)).size === 1 ? l[0] : null);
  const same = list.find((m) => m.from === a.dan && m.to === a.ga); if (same) return { m: same, sure: true };
  const m = pick(list.filter((x) => x.to === a.ga && far(x.from, a.dan) <= 1)) || pick(list.filter((x) => x.from === a.dan && far(x.to, a.ga) <= 1)) || pick(list.filter((x) => far(x.from, a.dan) <= 1 && far(x.to, a.ga) <= 1));
  if (m) return { m, sure: false };
  const back = list.find((x) => x.from === a.ga && x.to === a.dan); return back ? { m: back, sure: false } : null; // uchi bilan dumi almashib o'qilgan
};
const drawn = (fen, marks) => {
  const c = F.load(fen); const all = c.moves({ verbose: true }); const ar = marks.filter((x) => x.dan && x.ga && x.dan !== x.ga); const got = ar.map((a) => ({ ...arrow(all, a), n: a.raqam })).filter((x) => x.m);
  if (got.length) {
    const nums = got.filter((x) => x.n); const first = nums.length ? [...nums].sort((a, b) => a.n - b.n)[0] : got[0];
    const line = [uci(first.m)]; const rest = got.filter((x) => uci(x.m) !== line[0]);
    // Raqamlangan strelkalar: ikkinchisi raqibning javobi bo'lsa, qatorga qo'shiladi
    if (nums.length && ar.filter((x) => x.raqam).length > 1) { const z = F.load(fen); z.move({ from: first.m.from, to: first.m.to, promotion: first.m.promotion }); for (const a of [...ar].filter((x) => x.raqam && x.raqam > first.n).sort((x, y) => x.raqam - y.raqam)) { const r = arrow(z.moves({ verbose: true }), a); if (!r) break; line.push(uci(r.m)); z.move({ from: r.m.from, to: r.m.to, promotion: r.m.promotion }); } }
    return { line, alts: nums.length ? [] : rest.slice(0, 2).map((x) => [uci(x.m)]), sure: first.sure && (nums.length > 0 || got.length === 1) };
  }
  // Faqat borar katagi belgilangan: unga bitta yurish borsa, o'sha
  const spots = [...new Set(marks.map((x) => x.ga || x.dan).filter(Boolean))]; const to = new Map();
  for (const q of spots) for (const m of all) if (m.to === q && (!m.promotion || m.promotion === 'q')) to.set(uci(m), m);
  const both = [...to.values()].filter((m) => spots.includes(m.from)); const l = both.length ? both : [...to.values()]; // dona ham, katak ham doiraga olingan
  return l.length ? { line: [uci(l[0])], alts: l.slice(1, 4).map((m) => [uci(m)]), sure: both.length === 1 } : null;
};

const clean = (d, flip) => (Array.isArray(d?.chizma) ? d.chizma : []).slice(0, 30).map((x) => {
  const q = (v) => { const s = String(v || '').trim().toLowerCase(); return SQ.test(s) ? (flip ? turn(s) : s) : ''; };
  return { shakl: String(x?.shakl || ''), dan: q(x?.dan), ga: q(x?.ga), raqam: Number(x?.raqam) || 0 };
}).filter((x) => x.dan || x.ga);

/** x — mashq (k, fen, opts, from, last, arrow); fen — yechiladigan pozitsiya. d — AI ko'rgani: {yozilgan, chizma, ishonch} */
const read = (x, fen, d, { flip = false } = {}) => {
  const bosma = [x.last, x.arrow].filter(Boolean).map((u) => u.slice(0, 4));
  const marks = clean(d, flip).filter((a) => !bosma.includes(a.dan + a.ga)); const text = String(d?.yozilgan || '').trim().slice(0, 120); const good = d?.ishonch === undefined || Number(d.ishonch) >= 0.6;
  if (!marks.length && !text) return null;
  if (x.k === 'm' || x.k === 't') {
    let a = null; let b = null; try { a = text ? written(fen, text) : null; } catch (_) { a = null; } try { b = marks.length ? drawn(fen, marks) : null; } catch (_) { b = null; }
    if (a && b) { const same = [b.line[0], ...b.alts.map((l) => l[0])].includes(a.line[0]); return { how: 'yozuv', ...a, alts: same ? a.alts : [...a.alts, b.line, ...b.alts].slice(0, 4), sure: same || (a.sure && good && !b.sure) }; }
    if (a) return { how: 'yozuv', ...a, sure: a.sure && good };
    return b ? { how: 'chizma', ...b, sure: b.sure && good && !text } : null;
  }
  // Katak, kataklar yoki yo'l
  const squares = (t) => String(t).toLowerCase().match(/[a-h][1-8]/g) || [];
  if (x.k === 'c') return text ? { how: 'yozuv', line: [], alts: [], text, sure: good } : null;
  if (x.k === 'p') { const ar = marks.filter((m) => m.dan && m.ga).sort((m, n) => m.raqam - n.raqam); const way = squares(text).length ? squares(text) : ar.length ? ar.map((m) => m.ga) : marks.map((m) => m.ga || m.dan); return way.length ? { how: squares(text).length ? 'yozuv' : 'chizma', line: [], alts: [], text: way.join(' '), sure: good } : null; }
  const got = [...new Set(marks.map((m) => (m.shakl === 'strelka' ? m.ga : m.ga || m.dan)).filter(Boolean))].filter((q) => !(x.star || []).includes(q));
  const t = squares(text).length || /\d/.test(text) ? text : got.join(' ');
  if (!t) return null;
  return { how: t === text ? 'yozuv' : 'chizma', line: [], alts: t === text && got.length ? [got.join(' ')] : [], text: t, sure: good };
};

module.exports = { read, written, drawn, word, turn };
