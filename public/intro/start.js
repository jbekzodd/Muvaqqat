// LIVO Chess Play: Start animatsiyasi. Ot donalar ustidan sakrab o'tadi, orqasidan yashil uchqunlar uchadi,
// keyin kattalashib yaqinlashadi va 3 ta tugma chiqadi. Birinchi ochilishda bir marta ko'rsatiladi.
// window.livoStart({ force }) — qayta ko'rsatish uchun.
(() => {
  const KEY = 'livo_start_v2';
  const CSS = `
  #livoStart { position: fixed; inset: 0; z-index: 9999; overflow: hidden; color: #eef3ef; opacity: 0; transition: opacity .45s;
    background: radial-gradient(90% 60% at 50% 62%, #0f2a15 0%, #06100a 58%, #020503 100%);
    font-family: "Manrope", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  #livoStart.on { opacity: 1; } #livoStart.out { opacity: 0; pointer-events: none; }
  #livoStart .floor { position: absolute; left: -10%; right: -10%; bottom: 0; height: 46%; opacity: .16;
    background-image: conic-gradient(#fff 25%, transparent 0 50%, #fff 0 75%, transparent 0); background-size: 64px 64px;
    transform: perspective(520px) rotateX(62deg); transform-origin: 50% 100%; -webkit-mask: linear-gradient(transparent, #000 40%); mask: linear-gradient(transparent, #000 40%); }
  #livoStart .piece { position: absolute; font-size: 46px; line-height: 1; color: #e9f5ec; text-shadow: 0 3px 0 #0a3d16, 0 8px 16px rgba(0,0,0,.6); transform: translate(-50%,-100%); }
  #livoStart .piece.g { color: #5bea3a; text-shadow: 0 3px 0 #0a5c19, 0 8px 16px rgba(0,0,0,.6); }
  #livoStart .horse { position: absolute; left: 0; top: 0; width: 64px; height: 72px; will-change: transform; z-index: 5; }
  #livoStart .horse img { width: 100%; height: 100%; display: block; object-fit: contain; filter: drop-shadow(0 0 10px rgba(91,234,58,.35)); }
  #livoStart .shadow { position: absolute; left: 0; top: 0; width: 56px; height: 12px; border-radius: 50%; background: radial-gradient(closest-side, rgba(0,0,0,.7), transparent); z-index: 4; }
  #livoStart .pt { position: absolute; left: 0; top: 0; width: 12px; height: 5px; border-radius: 6px 0 6px 0; z-index: 3; pointer-events: none; }
  #livoStart .ui { position: absolute; left: 0; right: 0; bottom: calc(28px + env(safe-area-inset-bottom)); padding: 0 20px; display: grid; gap: 10px; max-width: 440px; margin: 0 auto; z-index: 8; }
  #livoStart .ui button { opacity: 0; transform: translateY(18px); transition: opacity .45s, transform .45s; border-radius: 16px; padding: 16px; font: inherit; font-weight: 800; font-size: 16px; color: #fff; cursor: pointer;
    background: #12201a; border: 1px solid #23402a; display: flex; align-items: center; justify-content: center; gap: 10px; pointer-events: none; }
  #livoStart .ui button.main { background: linear-gradient(140deg, #3fd12a, #16a828 45%, #0a5c19); border: 0; box-shadow: 0 10px 30px rgba(22,168,40,.35); }
  #livoStart .ui button.on { opacity: 1; transform: none; pointer-events: auto; }
  #livoStart .title { position: absolute; left: 0; right: 0; top: calc(14% + env(safe-area-inset-top)); text-align: center; z-index: 8; opacity: 0; transform: translateY(-10px); transition: opacity .6s, transform .6s; }
  #livoStart .title.on { opacity: 1; transform: none; }
  #livoStart .title b { display: block; font-size: clamp(28px, 8vw, 40px); letter-spacing: -.5px; } #livoStart .title b em { font-style: normal; color: #5bea3a; }
  #livoStart .title small { color: #9fb8a6; font-size: 15px; }
  #livoStart .skip { position: absolute; right: 14px; top: calc(14px + env(safe-area-inset-top)); z-index: 9; background: rgba(255,255,255,.08); color: #cfe; border: 0; border-radius: 99px; padding: 7px 12px; font: inherit; font-size: 13px; cursor: pointer; }
  @media (prefers-reduced-motion: reduce) { #livoStart .pt { display: none; } }`;

  const GLYPHS = ['♟', '♝', '♜', '♛', '♚'];
  const COLORS = ['#5bea3a', '#22b33a', '#0d7a26', '#8af06a'];
  const ease = (x) => 1 - Math.pow(1 - x, 3), lerp = (a, b, k) => a + (b - a) * k;

  const play = ({ force = false, onDone } = {}) => {
    try { if (!force && localStorage.getItem(KEY)) { onDone?.(); return false; } } catch (_) { /* yashirin rejim */ }
    if (document.getElementById('livoStart')) return false;
    if (!document.getElementById('livoStartCss')) { const st = document.createElement('style'); st.id = 'livoStartCss'; st.textContent = CSS; document.head.appendChild(st); }
    const scene = document.createElement('div'); scene.id = 'livoStart';
    scene.innerHTML = `<div class="floor"></div>
      <div class="title"><b>LIVO Chess <em>Play</em></b><small>Jonli shaxmat o'ynang, do'stlaringizni chaqiring</small></div>
      <div class="shadow"></div><div class="horse"><img src="/brand/ot-asl-512.png" alt="LIVO ot"></div>
      <button class="skip">O'tkazib yuborish</button>
      <div class="ui"><button class="main" data-b="play">♞ O'yinga kirish</button><button data-b="share">✈️ Do'stga yuborish</button><button data-b="kurs">🎓 LIVO Chess Maktab kursi haqida</button></div>`;
    document.body.appendChild(scene);
    requestAnimationFrame(() => scene.classList.add('on'));
    const horse = scene.querySelector('.horse'), shadow = scene.querySelector('.shadow');
    const W = () => scene.clientWidth, H = () => scene.clientHeight;
    let pieces = [], parts = [], t0 = performance.now(), raf = 0, done = false, closed = false;
    const base = () => H() * 0.56;
    GLYPHS.forEach((g, i) => {
      const el = document.createElement('div'); el.className = 'piece' + (i % 2 ? ' g' : ''); el.textContent = g;
      const x = W() * (0.16 + i * 0.17); el.style.left = x + 'px'; el.style.top = base() + 'px'; scene.appendChild(el);
      pieces.push({ el, x });
    });
    const hopT = 0.62, n = pieces.length, hopsEnd = n * hopT;
    const hopPath = (t) => {
      const stops = [-50, ...pieces.map((p) => p.x)];
      const i = Math.min(n - 1, Math.floor(t / hopT)), k = Math.min(1, (t - i * hopT) / hopT);
      const x0 = i === 0 ? -50 : stops[i] + 28, x1 = stops[i + 1] + 28;
      const h = 70 + i * 6;
      return { x: lerp(x0, x1, k), y: base() - 4 * h * k * (1 - k), squash: k < 0.12 ? 1 - (0.12 - k) * 1.6 : k > 0.9 ? 1 - (k - 0.9) * 1.4 : 1, tilt: lerp(-14, 12, k), air: k > 0.1 && k < 0.9 };
    };
    const spawn = (x, y, s, cnt) => {
      for (let i = 0; i < cnt; i++) {
        const el = document.createElement('i'); el.className = 'pt'; el.style.background = COLORS[(Math.random() * COLORS.length) | 0];
        scene.appendChild(el);
        parts.push({ el, x: x - 20 * s + Math.random() * 10, y: y - 40 * s + Math.random() * 30 * s, vx: -(1.2 + Math.random() * 2.2) * s, vy: -(Math.random() * 1.4 - .3) * s, r: Math.random() * 360, vr: (Math.random() - .5) * 18, life: 1, sz: s });
      }
    };
    const showUi = () => {
      scene.querySelector('.title').classList.add('on');
      scene.querySelectorAll('.ui button').forEach((b, i) => setTimeout(() => b.classList.add('on'), 250 + i * 180));
    };
    const frame = (now) => {
      if (closed) return;
      const t = (now - t0) / 1000;
      const hp = hopPath(Math.min(t, hopsEnd - 0.0001));
      let { x, y, squash, tilt } = hp, s = 1;
      if (t > hopsEnd) {
        const k = ease(Math.min(1, (t - hopsEnd) / 1.5));
        x = lerp(pieces[n - 1].x + 28, W() / 2, k);
        s = lerp(1, Math.min(W() / 64 * 0.62, H() * 0.36 / 72), k);
        const gallop = Math.abs(Math.sin((t - hopsEnd) * 11)) * 22 * (1 - k);
        y = lerp(base(), H() * 0.6, k) - gallop;
        tilt = lerp(12, 0, k) + Math.sin((t - hopsEnd) * 11) * 6 * (1 - k);
        squash = 1;
        if (k >= 1 && !done) { done = true; showUi(); try { localStorage.setItem(KEY, '1'); } catch (_) { /* */ } }
      }
      if (done) { const b = Math.sin(t * 2.4); y -= 3 + b * 3; squash = 1 + b * 0.012; tilt = b * 1.5; }
      horse.style.transformOrigin = '32px 72px';
      horse.style.transform = `translate(${x - 32}px, ${y - 72}px) scale(${s}) rotate(${tilt}deg) scale(${2 - squash}, ${squash})`;
      const groundY = t > hopsEnd ? lerp(base(), H() * 0.6, ease(Math.min(1, (t - hopsEnd) / 1.5))) : base();
      const lift = Math.max(0, groundY - y) / (60 * s);
      shadow.style.transformOrigin = '28px 6px';
      shadow.style.transform = `translate(${x - 28}px, ${groundY - 6}px) scale(${s * (1 - Math.min(.5, lift * .4))}, ${s})`;
      shadow.style.opacity = String(1 - Math.min(.6, lift * .5));
      if (!done || Math.random() < .25) spawn(x, y, Math.min(s, 3), t > hopsEnd && !done ? 3 : hp.air ? 2 : 1);
      parts = parts.filter((p) => {
        p.life -= 0.022; if (p.life <= 0) { p.el.remove(); return false; }
        p.x += p.vx; p.y += p.vy; p.vy += 0.03 * p.sz; p.r += p.vr;
        p.el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${p.r}deg) scale(${p.sz * (0.6 + p.life * .6)})`;
        p.el.style.opacity = String(p.life);
        return true;
      });
      pieces.forEach((p) => {
        const d = Math.abs(x - 28 - p.x);
        p.el.style.transform = `translate(-50%,-100%) ${d < 30 && t < hopsEnd ? 'rotate(' + (Math.random() * 6 - 3) + 'deg) translateY(2px)' : ''}`;
        p.el.style.opacity = t > hopsEnd ? String(Math.max(.25, 1 - (t - hopsEnd))) : '1';
      });
      raf = requestAnimationFrame(frame);
    };
    const close = () => {
      if (closed) return; closed = true; cancelAnimationFrame(raf);
      try { localStorage.setItem(KEY, '1'); } catch (_) { /* */ }
      scene.classList.add('out'); setTimeout(() => scene.remove(), 500); onDone?.();
    };
    scene.querySelector('.skip').onclick = () => { if (done) close(); else t0 = performance.now() - 1000 * (hopsEnd + 1.6); };
    const tg = window.Telegram?.WebApp;
    scene.querySelector('[data-b="play"]').onclick = close;
    scene.querySelector('[data-b="share"]').onclick = () => {
      const bot = window.LIVO_BOT;
      const link = bot ? `https://t.me/${bot}` : location.origin + '/play/';
      const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("LIVO Chess Play'da men bilan shaxmat o'ynang!")}`;
      if (tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank');
    };
    scene.querySelector('[data-b="kurs"]').onclick = () => {
      const u = location.origin + '/kurs';
      if (tg?.openLink) tg.openLink(u); else window.open(u, '_blank');
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) t0 = performance.now() - 20000;
    raf = requestAnimationFrame(frame);
    return true;
  };
  window.livoStart = play;
})();
