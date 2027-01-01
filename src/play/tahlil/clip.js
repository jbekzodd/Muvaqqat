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

const COUNT_S = 1.5; // bitta foiz shuncha soniyada sanab chiqadi
const accOf = (record, viewer) => { const S = { w: record.white, b: record.black }; const l = (viewer === 'b' ? ['b', 'w'] : ['w', 'b']).map((c) => ({ c, acc: S[c]?.acc })); return l.every((p) => Number.isFinite(p.acc)) ? l : null; };

// Har yurishga necha soniya: oddiy yurish, xato (to'xtab turadi)
const plan = (plies, notes = false) => {
  const key = (p) => POP.includes(p.cls);
  const n = plies.length; const k = plies.filter(key).length;
  const hold = Math.min(notes ? 2.6 : 1.5, (notes ? 22 : 14) / Math.max(1, k)); // xatolarda qo'shimcha to'xtash (izoh bo'lsa, o'qib ulgursin), hammasi cheklangan
  const each = Math.min(0.7, Math.max(0.2, (MAX_S - 7 - k * hold) / Math.max(1, n)));
  return plies.map((p) => ({ sec: each + (key(p) ? hold : 0), slide: each >= 0.45 ? 8 : each >= 0.3 ? 5 : 3, settle: each >= 0.45 ? 4 : each >= 0.3 ? 2 : 0 }));
};
const HEAVY = /^[RQK]/;
// Kadrlar jadvali va ovoz hodisalari. { i, t: siljish 0..1, s: qo'nish 0..1, e: belgi effekti, k: shoh, m: mot yoki taslim 0..1, o: kirish, d: necha soniya }
const timeline = (record, { viewer = 'w', card = false, neutral = false } = {}) => {
  const fr = []; const ev = []; let T = 0; const add = (f) => { fr.push(f); T += f.d; };
  for (let k = 0; k <= 14; k++) add({ i: -1, t: 1, o: k / 14, d: F }); add({ i: -1, t: 1, o: 1, d: 0.75 }); for (let k = 1; k <= 7; k++) add({ i: -1, t: 1, o: 1 - k / 7, d: F });
  let mated = false;
  plan(record.plies, !!record.notes).forEach(({ sec, slide, settle = 0 }, i) => {
    const m = record.plies[i]; const last = T; const mate = m.san.includes('#');
    for (let k = 1; k <= slide; k++) { const x = k / (slide + 1); add({ i, t: x < 0.5 ? 4 * x * x * x : 1 - (2 - 2 * x) ** 3 / 2, d: F }); }
    ev.push({ t: T, kind: mate ? 'mate' : /^O-O/.test(m.san) ? 'castle' : m.san.includes('x') ? 'capture' : 'move', big: HEAVY.test(m.san) }); if (m.san.includes('+')) ev.push({ t: T, kind: 'check' }); if (POP.includes(m.cls)) ev.push({ t: T, kind: m.cls });
    const pop = POP.includes(m.cls); const n = Math.max(pop ? 11 : 0, m.san.includes('+') && settle ? 8 : 0, settle);
    for (let k = 0; k < n; k++) add({ i, t: 1, s: settle ? Math.min(1, k / settle) : 1, e: pop ? k / 11 : null, k: m.san.includes('+') ? k / n : null, d: F });
    if (mate) { mated = true; for (let k = 0; k <= 22; k++) add({ i, t: 1, s: 1, m: k / 22, d: F }); add({ i, t: 1, s: 1, m: 1, d: 1.1 }); }
    else add({ i, t: 1, s: 1, d: Math.max(F, sec - (T - last)) });
  });
  const mine = record.result === '1/2-1/2' ? 'draw' : neutral || (record.result === '1-0') === (viewer === 'w') ? 'win' : 'loss'; const over = /^(1-0|0-1|1\/2-1\/2)$/.test(record.result || '');
  const end = record.plies.length - 1; const resign = over && !mated && record.reason === 'resign';
  if (resign) { add({ i: end, t: 1, s: 1, d: 0.3 }); ev.push({ t: T + 0.32, kind: 'resign' }); for (let k = 0; k <= 22; k++) add({ i: end, t: 1, s: 1, m: k / 22, d: F }); add({ i: end, t: 1, s: 1, m: 1, d: 0.7 }); } else add({ i: end, t: 1, s: 1, m: mated ? 1 : null, d: mated ? 0.2 : 1 });
  // Aniqlik foizlari: avval tomoshabinniki, keyin raqibniki 0 dan sanab chiqadi, har birining oxirida jaranglaydi
  const shown = card && accOf(record, viewer);
  if (shown) {
    for (let k = 1; k <= 7; k++) add({ card: true, r: { o: k / 7, v: [0, 0], e: [null, null] }, d: 1 / 24 });
    add({ card: true, r: { o: 1, v: [0, 0], e: [null, null] }, d: 0.2 });
    shown.forEach(({ acc }, s) => {
      const st = (v, e) => ({ o: 1, v: s ? [1, v] : [v, 0], e: s ? [null, e] : [e, null] }); const t0 = T; const n = Math.round(COUNT_S * 24); const ticks = Math.max(3, Math.round(acc / 5)); let was = -1;
      for (let j = 1; j < ticks; j++) { const t = t0 + COUNT_S * (1 - Math.sqrt(1 - j / ticks)); if (t - was >= 0.04) { ev.push({ t, kind: 'tick', n: Math.round(j / ticks * acc / 100 * 15) }); was = t; } }
      for (let k = 0; k < n; k++) add({ card: true, must: k % 5 === 4, r: st(1 - (1 - k / n) ** 2, null), d: 1 / 24 });
      ev.push({ t: T, kind: 'ding', n: s });
      for (let k = 0; k < 10; k++) add({ card: true, r: st(1, k / 10), d: 1 / 24 });
      add({ card: true, r: st(1, null), d: s ? 1 : 0.25 });
    });
  }
  if (over) ev.push({ t: T, kind: mine });
  if (shown) for (let k = 1; k <= 7; k++) add({ card: true, up: k / 7, must: k === 7, d: 1 / 24 });
  if (card) { const c = over && mine === 'win' ? 60 : 0; for (let k = 0; k < c; k++) add({ card: true, c: k / c, d: 1 / 24 }); add({ card: true, d: CARD_S - c / 24 }); } else if (over) add({ i: end, t: 1, s: 1, m: mated || resign ? 1 : null, d: 3.6 });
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
  // O'zgarmas qism bir marta chiziladi: chuqur tungi fon, nur dog'lari, qalin qirrali doska
  const bg = createCanvas(PW, PH); const b = bg.getContext('2d'); b.scale(PW / W, PH / H);
  const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1b2658'); g.addColorStop(0.55, '#10173a'); g.addColorStop(1, '#0a0f28'); b.fillStyle = g; b.fillRect(0, 0, W, H);
  for (const [cx, cy, r, c] of [[70, 40, 330, '86,110,255'], [560, 420, 360, '30,190,130'], [90, 760, 320, '140,80,240']]) { const q = b.createRadialGradient(cx, cy, 0, cx, cy, r); q.addColorStop(0, `rgba(${c},0.30)`); q.addColorStop(1, `rgba(${c},0)`); b.fillStyle = q; b.fillRect(0, 0, W, H); }
  b.save(); b.shadowColor = 'rgba(2,4,16,0.75)'; b.shadowBlur = 34 * k; b.shadowOffsetY = 16 * k; V.roundRect(b, BX - 8, BY - 8, BS + 16, BS + 22, 14); b.fillStyle = '#1d2a5c'; b.fill(); b.restore();
  V.roundRect(b, BX - 8, BY - 8, BS + 16, BS + 16, 14); const rim = b.createLinearGradient(0, BY, 0, BY + BS); rim.addColorStop(0, '#4b61b5'); rim.addColorStop(1, '#2c3b7c'); b.fillStyle = rim; b.fill();
  b.save(); V.roundRect(b, BX, BY, BS, BS, 7); b.clip();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const px = BX + f * SQ; const py = BY + r * SQ; const dark = (r + f) % 2; const q = b.createLinearGradient(px, py, px + SQ, py + SQ); q.addColorStop(0, dark ? '#6b9c67' : '#f5f4e2'); q.addColorStop(1, dark ? '#5a8a5b' : '#e6e6cd'); b.fillStyle = q; b.fillRect(px, py, SQ, SQ); }
  const shine = b.createLinearGradient(BX, BY, BX + BS, BY + BS); shine.addColorStop(0, 'rgba(255,255,255,0.16)'); shine.addColorStop(0.45, 'rgba(255,255,255,0)'); shine.addColorStop(1, 'rgba(10,18,50,0.20)'); b.fillStyle = shine; b.fillRect(BX, BY, BS, BS);
  b.font = '800 12px LivoX'; for (let i = 0; i < 8; i++) { b.fillStyle = i % 2 ? '#5a8a5b' : '#eef0da'; b.textAlign = 'right'; b.textBaseline = 'alphabetic'; b.fillText(String.fromCharCode(97 + (flip ? 7 - i : i)), BX + i * SQ + SQ - 4, BY + BS - 5); b.fillStyle = i % 2 ? '#eef0da' : '#5a8a5b'; b.textAlign = 'left'; b.fillText(String(flip ? i + 1 : 8 - i), BX + 4, BY + i * SQ + 14); }
  b.restore(); b.textAlign = 'left';
  b.save(); V.roundRect(b, 20, 20, 30, 30, 8); b.clip(); b.drawImage(A.logo, 20, 20, 30, 30); b.restore();
  b.textBaseline = 'middle'; b.font = '800 20px LivoX'; b.fillStyle = COL.text; b.fillText('LIVO', 58, 36); b.fillStyle = COL.lime; b.fillText('Chess', 58 + b.measureText('LIVO ').width, 36);
  const src = record.source === 'lichess' ? 'Lichess' : record.source === 'chesscom' ? 'Chess.com' : record.source === 'pgn' ? 'Partiya tahlili' : 'LIVO Chess Play';
  b.textAlign = 'right'; b.font = '700 16px LivoB'; b.fillStyle = COL.muted; b.fillText([src, record.tc].filter(Boolean).join(' · '), W - 18, 36);
  // Donalar bir marta tayyorlanadi: hajm beruvchi yorug'lik va yumshoq soya bilan, keyin faqat ko'chiriladi (tez)
  const UP = 1.25; const sp = {}; const S2 = Math.round(SQ * k * UP);
  for (const [key, img] of Object.entries(A.pieces)) {
    const c = createCanvas(S2, S2); const q = c.getContext('2d'); q.drawImage(img, 0, 0, S2, S2); q.globalCompositeOperation = 'source-atop';
    const l = q.createLinearGradient(S2 * 0.2, 0, S2 * 0.85, S2); const w = key[0] === 'w'; l.addColorStop(0, `rgba(255,255,255,${w ? 0.35 : 0.34})`); l.addColorStop(0.45, 'rgba(255,255,255,0)'); l.addColorStop(1, w ? 'rgba(70,60,110,0.42)' : 'rgba(0,0,0,0.45)'); q.fillStyle = l; q.fillRect(0, 0, S2, S2); sp[key] = c;
  }
  const shade = createCanvas(S2, S2); { const q = shade.getContext('2d'); q.translate(S2 / 2, S2 / 2); q.scale(1, 0.42); const z = q.createRadialGradient(0, 0, 0, 0, 0, S2 / 2); z.addColorStop(0, 'rgba(8,12,34,0.62)'); z.addColorStop(0.55, 'rgba(8,12,34,0.34)'); z.addColorStop(1, 'rgba(8,12,34,0)'); q.fillStyle = z; q.fillRect(-S2 / 2, -S2 * 1.2, S2, S2 * 2.4); }
  const drop = (c, px, py, z = 1, a = 1) => { c.globalAlpha = a; const w = SQ * 0.86 * z; c.drawImage(shade, px + SQ / 2 - w / 2, py + SQ * 0.86 - w / 2, w, w); c.globalAlpha = 1; };
  const stand = (c, p, px, py) => { drop(c, px, py); c.drawImage(sp[p.color + p.type], px, py, SQ, SQ); };
  // Dona o'z tagidan buriladi yoki cho'ziladi
  const free = (key, px, py, { up = 0, z = 1, sy = 1, rot = 0, a = 1 } = {}) => { drop(x, px + up * 0.12, py, 1 - up / SQ * 0.35, a * (1 - up / SQ * 0.5)); x.save(); x.globalAlpha = a; x.translate(px + SQ / 2, py + SQ * 0.9 - up); x.rotate(rot); x.scale(z, z * sy); x.drawImage(sp[key], -SQ / 2, -SQ * 0.9, SQ, SQ); x.restore(); };
  const arrow = (from, to, col) => {
    const [x1, y1] = xy(from).map((v) => v + SQ / 2); const [x2, y2] = xy(to).map((v) => v + SQ / 2); const an = Math.atan2(y2 - y1, x2 - x1); const hd = SQ * 0.4;
    x.save(); x.globalAlpha = 0.88; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = SQ * 0.15; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2 - Math.cos(an) * hd * 0.8, y2 - Math.sin(an) * hd * 0.8); x.stroke();
    x.beginPath(); x.moveTo(x2, y2); for (const d of [-0.5, 0.5]) x.lineTo(x2 - hd * Math.cos(an + d), y2 - hd * Math.sin(an + d)); x.closePath(); x.fill(); x.restore();
  };
  const left = { w: record.clock?.base != null ? record.clock.base * 1000 : null, b: record.clock?.base != null ? record.clock.base * 1000 : null };
  const hasClock = record.plies.some((p) => p.left != null);
  const player = (c, y, turn) => {
    const p = record.names[c] || {}; x.beginPath(); x.arc(BX + 11, y, 9, 0, Math.PI * 2); x.fillStyle = c === 'w' ? '#f4f4f0' : '#131a3f'; x.fill(); x.lineWidth = 2; x.strokeStyle = COL.muted; x.stroke();
    x.font = '800 20px LivoX'; const nm = V.fit(x, V.cleanName(p.name), 300); text(nm, BX + 30, y, '800 20px LivoX', COL.text);
    const w = x.measureText(nm).width; if (p.rating) text(String(p.rating), BX + 38 + w, y + 1, '700 16px LivoB', COL.muted);
    if (hasClock) { V.roundRect(x, BX + BS - 84, y - 16, 84, 32, 8); x.fillStyle = turn ? COL.green : 'rgba(255,255,255,0.12)'; x.fill(); text(fmtLeft(left[c]), BX + BS - 42, y + 1, '800 18px LivoX', '#fff', 'center'); }
  };
  // Belgi tushgan lahza: kengayuvchi halqa, ajoyib yurishda nur va uchqunlar
  const glow = (m, e) => {
    const [a, c] = xy(m.to).map((v) => v + SQ / 2); const col = CLS_COL[m.cls]; x.save(); x.globalAlpha = 1 - e; x.strokeStyle = col; x.lineWidth = 7 * (1 - e) + 1; x.beginPath(); x.arc(a, c, SQ * (0.45 + e * 1.15), 0, Math.PI * 2); x.stroke();
    if (m.cls === 'brilliant') { x.fillStyle = '#d9fbff'; for (let k = 0; k < 12; k++) { const an = k * Math.PI / 6 + 0.2; const d = SQ * (0.5 + e * (k % 2 ? 1.5 : 1)); x.save(); x.translate(a + Math.cos(an) * d, c + Math.sin(an) * d); x.rotate(an); x.fillRect(-9 * (1 - e) - 2, -1.8, 18 * (1 - e) + 4, 3.6); x.restore(); } }
    x.restore();
  };
  // Qimirlamaydigan donalar qatlami: har holatda bir marta chiziladi
  const layer = createCanvas(PW, PH); const y0 = layer.getContext('2d'); y0.scale(PW / W, PH / H); let has = '';
  const base = (key, board, skip, marks) => {
    if (has === key) return; has = key; y0.globalAlpha = 1; y0.drawImage(bg, 0, 0, W, H);
    for (const [s, col, al] of marks) { const [a, c] = xy(s); y0.globalAlpha = al; y0.fillStyle = col; y0.fillRect(a, c, SQ, SQ); } y0.globalAlpha = 1;
    const list = board.flat().filter((p) => p && !skip.includes(p.square)).map((p) => [p, ...xy(p.square)]).sort((a, b) => a[2] - b[2]); for (const [p, a, c] of list) stand(y0, p, a, c);
  };
  const out3 = (t) => 1 - (1 - t) ** 3; const back = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
  // t: 0..1 siljish; s: qo'nish; k: shoh; m: mot yoki taslim (kd: yiqiladigan shoh katagi); o: kirish yozuvi; i: yurish raqami (-1: boshlang'ich holat)
  const frame = ({ before, board, mv, i, t, s = 1, cp, to = null, e = null, k: ck = null, chk = null, m: fall = null, kd = null, o = null, mate = false }) => {
    const m = i >= 0 ? record.plies[i] : null; const mark = m && MARKED.includes(m.cls); const landed = t >= 1; const boom = e != null && m?.cls === 'blunder';
    const rook = mv && /[kq]/.test(mv.flags) ? (mv.flags.includes('k') ? ['h', 'f'] : ['a', 'd']).map((f) => f + mv.from[1]) : null; const dead = mv?.captured ? (mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to) : null; const settling = landed && mv && s < 1;
    const cur = landed ? board : before; const skip = !mv ? [] : !landed ? [mv.from, dead, rook?.[0]] : settling ? [mv.to, rook?.[1]] : []; if (chk && ck != null) skip.push(chk); if (fall != null && kd) skip.push(kd);
    const hl = m ? [m.from, m.to].map((q, j) => [q, landed && mark ? CLS_COL[m.cls] : '#ffe14d', j ? 0.62 : 0.42]) : [];
    base([i, landed, settling, ck != null, fall != null].join(), cur, skip.filter(Boolean), hl);
    x.save();
    if (boom) x.translate(Math.sin(e * 21) * 6 * (1 - e), Math.cos(e * 17) * 4 * (1 - e));
    if ((e != null && m) || (fall != null && fall < 1)) { const [a, c] = xy(fall != null && kd ? kd : m.to); const z = 1 + 0.045 * Math.sin(Math.PI * (e ?? fall)); x.translate(a + SQ / 2, c + SQ / 2); x.scale(z, z); x.translate(-a - SQ / 2, -c - SQ / 2); }
    x.drawImage(layer, 0, 0, W, H);
    if (chk && landed) { const [a, c] = xy(chk); const pulse = ck == null ? 1 : 0.65 + 0.35 * Math.cos(ck * 12); const q = x.createRadialGradient(a + SQ / 2, c + SQ / 2, 4, a + SQ / 2, c + SQ / 2, SQ * 0.78); q.addColorStop(0, `rgba(255,48,64,${0.9 * pulse})`); q.addColorStop(1, 'rgba(255,48,64,0)'); x.fillStyle = q; x.fillRect(a - 8, c - 8, SQ + 16, SQ + 16); if (ck == null && fall == null) { const kp = cur.flat().find((p) => p?.square === chk); if (kp) stand(x, kp, a, c); } }
    if (e != null && m) glow(m, e);
    if (mv && (!landed || settling)) {
      const [a, c] = xy(mv.from); const [d, f] = xy(mv.to); const key = mv.color + mv.piece;
      // Olingan dona zarbadan uchib ketadi
      const hit = landed ? 0.35 + 0.65 * s : Math.max(0, (t - 0.72) / 0.28) * 0.35;
      if (dead) { const [u, v] = xy(dead); const an = Math.atan2(f - c, d - a) || 0; if (!landed || s < 1) free((mv.color === 'w' ? 'b' : 'w') + mv.captured, u + Math.cos(an) * hit * SQ * 1.5, v + Math.sin(an) * hit * SQ * 1.1, { up: Math.sin(Math.min(1, hit) * Math.PI) * SQ * 0.5, rot: hit * 2.4 * (Math.cos(an) >= 0 ? 1 : -1), a: Math.max(0, 1 - hit * 1.05) }); }
      if (rook) { const [u, v] = xy(rook[0]); const [w] = xy(rook[1]); const q = landed ? 1 : Math.max(0, (t - 0.3) / 0.7); free(mv.color + 'r', u + (w - u) * q, v, { sy: settling ? 1 - 0.06 * Math.sin(Math.PI * s) : 1 }); }
      if (!landed) { const h = Math.sin(Math.PI * Math.min(1, t)); const far = Math.hypot(d - a, f - c) / SQ; free(key, a + (d - a) * t, c + (f - c) * t, { up: h * SQ * (mv.piece === 'n' ? 0.62 : 0.2 + Math.min(0.16, far * 0.03)), z: 1 + h * 0.12, rot: h * 0.10 * Math.sign(d - a) }); }
      else { free(mv.color + (mv.promotion || mv.piece), d, f, { sy: 1 - 0.1 * Math.sin(Math.PI * s) * (1 - s * 0.4), z: mv.promotion ? 1 + 0.25 * Math.sin(Math.PI * s) : 1 }); if (dead) { x.save(); x.globalAlpha = (1 - s) * 0.8; x.fillStyle = '#fff6d8'; for (let j = 0; j < 9; j++) { const an = j * 0.7 + 0.3; const q = SQ * (0.35 + s * 0.5); x.beginPath(); x.arc(d + SQ / 2 + Math.cos(an) * q, f + SQ * 0.8 + Math.sin(an) * q * 0.4, 3.4 * (1 - s) + 0.6, 0, 7); x.fill(); } x.restore(); } }
    }
    if (chk && landed && ck != null) { const kp = cur.flat().find((p) => p?.square === chk); if (kp) { const [a, c] = xy(chk); free(kp.color + 'k', a + Math.sin(ck * 28) * 5 * (1 - ck), c, { rot: Math.sin(ck * 28) * 0.07 * (1 - ck) }); } }
    const bad = landed && m && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls);
    if (bad && m.best && m.best !== m.uci && m.cls !== 'inaccuracy') { x.save(); if (e != null) x.globalAlpha = Math.min(1, e * 2); arrow(m.best.slice(0, 2), m.best.slice(2, 4), COL.lime); x.restore(); }
    // Mot yoki taslim: atrof qorayadi, shoh yiqiladi, yozuv tushadi
    if (fall != null && kd) {
      const [a, c] = xy(kd); const kp = cur.flat().find((p) => p?.square === kd); const f1 = Math.min(1, fall / 0.3); x.save(); V.roundRect(x, BX, BY, BS, BS, 7); x.clip(); const q = x.createRadialGradient(a + SQ / 2, c + SQ / 2, SQ * 0.7, a + SQ / 2, c + SQ / 2, SQ * 4.2); q.addColorStop(0, 'rgba(8,10,34,0)'); q.addColorStop(1, `rgba(8,10,34,${0.78 * f1})`); x.fillStyle = q; x.fillRect(BX, BY, BS, BS); x.restore();
      const w = Math.max(0, (fall - 0.32) / 0.68); const fallen = w < 0.42 ? (w / 0.42) ** 2 : 1 - 0.13 * Math.abs(Math.sin((w - 0.42) / 0.58 * Math.PI * 2)) * (1 - w); const dir = a > BX + BS / 2 ? -1 : 1; if (kp) free(kp.color + 'k', a - dir * fallen * SQ * 0.3, c, { rot: dir * fallen * 1.48 });
      if (fall > 0.45) { const z = back(Math.min(1, (fall - 0.45) / 0.4)); const low = c > BY + BS / 2; const cy = low ? BY + SQ * 1.9 : BY + BS - SQ * 1.9; x.save(); x.translate(BX + BS / 2, cy); x.scale(z, z); x.shadowColor = 'rgba(4,6,24,0.8)'; x.shadowBlur = 18 * k; text(mate ? 'MOT!' : 'TASLIM', 0, 0, `800 ${mate ? 84 : 66}px LivoX`, '#fff', 'center'); x.restore(); }
    }
    if (landed && mark && fall == null) { const [a, c] = xy(m.to); const cx = Math.min(BX + BS - 14, a + SQ - 6); const cy = Math.max(BY + 14, c + 6); const z = e == null ? 1 : e < 0.45 ? 0.3 + 1.35 * (e / 0.45) : 1.65 - 0.65 * ((e - 0.45) / 0.55); x.save(); x.translate(cx, cy); x.scale(z, z); x.beginPath(); x.arc(0, 0, 17, 0, Math.PI * 2); x.fillStyle = CLS_COL[m.cls]; x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 8 * k; x.fill(); x.shadowBlur = 0; x.lineWidth = 2.5; x.strokeStyle = '#fff'; x.stroke(); text(M.SIGN[m.cls], 0, 1, '800 17px LivoX', m.cls === 'blunder' || m.cls === 'mistake' ? '#fff' : '#0b1030', 'center'); x.restore(); }
    if (boom) { x.fillStyle = `rgba(255,48,64,${(0.36 * (1 - e)).toFixed(3)})`; x.fillRect(BX, BY, BS, BS); }
    // Baho ustuni
    const wp = (V.wpOf(cp) + (to == null ? 0 : (V.wpOf(to) - V.wpOf(cp)) * t)) / 100; x.save(); V.roundRect(x, 18, BY, 18, BS, 9); x.clip(); x.fillStyle = '#070b20'; x.fillRect(18, BY, 18, BS); x.fillStyle = '#f2f4ff'; const hh = BS * wp; x.fillRect(18, flip ? BY : BY + BS - hh, 18, hh); x.restore();
    if (m && landed) left[m.color] = m.left ?? left[m.color];
    const turn = m ? (landed ? (m.color === 'w' ? 'b' : 'w') : m.color) : 'w'; const [top, bot] = flip ? ['w', 'b'] : ['b', 'w'];
    player(top, 70, turn === top); player(bot, BY + BS + 32, turn === bot);
    // Pastki qator: yurish va izohi
    const y = BY + BS + 82;
    // Partiyaning borishi: baho chizig'i yurish bilan birga chizilib boradi
    if (i >= 1 && !(landed && mark && (m.bestSan || record.notes?.[i]))) {
      const n = record.plies.length; const gy = y + 48; const gh = 24; const at = (j) => [BX + BS * j / n, gy - gh * (V.wpOf(record.evals[j] ?? 20) / 50 - 1)]; const last = i + t; x.save(); x.beginPath(); x.moveTo(BX, gy);
      for (let j = 0; j <= Math.floor(last); j++) x.lineTo(...at(j)); const [p1, p2] = [at(Math.floor(last)), at(Math.min(n, Math.floor(last) + 1))]; const z = last % 1; const tip = [p1[0] + (p2[0] - p1[0]) * z, p1[1] + (p2[1] - p1[1]) * z]; x.lineTo(...tip); x.lineTo(tip[0], gy); x.closePath(); x.fillStyle = 'rgba(69,229,154,0.22)'; x.fill();
      x.beginPath(); for (let j = 0; j <= Math.floor(last); j++) x.lineTo(...at(j)); x.lineTo(...tip); x.lineWidth = 2.5; x.lineJoin = 'round'; x.strokeStyle = COL.lime; x.stroke(); x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(BX, gy, BS, 1); x.beginPath(); x.arc(tip[0], tip[1], 5, 0, 7); x.fillStyle = '#fff'; x.fill(); x.restore();
    }
    if (m) {
      const q = landed ? out3(Math.min(1, s)) : 1; x.save(); x.translate(0, (1 - q) * 8); if (landed && mark) { x.globalAlpha = 0.17; V.roundRect(x, BX - 12, y - 24, BS + 24, 48, 14); x.fillStyle = CLS_COL[m.cls]; x.fill(); x.globalAlpha = 1; }
      text(`${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${m.san}${landed ? M.SIGN[m.cls] || '' : ''}`, BX, y, '800 29px LivoX', landed && mark ? CLS_COL[m.cls] : COL.text);
      if (landed && mark) text(M.LABEL[m.cls], BX + BS, y, '800 20px LivoX', CLS_COL[m.cls], 'right');
      if (bad && m.bestSan) { text("Yaxshirog'i: ", BX, y + 40, '700 19px LivoB', COL.muted); text(m.bestSan, BX + x.measureText("Yaxshirog'i: ").width, y + 40, '800 21px LivoX', COL.lime); }
      const note = landed && mark && record.notes?.[i]; if (note) { x.font = '700 17px LivoB'; text(V.fit(x, note, W - BX - 16), BX, y + (bad && m.bestSan ? 66 : 40), '700 17px LivoB', COL.text); }
      x.restore();
    }
    x.restore();
    // Kirish: ikki raqib ikki tomondan chiqadi
    if (o != null && o > 0) {
      x.save(); x.globalAlpha = Math.min(1, o * 1.4) * 0.72; V.roundRect(x, BX, BY, BS, BS, 7); x.fillStyle = '#0b1030'; x.fill(); x.restore(); const q = back(Math.min(1, o)); const mid = BY + BS / 2;
      [[top, -1], [bot, 1]].forEach(([c, side]) => { const p = record.names[c] || {}; x.save(); x.globalAlpha = Math.min(1, o * 1.6); x.translate((1 - q) * side * 320, 0); const yy = mid + side * 104; V.roundRect(x, BX + 34, yy - 46, BS - 68, 92, 22); const z = x.createLinearGradient(0, yy - 46, 0, yy + 46); z.addColorStop(0, c === 'w' ? '#ffffff' : '#3a4a8f'); z.addColorStop(1, c === 'w' ? '#d8def5' : '#222d63'); x.fillStyle = z; x.fill(); x.drawImage(sp[c + 'k'], BX + 46, yy - 36, 70, 70); x.font = '800 27px LivoX'; text(V.fit(x, V.cleanName(p.name), 270), BX + 128, p.rating ? yy - 13 : yy, '800 27px LivoX', c === 'w' ? '#131a3f' : '#fff'); if (p.rating) text(String(p.rating), BX + 128, yy + 20, '700 20px LivoB', c === 'w' ? '#54608f' : '#b9c5f2'); x.restore(); });
      x.save(); x.translate(W / 2, mid); x.scale(q, q); x.beginPath(); x.arc(0, 0, 36, 0, 7); x.fillStyle = COL.lime; x.shadowColor = 'rgba(60,240,150,0.6)'; x.shadowBlur = 20 * k; x.fill(); x.shadowBlur = 0; text('VS', 0, 1, '800 27px LivoX', '#06281a', 'center'); x.restore();
    }
    x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(0, H - 6, W, 6); x.fillStyle = COL.lime; x.fillRect(0, H - 6, W * ((i + 1) / record.plies.length), 6);
    return cv.data();
  };
  // Natija kartasi, g'alabada ustidan rangli qog'ozchalar yog'iladi
  let cardImg = null; const setCard = async (jpeg) => { cardImg = await loadImage(jpeg); };
  const bits = Array.from({ length: 70 }, (_, k) => { const q = (n) => { const v = Math.sin(k * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); }; return { x: q(1) * W, v: 0.75 + q(2) * 0.75, w: 6 + q(3) * 7, h: 9 + q(4) * 8, a: q(5) * 6, s: 3 + q(6) * 9, d: q(7) * 0.25, c: [COL.lime, '#ffd23f', '#3ad1ff', '#ff6b6b', '#ffffff'][k % 5] }; });
  // Foizlar sahnasi: orqada xira tortgan oxirgi holat, oldida ikki halqa. v: 0..1 to'lgani, e: jaranglash effekti, o: paydo bo'lishi
  let scene = null; const accs = accOf(record, viewer);
  const reveal = ({ o, v, e }, neutral) => {
    if (!scene) { scene = createCanvas(PW, PH); scene.getContext('2d').drawImage(cv, 0, 0); }
    x.drawImage(scene, 0, 0, W, H); x.fillStyle = `rgba(9,13,40,${0.96 * o})`; x.fillRect(0, 0, W, H);
    x.save(); x.globalAlpha = o; x.translate(0, (1 - out3(o)) * 40); text("Kim qanchalik aniq o'ynadi?", W / 2, 168, '800 32px LivoX', COL.text, 'center');
    accs.forEach(({ c, acc }, i) => {
      const cx = W / 2 + (i ? 142 : -142); const cy = 372; const R = 104; const now = acc * v[i]; const col = now >= 80 ? COL.lime : now >= 60 ? COL.gold : '#f08a24'; const z = e[i] == null ? 1 : 1 + 0.13 * Math.sin(Math.PI * e[i]); const p = record.names[c] || {};
      x.save(); x.translate(cx, cy);
      if (e[i] != null) { x.globalAlpha = 1 - e[i]; x.strokeStyle = col; x.lineWidth = 8 * (1 - e[i]) + 1; x.beginPath(); x.arc(0, 0, R + 10 + e[i] * 46, 0, Math.PI * 2); x.stroke(); x.fillStyle = '#fff'; for (let j = 0; j < 12; j++) { const an = j * Math.PI / 6; const d = R + 14 + e[i] * (j % 2 ? 58 : 36); x.beginPath(); x.arc(Math.cos(an) * d, Math.sin(an) * d, 5 * (1 - e[i]) + 0.5, 0, 7); x.fill(); } x.globalAlpha = 1; }
      x.scale(z, z); x.lineCap = 'round'; x.lineWidth = 18; x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fillStyle = '#131a3f'; x.fill(); x.strokeStyle = 'rgba(255,255,255,0.10)'; x.stroke();
      if (v[i] > 0) { x.strokeStyle = col; x.beginPath(); x.arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * now / 100); x.stroke(); }
      text(v[i] > 0 ? `${now.toFixed(1)}%` : '?', 0, 2, `800 ${v[i] > 0 ? 46 : 60}px LivoX`, v[i] > 0 ? '#fff' : COL.muted, 'center'); x.restore();
      x.font = '800 25px LivoX'; text(V.fit(x, V.cleanName(p.name), 250), cx, cy + 158, '800 25px LivoX', COL.text, 'center');
      text([neutral ? (c === 'w' ? 'oq' : 'qora') : i ? 'raqib' : 'siz', p.rating].filter(Boolean).join(' · '), cx, cy + 190, '700 18px LivoB', COL.muted, 'center');
    });
    x.restore(); return cv.data();
  };
  const picture = (c = null, up = null) => {
    if (up != null) { const q = out3(up); x.drawImage(scene, 0, 0, W, H); x.fillStyle = 'rgba(9,13,40,0.96)'; x.fillRect(0, 0, W, H); x.drawImage(cardImg, 0, (1 - q) * H, W, H); return cv.data(); }
    x.drawImage(cardImg, 0, 0, W, H);
    if (c != null) for (const o of bits) { const t = Math.max(0, c - o.d); const y = -30 + t * o.v * H * 1.5; if (!t || y > H + 20) continue; x.save(); x.globalAlpha = Math.min(1, (1 - c) * 4); x.translate(o.x + Math.sin(t * o.s + o.a) * 22, y); x.rotate(t * o.s + o.a); x.scale(1, Math.abs(Math.cos(t * o.s * 1.7 + o.a)) * 0.8 + 0.2); x.fillStyle = o.c; x.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); x.restore(); }
    return cv.data();
  };
  return { frame, picture, reveal, setCard, PW, PH, thumb: async () => { const c = createCanvas(240, 320); c.getContext('2d').drawImage(cv, 0, 0, 240, 320); return c.encode('jpeg', 82); } };
};

const write = (s, buf) => new Promise((resolve, reject) => {
  if (s.destroyed) return reject(new Error('ffmpeg yopildi'));
  if (s.write(buf)) return resolve();
  const ok = () => { s.off('close', no); resolve(); }; const no = () => { s.off('drain', ok); reject(new Error('ffmpeg yopildi')); };
  s.once('drain', ok); s.once('close', no);
});

/** record: saqlangan tahlil; card: tahlil kartasi (JPEG). Qaytadi: { mp4, thumb, duration, width, height, sound } */
const render = async (full, { viewer = 'w', card = null, plain = false, sound = process.env.TAHLIL_CLIP_SOUND !== 'off', outDir, name = 'clip', timeout = 90000, neutral = false, notes = null, maxScale = Infinity, lite = false } = {}) => {
  // plain: kunlik limit tugagan, faqat partiyaning o'zi ko'rinadi (belgi, strelka va baho yo'q)
  const record = plain ? { ...full, plies: full.plies.map((p) => ({ ...p, cls: 'good', best: null })), evals: full.evals.map(() => 0) } : notes ? { ...full, notes } : full;
  const bin = V.ffmpegPath(); if (!bin) throw new Error('ffmpeg topilmadi');
  if (!record.plies?.length) throw new Error("yurish yo'q");
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now(); const base = path.join(outDir, name.replace(/[^\w-]/g, '_')); const mp4 = `${base}.mp4`; const wav = `${base}.wav`;
  const P = await makePainter(record, viewer, Math.min(K, maxScale)); if (card) await P.setCard(card);
  const tl = timeline(record, { viewer, card: !!card, neutral });
  if (sound) try { fs.writeFileSync(wav, await S.mix(tl.total, tl.events)); } catch (e) { sound = false; logger.warn(`Partiya videosi ovozsiz: ${e.message}`); }
  // x264: oldinga qarash qisqa, tayanch kadr bitta. Yassi rasmda sifat bir xil, xotira ancha kam
  const ff = spawn(bin, ['-y', '-loglevel', 'error', '-f', 'matroska', '-i', '-', ...(sound ? ['-i', wav, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '112k'] : ['-an']), '-vsync', 'vfr',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', process.env.TAHLIL_X264_PRESET || 'veryfast', '-tune', 'animation', '-crf', '22', '-g', '120', '-x264-params', 'rc-lookahead=8:ref=1:bframes=1:sync-lookahead=0', '-threads', '1', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let err = ''; ff.stderr.on('data', (d) => { err = (err + d).slice(-500); }); ff.stdin.on('error', () => {});
  const done = new Promise((resolve, reject) => { ff.on('error', reject); ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}: ${err.trim()}`)))); }); done.catch(() => {});
  const kill = setTimeout(() => ff.kill('SIGKILL'), timeout);
  try {
    // Pozitsiyalar oldindan: har yurishdan oldingi va keyingi doska
    const chess = new Chess(record.startFen || undefined); const pos = [{ board: chess.board() }];
    for (const p of record.plies) { let mv; try { mv = chess.move(p.san); } catch (_) { break; } let chk = null; if (chess.inCheck()) for (const row of chess.board()) for (const q of row) if (q?.type === 'k' && q.color === chess.turn()) chk = q.square; pos.push({ board: chess.board(), mv, chk }); }
    const loser = (bd) => bd.flat().find((p) => p?.type === 'k' && p.color === (record.result === '1-0' ? 'b' : record.result === '0-1' ? 'w' : chess.turn()))?.square; // yiqiladigan shoh
    const cp = (i) => record.evals[i] ?? 20; let T = 0; let last = null;
    const put = async (buf, d) => { await write(ff.stdin, mkvFrame(Math.round(T * 1000), buf.length)); await write(ff.stdin, buf); T += d; last = buf; };
    await write(ff.stdin, mkvHead(P.PW, P.PH));
    // Server sust bo'lsa oraliq kadrlar siyraklashadi (oldingi kadr uzoqroq turadi): harakat soddaroq, lekin video vaqtida tayyor bo'ladi, ovoz siljimaydi
    const L = tl.frames; const must = L.map((f, j) => !j || f.must || !L[j + 1] || f.d > F * 1.5 || L[j + 1].i !== f.i || !!L[j + 1].card !== !!f.card);
    let rest = must.filter((v) => !v).length; let mustLeft = L.length - rest; let drawn = 0; let acc = 0; const t1 = Date.now();
    for (let j = 0; j < L.length; j++) {
      const f = L[j]; const q = pos[f.i + 1]; if (!f.card && !q) continue;
      if (must[j]) mustLeft--; else {
        const cost = drawn >= 5 ? (Date.now() - t1) / drawn : 0; const room = cost ? (t0 + timeout * 0.6 - Date.now()) / cost - mustLeft : Infinity;
        acc += lite ? 0 : Math.max(0, Math.min(1, room / rest)); rest--; if (acc < 0.999) { T += f.d; continue; } acc -= 1;
      }
      drawn++;
      const buf = f.r ? P.reveal(f.r, neutral) : f.card ? P.picture(f.c ?? null, f.up ?? null) : P.frame({ ...f, before: pos[f.i]?.board, board: q.board, mv: q.mv || null, cp: cp(f.t < 1 ? f.i : f.i + 1), to: f.t < 1 ? cp(f.i + 1) : null, chk: q.chk, kd: f.m == null ? null : loser(q.board), mate: chess.isCheckmate() });
      await put(buf, f.d); await new Promise((r) => setImmediate(r)); // server boshqa ishlarni ham qilsin
    }
    await put(last, 0); ff.stdin.end(); await done;
  } catch (e) { if (Date.now() - t0 >= timeout) K = 1.2; const why = await Promise.race([done.then(() => null, (x) => x), new Promise((r) => setTimeout(r, 300))]); ff.kill('SIGKILL'); fs.unlink(mp4, () => {}); throw /yopildi/.test(e.message) && why ? why : e; } finally { clearTimeout(kill); fs.unlink(wav, () => {}); }
  if (Date.now() - t0 > SLOW_MS && K > 1.2) { K = K > 1.5 ? 1.5 : 1.2; logger.info(`Partiya videosi sekin (${Math.round((Date.now() - t0) / 1000)} s): keyingisi ${W * K}x${H * K}`); }
  const thumb = `${base}.jpg`; fs.writeFileSync(thumb, await P.thumb());
  return { mp4, thumb, duration: tl.total, width: P.PW, height: P.PH, sound };
};

module.exports = { render, scale: () => K, plan, timeline, mkvHead, mkvFrame, write, W, H };
