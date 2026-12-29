const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Chess } = require('chess.js');
const V = require('./video');
const M = require('./metrics');
const S = require('./sound');
const logger = require('../../utils/logger');

/**
 * Butun partiyaning videosi (1080x1440, ovozli MP4): har yurish, baho ustuni, soat, xatolarda belgi va yaxshiroq yurish strelkasi,
 * belgi tushganda qisqa effekt, oxirida tahlil kartasi va natija kuyi. O'yindan keyingi xabarning o'zi shu video bilan boradi.
 * Kadrlar soni kam: faqat o'zgargan kadr yuboriladi va qancha turishi yoziladi (Matroska), shuning uchun silliq va tiniq bo'lsa ham tez tayyor bo'ladi.
 */
const W = 600; const H = 800; // chizish o'lchami
// 1.8 = 1080x1440. Server sust bo'lsa, keyingi videolar o'zi kichikroq qilinadi: xabar kechikmasin
let K = Number(process.env.TAHLIL_CLIP_SCALE) || 1.8; const SLOW_MS = Number(process.env.TAHLIL_CLIP_SLOW_MS) || 30000;
const SQ = 66; const BS = SQ * 8; const BX = 54; const BY = 98; // doska
const F = 1 / 30; // silliq harakat paytidagi kadr
const MAX_S = 55; // uzun partiyada yurishlar tezlashadi
const CARD_S = 5;
const { COL, CLS_COL } = V;
const MARKED = ['brilliant', 'inaccuracy', 'mistake', 'blunder']; const POP = ['brilliant', 'mistake', 'blunder'];

const fmtLeft = (ms) => { if (ms == null) return ''; const s = Math.max(0, ms / 1000); return s < 20 ? s.toFixed(1) : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

// Har yurishga necha soniya: oddiy yurish, xato (to'xtab turadi)
const plan = (plies, notes = false) => {
  const key = (p) => POP.includes(p.cls);
  const n = plies.length; const k = plies.filter(key).length;
  const hold = Math.min(notes ? 2.6 : 1.5, (notes ? 22 : 14) / Math.max(1, k)); // xatolarda qo'shimcha to'xtash (izoh bo'lsa, o'qib ulgursin), hammasi cheklangan
  const each = Math.min(0.7, Math.max(0.2, (MAX_S - 7 - k * hold) / Math.max(1, n)));
  return plies.map((p) => ({ sec: each + (key(p) ? hold : 0), slide: each >= 0.45 ? 6 : each >= 0.3 ? 4 : 3 }));
};
// Kadrlar jadvali va ovoz hodisalari. { i, t: siljish 0..1, e: effekt 0..1 (yo'q bo'lsa null), d: necha soniya }
const timeline = (record, { viewer = 'w', card = false, neutral = false } = {}) => {
  const fr = []; const ev = []; let T = 0; const add = (f) => { fr.push(f); T += f.d; };
  add({ i: -1, t: 1, d: 0.6 });
  plan(record.plies, !!record.notes).forEach(({ sec, slide }, i) => {
    const m = record.plies[i]; for (let k = 1; k <= slide; k++) { const x = k / (slide + 1); add({ i, t: x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, d: F }); }
    ev.push({ t: T, kind: /^O-O/.test(m.san) ? 'castle' : m.san.includes('x') ? 'capture' : 'move' }); if (/[+#]/.test(m.san)) ev.push({ t: T, kind: 'check' }); if (POP.includes(m.cls)) ev.push({ t: T, kind: m.cls });
    let rest = sec - slide * F; if (POP.includes(m.cls)) for (let k = 0; k < 10; k++) { add({ i, t: 1, e: k / 10, d: F }); rest -= F; }
    add({ i, t: 1, d: Math.max(F, rest) });
  });
  const mine = record.result === '1/2-1/2' ? 'draw' : neutral || (record.result === '1-0') === (viewer === 'w') ? 'win' : 'loss'; const over = /^(1-0|0-1|1\/2-1\/2)$/.test(record.result || '');
  const resign = over && record.reason === 'resign'; if (resign) ev.push({ t: T + 0.25, kind: 'resign' }); add({ i: record.plies.length - 1, t: 1, d: 1.2 });
  if (over) ev.push({ t: T, kind: mine });
  if (card) { const c = over && mine === 'win' ? 60 : 0; for (let k = 0; k < c; k++) add({ card: true, c: k / c, d: 1 / 24 }); add({ card: true, d: CARD_S - c / 24 }); } else if (over) add({ i: record.plies.length - 1, t: 1, d: 3.6 });
  return { frames: fr, events: ev, total: T };
};

// Matroska: har kadr o'z vaqti bilan. Ffmpeg bir xil kadrni qayta-qayta siqib o'tirmaydi
const el = (id, data) => { const b = Buffer.isBuffer(data) ? data : Buffer.from(data); const n = Buffer.alloc(8); n.writeBigUInt64BE((1n << 56n) | BigInt(b.length)); return Buffer.concat([Buffer.from(id, 'hex'), n, b]); };
const num = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
const mkvHead = (w, h) => Buffer.concat([
  el('1a45dfa3', Buffer.concat([el('4282', 'matroska'), el('4287', num(4)), el('4285', num(2))])), Buffer.from('1853806701ffffffffffffff', 'hex'),
  el('1549a966', el('2ad7b1', num(1000000))),
  el('1654ae6b', el('ae', Buffer.concat([el('d7', num(1)), el('73c5', num(1)), el('83', num(1)), el('86', 'V_UNCOMPRESSED'), el('e0', Buffer.concat([el('b0', num(w)), el('ba', num(h)), el('2eb524', 'RGBA')]))])))
]);
const mkvFrame = (ms, len) => { // kadr sarlavhasi; piksellar ketidan yuboriladi
  const tc = el('e7', num(ms)); const sb = Buffer.alloc(13); sb[0] = 0xa3; sb.writeBigUInt64BE((1n << 56n) | BigInt(len + 4), 1); sb[9] = 0x81; sb[12] = 0x80;
  const n = Buffer.alloc(8); n.writeBigUInt64BE((1n << 56n) | BigInt(tc.length + sb.length + len)); return Buffer.concat([Buffer.from('1f43b675', 'hex'), n, tc, sb]);
};

const makePainter = async (record, viewer, k = K) => {
  const A = await V.assets(); const { createCanvas, loadImage } = V.canvasLib();
  const PW = Math.round(W * k / 2) * 2; const PH = Math.round(H * k / 2) * 2; const cv = createCanvas(PW, PH); const x = cv.getContext('2d'); x.scale(PW / W, PH / H); const flip = viewer === 'b';
  const text = (t, px, py, font, col, align = 'left') => { x.font = font; x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, px, py); };
  const xy = (s) => { const f = s.charCodeAt(0) - 97; const r = Number(s[1]) - 1; return [BX + (flip ? 7 - f : f) * SQ, BY + (flip ? r : 7 - r) * SQ]; };
  // O'zgarmas qism bir marta chiziladi
  const bg = createCanvas(PW, PH); const b = bg.getContext('2d'); b.scale(PW / W, PH / H);
  const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d2415'); g.addColorStop(0.5, COL.bg); g.addColorStop(1, '#061009'); b.fillStyle = g; b.fillRect(0, 0, W, H);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { b.fillStyle = (r + f) % 2 ? COL.dark : COL.light; b.fillRect(BX + f * SQ, BY + r * SQ, SQ, SQ); }
  b.save(); V.roundRect(b, 20, 20, 30, 30, 8); b.clip(); b.drawImage(A.logo, 20, 20, 30, 30); b.restore();
  b.textBaseline = 'middle'; b.font = '800 20px LivoX'; b.fillStyle = COL.text; b.fillText('LIVO', 58, 36); b.fillStyle = COL.lime; b.fillText('Chess', 58 + b.measureText('LIVO ').width, 36);
  const src = record.source === 'lichess' ? 'Lichess' : record.source === 'chesscom' ? 'Chess.com' : record.source === 'pgn' ? 'Partiya tahlili' : 'LIVO Chess Play';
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
  // Belgi tushgan lahza: kengayuvchi halqa, ajoyib yurishda nur va uchqunlar
  const glow = (m, e) => {
    const [a, c] = xy(m.to).map((v) => v + SQ / 2); const col = CLS_COL[m.cls]; x.save(); x.globalAlpha = 1 - e; x.strokeStyle = col; x.lineWidth = 7 * (1 - e) + 1; x.beginPath(); x.arc(a, c, SQ * (0.45 + e * 1.15), 0, Math.PI * 2); x.stroke();
    if (m.cls === 'brilliant') { x.fillStyle = '#d9fbff'; for (let k = 0; k < 12; k++) { const an = k * Math.PI / 6 + 0.2; const d = SQ * (0.5 + e * (k % 2 ? 1.5 : 1)); x.save(); x.translate(a + Math.cos(an) * d, c + Math.sin(an) * d); x.rotate(an); x.fillRect(-9 * (1 - e) - 2, -1.8, 18 * (1 - e) + 4, 3.6); x.restore(); } }
    x.restore();
  };
  // t: 0..1 siljish; i: yurish raqami (-1: boshlang'ich holat)
  const frame = ({ board, mv, i, t, cp, to = null, e = null, chk = null }) => {
    const boom = e != null && record.plies[i]?.cls === 'blunder'; x.save(); x.drawImage(bg, 0, 0, W, H); if (boom) { x.translate(Math.sin(e * 21) * 5 * (1 - e), Math.cos(e * 17) * 3 * (1 - e)); x.drawImage(bg, 0, 0, W, H); } const m = i >= 0 ? record.plies[i] : null; const mark = m && MARKED.includes(m.cls); const landed = t >= 1;
    if (m) for (const s of [m.from, m.to]) { const [a, c] = xy(s); x.globalAlpha = 0.6; x.fillStyle = landed && mark ? CLS_COL[m.cls] : '#f3f08a'; x.fillRect(a, c, SQ, SQ); x.globalAlpha = 1; }
    // Shoh berilgan: shoh katagi qizil yonadi
    if (chk && landed) { const [a, c] = xy(chk); const q = x.createRadialGradient(a + SQ / 2, c + SQ / 2, 4, a + SQ / 2, c + SQ / 2, SQ * 0.62); q.addColorStop(0, 'rgba(255,40,40,0.95)'); q.addColorStop(1, 'rgba(255,40,40,0)'); x.fillStyle = q; x.fillRect(a, c, SQ, SQ); }
    if (e != null && m) glow(m, e);
    for (const row of board) for (const p of row) if (p && !(mv && !landed && p.square === mv.from)) piece(p, ...xy(p.square));
    if (mv && !landed) { const [a, c] = xy(mv.from); const [d, e] = xy(mv.to); piece({ color: mv.color, type: mv.piece }, a + (d - a) * t, c + (e - c) * t); }
    const bad = landed && m && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls);
    if (bad && m.best && m.best !== m.uci && m.cls !== 'inaccuracy') arrow(m.best.slice(0, 2), m.best.slice(2, 4), COL.lime);
    if (landed && mark) { const [a, c] = xy(m.to); const cx = Math.min(BX + BS - 14, a + SQ - 6); const cy = Math.max(BY + 14, c + 6); const z = e == null ? 1 : e < 0.45 ? 0.3 + 1.35 * (e / 0.45) : 1.65 - 0.65 * ((e - 0.45) / 0.55); x.save(); x.translate(cx, cy); x.scale(z, z); x.beginPath(); x.arc(0, 0, 15, 0, Math.PI * 2); x.fillStyle = CLS_COL[m.cls]; x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 8; x.fill(); x.shadowBlur = 0; x.lineWidth = 2; x.strokeStyle = '#fff'; x.stroke(); text(M.SIGN[m.cls], 0, 1, '800 16px LivoX', '#07110a', 'center'); x.restore(); }
    if (boom) { x.fillStyle = `rgba(239,48,48,${(0.34 * (1 - e)).toFixed(3)})`; x.fillRect(BX, BY, BS, BS); }
    // Baho ustuni
    const wp = (V.wpOf(cp) + (to == null ? 0 : (V.wpOf(to) - V.wpOf(cp)) * t)) / 100; x.fillStyle = '#1b2a20'; x.fillRect(22, BY, 20, BS); x.fillStyle = '#eef3ea'; const hh = BS * wp; x.fillRect(22, flip ? BY : BY + BS - hh, 20, hh);
    if (m && landed) left[m.color] = m.left ?? left[m.color];
    const turn = m ? (landed ? (m.color === 'w' ? 'b' : 'w') : m.color) : 'w'; const [top, bot] = flip ? ['w', 'b'] : ['b', 'w'];
    player(top, 75, turn === top); player(bot, BY + BS + 24, turn === bot);
    // Pastki qator: yurish va izohi
    const y = BY + BS + 78;
    if (m) {
      text(`${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${m.san}${landed ? M.SIGN[m.cls] || '' : ''}`, BX, y, '800 28px LivoX', landed && mark ? CLS_COL[m.cls] : COL.text);
      if (landed && mark) text(M.LABEL[m.cls], BX + BS, y, '700 20px LivoB', CLS_COL[m.cls], 'right');
      if (bad && m.bestSan) { text("Yaxshirog'i: ", BX, y + 38, '700 19px LivoB', COL.muted); text(m.bestSan, BX + x.measureText("Yaxshirog'i: ").width, y + 38, '800 21px LivoX', COL.lime); }
      const note = landed && mark && record.notes?.[i]; if (note) { x.font = '700 17px LivoB'; text(V.fit(x, note, W - BX - 16), BX, y + (bad && m.bestSan ? 66 : 38), '700 17px LivoB', COL.text); }
    }
    x.restore(); x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(0, H - 6, W, 6); x.fillStyle = COL.lime; x.fillRect(0, H - 6, W * ((i + 1) / record.plies.length), 6);
    return cv.data();
  };
  // Natija kartasi, g'alabada ustidan rangli qog'ozchalar yog'iladi
  let cardImg = null; const setCard = async (jpeg) => { cardImg = await loadImage(jpeg); };
  const bits = Array.from({ length: 70 }, (_, k) => { const q = (n) => { const v = Math.sin(k * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); }; return { x: q(1) * W, v: 0.75 + q(2) * 0.75, w: 6 + q(3) * 7, h: 9 + q(4) * 8, a: q(5) * 6, s: 3 + q(6) * 9, d: q(7) * 0.25, c: [COL.lime, '#ffd23f', '#3ad1ff', '#ff6b6b', '#ffffff'][k % 5] }; });
  const picture = (c = null) => {
    x.drawImage(cardImg, 0, 0, W, H);
    if (c != null) for (const o of bits) { const t = Math.max(0, c - o.d); const y = -30 + t * o.v * H * 1.5; if (!t || y > H + 20) continue; x.save(); x.globalAlpha = Math.min(1, (1 - c) * 4); x.translate(o.x + Math.sin(t * o.s + o.a) * 22, y); x.rotate(t * o.s + o.a); x.scale(1, Math.abs(Math.cos(t * o.s * 1.7 + o.a)) * 0.8 + 0.2); x.fillStyle = o.c; x.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); x.restore(); }
    return cv.data();
  };
  return { frame, picture, setCard, PW, PH, thumb: async () => { const c = createCanvas(240, 320); c.getContext('2d').drawImage(cv, 0, 0, 240, 320); return c.encode('jpeg', 82); } };
};

const write = (s, buf) => new Promise((resolve, reject) => {
  if (s.destroyed) return reject(new Error('ffmpeg yopildi'));
  if (s.write(buf)) return resolve();
  const ok = () => { s.off('close', no); resolve(); }; const no = () => { s.off('drain', ok); reject(new Error('ffmpeg yopildi')); };
  s.once('drain', ok); s.once('close', no);
});

/** record: saqlangan tahlil; card: tahlil kartasi (JPEG). Qaytadi: { mp4, thumb, duration, width, height, sound } */
const render = async (full, { viewer = 'w', card = null, plain = false, sound = process.env.TAHLIL_CLIP_SOUND !== 'off', outDir, name = 'clip', timeout = 90000, neutral = false, notes = null, maxScale = Infinity } = {}) => {
  // plain: kunlik limit tugagan, faqat partiyaning o'zi ko'rinadi (belgi, strelka va baho yo'q)
  const record = plain ? { ...full, plies: full.plies.map((p) => ({ ...p, cls: 'good', best: null })), evals: full.evals.map(() => 0) } : notes ? { ...full, notes } : full;
  const bin = V.ffmpegPath(); if (!bin) throw new Error('ffmpeg topilmadi');
  if (!record.plies?.length) throw new Error("yurish yo'q");
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now(); const base = path.join(outDir, name.replace(/[^\w-]/g, '_')); const mp4 = `${base}.mp4`; const wav = `${base}.wav`;
  const P = await makePainter(record, viewer, Math.min(K, maxScale)); if (card) await P.setCard(card);
  const tl = timeline(record, { viewer, card: !!card, neutral });
  if (sound) try { fs.writeFileSync(wav, await S.mix(tl.total, tl.events, bin)); } catch (e) { sound = false; logger.warn(`Partiya videosi ovozsiz: ${e.message}`); }
  // x264: oldinga qarash qisqa, tayanch kadr bitta. Yassi rasmda sifat bir xil, xotira ancha kam
  const ff = spawn(bin, ['-y', '-loglevel', 'error', '-f', 'matroska', '-i', '-', ...(sound ? ['-i', wav, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '112k'] : ['-an']), '-vsync', 'vfr',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', process.env.TAHLIL_X264_PRESET || 'veryfast', '-tune', 'animation', '-crf', '22', '-g', '120', '-x264-params', 'rc-lookahead=8:ref=1:bframes=1:sync-lookahead=0', '-threads', '1', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = ''; ff.stderr.on('data', (d) => { err = (err + d).slice(-500); }); ff.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => { ff.on('error', reject); ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}: ${err.trim()}`)))); }); done.catch(() => {});
  const kill = setTimeout(() => ff.kill('SIGKILL'), timeout);
  try {
    // Pozitsiyalar oldindan: har yurishdan oldingi va keyingi doska
    const chess = new Chess(record.startFen || undefined); const pos = [{ board: chess.board() }];
    for (const p of record.plies) { let mv; try { mv = chess.move(p.san); } catch (_) { break; } let chk = null; if (chess.inCheck()) for (const row of chess.board()) for (const q of row) if (q?.type === 'k' && q.color === chess.turn()) chk = q.square; pos.push({ board: chess.board(), mv, chk }); }
    const cp = (i) => record.evals[i] ?? 20; let T = 0; let last = null;
    const put = async (buf, d) => { await write(ff.stdin, mkvFrame(Math.round(T * 1000), buf.length)); await write(ff.stdin, buf); T += d; last = buf; };
    await write(ff.stdin, mkvHead(P.PW, P.PH));
    for (const f of tl.frames) {
      const q = pos[f.i + 1]; if (!f.card && !q) continue;
      const buf = f.card ? P.picture(f.c ?? null) : f.t < 1 ? P.frame({ board: pos[f.i].board, mv: q.mv, i: f.i, t: f.t, cp: cp(f.i), to: cp(f.i + 1) }) : P.frame({ board: q.board, mv: q.mv || null, i: f.i, t: 1, cp: cp(f.i + 1), e: f.e ?? null, chk: q.chk });
      await put(buf, f.d); await new Promise((r) => setImmediate(r)); // server boshqa ishlarni ham qilsin
    }
    await put(last, 0); ff.stdin.end(); await done;
  } catch (e) { if (Date.now() - t0 >= timeout) K = 1.2; ff.kill('SIGKILL'); fs.unlink(mp4, () => {}); throw e; } finally { clearTimeout(kill); fs.unlink(wav, () => {}); }
  if (Date.now() - t0 > SLOW_MS && K > 1.2) { K = K > 1.5 ? 1.5 : 1.2; logger.info(`Partiya videosi sekin (${Math.round((Date.now() - t0) / 1000)} s): keyingisi ${W * K}x${H * K}`); }
  const thumb = `${base}.jpg`; fs.writeFileSync(thumb, await P.thumb());
  return { mp4, thumb, duration: tl.total, width: P.PW, height: P.PH, sound };
};

module.exports = { render, scale: () => K, plan, timeline, mkvHead, mkvFrame, write, W, H };
