// LIVO ovozli yordamchi: bo'limlarga kirganda gapiradi, tahlilni ovozda aytadi.
// Ovozlar /api/play/voice/<kalit> dan olinadi (public/ovoz/ dagi fayl bo'lsa, o'sha chalinadi).

const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } };
const SS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

let current = null;
let queue = Promise.resolve();
let unlocked = false;

export const voice = {
  get on() { return LS('livo_voice', true); },
  set on(v) { SS('livo_voice', !!v); if (!v) this.stop(); },

  // Brauzer ovozni faqat birinchi bosishdan keyin ruxsat beradi
  unlock() {
    if (unlocked) return;
    unlocked = true;
    try { const a = new Audio(); a.muted = true; a.play().catch(() => {}); } catch (_) {}
  },

  stop() { try { current?.pause(); } catch (_) {} current = null; queue = Promise.resolve(); },

  _play(src) {
    return new Promise((resolve) => {
      const a = new Audio(src);
      current = a;
      a.onended = a.onerror = () => { if (current === a) current = null; resolve(); };
      a.play().catch(() => resolve());
    });
  },

  // Kalit bo'yicha gap (navbat bilan, ketma-ket)
  say(key, force = false) {
    if ((!this.on && !force) || !key) return queue;
    queue = queue.then(() => this._play(`/api/play/voice/${encodeURIComponent(key)}`));
    return queue;
  },

  // Bir marta (birinchi kirishda) gapiradi
  once(key) {
    const seen = LS('livo_voice_seen', {});
    // Hali hech narsa bosilmagan bo'lsa ovoz chiqmaydi, shuning uchun "eshitildi" deb belgilamaymiz
    if (!this.on || !unlocked || seen[key]) return queue;
    seen[key] = 1; SS('livo_voice_seen', seen);
    return this.say(key);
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
    queue = queue.then(() => this._play(url)).then(() => URL.revokeObjectURL(url));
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
