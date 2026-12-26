// Kutish animatsiyasi (qum soat): node scripts/kutish.js -> public/play/kutish.mp4. Server har safar qayta chizmaydi.
const { spawnSync } = require('child_process');
const path = require('path');
const V = require('../src/play/tahlil/video');
const { createCanvas } = V.canvasLib();
const S = 320; const N = 72; const FPS = 24; const out = path.join(__dirname, '../public/play/kutish.mp4');
const cv = createCanvas(S, S); const x = cv.getContext('2d'); const frames = [];
const glass = () => { // bir pallaning shakli: tepasi keng, bo'g'zi tor
  const p = (s) => { x.moveTo(-46, s * 84); x.lineTo(46, s * 84); x.bezierCurveTo(46, s * 40, 8, s * 22, 5, 0); x.lineTo(-5, 0); x.bezierCurveTo(-8, s * 22, -46, s * 40, -46, s * 84); };
  return p;
};
for (let i = 0; i < N; i++) {
  const t = i / N; const run = Math.min(1, t / 0.72); const spin = t < 0.72 ? 0 : (t - 0.72) / 0.28; const e = spin < 0.5 ? 4 * spin ** 3 : 1 - (2 - 2 * spin) ** 3 / 2;
  const g = x.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, 230); g.addColorStop(0, '#12301c'); g.addColorStop(1, '#07110a'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  // Atrofida aylanuvchi yoy
  x.lineWidth = 6; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,0.07)'; x.beginPath(); x.arc(S / 2, S / 2, 134, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = '#5bea3a'; x.beginPath(); x.arc(S / 2, S / 2, 134, t * Math.PI * 2 - Math.PI / 2, t * Math.PI * 2 - Math.PI / 2 + 1.1); x.stroke();
  x.save(); x.translate(S / 2, S / 2); x.rotate(e * Math.PI); const p = glass();
  x.fillStyle = 'rgba(220,255,225,0.10)'; x.beginPath(); p(-1); p(1); x.fill();
  x.save(); x.beginPath(); p(-1); x.clip(); x.fillStyle = '#ffd23f'; const top = -66 + 62 * run; x.beginPath(); x.moveTo(-60, top); x.quadraticCurveTo(0, top + 10 * Math.sin(run * Math.PI), 60, top); x.lineTo(60, 4); x.lineTo(-60, 4); x.fill(); x.restore();
  x.save(); x.beginPath(); p(1); x.clip(); x.fillStyle = '#ffd23f'; const h = 66 * run; x.beginPath(); x.moveTo(-60, 86); x.lineTo(-60, 84 - h * 0.72); x.quadraticCurveTo(0, 84 - h * 1.28, 60, 84 - h * 0.72); x.lineTo(60, 86); x.fill();
  if (run > 0.01 && run < 0.98) { x.fillRect(-1.8, 0, 3.6, 84); for (let k = 0; k < 5; k++) { const y = ((t * 6 + k / 5) % 1) * 80; x.fillRect(-3 + (k % 3) * 2, y, 2.6, 5); } } x.restore();
  x.strokeStyle = '#dff5e2'; x.lineWidth = 5; x.lineJoin = 'round'; x.beginPath(); p(-1); p(1); x.stroke();
  for (const s of [-1, 1]) { x.fillStyle = '#5bea3a'; V.roundRect(x, -60, s * 92 - 9, 120, 18, 9); x.fill(); }
  x.restore(); frames.push(Buffer.from(cv.data()));
}
const r = spawnSync(V.ffmpegPath(), ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${S}x${S}`, '-r', String(FPS), '-i', '-', '-an', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryslow', '-movflags', '+faststart', out], { input: Buffer.concat(frames), maxBuffer: 1 << 28 });
if (r.status) { console.error(String(r.stderr)); process.exit(1); } console.log(out);
