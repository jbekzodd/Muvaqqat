/* LIVO tahlil: o'yindan keyingi belgili tahlil oynasi va ilovadan chiqib ketish hisobchisi.
 * index.html'dan alohida fayl: <script src="/play/analysis.js"> (modul skriptdan oldin yuklanadi).
 *  1) O'yin WebSocket'ini kuzatadi va o'yin paytida ilova yashirinsa/qaytsa serverga {t:'focus'} yuboradi
 *     (navbat kimdaligini server o'zi tekshiradi).
 *  2) #tahlil=<id> havolasi yoki natija kartasidagi "📊 LIVO tahlil" tugmasi bilan tahlil oynasini ochadi.
 */
(() => {
  'use strict';
  // ---------------- 1. Fokus hisobchisi ----------------
  let sock = null; let activeId = null; let away = false;
  const Orig = window.WebSocket;
  if (Orig && !Orig.__livo) {
    const Wrapped = function (url, protocols) {
      const s = protocols === undefined ? new Orig(url) : new Orig(url, protocols);
      if (/\/ws$/.test(String(url))) {
        sock = s;
        s.addEventListener('message', (e) => {
          try {
            const m = JSON.parse(e.data);
            if (m.t === 'state' && m.game) {
              if (m.game.status === 'active') activeId = m.game.id;
              else if (activeId === m.game.id) activeId = null;
              showAway(m.game);
            }
          } catch (_) { /* e'tiborsiz */ }
        });
      }
      return s;
    };
    Wrapped.prototype = Orig.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach((k) => { Wrapped[k] = Orig[k]; });
    Wrapped.__livo = true;
    window.WebSocket = Wrapped;
  }
  const report = (isAway) => {
    if (isAway === away) return;
    away = isAway;
    if (!activeId || !sock || sock.readyState !== 1) return;
    try { sock.send(JSON.stringify({ t: 'focus', id: activeId, away: isAway })); } catch (_) { /* uzilgan */ }
  };
  // Ilova yashirildi / yopildi — server 25 s qaytishini kutadi (o'yindan chiqib ketish qoidasi)
  const presence = (hidden) => {
    if (!activeId || !sock || sock.readyState !== 1) return;
    try { sock.send(JSON.stringify({ t: 'presence', id: activeId, hidden })); } catch (_) { /* uzilgan */ }
  };
  document.addEventListener('visibilitychange', () => presence(document.visibilityState === 'hidden'));
  window.addEventListener('pagehide', () => presence(true));
  window.addEventListener('pageshow', () => presence(false));

  // Raqib chiqib ketgan bo'lsa — ismi ostida qaytish uchun qolgan soniyalar
  let awayMap = null; let awayTick = null;
  function paintAway() {
    for (const row of document.querySelectorAll('#gPlay .player')) {
      const until = awayMap && awayMap[row.dataset.side];
      let el = row.querySelector('.lvAway');
      if (!until) { if (el) el.remove(); continue; }
      if (!el) {
        el = document.createElement('div'); el.className = 'lvAway';
        el.style.cssText = 'font-size:12px;font-weight:800;color:#f5a524;margin-top:2px;white-space:nowrap';
        (row.querySelector('.nm') || row).appendChild(el);
      }
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      el.textContent = `⏳ O'yindan chiqdi · ${s} s kutilmoqda`;
    }
  }
  function showAway(g) {
    awayMap = null;
    if (g.status === 'active' && g.away) { awayMap = {}; for (const k in g.away) awayMap[k] = Date.now() + g.away[k]; }
    paintAway();
    if (awayMap && !awayTick) awayTick = setInterval(paintAway, 250);
    if (!awayMap && awayTick) { clearInterval(awayTick); awayTick = null; }
  }
  document.addEventListener('visibilitychange', () => report(document.visibilityState === 'hidden'));
  window.addEventListener('blur', () => report(true));
  window.addEventListener('focus', () => report(false));
  window.addEventListener('pagehide', () => report(true));

  // ---------------- 2. Tahlil oynasi ----------------
  // Belgilar va donali yozuv: brand/livo-uslub.js. U yuklanmagan bo'lsa, oddiy yozuv qoladi
  const U = window.LivoUslub || { MARKS: {}, mark: () => '', fig: (x) => esc(x) };
  const CLS = Object.fromEntries([['brilliant', '!!', 'Ajoyib', '#5bea3a'], ['best', '★', 'Eng yaxshi', '#5bea3a'], ['good', '✓', 'Yaxshi', '#c9d3c6'], ['book', '≡', 'Nazariya', '#c9d3c6'],
    ['inaccuracy', '?!', 'Noaniq', '#f2c23e'], ['mistake', '?', 'Xato', '#f58a2b'], ['blunder', '??', "Qo'pol xato", '#ff8f6b']].map(([k, m, l, c]) => [k, [U.mark(k) || m, l, c]]));
  const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const ICP = { x: 'M18 6 6 18M6 6l12 12', first: 'm17 18-6-6 6-6M7 6v12', prev: 'm15 18-6-6 6-6', next: 'm9 18 6-6-6-6', last: 'm7 18 6-6-6-6M17 6v12' };
  const IC = (k) => `<svg class="ic" viewBox="0 0 24 24"><path d="${ICP[k]}"/></svg>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const secs = (ms) => { if (ms == null) return ''; const s = ms / 1000; const t = Math.round(s); return s < 9.95 ? `${String(Math.round(s * 10) / 10).replace('.', ',')} s` : t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  // Baho grafigi: och qism — oqning yutish ehtimoli, nuqtalar — jiddiy xatolar. Bosilsa, o'sha yurishga o'tadi
  const graph = () => {
    const P = S.T.plies; const n = P.length; if (n < 4) return '';
    const x = (i) => ((i + 1) / n * 300).toFixed(1); const y = (cp) => (60 - wp(cp) * 0.6).toFixed(1);
    const area = `<svg class="gr" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60 L0 ${y(20)} ${P.map((m, i) => `L${x(i)} ${y(m.evalAfter)}`).join(' ')} L300 60 Z" fill="#e7e0cb"/><path d="M0 30H300" stroke="#7d9185" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/></svg>`;
    const tur = S.T.turning || [];
    const dots = P.map((m, i) => (['blunder', 'brilliant'].includes(m.cls) && !tur.includes(i) ? `<span class="gd" style="left:${((i + 1) / n * 100).toFixed(2)}%;top:${Math.min(84, Math.max(16, y(m.evalAfter) / 0.6)).toFixed(1)}%">${U.mark(m.cls)}</span>` : '')).join('');
    const turn = tur.map((i, k) => { const m = P[i]; const c = ['inaccuracy', 'mistake', 'blunder'].includes(m.cls) ? m.cls : '';
      return `<button class="tp" data-t="${i}" aria-label="${k + 1}-burilish nuqtasi: ${moveNo(i, m.san)}" style="left:clamp(12px,${((i + 1) / n * 100).toFixed(2)}%,calc(100% - 12px));top:clamp(12px,${(100 - wp(m.evalAfter)).toFixed(1)}%,calc(100% - 12px))"><i class="${c}">${k + 1}</i></button>`; }).join('');
    const mx = Math.max(1, ...P.map((m) => m.ms || 0)); const has = P.filter((m) => m.ms != null).length > 5;
    const bars = has ? `<div class="gt">${P.map((m, i) => `<i data-t="${i}" class="${i % 2 ? '' : 'w'}" style="--h:${Math.max(4, Math.sqrt((m.ms || 0) / mx) * 100).toFixed(0)}%"></i>`).join('')}</div>` : '';
    return `<div class="gw" id="lvG" role="img" aria-label="Baho va o'ylash vaqti grafigi"><div class="ga">${area}${dots}${turn}</div>${bars}<b id="lvC"></b></div>`;
  };
  const moveNo = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}${san}`;
  const wp = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

  const css = `
  #lvT{position:fixed;inset:0;z-index:9999;background:var(--bg,#0a100d);color:var(--text,#f5efdf);overflow:auto;font-family:Archivo,system-ui,sans-serif;font-size:16px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  #lvT .w{max-width:520px;margin:0 auto;padding:calc(10px + env(safe-area-inset-top)) 16px 0}
  #lvT .hd{display:flex;align-items:center;gap:12px;margin-bottom:6px}
  #lvT .hd b{font-size:18px;font-weight:700;flex:1;line-height:1.25;order:2}#lvT .hd small{color:var(--muted,#a3b0a6);font-weight:600;font-size:14px}
  #lvT .x{background:var(--surface-2,#1e2922);border-radius:50%;width:44px;height:44px;display:grid;place-items:center;order:1}
  #lvT svg.ic{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
  #lvT .pl{display:flex;align-items:center;gap:10px;padding:6px 0;min-height:44px}
  #lvT .pl .sd{width:16px;height:16px;border-radius:5px;flex:none}#lvT .pl .sd.w0{background:#f5efdf}#lvT .pl .sd.b0{background:#2a332d;box-shadow:0 0 0 1.5px #a3b0a6}
  #lvT .pl .n{flex:1;min-width:0;font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#lvT .pl .n small{color:var(--muted,#a3b0a6);font-weight:600;margin-left:6px;font-size:14px}
  #lvT .acc{font-weight:800;font-stretch:84%;font-size:26px;font-variant-numeric:tabular-nums}
  #lvT .ch{display:flex;gap:9px}#lvT .ch span{display:flex;align-items:center;gap:4px;font:700 15px/1 inherit;font-variant-numeric:tabular-nums}#lvT .ch .bm{width:19px;height:19px}
  #lvT .bw{display:flex;margin:0 -16px}
  #lvT .ev{width:12px;background:#050a07;position:relative;overflow:hidden;flex:none}#lvT .ev i{position:absolute;left:0;right:0;background:var(--text,#f5efdf);transition:height .25s,top .25s}
  #lvT .cg-wrap{flex:1;aspect-ratio:1;position:relative;overflow:hidden;background:var(--sq-tx,none),conic-gradient(var(--sq-dark,#5d7b67) 0 25%,var(--sq-light,#e7e0cb) 0 50%,var(--sq-dark,#5d7b67) 0 75%,var(--sq-light,#e7e0cb) 0) 0 0/25% 25%}
  #lvT .cg-wrap piece{position:absolute;width:12.5%;height:12.5%;pointer-events:none}
  #lvT .hl{position:absolute;width:12.5%;height:12.5%;background:var(--sq-last,rgba(197,191,54,.5))}#lvT .hl.xx{background:rgba(240,110,70,.62)}
  #lvT .bdg{position:absolute;width:6.6%;aspect-ratio:1;z-index:3;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}#lvT .bdg .bm{width:100%;height:100%;display:block}
  #lvT svg.ar{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}
  #lvT .info{padding:14px 0 4px;min-height:92px}
  #lvT .info .t{font-weight:800;font-stretch:84%;font-size:30px;line-height:1.05;display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px}#lvT .info .t small{color:var(--muted,#a3b0a6);font-weight:600;font-size:16px;font-stretch:100%;margin-left:auto}
  #lvT .info .k{display:inline-flex;align-items:center;gap:8px;font-size:17px;font-weight:700;font-stretch:100%}#lvT .info .k .bm{width:28px;height:28px}#lvT .info .b{font-weight:700;margin-top:8px}#lvT .info .b span{color:var(--go,#5bea3a)}
  #lvT .nav{display:grid;grid-template-columns:repeat(2,min(56px,12.5vw)) 1fr repeat(2,min(56px,12.5vw));gap:6px;position:sticky;bottom:0;background:var(--bg,#0a100d);margin:8px -16px 0;padding:10px 16px calc(14px + env(safe-area-inset-bottom));z-index:5;border-top:1px solid var(--line,#26322b)}
  #lvT .nav button{background:var(--surface-2,#1e2922);border-radius:16px;min-height:56px;font:700 17px/1.2 inherit;display:grid;place-items:center}
  #lvT .nav button[data-j="bad"]{background:var(--go,#5bea3a);color:var(--go-ink,#07210c);font-weight:800;font-size:17px;white-space:nowrap}
  #lvT .jp button{color:var(--muted,#a3b0a6);font-weight:650;min-height:44px;text-decoration:underline;text-underline-offset:4px}
  #lvT .ml{display:flex;flex-wrap:wrap;gap:2px;max-height:222px;overflow:auto;position:relative;scrollbar-width:thin;margin-bottom:8px}#lvT .ml button{border-radius:10px;padding:0 9px;min-height:42px;font:650 16px/1 inherit;display:inline-flex;align-items:center}
  #lvT .ml button.on{background:var(--ivory,#f5efdf);color:var(--ivory-ink,#14201a)}#lvT .ml .bm{width:20px;height:20px;margin-left:5px}#lvT .ml em{font-style:normal;color:var(--muted,#a3b0a6);margin-right:4px}#lvT .ml .on em,#lvT .ml .on i{color:#3c4a41}
  #lvT .ml i{font:600 13px/1 inherit;font-style:normal;color:var(--muted,#a3b0a6);margin-left:6px}#lvT .why{margin-top:8px;font-size:16px;line-height:1.45}#lvT .tm{margin-top:6px;font-size:14px;color:var(--muted,#a3b0a6)}
  #lvT .gw{position:relative;margin:10px 0 6px;cursor:pointer}#lvT .ga{position:relative;height:78px}#lvT .gr{display:block;width:100%;height:78px;border-radius:12px 12px 4px 4px;background:var(--surface,#131b16)}#lvT .gd{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px}#lvT .gd .bm{width:22px;height:22px;display:block}
  #lvT .tp{position:absolute;width:36px;height:36px;margin:-18px 0 0 -18px;padding:0;background:none;display:grid;place-items:center;z-index:2}#lvT .tp i{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:800 12px/1 inherit;font-style:normal;background:#2a332d;color:#f5efdf;box-shadow:0 0 0 2px var(--bg,#0a100d)}#lvT .tp .inaccuracy{background:#f2c23e;color:#2b1f00}#lvT .tp .mistake{background:#f58a2b;color:#2c1200}#lvT .tp .blunder{background:#e8432e;color:#fff}
  #lvT .gt{display:flex;height:48px;margin-top:3px;background:var(--surface,#131b16);border-radius:4px 4px 12px 12px;overflow:hidden;padding:6px 0 0}#lvT .gt i{flex:1;display:flex;align-items:flex-end;padding:0 min(3px,12%)}#lvT .gt i::before{content:"";width:100%;height:var(--h);background:#6f8276;border-radius:3px 3px 0 0}#lvT .gt .w::before{background:#e7e0cb}#lvT .gt .on::before{background:var(--go,#5bea3a)}
  #lvC{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--go,#5bea3a);pointer-events:none}
  #lvT .lock{background:var(--surface,#131b16);border-radius:20px;padding:16px;margin:12px 0;font-weight:600;line-height:1.45}
  #lvT .msg{color:var(--muted,#a3b0a6);font-weight:600;text-align:center;padding:40px 10px;line-height:1.5}
  @media (min-width:900px){
    #lvT .w{max-width:1180px;padding:18px 28px}
    #lvT .g2{display:grid;grid-template-columns:min(620px,calc(100vh - 190px)) minmax(320px,1fr);gap:28px;align-items:start}
    #lvT .bw{margin:0;border-radius:14px;overflow:hidden}
    #lvT .g2>div:last-child{display:flex;flex-direction:column;height:min(720px,calc(100vh - 100px))}
    #lvT .ml{flex:1;max-height:none;min-height:60px;overflow:auto;align-content:start;scrollbar-width:thin}#lvT .nav{margin:0;padding:12px 0 0;border:0;position:static}
  }`;

  const auth = () => {
    const h = {};
    const tg = window.Telegram?.WebApp;
    if (tg?.initData) h['x-init-data'] = tg.initData;
    else { try { const gt = sessionStorage.getItem('livo_gt'); if (gt) h['x-game-token'] = gt; } catch (_) { /* yo'q */ } }
    const dev = new URLSearchParams(location.search).get('dev'); if (dev) h['x-dev'] = dev;
    return h;
  };

  // Yurishlarni oddiy doskada qo'llash (rokirovka, en passant, o'zgarish)
  const parseFen = (fen) => {
    const b = Array.from({ length: 8 }, () => Array(8).fill(null));
    (fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').split(' ')[0].split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) { if (/\d/.test(ch)) f += Number(ch); else { b[r][f++] = { c: ch === ch.toUpperCase() ? 'w' : 'b', t: ch.toLowerCase() }; } }
    });
    return b;
  };
  const at = (b, sq) => b[8 - Number(sq[1])][sq.charCodeAt(0) - 97];
  const put = (b, sq, v) => { b[8 - Number(sq[1])][sq.charCodeAt(0) - 97] = v; };
  const apply = (b0, uci) => {
    const b = b0.map((r) => r.slice());
    const from = uci.slice(0, 2); const to = uci.slice(2, 4); const p = at(b, from);
    if (!p) return b;
    if (p.t === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      const r = from[1]; const kside = to[0] === 'g';
      put(b, (kside ? 'f' : 'd') + r, at(b, (kside ? 'h' : 'a') + r)); put(b, (kside ? 'h' : 'a') + r, null);
    }
    if (p.t === 'p' && from[0] !== to[0] && !at(b, to)) put(b, to[0] + from[1], null);
    put(b, from, null);
    put(b, to, uci[4] ? { c: p.c, t: uci[4] } : p);
    return b;
  };

  let root = null; let S = null;
  const close = () => {
    root?.remove(); root = null; S = null;
    if (/(^|[#&])tahlil=/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); window.dispatchEvent(new HashChangeEvent('hashchange')); }
  };

  const open = async (id, tries = 0) => {
    if (!document.getElementById('lvTcss')) { const st = document.createElement('style'); st.id = 'lvTcss'; st.textContent = css; document.head.append(st); }
    if (!root) { root = document.createElement('div'); root.id = 'lvT'; document.body.append(root); }
    if (!root.querySelector('.lv-wait') || root.dataset.id !== id) root.innerHTML = `<div class="w"><div class="hd"><b>LIVO tahlil</b><button class="x" aria-label="Yopish">${IC('x')}</button></div><div class="msg">Tahlil yuklanmoqda…</div></div>`;
    root.dataset.id = id; root.querySelector('.x').onclick = close;
    let r;
    try { r = await (await fetch('/api/play/tahlil/' + encodeURIComponent(id), { headers: auth() })).json(); } catch (_) { r = null; }
    if (!root) return;
    if (!r?.success) {
      const wait = r?.code === 'none' && (r.ahead != null || tries < 12); // navbatda tursa, kutib turaveramiz
      const msg = root.querySelector('.msg');
      if (wait && window.LivoKit?.waitView) window.LivoKit.waitView(msg, r);
      else msg.innerHTML = wait ? "⏳ Tahlil tayyorlanmoqda, sahifa o'zi yangilanadi." : '❗ ' + esc(r?.message || "Tahlil ochilmadi. Birozdan keyin qayta urinib ko'ring.");
      if (wait) setTimeout(() => { if (root) open(id, tries + 1); }, r.pct != null ? 2000 : 8000);
      return;
    }
    const T = r.tahlil;
    const myColor = r.me && T.names.b?.id === r.me ? 'b' : 'w';
    S = { T, i: T.plies.length - 1, flip: myColor === 'b', boards: null };
    if (!T.locked) {
      const bs = [parseFen(T.startFen)];
      for (const m of T.plies) bs.push(apply(bs[bs.length - 1], m.uci));
      S.boards = bs;
    }
    draw();
  };

  const chips = (c) => ['inaccuracy', 'mistake', 'blunder']
    .map((k) => `<span title="${CLS[k][1]}">${CLS[k][0]}${c?.[k] || 0}</span>`).join('');

  const draw = () => {
    if (!root || !S) return;
    const { T } = S;
    const pl = (c) => {
      const n = T.names[c] || {}; const s = c === 'w' ? T.white : T.black;
      return `<div class="pl"><span class="sd ${c}0"></span><div class="n">${esc(n.name)}<small>${n.rating || ''}</small></div><div class="ch">${chips(s.counts)}</div><div class="acc">${s.acc != null ? s.acc + '%' : '—'}</div></div>`;
    };
    const top = S.flip ? 'w' : 'b'; const bot = S.flip ? 'b' : 'w';
    let body = `<div class="hd"><b>LIVO tahlil<br><small>${esc(T.resultText)} · ${esc(T.reasonText.toLowerCase())}${T.tc ? ' · ' + esc(T.tc) : ''}${T.at ? `<br>${esc(SITE[T.source] || 'LIVO Chess Play')} · ${esc(when(T.at))}` : ''}</small></b><button class="x" aria-label="Yopish">${IC('x')}</button></div>`;
    if (T.locked) {
      body += pl('w') + pl('b') +
        `<div class="lock">Bugungi bepul to'liq tahlil ishlatilgan. Yurishlar belgilari va yaxshiroq yurishlar LIVO Pro'da cheksiz ochiq.</div>` +
        `<div class="ml">${T.plies.map((m, i) => `<button disabled>${U.fig(moveNo(i, m.san))}</button>`).join('')}</div>`;
      root.innerHTML = `<div class="w">${body}</div>`;
      root.querySelector('.x').onclick = close;
      return;
    }
    body += '<div class="g2"><div>' + pl(top) + `<div class="bw"><div class="ev"><i></i></div><div class="cg-wrap" id="lvB"></div></div>` + pl(bot) +
      `</div><div><div class="info" id="lvI"></div>${graph()}
       <div class="ml" id="lvM">${T.plies.map((m, i) => { const c = CLS[m.cls]; const mk = c && !['good', 'book', 'best'].includes(m.cls) ? c[0] : ''; return `<button data-i="${i}">${i % 2 ? '' : `<em>${i / 2 + 1}.</em>`}${U.fig(m.san)}${mk}</button>`; }).join('')}</div>
       ${(T.km?.moments || []).length ? '<div class="jp"><button data-j="key">Asosiy lahzalar</button></div>' : ''}
       <div class="nav"><button data-n="first" aria-label="Boshiga">${IC('first')}</button><button data-n="prev" aria-label="Orqaga">${IC('prev')}</button><button data-j="bad">Keyingi xato</button><button data-n="next" aria-label="Oldinga">${IC('next')}</button><button data-n="last" aria-label="Oxiriga">${IC('last')}</button></div></div></div>`;
    root.innerHTML = `<div class="w">${body}</div>`;
    root.querySelector('.x').onclick = close;
    root.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => go({ first: -1, prev: S.i - 1, next: S.i + 1, last: T.plies.length - 1 }[b.dataset.n]); });
    const gr = root.querySelector('#lvG'); if (gr) gr.onclick = (e) => { const r = gr.getBoundingClientRect(); go(Math.max(-1, Math.min(T.plies.length - 1, Math.round((e.clientX - r.left) / r.width * T.plies.length) - 1))); };
    root.querySelectorAll('[data-t]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); go(Number(b.dataset.t)); }; });
    root.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => go(Number(b.dataset.i)); });
    root.querySelector('[data-j="bad"]').onclick = () => {
      const bad = (i) => ['mistake', 'blunder', 'inaccuracy'].includes(T.plies[i]?.cls);
      for (let i = S.i + 1; i < T.plies.length; i++) if (bad(i)) return go(i);
      for (let i = 0; i <= S.i; i++) if (bad(i)) return go(i);
    };
    const key = root.querySelector('[data-j="key"]'); if (key) key.onclick = () => {
      const ks = (T.km?.moments || []).slice().sort((a, b) => a - b);
      if (ks.length) go(ks.find((k) => k > S.i) ?? ks[0]);
    };
    let sx = null;
    const bEl = root.querySelector('#lvB');
    bEl.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    bEl.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(S.i + (dx < 0 ? 1 : -1)); sx = null; });
    paint();
  };

  const SITE = { lichess: 'Lichess', chesscom: 'Chess.com' };
  const when = (at) => { const d = new Date(at + 5 * 36e5); return `${d.getUTCDate()}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }; // Toshkent vaqti
  const go = (i) => { if (!S) return; S.i = Math.max(-1, Math.min(S.T.plies.length - 1, i)); paint(); };

  const pos = (sq) => {
    const f = sq.charCodeAt(0) - 97; const r = Number(sq[1]) - 1;
    return [(S.flip ? 7 - f : f) * 12.5, (S.flip ? r : 7 - r) * 12.5];
  };

  const paint = () => {
    if (!root || !S?.boards) return;
    const { T } = S; const b = S.boards[S.i + 1]; const m = T.plies[S.i];
    const el = root.querySelector('#lvB');
    let h = '';
    if (m) for (const sq of [m.from, m.to]) { const [x, y] = pos(sq); h += `<div class="hl${m.cls === 'blunder' ? ' xx' : ''}" style="left:${x}%;top:${y}%"></div>`; }
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[r][f]; if (!p) continue;
      const sq = String.fromCharCode(97 + f) + (8 - r); const [x, y] = pos(sq);
      h += `<piece class="${ROLE[p.t]} ${p.c === 'w' ? 'white' : 'black'}" style="left:${x}%;top:${y}%"></piece>`;
    }
    const c = m && CLS[m.cls];
    if (m && c && m.cls !== 'good') { const [x, y] = pos(m.to); h += `<div class="bdg" style="left:${Math.min(93, x + 8.6)}%;top:${Math.max(0.4, y - 2.4)}%">${c[0]}</div>`; }
    const bad = m && ['inaccuracy', 'mistake', 'blunder'].includes(m.cls);
    if (bad && m.best) {
      const [x1, y1] = pos(m.best.slice(0, 2)); const [x2, y2] = pos(m.best.slice(2, 4));
      h += `<svg class="ar" viewBox="0 0 100 100"><defs><marker id="lvAh" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4z" fill="#5bea3a"/></marker></defs>
        <line x1="${x1 + 6.25}" y1="${y1 + 6.25}" x2="${x2 + 6.25}" y2="${y2 + 6.25}" stroke="#5bea3a" stroke-width="2.2" stroke-linecap="round" opacity=".85" marker-end="url(#lvAh)"/></svg>`;
    }
    el.innerHTML = h;
    // Baho chizig'i
    const cp = m ? m.evalAfter : 20; const v = wp(cp);
    const bar = root.querySelector('.ev i');
    if (S.flip) { bar.style.top = '0'; bar.style.height = v + '%'; } else { bar.style.top = (100 - v) + '%'; bar.style.height = v + '%'; }
    // Ma'lumot
    const info = root.querySelector('#lvI');
    if (!m) info.innerHTML = `<div class="t">Boshlang'ich holat</div><div class="l">${esc((T.opening || '').replace(/^[A-E]\d\d /, ''))}</div>`;
    else {
      const label = S.i === T.km?.decisive ? 'Hal qiluvchi xato' : S.i === T.km?.finest ? 'Eng chiroyli yurish' : c ? c[1] : '';
      const pawns = Math.abs(cp) >= 9000 ? 'mat' : (cp / 100 > 0 ? '+' : '') + (cp / 100).toFixed(1);
      info.innerHTML = `<div class="t"><span>${U.fig(moveNo(S.i, m.san))}</span>${label ? `<span class="k" style="color:${c ? c[2] : 'inherit'}">${c ? c[0] : ''}${esc(label)}</span>` : ''}<small>${pawns}</small></div>` +
        (m.why ? `<div class="why">${esc(m.why)}</div>` : '') +
        (bad && m.bestSan ? `<div class="b">Yaxshisi: <span>${U.fig(m.bestSan)}</span></div>` : '') +
        (m.ms != null ? `<div class="tm">O'ylagan vaqti: ${secs(m.ms)}</div>` : '');
    }
    const cur = root.querySelector('#lvC'); if (cur) { cur.style.left = (S.i + 1) / T.plies.length * 100 + '%'; root.querySelectorAll('.gt i').forEach((x) => x.classList.toggle('on', Number(x.dataset.t) === S.i)); }
    root.querySelectorAll('#lvM button').forEach((x) => x.classList.toggle('on', Number(x.dataset.i) === S.i));
    // Faqat ro'yxatning o'zi suriladi: doska ko'zdan qochmaydi
    const ml = root.querySelector('#lvM'); const on = ml?.querySelector('button.on'); if (on) { const a = on.offsetTop - ml.offsetTop; if (a < ml.scrollTop || a + on.offsetHeight > ml.scrollTop + ml.clientHeight) ml.scrollTop = a - ml.clientHeight / 2 + on.offsetHeight / 2; }
  };

  document.addEventListener('keydown', (e) => {
    if (!S || !root) return;
    if (e.key === 'ArrowRight') go(S.i + 1); else if (e.key === 'ArrowLeft') go(S.i - 1); else if (e.key === 'Escape') close();
  });

  // ---------------- Kirish nuqtalari ----------------
  const fromHash = () => { const m = /(?:^|[#&])tahlil=([\w-]{4,40})/.exec(location.hash); if (m) open(m[1]); };
  window.addEventListener('hashchange', fromHash);
  window.addEventListener('load', () => setTimeout(fromHash, 300));
  // Natija kartasiga bitta tugma: "📊 LIVO tahlil" (o'yin tugaganda)
  const addButton = () => {
    const btns = document.querySelector('#result .btns');
    if (!btns || document.getElementById('rLivoTahlil')) return;
    const b = document.createElement('button');
    b.className = 'btn'; b.id = 'rLivoTahlil'; b.type = 'button'; b.textContent = 'LIVO tahlil';
    b.onclick = () => { const g = /(?:^|[#&])g=([\w-]+)/.exec(location.hash); if (g) open(g[1]); };
    btns.append(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  window.LivoTahlil = { open, close, isOpen: () => !!root };
})();
