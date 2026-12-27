/* Kitob mavzulari oynasi: guruh qaysi mavzuda, keyingisini ochish, "O'tildi" qilib uyga vazifa berish, natijalar.
 * Dars xonasida ham, ustoz sahifasida ham ishlaydi. api(yo'l, {method, json}) ni sahifa beradi. */
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const OY = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const day = (t) => { const [m, d] = new Date(t).toLocaleDateString('en-US', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Tashkent' }).split('/'); return `${d}-${OY[m - 1]}`; };
const CSS = `.kt{display:grid;gap:12px}.kt *{box-sizing:border-box}.kt .kt-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.kt select{font:inherit;padding:8px 10px;border-radius:10px;max-width:100%}
.kt .kt-tab{padding:8px 14px;border-radius:999px}.kt .kt-tab[aria-pressed=true]{background:#5bea3a;color:#06210d;border-color:#5bea3a;font-weight:700}
.kt .kt-now{border:2px solid #5bea3a;border-radius:14px;padding:14px;display:grid;gap:10px}.kt .kt-now h4{margin:0;font-size:17px;line-height:1.3}.kt .kt-now p,.kt .kt-s{margin:0;font-size:13px;opacity:.75;line-height:1.4}
.kt .kt-go{background:#5bea3a;color:#06210d;border:0;border-radius:12px;padding:12px 16px;font:inherit;font-weight:700;cursor:pointer;min-height:44px}.kt .kt-b{font:inherit;border-radius:10px;padding:9px 12px;cursor:pointer;min-height:40px}
.kt .kt-list{display:grid;gap:6px}.kt .kt-row{display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 10px;border-radius:12px;border:1px solid rgba(128,140,130,.35)}
.kt .kt-n{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;border:1px solid rgba(128,140,130,.6)}.kt .kt-row.d .kt-n{background:#2e9e3f;border-color:#2e9e3f;color:#fff}.kt .kt-row.o .kt-n{border:2px solid #5bea3a}
.kt .kt-t{min-width:0}.kt .kt-t b{display:block;font-size:15px;line-height:1.25}.kt .kt-a{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.kt .kt-ck{display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:10px;border:1px solid rgba(128,140,130,.35);cursor:pointer;min-height:44px}.kt .kt-ck input{width:20px;height:20px;margin:0;flex:none}
.kt .kt-g{display:grid;gap:6px;grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}.kt .kt-ok{margin:0;padding:10px 12px;border-radius:10px;background:#2e9e3f;color:#fff;font-weight:700;font-size:14px}.kt h5{margin:6px 0 0;font-size:14px}.kt .kt-err{color:#e5484d;font-size:14px;margin:0}
.kt .kt-res{display:grid;gap:6px}.kt .kt-res .kt-row{grid-template-columns:minmax(0,1fr) auto}.kt .kt-p{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.kt .kt-c{border-radius:8px;padding:4px 9px;font-size:13px;font-weight:700;background:rgba(128,140,130,.22)}.kt .kt-c.ok{background:#2e9e3f;color:#fff}.kt .kt-c.mid{background:#e5a91c;color:#241a00}
@media(max-width:560px){.kt .kt-row{grid-template-columns:32px minmax(0,1fr)}.kt .kt-a{grid-column:1/-1;justify-content:stretch}.kt .kt-a button{flex:1}.kt .kt-res .kt-row{grid-template-columns:1fr}.kt .kt-p{justify-content:flex-start}}`;

export function kitobPanel({ box, api, canOpen = false, live = true, onOpened, toast = alert, start = null }) {
  if (!document.getElementById('kt-css')) { const s = el('style', '', CSS); s.id = 'kt-css'; document.head.append(s); }
  const root = el('div', 'kt'); box.replaceChildren(root); let d = null; let gid = ''; let bid = null;
  const btn = (t, c, f) => { const b = el('button', c, t); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await f(b); } catch (e) { toast(e.message); } finally { b.disabled = false; } }; return b; };
  const q = () => (gid ? `?groupId=${encodeURIComponent(gid)}` : '');
  const post = (p, json) => api(p, { method: 'POST', json: { ...json, ...(gid ? { groupId: gid } : {}) } });

  const load = async () => {
    root.replaceChildren(el('p', 'kt-s', 'Yuklanmoqda…'));
    try { d = await api(`/kitob${q()}`); } catch (e) { root.replaceChildren(el('p', 'kt-err', e.message)); return false; }
    if (d.group) gid = d.group.id; if (!d.books.some((b) => b.id === bid)) bid = d.last && d.books.some((b) => b.id === d.last.split(':')[0]) ? d.last.split(':')[0] : d.books[0]?.id;
    return true;
  };
  const book = () => d.books.find((b) => b.id === bid);
  const open = (t, asl) => post('/kitob/open', { book: bid, no: t.no, asl }).then(() => onOpened?.(t));

  const head = () => {
    const bar = el('div', 'kt-bar');
    if (d.groups?.length > 1 || (d.groups?.length && !d.group)) {
      const s = el('select'); s.ariaLabel = 'Guruh'; if (!d.group) s.append(new Option('Guruhni tanlang', '')); for (const g of d.groups) s.append(new Option(g.name, g.id, false, g.id === gid));
      s.onchange = async () => { gid = s.value; bid = null; if (await load()) main(); }; bar.append(s);
    } else if (d.group) bar.append(el('b', '', d.group.name));
    for (const b of d.books) { const x = btn(b.short, 'kt-b kt-tab', () => { bid = b.id; main(); }); x.setAttribute('aria-pressed', b.id === bid); x.title = b.about; bar.append(x); }
    return bar;
  };
  const main = (note) => {
    const b = book(); if (!b) { root.replaceChildren(head(), el('p', 'kt-s', "Kitoblar hali yuklanmagan.")); return; }
    const parts = [head()]; if (note) { const n = el('p', 'kt-ok', note); n.setAttribute('role', 'status'); parts.unshift(n); }
    const now = [...b.topics].reverse().find((t) => t.o && !t.d); const next = b.topics.find((t) => t.no === b.next && t !== now);
    if (d.group || canOpen) {
      const c = el('div', 'kt-now'); const t = now || next;
      if (t) {
        c.append(el('p', '', now ? 'Hozirgi mavzu' : b.topics.some((x) => x.d) ? 'Keyingi mavzu' : 'Birinchi mavzu'), el('h4', '', `${t.no}. ${t.title}`), el('p', '', `${t.n} ta mashq${now ? `, ${day(t.o)} ochilgan` : ''}`));
        const a = el('div', 'kt-bar'); if (canOpen) a.append(btn(now ? 'Davom ettirish' : `${t.no}-mavzuni ochish`, 'kt-go', () => open(t)));
        if (d.group && now) a.append(btn("Mavzu o'tildi", canOpen ? 'kt-b' : 'kt-go', () => form(t)));
        const nx = now && b.topics.find((x) => x.no === now.no + 1 && !x.d); if (canOpen && nx) a.append(btn(`${nx.no}-mavzuni ochish`, 'kt-b', () => open(nx)));
        c.append(a);
      } else c.append(el('h4', '', "Bu kitobning hamma mavzusi o'tildi"));
      parts.push(c);
    }
    if (!d.group) parts.push(el('p', 'kt-s', "Mavzu qayergacha o'tilganini ko'rish va uyga vazifa berish uchun guruhni tanlang."));
    const list = el('div', 'kt-list');
    for (const t of b.topics) {
      const r = el('div', `kt-row${t.d ? ' d' : t.o ? ' o' : ''}`); const x = el('div', 'kt-t'); const own = d.own[`${b.id}:${t.no}`];
      const st = [t.d ? `O'tildi, ${day(t.d)}` : t.o ? `Ochilgan, ${day(t.o)}` : `${t.n} ta mashq`, t.d && t.pages?.length && t.students?.length ? `uyga ${t.pages.length} bet, ${t.students.length} o'quvchiga` : '', own ? "siz o'zgartirgan nusxa bor" : ''].filter(Boolean).join(' · ');
      x.append(el('b', '', t.title), el('span', 'kt-s', st)); const a = el('div', 'kt-a');
      if (canOpen) { a.append(btn('Ochish', 'kt-b', () => open(t))); if (own) a.append(btn('Asl nusxa', 'kt-b', () => open(t, true))); }
      if (d.group) a.append(btn(t.d ? 'Uyga vazifa' : "O'tildi", 'kt-b', () => form(t)));
      r.append(el('span', 'kt-n', t.d ? '✓' : String(t.no)), x, a); list.append(r);
    }
    parts.push(list); root.replaceChildren(...parts);
  };

  // "O'tildi" oynasi: qaysi betlar, kimlarga. O'tilgan mavzuda natijalar ham shu yerda
  const form = async (t) => {
    const res = el('div', 'kt-res'); const wrap = el('div', 'kt');
    const checks = (items, on) => { const g = el('div', 'kt-g'); const all = items.map((i) => { const l = el('label', 'kt-ck'); const c = el('input'); c.type = 'checkbox'; c.checked = on(i); const s = el('span', '', i.label); if (i.sub) s.append(el('div', 'kt-s', i.sub)); l.append(c, s); g.append(l); return [c, i]; }); return [g, () => all.filter(([c]) => c.checked).map(([, i]) => i.id), all]; };
    const [pg, pages] = checks(t.all.map((p) => ({ id: p.id, label: `${p.book}, ${p.bet}-bet`, sub: p.title })), (p) => (t.pages ? t.pages.includes(p.id) : t.all.find((x) => x.id === p.id).own));
    const [sg, studs, boxes] = checks(d.students.map((s) => ({ id: s.id, label: s.name, sub: s.tg ? '' : 'Telegrami ulanmagan, xabar bormaydi' })), (s) => (t.students ? t.students.includes(s.id) : true));
    const all = btn('Hammasi', 'kt-b', () => { const on = boxes.some(([c]) => !c.checked); boxes.forEach(([c]) => { c.checked = on; }); });
    const save = async (none) => {
      const p = none ? [] : pages(); const s = none ? [] : studs();
      if (!none && (!p.length || !s.length)) { toast(p.length ? "Kamida bitta o'quvchini belgilang." : 'Kamida bitta betni belgilang.'); return; }
      const r = await post('/kitob/done', { book: bid, no: t.no, pages: p, students: s });
      const note = none ? "Mavzu o'tildi deb belgilandi." : r.given ? `Uyga vazifa ochildi. ${r.sent} o'quvchiga botda xabar ketdi${r.sent < r.given ? `, ${r.given - r.sent} tasiga bormadi (Telegrami ulanmagan yoki botni yopgan)` : ''}.` : 'Saqlandi.'; if (await load()) main(note);
    };
    wrap.append(el('h4', '', `${t.no}. ${t.title}`), res, el('h5', '', 'Uyga vazifa betlari'), pg, el('h5', '', "Kimlarga ochilsin (faqat siz tasdiqlagan o'quvchilar)"));
    if (d.students.length) { const b = el('div', 'kt-bar'); b.append(all); wrap.append(b, sg); } else wrap.append(el('p', 'kt-s', "Bu guruhda tasdiqlangan o'quvchi yo'q."));
    const a = el('div', 'kt-bar'); a.append(btn(t.d ? 'Saqlash' : "O'tildi, vazifani ochish", 'kt-go', () => save(false)));
    if (!t.d) a.append(btn("O'tildi, vazifasiz", 'kt-b', () => save(true))); else a.append(btn("\"O'tildi\"ni bekor qilish", 'kt-b', async () => { if (!confirm("Mavzu yana ochiq bo'ladi va uyga vazifasi yopiladi. Natijalar o'chmaydi. Davom etasizmi?")) return; await post('/kitob/undo', { book: bid, no: t.no }); if (await load()) main(); }));
    a.append(btn('Orqaga', 'kt-b', () => main())); wrap.append(a); root.replaceChildren(wrap); box.scrollTop = 0;
    if (!t.d || !t.pages?.length) return;
    try {
      const r = await api(`/kitob/results?${new URLSearchParams({ book: bid, no: t.no, ...(gid ? { groupId: gid } : {}) })}`); res.append(el('h5', '', 'Natijalar'));
      for (const s of r.rows) { const x = el('div', 'kt-row'); const p = el('div', 'kt-p'); r.pages.forEach((g, i) => { const v = s.r[i]; const c = el('span', `kt-c${v ? (v.n === g.n ? ' ok' : ' mid') : ''}`, v ? `${g.name}: ${v.n}/${g.n}` : `${g.name}: hali yo'q`); if (v) c.title = `${v.tries}-urinish`; p.append(c); });
        const n = el('div', 'kt-t'); n.append(el('b', '', s.name)); const bad = r.pages.map((g, i) => (s.r[i]?.bad.length ? `${g.name}: ${s.r[i].bad.join(', ')}` : '')).filter(Boolean); if (bad.length) n.append(el('span', 'kt-s', `Xato: ${bad.join('; ')}`)); x.append(n, p); res.append(x); }
    } catch (e) { res.append(el('p', 'kt-err', e.message)); }
  };
  load().then((ok) => { if (!ok) return; if (start) { const [b, no] = start.split(':'); const t = d.books.find((x) => x.id === b)?.topics.find((x) => x.no === Number(no)); if (t && d.group) { bid = b; form(t); return; } } main(); });
  void live;
}
