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
  const CLS = {
    brilliant: ['!!', 'Ajoyib', '#22d3ee'], best: ['★', 'Eng yaxshi', '#5bea3a'], good: ['✓', 'Yaxshi', '#9ccc65'],
    book: ['📖', 'Nazariya', '#c8a27a'], inaccuracy: ['?!', 'Noaniq', '#f5b301'], mistake: ['?', 'Xato', '#f08a24'], blunder: ['??', "Qo'pol xato", '#ef4444']
  };
  const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const secs = (ms) => { if (ms == null) return ''; const s = ms / 1000; const t = Math.round(s); return s < 9.95 ? `${String(Math.round(s * 10) / 10).replace('.', ',')} s` : t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  // Baho grafigi: och qism — oqning yutish ehtimoli, nuqtalar — jiddiy xatolar. Bosilsa, o'sha yurishga o'tadi
  const graph = () => {
    const P = S.T.plies; const n = P.length; if (n < 4) return '';
    const x = (i) => ((i + 1) / n * 300).toFixed(1); const y = (cp) => (60 - wp(cp) * 0.6).toFixed(1);
    return `<div class="gw"><svg class="gr" id="lvG" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="Baho grafigi"><path d="M0 60 L0 ${y(20)} ${P.map((m, i) => `L${x(i)} ${y(m.evalAfter)}`).join(' ')} L300 60 Z" fill="#dfe9d8"/><line x1="0" x2="300" y1="30" y2="30" stroke="#6f8a77" stroke-width=".5"/>${P.map((m, i) => (['mistake', 'blunder'].includes(m.cls) ? `<ellipse cx="${x(i)}" cy="${y(m.evalAfter)}" rx="2" ry="2.4" fill="${CLS[m.cls][2]}"/>` : '')).join('')}<line id="lvC" y1="0" y2="60" stroke="#5bea3a" stroke-width="1.5"/></svg>${(S.T.turning || []).map((i, k) => { const m = P[i]; const c = ['inaccuracy', 'mistake', 'blunder'].includes(m.cls) ? CLS[m.cls][2] : '#3c4a41';
      return `<button class="tp" data-t="${i}" aria-label="${k + 1}-burilish nuqtasi: ${moveNo(i, m.san)}" style="left:clamp(12px,${((i + 1) / n * 100).toFixed(2)}%,calc(100% - 12px));top:clamp(12px,${(100 - wp(m.evalAfter)).toFixed(1)}%,calc(100% - 12px))"><i style="background:${c}">${k + 1}</i></button>`; }).join('')}</div>`;
  };
  const moveNo = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}${san}`;
  const wp = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

  const css = `
  #lvT{position:fixed;inset:0;z-index:9999;background:#10162b;color:#f4f6f8;overflow:auto;font-family:Nunito,Manrope,system-ui,sans-serif;-webkit-overflow-scrolling:touch}
  #lvT .w{max-width:520px;margin:0 auto;padding:14px 14px 28px}
  #lvT .hd{display:flex;align-items:center;gap:10px;margin-bottom:10px}
  #lvT .hd b{font-size:18px;flex:1}#lvT .hd small{color:#a3aed4;font-weight:700}
  #lvT .x{border:2px solid #333d6b;background:#262f57;color:#f4f6f8;border-radius:12px;width:40px;height:40px;font-size:18px}
  #lvT .pl{display:flex;align-items:center;gap:10px;background:#1a2140;border:2px solid #333d6b;border-radius:14px;padding:8px 12px;margin:6px 0}
  #lvT .pl .n{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#lvT .pl .n small{color:#a3aed4;font-weight:700;margin-left:6px}
  #lvT .acc{font-weight:800;color:#5bea3a;font-size:18px}
  #lvT .ch{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}#lvT .ch span{font:800 11px/1 inherit;padding:4px 6px;border-radius:8px;color:#06210d}
  #lvT .bw{display:flex;gap:6px;margin:8px 0}
  #lvT .ev{width:12px;border-radius:6px;background:#1c1f1d;position:relative;overflow:hidden}#lvT .ev i{position:absolute;left:0;right:0;background:#f2f4ef;transition:height .25s,top .25s}
  #lvT .cg-wrap{flex:1;aspect-ratio:1;position:relative;border-radius:10px;overflow:hidden;background:conic-gradient(#4a8a58 0 25%,#e4eedb 0 50%,#4a8a58 0 75%,#e4eedb 0) 0 0/25% 25%}
  #lvT .cg-wrap piece{position:absolute;width:12.5%;height:12.5%;background-size:cover;transition:transform .18s ease;pointer-events:none}
  #lvT .hl{position:absolute;width:12.5%;height:12.5%;background:rgba(243,240,138,.55)}
  #lvT .bdg{position:absolute;width:6.4%;aspect-ratio:1;border-radius:50%;border:2px solid #fff;font:800 11px/1 inherit;display:grid;place-items:center;color:#06210d;z-index:3;box-sizing:border-box}
  #lvT svg.ar{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}
  #lvT .info{background:#1a2140;border:2px solid #333d6b;border-radius:14px;padding:10px 12px;min-height:58px}
  #lvT .info .t{font-weight:800;font-size:18px}#lvT .info .l{font-weight:800;font-size:14px;margin-top:3px}#lvT .info .b{color:#5bea3a;font-weight:800;margin-left:8px}
  #lvT .nav{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}
  #lvT .nav button,#lvT .jp button{border:2px solid #333d6b;background:#262f57;color:#f4f6f8;border-radius:12px;padding:11px 0;font:800 15px/1 inherit}
  #lvT .jp{display:flex;gap:6px;margin-bottom:8px}#lvT .jp button{flex:1;font-size:13px}
  #lvT .ml{display:flex;flex-wrap:wrap;gap:4px}#lvT .ml button{border:0;border-radius:8px;padding:6px 7px;font:700 13px/1 inherit;background:#262f57;color:#f4f6f8}
  #lvT #lvM{max-height:216px;overflow:auto;position:relative}#lvT .gw{position:relative}#lvT .gw .tp{position:absolute;width:32px;height:32px;margin:-16px 0 0 -16px;padding:0;border:0;background:none;display:grid;place-items:center}#lvT .gw .tp i{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;line-height:1;font-weight:800;font-style:normal;color:#fff;border:2px solid #fff;box-shadow:0 1px 4px #0008}
  #lvT .ml button.on{outline:2px solid #f6bf4b}#lvT .ml b{font-weight:800;margin-left:2px}#lvT .ml i{font:600 11px/1 inherit;font-style:normal;color:#a3aed4;margin-left:5px}#lvT .why{margin-top:6px;font-size:14px;line-height:1.4;color:#dfe5f8}#lvT .gr{display:block;width:100%;height:64px;margin:8px 0;border-radius:10px;background:#16211a;cursor:pointer}#lvT .tm{margin-top:4px;font-size:13px;color:#a3aed4}
  #lvT .lock{background:#262f57;border:1px dashed #f5b301;border-radius:14px;padding:12px;margin:10px 0;font-weight:700;line-height:1.4}
  #lvT .msg{color:#a3aed4;font-weight:700;text-align:center;padding:40px 10px;line-height:1.5}`;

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
    if (!root.querySelector('.lv-wait') || root.dataset.id !== id) root.innerHTML = `<div class="w"><div class="hd"><b>📊 LIVO tahlil</b><button class="x" aria-label="Yopish">✕</button></div><div class="msg">Tahlil yuklanmoqda…</div></div>`;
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

  const chips = (c) => ['brilliant', 'best', 'inaccuracy', 'mistake', 'blunder']
    .map((k) => `<span style="background:${CLS[k][2]}">${CLS[k][0]} ${c?.[k] || 0}</span>`).join('');

  const draw = () => {
    if (!root || !S) return;
    const { T } = S;
    const pl = (c) => {
      const n = T.names[c] || {}; const s = c === 'w' ? T.white : T.black;
      return `<div class="pl"><div style="flex:1;min-width:0"><div class="n">${c === 'w' ? '⚪' : '⚫'} ${esc(n.name)}<small>${n.rating || ''}</small></div><div class="ch">${chips(s.counts)}</div></div><div class="acc">${s.acc != null ? s.acc + '%' : '—'}</div></div>`;
    };
    const top = S.flip ? 'w' : 'b'; const bot = S.flip ? 'b' : 'w';
    let body = `<div class="hd"><b>📊 LIVO tahlil<br><small>${esc(T.resultText)} · ${esc(T.reasonText.toLowerCase())}${T.tc ? ' · ' + esc(T.tc) : ''}${T.at ? `<br>${esc(SITE[T.source] || 'LIVO Chess Play')} · ${esc(when(T.at))}` : ''}</small></b><button class="x" aria-label="Yopish">✕</button></div>`;
    if (T.locked) {
      body += pl('w') + pl('b') +
        `<div class="lock">🔒 Bugungi bepul to'liq tahlil ishlatilgan. Yurishlar belgilari va yaxshiroq yurishlar LIVO Pro'da cheksiz ochiq.</div>` +
        `<div class="ml">${T.plies.map((m, i) => `<button disabled>${esc(moveNo(i, m.san))}</button>`).join('')}</div>`;
      root.innerHTML = `<div class="w">${body}</div>`;
      root.querySelector('.x').onclick = close;
      return;
    }
    body += pl(top) + `<div class="bw"><div class="ev"><i></i></div><div class="cg-wrap" id="lvB"></div></div>` + pl(bot) +
      `<div class="info" id="lvI"></div>${graph()}
       <div class="nav"><button data-n="first">⏮</button><button data-n="prev">◀</button><button data-n="next">▶</button><button data-n="last">⏭</button></div>
       <div class="jp"><button data-j="bad">⚠️ Keyingi xato</button><button data-j="key">✨ Asosiy lahzalar</button></div>
       <div class="ml" id="lvM">${T.plies.map((m, i) => { const c = CLS[m.cls]; const mark = c && !['good', 'book', 'best'].includes(m.cls) ? `<b style="color:${c[2]}">${c[0]}</b>` : ''; return `<button data-i="${i}">${esc(moveNo(i, m.san))}${mark}${m.ms != null ? `<i>${secs(m.ms)}</i>` : ''}</button>`; }).join('')}</div>`;
    root.innerHTML = `<div class="w">${body}</div>`;
    root.querySelector('.x').onclick = close;
    root.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => go({ first: -1, prev: S.i - 1, next: S.i + 1, last: T.plies.length - 1 }[b.dataset.n]); });
    const gr = root.querySelector('#lvG'); if (gr) gr.onclick = (e) => { const r = gr.getBoundingClientRect(); go(Math.max(-1, Math.min(T.plies.length - 1, Math.round((e.clientX - r.left) / r.width * T.plies.length) - 1))); };
    root.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => go(Number(b.dataset.t)); });
    root.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => go(Number(b.dataset.i)); });
    root.querySelector('[data-j="bad"]').onclick = () => {
      const bad = (i) => ['mistake', 'blunder', 'inaccuracy'].includes(T.plies[i]?.cls);
      for (let i = S.i + 1; i < T.plies.length; i++) if (bad(i)) return go(i);
      for (let i = 0; i <= S.i; i++) if (bad(i)) return go(i);
    };
    root.querySelector('[data-j="key"]').onclick = () => {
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
    if (m) for (const sq of [m.from, m.to]) { const [x, y] = pos(sq); h += `<div class="hl" style="left:${x}%;top:${y}%"></div>`; }
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[r][f]; if (!p) continue;
      const sq = String.fromCharCode(97 + f) + (8 - r); const [x, y] = pos(sq);
      h += `<piece class="${ROLE[p.t]} ${p.c === 'w' ? 'white' : 'black'}" style="left:${x}%;top:${y}%"></piece>`;
    }
    const c = m && CLS[m.cls];
    if (m && c && m.cls !== 'good') { const [x, y] = pos(m.to); h += `<div class="bdg" style="left:${x + 12.5 - 6.6}%;top:${y + 0.3}%;background:${c[2]}">${c[0]}</div>`; }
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
    if (!m) info.innerHTML = `<div class="t">Boshlang'ich holat</div><div class="l" style="color:#8fa596">${esc((T.opening || '').replace(/^[A-E]\d\d /, ''))}</div>`;
    else {
      const label = S.i === T.km?.decisive ? 'Hal qiluvchi xato' : S.i === T.km?.finest ? 'Eng chiroyli yurish' : c ? c[1] : '';
      const pawns = Math.abs(cp) >= 9000 ? 'mat' : (cp / 100 > 0 ? '+' : '') + (cp / 100).toFixed(1);
      info.innerHTML = `<div class="t">${esc(moveNo(S.i, m.san))} <small style="color:#8fa596;font-weight:700">· ${pawns}</small></div>` +
        `<div class="l" style="color:${c ? c[2] : '#8fa596'}">${c ? c[0] + ' ' : ''}${esc(label)}${bad && m.bestSan ? `<span class="b">Yaxshisi: ${esc(m.bestSan)}</span>` : ''}</div>` +
        (m.why ? `<div class="why">${esc(m.why)}</div>` : '') +
        (m.ms != null ? `<div class="tm">⏱ O'ylagan vaqti: ${secs(m.ms)}</div>` : '');
    }
    const cur = root.querySelector('#lvC'); if (cur) { const cx = (S.i + 1) / T.plies.length * 300; cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); }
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
    b.className = 'btn'; b.id = 'rLivoTahlil'; b.type = 'button'; b.textContent = '📊 LIVO tahlil';
    b.onclick = () => { const g = /(?:^|[#&])g=([\w-]+)/.exec(location.hash); if (g) open(g[1]); };
    btns.append(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  window.LivoTahlil = { open, close };
})();
