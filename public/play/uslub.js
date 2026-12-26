/* LIVO Play yangi uslubi: bosh ekrandagi masala va vaqtlar, natija oynasi harakati, musiqa,
 * doska va dona tanlash, 3D doska. index.html modulidan chaqiriladi.
 * Hamma rasm, kuy va masala o'zimizniki (sfx/README.md, uch/README.md). */
const U = window.LivoUslub;
export const { fig, mark, figOne } = U;

const svg = (d) => `<svg class="ln" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = {
  snd: svg('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.300a8 8 0 0 1 0 11.400'),
  mut: svg('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5'),
  note: svg('M9 18V6l10-2v12M9 18a2.700 2.700 0 1 1-5.400 0 2.700 2.700 0 0 1 5.400 0zM19 16a2.700 2.700 0 1 1-5.400 0 2.700 2.700 0 0 1 5.400 0z'),
  back: svg('M4 12a8 8 0 1 0 2.600-5.900M4 4v4.500h4.500')
};

// ================= Musiqa: o'yin oxiri va profil foni =================
// Fon kuyi aynan LOOP soniyada takrorlanadi; mp3 chetidagi jimlik eshitilmasligi uchun halqa 0,1 soniyadan boshlanadi
const LOOP = 26.24;
export const initMusic = ({ ctx, soundOn, musicOn }) => {
  const buf = {}; let cur = null; let bg = null; let want = false;
  const load = (k) => (buf[k] = buf[k] || fetch(`/play/sfx/${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
    .then((a) => new Promise((ok, no) => ctx().decodeAudioData(a, ok, no))).catch(() => { buf[k] = null; return null; }));
  const start = (b, vol, fade, loop) => {
    const c = ctx(); const s = c.createBufferSource(); const g = c.createGain(); s.buffer = b;
    if (loop) { s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + LOOP; }
    g.gain.setValueAtTime(fade ? 0.0001 : vol, c.currentTime); if (fade) g.gain.linearRampToValueAtTime(vol, c.currentTime + fade);
    s.connect(g).connect(c.destination); s.start(0, loop ? 0.1 : 0); return { s, g };
  };
  const end = (x, fade) => { if (!x) return; try { const t = ctx().currentTime; x.g.gain.cancelScheduledValues(t); x.g.gain.setValueAtTime(x.g.gain.value, t); x.g.gain.linearRampToValueAtTime(0.0001, t + fade); x.s.stop(t + fade + 0.05); } catch (_) { /* allaqachon to'xtagan */ } };
  const api = {
    prepare() { if (ctx() && soundOn()) ['galaba', 'maglubiyat', 'durang'].forEach(load); },
    play(kind) { // 'galaba' | 'maglubiyat' | 'durang'
      end(cur, 0.15); cur = null; if (!soundOn() || !ctx()) return false;
      const my = (api.n = (api.n || 0) + 1);
      load(kind).then((b) => { if (b && my === api.n && soundOn()) cur = start(b, 0.75, 0); });
      return true;
    },
    stop() { api.n = (api.n || 0) + 1; end(cur, 0.25); cur = null; },
    // Profil ochiq bo'lsa fon kuyi past ovozda aylanadi
    profile(open) {
      want = open; const on = want && musicOn() && soundOn() && !document.hidden && ctx();
      if (!on) { end(bg, 0.5); bg = null; return; }
      if (bg) return;
      load('profil').then((b) => { if (b && !bg && want && musicOn() && soundOn() && !document.hidden) bg = start(b, 0.32, 1.6, true); });
    },
    playing: () => !!bg
  };
  document.addEventListener('visibilitychange', () => api.profile(want));
  return api;
};

// ================= Bosh ekran: bir yurishda mat va vaqtlar =================
export const TIMES = [[60, 0], [120, 1], [180, 0], [180, 2], [300, 0], [300, 3], [600, 0], [600, 5], [900, 10], [1800, 0]];
const KINDS = (b) => (b < 180 ? 'Bullet' : b < 600 ? 'Blits' : b < 1800 ? 'Rapid' : 'Klassik');
const tcTxt = (t) => `${t[0] / 60}+${t[1]}`;
export const initBosh = ({ $, Chess, Chessground, store, sound, haptic, getTc, play, other }) => {
  const box = $('bosh'); if (!box) return { paint() {} };
  box.innerHTML = `<div class="bp-h"><h2 id="bpT"></h2><span id="bpR"></span><button id="bpN" hidden>Yana masala</button></div>
    <div class="bp-b"><div class="cg-wrap board" id="bpBoard"></div><span class="bp-m" id="bpM" hidden></span></div>
    <div class="bp-g"><div class="tq" id="bpQ" role="group" aria-label="Vaqtni bosing, o'yin boshlanadi"></div></div>`;
  const b2 = document.querySelector('#p-play .b2'); if (b2) box.querySelector('.bp-g').append(b2);
  let list = []; let i = 0; let cg = null; let ch = null; let done = false; let flip = false;
  const day = Math.floor((Date.now() + 5 * 36e5) / 864e5); // Toshkent kuni
  const st = store.get('boshPz', {}); let step = st.d === day ? st.i || 0 : 0;
  const say = (t, r) => { $('bpT').textContent = t; $('bpR').textContent = r; };
  const dests = () => { const d = new Map(); for (const m of ch.moves({ verbose: true })) { if (!d.has(m.from)) d.set(m.from, []); d.get(m.from).push(m.to); } return d; };
  const side = () => (ch.turn() === 'w' ? 'white' : 'black');
  const set = () => {
    const [fen] = list[i]; ch = new Chess(fen); done = false; flip = ch.turn() === 'b';
    $('bpN').hidden = true; $('bpM').hidden = true; $('bpR').hidden = false; say('Bir yurishda mat', flip ? 'Qora yuradi' : 'Oq yuradi');
    const o = { fen, orientation: side(), turnColor: side(), lastMove: undefined, check: false, viewOnly: false, movable: { free: false, color: side(), dests: dests(), showDests: true, events: { after } } };
    if (cg) cg.set(o); else cg = Chessground($('bpBoard'), { ...o, coordinates: true, animation: { duration: 180 }, premovable: { enabled: false }, drawable: { enabled: false }, highlight: { lastMove: true, check: true } });
  };
  const after = (a, b) => {
    const m = ch.move({ from: a, to: b, promotion: 'q' });
    if (ch.isCheckmate()) {
      done = true; sound('check'); haptic('success'); store.set('boshPz', { d: day, i: step + 1 });
      cg.set({ fen: ch.fen(), check: true, lastMove: [a, b], movable: { color: undefined } }); cg.set({ viewOnly: true });
      const x = b.charCodeAt(0) - 97; const y = 8 - Number(b[1]); const M = $('bpM');
      M.style.left = `${((flip ? 7 - x : x) + 1) * 12.5}%`; M.style.top = `${(flip ? 7 - y : y) * 12.5}%`; M.innerHTML = mark('brilliant'); M.hidden = false;
      say("Mat! Zo'r topdingiz", ''); $('bpR').hidden = true; $('bpN').hidden = false;
      return;
    }
    sound(m?.captured ? 'capture' : 'move'); haptic('warning'); say('Bu yurish mat emas', "Yana urinib ko'ring");
    const n = i; setTimeout(() => { if (n === i && !done) { const [fen] = list[i]; ch = new Chess(fen); cg.set({ fen, turnColor: side(), lastMove: undefined, check: false, movable: { color: side(), dests: dests() } }); } }, 420);
  };
  $('bpN').onclick = () => { haptic('move'); step += 1; i = (day + step) % list.length; set(); };
  const grid = () => {
    const now = getTc(); const q = $('bpQ');
    q.innerHTML = TIMES.map((t, k) => `<button data-k="${k}" class="${t[0] === now[0] && t[1] === now[1] ? 'on' : ''}"><b>${tcTxt(t)}</b><span>${KINDS(t[0])}</span></button>`).join('')
      + `<button class="w2${TIMES.some((t) => t[0] === now[0] && t[1] === now[1]) ? '' : ' on'}" data-k="x"><b>Boshqa vaqt</b><span>${TIMES.some((t) => t[0] === now[0] && t[1] === now[1]) ? "O'zingiz tanlaysiz" : `Oxirgisi ${tcTxt(now)}`}</span></button>`;
    q.querySelectorAll('button').forEach((b) => { b.onclick = () => { haptic('move'); if (b.dataset.k === 'x') return other(); play(TIMES[b.dataset.k]); }; });
  };
  grid();
  fetch('/play/masalalar.json').then((r) => r.json()).then((l) => { list = l; i = (day + step) % list.length; set(); }).catch(() => { $('bpBoard').parentElement.hidden = true; say("O'ynash", ''); });
  return { paint: grid, resize: () => cg?.redrawAll(), state: () => ({ i, done, fen: list[i]?.[0], uci: list[i]?.[1] }) };
};

// ================= Natija oynasi: nur, qog'oz parchalari, reyting sanog'i =================
export const party = (el, kind) => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.innerHTML = kind !== 'win' ? '' : `<div class="go-rays"></div>${calm ? '' : `<div class="go-cf">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--d:${((i * 13) % 20) / 10}s;--t:${2.6 + ((i * 7) % 14) / 10}s;--r:${(i * 61) % 360}deg;--c:${['#5bea3a', '#f5efdf', '#2f9a4f', '#f2c23e'][i % 4]}"></i>`).join('')}</div>`}`;
};
export const countUp = (el, from, to) => {
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
  const t0 = performance.now() + 350; el.textContent = from; const my = (el._n = (el._n || 0) + 1);
  const f = (t) => { const k = Math.max(0, Math.min(1, (t - t0) / 900)); el.textContent = Math.round(from + (to - from) * k); if (k < 1 && el.isConnected && my === el._n) requestAnimationFrame(f); };
  requestAnimationFrame(f); setTimeout(() => { if (my === el._n) el.textContent = to; }, 1700);
};

// ================= Doska va dona tanlash =================
export const chooserHTML = (board, ps, td) => `<h3>Doska va donalar</h3>
  <div class="us-pv" aria-hidden="true">${['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((c, k) => `<span class="${(k + Math.floor(k / 6)) % 2 ? 'd' : ''}"><i class="dn ${c}"></i></span>`).join('')}</div>
  <p class="us-l">Donalar</p><div class="us-c" id="usP">${U.PS.map(([v, n]) => `<button data-v="${v}" aria-pressed="${v === ps}"><span class="us-n" data-n="${v}">${figSet(v)}</span>${n}</button>`).join('')}</div>
  <p class="us-l">Doska</p><div class="us-c four" id="usB">${U.BOARDS.map(([v, n, l, d]) => `<button data-v="${v}" aria-pressed="${v === board}"><span class="us-q" style="background:conic-gradient(${d} 25%,${l} 0 50%,${d} 0 75%,${l} 0)"></span>${n}</button>`).join('')}</div>
  <p class="us-l">Ko'rinish</p><div class="us-c two" id="usD"><button data-v="0" aria-pressed="${!td}">Oddiy</button><button data-v="1" aria-pressed="${!!td}">3D</button></div>`;
// Har to'plamning oti: boshqa to'plam tanlangan bo'lsa ham o'z ko'rinishida chiqadi
const setNode = {};
const figSet = (v) => {
  if (setNode[v]) return `<img src="${setNode[v]}" alt="">`;
  const sel = `${v ? `html[data-ps="${v}"] ` : ''}`;
  for (const sh of document.styleSheets) { if (!/livo-dona/.test(sh.href || '')) continue; try { for (const r of sh.cssRules) { if (/i\.dn\.wN/.test(r.selectorText || '') && (v ? r.selectorText.includes(`data-ps="${v}"`) : !/data-ps/.test(r.selectorText))) { const m = /url\((["']?)(data:[\s\S]*)\1\)/.exec(r.style.backgroundImage); if (m) { setNode[v] = m[2].replace(/\\(["'])/g, '$1').replace(/"/g, '%22'); return `<img src="${setNode[v]}" alt="">`; } } } } catch (_) { /* uslub hali yuklanmagan */ } }
  return sel ? '' : '<i class="dn wN"></i>';
};

// ================= 3D doska =================
const ROLE = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };
const mixHl = (c, y, k) => { const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(p(c, i) * (1 - k) + y[i] * k).toString(16).padStart(2, '0')).join(''); };
const FRAME = { brown: '#4a2a16', yongoq: '#4a2a16', blue: '#1d2a36', muz: '#1d2a36', gray: '#2a2d2c', tun: '#1f1a38' };
export const initUch = ({ host, flat, cg, toast }) => {
  let L = null; let on = false; let raf = 0;
  const palette = () => {
    const s = getComputedStyle(document.body); const hex = (v, d) => { const x = s.getPropertyValue(v).trim(); return /^#[0-9a-f]{6}$/i.test(x) ? x : d; };
    const l = hex('--sq-light', '#e7e0cb'); const d = hex('--sq-dark', '#5d7b67'); const b = document.body.dataset.board; const y = [197, 191, 54];
    return [l, d, mixHl(l, y, 0.5), mixHl(d, y, 0.5), b === 'brown' || b === 'yongoq' ? 1 : 0, FRAME[b] || '#17211b'];
  };
  const sync = () => {
    raf = 0; if (!on || !L || !host.offsetWidth) return;
    const s = cg.state; const p = {}; for (const [q, x] of s.pieces) p[q] = x.color === 'white' ? ROLE[x.role].toUpperCase() : ROLE[x.role];
    const c = s.movable.color; const sel = s.selected || '';
    const dests = sel ? [...((s.turnColor === s.pieces.get(sel)?.color && s.movable.dests?.get(sel)) || []), ...(s.premovable.dests || [])] : [];
    const last = (s.lastMove || []).slice(0, 2).join(''); const ar = (s.drawable.autoShapes || []).filter((a) => a.orig && a.dest).map((a) => a.orig + a.dest + (/blue/i.test(a.brush || '') ? 'b' : 'g'));
    if (s.premovable.current) ar.push(s.premovable.current.join('') + 'b');
    try { L.show(host, p, { fl: s.orientation === 'black' ? 1 : 0, last: last.length === 4 ? last : '', sel, dests, check: s.check || '', ar, tap: !s.viewOnly && !!c, own: c === 'both' ? 'x' : c === 'black' ? 'b' : 'w', c: palette(), ps: U.ps() }); host.classList.toggle('tu', L.turned()); } catch (e) { fail(e); }
  };
  const ask = () => { if (on && !raf) raf = requestAnimationFrame(sync); };
  const fail = (e) => { if (e) console.error(e); api.off(); U.set('uch', false); toast("Bu qurilmada 3D ochilmadi, oddiy doska qoldi"); api.changed?.(false); };
  for (const k of ['set', 'setAutoShapes', 'move', 'selectSquare', 'cancelMove', 'playPremove', 'cancelPremove', 'toggleOrientation']) { const f = cg[k]; if (typeof f === 'function') cg[k] = (...a) => { const r = f(...a); ask(); return r; }; }
  const load = () => (window.L3 ? Promise.resolve() : new Promise((ok, no) => { const t = document.createElement('script'); t.src = '/play/uch/l3.min.js?v=1'; t.onload = ok; t.onerror = no; document.head.append(t); }));
  const rs = document.createElement('button'); rs.className = 'g3-r'; rs.type = 'button'; rs.setAttribute('aria-label', 'Doskani joyiga qaytarish'); rs.innerHTML = ICON.back; rs.onclick = () => { L?.reset(); host.classList.remove('tu'); }; host.append(rs);
  host.addEventListener('pointerup', () => setTimeout(() => L && host.classList.toggle('tu', L.turned()), 0));
  host.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  new ResizeObserver(ask).observe(host); window.addEventListener('livo-uslub', ask);
  const api = {
    get on() { return on; },
    async show() {
      on = true; host.hidden = false; flat.classList.add('in3d');
      try { await load(); if (!on) return; L = L || window.L3.make({ fail: () => fail(), tap: (q) => cg.selectSquare(q), drop: (a, b) => { if (cg.state.selected !== a) cg.selectSquare(a); cg.selectSquare(b); ask(); } }); sync(); } catch (e) { fail(e); }
    },
    off() { on = false; host.hidden = true; flat.classList.remove('in3d'); flat.dispatchEvent(new Event('resize')); },
    sync: ask, at: (q) => L?.at(q)
  };
  return api;
};
