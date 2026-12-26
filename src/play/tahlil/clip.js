const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Chess } = require('chess.js');
const V = require('./video');
const M = require('./metrics');

/**
 * Butun partiyaning qisqa animatsiyasi (ovozsiz MP4, Telegram'da GIF kabi o'zi aylanadi): har yurish, baho ustuni, soat,
 * xatolarda belgi va yaxshiroq yurish strelkasi, oxirida tahlil kartasi. O'yindan keyingi xabarning o'zi shu animatsiya bilan boradi.
 * O'lchami kartaga mos (3:4), shuning uchun rasm oxirgi kadr bo'lib turadi.
 */
const W = 600; const H = 800;
const SQ = 66; const BS = SQ * 8; const BX = 54; const BY = 98; // doska
const FPS = Number(process.env.TAHLIL_CLIP_FPS) || 10;
const MAX_S = 55; // uzun partiyada yurishlar tezlashadi
const { COL, CLS_COL } = V;
const MARKED = ['brilliant', 'inaccuracy', 'mistake', 'blunder'];

const fmtLeft = (ms) => { if (ms == null) return ''; const s = Math.max(0, ms / 1000); return s < 20 ? s.toFixed(1) : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

// Har yurishga necha kadr: oddiy yurish, xato (to'xtab turadi)
const plan = (plies, fps = FPS) => {
  const key = (p) => ['mistake', 'blunder', 'brilliant'].includes(p.cls);
  const n = plies.length; const k = plies.filter(key).length;
  const hold = Math.min(1.5, 14 / Math.max(1, k)); // xatolarda qo'shimcha to'xtash, hammasi 14 soniyadan oshmasin
  const each = Math.min(0.7, Math.max(0.2, (MAX_S - 6 - k * hold) / Math.max(1, n)));
  return plies.map((p) => ({ frames: Math.max(2, Math.round((each + (key(p) ? hold : 0)) * fps)), slide: each * fps >= 5 ? 2 : each * fps >= 3 ? 1 : 0 }));
};

const makePainter = async (record, viewer) => {
  const A = await V.assets(); const { createCanvas, loadImage } = V.canvasLib();
  const cv = createCanvas(W, H); const x = cv.getContext('2d'); const flip = viewer === 'b';
  const text = (t, px, py, font, col, align = 'left') => { x.font = font; x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, px, py); };
  const xy = (s) => { const f = s.charCodeAt(0) - 97; const r = Number(s[1]) - 1; return [BX + (flip ? 7 - f : f) * SQ, BY + (flip ? r : 7 - r) * SQ]; };
  // O'zgarmas qism bir marta chiziladi
  const bg = createCanvas(W, H); const b = bg.getContext('2d');
  const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d2415'); g.addColorStop(0.5, COL.bg); g.addColorStop(1, '#061009'); b.fillStyle = g; b.fillRect(0, 0, W, H);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { b.fillStyle = (r + f) % 2 ? COL.dark : COL.light; b.fillRect(BX + f * SQ, BY + r * SQ, SQ, SQ); }
  b.save(); V.roundRect(b, 20, 20, 30, 30, 8); b.clip(); b.drawImage(A.logo, 20, 20, 30, 30); b.restore();
  b.textBaseline = 'middle'; b.font = '800 20px LivoX'; b.fillStyle = COL.text; b.fillText('LIVO', 58, 36); b.fillStyle = COL.lime; b.fillText('Chess', 58 + b.measureText('LIVO ').width, 36);
  const src = record.source === 'lichess' ? 'Lichess' : record.source === 'chesscom' ? 'Chess.com' : 'LIVO Chess Play';
  b.textAlign = 'right'; b.font = '700 16px LivoB'; b.fillStyle = COL.muted; b.fillText([src, record.tc].filter(Boolean).join(' · '), W - 18, 36);
  const piece = (p, px, py) => x.drawImage(A.pieces[p.color + p.type], px, py, SQ, SQ);
  const arrow = (from, to, col) => {
    const [x1, y1] = xy(from).map((v) => v + SQ / 2); const [x2, y2] = xy(to).map((v) => v + SQ / 2); const an = Math.atan2(y2 - y1, x2 - x1); const hd = SQ * 0.4;
    x.save(); x.globalAlpha = 0.88; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = SQ * 0.15; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2 - Math.cos(an) * hd * 0.8, y2 - Math.sin(an) * hd * 0.8); x.stroke();
    x.beginPath(); x.moveTo(x2, y2); for (const d of [-0.5, 0.5]) x.lineTo(x2 - hd * Math.cos(an + d), y2 - hd * Math.sin(an + d)); x.closePath(); x.fill(); x.restore();
  };
  const left = { w: record.clock?.base != null ? record.clock.base * 1000 : null, b: record.clock?.base != null ? record.clock.base * 1000 : null };
  const hasClock = record.plies.some((p) => p.left != null);
  const player = (c, y, turn) => {
    const p = record.names[c] || {}; x.beginPath(); x.arc(BX + 11, y, 9, 0, Math.PI * 2); x.fillStyle = c === 'w' ? '#f4f4f0' : '#111513'; x.fill(); x.lineWidth = 2; x.strokeStyle = COL.muted; x.stroke();
    x.font = '800 20px LivoX'; const nm = V.fit(x, V.cleanName(p.name), 300); text(nm, BX + 30, y, '800 20px LivoX', COL.text);
    const w = x.measureText(nm).width; if (p.rating) text(String(p.rating), BX + 38 + w, y + 1, '700 16px LivoB', COL.muted);
    if (hasClock) { V.roundRect(x, BX + BS - 84, y - 16, 84, 32, 8); x.fillStyle = turn ? COL.green : 'rgba(255,255,255,0.08)'; x.fill(); text(fmtLeft(left[c]), BX + BS - 42, y + 1, '800 18px LivoX', '#fff', 'center'); }
  };
  // t: 0..1 siljish; i: yurish raqami (-1: boshlang'ich holat)
  const frame = ({ board, mv, i, t, cp }) => {
    x.drawImage(bg, 0, 0); const m = i >= 0 ? record.plies[i] : null; const mark = m && MARKED.includes(m.cls); const landed = t >= 1;
    if (m) for (const s of [m.from, m.to]) { const [a, c] = xy(s); x.globalAlpha = 0.6; x.fillStyle = landed && mark ? CLS_COL[m.cls] : '#f3f08a'; x.fillRect(a, c, SQ, SQ); x.globalAlpha = 1; }
    for (const row of board) for (const p of row) if (p && !(mv && !landed && p.square === mv.from)) piece(p, ...xy(p.square));
    if (mv && !landed) { const [a, c] = xy(mv.from); const [d, e] = xy(mv.to); piece({ color: mv.color, type: mv.piece }, a + (d - a) * t, c + (e - c) * t); }
    const bad = landed && m && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls);
    if (bad && m.best && m.best !== m.uci && m.cls !== 'inaccuracy') arrow(m.best.slice(0, 2), m.best.slice(2, 4), COL.lime);
    if (landed && mark) { const [a, c] = xy(m.to); const cx = Math.min(BX + BS - 14, a + SQ - 6); const cy = Math.max(BY + 14, c + 6); x.beginPath(); x.arc(cx, cy, 15, 0, Math.PI * 2); x.fillStyle = CLS_COL[m.cls]; x.fill(); text(M.SIGN[m.cls], cx, cy + 1, '800 16px LivoX', '#07110a', 'center'); }
    // Baho ustuni
    const wp = V.wpOf(cp) / 100; x.fillStyle = '#1b2a20'; x.fillRect(22, BY, 20, BS); x.fillStyle = '#eef3ea'; const hh = BS * wp; x.fillRect(22, flip ? BY : BY + BS - hh, 20, hh);
    if (m && landed) left[m.color] = m.left ?? left[m.color];
    const turn = m ? (landed ? (m.color === 'w' ? 'b' : 'w') : m.color) : 'w'; const [top, bot] = flip ? ['w', 'b'] : ['b', 'w'];
    player(top, 75, turn === top); player(bot, BY + BS + 24, turn === bot);
    // Pastki qator: yurish va izohi
    const y = BY + BS + 78;
    if (m) {
      text(`${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${m.san}${landed ? M.SIGN[m.cls] || '' : ''}`, BX, y, '800 28px LivoX', landed && mark ? CLS_COL[m.cls] : COL.text);
      if (landed && mark) text(M.LABEL[m.cls], BX + BS, y, '700 20px LivoB', CLS_COL[m.cls], 'right');
      if (bad && m.bestSan) { text("Yaxshirog'i: ", BX, y + 38, '700 19px LivoB', COL.muted); text(m.bestSan, BX + x.measureText("Yaxshirog'i: ").width, y + 38, '800 21px LivoX', COL.lime); }
    }
    x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(0, H - 6, W, 6); x.fillStyle = COL.lime; x.fillRect(0, H - 6, W * ((i + 1) / record.plies.length), 6);
    return cv.data();
  };
  const picture = async (jpeg) => { x.drawImage(await loadImage(jpeg), 0, 0, W, H); return cv.data(); };
  return { frame, picture, still: () => cv.encode('jpeg', 85) };
};

const write = (s, buf) => new Promise((resolve, reject) => {
  if (s.destroyed) return reject(new Error('ffmpeg yopildi'));
  if (s.write(buf)) return resolve();
  const ok = () => { s.off('close', no); resolve(); }; const no = () => { s.off('drain', ok); reject(new Error('ffmpeg yopildi')); };
  s.once('drain', ok); s.once('close', no);
});

/** record: saqlangan tahlil; card: tahlil kartasi (JPEG). Qaytadi: { mp4, thumb, duration, width, height } */
const render = async (full, { viewer = 'w', card = null, plain = false, outDir, name = 'clip', timeout = 90000 } = {}) => {
  // plain: kunlik limit tugagan, faqat partiyaning o'zi ko'rinadi (belgi, strelka va baho yo'q)
  const record = plain ? { ...full, plies: full.plies.map((p) => ({ ...p, cls: 'good', best: null })), evals: full.evals.map(() => 0) } : full;
  const bin = V.ffmpegPath(); if (!bin) throw new Error('ffmpeg topilmadi');
  if (!record.plies?.length) throw new Error("yurish yo'q");
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, name.replace(/[^\w-]/g, '_')); const mp4 = `${base}.mp4`;
  const P = await makePainter(record, viewer); const steps = plan(record.plies);
  const ff = spawn(bin, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-an',
    '-c:v', 'libx264', '-preset', process.env.TAHLIL_X264_PRESET || 'veryfast', '-tune', 'stillimage', '-crf', '26', '-pix_fmt', 'yuv420p', '-threads', '1', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; ff.stderr.on('data', (d) => { err = (err + d).slice(-500); }); ff.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => { ff.on('error', reject); ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}: ${err.trim()}`)))); }); done.catch(() => {});
  const kill = setTimeout(() => ff.kill('SIGKILL'), timeout);
  let n = 0;
  try {
    const put = async (buf, times) => { for (let k = 0; k < times; k++) { await write(ff.stdin, buf); n += 1; } };
    const chess = new Chess(record.startFen || undefined);
    await put(P.frame({ board: chess.board(), mv: null, i: -1, t: 1, cp: record.evals[0] ?? 20 }), Math.round(FPS * 0.6));
    for (let i = 0; i < record.plies.length; i++) {
      const before = chess.board(); let mv; try { mv = chess.move(record.plies[i].san); } catch (_) { break; }
      const { frames, slide } = steps[i];
      for (let k = 1; k <= slide; k++) await put(P.frame({ board: before, mv, i, t: k / (slide + 1), cp: record.evals[i] ?? 20 }), 1);
      await put(P.frame({ board: chess.board(), mv, i, t: 1, cp: record.evals[i + 1] ?? 20 }), frames - slide);
      await new Promise((r) => setImmediate(r)); // server boshqa ishlarni ham qilsin
    }
    await put(P.frame({ board: chess.board(), mv: null, i: record.plies.length - 1, t: 1, cp: record.evals[record.plies.length] ?? 20 }), Math.round(FPS * 1.2));
    if (card) await put(await P.picture(card), Math.round(FPS * 4));
    ff.stdin.end(); await done;
  } catch (e) { ff.kill('SIGKILL'); fs.unlink(mp4, () => {}); throw e; } finally { clearTimeout(kill); }
  const thumb = `${base}.jpg`; fs.writeFileSync(thumb, await V.canvasLib().loadImage(await P.still()).then((im) => { const c = V.canvasLib().createCanvas(240, 320); c.getContext('2d').drawImage(im, 0, 0, 240, 320); return c.encode('jpeg', 80); }));
  return { mp4, thumb, duration: n / FPS, width: W, height: H };
};

module.exports = { render, plan, W, H, FPS };
