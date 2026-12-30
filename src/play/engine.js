const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const logger = require('../utils/logger');
const { createPool, PRI } = require('./enginePool');

/**
 * Botlar va partiya tahlili uchun serverdagi Stockfish 19 (lite, bitta oqim).
 * Fayllar birinchi kerak bo'lganda unpkg'dan vaqtinchalik papkaga yuklanadi va
 * alohida jarayonda ishga tushadi; UCI buyruqlari stdin/stdout orqali.
 * 19 yuklanmasa yoki ishga tushmasa — avvalgi 18 bilan ishlayveradi (botlar to'xtab qolmasin).
 * Bir vaqtda nechta Stockfish ishlashi — STOCKFISH_COUNT; navbat va muhimlik — enginePool.js.
 */

const ENGINES = [{ major: 19, version: '19.0.2' }, { major: 18, version: '18.0.8' }];
const srcOf = (e) => `https://unpkg.com/stockfish@${e.version}/bin/stockfish-${e.major}-lite-single`;
const dirOf = (e) => path.join(os.tmpdir(), `livo-sf-${e.version}`);
let current = null; // hozir ishlayotgan dvigatel ({ major, version })

// Nechta Stockfish birdan ishlasin. Render → Environment → STOCKFISH_COUNT (1-8); server kuchayganda shu raqam oshiriladi.
const COUNT = Math.max(1, Math.min(8, Math.floor(Number(process.env.STOCKFISH_COUNT)) || 1));
// Bitta dvigatel band qiladigan xotira (o'lchangan) va serverning o'ziga qoldiriladigan zaxira, MB
const ENGINE_MB = Number(process.env.STOCKFISH_MB) || 95;
const SPARE_MB = 60;

const files = new Map(); // fayl nomi -> Promise: bir nechta dvigatel birdan ochilsa ham bir marta yuklanadi
const fetchFile = async (e, ext) => {
  const file = path.join(dirOf(e), `sf${e.major}${ext}`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const r = await fetch(srcOf(e) + ext, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`Stockfish ${e.major} yuklanmadi: HTTP ${r.status}`);
  // Yarim yozilgan fayl qolib ketmasin: avval vaqtinchalik nom, keyin almashtirish
  fs.writeFileSync(file + '.tmp', Buffer.from(await r.arrayBuffer()));
  fs.renameSync(file + '.tmp', file);
  return file;
};
const download = (e, ext) => {
  const k = e.version + ext;
  if (!files.has(k)) files.set(k, fetchFile(e, ext).finally(() => files.delete(k)));
  return files.get(k);
};

const launchOne = async (e, onLine, onExit) => {
  fs.mkdirSync(dirOf(e), { recursive: true });
  await download(e, '.wasm');
  const js = await download(e, '.js');
  const me = spawn(process.execPath, [js], { stdio: ['pipe', 'pipe', 'ignore'] });
  me.stdin.on('error', () => {}); // jarayon o'chgan paytda yozilsa server yiqilmasin
  const send = (cmd) => me.stdin.write(cmd + '\n');
  const kill = () => me.kill('SIGKILL');
  let booting = null; let buf = '';
  me.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      if (booting) { if (line === 'readyok') booting(); } else onLine(line);
    }
  });
  const gone = (why) => { if (booting) booting(new Error(`Stockfish ${e.major} ishga tushmadi (${why})`)); else onExit(why); };
  me.on('error', (err) => gone(err.message));
  me.on('exit', (code) => gone(code));
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => booting(new Error(`Stockfish ${e.major} javob bermadi`)), 60000);
      booting = (err) => { clearTimeout(t); booting = null; if (err) reject(err); else resolve(); };
      send('uci'); send('setoption name Hash value 16'); send('isready');
    });
  } catch (err) { kill(); throw err; }
  return { send, kill };
};

// 19 yuklanmasa yoki ishga tushmasa — avvalgi 18
const launch = async (onLine, onExit) => {
  let err;
  for (const e of ENGINES) {
    try {
      const h = await launchOne(e, onLine, onExit);
      current = e;
      logger.success(`♟ Stockfish ${e.major} tayyor (${pool.stats().live + 1}/${COUNT})`);
      return h;
    } catch (x) { err = x; logger.warn(`Bot dvigateli: ${x.message}`); }
  }
  throw err;
};

// Xotira yetmasa yangi dvigatel ochilmaydi: butun server o'chib qolgandan ko'ra navbat uzunroq bo'lgani yaxshi
// Chegara: sozlama → tizim aytgani → Render'ning kichik tariflari (512 MB). 0: chegara yo'q
const memoryMax = (limit = process.constrainedMemory?.() || 0) => Number(process.env.SERVER_MEMORY_MB) || (limit > 0 && limit <= os.totalmem() ? limit / 1048576 : 0) || (process.env.RENDER ? 512 : 0);
const small = () => { const m = memoryMax(); return m > 0 && m <= 800; };
const fits = (engines, rss = process.memoryUsage().rss, limit = process.constrainedMemory?.() || 0) => {
  const max = memoryMax(limit);
  if (!max) return true;
  return rss / 1048576 + (engines + 1) * ENGINE_MB + SPARE_MB <= max;
};

// Video tayyorlanayotganda (ffmpeg ko'p xotira oladi) qo'shimcha dvigatellar yopiq turadi
let tight = false;
// Kichik serverda oxirgi bo'sh dvigatel ham yopiladi, video tugagach darrov qaytadan ochib qo'yiladi
const setTight = (v) => { const was = tight; tight = !!v; if (tight) pool.trim(small()); else if (was && small()) Promise.resolve(pool.start()).catch(() => {}); };

const pool = createPool({ size: COUNT, launch, idleMs: 60000, canGrow: (n) => !tight && fits(n), log: logger });
const start = () => pool.start();

// ---------------- Botning kuchi ----------------
// 2200+ botlar: Stockfish'ning o'z Elo cheklovi.
// Undan pastdagilar odamga o'xshab o'ynaydi: dvigatel eng yaxshi 8 yurishni baholaydi,
// bot esa darajasiga qarab ba'zan yomonroq yurishni tanlaydi, ba'zan esa qo'pol xato qiladi.
// Shunda 1100 li bot 1100 li o'quvchidek, 1500 li bot 1500 li o'yinchidek bir xil maromda o'ynaydi.
const { Chess } = require('chess.js');
const HUMAN_MAX = 2100;
// [elo, "harorat" (santipeshka), qo'pol xato ehtimoli har yurishda]
const CURVE = [[600, 320, 0.16], [800, 260, 0.12], [1000, 200, 0.085], [1200, 150, 0.06], [1400, 110, 0.04],
  [1600, 80, 0.025], [1800, 55, 0.015], [2000, 35, 0.008], [2100, 28, 0.005]];
const curve = (elo) => {
  const e = Math.max(CURVE[0][0], Math.min(CURVE[CURVE.length - 1][0], elo));
  for (let i = 1; i < CURVE.length; i++) {
    const [e1, t1, b1] = CURVE[i]; const [e0, t0, b0] = CURVE[i - 1];
    if (e <= e1) { const k = (e - e0) / (e1 - e0); return { temp: t0 + k * (t1 - t0), blunder: b0 + k * (b1 - b0) }; }
  }
  return { temp: CURVE[CURVE.length - 1][1], blunder: CURVE[CURVE.length - 1][2] };
};
const depthFor = (elo) => (elo < 1000 ? 6 : elo < 1500 ? 8 : 10);
// Ega so'rovi (13-dekabr): botlar juda ko'p yutyapti. Odamga o'xshash botlar
// nomidagi reytingdan taxminan EASE ochko pastroq o'ynaydi.
const EASE = Number(process.env.BOT_EASE ?? 250) || 0;
// Bot ancha ustun bo'lsa (+3 piyoda va undan ko'p), bo'shashadi: odamga qaytib olish imkoni qoladi.
const RELAX_FROM = 300;

// Baholangan yurishlardan darajaga mos tanlash (sof funksiya — test qilinadi)
const choose = (cands, elo, legal, rnd = Math.random) => {
  if (!cands.length) return legal[0] || null;
  let { temp, blunder } = curve(elo - EASE);
  if (cands[0].cp >= RELAX_FROM && cands[0].cp < 9000) { temp *= 1.6; blunder *= 1.5; }
  const best = cands[0].cp;
  // Xato: odamga o'xshab "ishonarli" xato yurish — dvigatel ko'rgan yurishlardan, eng yaxshisidan
  // 80–450 santipeshka yomonrog'i. Mutlaqo tasodifiy (bema'ni) yurish endi yo'q. Mat qo'yayotganda xato qilmaydi.
  if (cands.length > 1 && rnd() < blunder && best < 9000) {
    const pool = cands.slice(1).filter((c) => best - c.cp >= 80 && best - c.cp <= 450);
    if (pool.length) return pool[Math.floor(rnd() * pool.length)].move;
  }
  const w = cands.map((c) => Math.exp(-Math.max(0, best - c.cp) / temp));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) return cands[i].move; }
  return cands[0].move;
};

const scoreOf = (line) => {
  const m = / score (cp|mate) (-?\d+)/.exec(line);
  if (!m) return null;
  const v = Number(m[2]);
  return m[1] === 'cp' ? v : (v > 0 ? 10000 - v : -10000 - v);
};

/**
 * Pozitsiyada yurish tanlaydi. elo — botning kuchi.
 * O'ylash vaqti soatga bog'liq emas: har bot doim bir xil kuchda o'ynaydi.
 * skill berilsa (1-20): elo emas, Stockfish'ning o'z darajasi ishlaydi.
 * Qaytaradi: UCI yurish ("e2e4") yoki null.
 */
const bestMove = (fen, elo, { skill = null } = {}) => {
  const human = skill == null && elo < HUMAN_MAX;
  let legal = [];
  if (human) {
    try { legal = new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')); } catch (_) {}
  }
  return pool.run({
    pri: PRI.LIVE,
    softMs: 5000,
    begin: () => {
      const lines = new Map(); // multipv -> { depth, cp, move }
      return (line) => {
        if (human && line.startsWith('info ') && line.includes(' multipv ') && line.includes(' pv ')) {
          const k = Number(/ multipv (\d+)/.exec(line)[1]);
          const d = Number(/ depth (\d+)/.exec(line)?.[1] || 0);
          const cp = scoreOf(line);
          const move = line.split(' pv ')[1].split(' ')[0];
          if (cp != null && move) lines.set(k, { depth: d, cp, move });
          return undefined;
        }
        if (!line.startsWith('bestmove')) return undefined;
        const bm = line.split(' ')[1];
        if (!human) return bm && bm !== '(none)' ? bm : null;
        const cands = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v).sort((a, b) => b.cp - a.cp);
        return choose(cands, elo, legal) || (bm && bm !== '(none)' ? bm : null);
      };
    },
    commands: () => [
      ...(human ? [
        'setoption name UCI_LimitStrength value false',
        'setoption name Skill Level value 20',
        `setoption name MultiPV value ${Math.min(8, Math.max(1, legal.length))}`
      ] : skill != null ? [ // Stockfish'ning o'z darajasi (Skill Level 1-20)
        'setoption name UCI_LimitStrength value false',
        'setoption name MultiPV value 1',
        `setoption name Skill Level value ${skill}`
      ] : [
        'setoption name MultiPV value 1',
        'setoption name Skill Level value 20',
        'setoption name UCI_LimitStrength value true',
        `setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, elo - EASE))}`
      ]),
      'ucinewgame',
      'position fen ' + fen,
      human ? `go depth ${depthFor(elo - EASE)} movetime 700` : 'go movetime 900'
    ]
  });
};

/**
 * Pozitsiyani to'liq kuchda baholaydi (AI tekshiruvi uchun).
 * Qaytaradi: { move: UCI, score } — score navbatdagi tomon nuqtai nazaridan
 * (santipeshka; mat bo'lsa ±10000 atrofida), yoki null.
 * fresh: false — bitta partiyaning ketma-ket pozitsiyalari: oldingi hisob xotirada qoladi (tezroq va aniqroq).
 * key — partiya belgisi: uning pozitsiyalari imkon bo'lsa bitta dvigatelga boradi.
 * low: true — fondagi partiya tahlili: jonli o'yin va javob kutayotgan o'quvchidan keyin turadi.
 */
const analyse = (fen, { movetime = 1200, depth = null, fresh = true, key = null, low = false } = {}) => pool.run({
  pri: low ? PRI.LOW : PRI.ASK,
  key,
  softMs: movetime + 4000,
  begin: () => {
    let score = null; let pv = null;
    return (line) => {
      if (line.startsWith('info ') && line.includes(' score ') && !line.includes(' multipv 2')) {
        const s = scoreOf(line);
        if (s != null) { score = s; const v = line.split(' pv ')[1]; if (v) pv = v.trim().split(/\s+/).slice(0, 7); }
        return undefined;
      }
      if (!line.startsWith('bestmove')) return undefined;
      const bm = line.split(' ')[1];
      return { move: bm && bm !== '(none)' ? bm : null, score, pv: pv && pv[0] === bm ? pv : null };
    };
  },
  commands: ({ fresh: other }) => [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 20',
    'setoption name MultiPV value 1',
    ...(fresh || other ? ['ucinewgame'] : []),
    'position fen ' + fen,
    // depth berilsa — qaysi chegara oldin yetsa, o'sha to'xtatadi (o'yin tahlili uchun)
    depth ? `go depth ${depth} movetime ${movetime}` : `go movetime ${movetime}`
  ]
});

module.exports = { bestMove, analyse, start, fits, small, setTight, COUNT, LOW_MAX: pool.lowMax, stats: pool.stats, choose, curve, EASE, ENGINES, srcOf, dirOf, version: () => current?.major || null };
