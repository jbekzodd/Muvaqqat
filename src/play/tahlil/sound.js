/**
 * Partiya videosining ovozi. Hammasi o'zimizniki: tovushlar shu yerda formula bilan yaratiladi (namuna yo'q),
 * yakuniy kuylar public/play/sfx (LIVO uchun noldan yozilgan, README.md ga qarang).
 *  yurish: yog'och donaning yumshoq "tiq"i; olish: ikki "taq"; rokirovka: ketma-ket ikki "tiq"; shoh: "tiq" va qo'ng'iroqcha;
 *  xato: past "bup", qo'pol xato: "bang"; ajoyib yurish: jaranglagan "ring"; taslim: "di-di-di-ding"; oxiri: natija kuyi.
 */
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const RATE = 44100; const TAU = 2 * Math.PI; const SFX = path.join(__dirname, '..', '..', '..', 'public', 'play', 'sfx');
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const make = (dur, fn) => { const n = Math.ceil(dur * RATE); const b = new Float32Array(n); const tail = Math.min(n, Math.round(0.004 * RATE)); for (let i = 0; i < n; i++) b[i] = fn(i / RATE, i) * Math.min(1, (n - i) / tail); return b; };
const noise = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; }; };
// Shovqinni yumshatish: yuqori chastotani kesadi
const low = (rnd, k) => { let y = 0; return () => { y += k * (rnd() - y); return y; }; };

// Yog'och dona taxtaga tegishi: bir necha tez so'nuvchi rezonans + qisqa "chirt" + taxtaning past sadosi
const knock = (pitch, hard, seed) => {
  const r = low(noise(seed), 0.45); const modes = [[410, 1, 62], [905, 0.62, 95], [1630, 0.34, 140], [2790, 0.16, 210]];
  return make(0.16, (t) => { let s = 0; for (const [f, a, d] of modes) s += Math.sin(TAU * f * pitch * t) * a * Math.exp(-t * d); return (s * 0.34 + r() * 1.1 * Math.exp(-t * 260) * hard + Math.sin(TAU * 128 * pitch * t) * 0.5 * Math.exp(-t * 38)) * Math.min(1, t / 0.0006); });
};
const bell = (n, dur, v) => { const f = hz(n); return make(dur, (t) => v * Math.sin(TAU * f * t + 1.5 * Math.exp(-t / 0.22) * Math.sin(TAU * 2.756 * f * t)) * Math.exp(-t / (dur * 0.32)) * Math.min(1, t / 0.002)); };
let bank = null;
const sounds = () => {
  if (bank) return bank;
  const rb = low(noise(99), 0.16); const rs = low(noise(41), 0.5);
  bank = {
    tik: [knock(1, 0.8, 11), knock(1.06, 0.7, 23), knock(0.95, 0.85, 37), knock(1.11, 0.75, 53)],
    taq: [knock(0.82, 1.5, 61), knock(0.88, 1.4, 71)],
    // tanh: past ovozga o'rta tovushlar qo'shiladi, aks holda telefon karnayida eshitilmaydi
    bang: make(0.95, (t) => Math.tanh((Math.sin(TAU * (58 * t + 11 * (1 - Math.exp(-t * 13)))) * 2.4 * Math.exp(-t * 6) + rb() * 2.6 * Math.exp(-t * 10) + rs() * 0.7 * Math.exp(-t * 60)) * 1.3) * 0.62 * Math.min(1, t / 0.001)),
    bup: make(0.4, (t) => Math.tanh(Math.sin(TAU * (118 * t + 6 * (1 - Math.exp(-t * 20)))) * 2 * Math.exp(-t * 11)) * 0.5 * Math.min(1, t / 0.002)),
    ding: bell(88, 0.7, 0.2),
    ring: [bell(83, 1.5, 0.3), bell(88, 1.5, 0.3), bell(92, 1.7, 0.28), bell(95, 1.9, 0.26)],
    di: [bell(79, 0.35, 0.3), bell(83, 0.35, 0.3), bell(86, 0.35, 0.3), bell(91, 1.3, 0.32)],
  };
  return bank;
};

// Kuylar bir marta ochiladi (mp3 -> 44.1 kHz stereo), keyin xotirada turadi
const tunes = new Map();
const tune = (name, bin) => {
  if (!tunes.has(name)) tunes.set(name, new Promise((resolve, reject) => {
    const p = spawn(bin, ['-v', 'error', '-i', path.join(SFX, `${name}.mp3`), '-f', 's16le', '-ar', String(RATE), '-ac', '2', '-'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }); const out = [];
    p.stdout.on('data', (d) => out.push(d)); p.on('error', reject); p.on('close', (c) => { const b = Buffer.concat(out); c === 0 && b.length ? resolve(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)))) : reject(new Error(`kuy ochilmadi: ${name}`)); });
  }).catch((e) => { tunes.delete(name); throw e; }));
  return tunes.get(name);
};

/** events: [{ t, kind: move|capture|castle|check|mistake|blunder|brilliant|resign|win|loss|draw }] -> 16-bit stereo WAV */
const mix = async (total, events, bin) => {
  const n = Math.ceil(total * RATE); const L = new Float32Array(n); const R = new Float32Array(n); const B = sounds(); let k = 0;
  const put = (t, s, v = 1, pan = 0) => { const a = Math.round(t * RATE); const l = v * (1 - Math.max(0, pan)); const r = v * (1 + Math.min(0, pan)); for (let i = 0; i < s.length && a + i < n; i++) { L[a + i] += s[i] * l; R[a + i] += s[i] * r; } };
  for (const e of events) {
    const tik = B.tik[k % 4]; const p = k++ % 2 ? 0.12 : -0.12;
    if (e.kind === 'move') put(e.t, tik, 0.95, p);
    else if (e.kind === 'capture') { put(e.t, B.taq[k % 2], 1, p); put(e.t + 0.052, tik, 0.6, p); }
    else if (e.kind === 'castle') { put(e.t - 0.04, tik, 0.9, p); put(e.t + 0.1, B.tik[(k + 1) % 4], 0.95, -p); }
    else if (e.kind === 'check') put(e.t + 0.03, B.ding, 0.8);
    else if (e.kind === 'mistake') put(e.t + 0.02, B.bup, 0.8);
    else if (e.kind === 'blunder') put(e.t + 0.01, B.bang, 0.68);
    else if (e.kind === 'brilliant') B.ring.forEach((s, j) => put(e.t + 0.03 + j * 0.075, s, 0.85, -0.3 + j * 0.2));
    else if (e.kind === 'resign') B.di.forEach((s, j) => put(e.t + j * 0.11, s, 0.75, -0.2 + j * 0.13));
    else { const s = await tune({ win: 'galaba', loss: 'maglubiyat', draw: 'durang' }[e.kind], bin); const a = Math.round(e.t * RATE); for (let i = 0; i * 2 + 1 < s.length && a + i < n; i++) { L[a + i] += s[i * 2] / 32768 * 0.85; R[a + i] += s[i * 2 + 1] / 32768 * 0.85; } }
  }
  const out = Buffer.alloc(44 + n * 4); const soft = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28)));
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  const pcm = new Int16Array(out.buffer, out.byteOffset + 44, n * 2); for (let i = 0; i < n; i++) { pcm[i * 2] = soft(L[i]) * 32767; pcm[i * 2 + 1] = soft(R[i]) * 32767; }
  return out;
};
module.exports = { mix, RATE };
