const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Chess } = require('chess.js');
const TL = require('./timeline');
const { synth } = require('./audio');
const { LABEL, SIGN } = require('./metrics');

/**
 * Partiya videosi: vertikal 9:16 (Reels/TikTok uchun), LIVO ranglari va belgisi.
 * Kadrlar @napi-rs/canvas bilan chiziladi, MP4 — ffmpeg (libx264) orqali.
 * ffmpeg bo'lmasa yoki xato bersa — GIF (kichikroq) qaytariladi.
 */

let C = null; // @napi-rs/canvas (kerak bo'lganda yuklanadi)
const canvasLib = () => {
  if (C) return C;
  C = require('@napi-rs/canvas');
  const fd = path.join(__dirname, 'assets', 'fonts');
  for (const f of fs.readdirSync(fd).filter((x) => x.endsWith('.woff2'))) {
    C.GlobalFonts.registerFromPath(path.join(fd, f), /800/.test(f) ? 'LivoX' : 'LivoB');
  }
  return C;
};

const ffmpegPath = () => {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { return require('@ffmpeg-installer/ffmpeg').path; } catch (_) { return null; }
};

// ---------------- Ranglar ----------------
const COL = {
  bg: '#07110a', bg2: '#0c1d12', surface: '#0e1a12', line: '#213426', text: '#eef3ef', muted: '#8fa596',
  green: '#12a52a', lime: '#5bea3a', gold: '#f5b301', light: '#e4eedb', dark: '#4a8a58',
  hiLight: '#f3f08a', hiDark: '#b8c95a'
};
const CLS_COL = {
  brilliant: '#22d3ee', best: '#5bea3a', good: '#9ccc65', book: '#c8a27a',
  inaccuracy: '#f5b301', mistake: '#f08a24', blunder: '#ef4444'
};
const CLS_ICON = { brilliant: '!!', best: '★', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', blunder: '??' };

const W = 720; const H = 1280;
const SQ = 80; const BOARD = SQ * 8; // 640
const BX = 56; const BY = 288;

// Ism: faqat lotin/kirill harflari va oddiy belgilar (shriftda bor), uzun bo'lsa qisqartiriladi
const cleanName = (s, max = 22) => {
  const t = String(s || "O'yinchi").replace(/[^\p{Script=Latin}\p{Script=Cyrillic}0-9 .,'’ʻ_-]/gu, '').replace(/\s+/g, ' ').trim() || "O'yinchi";
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
};

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wpOf = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamp(cp, -1500, 1500))) - 1);

// Matn kenglikka sig'masa, oxiri "…" bilan qisqartiriladi
const fit = (ctx, text, max) => {
  let t = String(text || '');
  if (ctx.measureText(t).width <= max) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t.trimEnd() + '…';
};

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
};

// ---------------- Tayyorlov: rasm va pozitsiyalar ----------------
const assets = async () => {
  const { loadImage } = canvasLib();
  const pieces = {};
  for (const c of ['w', 'b']) for (const t of ['p', 'n', 'b', 'r', 'q', 'k']) {
    const svg = fs.readFileSync(path.join(__dirname, 'assets', 'pieces', `${c}${t}.svg`), 'utf8')
      .replace(/width="45" height="45"/, `width="${SQ * 2}" height="${SQ * 2}" viewBox="0 0 45 45"`);
    pieces[c + t] = await loadImage(Buffer.from(svg));
  }
  const logo = await loadImage(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'public', 'brand', 'logo-play.png')));
  return { pieces, logo };
};

// Har yarim yurishdan oldingi doska va yurish tafsiloti
const positions = (startFen, plies) => {
  const chess = new Chess(startFen || undefined);
  const out = [];
  for (const p of plies) {
    const board = chess.board();
    let mv = null;
    try { mv = chess.move(p.san); } catch (_) { break; }
    out.push({ board, mv });
  }
  return { list: out, final: chess.board() };
};

// ---------------- Chizuvchi ----------------
class Painter {
  constructor(spec, A) {
    const { createCanvas } = canvasLib();
    this.s = spec; this.A = A;
    this.cv = createCanvas(W, H); this.ctx = this.cv.getContext('2d');
    this.flip = !!spec.flip;
    this.pos = positions(spec.startFen, spec.plies);
    this.base = this.makeBase();
  }

  sqXY(sq) {
    const f = sq.charCodeAt(0) - 97; const r = Number(sq[1]) - 1;
    return [BX + (this.flip ? 7 - f : f) * SQ, BY + (this.flip ? r : 7 - r) * SQ];
  }

  // O'zgarmas qatlam: fon, sarlavha, doska ramkasi va kataklar
  makeBase() {
    const { createCanvas } = canvasLib();
    const cv = createCanvas(W, H); const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1f12'); g.addColorStop(0.5, COL.bg); g.addColorStop(1, '#061009');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // Yengil nur (doska ortida)
    const rg = x.createRadialGradient(W / 2, BY + BOARD / 2, 60, W / 2, BY + BOARD / 2, 520);
    rg.addColorStop(0, 'rgba(91,234,58,0.16)'); rg.addColorStop(1, 'rgba(91,234,58,0)');
    x.fillStyle = rg; x.fillRect(0, 0, W, H);
    // Sarlavha: logo + LIVO Chess
    x.save(); roundRect(x, 40, 40, 72, 72, 18); x.clip(); x.drawImage(this.A.logo, 40, 40, 72, 72); x.restore();
    x.fillStyle = COL.text; x.font = '800 40px LivoX'; x.textBaseline = 'middle';
    x.fillText('LIVO', 128, 66);
    x.fillStyle = COL.lime; x.fillText('Chess', 128 + x.measureText('LIVO ').width, 66);
    x.fillStyle = COL.muted; x.font = '700 20px LivoB';
    x.fillText('Partiya tahlili', 130, 98);
    const tc = this.s.timeControl ? `⏱ ${this.s.timeControl}` : '';
    if (tc) {
      x.font = '700 22px LivoB'; const tw = x.measureText(tc).width + 28;
      roundRect(x, W - 40 - tw, 50, tw, 40, 20); x.fillStyle = 'rgba(255,255,255,0.07)'; x.fill();
      x.fillStyle = COL.text; x.fillText(tc, W - 40 - tw + 14, 71);
    }
    // Doska ramkasi
    roundRect(x, BX - 14, BY - 14, BOARD + 28, BOARD + 46, 22);
    x.fillStyle = '#0f2617'; x.fill();
    x.lineWidth = 2; x.strokeStyle = 'rgba(91,234,58,0.45)'; x.stroke();
    // Ramkaning pastki qismida LIVO belgisi
    x.fillStyle = 'rgba(238,243,239,0.55)'; x.font = '800 13px LivoX'; x.textAlign = 'center';
    x.fillText('L I V O   C H E S S   ·   T E L E G R A M', W / 2, BY + BOARD + 17);
    x.textAlign = 'left';
    // Kataklar
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      x.fillStyle = (r + f) % 2 ? COL.dark : COL.light;
      x.fillRect(BX + f * SQ, BY + r * SQ, SQ, SQ);
    }
    // Bitta katakda xira LIVO oti (e5)
    const [ex, ey] = this.sqXY('e5');
    x.save(); x.globalAlpha = 0.13; x.drawImage(this.A.logo, ex + 12, ey + 12, SQ - 24, SQ - 24); x.restore();
    // Koordinatalar
    x.font = '700 13px LivoB';
    for (let i = 0; i < 8; i++) {
      const file = String.fromCharCode(97 + (this.flip ? 7 - i : i));
      const rank = String(this.flip ? i + 1 : 8 - i);
      x.fillStyle = i % 2 ? COL.light : COL.dark; x.fillText(file, BX + i * SQ + SQ - 12, BY + BOARD - 8);
      x.fillStyle = i % 2 ? COL.dark : COL.light; x.fillText(rank, BX + 4, BY + i * SQ + 12);
    }
    return cv;
  }

  playerCard(x, y, p, color, opts = {}) {
    const ctx = this.ctx;
    roundRect(ctx, BX - 14, y, BOARD + 28, 74, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
    // Rang belgisi
    ctx.beginPath(); ctx.arc(BX + 26, y + 37, 22, 0, Math.PI * 2);
    ctx.fillStyle = color === 'w' ? '#f4f4f0' : '#1c1f1d'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(91,234,58,0.6)'; ctx.stroke();
    ctx.fillStyle = color === 'w' ? '#1c1f1d' : '#f4f4f0'; ctx.font = '800 20px LivoX'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(cleanName(p.name).slice(0, 1).toUpperCase(), BX + 26, y + 38);
    ctx.textAlign = 'left';
    ctx.fillStyle = COL.text; ctx.font = '800 26px LivoX';
    const name = cleanName(p.name);
    ctx.fillText(fit(ctx, name, BOARD - 80), BX + 60, y + 28);
    ctx.fillStyle = COL.muted; ctx.font = '700 19px LivoB';
    let sub = p.rating ? `${p.rating}` : '';
    if (p.bot) sub += sub ? ' · bot' : 'bot';
    ctx.fillText(sub, BX + 60, y + 54);
    if (opts.delta != null && opts.showDelta) {
      const d = opts.delta; const t = `${d > 0 ? '+' : ''}${d}`;
      const sw = ctx.measureText(sub + '  ').width;
      ctx.fillStyle = d > 0 ? COL.lime : d < 0 ? '#ef8080' : COL.muted; ctx.fillText(t, BX + 60 + sw, y + 54);
    }
    // Aniqlik (oxirida sanab chiqadi)
    if (opts.acc != null) {
      const v = opts.acc * (opts.accT ?? 1);
      const tx = `${v.toFixed(1)}%`;
      ctx.font = '800 28px LivoX'; const tw = ctx.measureText(tx).width;
      roundRect(ctx, BX + BOARD - tw - 30, y + 14, tw + 30, 46, 14);
      ctx.fillStyle = 'rgba(91,234,58,0.16)'; ctx.fill();
      ctx.fillStyle = COL.lime; ctx.fillText(tx, BX + BOARD - tw - 15, y + 38);
      ctx.fillStyle = COL.muted; ctx.font = '700 13px LivoB'; ctx.textAlign = 'right';
      ctx.fillText('aniqlik', BX + BOARD - tw - 40, y + 38); ctx.textAlign = 'left';
    }
    ctx.textBaseline = 'alphabetic';
  }

  drawPieces(board, skip = new Set()) {
    const ctx = this.ctx;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = board[r][f]; if (!p) continue;
      const sq = String.fromCharCode(97 + f) + (8 - r);
      if (skip.has(sq)) continue;
      const [x, y] = this.sqXY(sq);
      ctx.drawImage(this.A.pieces[p.color + p.type], x, y, SQ, SQ);
    }
  }

  highlight(sq, col) {
    const [x, y] = this.sqXY(sq);
    this.ctx.fillStyle = col; this.ctx.fillRect(x, y, SQ, SQ);
  }

  arrow(from, to, col, alpha = 1) {
    const ctx = this.ctx;
    const [x1, y1] = this.sqXY(from); const [x2, y2] = this.sqXY(to);
    const ax = x1 + SQ / 2; const ay = y1 + SQ / 2; let bx = x2 + SQ / 2; let by = y2 + SQ / 2;
    const ang = Math.atan2(by - ay, bx - ax); const len = Math.hypot(bx - ax, by - ay);
    const head = 30; bx = ax + Math.cos(ang) * (len - 8); by = ay + Math.sin(ang) * (len - 8);
    ctx.save(); ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx - Math.cos(ang) * head * 0.8, by - Math.sin(ang) * head * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.lineTo(bx - head * Math.cos(ang - 0.5), by - head * Math.sin(ang - 0.5));
    ctx.lineTo(bx - head * Math.cos(ang + 0.5), by - head * Math.sin(ang + 0.5)); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  badge(sq, cls, pop) {
    const ctx = this.ctx; const [x, y] = this.sqXY(sq);
    const r = 21 * (pop < 1 ? 0.4 + 0.75 * ease(pop) : 1);
    const cx = x + SQ - 10; const cy = y + 10;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = CLS_COL[cls]; ctx.fill();
    ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = cls === 'best' || cls === 'brilliant' || cls === 'inaccuracy' ? '#06210d' : '#fff';
    ctx.font = `800 ${Math.round(r * 0.95)}px LivoX`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(CLS_ICON[cls], cx, cy + 1);
    ctx.restore();
  }

  evalBar(cp) {
    const ctx = this.ctx; const x = 18; const w = 18;
    const wp = wpOf(cp) / 100;
    roundRect(ctx, x, BY, w, BOARD, 9); ctx.fillStyle = '#1c1f1d'; ctx.fill();
    const hw = BOARD * wp;
    ctx.save(); roundRect(ctx, x, BY, w, BOARD, 9); ctx.clip();
    ctx.fillStyle = '#f2f4ef';
    if (this.flip) ctx.fillRect(x, BY, w, hw); else ctx.fillRect(x, BY + BOARD - hw, w, hw);
    ctx.restore();
  }

  // Pastki banner: yurish nomi va sinfi
  banner(info, t) {
    const ctx = this.ctx; const y = 1062; const h = 136;
    roundRect(ctx, BX - 14, y, BOARD + 28, h, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
    if (!info) return;
    const a = clamp(t * 4, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    if (info.cls) {
      const col = CLS_COL[info.cls];
      ctx.fillStyle = col; roundRect(ctx, BX - 14, y, 10, h, 5); ctx.fill();
      ctx.beginPath(); ctx.arc(BX + 44, y + h / 2, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = info.cls === 'mistake' || info.cls === 'blunder' ? '#fff' : '#06210d';
      ctx.font = '800 30px LivoX'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(CLS_ICON[info.cls], BX + 44, y + h / 2 + 1);
      ctx.textAlign = 'left';
      ctx.fillStyle = COL.text; ctx.font = '800 38px LivoX';
      ctx.fillText(info.title, BX + 96, y + 48);
      ctx.fillStyle = col; ctx.font = '800 26px LivoX';
      ctx.fillText(info.label, BX + 96, y + 92);
      if (info.sub) {
        // "Yaxshisi: ..." — o'ng tomonda yashil yorliq
        ctx.font = '800 24px LivoX';
        const tw = ctx.measureText(info.sub).width + 32; const px = BX + BOARD - tw; const py = y + 26;
        roundRect(ctx, px, py, tw, 44, 22); ctx.fillStyle = 'rgba(91,234,58,0.18)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(91,234,58,0.7)'; ctx.stroke();
        ctx.fillStyle = COL.lime; ctx.fillText(info.sub, px + 16, py + 23);
      }
    } else {
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COL.muted; ctx.font = '700 22px LivoB'; ctx.fillText(fit(ctx, String(info.top || '').replace(/^[A-E]\d\d /, ''), BOARD - 28), BX + 14, y + 40);
      ctx.fillStyle = COL.text; ctx.font = '800 34px LivoX'; ctx.fillText(fit(ctx, info.title || '', BOARD - 28), BX + 14, y + 84);
      if (info.progress != null) {
        roundRect(ctx, BX + 14, y + 112, BOARD - 28, 8, 4); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
        roundRect(ctx, BX + 14, y + 112, Math.max(8, (BOARD - 28) * info.progress), 8, 4); ctx.fillStyle = COL.green; ctx.fill();
      }
    }
    ctx.restore(); ctx.textBaseline = 'alphabetic';
  }

  footer() {
    const ctx = this.ctx;
    ctx.fillStyle = COL.muted; ctx.font = '700 20px LivoB'; ctx.textAlign = 'center';
    const bot = this.s.botUsername ? `@${this.s.botUsername}` : 'LIVO Chess Play';
    ctx.fillText(`♞ Siz ham o'ynang: ${bot}`, W / 2, 1240);
    ctx.textAlign = 'left';
  }

  // Natija kartasi (doska ustida)
  outro(t) {
    const ctx = this.ctx; const s = this.s;
    const a = clamp(t * 3, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(5,14,8,0.82)'; roundRect(ctx, BX - 14, BY - 14, BOARD + 28, BOARD + 46, 22); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = COL.gold; ctx.font = '800 22px LivoX';
    ctx.fillText(s.reasonText || 'Partiya tugadi', W / 2, BY + 44);
    ctx.fillStyle = COL.text; ctx.font = '800 52px LivoX';
    ctx.fillText(s.resultText || '', W / 2, BY + 100);
    // Ikki ustun: oq va qora
    const cols = this.flip ? [['b', s.black], ['w', s.white]] : [['w', s.white], ['b', s.black]];
    cols.forEach(([c, p], i) => {
      const cx = W / 2 + (i ? 160 : -160); const cy = BY + 250;
      const acc = (p.acc ?? 0) * ease(clamp(t * 1.6, 0, 1));
      ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.beginPath(); ctx.arc(cx, cy, 82, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = acc >= 80 ? COL.lime : acc >= 60 ? COL.gold : '#f08a24';
      ctx.beginPath(); ctx.arc(cx, cy, 82, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (acc / 100)); ctx.stroke();
      ctx.fillStyle = COL.text; ctx.font = '800 40px LivoX'; ctx.fillText(p.acc != null ? `${acc.toFixed(1)}%` : '—', cx, cy - 6);
      ctx.fillStyle = COL.muted; ctx.font = '700 17px LivoB'; ctx.fillText('aniqlik', cx, cy + 30);
      ctx.fillStyle = COL.text; ctx.font = '800 22px LivoX'; ctx.fillText(cleanName(p.name, 14), cx, cy + 120);
      ctx.fillStyle = COL.muted; ctx.font = '700 17px LivoB'; ctx.fillText(c === 'w' ? 'oq' : 'qora', cx, cy + 148);
      // Sinflar soni
      const rows = [['brilliant', p.counts?.brilliant], ['best', (p.counts?.best || 0)], ['inaccuracy', p.counts?.inaccuracy], ['mistake', p.counts?.mistake], ['blunder', p.counts?.blunder]];
      rows.forEach(([k, v], j) => {
        const ry = cy + 186 + j * 34;
        ctx.fillStyle = CLS_COL[k]; ctx.beginPath(); ctx.arc(cx - 70, ry, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#06210d'; ctx.font = '800 12px LivoX'; ctx.fillText(CLS_ICON[k], cx - 70, ry + 1);
        ctx.fillStyle = COL.muted; ctx.font = '700 17px LivoB'; ctx.textAlign = 'left';
        ctx.fillText(LABEL[k], cx - 50, ry + 1);
        ctx.fillStyle = COL.text; ctx.font = '800 19px LivoX'; ctx.textAlign = 'right';
        ctx.fillText(String(v || 0), cx + 84, ry + 1); ctx.textAlign = 'center';
      });
    });
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  /**
   * Bitta kadr. st: { seg, t (0..1 segment ichida), segIndex }
   */
  frame(st) {
    const ctx = this.ctx; const s = this.s; const P = s.plies;
    ctx.drawImage(this.base, 0, 0);
    const { seg, t } = st;
    let board; let mv = null; let mvT = 1; let evalCp = 0;
    if (seg.type === 'intro') { board = this.pos.list[0]?.board || this.pos.final; evalCp = 20; }
    else if (seg.type === 'outro') { board = this.pos.final; evalCp = P[P.length - 1]?.evalAfter ?? 0; }
    else {
      const e = this.pos.list[seg.ply];
      board = e.board; mv = e.mv;
      const slide = seg.key ? 0.28 : 0.75;
      mvT = clamp(t / slide, 0, 1);
      const prev = seg.ply ? P[seg.ply - 1].evalAfter : 20;
      evalCp = prev + (P[seg.ply].evalAfter - prev) * ease(mvT);
    }
    this.evalBar(evalCp);
    // Oxirgi yurish yoritilishi
    if (mv) {
      const hl = (sq) => { const f = sq.charCodeAt(0) - 97; const r = Number(sq[1]); this.highlight(sq, (f + r) % 2 ? 'rgba(243,240,138,0.55)' : 'rgba(205,210,90,0.6)'); };
      hl(mv.from); hl(mv.to);
    }
    if (!mv) this.drawPieces(board);
    else {
      const skip = new Set([mv.from, mv.to]);
      let epSq = null;
      if (mv.flags.includes('e')) { epSq = mv.to[0] + mv.from[1]; skip.add(epSq); }
      let rook = null;
      if (mv.flags.includes('k') || mv.flags.includes('q')) {
        const r = mv.from[1]; rook = mv.flags.includes('k') ? ['h' + r, 'f' + r] : ['a' + r, 'd' + r];
        skip.add(rook[0]);
      }
      this.drawPieces(board, skip);
      // Olinayotgan dona so'nadi
      const capSq = epSq || (mv.captured ? mv.to : null);
      if (capSq) {
        const f = capSq.charCodeAt(0) - 97; const r = 8 - Number(capSq[1]);
        const cp = board[r][f];
        if (cp) { const [x, y] = this.sqXY(capSq); ctx.save(); ctx.globalAlpha = 1 - ease(mvT); ctx.drawImage(this.A.pieces[cp.color + cp.type], x, y, SQ, SQ); ctx.restore(); }
      }
      const slideP = (from, to, key) => {
        const [x1, y1] = this.sqXY(from); const [x2, y2] = this.sqXY(to); const k = ease(mvT);
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = mvT < 1 ? 14 : 0; ctx.shadowOffsetY = mvT < 1 ? 6 : 0;
        ctx.drawImage(this.A.pieces[key], x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, SQ, SQ); ctx.restore();
      };
      if (rook) slideP(rook[0], rook[1], mv.color + 'r');
      slideP(mv.from, mv.to, mvT >= 1 && mv.promotion ? mv.color + mv.promotion : mv.color + mv.piece);
    }
    // Asosiy lahza: belgi va yaxshiroq yurish strelkasi
    let info = null;
    if (seg.type === 'ply') {
      const p = P[seg.ply];
      if (seg.key) {
        const pop = clamp((t - 0.28) / 0.12, 0, 1);
        if (pop > 0) this.badge(p.to, p.cls, pop);
        const bad = ['inaccuracy', 'mistake', 'blunder'].includes(p.cls);
        if (bad && p.best && t > 0.45) {
          this.arrow(p.best.slice(0, 2), p.best.slice(2, 4), '#5bea3a', clamp((t - 0.45) * 5, 0, 1));
        }
        info = {
          cls: p.cls,
          title: s.moveNo(p.ply, p.san),
          label: seg.ply === s.finest && !bad ? (p.cls === 'brilliant' ? 'Ajoyib yurish' : 'Eng chiroyli yurish') : seg.ply === s.decisive ? 'Hal qiluvchi xato' : LABEL[p.cls],
          sub: bad && p.bestSan ? `Yaxshisi: ${p.bestSan}` : null
        };
      } else {
        info = { top: s.opening && seg.ply < 16 ? s.opening : 'Partiya', title: s.moveNo(seg.ply, P[seg.ply].san), progress: (seg.ply + 1) / P.length };
      }
    } else if (seg.type === 'intro') {
      info = { top: s.opening || 'Partiya boshlandi', title: `${cleanName(s.white.name, 12)} — ${cleanName(s.black.name, 12)}`, progress: 0 };
    }
    // O'yinchi kartalari: yuqorida raqib, pastda tomoshabin (flip)
    const outro = seg.type === 'outro';
    const top = this.flip ? ['w', s.white] : ['b', s.black];
    const bottom = this.flip ? ['b', s.black] : ['w', s.white];
    this.playerCard(0, 196, top[1], top[0], { delta: top[1].delta, showDelta: outro });
    this.playerCard(0, 960, bottom[1], bottom[0], { delta: bottom[1].delta, showDelta: outro });
    if (outro) {
      this.outro(t);
      this.banner({ top: 'LIVO Chess Play', title: s.ctaText || "Tahlil va reyting — Telegram ichida", progress: 1 }, 1);
    } else this.banner(info, seg.type === 'ply' && seg.key ? t : 1);
    this.footer();
  }
}

// ---------------- Kodlash ----------------
const HOLD_MAX = 3 * 60 * 1000;
const FPS = Number(process.env.TAHLIL_FPS) || 15; // sekin serverda tezroq tayyor bo'lsin

const frames = (segs) => {
  const out = [];
  segs.forEach((seg, i) => {
    const n = Math.max(1, Math.round(seg.dur * FPS));
    for (let k = 0; k < n; k++) out.push({ seg, t: n === 1 ? 1 : k / (n - 1), segIndex: i });
  });
  return out;
};

// Ovoz hodisalari (vaqt chizig'i bo'yicha)
const soundEvents = (segs, plies) => {
  const ev = []; let t = 0;
  for (const seg of segs) {
    if (seg.type === 'ply') {
      const p = plies[seg.ply];
      const land = t + seg.dur * (seg.key ? 0.28 : 0.75);
      ev.push({ t: land, kind: p.capture ? 'capture' : 'move' });
      if (seg.key && ['brilliant', 'blunder', 'mistake'].includes(p.cls)) ev.push({ t: land + 0.08, kind: p.cls });
    }
    if (seg.type === 'outro') ev.push({ t: t + 0.15, kind: 'end' });
    t += seg.dur;
  }
  return ev;
};

const runFfmpeg = (args, feed) => new Promise((resolve, reject) => {
  const bin = ffmpegPath();
  if (!bin) return reject(new Error('ffmpeg topilmadi'));
  const p = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'], timeout: Number(process.env.TAHLIL_FFMPEG_TIMEOUT_MS) || 12 * 60 * 1000 });
  let err = '';
  p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  p.on('error', reject);
  p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err.split('\n').slice(-3).join(' ')}`))));
  feed(p.stdin).then(() => p.stdin.end(), (e) => { p.kill(); reject(e); });
});

const write = (stream, buf) => new Promise((resolve) => { if (stream.write(buf)) resolve(); else stream.once('drain', resolve); });

/**
 * spec: { startFen, plies, white, black, flip, timeControl, opening, decisive, finest, moments,
 *         resultText, reasonText, botUsername, moveNo }
 * opts: { busy — funksiya: true qaytarsa video chizish kutib turadi (tahlil navbati bor),
 *         outDir, gif (boolean — GIF ham yasash), mp4 (default true) }
 * Qaytaradi: { mp4?, gif?, duration }
 */
const render = async (spec, opts = {}) => {
  const A = await assets();
  const painter = new Painter(spec, A);
  const segs = TL.build(spec.plies.length, spec.moments || []);
  const list = frames(segs);
  const outDir = opts.outDir || fs.mkdtempSync(path.join(os.tmpdir(), 'livo-video-'));
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, opts.name || 'tahlil');
  const res = { duration: TL.duration(segs) };
  // Kadrlar bir xil bo'lsa qayta chizilmaydi (natija kartasi va to'xtashlar)
  const drawn = (i) => { painter.frame(list[i]); return painter.cv.data(); };

  if (opts.mp4 !== false && ffmpegPath()) {
    try {
      const args = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-'];
      let wav = null;
      const music = process.env.TAHLIL_MUSIC_FILE;
      if (process.env.TAHLIL_MUSIC !== 'off') {
        wav = base + '.wav';
        fs.writeFileSync(wav, synth(res.duration, soundEvents(segs, spec.plies), { pad: !music }));
        args.push('-i', wav);
        if (music && fs.existsSync(music)) args.push('-stream_loop', '-1', '-i', music);
      }
      args.push('-c:v', 'libx264', '-preset', process.env.TAHLIL_X264_PRESET || 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p',
        '-threads', '1', '-movflags', '+faststart');
      if (wav && music && fs.existsSync(music)) args.push('-filter_complex', '[2:a]volume=0.25[m];[1:a][m]amix=inputs=2:duration=first[a]', '-map', '0:v', '-map', '[a]');
      if (wav) args.push('-c:a', 'aac', '-b:a', '96k', '-shortest');
      args.push(base + '.mp4');
      let held = 0; // tahlilni kutgan vaqt; navbat uzun bo'lsa ham video oxir-oqibat tugasin
      await runFfmpeg(args, async (stdin) => {
        for (let i = 0; i < list.length; i++) {
          await write(stdin, drawn(i));
          if (i % 4 !== 3) continue;
          await new Promise((r) => setImmediate(r)); // server boshqa ishlarni ham qilsin
          while (opts.busy?.() && held < HOLD_MAX) { await new Promise((r) => setTimeout(r, 250)); held += 250; }
        }
      });
      if (wav) fs.unlink(wav, () => {});
      res.mp4 = base + '.mp4';
    } catch (e) {
      res.mp4Error = e.message;
    }
  }
  if (opts.gif || !res.mp4) {
    const { GifEncoder, createCanvas } = canvasLib();
    const gw = 320; const gh = 568; const step = 3; // 8 kadr/s
    const small = createCanvas(gw, gh); const sx = small.getContext('2d');
    const enc = new GifEncoder(gw, gh, { repeat: 0, quality: 30 });
    for (let i = 0; i < list.length; i += step) {
      painter.frame(list[i]);
      sx.drawImage(painter.cv, 0, 0, gw, gh);
      enc.addFrame(small.data(), gw, gh, { delay: Math.round((1000 / FPS) * step) });
      if ((i / step) % 6 === 5) await new Promise((r) => setImmediate(r));
    }
    fs.writeFileSync(base + '.gif', enc.finish());
    res.gif = base + '.gif';
  }
  // Muqova (poster) rasmi: natija kartasi
  painter.frame(list[list.length - 1]);
  res.poster = base + '.jpg';
  fs.writeFileSync(res.poster, await painter.cv.encode('jpeg', 85));
  return res;
};

module.exports = { render, cleanName, soundEvents, frames, ffmpegPath, W, H, FPS, canvasLib, assets, fit, roundRect, wpOf, COL, CLS_COL };
