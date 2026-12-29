// Telegram ichidagi yengil o'yin: karta → O'ynash → raqib → doska → natija.
// Faqat o'yin kartasidan ochilganda (GAME_MODE) yuklanadi. O'yin mantig'i index.html'da qoladi,
// bu fayl faqat uning ustidagi oddiy ekranlarni chizadi.
const TIMES = [[60, 0], [180, 2], [300, 0], [600, 0]];
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg>',
  users: '<svg viewBox="0 0 24 24" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.500a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/></svg>',
  bot: '<svg viewBox="0 0 24 24" stroke-linecap="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 4h6M9 14h.01M15 14h.01"/></svg>',
  ot: '<i class="dn wK"></i>'
};
const initial = (n) => (String(n || '?').trim()[0] || '?').toUpperCase();

export const initLight = (x) => {
  const { esc, tcName, robotAv, setAva } = x;
  let home = null; let top = []; let winStreak = 0;

  // ---------------- Bosh oyna ----------------
  const near = (tc) => TIMES.find((t) => t[0] === tc[0] && t[1] === tc[1]) || TIMES[2];
  const drawHome = () => {
    if (!home) { home = document.createElement('div'); home.className = 'lt'; home.id = 'ltHome'; document.body.appendChild(home); }
    const me = x.me(); const tc = near(x.tc());
    home.innerHTML = `<div class="lt-in">
      <div class="lt-me"><span class="av">${esc(initial(me?.name))}</span><span><b>${me ? me.rating : '—'}</b><span>${esc(winStreak > 1 ? `${winStreak} g'alaba ketma-ket` : me?.name || 'Ulanmoqda')}</span></span></div>
      <div class="lt-ot"><i class="dn wQ"></i><i class="dn wK"></i><i class="dn bK"></i></div>
      <div class="lt-tm" role="group" aria-label="O'yin vaqti">${TIMES.map((t) => `<button data-tc="${t}" aria-pressed="${t === tc}">${tcName(...t)}</button>`).join('')}</div>
      <button class="lt-pb" id="ltGo">${ICON.play}O'ynash</button>
      <div class="lt-row"><button class="lt-pb s" id="ltFriend">${ICON.users}Do'st bilan</button><button class="lt-pb s" id="ltBot">${ICON.bot}Bot bilan</button></div>
    </div>`;
    if (me) setAva(home.querySelector('.av'), me);
    home.querySelectorAll('[data-tc]').forEach((b) => { b.onclick = () => { x.setTc(b.dataset.tc.split(',').map(Number)); x.haptic('move'); drawHome(); }; });
    home.querySelector('#ltGo').onclick = () => { x.setTc(near(x.tc())); x.startSeek(); };
    home.querySelector('#ltFriend').onclick = () => { x.setTc(near(x.tc())); x.unlock(); x.shareNew(); };
    home.querySelector('#ltBot').onclick = () => { x.setTc(near(x.tc())); x.botGame(); };
    sync();
  };
  // Bosh ekran ochiq bo'lsa yengil oyna turadi; kartadan bo'lim bilan kirilgan bo'lsa (masala, reyting) o'sha bo'lim ko'rinadi
  let section = /[#&](v|t|dm)=/.test(location.hash);
  const sync = () => { document.documentElement.classList.toggle('lt-on', !section); if (home) home.hidden = document.body.dataset.screen === 'game' || document.body.dataset.screen === 'tour' || document.body.dataset.screen === 'dm' || section; };
  new MutationObserver(() => {
    const s = document.body.dataset.screen;
    if (s === 'game') { section = false; document.querySelector('.lt-vs[data-seek]')?.remove(); }
    if (s === 'home' && !section) drawHome();
    sync();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });

  // ---------------- Raqib qidirish ----------------
  const seekHtml = (buddy, base, inc) => {
    const me = x.me();
    return `<div class="lt-vs"><div class="o"><span class="av wait">${ICON.ot}</span><b>Raqib qidirilyapti</b><small id="seekSec">0:00</small><small id="seekInfo"></small>
      ${buddy ? `<button class="lt-bot" id="seekBuddy"><span class="bv">${robotAv(buddy.name)}</span><span><b>${esc(buddy.name)} bilan boshlash</b><small>LIVO boti, reytingi ${buddy.rating ?? buddy.strength}</small></span></button>` : ''}</div>
      <div class="men"><span class="av">${esc(initial(me?.name))}</span><b>Siz</b><small>${me?.rating ?? ''}, ${tcName(base, inc)}</small><button class="lt-pb s" id="seekCancel">Bekor qilish</button></div></div>`;
  };

  // ---------------- Raqib topildi: 3, 2, 1 ----------------
  // Server ikkala tomondan "tayyor" belgisini kutadi. Oyna ko'rinib turgan bo'lsa, sanoq tugagach o'zimiz yuboramiz;
  // odam boshqa joyga o'tib ketgan bo'lsa yubormaymiz, o'yin reytingga ta'sir qilmasdan bekor bo'ladi.
  let vs = null; let vsId = null; let vsT = null;
  const endVs = () => { clearTimeout(vsT); vs?.remove(); vs = null; vsId = null; };
  const ready = (st, mine) => {
    if (!(st.status === 'active' && st.ready && mine)) { endVs(); return; }
    if (vsId === st.id) return;
    endVs(); vsId = st.id;
    const me = x.me();
    vs = document.createElement('div'); vs.className = 'lt-vs';
    vs.innerHTML = `<div class="o"><span class="av">?</span><b>Raqib topildi</b><small>${st.rated ? 'Reytingli' : 'Reytingsiz'}, ${tcName(st.timeBase, st.inc)}</small></div>
      <div class="men"><span class="av">${esc(initial(me?.name))}</span><b>Siz</b><small>${me?.rating ?? ''}</small></div><div class="c">VS</div>`;
    document.body.appendChild(vs);
    const c = vs.querySelector('.c');
    const step = (n) => {
      if (!vs) return;
      if (n === 0) {
        if (document.visibilityState === 'hidden') { vsT = setTimeout(() => step(0), 500); return; }
        x.send({ t: 'ready', id: st.id }); c.style.fontSize = '20px'; c.textContent = 'Kutilmoqda'; return;
      }
      c.textContent = n; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); x.haptic('move');
      vsT = setTimeout(() => step(n - 1), 700);
    };
    vsT = setTimeout(() => step(3), 800);
  };

  // ---------------- O'yin holati: qaysi qismlar ko'rinadi ----------------
  const state = (st, mine) => {
    const on = !!mine && st.status === 'active';
    if (document.body.classList.contains('lt-play') !== on) {
      document.body.classList.toggle('lt-play', on);
      // Doska joyi o'zgardi: bosilgan katak to'g'ri aniqlanishi uchun qayta o'lchatamiz
      requestAnimationFrame(() => { window.dispatchEvent(new Event('resize')); requestAnimationFrame(() => document.body.dispatchEvent(new Event('chessground.resize'))); });
    }
    ready(st, mine);
  };

  // ---------------- Yakun oynasidagi jadval ----------------
  const over = (st, mine, kind) => {
    if (over.id !== st.id) { over.id = st.id; winStreak = kind === 'win' ? winStreak + 1 : 0; }
    document.getElementById('goTitle').textContent = kind === 'win' ? "G'alaba" : kind === 'draw' ? 'Durang' : "Mag'lubiyat";
    document.getElementById('goRematch').textContent = document.getElementById('goRematch').textContent.replace("Qayta o'ynash", kind === 'loss' ? 'Revansh' : 'Yana bir marta');
    document.getElementById('goTahlil').textContent = 'Tahlil';
    const rt = document.querySelector('#goRt b'); if (rt) document.querySelector('#goRt span')?.remove();
    let tb = document.getElementById('ltTb');
    if (!tb) { tb = document.createElement('div'); tb.id = 'ltTb'; tb.className = 'lt-tb'; document.querySelector('#gOver .go-m').append(tb); }
    const me = x.me(); const r = st[mine].rating;
    const rows = top.filter((p) => p.id !== me?.id).map((p) => ({ n: p.name, r: p.rating }));
    const full = [...rows, { n: 'Siz', r, me: true }].sort((a, b) => b.r - a.r);
    // Ro'yxatda faqat eng kuchlilar bor: undan pastdagi o'rin aniq bo'lmasa, raqam yozmaymiz
    const at = full.findIndex((p) => p.me); const known = at < full.length - 1 || full.length <= 10;
    const show = at < 4 ? full.slice(0, 4) : [...full.slice(0, 3), full[at]];
    tb.hidden = !rows.length;
    tb.innerHTML = show.map((p) => { const i = full.indexOf(p); return `<div class="${p.me ? 'me' : ''}"><i>${p.me && !known ? '' : i + 1}</i>${esc(p.n)}<b>${p.r}</b></div>`; }).join('');
  };

  drawHome();
  return { home: drawHome, seekHtml, state, over, top: (list) => { top = list || []; }, leave: endVs };
};
