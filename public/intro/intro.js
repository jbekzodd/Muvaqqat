// LIVO kirish videosi: ot "LIVO CHESS" harflari ustidan sakrab o'tadi (~13 soniya).
// Faqat birinchi kirishda ko'rsatiladi; "O'tkazib yuborish" yoki "Davom etish" bilan yopiladi.
(() => {
  const KEY = 'livo_intro_v1';
  const CSS = `
  #livoIntro { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; overflow: hidden;
    background: radial-gradient(90% 70% at 50% 55%, #0c2412 0%, #050c07 62%, #020503 100%);
    font-family: "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif; color: #eef3ef; opacity: 0; transition: opacity .6s; }
  #livoIntro.on { opacity: 1; } #livoIntro.out { opacity: 0; pointer-events: none; }
  #livoIntro .grid { position: absolute; inset: -20%; opacity: .07;
    background-image: conic-gradient(#fff 25%, transparent 0 50%, #fff 0 75%, transparent 0); background-size: 72px 72px;
    transform: perspective(600px) rotateX(58deg) translateY(18%); animation: liGrid 14s linear both; }
  @keyframes liGrid { from { background-position: 0 0; } to { background-position: 0 144px; } }
  #livoIntro .stage { position: relative; width: min(92vw, 560px); height: 260px; }
  #livoIntro .word { position: absolute; left: 0; right: 0; bottom: 64px; display: flex; justify-content: center; align-items: flex-end;
    font-weight: 800; font-size: min(11.5vw, 62px); line-height: 1; letter-spacing: .02em; }
  #livoIntro .word span { display: inline-block; padding: 0 .05em; color: rgba(238,243,239,.13); transform-origin: 50% 100%;
    transition: color .35s, text-shadow .5s; }
  #livoIntro .word span.gap { width: .38em; }
  #livoIntro .word span.lit { color: #fff; text-shadow: 0 0 22px rgba(255,255,255,.25); }
  #livoIntro .word span.g.lit { color: #5bea3a; text-shadow: 0 0 26px rgba(91,234,58,.45); }
  #livoIntro .floor { position: absolute; left: 6%; right: 6%; bottom: 56px; height: 1px;
    background: linear-gradient(90deg, transparent, rgba(91,234,58,.45), transparent); }
  #livoIntro .horse { position: absolute; left: 0; bottom: 0; width: 70px; height: 70px; border-radius: 50%;
    mix-blend-mode: screen; transform-origin: 50% 100%; will-change: transform; opacity: 0; }
  #livoIntro .shadow { position: absolute; left: 0; bottom: 52px; width: 46px; height: 8px; border-radius: 50%;
    background: radial-gradient(closest-side, rgba(91,234,58,.35), transparent); opacity: 0; }
  #livoIntro .tag { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; font-size: 14px; font-weight: 700;
    color: #9fb8a8; letter-spacing: .14em; text-transform: uppercase; opacity: 0; transform: translateY(8px); transition: opacity .8s, transform .8s; }
  #livoIntro .tag.on { opacity: 1; transform: none; }
  #livoIntro .skip { position: absolute; top: max(16px, env(safe-area-inset-top)); right: 16px; padding: 8px 14px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); color: #cfdcd3; font: 700 13px/1 inherit; font-family: inherit; cursor: pointer; }
  #livoIntro .cont { position: absolute; left: 50%; bottom: max(36px, env(safe-area-inset-bottom)); transform: translate(-50%, 12px);
    padding: 15px 34px; border-radius: 16px; border: none; background: linear-gradient(135deg, #5bea3a, #16b82a 50%, #0a6b1c); color: #fff;
    font: 800 16px/1 inherit; font-family: inherit; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .6s, transform .6s;
    box-shadow: 0 10px 30px rgba(22,184,42,.35); }
  #livoIntro .cont.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
  #livoIntro .bar { position: absolute; left: 0; bottom: 0; height: 2px; background: #5bea3a; width: 0; opacity: .6; }
  `;

  const play = ({ force = false, onDone } = {}) => new Promise((resolve) => {
    if (!force && localStorage.getItem(KEY)) { resolve(false); onDone?.(); return; }
    if (!document.getElementById('livoIntroCss')) {
      const st = document.createElement('style'); st.id = 'livoIntroCss'; st.textContent = CSS; document.head.appendChild(st);
    }
    const letters = 'LIVO CHESS'.split('');
    const el = document.createElement('div'); el.id = 'livoIntro';
    el.innerHTML = `<div class="grid"></div>
      <button class="skip" type="button">O'tkazib yuborish ›</button>
      <div class="stage"><div class="floor"></div><div class="shadow"></div>
        <div class="word">${letters.map((c, i) => c === ' ' ? '<span class="gap"></span>' : `<span class="${i > 4 ? 'g' : ''}">${c}</span>`).join('')}</div>
        <img class="horse" src="/brand/livo-ot.webp" alt="">
        <div class="tag">O'ynab o'rganing</div></div>
      <button class="cont" type="button">Davom etish</button><div class="bar"></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));

    const stage = el.querySelector('.stage');
    const horse = el.querySelector('.horse');
    const shadow = el.querySelector('.shadow');
    const spans = [...el.querySelectorAll('.word span:not(.gap)')];
    const timers = []; const anims = [];
    let finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      try { localStorage.setItem(KEY, '1'); } catch (_) { /* yashirin rejim */ }
      timers.forEach(clearTimeout); anims.forEach((a) => { try { a.cancel(); } catch (_) {} });
      el.classList.add('out'); setTimeout(() => el.remove(), 650);
      resolve(true); onDone?.();
    };
    el.querySelector('.skip').onclick = finish;
    el.querySelector('.cont').onclick = finish;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const later = (ms, f) => timers.push(setTimeout(f, ms));

    if (reduce || !horse.animate) {
      spans.forEach((s) => s.classList.add('lit'));
      el.querySelector('.tag').classList.add('on'); el.querySelector('.cont').classList.add('on');
      return;
    }

    // Har bir harf markazi (stage'ga nisbatan)
    const geo = () => {
      const sb = stage.getBoundingClientRect();
      return spans.map((s) => { const r = s.getBoundingClientRect(); return { x: r.left - sb.left + r.width / 2, top: sb.bottom - r.top }; });
    };
    const HW = 70;
    const pos = (x, y) => `translate(${x - HW / 2}px, ${-y}px)`;
    const total = 14000;
    anims.push(el.querySelector('.bar').animate([{ width: '0%' }, { width: '100%' }], { duration: total, fill: 'forwards' }));

    later(700, () => {
      const g = geo();
      const floorY = 56; // .floor balandligi
      let x = -HW; let y = floorY;
      let t = 0;
      const HOP = 760; const REST = 140;
      horse.style.opacity = 1; shadow.style.opacity = 1;
      const hop = (nx, ny, height, dur, delay, land) => {
        const sx = x, sy = y;
        const kf = [0, .15, .3, .5, .7, .85].map((o) => {
          const arc = 4 * o * (1 - o); // 0..1..0
          const yy = sy + (ny - sy) * o + height * arc;
          const tilt = o < .5 ? -10 * arc : 6 * arc;
          return { offset: o, transform: `${pos(sx + (nx - sx) * o, yy)} rotate(${tilt}deg)` };
        });
        kf.push({ offset: 1, transform: `${pos(nx, ny)} scale(1.1,.88)` });
        anims.push(horse.animate(kf, { duration: dur, delay, easing: 'linear', fill: 'forwards' }));
        anims.push(horse.animate([{ transform: `${pos(nx, ny)} scale(1.1,.88)` }, { transform: `${pos(nx, ny)} scale(1,1)` }],
          { duration: 160, delay: delay + dur, easing: 'ease-out', fill: 'forwards' }));
        anims.push(shadow.animate([{ transform: `translateX(${sx - 23}px) scale(1)`, opacity: .9 }, { transform: `translateX(${(sx + nx) / 2 - 23}px) scale(.5)`, opacity: .3, offset: .5 }, { transform: `translateX(${nx - 23}px) scale(1)`, opacity: .9 }],
          { duration: dur, delay, fill: 'forwards' }));
        if (land) later(delay + dur, land);
        x = nx; y = ny;
      };
      // Chapdan kirish (yerga)
      hop(g[0].x - 70, floorY, 40, 700, t); t += 700 + REST;
      g.forEach((p, i) => {
        hop(p.x, p.top - 4, i === 0 ? 70 : 54, HOP, t, () => {
          spans[i].classList.add('lit');
          anims.push(spans[i].animate([{ transform: 'scaleY(.86) translateY(3px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }));
        });
        t += HOP + REST + (i === 3 ? 260 : 0); // "LIVO" dan keyin kichik pauza
      });
      // Oxirgi baland sakrash va o'ngga tushish
      hop(g[g.length - 1].x + 56, floorY, 90, 1000, t); t += 1000 + 200;
      later(t, () => { anims.push(horse.animate([{ transform: `${pos(x, y)}` }, { transform: `${pos(x, y)} scaleX(-1)` }], { duration: 300, fill: 'forwards' })); });
      later(t + 300, () => el.querySelector('.tag').classList.add('on'));
      later(t + 800, () => el.querySelector('.cont').classList.add('on'));
      later(t + 3000, finish);
    });
  });

  window.livoIntro = play;
  window.livoIntroSeen = () => { try { return !!localStorage.getItem(KEY); } catch (_) { return true; } };
})();
