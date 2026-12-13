// LIVO Chess Maktab kirish animatsiyasi (~9 soniya): jonli ot sakrab markazga keladi,
// chapga-o'ngga qaraydi, ustiga medal taqiladi. Faqat birinchi kirishda; "O'tkazib yuborish" bilan yopiladi.
(() => {
  const KEY = 'livo_maktab_intro_v1';
  const CSS = `
  #mkIntro { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; overflow: hidden;
    background: radial-gradient(90% 70% at 50% 58%, #0e2a15 0%, #050c07 62%, #020503 100%);
    font-family: "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif; color: #eef3ef; opacity: 0; transition: opacity .6s; }
  #mkIntro.on { opacity: 1; } #mkIntro.out { opacity: 0; pointer-events: none; }
  #mkIntro .grid { position: absolute; inset: -20%; opacity: .07;
    background-image: conic-gradient(#fff 25%, transparent 0 50%, #fff 0 75%, transparent 0); background-size: 72px 72px;
    transform: perspective(600px) rotateX(58deg) translateY(18%); }
  #mkIntro .stage { position: relative; width: min(92vw, 560px); height: 340px; perspective: 700px; }
  #mkIntro .floor { position: absolute; left: 4%; right: 4%; bottom: 70px; height: 1px;
    background: linear-gradient(90deg, transparent, rgba(91,234,58,.5), transparent); }
  #mkIntro .horse { position: absolute; left: 0; bottom: 70px; width: 120px; height: 120px; margin-left: -60px; will-change: transform; opacity: 0; }
  #mkIntro .body { position: absolute; inset: 0; transform-origin: 50% 100%; transform-style: preserve-3d; will-change: transform; }
  #mkIntro .breath { position: absolute; inset: 0; transform-origin: 50% 100%; animation: mkBreath 1.6s ease-in-out infinite; }
  #mkIntro svg.ot { width: 100%; height: 100%; overflow: visible; }
  #mkIntro svg.ot #mane { transform-box: view-box; transform-origin: 330px 420px; animation: mkMane 2.4s ease-in-out infinite; }
  #mkIntro svg.ot #base { transform-box: view-box; transform-origin: 470px 700px; animation: mkWave 3s ease-in-out infinite; }
  @keyframes mkMane { 0%,100% { transform: rotate(0deg); } 50% { transform: rotate(-4deg) translateX(-6px); } }
  @keyframes mkWave { 0%,100% { transform: skewX(0deg); } 50% { transform: skewX(-6deg) translateX(8px); } }
  @keyframes mkBreath { 0%,100% { transform: scale(1,1); } 50% { transform: scale(1.015,1.035) translateY(-1px); } }
  #mkIntro .breath img, #mkIntro .breath svg.ot { width: 100%; height: 100%; mix-blend-mode: screen; display: block;
    filter: drop-shadow(0 0 14px rgba(91,234,58,.25)); }
  #mkIntro .shadow { position: absolute; left: 0; bottom: 62px; width: 84px; height: 14px; margin-left: -42px; border-radius: 50%;
    background: radial-gradient(closest-side, rgba(0,0,0,.65), transparent); opacity: 0; }
  #mkIntro .glow { position: absolute; left: 50%; bottom: 60px; width: 260px; height: 60px; margin-left: -130px; border-radius: 50%;
    background: radial-gradient(closest-side, rgba(91,234,58,.25), transparent); opacity: 0; transition: opacity 1s; }
  #mkIntro .glow.on { opacity: 1; }
  #mkIntro .medal { position: absolute; left: 50%; top: 52%; width: 46px; margin-left: -23px; opacity: 0; transform-origin: 50% 0; }
  #mkIntro .title { position: absolute; left: 0; right: 0; top: 20px; text-align: center; font-weight: 800; font-size: min(9vw, 40px);
    letter-spacing: .01em; opacity: 0; transform: translateY(10px); transition: opacity .8s, transform .8s; }
  #mkIntro .title em { font-style: normal; color: #5bea3a; }
  #mkIntro .title.on, #mkIntro .tag.on { opacity: 1; transform: none; }
  #mkIntro .tag { position: absolute; left: 0; right: 0; bottom: 26px; text-align: center; font-size: 14px; font-weight: 700;
    color: #9fb8a8; letter-spacing: .14em; text-transform: uppercase; opacity: 0; transform: translateY(8px); transition: opacity .8s, transform .8s; }
  #mkIntro .spark { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #f2c14e; opacity: 0; }
  #mkIntro .skip { position: absolute; top: max(16px, env(safe-area-inset-top)); right: 16px; padding: 8px 14px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); color: #cfdcd3; font: 700 13px/1 inherit; font-family: inherit; cursor: pointer; }
  #mkIntro .cont { position: absolute; left: 50%; bottom: max(36px, env(safe-area-inset-bottom)); transform: translate(-50%, 12px);
    padding: 15px 34px; border-radius: 16px; border: none; background: linear-gradient(135deg, #5bea3a, #16b82a 50%, #0a6b1c); color: #fff;
    font: 800 16px/1 inherit; font-family: inherit; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .6s, transform .6s;
    box-shadow: 0 10px 30px rgba(22,184,42,.35); }
  #mkIntro .cont.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
  `;
  const MEDAL = `<svg viewBox="0 0 46 70" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 0 L20 30 L26 30 L14 0Z" fill="#16b82a"/><path d="M38 0 L26 30 L20 30 L32 0Z" fill="#5bea3a"/>
    <circle cx="23" cy="46" r="18" fill="#f2c14e" stroke="#b8860b" stroke-width="2"/>
    <circle cx="23" cy="46" r="12.5" fill="none" stroke="#fff3c4" stroke-width="1.4" opacity=".8"/>
    <path d="M23 37.5 l2.6 5.4 5.9.8 -4.3 4.1 1 5.8 -5.2-2.8 -5.2 2.8 1-5.8 -4.3-4.1 5.9-.8z" fill="#fff8dc"/></svg>`;

  const OT_SVG = `<svg class="ot" viewBox="0 0 700 700" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="mkg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6cf24a"/><stop offset=".55" stop-color="#22b33a"/><stop offset="1" stop-color="#0d7a26"/></linearGradient>
    <linearGradient id="mkg2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0d7a26"/><stop offset=".5" stop-color="#22b33a"/><stop offset="1" stop-color="#5bea3a"/></linearGradient>
  </defs>
  <g id="mane" fill="url(#mkg1)">
    <path d="M165 112 C230 70 300 58 360 62 C300 78 240 100 190 125 Z"/>
    <path d="M60 300 C70 220 120 160 200 135 C250 122 280 125 275 127 C200 160 130 210 95 300 C80 300 68 302 60 300 Z"/>
    <path d="M75 470 C40 380 70 290 140 230 C180 200 205 190 210 192 C150 250 110 330 120 430 C122 470 100 478 75 470 Z"/>
    <path d="M150 515 C120 430 140 330 200 260 C235 220 270 200 280 196 C230 260 200 330 205 420 C210 470 180 520 150 515 Z"/>
    <path d="M135 470 C140 500 150 520 160 530 C150 525 138 505 135 470 Z"/>
  </g>
  <g id="body">
    <path fill="#fff" d="M432 25 C455 45 458 75 452 92 C470 82 485 74 496 70 C494 95 484 112 476 124
      C520 150 556 196 584 238 C602 262 624 276 632 290 C636 310 628 330 612 340 C596 348 576 350 558 348
      C540 350 528 372 536 400 C552 440 588 480 604 530 C616 556 622 590 620 650 L620 692 L118 692
      C150 640 190 600 228 560 C262 520 262 480 248 440 C230 390 218 340 230 290
      C246 230 290 170 340 130 C370 106 396 92 410 78 C416 58 422 40 432 25 Z"/>
    <path id="eye" fill="#0a0f0b" d="M474 178 C490 176 508 186 520 204 C502 206 484 198 474 178 Z"/>
    <circle fill="#0a0f0b" cx="606" cy="288" r="6"/>
    <path id="jaw" fill="#0a0f0b" d="M382 234 C370 272 384 308 428 334 C454 348 484 350 508 344 C476 338 446 324 424 302 C404 282 396 260 398 238 C394 232 386 230 382 234 Z"/>
  </g>
  <g id="play">
    <path fill="#0a0f0b" d="M318 362 C300 352 288 360 288 380 L288 550 C288 570 302 578 320 568 L476 482 C496 470 496 452 476 440 Z"/>
    <path fill="#5bea3a" d="M322 400 L322 534 L452 462 Z"/>
  </g>
  <g id="base" fill="url(#mkg2)">
    <path d="M410 590 C470 560 540 545 600 548 C612 560 614 572 610 580 C540 574 480 586 420 610 Z"/>
    <path d="M360 640 C440 600 530 588 612 600 L614 630 C530 620 450 634 380 660 Z"/>
    <path d="M410 692 C470 664 545 654 616 660 L618 692 Z"/>
  </g>
</svg>`;
  const play = ({ force = false, onDone, src = 'brand/livo-ot.png' } = {}) => new Promise((resolve) => {
    if (!force && localStorage.getItem(KEY)) { resolve(false); onDone?.(); return; }
    if (!document.getElementById('mkIntroCss')) {
      const st = document.createElement('style'); st.id = 'mkIntroCss'; st.textContent = CSS; document.head.appendChild(st);
    }
    const el = document.createElement('div'); el.id = 'mkIntro';
    el.innerHTML = `<div class="grid"></div><button class="skip" type="button">O'tkazib yuborish ›</button>
      <div class="stage"><div class="title">LIVO Chess <em>Maktab</em></div><div class="glow"></div><div class="floor"></div><div class="shadow"></div>
        <div class="horse"><div class="body"><div class="breath">${OT_SVG}</div><div class="medal">${MEDAL}</div></div></div>
        <div class="tag">O'qib, o'ynab o'rganing</div></div>
      <button class="cont" type="button">Davom etish</button>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const $ = (s) => el.querySelector(s);
    const stage = $('.stage'), horse = $('.horse'), body = $('.body'), shadow = $('.shadow'), medal = $('.medal');
    const timers = [], anims = [];
    let finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      try { localStorage.setItem(KEY, '1'); } catch (_) { /* yashirin rejim */ }
      timers.forEach(clearTimeout); anims.forEach((a) => { try { a.cancel(); } catch (_) {} });
      el.classList.add('out'); setTimeout(() => el.remove(), 650); resolve(true); onDone?.();
    };
    $('.skip').onclick = finish; $('.cont').onclick = finish;
    const later = (ms, f) => timers.push(setTimeout(f, ms));
    const A = (node, kf, o) => { const a = node.animate(kf, { fill: 'forwards', ...o }); anims.push(a); return a; };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !horse.animate) {
      horse.style.opacity = 1; horse.style.transform = `translateX(${stage.clientWidth / 2}px)`; medal.style.opacity = 1;
      ['.title', '.tag', '.cont'].forEach((s) => $(s).classList.add('on')); return;
    }
    const W = stage.clientWidth, mid = W / 2;
    let x = -80, t = 300;
    horse.style.opacity = 1; shadow.style.opacity = 1;
    const at = (xx, y = 0) => `translateX(${xx}px) translateY(${-y}px)`;
    horse.style.transform = at(x);
    // Bitta jonli sakrash: cho'kish (tayyorlanish) -> cho'zilib uchish -> qo'nishda bosilish -> tiklanish
    const hop = (nx, h, dur) => {
      const sx = x, d0 = t;
      A(body, [{ transform: 'scale(1,1)' }, { transform: 'scale(1.12,.84) rotate(4deg)' }], { duration: 150, delay: d0, easing: 'ease-in' });
      const kf = [];
      for (let i = 0; i <= 10; i++) { const o = i / 10; kf.push({ offset: o, transform: at(sx + (nx - sx) * o, h * 4 * o * (1 - o)) }); }
      A(horse, kf, { duration: dur, delay: d0 + 150, easing: 'linear' });
      A(body, [{ transform: 'scale(.9,1.14) rotate(-12deg)', offset: 0 }, { transform: 'scale(.96,1.06) rotate(-4deg)', offset: .45 },
        { transform: 'scale(1,1) rotate(8deg)', offset: .8 }, { transform: 'scale(1.18,.8) rotate(2deg)', offset: 1 }],
        { duration: dur, delay: d0 + 150, easing: 'ease-out' });
      A(body, [{ transform: 'scale(1.18,.8)' }, { transform: 'scale(.95,1.06)' }, { transform: 'scale(1,1)' }],
        { duration: 320, delay: d0 + 150 + dur, easing: 'ease-out' });
      A(shadow, [{ transform: `translateX(${sx}px) scale(1)`, opacity: .9 }, { transform: `translateX(${(sx + nx) / 2}px) scale(.45)`, opacity: .35, offset: .5 },
        { transform: `translateX(${nx}px) scale(1.1)`, opacity: .95 }], { duration: dur, delay: d0 + 150 });
      x = nx; t = d0 + 150 + dur + 320;
    };
    const steps = 3, step = (mid - x) / steps;
    hop(x + step, 70, 620); hop(x + step, 90, 660); hop(mid, 110, 720);
    later(t, () => $('.glow').classList.add('on'));
    // Chapga, keyin o'ngga qarash (3D burilish), boshini sal qimirlatish
    const look = [{ transform: 'rotateY(0) rotate(0)' }, { transform: 'rotateY(-38deg) rotate(-3deg)', offset: .22 }, { transform: 'rotateY(-38deg) rotate(1deg)', offset: .38 },
      { transform: 'rotateY(0) rotate(0)', offset: .5 }, { transform: 'rotateY(180deg) rotate(3deg)', offset: .7 }, { transform: 'rotateY(180deg) rotate(-1deg)', offset: .82 },
      { transform: 'rotateY(0) rotate(0)', offset: 1 }];
    A(body, look, { duration: 2200, delay: t + 150, easing: 'ease-in-out' });
    t += 2500;
    // Medal tushadi va bo'yniga taqiladi, ot quvonib kichik sakraydi
    later(t, () => {
      A(medal, [{ opacity: 0, transform: 'translateY(-220px) rotate(-25deg)' }, { opacity: 1, transform: 'translateY(6px) rotate(8deg)', offset: .7 },
        { opacity: 1, transform: 'translateY(0) rotate(-5deg)', offset: .85 }, { opacity: 1, transform: 'translateY(0) rotate(0)' }], { duration: 900, easing: 'ease-out' });
      A(medal, [{ transform: 'rotate(0)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(0)' }],
        { duration: 1600, delay: 900, iterations: Infinity, easing: 'ease-in-out', fill: 'none' });
    });
    later(t + 900, () => {
      for (let i = 0; i < 14; i++) {
        const s = document.createElement('i'); s.className = 'spark'; s.style.left = mid + 'px'; s.style.bottom = '150px'; stage.appendChild(s);
        const a = Math.PI * 2 * i / 14, r = 70 + Math.random() * 50;
        A(s, [{ opacity: 1, transform: 'translate(0,0) scale(1)' }, { opacity: 0, transform: `translate(${Math.cos(a) * r}px, ${-Math.sin(a) * r}px) scale(.3)` }], { duration: 900, easing: 'ease-out' });
      }
      x = mid; t = 0; hop(mid, 40, 420);
      $('.title').classList.add('on');
    });
    later(t + 1600, () => $('.tag').classList.add('on'));
    later(t + 2100, () => $('.cont').classList.add('on'));
    later(t + 5000, finish);
  });
  window.maktabIntro = play;
})();
