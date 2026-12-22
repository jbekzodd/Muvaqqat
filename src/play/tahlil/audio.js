/**
 * Video uchun o'zimiz yaratgan yumshoq ovoz (mualliflik huquqi muammosi yo'q):
 *  - fon: sekin akkordlar (Am – F – C – G), past ovozda;
 *  - har yurishda yengil "tiq" (yog'och dona tovushi);
 *  - ajoyib yurishda qo'ng'iroqcha, qo'pol xatoda past "gup";
 *  - oxirida yakuniy akkord.
 * Natija: 16-bit mono WAV (Buffer). Boshqa musiqa kerak bo'lsa: TAHLIL_MUSIC_FILE (video.js).
 */

const RATE = 22050;
const note = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI -> Hz

// Akkordlar (MIDI): Am, F, C, G
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]];

/**
 * events: [{ t (s), kind: 'move'|'capture'|'brilliant'|'blunder'|'mistake'|'end' }]
 */
const synth = (total, events = [], { pad = true } = {}) => {
  const n = Math.ceil(total * RATE);
  const buf = new Float32Array(n);
  // ---- Fon akkordlari ----
  if (pad) {
    const chordLen = 2.4;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      const ci = Math.floor(t / chordLen) % CHORDS.length;
      const local = t % chordLen;
      // Yumshoq kirish/chiqish (keyingi akkordga silliq o'tish)
      const env = Math.min(1, local / 0.6) * Math.min(1, (chordLen - local) / 0.5 + 0.25);
      let s = 0;
      for (const m of CHORDS[ci]) {
        const f = note(m);
        s += Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 2 * t) * 0.12;
      }
      // Bas
      s += Math.sin(2 * Math.PI * note(CHORDS[ci][0] - 12) * t) * 0.5;
      const fadeIn = Math.min(1, t / 0.8); const fadeOut = Math.min(1, (total - t) / 1.2);
      buf[i] += s * env * 0.035 * fadeIn * fadeOut;
    }
  }
  // ---- Hodisa tovushlari ----
  const add = (t0, dur, fn) => {
    const a = Math.floor(t0 * RATE); const b = Math.min(n, a + Math.floor(dur * RATE));
    for (let i = Math.max(0, a); i < b; i++) buf[i] += fn((i - a) / RATE);
  };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (const e of events) {
    if (e.kind === 'move' || e.kind === 'capture') {
      const k = e.kind === 'capture' ? 1.4 : 1;
      add(e.t, 0.06, (x) => (Math.sin(2 * Math.PI * 1150 * x) * 0.5 + rnd() * 0.8) * Math.exp(-x * 90) * 0.22 * k);
      add(e.t, 0.09, (x) => Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 45) * 0.12 * k);
    } else if (e.kind === 'brilliant') {
      [76, 80, 83, 88].forEach((m, j) => add(e.t + j * 0.08, 0.9, (x) => Math.sin(2 * Math.PI * note(m) * x) * Math.exp(-x * 4) * 0.09));
    } else if (e.kind === 'blunder' || e.kind === 'mistake') {
      add(e.t, 0.5, (x) => Math.sin(2 * Math.PI * (110 - x * 60) * x) * Math.exp(-x * 7) * 0.22);
      add(e.t + 0.12, 0.45, (x) => Math.sin(2 * Math.PI * note(e.kind === 'blunder' ? 58 : 62) * x) * Math.exp(-x * 6) * 0.06);
    } else if (e.kind === 'end') {
      [57, 64, 69, 72].forEach((m, j) => add(e.t + j * 0.05, 2.2, (x) => Math.sin(2 * Math.PI * note(m) * x) * Math.exp(-x * 1.6) * 0.07));
    }
  }
  // ---- 16-bit WAV ----
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const gain = peak > 0.9 ? 0.9 / peak : 1;
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf[i] * gain)) * 32767), 44 + i * 2);
  return out;
};

module.exports = { synth, RATE };
