// LIVO kutish stikeri: toychoq ot -> o'sadi -> toj kiygan chempion. 512x512, 3 soniya, shaffof fon (Telegram video stiker: WEBM VP9, 256 KB gacha)
// node scripts/stiker/chiz.js -> public/play/ot-stiker.webm (server har safar chizmaydi)
const fs = require('fs'); const path = require('path'); const { spawnSync } = require('child_process');
const V = require('../../src/play/tahlil/video'); const { createCanvas, loadImage } = V.canvasLib();
const S = 512, FPS = 30, N = 90; const out = process.argv[2] || path.join(__dirname, '../../public/play/ot-stiker.webm');
const ease = (t) => 1 - (1 - t) ** 3; const back = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)); const seg = (i, a, b) => cl((i - a) / (b - a));
(async () => {
  const sprite = async (k) => { // oq stiker hoshiyasi bilan
    const im = await loadImage(fs.readFileSync(path.join(__dirname, `ot_${k}.svg`))); const Z = 640; const sil = createCanvas(Z, Z); const s = sil.getContext('2d'); s.drawImage(im, 20, 20, 600, 600); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#fff'; s.fillRect(0, 0, Z, Z);
    const c = createCanvas(Z, Z); const x = c.getContext('2d'); for (let a = 0; a < 40; a++) x.drawImage(sil, Math.cos(a * Math.PI / 20) * 14, Math.sin(a * Math.PI / 20) * 14); x.drawImage(im, 20, 20, 600, 600); return c;
  };
  const SP = { q: await sprite('q'), g: await sprite('g'), o: await sprite('o') };
  const cv = createCanvas(S, S); const x = cv.getContext('2d'); const fr = [];
  const FLOOR = 470;
  // h: bo'yi (px), y: sakrash, sq: ezilish (1 = oddiy), r: qiyalik
  const horse = (k, h, y, sq, r, a = 1) => { const z = h / 0.93; x.save(); x.globalAlpha = a; x.translate(256, FLOOR - y); x.rotate(r); x.scale(2 - sq, sq); x.drawImage(SP[k], -z / 2 - z * 0.02, -z * 0.985, z, z); x.restore(); };
  const shadow = (w, y) => { x.save(); x.globalAlpha = 0.22 * (1 - cl(y / 160)); x.fillStyle = '#04150a'; x.beginPath(); x.ellipse(256, FLOOR + 4, w * (1 - cl(y / 400)), 13, 0, 0, 7); x.fill(); x.restore(); };
  const star = (px, py, r, rot, col) => { x.save(); x.translate(px, py); x.rotate(rot); x.fillStyle = col; x.beginPath(); for (let k = 0; k < 8; k++) { const q = k % 2 ? r * 0.34 : r; x[k ? 'lineTo' : 'moveTo'](Math.cos(k * Math.PI / 4) * q, Math.sin(k * Math.PI / 4) * q); } x.closePath(); x.fill(); x.restore(); };
  const burst = (t, cy, col, R) => { if (t <= 0 || t >= 1) return; x.save(); x.globalAlpha = 1 - t; x.strokeStyle = col; x.lineWidth = 16 * (1 - t) + 2; x.beginPath(); x.arc(256, cy, R * (0.4 + ease(t) * 0.75), 0, 7); x.stroke(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + 0.3; const d = R * (0.45 + ease(t) * 0.85); star(256 + Math.cos(a) * d, cy + Math.sin(a) * d, 20 * (1 - t) + 4, a, col); } x.restore(); };
  const crown = (cx, cy, w, r) => { x.save(); x.translate(cx, cy); x.rotate(r); const p = () => { x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(-w * 0.56, -w * 0.5); x.lineTo(-w * 0.26, -w * 0.24); x.lineTo(0, -w * 0.64); x.lineTo(w * 0.26, -w * 0.24); x.lineTo(w * 0.56, -w * 0.5); x.lineTo(w / 2, 0); x.closePath(); };
    x.lineJoin = 'round'; p(); x.strokeStyle = '#fff'; x.lineWidth = 26; x.stroke(); p(); x.strokeStyle = '#4a2a00'; x.lineWidth = 9; x.stroke(); const g = x.createLinearGradient(0, -w * 0.6, 0, 0); g.addColorStop(0, '#fff3a6'); g.addColorStop(1, '#ffb400'); x.fillStyle = g; x.fill();
    for (const [a, b, c] of [[-0.56, -0.5, '#ff5a5a'], [0, -0.64, '#3ad1ff'], [0.56, -0.5, '#ff5a5a']]) { x.beginPath(); x.arc(a * w, b * w, w * 0.075, 0, 7); x.fillStyle = c; x.fill(); x.lineWidth = 4; x.strokeStyle = '#4a2a00'; x.stroke(); } x.fillStyle = '#d98a00'; x.fillRect(-w * 0.44, -w * 0.13, w * 0.88, w * 0.05); x.restore(); };
  const rays = (a, rot) => { x.save(); x.globalAlpha = a; x.translate(256, 262); x.rotate(rot); for (let k = 0; k < 12; k++) { x.rotate(Math.PI / 6); const g = x.createLinearGradient(0, 0, 0, -250); g.addColorStop(0, 'rgba(91,234,58,0.95)'); g.addColorStop(1, 'rgba(91,234,58,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(-10, -60); x.lineTo(-34, -250); x.lineTo(34, -250); x.lineTo(10, -60); x.fill(); } x.restore(); };
  const hop = (t, h) => ({ y: Math.sin(Math.PI * t) * h, sq: t < 0.12 || t > 0.9 ? 0.86 : 1.05 });
  for (let i = 0; i < N; i++) {
    x.clearRect(0, 0, S, S); 
    if (i < 26) { // toychoq: ikki marta sakraydi
      const a = i < 13 ? hop(i / 13, 60) : hop((i - 13) / 13, 78); const inn = i < 4 ? back(seg(i, -1, 4)) : 1; shadow(62, a.y); horse('q', 190 * inn, a.y, a.sq, Math.sin(i / 13 * Math.PI) * 0.1);
    } else if (i < 52) { // o'sadi, yashil
      const t = seg(i, 26, 34); const h = 190 + 125 * back(t); const j = i > 36 ? hop(seg(i, 37, 51), 66) : { y: 0, sq: 1 + 0.12 * Math.sin(t * Math.PI * 2) }; shadow(92, j.y); horse('g', h, j.y, j.sq, i > 36 ? Math.sin(seg(i, 37, 51) * Math.PI * 2) * 0.09 : 0); burst(seg(i, 25, 40), 330, '#5bea3a', 170);
    } else { // chempion: oltin, toj tushadi, nurlar
      const t = seg(i, 52, 61); const bye = seg(i, 86, 90); const k = 1 - bye * bye * 0.55; const h = (315 + 75 * back(t)) * k; rays(0.75 * ease(seg(i, 55, 64)) * (1 - bye), i * 0.022);
      const bob = i > 66 ? Math.abs(Math.sin((i - 66) / 10 * Math.PI)) * 9 : 0; const sq = 1 + (t < 1 ? 0.1 * Math.sin(t * Math.PI * 2) : 0) - (i > 65 && i < 69 ? 0.06 : 0); shadow(112 * k, bob); horse('o', h, bob, sq, 0, 1 - bye * 0.4); burst(seg(i, 51, 67), 280, '#ffd23f', 215);
      const d = seg(i, 58, 66); if (d > 0) { const top = FLOOR - h * 1.0 * sq - bob; crown(256 + 12 * k, top + 34 * k - (1 - ease(d)) * 150, 118 * k, 0.1 + (1 - ease(d)) * 0.7); }
      for (let q = 0; q < 6; q++) { const w = Math.sin(i * 0.35 + q * 1.9); if (t >= 1 && w > 0) star([70, 442, 96, 420, 52, 462][q], [150, 130, 330, 300, 240, 220][q], 26 * w * (1 - bye), i * 0.05, q % 2 ? '#ffffff' : '#ffd23f'); }
    }
    fr.push(Buffer.from(x.getImageData(0, 0, S, S).data));
  }
  const raw = Buffer.concat(fr); const run = (args) => { const r = spawnSync(V.ffmpegPath(), ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${S}x${S}`, '-r', String(FPS), '-i', '-', ...args], { input: raw, maxBuffer: 1 << 28 }); if (r.status) throw new Error(String(r.stderr)); };
  for (const br of [400, 350]) { run(['-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', `${br}k`, '-maxrate', `${br * 1.3}k`, '-bufsize', `${br}k`, '-deadline', 'good', '-cpu-used', '1', '-t', '3', out]); const z = fs.statSync(out).size; console.log(br, z); if (z < 250 * 1024) break; }
})().catch((e) => { console.error(e); process.exit(1); });
