/* Kitob mavzulari oynasi: guruh qaysi mavzuda, keyingisini ochish, "O'tildi" qilib uyga vazifa berish, natijalar.
 * Dars xonasida ham, ustoz sahifasida ham ishlaydi. api(yo'l, {method, json}) ni sahifa beradi. */
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const OY = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const day = (t) => { const [m, d] = new Date(t).toLocaleDateString('en-US', { day: 'numeric', month: 'numeric', timeZone: 'Asia/Tashkent' }).split('/'); return `${d}-${OY[m - 1]}`; };
const CSS = `.kt{display:grid;gap:12px}.kt *{box-sizing:border-box}.kt .kt-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.kt select{font:inherit;padding:8px 10px;border-radius:10px;max-width:100%}
.kt .kt-tab{padding:8px 14px;border-radius:999px}.kt .kt-tab[aria-pressed=true]{background:#5bea3a;color:#06210d;border-color:#5bea3a;font-weight:700}
.kt .kt-head{display:grid;gap:8px}.kt .kt-book[aria-pressed=true]{background:transparent;color:inherit;border:2px solid #5bea3a}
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
  const root = el('div', 'kt'); box.replaceChildren(root); let d = null; let gid = ''; let bid = null; let stage = 0;
  const btn = (t, c, f) => { const b = el('button', c, t); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await f(b); } catch (e) { toast(e.message); } finally { b.disabled = false; } }; return b; };
  const q = () => (gid ? `?groupId=${encodeURIComponent(gid)}` : '');
  const post = (p, json) => api(p, { method: 'POST', json: { ...json, ...(gid ? { groupId: gid } : {}) } });

  const load = async () => {
    root.replaceChildren(el('p', 'kt-s', 'Yuklanmoqda…'));
    try { d = await api(`/kitob${q()}`); } catch (e) { root.replaceChildren(el('p', 'kt-err', e.message)); return false; }
    if (d.group) gid = d.group.id; if (!d.books.some((b) => b.id === bid)) bid = d.last && d.books.some((b) => b.id === d.last.split(':')[0]) ? d.last.split(':')[0] : d.books[0]?.id;
    stage = book()?.stage || 0;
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
    const wrap = el('div', 'kt-head'); const at = book(); if (bar.childNodes.length) wrap.append(bar);
    // Bosqich tugmalari: qaysi bosqichda turgani doim ko'rinadi
    const stages = [...new Set(d.books.map((b) => b.stage))]; const st = el('div', 'kt-bar'); st.setAttribute('role', 'group'); st.ariaLabel = 'Bosqich';
    for (const s of stages) { const x = btn(`${s}-bosqich`, 'kt-b kt-tab', () => { if (s === stage) return; stage = s; const same = d.books.find((b) => b.stage === s && b.short === at?.short); bid = (same || d.books.find((b) => b.stage === s)).id; main(); }); x.setAttribute('aria-pressed', s === stage); st.append(x); }
    const bk = el('div', 'kt-bar'); bk.setAttribute('role', 'group'); bk.ariaLabel = 'Kitob';
    for (const b of d.books.filter((y) => y.stage === stage)) { const x = btn(b.short, 'kt-b kt-tab kt-book', () => { bid = b.id; main(); }); x.setAttribute('aria-pressed', b.id === bid); x.title = b.about; bk.append(x); }
    wrap.append(st, bk); return wrap;
  };
  // Qog'oz kitobdan topish oson bo'lsin: bet raqami va betning kitobdagi nomi
  const bets = (t) => (t.all || []).filter((p) => p.own).map((p) => ({ n: Number(p.bet), title: p.title }));
  const betNos = (t) => { const n = bets(t).map((p) => p.n); if (!n.length) return ''; const run = n.length > 1 && n.every((x, i) => !i || x === n[i - 1] + 1); return `${run ? `${n[0]}–${n[n.length - 1]}` : n.join(', ')}-bet`; };
  const betNames = (t) => bets(t).map((p) => (p.title === t.title ? `${p.n}-bet` : `${p.n}-bet: ${p.title}`)).join(' · ');
  const main = (note) => {
    const b = book(); if (!b) { root.replaceChildren(head(), el('p', 'kt-s', "Kitoblar hali yuklanmagan.")); return; }
    const parts = [head()]; if (note) { const n = el('p', 'kt-ok', note); n.setAttribute('role', 'status'); parts.unshift(n); }
    const now = [...b.topics].reverse().find((t) => t.o && !t.d); const next = b.topics.find((t) => t.no === b.next && t !== now); const num = (t) => (/^\d+-varaq$|^Nazorat|^Yakuniy/.test(t.title) ? t.title : `${t.no}. ${t.title}`);
    if (d.group || canOpen) {
      const c = el('div', 'kt-now'); const t = now || next;
      if (t) {
        c.append(el('p', '', `${b.stage}-bosqich, ${b.short} · ${now ? 'hozirgi mavzu' : b.topics.some((x) => x.d) ? 'keyingi mavzu' : 'birinchi mavzu'}`), el('h4', '', num(t)), el('p', '', `${[betNames(t), `${t.n} ta mashq`].filter(Boolean).join(' · ')}${now ? `, ${day(t.o)} ochilgan` : ''}`));
        const a = el('div', 'kt-bar'); if (canOpen) a.append(btn(now ? 'Davom ettirish' : 'Mavzuni ochish', 'kt-go', () => open(t)));
        if (canOpen && live) a.append(btn('Darsda yechish', 'kt-b', () => solve(t)));
        if (d.group && now) a.append(btn("Mavzu o'tildi", canOpen ? 'kt-b' : 'kt-go', () => form(t)));
        const nx = now && b.topics.slice(b.topics.indexOf(now) + 1).find((x) => !x.d); if (canOpen && nx) a.append(btn(`Keyingisi: ${nx.title}${betNos(nx) ? `, ${betNos(nx)}` : ''}`, 'kt-b', () => open(nx)));
        c.append(a);
      } else c.append(el('h4', '', "Bu kitobning hamma mavzusi o'tildi"));
      parts.push(c);
    }
    if (!d.group) parts.push(el('p', 'kt-s', "Mavzu qayergacha o'tilganini ko'rish va uyga vazifa berish uchun guruhni tanlang."));
    const list = el('div', 'kt-list');
    for (const t of b.topics) {
      const r = el('div', `kt-row${t.d ? ' d' : t.o ? ' o' : ''}`); const x = el('div', 'kt-t'); const own = d.own[`${b.id}:${t.no}`];
      const st = [t.d ? `O'tildi, ${day(t.d)}` : t.o ? `Ochilgan, ${day(t.o)}` : `${t.n} ta mashq`, t.d && t.pages?.length && t.students?.length ? `uyga ${t.pages.length} bet, ${t.students.length} o'quvchiga` : '', own ? "siz o'zgartirgan nusxa bor" : ''].filter(Boolean).join(' · ');
      x.append(el('b', '', betNos(t) ? `${t.title}, ${betNos(t)}` : t.title), el('span', 'kt-s', [bets(t).some((p) => p.title !== t.title) ? bets(t).map((p) => p.title).join(', ') : '', st].filter(Boolean).join(' · '))); const a = el('div', 'kt-a');
      if (canOpen) { a.append(btn('Ochish', 'kt-b', () => open(t))); if (live) a.append(btn('Yechish', 'kt-b', () => solve(t))); if (own) a.append(btn('Asl nusxa', 'kt-b', () => open(t, true))); }
      if (d.group) a.append(btn(t.d ? 'Uyga vazifa' : "O'tildi", 'kt-b', () => form(t)));
      r.append(el('span', 'kt-n', t.d ? '✓' : /^Nazorat/.test(t.title) ? 'N' : /^Yakuniy/.test(t.title) ? 'Y' : String(t.no)), x, a); list.append(r);
    }
    parts.push(list); root.replaceChildren(...parts);
  };

  const checks = (items, on) => { const g = el('div', 'kt-g'); const all = items.map((i) => { const l = el('label', 'kt-ck'); const c = el('input'); c.type = 'checkbox'; c.checked = on(i); const s = el('span', '', i.label); if (i.sub) s.append(el('div', 'kt-s', i.sub)); l.append(c, s); g.append(l); return [c, i]; }); return [g, () => all.filter(([c]) => c.checked).map(([, i]) => i.id), all]; };
  const betList = (t) => t.all.map((p) => ({ id: p.id, label: `${p.book}, ${p.bet}-bet`, sub: p.title }));
  // "Darsda yechish" oynasi: tanlangan betlar har o'quvchining o'z ekranida ochiladi
  const solve = (t) => {
    const b = book(); const wrap = el('div', 'kt'); const [pg, pages] = checks(betList(t), (p) => t.all.find((x) => x.id === p.id).own);
    const a = el('div', 'kt-bar'); a.append(btn("O'quvchilarga berish", 'kt-go', async () => { const p = pages(); if (!p.length) { toast('Kamida bitta betni belgilang.'); return; } await post('/kitob/solve', { book: bid, no: t.no, pages: p }); onOpened?.(t); }), btn('Orqaga', 'kt-b', () => main()));
    wrap.append(el('p', 'kt-s', `${b.stage}-bosqich, ${b.short}`), el('h4', '', t.title), el('p', 'kt-s', "Har o'quvchi o'z ekranida o'z tezligida yechadi. Oldin yechganlari saqlangan: har kim o'zi qolgan mashqdan davom etadi. Kim nechta yechganini o'ngdagi panelda ko'rasiz."), el('h5', '', 'Qaysi betlar'), pg, a);
    root.replaceChildren(wrap); box.scrollTop = 0;
  };

  // "O'tildi" oynasi: qaysi betlar, kimlarga. O'tilgan mavzuda natijalar ham shu yerda
  const form = async (t) => {
    const res = el('div', 'kt-res'); const wrap = el('div', 'kt');
    const [pg, pages] = checks(betList(t), (p) => (t.pages ? t.pages.includes(p.id) : t.all.find((x) => x.id === p.id).own));
    const [sg, studs, boxes] = checks(d.students.map((s) => ({ id: s.id, label: s.name, sub: s.tg ? '' : 'Telegrami ulanmagan, xabar bormaydi' })), (s) => (t.students ? t.students.includes(s.id) : true));
    const all = btn('Hammasi', 'kt-b', () => { const on = boxes.some(([c]) => !c.checked); boxes.forEach(([c]) => { c.checked = on; }); });
    const save = async (none) => {
      const p = none ? [] : pages(); const s = none ? [] : studs();
      if (!none && (!p.length || !s.length)) { toast(p.length ? "Kamida bitta o'quvchini belgilang." : 'Kamida bitta betni belgilang.'); return; }
      const r = await post('/kitob/done', { book: bid, no: t.no, pages: p, students: s });
      const note = none ? "Mavzu o'tildi deb belgilandi." : r.given ? `Uyga vazifa ochildi. ${r.sent} o'quvchiga botda xabar ketdi${r.sent < r.given ? `, ${r.given - r.sent} tasiga bormadi (Telegrami ulanmagan yoki botni yopgan)` : ''}.` : 'Saqlandi.'; if (await load()) main(note);
    };
    wrap.append(el('p', 'kt-s', `${book().stage}-bosqich, ${book().short}`), el('h4', '', t.title), res, el('h5', '', 'Uyga vazifa betlari'), pg, el('h5', '', "Kimlarga ochilsin (faqat siz tasdiqlagan o'quvchilar)"));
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
  load().then((ok) => { if (!ok) return; if (start) { const [b, no] = start.split(':'); const t = d.books.find((x) => x.id === b)?.topics.find((x) => x.no === Number(no)); if (t && d.group) { bid = b; stage = book().stage; form(t); return; } } main(); });
}
