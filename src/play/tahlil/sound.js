/**
 * Shaxmat tovushlari: video ham, ilova ham shu yerdagi bitta manbadan oladi. Hammasi o'zimizniki, namuna yozuv yo'q.
 *
 * Og'ir yog'och dona taxtaga qo'yilganda aslida to'rt narsa eshitiladi, shu yerda ham shunday yig'iladi:
 *   1) namat tagning taxtaga tegishi (juda qisqa, yumshoq "tk");
 *   2) donaning o'z jarangi (qisqa, balandroq yog'och tovushi);
 *   3) taxtaning past sadosi ("tuk");
 *   4) dona sal chayqalib o'rnashishi (10-25 ms dan keyin ikkinchi, sekinroq tegish) va xonaning yengil aks sadosi.
 *
 * Yurish, olish, rokirovka, shoh, mot, yutish, yutqazish va durang: har birining o'z tovushi bor.
 * public/play/sfx ichidagi fayllar scripts/ovoz-yasa.js bilan shu yerdan yaratiladi.
 */
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const RATE = 44100; const TAU = 2 * Math.PI; const SFX = path.join(__dirname, '..', '..', '..', 'public', 'play', 'sfx');
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const make = (dur, fn) => { const n = Math.ceil(dur * RATE); const b = new Float32Array(n); const tail = Math.min(n, Math.round(0.006 * RATE)); for (let i = 0; i < n; i++) b[i] = fn(i / RATE, i) * Math.min(1, (n - i) / tail); return b; };
const noise = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; }; };
const low = (rnd, k) => { let y = 0; return () => { y += k * (rnd() - y); return y; }; };
const add = (to, s, at = 0, v = 1) => { const a = Math.round(at * RATE); for (let i = 0; i < s.length && a + i < to.length; i++) if (a + i >= 0) to[a + i] += s[i] * v; return to; };

// Xona: bir necha erta qaytish va qisqa so'nuvchi iz. Quruq "chiq" o'rniga stol ustidagi tovush chiqadi
const room = (s, wet = 0.2, tail = 0.16) => {
  const out = new Float32Array(s.length + Math.round(tail * RATE)); add(out, s);
  for (const [d, g] of [[0.0071, 0.5], [0.0113, -0.42], [0.0174, 0.34], [0.0239, -0.27], [0.0331, 0.2], [0.0447, -0.14], [0.0593, 0.1]]) {
    let y = 0; const a = Math.round(d * RATE); for (let i = 0; i < s.length && a + i < out.length; i++) { y += 0.32 * (s[i] - y); out[a + i] += y * g * wet; }
  }
  return out;
};

// Bitta tegish. size: dona kattaligi (shoh, rux past tovushli), hard: qanchalik kuchli qo'yilgani
const touch = (size, hard, seed) => {
  const r = noise(seed); const felt = low(r, 0.22); const click = low(noise(seed + 7), 0.7); const j = (k) => 1 + ((seed * (k + 3)) % 17 - 8) * 0.0035;
  const body = [[1180, 0.5, 78], [1910, 0.34, 120], [3020, 0.17, 175], [4350, 0.07, 240]]; const board = [[172, 0.62, 30], [268, 0.5, 41], [431, 0.36, 56], [655, 0.22, 74]];
  return make(0.2, (t) => {
    let s = 0;
    for (let k = 0; k < 4; k++) { const [f, a, d] = body[k]; s += Math.sin(TAU * f * j(k) / size * t) * a * Math.exp(-t * d) * hard; }
    for (let k = 0; k < 4; k++) { const [f, a, d] = board[k]; s += Math.sin(TAU * f * j(k + 4) / Math.sqrt(size) * t + 0.4) * a * Math.exp(-t * d); }
    return (s * 0.42 + felt() * 1.5 * Math.exp(-t * 210) + click() * 0.42 * hard * Math.exp(-t * 900)) * Math.min(1, t / 0.0009);
  });
};
// Dona qo'yildi: asosiy tegish va o'rnashish
const place = (size, hard, seed, gap = 0.017) => { const b = new Float32Array(Math.round(0.26 * RATE)); add(b, touch(size, hard, seed)); add(b, touch(size * 0.93, hard * 0.6, seed + 31), gap, 0.26); add(b, touch(size * 0.9, hard * 0.4, seed + 57), gap * 2.1, 0.1); return room(b); };
// Olingan dona boshqasiga urilib, chetga qo'yiladi: ikki yog'ochning quruq "taq"i
const clack = (seed) => { const r = low(noise(seed), 0.8); return make(0.14, (t) => { let s = 0; for (const [f, a, d] of [[1460, 0.6, 62], [2330, 0.5, 84], [3710, 0.3, 120], [5150, 0.14, 170]]) s += Math.sin(TAU * f * (1 + (seed % 7) * 0.006) * t) * a * Math.exp(-t * d); return (s * 0.4 + r() * 0.6 * Math.exp(-t * 520)) * Math.min(1, t / 0.0005); }); };
// Taxta ustida sirg'alish (rokirovkadagi rux)
const slide = (dur, seed) => { const a = low(noise(seed), 0.3); const b = low(noise(seed + 3), 0.05); return make(dur, (t) => (a() - b()) * 0.32 * Math.sin(Math.PI * Math.min(1, t / dur)) ** 0.7); };
// Yiqilgan shoh: urilib, dumalab to'xtaydi
const topple = (seed) => { const b = new Float32Array(Math.round(1.05 * RATE)); add(b, touch(1.35, 1.25, seed), 0, 1.15); add(b, clack(seed + 1), 0.004, 0.5); [[0.12, 0.62], [0.205, 0.42], [0.268, 0.3], [0.316, 0.2], [0.353, 0.13], [0.382, 0.08]].forEach(([t, v], k) => { add(b, touch(1.1 - k * 0.03, 0.9, seed + 11 * k), t, v); add(b, clack(seed + 5 * k), t, v * 0.25); }); return room(b, 0.3, 0.2); };

// Tor va urma cholg'uga o'xshash iliq nota (natija kuylari uchun)
const string = (n, dur, v) => { const f = hz(n); return make(dur, (t) => { let s = 0; for (let k = 1; k <= 7; k++) s += Math.sin(TAU * f * k * Math.sqrt(1 + 0.00035 * k * k) * t) / k ** 1.25 * Math.exp(-t * (1.6 + k * 1.15) * (1.4 / dur)); return s * v * Math.min(1, t / 0.003); }); };
const glass = (n, dur, v) => { const f = hz(n); return make(dur, (t) => v * (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 7) + 0.18 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 14)) * Math.exp(-t / (dur * 0.26)) * Math.min(1, t / 0.0015)); };
const drum = (f0, dur, v) => { const r = low(noise(17), 0.2); return make(dur, (t) => Math.tanh((Math.sin(TAU * (f0 * t + 9 * (1 - Math.exp(-t * 16)))) * 1.9 * Math.exp(-t * 7) + r() * 1.5 * Math.exp(-t * 26)) * 1.2) * v * Math.min(1, t / 0.001)); };
const song = (dur, parts) => { const b = new Float32Array(Math.round(dur * RATE)); for (const [s, t, v = 1] of parts) add(b, s, t, v); return room(b, 0.42, 0.3); };

let bank = null;
const sounds = () => {
  if (bank) return bank;
  const join = (dur, ...p) => { const b = new Float32Array(Math.round(dur * RATE)); for (const [s, t, v] of p) add(b, s, t, v); return b; };
  bank = {
    move: [place(1, 0.85, 11), place(1.07, 0.75, 29), place(0.94, 0.9, 43), place(1.13, 0.8, 71)],
    heavy: [place(1.3, 0.95, 83), place(1.38, 0.9, 97)], // rux, farzin, shoh
    capture: [join(0.42, [room(clack(5)), 0, 0.95], [place(1.05, 1.15, 13), 0.034, 1.05], [room(touch(0.95, 0.6, 61)), 0.17, 0.3]), join(0.42, [room(clack(9)), 0, 0.9], [place(1.16, 1.1, 37), 0.041, 1.05], [room(touch(1, 0.6, 67)), 0.19, 0.28])],
    castle: [join(0.62, [place(1.36, 0.95, 101), 0, 0.95], [slide(0.17, 19), 0.07, 0.9], [place(1.26, 1.05, 113), 0.235, 1.05])],
    check: [join(1, [place(1.05, 1, 19), 0, 1], [glass(86, 0.8, 0.17), 0.045, 1], [glass(93, 0.7, 0.12), 0.115, 1])],
    mate: [join(2.4, [place(1.1, 1.2, 23), 0, 1], [drum(62, 1, 0.55), 0.02, 1], [glass(74, 1.4, 0.13), 0.06, 1], [glass(79, 1.4, 0.13), 0.15, 1], [topple(3), 0.5, 1.05])],
    fall: [topple(47)],
    mistake: [make(0.42, (t) => Math.tanh((Math.sin(TAU * (150 * t - 38 * t * t)) + 0.4 * Math.sin(TAU * (301 * t - 76 * t * t))) * 1.5 * Math.exp(-t * 9)) * 0.42 * Math.min(1, t / 0.003))],
    blunder: [join(1.1, [drum(54, 1, 0.62), 0, 1], [clack(3), 0.004, 0.55], [make(0.7, (t) => Math.sin(TAU * (233 * t - 95 * t * t)) * 0.2 * Math.exp(-t * 5) * Math.min(1, t / 0.01)), 0.05, 1])],
    brilliant: [join(2, [glass(83, 1.5, 0.2), 0, 1], [glass(88, 1.5, 0.2), 0.07, 1], [glass(92, 1.6, 0.18), 0.14, 1], [glass(95, 1.8, 0.17), 0.21, 1])],
    win: [song(3.4, [[drum(66, 0.8, 0.4), 0], [string(60, 1.4, 0.2), 0], [string(64, 1.4, 0.2), 0.13], [string(67, 1.4, 0.2), 0.26], [drum(72, 0.8, 0.42), 0.42], [string(72, 2.6, 0.26), 0.42], [string(76, 2.6, 0.2), 0.45], [string(79, 2.6, 0.19), 0.48], [string(48, 2.6, 0.24), 0.42], [glass(96, 1.6, 0.08), 0.62], [glass(100, 1.6, 0.07), 0.74], [glass(103, 1.8, 0.07), 0.86]])],
    loss: [song(3, [[string(64, 1.6, 0.23), 0], [string(60, 1.7, 0.22), 0.3], [string(57, 2.3, 0.23), 0.62], [string(45, 2.3, 0.25), 0.62], [string(52, 2.2, 0.15), 0.66], [drum(50, 1, 0.25), 0.62]])],
    draw: [song(2.4, [[string(62, 1.5, 0.21), 0], [string(69, 1.5, 0.19), 0.18], [string(62, 1.9, 0.2), 0.42], [string(67, 1.9, 0.17), 0.45], [string(50, 1.9, 0.2), 0.42]])],
    start: [join(0.9, [place(1, 0.8, 11), 0, 0.8], [place(1.07, 0.8, 29), 0.12, 0.8], [glass(84, 0.7, 0.13), 0.24, 1], [glass(91, 0.6, 0.1), 0.32, 1])],
    pop: [join(0.4, [glass(88, 0.3, 0.16), 0, 1], [glass(93, 0.3, 0.13), 0.05, 1])],
  };
  // Foiz sanalishi: har qadamda sal balandroq "ting", oxirida uzun jarang (ikkinchisi balandroq)
  bank.tick = Array.from({ length: 16 }, (_, i) => glass(76 + i, 0.16, 0.2));
  bank.ding = [0, 5].map((u) => join(1.5, [glass(88 + u, 1.4, 0.2), 0, 1], [glass(95 + u, 1.3, 0.14), 0.05, 1], [glass(100 + u, 1.2, 0.1), 0.1, 1]));
  // Balandliklar tenglanadi: yurish kuyga nisbatan yo'qolib ketmasin
  const peak = { move: 0.62, heavy: 0.68, capture: 0.8, castle: 0.72, check: 0.72, mate: 0.86, fall: 0.7, mistake: 0.5, blunder: 0.8, brilliant: 0.6, win: 0.78, loss: 0.62, draw: 0.58, start: 0.6, pop: 0.45, tick: 0.3, ding: 0.62 };
  for (const [k, list] of Object.entries(bank)) for (const s of list) { let m = 0; for (const v of s) m = Math.max(m, Math.abs(v)); const g = peak[k] / m; for (let i = 0; i < s.length; i++) s[i] *= g; }
  return bank;
};

const wavOf = (L, R = L) => {
  const n = L.length; const out = Buffer.alloc(44 + n * 4); const soft = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28)));
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 4, 40);
  const pcm = new Int16Array(out.buffer, out.byteOffset + 44, n * 2); for (let i = 0; i < n; i++) { pcm[i * 2] = soft(L[i]) * 32767; pcm[i * 2 + 1] = soft(R[i]) * 32767; }
  return out;
};

/** events: [{ t, kind, big }] -> 16-bit stereo WAV. kind: move|capture|castle|check|mate|mistake|blunder|brilliant|resign|win|loss|draw; big: og'ir dona */
const mix = async (total, events) => {
  const n = Math.ceil(total * RATE); const L = new Float32Array(n); const R = new Float32Array(n); const B = sounds(); let k = 0;
  const vol = { move: 1, capture: 1, castle: 1, check: 1, mate: 1, mistake: 0.75, blunder: 0.8, brilliant: 0.85, resign: 1, win: 0.95, loss: 0.95, draw: 0.95 };
  for (const e of events) {
    const list = B[e.kind === 'resign' ? 'fall' : e.kind === 'move' && e.big ? 'heavy' : e.kind]; if (!list) continue;
    const s = list[(e.n ?? k) % list.length]; const p = ['move', 'capture'].includes(e.kind) ? (k++ % 2 ? 0.12 : -0.12) : 0; const v = vol[e.kind] ?? 1; const a = Math.round((e.t + (['mistake', 'blunder', 'brilliant'].includes(e.kind) ? 0.05 : 0)) * RATE);
    const l = v * (1 - Math.max(0, p)); const r = v * (1 + Math.min(0, p)); for (let i = 0; i < s.length && a + i < n; i++) { L[a + i] += s[i] * l; R[a + i] += s[i] * r; }
  }
  return wavOf(L, R);
};

// Ilova uchun fayllar: nom -> tovush
const FILES = { move: ['move', 0], move2: ['move', 1], move3: ['move', 2], move4: ['move', 3], heavy: ['heavy', 0], capture: ['capture', 0], capture2: ['capture', 1], castle: ['castle', 0], check: ['check', 0], mate: ['mate', 0], fall: ['fall', 0], win: ['win', 0], loss: ['loss', 0], draw: ['draw', 0], start: ['start', 0], pop: ['pop', 0] };
const writeFiles = async (bin, dir = SFX) => {
  for (const [name, [k, i]] of Object.entries(FILES)) {
    const wav = wavOf(sounds()[k][i]);
    await new Promise((ok, no) => { const p = spawn(bin, ['-y', '-v', 'error', '-i', '-', '-ac', '1', '-b:a', '96k', path.join(dir, `${name}.mp3`)], { stdio: ['pipe', 'ignore', 'inherit'] }); p.on('error', no); p.on('close', (c) => (c ? no(new Error(name)) : ok())); p.stdin.end(wav); });
  }
  return Object.keys(FILES).map((n) => [n, fs.statSync(path.join(dir, `${n}.mp3`)).size]);
};
module.exports = { mix, sounds, writeFiles, FILES, RATE };
