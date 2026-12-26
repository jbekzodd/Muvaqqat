const { Chess } = require('chess.js');
const V = require('./video');
const M = require('./metrics');
const CAP = require('./caption');
const { moveNo } = require('./analyzer');

/**
 * Partiya tahlili kartasi (1080×1440 rasm): bir qarashda natija, aniqlik, partiya borishi,
 * yurishlar jadvali va hal qiluvchi lahza doskada. Telegram xabariga rasm bo'lib boradi —
 * videoni kutmasdan. LIVO ranglari, shrifti va o'z belgilari bilan chiziladi.
 */

const W = 1080; const H = 1440; const PAD = 56;
const { COL, CLS_COL } = V;
// Jadval tartibi: yaxshidan yomonga
const ROWS = ['brilliant', 'best', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];
const PHASES = [['opening', 'Ochilish'], ['middlegame', "O'rta o'yin"], ['endgame', 'Endshpil']];

// Bosqichlar bo'yicha o'rtacha aniqlik (3 tadan kam yurish bo'lsa — ko'rsatilmaydi)
// Umumiy aniqlik bilan bitta formula: aks holda bosqichlar foizi umumiy foizdan katta chiqib qoladi
const phaseAcc = (plies, c, evals = null) => {
  const out = {}; const wps = evals?.map(M.winPct);
  for (const [ph] of PHASES) {
    const xs = plies.filter((m) => m.color === c && m.phase === ph);
    if (xs.length >= 3) out[ph] = Math.round(wps ? M.gameAccuracy(wps, xs) : xs.reduce((a, x) => a + x.acc, 0) / xs.length);
  }
  return out;
};

// Doskada ko'rsatiladigan lahza: avval tomoshabinning eng katta xatosi, bo'lmasa — hal qiluvchi, bo'lmasa — eng chiroyli yurish
const focusPly = (record, viewer, neutral = false) => {
  const P = record.plies;
  if (neutral) return record.km.decisive ?? record.km.finest ?? null;
  const mine = P.filter((m) => m.color === viewer && ['mistake', 'blunder'].includes(m.cls) && m.bestSan)
    .sort((a, b) => (b.wpBefore - b.wpAfter) - (a.wpBefore - a.wpAfter))[0];
  return mine?.ply ?? record.km.decisive ?? record.km.finest ?? null;
};

let cached = null;
const assets = async () => (cached = cached || (await V.assets()));

// neutral: guruhga yuboriladi, "siz" va "raqib" o'rniga "oq" va "qora"
const render = async (record, { viewer = 'w', neutral = false } = {}) => {
  const A = await assets();
  const { createCanvas } = V.canvasLib();
  const cv = createCanvas(W, H); const x = cv.getContext('2d');
  const text = (t, px, py, font, col, align = 'left') => { x.font = font; x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, px, py); };
  const panel = (px, py, w, h, r = 28) => { V.roundRect(x, px, py, w, h, r); x.fillStyle = 'rgba(255,255,255,0.05)'; x.fill(); };
  const IN = W - PAD * 2;

  // Fon
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d2415'); g.addColorStop(0.45, COL.bg); g.addColorStop(1, '#061009');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // Sarlavha
  x.save(); V.roundRect(x, PAD, 44, 76, 76, 20); x.clip(); x.drawImage(A.logo, PAD, 44, 76, 76); x.restore();
  text('LIVO', PAD + 96, 70, '800 38px LivoX', COL.text);
  x.font = '800 38px LivoX'; const lw = x.measureText('LIVO ').width;
  text('Chess', PAD + 96 + lw, 70, '800 38px LivoX', COL.lime);
  const src = record.source === 'lichess' ? 'Lichess partiyasi' : record.source === 'chesscom' ? 'Chess.com partiyasi' : 'Partiya tahlili';
  text(src + (record.tc ? ` · ${record.tc}` : ''), PAD + 97, 105, '700 24px LivoB', COL.muted);
  const sc = record.result === '1/2-1/2' ? 0.5 : (record.result === '1-0') === (viewer === 'w') ? 1 : 0;
  const res = neutral ? CAP.resultText(record.result) : sc === 1 ? "G'alaba" : sc === 0 ? "Mag'lubiyat" : 'Durang';
  const rc = neutral ? COL.gold : sc === 1 ? COL.lime : sc === 0 ? CLS_COL.mistake : COL.gold;
  text(res, W - PAD, 68, '800 40px LivoX', rc, 'right');
  text(`${record.reason || !neutral ? `${CAP.reasonText(record.reason).toLowerCase()} · ` : ''}${Math.ceil(record.plies.length / 2)} yurish`, W - PAD, 106, '700 24px LivoB', COL.muted, 'right');

  // Ikki o'yinchi: chapda siz, o'ngda raqib
  const sides = viewer === 'b' ? ['b', 'w'] : ['w', 'b'];
  const S = { w: record.white, b: record.black }; const who = neutral ? sides.map((c) => (c === 'w' ? 'oq' : 'qora')) : ['siz', 'raqib'];
  const colW = (IN - 24) / 2;
  sides.forEach((c, i) => {
    const px = PAD + i * (colW + 24); const py = 148; const p = record.names[c] || {};
    panel(px, py, colW, 178);
    x.beginPath(); x.arc(px + 40, py + 44, 15, 0, Math.PI * 2);
    x.fillStyle = c === 'w' ? '#f4f4f0' : '#111513'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = COL.muted; x.stroke();
    x.font = '800 30px LivoX';
    text(V.fit(x, V.cleanName(p.name), colW - 96), px + 68, py + 45, '800 30px LivoX', COL.text);
    const acc = S[c].acc;
    text(acc == null ? '—' : `${acc.toFixed(1)}%`, px + 28, py + 122, '800 66px LivoX', i ? COL.text : COL.lime);
    text('aniqlik', px + colW - 28, py + 106, '700 23px LivoB', COL.muted, 'right');
    text([who[i], p.rating].filter(Boolean).join(' · '), px + colW - 28, py + 138, '700 23px LivoB', COL.muted, 'right');
  });

  // Partiya borishi: oqning yutish ehtimoli
  const gx = PAD; const gy = 350; const gh = 190;
  V.roundRect(x, gx, gy, IN, gh, 24); x.save(); x.clip();
  x.fillStyle = '#16211a'; x.fillRect(gx, gy, IN, gh);
  const ev = record.evals; const n = Math.max(1, ev.length - 1);
  const pt = (i) => [gx + (i / n) * IN, gy + gh - (V.wpOf(ev[i]) / 100) * gh];
  x.beginPath(); x.moveTo(gx, gy + gh); for (let i = 0; i < ev.length; i++) x.lineTo(...pt(i)); x.lineTo(gx + IN, gy + gh); x.closePath();
  x.fillStyle = '#dfe9d8'; x.fill();
  x.strokeStyle = 'rgba(120,150,130,0.55)'; x.lineWidth = 2; x.setLineDash([10, 10]);
  x.beginPath(); x.moveTo(gx, gy + gh / 2); x.lineTo(gx + IN, gy + gh / 2); x.stroke(); x.setLineDash([]);
  for (const m of record.plies) {
    if (!['brilliant', 'mistake', 'blunder'].includes(m.cls)) continue;
    const [px, py] = pt(m.ply + 1);
    x.beginPath(); x.arc(Math.min(Math.max(px, gx + 14), gx + IN - 14), Math.min(Math.max(py, gy + 14), gy + gh - 14), 9, 0, Math.PI * 2);
    x.fillStyle = CLS_COL[m.cls]; x.fill(); x.lineWidth = 3; x.strokeStyle = COL.bg; x.stroke();
  }
  x.restore();
  text('Oq ustun', gx + 18, gy + gh - 24, '700 20px LivoB', '#3f5a48');
  text('Qora ustun', gx + 18, gy + 24, '700 20px LivoB', '#9fb5a6');

  // Yurishlar jadvali
  const ty = 564; const rh = 50; const th = ROWS.length * rh + 28;
  panel(PAD, ty, IN, th);
  ROWS.forEach((k, i) => {
    const cy = ty + 14 + rh * i + rh / 2;
    if (i) { x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(PAD + 24, cy - rh / 2, IN - 48, 1.5); }
    const [a, b] = sides.map((c) => S[c].counts?.[k] || 0);
    const num = (v) => (v ? CLS_COL[k] : 'rgba(143,165,150,0.45)');
    text(String(a), PAD + 150, cy, '800 32px LivoX', num(a), 'center');
    text(String(b), W - PAD - 150, cy, '800 32px LivoX', num(b), 'center');
    const lab = M.LABEL[k]; const sx = W / 2 - 98;
    // Belgi: rangli romb (o'zimizniki), ichida yurish belgisi
    x.save(); x.translate(sx + 15, cy); x.rotate(Math.PI / 4); V.roundRect(x, -13, -13, 26, 26, 7); x.fillStyle = CLS_COL[k]; x.fill(); x.restore();
    if (M.SIGN[k]) text(M.SIGN[k], sx + 15, cy + 1, '800 17px LivoX', '#07110a', 'center');
    text(lab, sx + 46, cy, '700 27px LivoB', COL.text);
  });

  // Hal qiluvchi lahza: chapda doska, o'ngda izoh va bosqichlar
  const by = ty + th + 24; const bh = H - by - 74; const sq = Math.floor((bh - 8) / 8); const bs = sq * 8;
  const fp = focusPly(record, viewer, neutral);
  const ch = new Chess(record.startFen || undefined);
  const upTo = fp == null ? record.plies.length : fp;
  for (const m of record.plies.slice(0, upTo)) { try { ch.move(m.san); } catch (_) { break; } }
  const flip = viewer === 'b';
  const xy = (s) => { const f = s.charCodeAt(0) - 97; const r = Number(s[1]) - 1; return [PAD + (flip ? 7 - f : f) * sq, by + (flip ? r : 7 - r) * sq]; };
  x.save(); V.roundRect(x, PAD, by, bs, bs, 14); x.clip();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { x.fillStyle = (r + f) % 2 ? COL.dark : COL.light; x.fillRect(PAD + f * sq, by + r * sq, sq, sq); }
  const m = fp == null ? null : record.plies[fp];
  const bad = m && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls);
  if (m) for (const s of [m.from, m.to]) { const [a, b] = xy(s); x.globalAlpha = 0.55; x.fillStyle = CLS_COL[m.cls]; x.fillRect(a, b, sq, sq); x.globalAlpha = 1; }
  for (const row of ch.board()) for (const p of row) if (p) { const [a, b] = xy(p.square); x.drawImage(A.pieces[p.color + p.type], a, b, sq, sq); }
  x.restore();
  const arrow = (from, to, col) => {
    const [x1, y1] = xy(from).map((v) => v + sq / 2); const [x2, y2] = xy(to).map((v) => v + sq / 2);
    const an = Math.atan2(y2 - y1, x2 - x1); const hd = sq * 0.42;
    x.save(); x.globalAlpha = 0.9; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = sq * 0.17; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2 - Math.cos(an) * hd * 0.8, y2 - Math.sin(an) * hd * 0.8); x.stroke();
    x.beginPath(); x.moveTo(x2, y2); for (const d of [-0.5, 0.5]) x.lineTo(x2 - hd * Math.cos(an + d), y2 - hd * Math.sin(an + d)); x.closePath(); x.fill(); x.restore();
  };
  if (m) { arrow(m.from, m.to, CLS_COL[m.cls]); if (bad && m.best && m.best !== m.uci) arrow(m.best.slice(0, 2), m.best.slice(2, 4), COL.lime); }

  const rx = PAD + bs + 32; const rw = W - PAD - rx;
  if (m) {
    const own = m.color === viewer;
    text(neutral ? (bad ? 'Hal qiluvchi xato' : 'Eng chiroyli yurish') : bad ? (own ? 'Sizning eng katta xatoyingiz' : 'Raqibning hal qiluvchi xatosi') : (own ? 'Eng chiroyli yurishingiz' : 'Raqibning eng yaxshi yurishi'), rx, by + 20, '700 23px LivoB', COL.muted);
    text(moveNo(m.ply, m.san) + M.SIGN[m.cls], rx, by + 66, '800 46px LivoX', CLS_COL[m.cls]);
    if (bad && m.bestSan) {
      text("Yaxshirog'i:", rx, by + 116, '700 25px LivoB', COL.text);
      x.font = '700 25px LivoB'; const wb = x.measureText("Yaxshirog'i: ").width;
      text(m.bestSan, rx + wb + 2, by + 116, '800 29px LivoX', COL.lime);
      text(`Qizil: ${neutral ? 'yurilgan' : m.color === viewer ? 'siz yurgan' : 'raqib yurgan'}, yashil: yaxshirog'i`, rx, by + 156, '700 20px LivoB', COL.muted);
    }
  } else text("Katta xatosiz partiya", rx, by + 30, '800 30px LivoX', COL.lime);
  // Bosqichlar
  const pa = { w: phaseAcc(record.plies, 'w', record.evals), b: phaseAcc(record.plies, 'b', record.evals) };
  const ph = PHASES.filter(([k]) => pa.w[k] != null || pa.b[k] != null);
  const step = 52; let yy = by + bs - ph.length * step + 14;
  text('Aniqlik', rx, yy - 40, '700 21px LivoB', COL.muted); text(who[0], rx + rw - 118, yy - 40, '700 21px LivoB', COL.muted, 'right'); text(who[1], rx + rw, yy - 40, '700 21px LivoB', COL.muted, 'right');
  for (const [k, lab] of ph) {
    text(lab, rx, yy, '700 26px LivoB', COL.text);
    const v = sides.map((c) => pa[c][k]);
    text(v[0] == null ? '—' : `${v[0]}%`, rx + rw - 118, yy, '800 28px LivoX', COL.lime, 'right');
    text(v[1] == null ? '—' : `${v[1]}%`, rx + rw, yy, '800 28px LivoX', COL.text, 'right');
    yy += step;
  }
  text(record.opening ? V.fit((x.font = '700 22px LivoB', x), String(record.opening).replace(/^[A-E]\d\d /, ''), 620) : 'LIVO Chess Play', PAD, H - 34, '700 22px LivoB', COL.muted);
  text('LIVO Chess Play · Telegram', W - PAD, H - 34, '700 22px LivoB', COL.muted, 'right');
  return cv.encode('jpeg', 90);
};

module.exports = { render, focusPly, phaseAcc, W, H };
