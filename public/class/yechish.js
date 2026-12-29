/* Darsda yechish: har o'quvchi kitob mashqlarini o'z ekranida, o'z tezligida yechadi.
 * O'quvchida — umumiy doska o'rnida kitob beti (/app/bet.html?dars=<kod>), ustozda — kim nechta yechgani jonli. */
const CSS = `#yQuti{display:none;width:100%;max-width:560px}#yQuti iframe{width:100%;height:640px;border:0;display:block;background:transparent;border-radius:14px}
.center.yech>*:not(#yQuti):not(#studentTools){display:none!important}.center.yech #yQuti{display:block}.center.yech #qBox{display:none}
#yPanel{padding:12px;border-bottom:1px solid var(--line);display:grid;gap:8px;max-height:46vh;overflow-y:auto;flex:none}#yPanel.hidden{display:none}#yPanel .yh{display:flex;gap:8px;align-items:center;justify-content:space-between}#yPanel h3{margin:0;font-size:15px;line-height:1.3}
#yPanel .yr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;padding:8px 10px;border-radius:10px;border:1px solid var(--line)}#yPanel .yr b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yPanel .yr .n{font-weight:800;font-variant-numeric:tabular-nums}#yPanel .yr .bar{grid-column:1/-1;height:7px;border-radius:9px;background:rgba(128,140,130,.3);overflow:hidden}#yPanel .yr .bar i{display:block;height:100%;background:#2e9e3f;border-radius:9px;transition:width .3s}
#yPanel .yr small{grid-column:1/-1;color:var(--muted);font-size:13px}#yPanel .yr.help{border-color:#e5a91c}#yPanel .yr.help small{color:#e5a91c;font-weight:700}#yPanel .yr.off{opacity:.55}#yPanel .yr.done{border-color:#2e9e3f}`;

export function initYechish({ $, el, code, send, isStaffView, isHost, toast }) {
  document.head.append(el('style', '', CSS));
  const box = el('div'); box.id = 'yQuti'; document.querySelector('.center').prepend(box);
  const panel = el('section', 'hidden'); panel.id = 'yPanel'; panel.setAttribute('aria-label', "Darsda yechish: kim nechta yechdi"); $('vids').after(panel);
  let bet = null; let frame = null; let busy = false; // busy: ustoz savol yoki mashq berdi, u tugaguncha doska ko'rinadi

  // ---------- O'quvchi ----------
  const show = () => {
    const on = !!bet && !isStaffView();
    if (on && !frame) { frame = el('iframe'); frame.title = 'Kitob mashqlari'; frame.src = `/app/bet.html?dars=${encodeURIComponent(code)}`; box.append(frame); }
    if (!on && frame) { frame.remove(); frame = null; }
    document.querySelector('.center').classList.toggle('yech', on && !busy);
  };
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data?.livoBet || e.source !== frame?.contentWindow) return;
    if (e.data.t === 'h') frame.style.height = `${Math.max(420, Math.min(2000, Number(e.data.h) || 0) + 8)}px`;
    if (typeof e.data.coins === 'string') toast(e.data.coins.slice(0, 160));
    if (e.data.t === 'cur') send({ t: 'bcur', p: e.data.p, i: e.data.i });
  });

  // ---------- Ustoz ----------
  const line = (r) => {
    const x = el('div', `yr${r.done ? ' done' : ''}${r.online ? '' : ' off'}${!r.done && r.miss >= 2 ? ' help' : ''}`); const bar = el('div', 'bar'); const i = el('i'); i.style.width = `${(100 * r.n) / r.total}%`; bar.append(i);
    const at = r.cur ? `${bet.pages.length > 1 ? `${r.cur.name}, ` : ''}${r.cur.i}-mashqda` : '';
    const t = !r.online ? 'Darsda emas' : r.done ? 'Hammasini yechdi' : !r.open ? 'Hali ochmadi' : `${at}${r.miss ? `, ${r.miss} marta xato` : ''}`;
    x.append(el('b', '', r.name), el('span', 'n', `${r.n} / ${r.total}`), bar, el('small', '', t));
    const hard = r.pages.filter((p) => p.hard.length).map((p) => `${p.name}: ${p.hard.join(', ')}`); if (hard.length) x.title = `Qiynalgan mashqlari. ${hard.join('; ')}`;
    return x;
  };
  const draw = () => {
    panel.classList.toggle('hidden', !bet || !isStaffView()); if (!bet || !isStaffView()) { panel.replaceChildren(); return; }
    const h = el('div', 'yh'); h.append(el('h3', '', `${bet.stage}-bosqich · ${bet.title}`));
    if (isHost()) { const b = el('button', '', "To'xtatish"); b.type = 'button'; b.onclick = () => { send({ t: 'bstop' }); toast("To'xtatildi. Yechilganlari saqlandi, keyin shu joydan davom etadi."); }; h.append(b); }
    const rows = [...bet.rows].sort((a, b) => b.online - a.online || a.n - b.n || a.name.localeCompare(b.name));
    panel.replaceChildren(h, ...(rows.length ? rows.map(line) : [el('small', 'muted', "Darsda hali o'quvchi yo'q. Kirgan zahoti mashqlar o'zi ochiladi.")]));
  };
  return {
    set(b) { const was = bet; bet = b || null; if (was && bet && was.at !== bet.at && frame) { frame.remove(); frame = null; } show(); draw(); if (bet && !was && isStaffView()) $('side').classList.remove('closed'); if (bet && !was && !isStaffView()) toast("Ustoz kitob mashqlarini ochdi. O'z tezligingizda yeching."); },
    row(r) { if (!bet?.rows) return; const i = bet.rows.findIndex((x) => x.pid === r.pid); if (i < 0) bet.rows.push(r); else { if (r.done && !bet.rows[i].done && isHost()) toast(`${r.name} hammasini yechdi.`); bet.rows[i] = r; } draw(); },
    state: () => (bet?.rows ? { book: bet.book, no: bet.no, pages: bet.pages.map((p) => p.id) } : null),
    wall(on) { busy = !!on; show(); }
  };
}
