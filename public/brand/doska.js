/* LIVO: telefonda doska surmasdan to'liq ko'rinsin.
 * Doska tepasidagi qism ko'p joy olsa, avval o'sha qism ixchamlashadi (html.dq1, keyin html.dq2, qoidalari doska.css da),
 * shunda ham sig'masa doskaning o'zi ekranga moslab kichrayadi. Kompyuterda (kengligi 960 px dan katta) hech narsa o'zgarmaydi.
 * O'yin ekrani (#s-game) o'z hisobidan foydalanadi (gameLayout), unga tegilmaydi. */
(() => {
  // qut — joylashuvi o'lchanadigan element; past — doska ostida ham ko'rinib tursa yaxshi bo'ladigan joy (px)
  const EKRAN = [
    { qut: '#p-puzzle.on #pzBoard', past: 52 },
    { qut: '#p-coords.on #cgBoard', past: 0 },
    { qut: '#p-collect.on #clBoard', past: 52 },
    { qut: '#p-road.on #rdBoard', past: 52 },
    { qut: '#s-puzzles.on #pzBoard', past: 44 },
    { qut: '#s-analysis.on #anBoard', past: 0 },
    { qut: '#s-learn.on #lxBoardWrap > .board', past: 0 },
    { qut: '.bwrap', past: 52 },
    { qut: '#main > .cols > .left > .board', past: 52 },
    { qut: '.center > .boardbox', past: 130, ulush: 0.84 } // jonli dars: ostida suhbat va kameralar
  ];
  const ENG_KICHIK = 160; const ZAXIRA = 6;
  const root = document.documentElement; const tg = window.Telegram && window.Telegram.WebApp;
  let oldingi = null; let kutilmoqda = false;

  const korinadi = (e) => !!e && e.getClientRects().length > 0;
  // Ko'rinadigan joyning pastki chegarasi: ekran (yoki Telegram oynasi) va pastga yopishgan panel
  const chegara = () => {
    let y = Math.min(window.innerHeight, (tg && tg.viewportStableHeight) || Infinity);
    for (const p of document.querySelectorAll('nav.tabbar, nav.tabs, .pzbar')) {
      if (!korinadi(p) || getComputedStyle(p).position !== 'fixed') continue;
      const t = p.getBoundingClientRect().top; if (t > y * 0.5) y = Math.min(y, t);
    }
    return y;
  };
  // Doskaning sahifa boshidan masofasi (sahifa surilgan bo'lsa ham bir xil)
  const tepa = (e) => {
    let y = e.getBoundingClientRect().top + window.scrollY;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) y += p.scrollTop;
    return y;
  };
  const daraja = (n) => { root.classList.toggle('dq1', n >= 1); root.classList.toggle('dq2', n >= 2); };
  const tozala = (e) => { if (e) { e.style.removeProperty('width'); e.style.removeProperty('margin-left'); e.style.removeProperty('margin-right'); } };

  // Klaviatura ochiq (xabar yozilyapti) paytda doska o'lchami o'zgarmasin
  const yozilyapti = () => !!oldingi && korinadi(oldingi) && !!document.activeElement && document.activeElement.matches('input:not([type=checkbox]):not([type=range]), textarea');
  const mosla = () => {
    kutilmoqda = false;
    if (yozilyapti()) return;
    let ekran = null; let el = null;
    if (window.innerWidth < 960) for (const s of EKRAN) { const e = document.querySelector(s.qut); if (korinadi(e)) { ekran = s; el = e; break; } }
    const surilgan = window.scrollY;
    if (oldingi && oldingi !== el) tozala(oldingi);
    if (!el) { oldingi = null; daraja(0); return; }
    const eski = el.style.width;
    tozala(el);
    let kerak; let joy;
    for (let n = 0; n <= 2; n++) {
      daraja(n); kerak = el.offsetHeight; joy = chegara() - tepa(el);
      if (kerak + ekran.past <= joy) break;
    }
    const eni = el.offsetWidth; const yon = eni - kerak; // yon: doska yonidagi baho ustuni
    const ozi = Math.max(ENG_KICHIK, eni * (ekran.ulush || 0), Math.min(eni, joy - ZAXIRA - (ekran.ulush ? ekran.past : 0) + yon));
    if (ozi < eni) {
      const w = Math.floor((ozi - yon) / 8) * 8 + yon;
      const ota = el.parentElement; const c = getComputedStyle(ota);
      const chet = (ota.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - w) / 2 + 'px'; // o'rtada tursin (chetdan chetga doskada manfiy bo'ladi)
      el.style.setProperty('width', w + 'px', 'important');
      el.style.setProperty('margin-left', chet, 'important'); el.style.setProperty('margin-right', chet, 'important');
    }
    if (window.scrollY !== surilgan) window.scrollTo(0, surilgan);
    if (el.style.width !== eski || oldingi !== el) document.body.dispatchEvent(new Event('chessground.resize'));
    oldingi = el;
  };
  const sora = () => { if (!kutilmoqda) { kutilmoqda = true; requestAnimationFrame(mosla); } };

  const boshla = () => {
    // Bo'lim ochilsa, yozuv uzun-qisqa bo'lsa yoki masala almashsa, qayta hisoblanadi
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(mosla);
      document.querySelectorAll('.pane, .screen, .pztest, .stormbar, .cgoal, .tq-q, #lxBoardWrap, #main, #status, .cols, #room, #room > .top, #files, #turnbar').forEach((e) => ro.observe(e));
    }
    window.addEventListener('resize', () => { if (yozilyapti()) document.activeElement.scrollIntoView({ block: 'nearest' }); else sora(); });
    document.addEventListener('focusout', () => setTimeout(sora, 300));
    window.addEventListener('orientationchange', () => setTimeout(sora, 250));
    try { if (tg && tg.onEvent) tg.onEvent('viewportChanged', sora); } catch (_) { /* eski Telegram */ }
    try { document.fonts.ready.then(sora); } catch (_) { /* eski brauzer */ }
    sora();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boshla); else boshla();
})();
