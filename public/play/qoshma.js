/* LIVO Chess Play: tomoshabinlar, profil tahriri, kartalar, ko'rinishlar, sovg'a oynasi, vaziyat qo'yish va debyut repertuari.
   Asosiy sahifadan kerakli narsalar L orqali keladi. */
const K = window.LivoKarta;
export const initQoshma = (L) => {
  const { $, esc, send, handlers, toast, haptic, store, settings, openSheet, closeSheet, Chess, Chessground, destsOf, setAva, segPick, sound } = L;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flag = (c, cls = 'byr') => { const u = K.bayroq(c); return u ? `<img class="${cls}" src="${u}" alt="${esc(K.DAVLAT[c] || c)}" title="${esc(K.DAVLAT[c] || c)}">` : ''; };
  let prof = {}; // o'z profilim: { ism, fam, yil, davlat, viloyat, rasm, fon }

  // ---------------- Tomoshabinlar ----------------
  const eye = { id: null, n: 0, list: [], mehmon: 0 };
  const drawEye = () => { const b = $('gEye'); const on = eye.id === L.game.id && eye.n > 0; b.hidden = !on; if (on) { b.querySelector('span').textContent = eye.n; b.setAttribute('aria-label', `${eye.n} kishi tomosha qilyapti`); } };
  const eyeHtml = () => `<h3>${eye.n} kishi tomosha qilyapti</h3><div class="card list">${eye.list.map((p) => `<button class="item" data-p="${esc(p.id)}" data-n="${esc(p.name)}">${L.lavHtml(p)}<b>${L.nameHtml(p)}</b><span class="r">${p.rating ?? ''}</span></button>`).join('')}${eye.mehmon ? `<div class="item"><span class="lav">👤</span><b>${eye.mehmon} mehmon<small class="ost">Telegram'siz ochgan</small></b></div>` : ''}</div>
    <p class="sub" style="margin-top:12px">Tomoshabinlar chatda izoh yozishi mumkin. O'yin ketayotganda yurish aytib berib bo'lmaydi.</p>`;
  let eyeSheet = null;
  handlers.tomosha = (m) => { if (m.id !== L.game.id) return; Object.assign(eye, { id: m.id, n: m.n, list: m.list || [], mehmon: m.mehmon || 0 }); drawEye(); if (eyeSheet?.isConnected && eye.n) { const g = eyeSheet.querySelector('.grab'); eyeSheet.innerHTML = eyeHtml(); eyeSheet.prepend(g); L.rowTap(eyeSheet); } };
  $('gEye').onclick = () => { haptic('move'); eyeSheet = openSheet(eyeHtml()); L.rowTap(eyeSheet); };

  // ---------------- Karta: bosilganda buriladi, barmoq ortidan qiyshayadi ----------------
  const tilt = (el) => {
    if (still) return;
    el.onpointermove = (e) => { const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5; const y = (e.clientY - r.top) / r.height - .5; el.style.setProperty('--rx', `${(-y * 18).toFixed(1)}deg`); el.style.setProperty('--ry', `${(x * 22).toFixed(1)}deg`); el.style.setProperty('--gx', `${((x + .5) * 100).toFixed(0)}%`); el.style.setProperty('--gy', `${((y + .5) * 100).toFixed(0)}%`); el.classList.add('teg'); };
    el.onpointerleave = el.onpointerup = el.onpointercancel = () => { el.classList.remove('teg'); for (const v of ['--rx', '--ry']) el.style.removeProperty(v); };
  };
  // Kartadagi dona darajaga qarab kiyinadi: oddiy — zumrad, nodir — samarqand, afsona — olov
  const donaRasm = (c) => `/play/donalar/${{ afsona: 'olov', nodir: 'samarqand' }[c.daraja] || 'zumrad'}-${c.dona}-${c.daraja === 'afsona' ? 'w' : 'b'}.svg`;
  const gmHtml = (c, big) => `<div class="gmk ${c.daraja}${big ? ' katta' : ''}" data-gm="${c.id}"><div class="gmk-i"><span class="gmk-d">${K.DARAJA[c.daraja]}</span>${c.d ? flag(c.d, 'byr gmk-b') : ''}<img class="gmk-r" src="${donaRasm(c)}" alt=""><b>${esc(c.n)}</b>${big ? `<p>${esc(c.fakt)}</p><small>Kuchli tomoni: ${esc(c.us)}</small>` : ''}</div></div>`;
  // O'z kartam: rasm, reyting, unvon va haqiqiy tahlildan chiqqan qobiliyatlar
  const menKarta = (p, kuch) => {
    const u = K.unvonOf(p.rating, p.games || 0); const s = kuch?.s; const row = (k) => `<div><i style="--w:${s[k] ?? 0}%"></i><span>${K.KUCH[k][0]}</span><b>${s[k] ?? '–'}</b></div>`;
    return `<div class="mk${p.max ? ' max' : p.pro ? ' pro' : ''}"><div class="mk-h"><div class="mk-n"><strong class="${s ? '' : 'uz'}">${s ? kuch.umumiy : p.rating}</strong><small>${s ? 'umumiy' : 'reyting'}</small>${flag(p.davlat)}</div><div class="mk-r av">${esc((p.name || '?')[0].toUpperCase())}</div></div>
      <h3>${esc(p.name)}</h3><p>${u ? esc(u.n) : 'Unvon 10 ta o\'yindan keyin beriladi'}${p.viloyat ? ` · ${esc(p.viloyat)}` : ''}</p>
      ${s ? `<div class="mk-s">${Object.keys(K.KUCH).map(row).join('')}</div>` : `<div class="mk-b">Qobiliyatlar ochilishi uchun yana ${Math.max(1, 3 - (kuch?.n || 0))} ta tahlil qilingan o'yin kerak</div>`}</div>`;
  };
  let kart = null;
  handlers.kartalar = (m) => {
    kart = m; const own = m.id === L.me()?.id; const sh = $('kartaBox'); if (!sh) return;
    const have = new Set(m.bor); const src = m.kuch?.src || {}; const z = m.kuch?.zaif; const kk = m.kuch?.kuchli;
    sh.innerHTML = `${menKarta(m.player, m.kuch)}
      ${m.kuch?.s ? `<div class="mk-m"><div><b>Kuchli tomoni: ${K.KUCH[kk][0]}</b></div>${own ? `<div class="z"><b>Ishlash kerak: ${K.KUCH[z][0]}</b><p>${esc(K.KUCH[z][1])}</p></div>` : ''}</div>` : ''}
      <p class="sub">${m.kuch?.n ? `${m.kuch.n} ta partiya asosida: LIVO ${src.livo || 0}, Lichess ${src.lichess || 0}, Chess.com ${src.chesscom || 0}.` : own ? "Partiyalaringiz tahlil qilingani sari karta to'ladi." : "Hali tahlil qilingan partiyasi yo'q."}</p>
      ${own ? `<button class="btn block" id="mkRasm">${m.player.rasm ? 'Rasmni almashtirish' : "Kartaga rasm qo'yish"}</button><p class="sub" style="margin-top:8px">Yuzingiz aniq ko'ringan rasm kartada chiroyli chiqadi.</p>` : ''}
      <div class="label">Grossmeysterlar <small class="ost">${m.bor.length} / ${K.GM.length}</small></div>
      ${own ? (m.ochiq > 0 ? `<button class="lobgo" id="gmOch">Yangi kartani ochish${m.ochiq > 1 ? ` · ${m.ochiq} ta` : ''}</button>` : m.bor.length < K.GM.length ? `<p class="sub">Keyingi kartagacha yana ${m.keyingi} ta g'alaba.</p>` : '') : ''}
      <div class="gmg">${K.GM.map((c) => (have.has(c.id) ? gmHtml(c) : `<div class="gmk yopiq ${c.daraja}" aria-label="${esc(c.n)}: hali ochilmagan"><div class="gmk-i"><span class="gmk-d">${K.DARAJA[c.daraja]}</span><img class="gmk-r" src="${donaRasm(c)}" alt=""><b>${esc(c.n)}</b></div></div>`)).join('')}</div>`;
    const av = sh.querySelector('.mk-r'); setAva(av, { ...m.player, ring: null }); tilt(sh.querySelector('.mk'));
    sh.querySelectorAll('[data-gm]').forEach((el) => { tilt(el); el.onclick = () => gmOpen(el.dataset.gm); });
    const o = $('gmOch'); if (o) o.onclick = () => { o.disabled = true; haptic('move'); send({ t: 'kartaoch' }); }; const r = $('mkRasm'); if (r) r.onclick = () => pickRasm();
  };
  const gmOpen = (id, yangi) => {
    const c = K.GM.find((x) => x.id === id); if (!c) return; haptic('move');
    const el = document.createElement('div'); el.className = 'gmo'; el.innerHTML = `${yangi ? '<h3>Yangi karta</h3>' : ''}<div class="gmo-k${yangi && !still ? ' och' : ''}">${gmHtml(c, true)}</div><button class="lobgo">Yopish</button>`;
    document.body.appendChild(el); tilt(el.querySelector('.gmk')); const x = () => el.remove(); el.onclick = (e) => { if (e.target === el) x(); }; el.querySelector('button').onclick = x; if (yangi) { sound('win'); haptic('success'); }
  };
  handlers.kartaochildi = (m) => { gmOpen(m.got, true); send({ t: 'kartalar' }); };
  const openKarta = (id) => { openSheet('<div id="kartaBox"><div class="muted" style="padding:40px 0;text-align:center">Karta tayyorlanmoqda…</div></div>'); send({ t: 'kartalar', ...(id ? { id } : {}) }); };

  // ---------------- Profilni tahrirlash ----------------
  const evHead = () => ({ ...L.evHead(), 'Content-Type': 'application/json' });
  const pickRasm = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      try {
        toast('Rasm yuklanmoqda…');
        const url = URL.createObjectURL(f); const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
        const s = Math.min(im.naturalWidth, im.naturalHeight); const c = document.createElement('canvas'); c.width = c.height = 320;
        // Tik rasmda yuz odatda yuqoriroqda bo'ladi: tepadan sal pastroqdan kesamiz
        c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) * (im.naturalHeight > im.naturalWidth ? .25 : .5), s, s, 0, 0, 320, 320); URL.revokeObjectURL(url);
        let q = .86; let d = c.toDataURL('image/jpeg', q); while (d.length > 88000 && q > .4) { q -= .12; d = c.toDataURL('image/jpeg', q); }
        const r = await (await fetch('/api/play/rasm', { method: 'POST', headers: evHead(), body: JSON.stringify({ rasm: d }) })).json(); if (!r.success) throw new Error(r.message);
        got(r.profil); haptic('success'); toast("Rasm qo'yildi"); send({ t: 'profile' }); if ($('kartaBox')) send({ t: 'kartalar' }); if ($('edAv')) paintEd();
      } catch (e) { toast(e?.message && !/^\[|event/i.test(e.message) ? e.message : "Rasm ochilmadi. Boshqasini tanlab ko'ring"); }
    };
    inp.click();
  };
  const got = (p) => { prof = p || {}; const m = L.me(); if (m) { m.rasm = prof.rasm || undefined; m.davlat = prof.davlat; m.viloyat = prof.viloyat || undefined; m.ava = m.ava || !!prof.rasm; } applyFon(); };
  const paintEd = () => { const a = $('edAv'); if (!a) return; const m = L.me(); a.textContent = (m?.name || '?')[0].toUpperCase(); setAva(a, { ...m, ring: null }); $('edOch').hidden = !prof.rasm; };
  const openEdit = () => {
    const m = L.me(); if (!m) { toast('Avval Telegram orqali oching'); return; }
    const parts = String(m.name || '').split(' '); const opt = (l, v) => l.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('');
    const y = new Date().getFullYear();
    const sh = openSheet(`<h3>Profilni tahrirlash</h3><div class="ed-r"><div class="av ed-av" id="edAv"></div><div><button class="btn sm" id="edRasm">Rasm tanlash</button><button class="btn sm" id="edOch" hidden>Olib tashlash</button><small>Rasmingiz kartangizda ham chiqadi. Yuzingiz ko'rinsin.</small></div></div>
      <form class="ed" id="edForm" novalidate><label>Ism<input id="edIsm" maxlength="24" autocomplete="given-name" value="${esc(prof.ism || parts[0] || '')}"></label><label>Familiya<input id="edFam" maxlength="24" autocomplete="family-name" value="${esc(prof.ism ? prof.fam : parts.slice(1).join(' '))}"></label>
      <label>Tug'ilgan yil<select id="edYil"><option value="">Tanlanmagan</option>${Array.from({ length: 88 }, (_, i) => y - 4 - i).map((v) => `<option${v === prof.yil ? ' selected' : ''}>${v}</option>`).join('')}</select><small>Faqat o'zingizga ko'rinadi</small></label>
      <label>Davlat<span class="ed-d"><span id="edBay"></span><select id="edDav">${opt(Object.entries(K.DAVLAT), prof.davlat || 'UZ')}</select></span></label>
      <label id="edVilL">Viloyat<select id="edVil"><option value="">Tanlanmagan</option>${opt(K.VILOYAT.map((v) => [v, v]), prof.viloyat)}</select></label>
      <p class="ed-x" id="edX" role="alert" hidden></p><button class="lobgo" type="submit">Saqlash</button></form>`);
    const dav = () => { const v = $('edDav').value; $('edBay').innerHTML = flag(v); $('edVilL').hidden = v !== 'UZ'; }; $('edDav').onchange = dav; dav(); paintEd();
    $('edRasm').onclick = pickRasm; $('edOch').onclick = () => send({ t: 'rasmochir' });
    sh.querySelector('#edForm').onsubmit = (e) => { e.preventDefault(); const ism = $('edIsm').value.trim(); if (!ism) { $('edX').textContent = 'Ismingizni yozing'; $('edX').hidden = false; $('edIsm').focus(); return; } $('edX').hidden = true; send({ t: 'profilsaqla', ism, fam: $('edFam').value.trim(), yil: $('edYil').value, davlat: $('edDav').value, viloyat: $('edVil').value }); };
  };
  handlers.profilim = (m) => {
    const eski = prof.rasm; got(m.profil); if (m.player && L.me()) Object.assign(L.me(), { name: m.player.name, ava: m.player.ava, rasm: m.player.rasm });
    if (m.saved) { closeSheet(); toast('Saqlandi'); haptic('success'); $('tdName').textContent = L.me().name; } if (eski && !prof.rasm) toast('Rasm olib tashlandi'); paintEd(); if (m.saved || eski !== prof.rasm) { send({ t: 'profile' }); setAva($('tdAv'), L.me()); } if ($('fonG')) drawFon();
  };

  // ---------------- Ko'rinish: fon (Pro/Max), doska rangi, dona shakli ----------------
  const tierN = () => { const m = L.me(); return L.isAdmin() || m?.max ? 2 : m?.pro ? 1 : 0; };
  const NEED = { free: 0, pro: 1, max: 2 };
  function applyFon() { const t = tierN(); let f = K.FON.find((x) => x.id === prof.fon); if (f && NEED[f.tier] > t) f = null; f = f || (t === 2 ? K.FON.find((x) => x.id === 'koinot') : t === 1 ? K.FON.find((x) => x.id === 'orol') : K.FON[0]); document.body.dataset.fon = f.id; document.body.dataset.tier = ['free', 'pro', 'max'][t]; return f.id; }
  const drawFon = () => { const cur = document.body.dataset.fon; $('fonG').innerHTML = K.FON.map((f) => { const lock = NEED[f.tier] > tierN(); return `<button class="fon${cur === f.id ? ' on' : ''}" data-f="${f.id}" style="--a:${f.c[0]};--b:${f.c[1]}" aria-pressed="${cur === f.id}"><i></i><b>${f.n}</b>${lock ? `<small>${f.tier === 'max' ? 'MAX' : 'PRO'}</small>` : ''}</button>`; }).join(''); $('fonG').querySelectorAll('button').forEach((b) => { b.onclick = () => { haptic('move'); prof.fon = b.dataset.f; send({ t: 'fon', id: b.dataset.f }); }; }); };
  const BOARDS = [['green', 'Klassik', '#eaeed8', '#75975a'], ['blue', "Moviy", '#e4ebf0', '#7c9bb3'], ['brown', "Yog'och", '#f0d9b5', '#b58863'], ['violet', 'Siren', '#ece6fb', '#9a86d6'], ['okean', 'Okean', '#d7f0f4', '#2f8fae'], ['marjon', 'Marjon', '#ffe9e0', '#e08268'], ['yalpiz', 'Yalpiz', '#e3f7ee', '#4fae8c'], ['grafit', 'Grafit', '#c9cfdc', '#5d6780'], ['tosh-samarqand', 'Samarqand', '#e7dbbe', '#5c7c96'], ['tosh-zumrad', 'Zumrad', '#e2e5cb', '#7a9680'], ['tosh-olov', 'Olov', '#ecded4', '#9e7470']];
  const DON = [['oddiy', 'Klassik'], ['samarqand', 'Samarqand'], ['zumrad', 'Zumrad'], ['olov', 'Olov']];
  settings.dona = store.get('dona', 'oddiy');
  const applyDona = () => { document.body.dataset.dona = settings.dona; }; applyDona();
  // Kompyuter raqib bilan o'yinda doska va donalar uning darajasiga mos libosda. O'yinchi o'zi to'plam tanlagan bo'lsa, uniki qoladi.
  const gameLook = (libos) => { const s = $('s-game'); if (libos && store.get('dona', null) === null) s.dataset.dona = libos; else delete s.dataset.dona; };
  const openLook = () => {
    openSheet(`<h3>Ko'rinish</h3><div class="label">Donalar</div><div class="dng" id="dnG"></div><div class="label">Doska</div><div class="bdg" id="bdG"></div><div class="label">Orqa fon</div><div class="fong" id="fonG"></div><p class="sub" style="margin-top:12px">Pro va Max obunada ilova o'z rangida ochiladi. Bu yerda boshqasini tanlashingiz mumkin.</p>`);
    const dn = () => { $('dnG').innerHTML = DON.map(([id, n]) => `<button class="dnb${settings.dona === id ? ' on' : ''}" data-d="${id}" aria-pressed="${settings.dona === id}"><span class="cg-wrap" data-dona="${id}">${['king', 'queen', 'bishop', 'knight', 'rook', 'pawn'].map((x) => `<piece class="${x} white"></piece>`).join('')}</span><b>${n}</b></button>`).join(''); $('dnG').querySelectorAll('button').forEach((b) => { b.onclick = () => { settings.dona = b.dataset.d; store.set('dona', settings.dona); applyDona(); if (settings.dona !== 'oddiy') { L.setBoard('tosh-' + settings.dona); bd(); } dn(); haptic('move'); sound('move'); }; }); };
    const bd = () => { $('bdG').innerHTML = BOARDS.map(([id, n, a, b]) => `<button class="bdb${document.body.dataset.board === id ? ' on' : ''}" data-b="${id}" style="--a:${a};--b:${b}${id.startsWith('tosh-') ? `;--rasm:url(/play/donalar/${id.slice(5)}-doska.webp);--olcham:400% 400%` : ''}" aria-pressed="${document.body.dataset.board === id}"><i></i><b>${n}</b></button>`).join(''); $('bdG').querySelectorAll('button').forEach((b) => { b.onclick = () => { L.setBoard(b.dataset.b); bd(); haptic('move'); }; }); };
    dn(); bd(); drawFon();
  };

  // ---------------- Obuna sovg'a qilinganda ----------------
  const checkGift = () => {
    const m = L.me(); const u = m?.proUntil ? new Date(m.proUntil).getTime() : 0; const old = store.get('proKorgan', null);
    if (!(u > Date.now())) { store.set('proKorgan', 0); return; } if (old === m.proUntil) return; const oldT = old ? new Date(old).getTime() : 0; store.set('proKorgan', m.proUntil);
    if (old === null || u - oldT < 36e5) return; // birinchi kirishda eski obuna uchun chiqmasin
    const days = Math.max(1, Math.round((u - Date.now()) / 864e5)); const big = m.max ? 'Max' : 'Pro'; const muddat = days >= 28 && days % 30 <= 1 ? `${Math.round(days / 30)} oylik` : days % 7 === 0 ? `${days / 7} haftalik` : `${days} kunlik`;
    const d = new Date(u); const el = document.createElement('div'); el.className = 'svg-o'; el.innerHTML = `<div class="svg-c"><div class="svg-n"></div><img class="svg-t" src="/play/rasm/toj.webp" alt=""><h2>LIVO ${big}<br>sizga berildi</h2><strong>${muddat}</strong><p>${d.getDate()}-${L.OYLAR[d.getMonth()]}gacha ishlaydi</p><ul><li>Kuniga ko'proq video tahlil</li><li>Ilovaning alohida ranglari va foni</li><li>Ismingiz yonida ${big} belgisi</li></ul><button class="lobgo">Ko'rinishni tanlash</button><button class="lobb">Keyinroq</button></div>`;
    document.body.appendChild(el); sound('win'); haptic('success'); const [a, b] = el.querySelectorAll('button'); a.onclick = () => { el.remove(); openLook(); }; b.onclick = () => el.remove();
  };

  // ---------------- 3 kun va undan ko'p yo'q bo'lib qaytganda: bot yarashadi ----------------
  const checkYarash = () => {
    const n = L.me()?.yoq || 0; if (n < 3 || document.querySelector('.svg-o')) return; L.me().yoq = 0;
    const el = document.createElement('div'); el.className = 'svg-o yarash'; el.innerHTML = `<div class="svg-c"><div class="svg-n"></div><img class="svg-t" src="/play/donalar/samarqand-knight-w.svg" alt=""><h2>Mayli, yarashdik</h2><strong>${n} kun kutdim</strong><p>Donalar terilgan, joyingiz saqlangan. Endi uzoq yo'qolib ketmang.</p><button class="lobgo">Yarashdik</button></div>`;
    document.body.appendChild(el); sound('start'); haptic('success'); el.querySelector('button').onclick = () => el.remove();
  };

  // ---------------- Vaziyat qo'yish va kompyuterga qarshi davom ettirish ----------------
  const START = new Chess().fen(); const ROLE = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  const vz = { cg: null, pick: null, turn: 'w', side: 'white', level: store.get('vzLevel', 20) };
  const vzFen = () => {
    const b = vz.cg.getFen().split(' ')[0]; const at = (s) => vz.cg.state.pieces.get(s); const is = (s, r, c) => { const p = at(s); return p && p.role === r && p.color === c; };
    let c = ''; if (is('e1', 'king', 'white')) { if (is('h1', 'rook', 'white')) c += 'K'; if (is('a1', 'rook', 'white')) c += 'Q'; } if (is('e8', 'king', 'black')) { if (is('h8', 'rook', 'black')) c += 'k'; if (is('a8', 'rook', 'black')) c += 'q'; }
    return `${b} ${vz.turn} ${c || '-'} - 0 1`;
  };
  const vzPaint = () => { $('p-vaz').querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('on', vz.pick === b.dataset.r)); $('vzLn').textContent = vz.level; $('vzR').style.setProperty('--p', `${(vz.level - 1) / 19 * 100}%`); $('p-vaz').querySelectorAll('#vzTurn button').forEach((b) => b.classList.toggle('on', b.dataset.v === vz.turn)); $('p-vaz').querySelectorAll('#vzSide button').forEach((b) => b.classList.toggle('on', b.dataset.v === vz.side)); };
  const vzSet = (fen) => { vz.cg.set({ fen: fen.split(' ')[0], lastMove: undefined }); vz.turn = fen.split(' ')[1] === 'b' ? 'b' : 'w'; vz.side = vz.turn === 'b' ? 'black' : 'white'; vz.cg.set({ orientation: vz.side }); vzPaint(); };
  const openVaz = (fen) => {
    const root = $('vazRoot');
    if (!vz.cg) {
      const pal = (c) => `<div class="vz-p cg-wrap">${['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].map((r) => `<button data-r="${r} ${c}" aria-label="${c === 'white' ? 'Oq' : 'Qora'} ${({ king: 'shoh', queen: 'ferz', rook: 'rux', bishop: 'fil', knight: 'ot', pawn: 'piyoda' })[r]}"><piece class="${r} ${c}"></piece></button>`).join('')}</div>`;
      root.innerHTML = `${pal('black')}<div class="cg-wrap board" id="vzB"></div>${pal('white')}
        <div class="vz-a"><button class="btn sm" data-r="x">Donani o'chirish</button><button class="btn sm" id="vzClr">Tozalash</button><button class="btn sm" id="vzSt">Boshlang'ich</button></div>
        <div class="vz-o"><span>Kim yuradi</span><div class="seg mini" id="vzTurn"><button data-v="w">Oq</button><button data-v="b">Qora</button></div><span>Siz</span><div class="seg mini" id="vzSide"><button data-v="white">Oq</button><button data-v="black">Qora</button></div></div>
        <div class="sfc vz-l"><div class="sfn"><strong id="vzLn"></strong><div><b>Kompyuter kuchi</b><small>20 eng yuqori daraja</small></div></div><input type="range" id="vzR" min="1" max="20" value="${vz.level}" aria-label="Kompyuter kuchi"><button class="lobgo" id="vzGo">Shu vaziyatdan o'ynash</button></div>
        <label class="vz-f">FEN matni bo'lsa, shu yerga qo'ying<input id="vzFen" autocomplete="off" spellcheck="false" placeholder="${esc(START.slice(0, 27))}…"></label>`;
      vz.cg = Chessground($('vzB'), { fen: START, coordinates: true, movable: { free: true, color: 'both', showDests: false }, premovable: { enabled: false }, draggable: { deleteOnDropOff: true }, selectable: { enabled: true }, animation: { duration: 120 }, events: { select: (k) => { if (!vz.pick) return; const s = vz.pick; vz.cg.setPieces(new Map([[k, s === 'x' ? undefined : { role: s.split(' ')[0], color: s.split(' ')[1] }]])); vz.cg.cancelMove(); sound(s === 'x' ? 'capture' : 'move'); } } });
      root.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { haptic('move'); vz.pick = vz.pick === b.dataset.r ? null : b.dataset.r; vz.cg.set({ draggable: { enabled: !vz.pick } }); vzPaint(); }; });
      $('vzClr').onclick = () => vz.cg.set({ fen: '8/8/8/8/8/8/8/8' }); $('vzSt').onclick = () => vzSet(START);
      segPick(root, '#vzTurn', (v) => { vz.turn = v; }); segPick(root, '#vzSide', (v) => { vz.side = v; vz.cg.set({ orientation: v }); });
      $('vzR').oninput = (e) => { vz.level = Number(e.target.value); store.set('vzLevel', vz.level); vzPaint(); };
      $('vzFen').onchange = (e) => { const v = e.target.value.trim(); if (!v) return; try { const c = new Chess(v.split(/\s+/).length < 2 ? `${v} w - - 0 1` : v); vzSet(c.fen()); e.target.value = ''; toast("Vaziyat qo'yildi"); } catch (_) { toast("Bu FEN o'qilmadi. Matnni to'liq nusxalang"); } };
      $('vzGo').onclick = () => { const f = vzFen(); const ks = (x) => (f.split(' ')[0].match(new RegExp(x, 'g')) || []).length; if (ks('K') !== 1 || ks('k') !== 1) { toast("Doskada bitta oq va bitta qora shoh bo'lsin"); return; } L.unlockAudio(); haptic('move'); send({ t: 'vaziyat', fen: f, color: vz.side, level: vz.level, base: 900, inc: 0 }); };
    }
    if (fen) vzSet(fen); else vzPaint(); requestAnimationFrame(() => vz.cg.redrawAll());
  };

  // ---------------- Debyut repertuarlarim ----------------
  const rp = { list: null, cg: null, chess: null, mode: 'list', cur: null, ply: 0, bad: 0, rang: 'w' };
  const due = (l) => l.filter((x) => (x.keyin || 0) <= Date.now());
  const line = (mv) => mv.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
  handlers.repertuar = (m) => { rp.list = m.list; if (m.saved) { toast('Variant saqlandi'); haptic('success'); rp.mode = 'list'; } if (rp.mode === 'list' && $('p-rep').classList.contains('on')) repList(); const s = $('tRepS'); if (s) { const n = due(m.list).length; s.textContent = n ? `Bugun ${n} ta variant takrorlanadi` : m.list.length ? `${m.list.length} ta variant saqlangan` : "O'z debyutlaringizni yig'ing"; } };
  const repList = () => {
    rp.mode = 'list'; const l = rp.list || []; const d = due(l); const R = $('repRoot');
    const grp = (c, t) => { const x = l.filter((i) => i.rang === c); return x.length ? `<div class="label">${t}</div>${x.map((i) => `<div class="rpc"><button data-o="${i.id}"><b>${esc(i.nom)}</b><small>${esc(line(i.moves.slice(0, 8)))}${i.moves.length > 8 ? ' …' : ''}</small><span class="rpd" aria-label="Bilish darajasi 6 dan ${i.daraja || 0}">${Array.from({ length: 6 }, (_, k) => `<i class="${k < (i.daraja || 0) ? 'on' : ''}"></i>`).join('')}</span></button><button class="ibtn" data-x="${i.id}" aria-label="${esc(i.nom)} variantini o'chirish">✕</button></div>`).join('')}` : ''; };
    R.innerHTML = `${d.length ? `<button class="lobgo" id="rpGo">Takrorlash · ${d.length} ta</button>` : ''}<button class="${l.length ? 'btn block' : 'lobgo'}" id="rpNew" style="margin-top:10px">Variant qo'shish</button>
      ${l.length ? grp('w', 'Oq donalarda') + grp('b', 'Qora donalarda') : '<div class="empty"><img class="bosh" src="/play/rasm/d-fil.webp" alt="">Hali variant yo\'q. Doskada yurib, birinchi debyutingizni saqlang.</div>'}`;
    $('rpNew').onclick = () => { haptic('move'); repNew(); }; const g = $('rpGo'); if (g) g.onclick = () => { haptic('move'); repTrain(d[0]); };
    R.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { haptic('move'); repTrain(l.find((x) => x.id === b.dataset.o)); }; });
    R.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => { const x = l.find((i) => i.id === b.dataset.x); const go = () => send({ t: 'repochir', id: x.id }); const q = `"${x.nom}" o'chirilsinmi?`; const tg = window.Telegram?.WebApp; if (tg?.initData && tg.showConfirm) tg.showConfirm(q, (ok) => ok && go()); else if (confirm(q)) go(); }; });
  };
  const repBoard = (extra) => { rp.chess = new Chess(); rp.cg = Chessground($('rpB'), { orientation: rp.rang === 'b' ? 'black' : 'white', premovable: { enabled: false }, animation: { duration: 160 }, ...extra }); };
  const repSync = (color) => { const h = rp.chess.history({ verbose: true }); const l = h[h.length - 1]; const t = rp.chess.turn() === 'w' ? 'white' : 'black'; rp.cg.set({ fen: rp.chess.fen(), turnColor: t, check: rp.chess.inCheck(), lastMove: l ? [l.from, l.to] : undefined, movable: { free: false, color: color || undefined, dests: color ? destsOf(rp.chess) : new Map() } }); };
  const repSound = (m) => sound(m.san.includes('+') ? 'check' : m.captured ? 'capture' : /^O-O/.test(m.san) ? 'castle' : 'move');
  const repNew = () => {
    rp.mode = 'new'; rp.rang = 'w'; $('repRoot').innerHTML = `<div class="seg mini" id="rpSide"><button data-v="w" class="on">Oq uchun</button><button data-v="b">Qora uchun</button></div><div class="cg-wrap board" id="rpB"></div><p class="rp-l" id="rpL">Ikkala tomon yurishlarini ham doskada yuring</p>
      <div class="vz-a"><button class="btn sm" id="rpU">Qaytarish</button><button class="btn sm" id="rpC">Bekor qilish</button></div><label class="vz-f">Nomi<input id="rpN" maxlength="40" placeholder="Masalan: Italyan partiyasi"></label><button class="lobgo" id="rpS" disabled>Saqlash</button>`;
    repBoard({}); const up = () => { const h = rp.chess.history(); $('rpL').textContent = h.length ? line(h) : 'Ikkala tomon yurishlarini ham doskada yuring'; $('rpS').disabled = h.length < 4; repSync(rp.chess.turn() === 'w' ? 'white' : 'black'); };
    rp.cg.set({ movable: { events: { after: (a, b) => { try { repSound(rp.chess.move({ from: a, to: b, promotion: 'q' })); } catch (_) { /* noto'g'ri yurish */ } up(); } } } }); up();
    segPick($('repRoot'), '#rpSide', (v) => { rp.rang = v; rp.cg.set({ orientation: v === 'b' ? 'black' : 'white' }); });
    $('rpU').onclick = () => { rp.chess.undo(); up(); }; $('rpC').onclick = repList; $('rpS').onclick = () => { $('rpS').disabled = true; send({ t: 'repsaqla', nom: $('rpN').value, rang: rp.rang, moves: rp.chess.history() }); };
  };
  const repTrain = (x) => {
    if (!x) return repList(); rp.mode = 'train'; rp.cur = x; rp.rang = x.rang; rp.bad = 0; const my = x.rang === 'b' ? 'black' : 'white';
    $('repRoot').innerHTML = `<h2 class="rp-t">${esc(x.nom)}</h2><div class="cg-wrap board" id="rpB"></div><p class="rp-l" id="rpL" role="status">Variantdagi yurishingizni toping</p><div class="vz-a"><button class="btn sm" id="rpH">Ko'rsatish</button><button class="btn sm" id="rpC">Ro'yxatga</button></div>`;
    repBoard({}); const say = (t, c = '') => { $('rpL').textContent = t; $('rpL').className = 'rp-l ' + c; };
    const alive = () => rp.mode === 'train' && rp.cur === x && $('rpB');
    const next = () => {
      if (!alive()) return; const i = rp.chess.history().length;
      if (i >= x.moves.length) { repSync(null); const ok = rp.bad === 0; say(ok ? "Xatosiz o'tdingiz. Endi kamroq takrorlanadi." : `${rp.bad} ta xato. Ertaga yana qaytaramiz.`, ok ? 'ok' : 'no'); sound(ok ? 'win' : 'pop'); haptic(ok ? 'success' : 'warning'); send({ t: 'repnatija', id: x.id, ok }); const nx = due(rp.list || []).find((y) => y.id !== x.id); $('rpH').textContent = nx ? 'Keyingi variant' : 'Yana bir marta'; $('rpH').onclick = () => repTrain(nx || x); return; }
      const mine = (i % 2 === 0) === (x.rang === 'w'); repSync(mine ? my : null); if (!mine) setTimeout(() => { if (!alive()) return; repSound(rp.chess.move(x.moves[i])); next(); }, 420);
    };
    rp.cg.set({ movable: { events: { after: (a, b) => { const want = x.moves[rp.chess.history().length]; let m = null; try { m = rp.chess.move({ from: a, to: b, promotion: 'q' }); } catch (_) { /* - */ } if (m && m.san === want) { rp.cg.setAutoShapes([]); repSound(m); say(line(rp.chess.history())); next(); } else { if (m) rp.chess.undo(); rp.bad++; say("Bu variantda boshqa yurish. Yana urinib ko'ring.", 'no'); haptic('error'); repSync(my); } } } } });
    $('rpH').onclick = () => { const i = rp.chess.history().length; if (i >= x.moves.length) return; const c = new Chess(rp.chess.fen()); const m = c.move(x.moves[i]); rp.bad++; rp.cg.setAutoShapes([{ orig: m.from, dest: m.to, brush: 'green' }]); };
    next();
  };
  const openRep = () => { if (!L.me()) { $('repRoot').innerHTML = '<div class="muted">Repertuar saqlash uchun botni Telegram orqali oching.</div>'; return; } if (rp.list) repList(); else $('repRoot').innerHTML = '<div class="muted">Yuklanmoqda…</div>'; rp.mode = 'list'; send({ t: 'repertuar' }); };

  // ---------------- Peshqadamlar: birinchi o'rin alohida sahna, 2 va 3 yonida, qolganlari ro'yxatda ----------------
  const RING = ['oltin', 'kumush', 'bronza'];
  const peshqadam = (box, rows, { val, sub = () => '', me } = {}) => {
    const cell = (i) => { const p = rows[i]; return p ? `<button class="pq${i + 1}${p.id === me ? ' men' : ''}" data-p="${esc(p.id)}" data-n="${esc(p.name)}"><span class="pqo">${i + 1}</span><span class="av">${esc((p.name || '?')[0].toUpperCase())}</span><b>${flag(p.davlat)}${esc(p.name)}</b><small>${esc(sub(p) || p.unvon || '')}</small><strong>${val(p)}</strong></button>` : ''; };
    box.innerHTML = `<div class="pq"><div class="pq-s"><i class="nur"></i><img class="pq-k" src="/play/rasm/toj.webp" alt="">${cell(0)}</div>${rows[1] ? `<div class="pq-y">${cell(1)}${cell(2)}</div>` : ''}</div>${rows.length > 3 ? `<div class="card list pq-l">${rows.slice(3).map((p, i) => `<button class="item${p.id === me ? ' men' : ''}" data-p="${esc(p.id)}" data-n="${esc(p.name)}"><span class="rank">${i + 4}</span>${L.lavHtml(p)}<b>${flag(p.davlat)}${esc(p.name)}<small class="ost">${esc(sub(p) || p.unvon || '')}</small></b><span class="r">${val(p)}</span></button>`).join('')}</div>` : ''}`;
    [0, 1, 2].forEach((i) => { const a = box.querySelector(`.pq${i + 1} .av`); if (a) setAva(a, { ...rows[i], ava: rows[i].ava ?? !rows[i].bot, ring: RING[i] }); }); L.rowTap(box);
  };

  // ---------------- Profil sahifasidagi tugmalar ----------------
  $('pEdit').onclick = () => { haptic('move'); openEdit(); }; $('pKarta').onclick = () => { haptic('move'); openKarta(); }; $('pLook').onclick = () => { haptic('move'); openLook(); };
  $('tRep').onclick = () => { haptic('move'); L.setPane('rep'); }; $('tVaz').onclick = () => { haptic('move'); L.setPane('vaz'); };
  const onMe = () => { got(L.me().profil); checkGift(); checkYarash(); send({ t: 'repertuar' }); };
  const ega = (id, player) => { haptic('move'); send({ t: 'egavideo', id, player }); };
  applyFon();
  return { onMe, gameLook, drawEye, flag, openKarta, openVaz, openRep, openLook, openEdit, peshqadam, ega, unvon: K.unvonOf };
};
