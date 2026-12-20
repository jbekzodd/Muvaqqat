// LIVO ovozli yordamchi: bo'limlarga kirganda gapiradi, tahlilni ovozda aytadi.
// Ovozlar avval /ovoz/<kalit>.mp3 dan (tez, keshlanadi), bo'lmasa /api/play/voice/<kalit> dan olinadi.
// Bo'lim ovozi darhol boshlanadi va boshqa bo'limga o'tilsa to'xtaydi.

const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } };
const SS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

let current = null;
let queue = Promise.resolve();
let unlocked = false;
let gen = 0; // stop() har chaqirilganda oshadi: eski navbatdagi gaplar chalinmaydi
const cache = new Map(); // oldindan yuklangan fayllar
const srcOf = (key) => `/ovoz/${encodeURIComponent(key)}.mp3`;

export const voice = {
  get on() { return LS('livo_voice', true); },
  set on(v) { SS('livo_voice', !!v); if (!v) this.stop(); },

  // Brauzer ovozni faqat birinchi bosishdan keyin ruxsat beradi
  unlock() {
    if (unlocked) return;
    unlocked = true;
    try { const a = new Audio(); a.muted = true; a.play().catch(() => {}); } catch (_) {}
  },

  stop() { gen++; try { if (current) { current.pause(); current.currentTime = 0; } } catch (_) {} current = null; queue = Promise.resolve(); },

  // Fayllarni oldindan yuklab qo'yish (bo'limga kirganda kechikmasin)
  preload(keys) {
    for (const k of keys) {
      if (!k || cache.has(k)) continue;
      try { const a = new Audio(); a.preload = 'auto'; a.src = srcOf(k); cache.set(k, a); } catch (_) {}
    }
  },

  _play(src, g, fallback) {
    return new Promise((resolve) => {
      if (g !== gen) return resolve();
      const a = new Audio(src);
      current = a;
      let tried = false;
      a.onended = () => { if (current === a) current = null; resolve(); };
      a.onerror = () => {
        if (fallback && !tried && g === gen) { tried = true; a.src = fallback; a.play().catch(() => resolve()); return; }
        if (current === a) current = null; resolve();
      };
      a.play().catch(() => resolve());
    });
  },

  _key(key, g) { return this._play(srcOf(key), g, `/api/play/voice/${encodeURIComponent(key)}`); },

  // Kalit bo'yicha gap (navbat bilan, ketma-ket)
  say(key, force = false) {
    if ((!this.on && !force) || !key) return queue;
    const g = gen;
    queue = queue.then(() => this._key(key, g));
    return queue;
  },

  // Hozirgi gapni to'xtatib, darhol shu gapni aytadi
  now(key, force = false) {
    if ((!this.on && !force) || !key) return queue;
    this.stop();
    const g = gen;
    queue = this._key(key, g);
    return queue;
  },

  // Bo'lim ovozi: birinchi kirishda bir marta, darhol (oldingi gapni to'xtatib)
  once(key) {
    const seen = LS('livo_voice_seen', {});
    // Hali hech narsa bosilmagan bo'lsa ovoz chiqmaydi, shuning uchun "eshitildi" deb belgilamaymiz
    if (!this.on || !unlocked || seen[key]) return queue;
    seen[key] = 1; SS('livo_voice_seen', seen);
    return this.now(key);
  },

  // Kuniga bir marta salom: tong / kun / kech
  greet() {
    const d = new Date(); const day = d.toISOString().slice(0, 10);
    if (!this.on || LS('livo_voice_day', '') === day) return;
    SS('livo_voice_day', day);
    const h = d.getHours();
    this.say(h >= 5 && h < 12 ? '02-kirish-tong' : h >= 17 || h < 5 ? '03-kirish-kech' : '01-kirish-salom');
  },

  // Audio (Blob) ni navbatga qo'yish — jonli tahlil uchun
  sayBlob(blob, force = false) {
    if ((!this.on && !force) || !blob) return queue;
    const url = URL.createObjectURL(blob);
    const g = gen;
    queue = queue.then(() => this._play(url, g)).then(() => URL.revokeObjectURL(url));
    return queue;
  },

  // Bo'limlarni yangidan eshitish uchun
  resetSeen() { SS('livo_voice_seen', {}); }
};

// Debyut nomi -> ovoz kaliti ("C54 Italian Game: Giuoco Piano" -> d01-italyan)
export const openingKey = (fullName, openings) => {
  if (!fullName || !openings) return null;
  const name = String(fullName).replace(/^[A-E]\d\d\s+/, '');
  const [family, ...rest] = name.split(':');
  const variation = rest.join(':');
  const find = (part) => {
    let best = null;
    for (const o of openings) for (const p of o.match) if (part.includes(p) && (!best || p.length > best.len)) best = { key: o.key, len: p.length };
    return best?.key || null;
  };
  return (variation && find(variation)) || find(family) || null;
};
