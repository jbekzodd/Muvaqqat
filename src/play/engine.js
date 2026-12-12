const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const logger = require('../utils/logger');

/**
 * Botlar uchun serverdagi Stockfish 18 (lite, bitta oqim).
 * Fayllar birinchi kerak bo'lganda unpkg'dan vaqtinchalik papkaga yuklanadi va
 * alohida jarayonda ishga tushadi; UCI buyruqlari stdin/stdout orqali.
 * So'rovlar navbat bilan bajariladi — bitta jarayon hamma botlarga yetadi.
 */

const VERSION = '18.0.8';
const SRC = `https://unpkg.com/stockfish@${VERSION}/bin/stockfish-18-lite-single`;
const DIR = path.join(os.tmpdir(), `livo-sf-${VERSION}`);

let proc = null;
let ready = null;     // Promise — dvigatel tayyor
let listener = null;  // joriy so'rovning qatorlarni qabul qiluvchisi
let queue = Promise.resolve();

const download = async (ext) => {
  const file = path.join(DIR, `sf18${ext}`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const r = await fetch(SRC + ext);
  if (!r.ok) throw new Error(`Stockfish yuklanmadi: HTTP ${r.status}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  return file;
};

const send = (cmd) => proc.stdin.write(cmd + '\n');

const start = () => {
  if (ready) return ready;
  ready = (async () => {
    fs.mkdirSync(DIR, { recursive: true });
    await download('.wasm');
    const js = await download('.js');
    proc = spawn(process.execPath, [js], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    proc.stdout.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line && listener) listener(line);
      }
    });
    proc.on('exit', (code) => {
      logger.warn(`Bot dvigateli to'xtadi (${code}) — keyingi so'rovda qayta ishga tushadi`);
      proc = null; ready = null;
      if (listener) listener('bestmove (none)');
    });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Stockfish javob bermadi')), 60000);
      listener = (line) => { if (line === 'readyok') { clearTimeout(t); listener = null; resolve(); } };
      send('uci'); send('setoption name Hash value 16'); send('isready');
    });
    logger.success('♟ Bot dvigateli (Stockfish 18) tayyor');
  })();
  ready.catch((e) => { logger.error(`Bot dvigateli: ${e.message}`); ready = null; });
  return ready;
};

// Kuch: 1320+ — Stockfish'ning o'z Elo cheklovi; undan pasti — Skill Level va sayoz chuqurlik
const strengthCommands = (elo) => {
  if (elo >= 1350) {
    return [`setoption name Skill Level value 20`, 'setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${Math.min(3190, elo)}`];
  }
  const skill = Math.max(0, Math.min(5, Math.round((elo - 700) / 120)));
  return ['setoption name UCI_LimitStrength value false', `setoption name Skill Level value ${skill}`];
};

/**
 * Pozitsiyada yurish tanlaydi. elo — botning kuchi.
 * Qaytaradi: UCI yurish ("e2e4") yoki null.
 */
const bestMove = (fen, elo, budgetMs = 600) => {
  const run = queue.then(async () => {
    await start();
    if (!proc) return null;
    return new Promise((resolve) => {
      const t = setTimeout(() => { send('stop'); }, 9000);
      listener = (line) => {
        if (!line.startsWith('bestmove')) return;
        clearTimeout(t); listener = null;
        const m = line.split(' ')[1];
        resolve(m && m !== '(none)' ? m : null);
      };
      for (const c of strengthCommands(elo)) send(c);
      send('ucinewgame');
      send('position fen ' + fen);
      // Kuchsiz botlar sayoz o'ylaydi, kuchlilari ko'proq
      // Kuchli botlarga soatga qarab ko'proq vaqt: sekin serverda ham o'z darajasida o'ynashi uchun
      const ms = Math.max(300, Math.min(3000, Math.round(budgetMs)));
      send(elo < 1350 ? `go depth ${Math.max(1, Math.round((elo - 600) / 150))} movetime 400` : `go movetime ${ms}`);
    });
  });
  queue = run.catch(() => null);
  return run;
};

module.exports = { bestMove, start };
