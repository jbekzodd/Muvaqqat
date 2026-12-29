/* Mikrofon ovozini 16 kHz ADPCM bo'lakchalarga aylantiradi (60 ms = 483 bayt, sekundiga 8 KB). Alohida oqimda ishlaydi: doska qotmaydi. */
const RATE = 16000; const N = 960;
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
class Ovoz extends AudioWorkletProcessor {
  constructor() { super(); this.k = sampleRate / RATE; this.pos = 0; this.sum = 0; this.cnt = 0; this.buf = new Int16Array(N); this.n = 0; this.pred = 0; this.i = 0; this.quiet = 0; }
  push(v) {
    this.buf[this.n++] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    if (this.n < N) return;
    let top = 0; for (let j = 0; j < N; j++) top = Math.max(top, Math.abs(this.buf[j]));
    this.n = 0; this.quiet = top < 160 ? this.quiet + 1 : 0; if (this.quiet > 12) return; // jimlikda hech narsa yuborilmaydi
    const out = new Uint8Array(3 + N / 2); let p = this.pred; let i = this.i; out[0] = p & 255; out[1] = (p >> 8) & 255; out[2] = i;
    for (let j = 0; j < N; j++) {
      const s = STEP[i]; let d = this.buf[j] - p; let c = 0; if (d < 0) { c = 8; d = -d; }
      let q = s >> 3; if (d >= s) { c |= 4; d -= s; q += s; } if (d >= s >> 1) { c |= 2; d -= s >> 1; q += s >> 1; } if (d >= s >> 2) { c |= 1; q += s >> 2; }
      p = Math.max(-32768, Math.min(32767, c & 8 ? p - q : p + q)); i = Math.max(0, Math.min(88, i + IDX[c & 7])); out[3 + (j >> 1)] |= j & 1 ? c << 4 : c;
    }
    this.pred = p; this.i = i; this.port.postMessage(out.buffer, [out.buffer]);
  }
  process(inputs) {
    const x = inputs[0]?.[0]; if (!x) return true;
    for (let j = 0; j < x.length; j++) { this.sum += x[j]; this.cnt++; this.pos += 1; if (this.pos >= this.k) { this.pos -= this.k; this.push(this.sum / this.cnt); this.sum = 0; this.cnt = 0; } }
    return true;
  }
}
registerProcessor('livo-ovoz', Ovoz);
