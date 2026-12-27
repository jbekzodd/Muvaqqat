/**
 * Dars yozuvi: hammasi ustozning brauzerida. Ekran emas, alohida kadr chiziladi:
 * doska, strelkalar, yurishlar va faqat ROZI bo'lgan o'quvchilarning kamerasi. Ovozga ham faqat ustoz va rozi o'quvchilar kiradi.
 * Yozuv bo'laklanadi (har biri alohida ochiladigan video) va bitta-bittadan serverga yuboriladi, server uni ustozning Telegram'iga tashlaydi.
 */
const W = 1280; const H = 720; const FPS = 10;
const PART_MS = 18 * 60000; const PART_BYTES = 38 * 1048576;
const MIMES = ['video/mp4;codecs=avc1.4D401F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,opus', 'video/webm;codecs=h264,opus'];
const BRUSH = { green: '#15781B', red: '#882020', blue: '#003088', yellow: '#e68f00' };
const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const mimeOf = () => (typeof MediaRecorder === 'undefined' ? null : MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || null);

// Donalar rasmi sahifadagi doskadan olinadi: yozuvda ham o'sha ko'rinish
const loadPieces = async () => {
  const box = document.createElement('div'); box.className = 'cg-wrap'; box.style.cssText = 'position:fixed;left:-999px;width:80px;height:80px'; document.body.append(box);
  const out = {};
  await Promise.all(['white', 'black'].flatMap((c) => Object.values(ROLE).map(async (r) => {
    const p = document.createElement('piece'); p.className = `${r} ${c}`; box.append(p);
    const u = /url\(["']?(.+?)["']?\)$/.exec(getComputedStyle(p).backgroundImage)?.[1]; if (!u) return;
    const i = new Image(); i.crossOrigin = 'anonymous'; i.src = u.replace(/\\"/g, '"'); try { await i.decode(); out[`${c} ${r}`] = i; } catch (_) { /* rasm ochilmadi: harf chiziladi */ }
  })));
  box.remove(); return out;
};
const fenPieces = (fen) => {
  const m = new Map(); fen.split(' ')[0].split('/').forEach((row, y) => { let x = 0; for (const ch of row) { if (+ch) x += +ch; else { m.set('abcdefgh'[x] + (8 - y), { role: ROLE[ch.toLowerCase()], color: ch === ch.toLowerCase() ? 'black' : 'white' }); x += 1; } } });
  return m;
};

/**
 * o.scene() -> { title, sub, note, moves, board: { pieces|fen, orientation, lastMove, shapes } }
 * o.people() -> [{ pid, name, stream, video }]: ustoz ('me') va faqat rozi o'quvchilar
 */
export const createRecorder = (o) => {
  const mime = mimeOf(); if (!mime) return null;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { alpha: false });
  const css = getComputedStyle(document.documentElement); const col = (n, d) => css.getPropertyValue(n).trim() || d;
  let img = {}; let ac = null; let dest = null; let stream = null; let ticker = null; let cur = null; let on = false; let startedAt = 0; let no = 0; const id = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const src = new Map(); // pid -> { track, node }
  const parts = []; // { no, blob, dur, st: 'kutyapti' | 'ketyapti' | 'ketdi' | 'xato' }
  const change = () => o.onChange?.();

  // ---------- Ovoz ----------
  const mix = (list) => {
    const want = new Map(list.map((p) => [p.pid, p.stream?.getAudioTracks().find((t) => t.readyState === 'live') || null]));
    for (const [pid, s] of src) if (want.get(pid) !== s.track) { s.node.disconnect(); src.delete(pid); }
    for (const [pid, t] of want) if (t && !src.has(pid)) { const node = ac.createMediaStreamSource(new MediaStream([t])); node.connect(dest); src.set(pid, { track: t, node }); }
  };

  // ---------- Rasm ----------
  const text = (s, x, y, size, color, max, weight = 600) => { g.font = `${weight} ${size}px system-ui, sans-serif`; g.fillStyle = color; let t = String(s || ''); if (max && g.measureText(t).width > max) { while (t && g.measureText(`${t}…`).width > max) t = t.slice(0, -1); t += '…'; } g.fillText(t, x, y); };
  const wrap = (s, x, y, size, color, max, lines) => {
    g.font = `600 ${size}px system-ui, sans-serif`; let line = ''; let n = 0;
    for (const w of String(s || '').split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { if ((n += 1) >= lines) { text(`${line}…`, x, y, size, color, max); return n; } text(line, x, y, size, color, max); y += size * 1.35; line = w; } else line = t; }
    if (line) { text(line, x, y, size, color, max); n += 1; } return n;
  };
  const drawBoard = (b, X, Y, S) => {
    const q = S / 8; const white = b.orientation !== 'black'; const at = (k) => { const f = k.charCodeAt(0) - 97; const r = +k[1] - 1; return [X + (white ? f : 7 - f) * q, Y + (white ? 7 - r : r) * q]; };
    const light = col('--sq-light', '#e9ecd0'); const dark = col('--sq-dark', '#648f5c');
    for (let i = 0; i < 64; i += 1) { g.fillStyle = (i % 8 + (i >> 3)) % 2 ? dark : light; g.fillRect(X + (i % 8) * q, Y + (i >> 3) * q, q, q); }
    g.fillStyle = 'rgba(242,193,75,.47)'; for (const k of b.lastMove || []) { const [x, y] = at(k); g.fillRect(x, y, q, q); }
    for (let i = 0; i < 8; i += 1) { const f = 'abcdefgh'[white ? i : 7 - i]; const r = white ? 8 - i : i + 1; text(f, X + i * q + q - 13, Y + S - 5, 13, i % 2 ? dark : light); text(r, X + 4, Y + i * q + 15, 13, i % 2 ? light : dark); }
    for (const [k, p] of b.pieces || fenPieces(b.fen)) { const [x, y] = at(k); const im = img[`${p.color} ${p.role}`]; if (im) g.drawImage(im, x, y, q, q); else text(p.role[0].toUpperCase(), x + q / 3, y + q / 1.5, q / 2, p.color === 'white' ? '#fff' : '#000'); }
    for (const s of b.shapes || []) {
      const c = BRUSH[s.brush]; if (!c || !s.orig) continue; const [x, y] = at(s.orig); const cx = x + q / 2; const cy = y + q / 2; g.globalAlpha = 0.85; g.strokeStyle = g.fillStyle = c;
      if (!s.dest || s.dest === s.orig) { g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, q / 2 - 4, 0, 7); g.stroke(); } else {
        const [dx, dy] = at(s.dest).map((v) => v + q / 2); const a = Math.atan2(dy - cy, dx - cx); const L = Math.hypot(dx - cx, dy - cy) - 26; g.lineWidth = 13; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); g.stroke();
        g.save(); g.translate(dx, dy); g.rotate(a); g.beginPath(); g.moveTo(-4, 0); g.lineTo(-36, -20); g.lineTo(-36, 20); g.fill(); g.restore();
      }
      g.globalAlpha = 1;
    }
  };
  const draw = () => {
    const list = o.people(); const s = o.scene(); mix(list);
    g.fillStyle = '#07110a'; g.fillRect(0, 0, W, H); drawBoard(s.board, 20, 20, 680);
    const X = 724; const R = W - X - 20;
    text('LIVO Chess Maktab', X, 40, 18, '#5bea3a', R, 800); const n = wrap(s.title, X, 70, 23, '#eef3ef', R, 2); let y = 70 + n * 31; if (s.sub) y += wrap(s.sub, X, y, 17, '#8fa596', R, 2) * 23;
    // Kameralar: yoqilganlari, ustoz birinchi
    const cams = list.filter((p) => p.video && p.video.videoWidth && p.camOn).slice(0, 6); const cols = cams.length > 2 ? 2 : 1; const cw = cols === 2 ? (R - 12) / 2 : Math.min(R, cams.length > 1 ? 270 : 360); const ch = cw * 0.72; y += 4;
    cams.forEach((p, i) => {
      const x = X + (i % cols) * (cw + 12); const yy = y + Math.floor(i / cols) * (ch + 10); const v = p.video; const k = Math.max(cw / v.videoWidth, ch / v.videoHeight); const sw = cw / k; const sh = ch / k;
      g.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, x, yy, cw, ch); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, yy + ch - 26, cw, 26); text(p.name, x + 8, yy + ch - 8, 15, '#fff', cw - 16);
    });
    y += Math.ceil(cams.length / cols) * (ch + 10) + 26;
    if (s.note && y < H - 30) y += wrap(s.note, X, y, 18, '#eef3ef', R, 3) * 25 + 6;
    if (s.moves && y < H - 20) wrap(s.moves, X, y, 17, '#8fa596', R, Math.max(1, Math.floor((H - 14 - y) / 23)));
  };

  // ---------- Bo'laklar ----------
  const begin = () => {
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 240000, audioBitsPerSecond: 48000 }); const p = { no: (no += 1), rec, chunks: [], bytes: 0, at: Date.now() };
    rec.ondataavailable = (e) => { if (e.data.size) { p.chunks.push(e.data); p.bytes += e.data.size; } };
    p.done = new Promise((ok) => { rec.onstop = () => { const x = { no: p.no, blob: new Blob(p.chunks, { type: mime.split(';')[0] }), dur: Math.round((Date.now() - p.at) / 1000), aac: mime.includes('mp4a'), st: 'kutyapti' }; p.chunks = []; if (x.blob.size > 2000) { parts.push(x); change(); upload(); } ok(); }; });
    rec.start(4000); return p;
  };
  // Yangi bo'lak avval boshlanadi, eskisi keyin to'xtaydi: orada gap yo'qolmaydi
  const rotate = () => { const old = cur; cur = begin(); setTimeout(() => old.rec.state !== 'inactive' && old.rec.stop(), 400); };
  let sending = null;
  const upload = () => { sending = sending || (async () => {
    for (let p; (p = parts.find((x) => x.st === 'kutyapti'));) {
      p.st = 'ketyapti'; change();
      for (let k = 0; k < 4 && p.st === 'ketyapti'; k += 1) {
        try { await o.send(p, id); p.st = 'ketdi'; p.blob = null; } catch (e) { p.err = e.message; if (e.stop || k === 3) p.st = 'xato'; else await new Promise((r) => { setTimeout(r, [3000, 10000, 30000][k]); }); }
      }
      change();
    }
  })().finally(() => { sending = null; if (parts.some((x) => x.st === 'kutyapti')) upload(); }); return sending; };

  const start = async () => {
    img = await loadPieces(); ac = new AudioContext(); await ac.resume(); dest = ac.createMediaStreamDestination();
    // Ovozsiz paytda ham ovoz yo'lagi uzluksiz bo'lsin
    const quiet = ac.createConstantSource(); const z = ac.createGain(); z.gain.value = 0; quiet.connect(z).connect(dest); quiet.start();
    draw(); stream = cv.captureStream(FPS); stream.addTrack(dest.stream.getAudioTracks()[0]); on = true; startedAt = Date.now(); cur = begin();
    // Oddiy taymer boshqa oynaga o'tilganda sekinlashadi, Worker'niki esa yo'q
    ticker = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${1000 / FPS})`], { type: 'text/javascript' })));
    ticker.onmessage = () => { try { draw(); } catch (e) { console.error('yozuv', e); } if (Date.now() - cur.at > (o.partMs || PART_MS) || cur.bytes > PART_BYTES) rotate(); };
    change();
  };
  const stop = async () => { if (!on) return; on = false; ticker.terminate(); const p = cur; if (p.rec.state !== 'inactive') p.rec.stop(); change(); await p.done; for (const s of src.values()) s.node.disconnect(); src.clear(); stream.getTracks().forEach((t) => t.stop()); ac.close().catch(() => {}); change(); };
  return {
    id, parts, start, stop, isOn: () => on, secs: () => Math.round((Date.now() - startedAt) / 1000),
    idle: async () => { while (sending) await sending; return parts.every((p) => p.st === 'ketdi'); },
    again: () => { for (const p of parts) if (p.st === 'xato') p.st = 'kutyapti'; return upload(); },
    _canvas: cv
  };
};
