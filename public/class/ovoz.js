/**
 * Ovozning zaxira yo'li.
 *
 * Odatda ovoz va kamera ustoz bilan o'quvchi telefoni orasida to'g'ridan-to'g'ri yuradi. Mobil internet ko'pincha bunga
 * yo'l qo'ymaydi: o'quvchi darsga kiradi, lekin ustozni eshitmaydi (28-dekabr darsi). Shunda ovoz dars xonasining o'z
 * ulanishi (/class/ws) orqali boradi: doska ishlayotgan bo'lsa, ovoz ham yetadi. Kamera bu yo'ldan yuborilmaydi.
 */
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
export const decode = (b) => {
  let p = ((b[0] | (b[1] << 8)) << 16) >> 16; let i = Math.min(88, b[2]); const out = new Float32Array((b.length - 3) * 2);
  for (let j = 0; j < out.length; j++) {
    const c = j & 1 ? b[3 + (j >> 1)] >> 4 : b[3 + (j >> 1)] & 15; const s = STEP[i];
    let q = s >> 3; if (c & 4) q += s; if (c & 2) q += s >> 1; if (c & 1) q += s >> 2;
    p = Math.max(-32768, Math.min(32767, c & 8 ? p - q : p + q)); i = Math.max(0, Math.min(88, i + IDX[c & 7])); out[j] = p / 32768;
  }
  return out;
};

/** o.send(ArrayBuffer): serverga; o.blocked(): telefon ovozni bosishsiz ijro etmadi */
export const createVoice = (o) => {
  let ac = null; let mod = null; let mic = null; const lanes = new Map(); // pid -> { next, gain, dest }
  const ctx = () => { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.onstatechange = () => { if (ac.state === 'running') o.running?.(); }; } return ac; };
  const lane = (pid) => {
    let l = lanes.get(pid); if (l) return l; const a = ctx();
    l = { next: 0, at: 0, gain: a.createGain(), dest: a.createMediaStreamDestination() }; l.gain.connect(a.destination); l.gain.connect(l.dest); lanes.set(pid, l); return l;
  };
  const stopMic = () => { if (!mic) return; try { mic.src.disconnect(); mic.node.disconnect(); mic.node.port.onmessage = null; } catch (_) { /* yopilgan */ } mic = null; };
  return {
    got: 0,
    async resume() { try { await ctx().resume(); } catch (_) { /* bosish kerak */ } return ac.state === 'running'; },
    /** Mikrofonni zaxira yo'lga ulash (track) yoki uzish (null) */
    async mic(track) {
      if (mic?.track === track) return; stopMic(); if (!track) return;
      const a = ctx(); const me = mic = { track }; a.resume?.().catch(() => {});
      try { mod = mod || a.audioWorklet.addModule('/class/ovoz-ishchi.js?v=1'); await mod; } catch (e) { mod = null; if (mic === me) mic = null; throw e; }
      if (mic !== me) return;
      me.src = a.createMediaStreamSource(new MediaStream([track])); me.node = new AudioWorkletNode(a, 'livo-ovoz', { numberOfInputs: 1, numberOfOutputs: 1 });
      me.node.port.onmessage = (e) => o.send(e.data); me.src.connect(me.node); me.node.connect(a.destination); // chiqishi jim: faqat ishlab turishi uchun
    },
    /** Serverdan kelgan bo'lak: [pid uzunligi, pid, ovoz] */
    play(buf) {
      const b = new Uint8Array(buf); const n = b[0]; if (!n || b.length < n + 8) return; const pid = String.fromCharCode(...b.subarray(1, 1 + n));
      const a = ctx(); if (a.state !== 'running') { o.blocked?.(); a.resume().catch(() => {}); if (a.state !== 'running') return; }
      this.got += 1; const l = lane(pid); const x = decode(b.subarray(1 + n)); const t = a.currentTime;
      if (l.next < t + 0.03) l.next = t + 0.18; else if (l.next > t + 0.9) return; // kechikkan bo'laklar yig'ilib, ovoz orqada qolmasin
      const ab = a.createBuffer(1, x.length, 16000); ab.copyToChannel(x, 0); const s = a.createBufferSource(); s.buffer = ab; s.connect(l.gain); s.start(l.next); l.next += ab.duration; l.at = Date.now();
    },
    stream: (pid) => (lanes.has(pid) ? lanes.get(pid).dest.stream : null), // dars yozuvi uchun
    heard: (pid) => { const l = lanes.get(pid); return !!l && Date.now() - l.at < 1500; },
    drop(pid) { const l = lanes.get(pid); if (l) { l.gain.disconnect(); lanes.delete(pid); } },
    close() { stopMic(); lanes.clear(); ac?.close().catch(() => {}); ac = null; mod = null; }
  };
};
