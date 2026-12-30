/**
 * "Xatolarim" izohlari: har bir xato uchun ishora va sababini hisoblash.
 *
 * Nega alohida jarayon: bitta xatoning izohi kichik serverda qariyb bir soniya oladi. Oldin ular ilova har
 * ochilganda serverning o'zida ketma-ket hisoblanardi: 34 ta xatosi bor o'quvchi kirsa, server hammaga
 * 13-29 soniya javob bermay qolardi (28-dekabr, dars paytida). Endi past muhimlikdagi jarayon hisoblaydi,
 * natija xatoning o'zi bilan saqlanadi va qayta hisoblanmaydi.
 */
const { Chess } = require('chess.js');
const X = require('../../public/review/explain');

const uci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const PIECE = { p: 'piyoda', n: 'ot', b: 'fil', r: 'rux', q: 'ferz', k: 'shoh' };
const OWN = { p: 'piyodasi', n: 'oti', b: 'fili', r: 'ruxi', q: 'ferzi', k: 'shohi' };
const hintOf = (it) => {
  const m = new Chess(it.f).move(uci(it.b)); const who = PIECE[m.piece];
  if (m.san.includes('#')) return `Shu yerda mat bor. ${who[0].toUpperCase()}${who.slice(1)} bilan qidiring.`;
  if (m.captured && X.net(Chess, m) >= 1) return `Raqibning bitta donasini foyda bilan olish mumkin. ${who[0].toUpperCase()}${who.slice(1)} yuradi.`;
  if (X.fork(Chess, m)) return `Bitta yurish bilan ikki donaga hujum qiling. ${who[0].toUpperCase()}${who.slice(1)} yuradi.`;
  const t = X.threats(Chess, it.f)[0];
  if (t) return `Avval qarang: ${PIECE[t.piece]}ingiz (${t.sq}) hujum ostida. Belgilangan ${who} yuradi.`;
  // Raqibning tahdidi: hozir uning navbati bo'lsa, qo'sh hujum qila oladimi
  try {
    const p = it.f.split(' '); if (!new Chess(it.f).inCheck()) { p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; const k = new Chess(p.join(' ')).moves({ verbose: true }).find((x) => X.fork(Chess, x));
      if (k) return `Ehtiyot bo'ling: raqib ${OWN[k.piece]} ikki donangizga birdan hujum qilmoqchi. Belgilangan ${who} yuradi.`; }
  } catch (_) { /* tahdid ko'rinmadi */ }
  return `${m.san.includes('+') ? 'Shoh berishdan boshlang' : "Shoshmang, raqib nimani xohlayotganini ko'ring"}. Belgilangan ${who} yuradi.`;
};
const izoh = (it) => {
  const m = new Chess(it.f).move(uci(it.m)); const b = new Chess(it.f).move(uci(it.b));
  const t = X.explain(Chess, { fen: it.f, move: it.m, prev: it.p, kind: 'blunder', best: it.b, pv: it.pv, pvR: it.r, reply: it.r?.[0] || null, before: it.a, after: it.z, opening: '' });
  return { color: m.color, playedSan: m.san, bestSan: b.san, hint: hintOf(it), why: t.text };
};

if (process.argv[2] === 'xato-izoh' && process.send) {
  try { require('os').setPriority(19); } catch (_) { /* ruxsat bo'lmasa odatdagidek */ }
  try { require('fs').writeFileSync('/proc/self/oom_score_adj', '800'); } catch (_) { /* muhim emas */ }
  process.on('disconnect', () => process.exit(0));
  process.on('message', ({ n, it }) => { let r; try { r = { n, ok: izoh(it) }; } catch (e) { r = { n, err: e.message }; } process.send(r); });
} else {
  const { fork } = require('child_process');
  const IDLE = 20000; const SLOW = 60000;
  let p = null; let idle = null; let seq = 0; const wait = new Map(); // n -> { ok, no, t }
  const stop = (e) => { const c = p; p = null; clearTimeout(idle); if (c) c.kill('SIGKILL'); for (const w of wait.values()) { clearTimeout(w.t); w.no(e); } wait.clear(); };
  const start = () => {
    if (p) return p;
    const env = { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV || '', ...(process.env.NODE_PATH ? { NODE_PATH: process.env.NODE_PATH } : {}) }; // kalitlar kerak emas
    const c = p = fork(__filename, ['xato-izoh'], { env, execArgv: ['--max-old-space-size=64'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    c.on('message', (m) => { const w = wait.get(m.n); if (!w) return; wait.delete(m.n); clearTimeout(w.t); if (m.ok) w.ok(m.ok); else w.no(new Error(m.err)); rest(); });
    const gone = (why) => { if (p === c) stop(new Error(`izoh jarayoni yopildi (${why})`)); };
    c.on('error', (e) => gone(e.message)); c.on('exit', (code, sig) => gone(sig || code));
    c.unref(); c.channel?.unref?.(); return c;
  };
  const rest = () => { clearTimeout(idle); if (!wait.size) { idle = setTimeout(() => stop(new Error('dam')), IDLE); idle.unref?.(); } }; // ishsiz jarayon xotirani band qilmasin
  const compute = (it) => new Promise((ok, no) => {
    if (process.env.XATO_IZOH_ISHCHI === 'off') { try { return ok(izoh(it)); } catch (e) { return no(e); } }
    clearTimeout(idle); const n = ++seq;
    const t = setTimeout(() => { if (wait.has(n)) stop(new Error('izoh juda uzoq hisoblandi')); }, SLOW * (wait.size + 1)); t.unref?.();
    wait.set(n, { ok, no, t });
    try { start().send({ n, it: { f: it.f, m: it.m, b: it.b, pv: it.pv, r: it.r, a: it.a, z: it.z, p: it.p } }, (e) => { if (e) stop(e); }); } catch (e) { stop(e); }
  });
  module.exports = { izoh, compute, stop: () => stop(new Error('toxtadi')) };
}
