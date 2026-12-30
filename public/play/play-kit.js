// LIVO Chess Play: server va sahifa uchun umumiy sozlamalar (bitta manba).
// Sahifada <script src="/play/play-kit.js"> -> window.LivoKit, serverda require('../../public/play/play-kit.js').
// Ichida faqat oddiy ma'lumot va sof funksiyalar: vaqt tanlash, chat stikerlari va iboralari,
// chatdagi spam cheklovi, o'yin boshidagi ovoz, Katakni top vaqtlari, Yo'l-yo'lakay bosqichlari.
(function (root, factory) {
  const kit = factory();
  if (typeof module === 'object' && module.exports) module.exports = kit;
  else root.LivoKit = kit;
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------------- Vaqt nazorati ----------------
  // Surgich (slayder) qiymatlari: 1 dan 30 gacha har daqiqa, keyin 45 va 60;
  // har yurishga qo'shimcha: 0 dan 10 gacha har soniya, keyin 15, 20, 30
  const MINUTES = [];
  for (let m = 1; m <= 30; m++) MINUTES.push(m);
  MINUTES.push(45, 60);
  const INCS = [];
  for (let i = 0; i <= 10; i++) INCS.push(i);
  INCS.push(15, 20, 30);
  const PICKER = [];
  for (const m of MINUTES) for (const i of INCS) PICKER.push([m * 60, i]);
  // Eski tanlovlar (turnirlar va saqlangan o'yinlar uchun) ham to'g'ri hisoblanadi
  const LEGACY = [[300, 3], [900, 10]];
  const TIME_CONTROLS = PICKER.concat(LEGACY.filter(([b, i]) => !PICKER.some(([x, y]) => x === b && y === i)));
  const isValidTc = (b, i) => TIME_CONTROLS.some(([x, y]) => x === Number(b) && y === Number(i));
  const nearest = (list, v) => list.reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a), list[0]);
  // Saqlangan har qanday tanlovni tanlagichdagi eng yaqin qiymatga keltiradi
  const normalizeTc = (tc) => {
    const b = Number(Array.isArray(tc) ? tc[0] : NaN); const i = Number(Array.isArray(tc) ? tc[1] : NaN);
    if (!Number.isFinite(b) || !Number.isFinite(i)) return [300, 0];
    return [nearest(MINUTES, b / 60) * 60, nearest(INCS, i)];
  };
  const tcKind = (b) => (b < 180 ? 'bullet' : b < 600 ? 'blitz' : 'rapid');

  // ---------------- O'yin ichidagi chat ----------------
  const QUICK = ['Salom! 👋', 'Omad!', 'Yaxshi yurish!', "O'ylab ko'ray…", 'Uzr, xato bosdim', "Rahmat, yaxshi o'yin", 'Revansh?', 'Durang?'];
  // O'zimizning stikerlar: katta emoji + qisqa yozuv (rasm fayli kerak emas)
  const STICKERS = [
    { id: 'salom', e: '♞👋', t: 'Salom!', bg: '#3b82f6' },
    { id: 'omad', e: '🍀♟', t: 'Omad!', bg: '#22a83a' },
    { id: 'zor', e: '🔥♞', t: "Zo'r yurish!", bg: '#f97316' },
    { id: 'oylayapman', e: '🤔♜', t: "O'ylayapman…", bg: '#8b5cf6' },
    { id: 'shoh', e: '👑⚠️', t: 'Shohga ehtiyot!', bg: '#ef4444' },
    { id: 'ferz', e: '😮♛', t: 'Ferz ketdi!', bg: '#ec4899' },
    { id: 'vaqt', e: '⏰😅', t: 'Vaqt oz qoldi', bg: '#eab308' },
    { id: 'gg', e: '🤝🏆', t: "Yaxshi o'yin!", bg: '#14b8a6' }
  ];
  // Tomoshabin izohida yurish o'rgatish bormi: katak (e4, Nf3, О-О) yoki "farzinni ol", "ot bilan yur" kabi maslahat
  const PIECE_W = "(shoh|farzin|ferz|vazir|rux|ladya|tura|fil|slon|ot|piyoda|peshka|korol|kon)";
  const DO_W = "(yur|ol|ur|qo'?y|sur|ber|qurbon|chiq|qayt|tut|himoya|hujum|bor|kir|ko'?tar|almash)";
  const teachesMove = (text) => {
    const t = String(text || '').toLowerCase().replace(/[ʻʼ‘’`]/g, "'").replace(/а/g, 'a').replace(/с/g, 'c').replace(/е/g, 'e').replace(/о/g, 'o').replace(/0/g, 'o');
    if (/(^|[^a-z])[kqrbn]?[a-h]?x?\s?[a-h]\s?[-.,]?\s?[1-8](?![\d])/.test(t) || /o\s?-\s?o/.test(t) || /rak?irov?k|rokirov/.test(t)) return true;
    if (new RegExp(`(^|[^a-z'])${PIECE_W}[a-z']*(\\s+[a-z']+){0,3}\\s+${DO_W}`).test(t)) return true;
    return /(shoh|shax|mot)\s*(ber|qil|bor)|bir yurishda mot|(yutib|urib) ol|qurbon qil|yurma\b|ehtiyot bo'?l/.test(t);
  };
  const stickerById = (id) => STICKERS.find((s) => s.id === id) || null;

  // Spam cheklovi: bitta o'yinchi bitta o'yinda 10 soniyada 5 tadan ko'p yoza olmaydi,
  // ikki xabar orasida kamida 0.7 soniya, stikerlar orasida kamida 2 soniya.
  const CHAT_LIMIT = { max: 5, windowMs: 10000, minGapMs: 700, stickerGapMs: 2000 };
  const createChatLimiter = (opt = {}) => {
    const o = Object.assign({}, CHAT_LIMIT, opt);
    const log = new Map(); // key -> { at: [vaqtlar], sticker: oxirgi stiker vaqti }
    const prune = (now) => { if (log.size < 2000) return; for (const [k, v] of log) if (!v.at.length || now - v.at[v.at.length - 1] > o.windowMs) log.delete(k); };
    return {
      // ok bo'lsa yozib qo'yadi va { ok: true } qaytaradi; aks holda { ok: false, wait: ms }
      take(key, now = Date.now(), sticker = false) {
        prune(now);
        const v = log.get(key) || { at: [], sticker: -Infinity };
        v.at = v.at.filter((t) => now - t < o.windowMs);
        const last = v.at.length ? v.at[v.at.length - 1] : -Infinity;
        if (now - last < o.minGapMs) return { ok: false, wait: o.minGapMs - (now - last) };
        if (sticker && now - v.sticker < o.stickerGapMs) return { ok: false, wait: o.stickerGapMs - (now - v.sticker) };
        if (v.at.length >= o.max) return { ok: false, wait: o.windowMs - (now - v.at[0]) };
        v.at.push(now); if (sticker) v.sticker = now; log.set(key, v);
        return { ok: true };
      },
      size: () => log.size
    };
  };

  // ---------------- O'yin boshidagi ovoz ----------------
  // color: null = ikkala rang uchun; 'white' / 'black' = faqat shu rang uchun
  const START_LINES = [
    { key: '31-start-omad', color: null, text: "[warmly] O'yiningizga omad!" },
    { key: '32-start-oq', color: 'white', text: "Siz oq bilan o'ynaysiz. Birinchi yurish sizdan, e'tiborli bo'ling." },
    { key: '33-start-qora', color: 'black', text: "Siz qora bilan o'ynaysiz. Shoshilmang, raqibning har yurishiga qarang." },
    { key: '34-start-oylab', color: null, text: "Yaxshilab o'ylab yuring. Har yurishdan oldin bir soniya to'xtang." },
    { key: '35-start-markaz', color: null, text: "[confident] Markazni egallang va donalarni tezroq chiqaring." },
    { key: '36-start-shoh', color: null, text: "[warmly] Boshladik! Shohingizni xavfsiz joyda saqlang." }
  ];
  // n — nechanchi o'yin (navbat bilan aylanadi), color — o'yinchi rangi
  const pickStartLine = (color, n) => {
    const list = START_LINES.filter((l) => !l.color || l.color === color);
    const k = Math.abs(Math.floor(Number(n) || 0)) % list.length;
    return list[k].key;
  };

  // ---------------- Katakni top ----------------
  // sec: shu bosqich uchun vaqt (soniya), need: o'tish uchun kerakli kataklar soni
  const CG_FREE_SEC = 60;
  const CG_LEVELS = {
    1: { sec: 60, need: 10, labels: true, side: 'white', t: 'Katakni top: 1-bosqich', d: 'Kataklarda nomi yozilgan' },
    2: { sec: 45, need: 15, labels: false, side: 'white', t: 'Katakni top: 2-bosqich', d: 'Yozuvsiz' },
    3: { sec: 45, need: 12, labels: false, side: 'black', t: 'Katakni top: qora tomondan', d: 'Doska teskari' }
  };
  const cgSeconds = (lv) => (CG_LEVELS[lv] ? CG_LEVELS[lv].sec : CG_FREE_SEC);
  const cgGoalText = (lv) => { const L = CG_LEVELS[lv]; return L ? `${L.d}. ${L.sec} soniyada ${L.need} ta toping` : ''; };
  // Yangi natija rekordmi: records = { '1': 12, ... }
  const cgRecord = (records, lv, score) => {
    const k = String(lv || 0); const prev = Number((records || {})[k] || 0);
    return score > prev ? Object.assign({}, records, { [k]: score }) : null;
  };

  // ---------------- Yo'l-yo'lakay ----------------
  // Oq dona maqsad katakka yetishi kerak; qora donalar hujum qilgan kataklarga kirib bo'lmaydi.
  // hint: xavfli kataklar doskada qizil ko'rinadi (birinchi bosqichlarda)
  const ROAD = [
    { p: 'r', from: 'a1', to: 'h8', enemies: [['n', 'f8'], ['b', 'e4']], hint: true, par: 3 },
    { p: 'n', from: 'b1', to: 'g7', enemies: [['n', 'a2'], ['r', 'h6']], hint: true, par: 5 },
    { p: 'b', from: 'c1', to: 'h8', enemies: [['r', 'e1'], ['r', 'e6'], ['n', 'd1']], hint: false, par: 4 },
    { p: 'k', from: 'e1', to: 'e8', enemies: [['p', 'b4'], ['r', 'g4']], hint: false, par: 8 },
    { p: 'q', from: 'a1', to: 'h7', enemies: [['b', 'b7'], ['b', 'h4'], ['n', 'c3']], hint: false, par: 3 }
  ];
  const PIECE_NAMES = { r: 'Rux', b: 'Fil', q: 'Ferz', n: 'Ot', k: 'Shoh', p: 'Piyoda' };
  const FILES = 'abcdefgh';
  const xy = (sq) => [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
  const name = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? FILES[x] + (y + 1) : null);
  const DIRS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
  DIRS.q = DIRS.r.concat(DIRS.b);
  const JUMPS = {
    n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
    k: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  };
  // t donasi sq dan qaysi kataklarga boradi / hujum qiladi. blocked(sq) — yo'lni to'sadigan katakmi.
  // black=true bo'lsa piyoda pastga qarab uradi.
  const reach = (t, sq, blocked, attack, black) => {
    const [x, y] = xy(sq); const out = [];
    if (t === 'p') {
      const dy = black ? -1 : 1;
      if (attack) { for (const dx of [-1, 1]) { const s = name(x + dx, y + dy); if (s) out.push(s); } return out; }
      const one = name(x, y + dy); if (one && !blocked(one)) { out.push(one); const two = name(x, y + 2 * dy); if (two && y === (black ? 6 : 1) && !blocked(two)) out.push(two); }
      return out;
    }
    if (JUMPS[t]) { for (const [a, b] of JUMPS[t]) { const s = name(x + a, y + b); if (s) out.push(s); } return out; }
    for (const [a, b] of DIRS[t]) {
      for (let k = 1; k < 8; k++) { const s = name(x + a * k, y + b * k); if (!s) break; out.push(s); if (blocked(s)) break; }
    }
    return out;
  };
  // Qora donalar hujum qiladigan kataklar (o'yinchi donasi yo'lni to'smaydi)
  const roadDanger = (lv) => {
    const occ = new Set(lv.enemies.map((e) => e[1]));
    const set = new Set();
    for (const [t, sq] of lv.enemies) for (const s of reach(t, sq, (q) => occ.has(q), true, true)) set.add(s);
    return set;
  };
  // O'yinchi donasi sq dan qayerga yura oladi (qora donalar ustidan o'tolmaydi va ularni ololmaydi)
  const roadMoves = (lv, sq) => {
    const occ = new Set(lv.enemies.map((e) => e[1]));
    return reach(lv.p, sq, (q) => occ.has(q), false, false).filter((s) => !occ.has(s));
  };
  // Eng qisqa xavfsiz yo'l (yurishlar soni) yoki -1
  const roadSolve = (lv) => {
    const danger = roadDanger(lv);
    if (danger.has(lv.from) || danger.has(lv.to)) return -1;
    const seen = new Map([[lv.from, 0]]); const q = [lv.from];
    while (q.length) {
      const s = q.shift(); if (s === lv.to) return seen.get(s);
      for (const n of roadMoves(lv, s)) if (!danger.has(n) && !seen.has(n)) { seen.set(n, seen.get(s) + 1); q.push(n); }
    }
    return -1;
  };
  const roadFen = (lv, sq) => {
    const at = new Map(lv.enemies.map(([t, s]) => [s, t])); at.set(sq, lv.p.toUpperCase());
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = ''; let e = 0;
      for (let f = 0; f < 8; f++) { const p = at.get(FILES[f] + (r + 1)); if (p) { if (e) row += e; e = 0; row += p; } else e++; }
      if (e) row += e; rows.push(row);
    }
    return rows.join('/') + ' w - - 0 1';
  };

  // ---- Tahlil kutilyapti: o'sayotgan LIVO oti va foiz (o'yin yakuni oynasi va tahlil sahifasi) ----
  // box ichida bir marta chiziladi, keyin faqat raqam va chiziq yangilanadi: ot animatsiyasi uzilmaydi
  const WAIT_CSS = `.lv-wait{display:flex;align-items:center;gap:12px;padding:10px 14px 10px 8px;border-radius:16px;background:var(--surface-2,#14241b);text-align:left}
.lv-wait img{width:76px;height:76px;flex:none;object-fit:contain}.lv-wait>div{flex:1;min-width:0}.lv-wait .r{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.lv-wait .t{font-size:14px;font-weight:700;color:var(--muted,#9db3a5);line-height:1.3}.lv-wait .p{font-size:22px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums}
.lv-wait .b{height:8px;margin-top:8px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}.lv-wait .b i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#9af06f,#22b92f);transition:width 1s linear}`;
  const waitView = (box, { ahead = 0, pct = null } = {}) => {
    if (!document.getElementById('lvWaitCss')) { const s = document.createElement('style'); s.id = 'lvWaitCss'; s.textContent = WAIT_CSS; document.head.append(s); }
    let w = box.querySelector('.lv-wait');
    if (!w) {
      box.innerHTML = '<div class="lv-wait" role="progressbar" aria-label="Tahlil tayyorlanmoqda" aria-valuemin="0" aria-valuemax="100"><img src="/play/ot-kutish.webp" alt="" width="76" height="76"><div><div class="r"><span class="t"></span><b class="p"></b></div><div class="b"><i></i></div></div></div>';
      w = box.querySelector('.lv-wait');
    }
    const n = ahead > 0 ? 0 : Math.max(Number(w.dataset.n) || 0, Math.min(99, Math.round(pct || 0))); // orqaga qaytmaydi
    w.dataset.n = n; w.setAttribute('aria-valuenow', n);
    w.querySelector('.t').textContent = ahead > 0 ? `Tahlil navbatda: oldingizda ${Number(ahead)} ta partiya` : 'Tahlil tayyorlanmoqda';
    w.querySelector('.p').textContent = ahead > 0 ? '' : n + '%'; w.querySelector('.b i').style.width = n + '%';
  };

  return {
    waitView,
    MINUTES, INCS, PICKER, TIME_CONTROLS, isValidTc, normalizeTc, tcKind,
    QUICK, STICKERS, stickerById, teachesMove, CHAT_LIMIT, createChatLimiter,
    START_LINES, pickStartLine,
    CG_FREE_SEC, CG_LEVELS, cgSeconds, cgGoalText, cgRecord,
    ROAD, PIECE_NAMES, roadDanger, roadMoves, roadSolve, roadFen
  };
});
