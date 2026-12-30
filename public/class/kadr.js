/**
 * Kameraning zaxira yo'li.
 *
 * Mobil internet telefonlarni to'g'ridan-to'g'ri ulashga yo'l qo'ymasa, kamera kichik rasmlar (JPEG) ketma-ketligi bo'lib
 * dars xonasining o'z ulanishidan (/class/ws) o'tadi: sekundiga 5 kadr, 20 KB/s atrofida. Internet sust bo'lsa kadr
 * tashlab yuboriladi, ovoz va doska kutib qolmaydi.
 * Kadr: "LVID" belgisi + JPEG. Serverdan kelganda oldida yuboruvchining nomi turadi (ovoz.js dagi kabi).
 */
const W = 240; const H = 180; const EVERY = 200; const MARK = [76, 86, 73, 68]; // "LVID"
export const VOICE_BYTES = 483; // ovoz bo'lagi doim shu hajmda

/** Serverdan kelgan bo'lak kamera kadrimi: { pid, blob } yoki null (demak ovoz) */
export const frameOf = (buf) => {
  const b = new Uint8Array(buf); const n = b[0]; const at = 1 + n;
  if (!n || b.length - at === VOICE_BYTES || b.length < at + 100 || MARK.some((x, i) => b[at + i] !== x)) return null;
  return { pid: String.fromCharCode(...b.subarray(1, at)), blob: new Blob([b.subarray(at + 4)], { type: 'image/jpeg' }) };
};

/** o.video(): o'z kamerasi ko'rinib turgan <video>; o.free(): ulanish bo'sh; o.send(ArrayBuffer) */
export const createSender = (o) => {
  let timer = null; let busy = false; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { alpha: false });
  const step = () => {
    const v = o.video(); if (busy || !v?.videoWidth || !o.free()) return;
    const k = Math.max(W / v.videoWidth, H / v.videoHeight); const sw = W / k; const sh = H / k;
    g.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, W, H);
    busy = true;
    cv.toBlob(async (blob) => {
      try { if (blob && timer) { const x = new Uint8Array(await blob.arrayBuffer()); const out = new Uint8Array(4 + x.length); out.set(MARK); out.set(x, 4); if (out.length !== VOICE_BYTES && timer) o.send(out.buffer); } } finally { busy = false; }
    }, 'image/jpeg', 0.5);
  };
  return { set(on) { if (on && !timer) timer = setInterval(step, EVERY); else if (!on && timer) { clearInterval(timer); timer = null; } }, isOn: () => !!timer };
};

/** Kelgan kadrlarni katakdagi <canvas> ga chizadi */
export const createScreen = () => {
  const cv = document.createElement('canvas'); cv.className = 'kadr hidden'; cv.width = W; cv.height = H; const g = cv.getContext('2d', { alpha: false }); let busy = false; let img = null;
  cv.videoWidth = W; cv.videoHeight = H; // dars yozuvi (yozuv.js) uni oddiy video kabi chizadi
  return {
    el: cv, at: 0,
    async draw(blob) {
      if (busy) return; busy = true; const url = URL.createObjectURL(blob);
      try { img = img || new Image(); img.src = url; await img.decode(); g.drawImage(img, 0, 0, W, H); this.at = Date.now(); cv.classList.remove('hidden'); } catch (_) { /* buzuq kadr */ } finally { URL.revokeObjectURL(url); busy = false; }
    },
    hide() { this.at = 0; cv.classList.add('hidden'); }
  };
};
