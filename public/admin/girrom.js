/* /admin — "🛡 G'irrom" bo'limi: LIVO Chess Play'da dvigatel yordamida o'ynashda shubha qilingan o'yinchilar.
 * Faqat ega va admin ko'radi (server tekshiradi). Bloklash faqat shu yerdagi yoki Telegram'dagi tugma bilan. */
(() => {
  const $ = (id) => document.getElementById(id);
  const token = () => { try { return localStorage.getItem('movaqqat_token'); } catch (_) { return null; } };
  const api = async (method, url) => {
    const r = await fetch('/api/admin/girrom' + url, { method, headers: { Authorization: 'Bearer ' + token() } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) { const e = new Error(d.message || 'Xatolik yuz berdi'); e.status = r.status; throw e; }
    return d;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const when = (t) => (t ? new Date(t).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const STATUS = { open: ['Ko\'rib chiqilmagan', 'gold'], clean: ['Tekshirildi — toza', 'green'], blocked: ['Bloklangan', 'red'] };
  const LEVEL = { high: 'Yuqori shubha', watch: 'Kuzatuvda', clean: 'Past' };

  const css = `
  #girrom .gr-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}#girrom .gr-top h2{margin:0;flex:1}
  #girrom .gr{border:1px solid var(--line);border-radius:14px;padding:14px;margin:12px 0;background:var(--card)}
  #girrom .gr.high{border-color:var(--bad)}#girrom .gr.watch{border-color:var(--warn)}
  #girrom .gr-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}#girrom .gr-h b{font-size:18px}
  #girrom .big{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:12px 0}
  #girrom .big div{background:var(--card-2);border-radius:12px;padding:10px;text-align:center}
  #girrom .big b{display:block;font-size:24px;line-height:1.1}#girrom .big small{color:var(--muted);font-weight:700;font-size:12px}
  #girrom .big .score b{color:var(--bad)}
  #girrom ul{margin:6px 0 10px;padding-left:18px}#girrom li{margin:3px 0}
  #girrom .row{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}
  #girrom .row span{font:800 12px/1 inherit;padding:6px 8px;border-radius:9px;background:var(--card-2)}
  #girrom .row span.hot{background:rgba(239,68,68,.16);color:var(--bad)}
  #girrom .acts{display:flex;gap:8px;flex-wrap:wrap}
  #girrom .chip.red{color:var(--bad)}
  #girrom .muted{color:var(--muted)}`;

  let loaded = false;
  const render = (d) => {
    const box = $('girrom'); if (!box) return;
    if (!document.getElementById('grCss')) { const s = document.createElement('style'); s.id = 'grCss'; s.textContent = css; document.head.append(s); }
    const flags = d.flags || [];
    const open = flags.filter((f) => f.status === 'open').length;
    let h = `<div class="gr-top"><h2>🛡 G'irrom nazorati</h2><button id="grReload">Yangilash</button></div>
      <p class="muted">LIVO Chess Play partiyalari Stockfish bilan tahlil qilinadi. Shubha balli 70 dan oshsa adminlarga Telegram'da xabar keladi.
      Bu faqat belgi — o'yinchi avtomatik bloklanmaydi. Ko'rib chiqilmagan: <b>${open}</b> · tahlil navbatida: <b>${d.queue || 0}</b></p>`;
    if (!flags.length) h += '<p class="muted">Hozircha shubhali o\'yinchi yo\'q.</p>';
    for (const f of flags) {
      const st = STATUS[f.status] || STATUS.open; const s = f.stats || {};
      const focusAvg = f.games?.length ? (f.games.reduce((a, g) => a + (g.focus || 0), 0) / f.games.length).toFixed(1) : '—';
      h += `<div class="gr ${f.status === 'open' ? f.level : ''}">
        <div class="gr-h"><b>${esc(f.name)}</b>${f.username ? `<span class="muted">@${esc(f.username)}</span>` : ''}
          <span class="muted">reyting ${f.rating ?? '—'} · ${f.totalGames ?? 0} partiya</span>
          <span class="chip ${st[1]}">${st[0]}</span><span class="chip">${LEVEL[f.level] || ''}</span>
          <span class="muted" style="margin-left:auto">${when(f.updatedAt)}</span></div>
        <div class="big">
          <div class="score"><b>${f.score}</b><small>shubha / 100</small></div>
          <div><b>${s.acc ?? '—'}%</b><small>o'rtacha aniqlik</small></div>
          <div><b>${s.top1 ?? '—'}%</b><small>Stockfish 1-tanlovi</small></div>
          <div><b>${s.acpl ?? '—'}</b><small>o'rtacha yo'qotish (ACPL)</small></div>
          <div><b>${focusAvg}</b><small>chiqib ketish / partiya</small></div>
        </div>
        <ul>${(f.reasons || []).map((r) => `<li>${esc(r.text)} <span class="muted">(+${r.pts})</span></li>`).join('')}</ul>
        <div class="muted" style="font-weight:700;font-size:13px">Partiyalar (eskidan yangiga): aniqlik · 1-tanlov · chiqish</div>
        <div class="row">${(f.games || []).map((g) => `<span class="${g.acc >= 92 ? 'hot' : ''}" title="${esc(g.gameId)}">${Math.round(g.acc)}% · ${g.top1 ?? '—'}% · ${g.focus || 0}×</span>`).join('')}</div>
        ${f.deep ? `<div class="muted" style="font-size:13px">🔬 Chuqur tekshiruv (${when(f.deep.at)}): ${(f.deep.games || []).map((g) => `${g.acc}% / ${g.top1}% / ACPL ${g.acpl}`).join(' · ') || 'natija yo\'q'}</div>` : ''}
        ${f.decidedBy ? `<div class="muted" style="font-size:13px">Qaror: ${esc(f.decidedBy)} · ${when(f.decidedAt)}</div>` : ''}
        <div class="acts" style="margin-top:10px">
          ${f.status !== 'clean' ? `<button class="primary" data-a="clean" data-id="${f.playerId}">✅ Tekshirildi — toza</button>` : ''}
          ${f.status !== 'blocked' ? `<button class="danger" data-a="block" data-id="${f.playerId}">⛔ Butunlay</button><button data-a="block3" data-id="${f.playerId}">3 kunga</button><button data-a="block30" data-id="${f.playerId}">30 kunga</button>` : `<button data-a="unblock" data-id="${f.playerId}">Blokdan chiqarish</button>`}
          <button data-a="recheck" data-id="${f.playerId}">🔬 Chuqur tekshirish</button>
        </div></div>`;
    }
    box.innerHTML = h;
    $('grReload').onclick = load;
    box.querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = async () => {
        const a = b.dataset.a;
        if (a.startsWith('block') && !confirm("O'yinchi bloklansinmi? U yangi o'yin boshlay olmaydi (keyin blokdan chiqarish mumkin).")) return;
        b.disabled = true;
        try { const r = await api('POST', `/${b.dataset.id}/${a}`); if (r.message) alert(r.message); load(); } catch (e) { alert(e.message); b.disabled = false; }
      };
    });
  };

  async function load() {
    try { render(await api('GET', '/')); } catch (e) { const box = $('girrom'); if (box) box.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }
  }

  // Bo'lim faqat ega/admin uchun ko'rinadi: server ruxsat bersa tugma ochiladi
  const probe = async () => {
    if (loaded || !token()) return;
    try { await api('GET', '/'); loaded = true; $('girromTab')?.classList.remove('hidden'); } catch (_) { /* ruxsat yo'q yoki kirmagan */ }
  };
  const init = () => {
    const tab = $('girromTab');
    if (tab) tab.addEventListener('click', load);
    probe();
    const panel = $('panel');
    if (panel) new MutationObserver(probe).observe(panel, { attributes: true, attributeFilter: ['class'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
