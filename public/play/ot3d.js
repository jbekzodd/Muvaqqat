/* LIVO: haqiqiy 3D ot. Asl logodan qalinlik bilan "quyilgan" model:
   old yuzi, orqa yuzi va 20 qatlamli yon devor (qorong'iroq, qirrasi yumaloq). Aylanganda
   yonlari va orqasi ko'rinadi, yorug'lik burchakka qarab o'zgaradi.
   window.livoOt3D(el, { size: 200, depth: 34, src, spin: true, medal: false }) */
(function () {
  const CSS = `.ot3d{position:relative;perspective:900px;display:grid;place-items:center}
  .ot3d .m{position:relative;transform-style:preserve-3d;will-change:transform}
  .ot3d .l{position:absolute;inset:0;backface-visibility:visible}
  .ot3d .f{background-size:contain;background-repeat:no-repeat;background-position:center}
  .ot3d .s{-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center}
  .ot3d .md{position:absolute;left:38%;top:58%;width:22%;transform-style:preserve-3d}
  .ot3d .md i{position:absolute;inset:0;border-radius:50%;aspect-ratio:1;background:radial-gradient(circle at 35% 30%,#fff6c8,#f3c234 40%,#b07a10 80%);box-shadow:inset 0 0 0 3px #ffe58a}
  .ot3d .md b{position:absolute;left:50%;top:-70%;width:28%;height:80%;margin-left:-14%;background:linear-gradient(#2a6bd8,#1847a3)}
  .ot3d .md span{position:absolute;inset:0;display:grid;place-items:center;font:800 14px system-ui;color:#7a4c00}
  .ot3d .gr{position:absolute;left:10%;right:10%;bottom:-6%;height:12%;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.6),transparent)}`;
  let styled = false;
  window.livoOt3D = (el, o = {}) => {
    if (!styled) { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); styled = true; }
    const size = o.size || 200, depth = o.depth || Math.round(size * 0.16), src = o.src || 'brand/ot-asl-512.png';
    const w = Math.round(size * 0.89), h = size, N = 20;
    el.classList.add('ot3d'); el.style.width = size * 1.2 + 'px'; el.style.height = size * 1.25 + 'px';
    const m = document.createElement('div'); m.className = 'm'; m.style.width = w + 'px'; m.style.height = h + 'px';
    const sides = [];
    for (let i = 0; i < N; i++) {
      const z = -depth / 2 + (depth * (i + .5)) / N;
      const d = document.createElement('div'); d.className = 'l f';
      d.style.backgroundImage = `url(${src})`;
      // Qirralari sal ichkarida: yumaloq (faska) ko'rinish
      const edge = Math.abs(z) / (depth / 2), sc = 1 - Math.pow(edge, 3) * 0.035;
      d.style.transform = `translateZ(${z}px) scale(${sc})`;
      // Yon devor: asl ranglar, qorong'iroq (oq tana kulrang, yashil yol to'q yashil)
      d.style.filter = `brightness(${(0.5 - edge * 0.12).toFixed(3)}) saturate(1.15)`;
      m.appendChild(d); sides.push({ d, edge });
    }
    const front = document.createElement('div'); front.className = 'l f'; front.style.backgroundImage = `url(${src})`;
    front.style.transform = `translateZ(${depth / 2 + .5}px)`;
    const back = document.createElement('div'); back.className = 'l f'; back.style.backgroundImage = `url(${src})`;
    back.style.transform = `translateZ(${-depth / 2 - .5}px)`;
    m.append(back, front);
    if (o.medal) {
      const md = document.createElement('div'); md.className = 'md'; md.innerHTML = '<b></b><i></i><span>1</span>';
      md.style.transform = `translateZ(${depth / 2 + 6}px)`; m.appendChild(md);
      const md2 = md.cloneNode(true); md2.style.transform = `translateZ(${-depth / 2 - 6}px) rotateY(180deg)`; m.appendChild(md2);
    }
    const gr = document.createElement('div'); gr.className = 'gr';
    el.append(gr, m);
    let ang = o.start || 0, tilt = 0, raf = 0, last = performance.now();
    const light = () => {
      const a = ang * Math.PI / 180, c = Math.cos(a);
      // Old va orqa yuz: yorug'likka qaragani yorqinroq
      front.style.filter = `brightness(${0.62 + 0.45 * Math.max(0, c)})`;
      back.style.filter = `brightness(${0.62 + 0.45 * Math.max(0, -c)}) saturate(.9)`;
      gr.style.transform = `scaleX(${0.75 + 0.25 * Math.abs(c)})`;
    };
    const set = () => { m.style.transform = `rotateX(${tilt}deg) rotateY(${ang}deg)`; light(); };
    const loop = (now) => {
      const dt = Math.min(50, now - last); last = now;
      if (o.spin !== false) ang = (ang + dt * (o.speed || 0.06)) % 360;
      tilt = Math.sin(now / 900) * 6;
      m.style.translate = `0 ${Math.sin(now / 450) * 4}px`;
      set(); raf = requestAnimationFrame(loop);
    };
    set();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) raf = requestAnimationFrame(loop);
    return { el, model: m, setAngle: (a) => { ang = a; set(); }, stop: () => cancelAnimationFrame(raf) };
  };
})();
