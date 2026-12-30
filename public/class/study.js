/* Dars studiyasi: mavzular (boblar), yurishlar daraxti, asosiy fikr, doska tahriri, asboblar va ranglar.
 * Ma'lumot serverda (src/class/study.js), bu yer faqat ko'rsatadi va ustozning buyruqlarini yuboradi. */
import { parsePgn, toPgn, createTree, parseInfo, fmtScore, winChance } from '/board/tree.js';
import { loadOpenings, openingOf, nextOpenings } from '/class/debyut.js';
import { kitobPanel } from '/class/kitob.js?v=2';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY = '8/8/8/8/8/8/8/8';
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } } };

// ---------------- Ranglar (qurilmada saqlanadi) ----------------
const THEMES = [['yashil', 'Yashil', '#14291b', '#5bea3a'], ['dengiz', 'Dengiz', '#16343f', '#f2b84b'], ['yogoch', "Yog'och", '#2b2019', '#eba65c'], ['tun', 'Tun', '#1d2026', '#7db4ff'], ['krem', 'Krem', '#fbf7ef', '#1f4e5f']];
const BOARDS = [['green', 'Yashil', '#e9ecd0', '#648f5c'], ['blue', "Ko'k", '#dee3e6', '#7f9bab'], ['brown', 'Jigarrang', '#f0d9b5', '#b58863'], ['gray', 'Kulrang', '#e6e6e3', '#8a9098']];
export const paint = () => {
  document.documentElement.dataset.theme = store.get('livo_mavzu', 'yashil');
  document.documentElement.dataset.taxta = store.get('livo_board', 'green');
};
paint();

// Shohsiz dars pozitsiyalari ham ochilsin
export const loadFen = (Chess, fen) => {
  try { return new Chess(fen); } catch (_) { const c = new Chess(); c.load(fen, { skipValidation: true }); return c; }
};
const isFull = (fen) => { const b = fen.split(' ')[0]; return b.split('K').length === 2 && b.split('k').length === 2; };
export const isOver = (c) => (isFull(c.fen()) ? c.isGameOver() : c.moves().length === 0);

export function initStudy({ Chess, cg, $, el, toast, send, isHost, isStaffView, myTurn, inWall, code, hostKey, refresh, classTitle }) {
  let st = null; let byId = new Map(); let live = '0'; let viewId = null; let edit = null; let marking = false; let color = 'green'; let isPrep = false;
  let lib = null; let panel = 'yurish'; let openWant = false;
  const nodeNow = () => byId.get(viewId ?? live) || st?.chapter.root;
  const cur = () => st?.chapter;

  // ---------------- Serverdan kelgan holat ----------------
  const index = (n, parent) => { n.parent = parent; byId.set(n.id, n); for (const k of n.kids) index(k, n); };
  const onStudy = (s) => {
    const other = cur()?.id !== s.chapter.id;
    st = s; byId = new Map(); index(s.chapter.root, null); live = s.node; viewId = null;
    if (other) { cg.set({ orientation: s.chapter.orientation }); if (edit) leaveEdit(); setMarking(false); }
    $('board').classList.toggle('nocoords', !s.chapter.coords);
    render();
    if (isHost()) backupSoon();
  };
  const onBoard = (m) => {
    if (!st || (m.ch && m.ch !== st.chapter.id)) return;
    for (const { parent, node } of m.add || []) {
      const p = byId.get(parent);
      if (p && !byId.has(node.id)) { const n = { ...node, kids: [], parent: p }; p.kids.push(n); byId.set(n.id, n); }
    }
    if (m.node !== undefined) live = m.node;
    viewId = null;
    render();
    if (isHost()) backupSoon();
  };
  // Doska nimani ko'rsatadi: jonli holat yoki o'quvchi o'zi orqaga qaytib ko'rayotgan yurish
  const view = () => {
    const n = nodeNow(); if (!n) return null;
    return { fen: n.fen, lastMove: n.uci ? [n.uci.slice(0, 2), n.uci.slice(2, 4)] : undefined, live: viewId === null };
  };

  // ---------------- Yurishlar bo'ylab ----------------
  const goTo = (n) => {
    if (!n || edit) return;
    if (isHost()) { if (n.id !== live) send({ t: 'goto', node: n.id }); return; }
    viewId = n.id === live ? null : n.id; refresh(); render();
  };
  const nav = (d) => {
    let n = nodeNow(); if (!n) return;
    if (d === 'first') n = cur().root;
    else if (d === 'prev') n = n.parent;
    else if (d === 'next') n = n.kids[0];
    else while (n.kids[0]) n = n.kids[0];
    goTo(n);
  };
  addEventListener('keydown', (e) => {
    if (e.target.matches?.('input, textarea, select') || document.querySelector('dialog[open]') || inWall()) return;
    const d = { ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'first', ArrowDown: 'last' }[e.key];
    if (d) { e.preventDefault(); nav(d); }
  });

  // ---------------- Yurishlar yozuvi ----------------
  const numOf = (n) => {
    if (cur().solo) { let d = 0; for (let x = n; x.parent; x = x.parent) d++; return `${d}.`; }
    const p = n.parent.fen.split(' '); return p[1] === 'w' ? `${p[5]}.` : `${p[5]}...`;
  };
  const isWhite = (n) => cur().solo || n.parent.fen.split(' ')[1] === 'w';
  const drawTree = () => {
    const box = $('stTree'); box.replaceChildren(); const now = nodeNow();
    const mv = (n, need) => {
      const out = [];
      if (isWhite(n) || need) out.push(el('span', 'no', numOf(n) + ' '));
      const b = el('button', 'mv', n.san + (n.glyph || '')); b.type = 'button'; b.onclick = () => goTo(n);
      if (n === now) b.setAttribute('aria-current', 'true');
      out.push(b, ' ');
      if (n.comment) out.push(el('span', 'cm', n.comment + ' '));
      return out;
    };
    // parent'dan keyingi asosiy yo'l va uning variantlari
    const line = (parent, host, need) => {
      let p = parent;
      while (p.kids[0]) {
        const [main, ...vars] = p.kids; host.append(...mv(main, need)); need = !!main.comment;
        for (const v of vars) { const d = el('span', 'var'); d.append(...mv(v, true)); line(v, d, !!v.comment); host.append(d); need = true; }
        p = main;
      }
    };
    if (cur().root.comment) box.append(el('div', 'cm', cur().root.comment));
    if (cur().root.kids.length) line(cur().root, box, true);
    else box.append(el('p', 'muted', isHost() ? "Doskada yuring: yurishlar shu yerga yoziladi. Orqaga qaytib boshqa yursangiz, variant bo'ladi." : "Hali yurish qilinmadi."));
    box.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  };

  // ---------------- Bob: sarlavha, topshiriq, asosiy fikr, javob ----------------
  const marksOk = () => {
    // Belgilash mashqi: nechta katak to'g'ri topilgani faqat ustozga ko'rinadi
    const a = cur().answer; if (!isHost() || !a?.squares.length || !cur().task) return '';
    const got = new Set(cg.state.drawable.shapes.filter((s) => !s.dest).map((s) => s.orig)); if (!got.size) return '';
    const good = a.squares.filter((s) => got.has(s)).length; const extra = got.size - good;
    return `Belgilandi: ${good}/${a.squares.length} to'g'ri${extra ? `, ${extra} ta ortiqcha` : ''}`;
  };
  const drawIdea = () => {
    const c = cur(); const box = $('stIdea'); const host = isHost();
    box.classList.toggle('hidden', !c.note && !c.answer && (!host || c.free));
    box.replaceChildren();
    const head = el('div', 'head'); const h = el('h3'); h.innerHTML = icon('idea') + 'Asosiy fikr'; head.append(h);
    if (host && !c.free) { const b = el('button', 'quiet', 'Tahrirlash'); b.onclick = () => chapterForm(c); head.append(b); }
    box.append(head, el('p', c.note ? '' : 'muted', c.note || "Bu bobga hali izoh yozilmagan."));
    if (!c.answer) return;
    const a = el('div', 'ans');
    if (c.shown || isStaffView()) {
      const p = el('p'); p.append(el('b', '', 'Javob: '), c.answer.text || c.answer.squares.join(', ') || answerSan()); a.append(p);
      if (host) {
        const b = el('button', c.shown ? '' : 'on'); b.innerHTML = icon(c.shown ? 'eyeoff' : 'eye') + (c.shown ? 'Javobni yashirish' : "O'quvchiga ko'rsatish"); b.onclick = () => send({ t: 'reveal', on: !c.shown }); a.append(b);
        if (!isPrep && !c.shown) { b.classList.remove('on'); const q = el('button', 'on', 'Hammaga savol berish'); q.onclick = () => send({ t: 'wstart', chapter: true, quiz: true }); a.append(q); }
        a.append(Object.assign(el('span', 'small muted', c.shown ? '' : "Hozir faqat sizga ko'rinadi. " + marksOk()), { id: 'stMarks' }));
      }
    } else a.append(el('p', 'muted', 'Javobni ustoz ko\'rsatadi.'));
    box.append(a);
  };
  const answerSan = () => {
    let fen = cur().root.fen; const out = [];
    for (const u of cur().answer.moves) { const c = loadFen(Chess, fen); try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch (_) { break; } fen = c.fen(); if (cur().solo) fen = fen.replace(/ [wb] /, (t) => (t === ' w ' ? ' b ' : ' w ')); }
    return out.join(' ');
  };
  // Javob ko'rsatilganda doskada ham chiziladi
  const answerShapes = () => {
    const c = cur(); if (!c?.shown || !c.answer) return [];
    return [...c.answer.squares.map((s) => ({ orig: s, brush: 'yellow' })), ...c.answer.moves.map((u) => ({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'yellow' }))];
  };

  const drawHead = () => {
    const c = cur(); const p = st.place;
    $('stTitle').textContent = c.task || (c.free && !isStaffView() ? classTitle() : c.title);
    $('stPlace').textContent = c.free ? '' : `${c.task ? c.title + ' · ' : ''}${p.n}/${p.of}`;
    for (const [id, d] of [['stPrevCh', -1], ['stNextCh', 1]]) { const x = $(id); x.classList.toggle('hidden', !isHost() || st.chapters.length < 2); x.disabled = !st.chapters[st.chapters.findIndex((y) => y.id === c.id) + d]; }
    const n = nodeNow(); const nv = $('stNav');
    nv.querySelector('[data-d=first]').disabled = nv.querySelector('[data-d=prev]').disabled = !n.parent;
    nv.querySelector('[data-d=next]').disabled = nv.querySelector('[data-d=last]').disabled = !n.kids.length;
    $('stBack').classList.toggle('hidden', viewId === null);
    $('stMark').classList.toggle('hidden', !(isHost() || myTurn())); drawClear();
    if (marking && !(isHost() || myTurn())) setMarking(false);
  };

  const drawClear = () => $('stClear').classList.toggle('hidden', !(isHost() || myTurn()) || !cg.state.drawable.shapes.length);

  // ---------------- Mavzular ro'yxati (ustoz) ----------------
  const drawChapters = () => {
    if (!isStaffView()) return;
    const host = isHost();
    $('stName').textContent = st.title || 'Mavzular';
    $('stEdit').classList.toggle('hidden', !host || !st.title);
    $('stBtns').classList.toggle('hidden', !host);
    const real = st.chapters.length > 1; $('stDone').classList.toggle('hidden', !host || !st.topic || isPrep);
    $('stSave').classList.toggle('hidden', !host || !real);
    $('stSaveTxt').textContent = st.dirty ? "Saqlanmagan o'zgarish bor" : st.source === 'book' ? 'Kitobdan ochilgan' : st.saved ? 'Saqlangan' : 'Hali saqlanmagan';
    const box = $('stChaps'); const top = box.scrollTop; box.replaceChildren(); let g = null; let grid = null; let i = 0;
    const row = (c, short) => {
      const b = el('button', 'chap'); b.type = 'button'; b.title = c.title;
      if (short) b.textContent = c.title; else { if (!c.free) b.append(el('span', 'n', String(i))); else b.innerHTML = icon('board'); b.append(el('span', 'nm', c.title)); }
      if (c.id === cur().id) b.setAttribute('aria-current', 'true');
      b.disabled = !host; b.onclick = () => { if (c.id !== cur().id) send({ t: 'goto', ch: c.id }); };
      return b;
    };
    for (const c of st.chapters) {
      if (!c.free) i++;
      if (c.group !== g) { g = c.group; grid = null; if (g) box.append(el('h4', '', g)); }
      // Mashqlar (A1, A2...) ixcham to'r bo'lib turadi, mavzular esa qator bo'lib
      if (c.task && c.title.length <= 4) { if (!grid) { grid = el('div', 'chapgrid'); box.append(grid); } grid.append(row(c, true)); } else { grid = null; box.append(row(c)); }
    }
    if (!real) box.append(el('p', 'muted small', host ? "Kitobdagi tayyor mavzuni oching yoki o'zingiz bob qo'shing." : 'Ustoz hali mavzu ochmagan.'));
    box.scrollTop = top; box.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  };

  const render = () => {
    if (!st) return;
    drawHead(); drawIdea(); drawTree(); drawChapters(); drawNode(); drawOpening(); engGo();
  };

  // ---------------- Joriy yurishga izoh va belgi (ustoz) ----------------
  const drawNode = () => {
    const n = nodeNow(); const box = $('stNode'); box.classList.toggle('hidden', !isHost() || !n.parent);
    if (!isHost() || !n.parent) return;
    if (document.activeElement !== $('stComment')) $('stComment').value = n.comment;
    $('stComment').dataset.node = n.id; $('stComment').placeholder = `${n.san} yurishiga izoh (o'quvchiga ko'rinadi)`;
    $('stGlyphs').querySelectorAll('button').forEach((b) => { const on = b.dataset.g === n.glyph; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('stUp').disabled = (() => { for (let x = n; x.parent; x = x.parent) if (x.parent.kids[0] !== x) return false; return true; })();
  };
  $('stComment').onchange = (e) => send({ t: 'nnote', node: e.target.dataset.node, comment: e.target.value });
  for (const g of ['!', '!!', '!?', '?!', '?', '??']) { const b = el('button', '', g); b.type = 'button'; b.dataset.g = g; b.onclick = () => send({ t: 'nnote', node: live, glyph: nodeNow().glyph === g ? '' : g }); $('stGlyphs').append(b); }
  $('stUp').onclick = () => send({ t: 'nup', node: live });
  $('stDel').onclick = () => { const n = nodeNow(); if (confirm(`${n.san} va undan keyingi yurishlar o'chirilsinmi?`)) send({ t: 'ndel', node: n.id }); };

  // ---------------- Katak belgilash (barmoq bilan ham) ----------------
  const COLORS = { green: '#2e9e3f', red: '#d43a2a', blue: '#2f74c9', yellow: '#e5a91c' };
  const setMarking = (on) => { marking = on; $('stMark').classList.toggle('on', on); $('stMark').setAttribute('aria-pressed', on); $('stDots').classList.toggle('hidden', !on); };
  $('stMark').onclick = () => setMarking(!marking);
  for (const [k, v] of Object.entries(COLORS)) { const b = el('button'); b.type = 'button'; b.style.setProperty('--c', v); b.title = b.ariaLabel = { green: 'Yashil', red: 'Qizil', blue: "Ko'k", yellow: 'Sariq' }[k]; b.setAttribute('aria-pressed', k === color); b.onclick = () => { color = k; $('stDots').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }; $('stDots').append(b); }
  const pushShapes = (list) => { cg.setShapes(list); shapesChanged(list); };
  const plain = (l) => l.map(({ orig, dest, brush }) => ({ orig, ...(dest ? { dest } : {}), brush }));
  let onShapes = () => {};
  const shapesChanged = (list) => { onShapes(plain(list)); marksChanged(); };
  $('stClear').onclick = () => pushShapes([]);

  // Tahrirda va belgilashda doskaga bosish shu yerda ushlanadi
  const tap = (e) => {
    if (inWall()) return;
    if (!marking && !(edit && edit.piece)) return;
    if (e.button) return;
    const p = e.touches ? e.touches[0] : e; const key = cg.getKeyAtDomPos([p.clientX, p.clientY]); if (!key) return;
    e.stopPropagation(); e.preventDefault();
    if (edit) { cg.setPieces(new Map([[key, edit.piece === 'x' ? undefined : edit.piece]])); $('edErr').textContent = ''; return; }
    const list = cg.state.drawable.shapes; const has = list.some((s) => s.orig === key && !s.dest);
    pushShapes(has ? list.filter((s) => !(s.orig === key && !s.dest)) : [...list, { orig: key, brush: color }]);
  };
  for (const t of ['touchstart', 'mousedown']) $('board').addEventListener(t, tap, { capture: true, passive: false });

  // ---------------- Doska tahriri ----------------
  const PIECES = [['k', 'king', 'shoh'], ['q', 'queen', 'farzin'], ['r', 'rook', 'rux'], ['b', 'bishop', 'fil'], ['n', 'knight', 'ot'], ['p', 'pawn', 'piyoda']];
  const pals = { white: $('palW'), black: $('palB') };
  for (const color of ['white', 'black']) {
    for (const [, role, name] of PIECES) {
      const b = el('button'); b.type = 'button'; b.title = b.ariaLabel = `${color === 'white' ? 'Oq' : 'Qora'} ${name}`;
      const w = el('span', 'cg-wrap'); const p = document.createElement('piece'); p.className = `${role} ${color}`; w.append(p); b.append(w);
      b.onclick = () => pick(b, { role, color }); pals[color].append(b);
    }
    const b = el('button'); b.type = 'button'; b.innerHTML = icon(color === 'white' ? 'hand' : 'trash'); b.title = b.ariaLabel = color === 'white' ? 'Surish' : "O'chirgich"; b.onclick = () => pick(b, color === 'white' ? null : 'x'); pals[color].append(b);
    if (color === 'white') pals.hand = b;
  }
  const pick = (b, piece) => { edit.piece = piece; document.querySelectorAll('.pal button').forEach((x) => x.classList.toggle('on', x === b)); };
  const startEdit = (opt = {}) => {
    if (!isHost() || edit) return;
    const from = opt.fen || nodeNow().fen; const done = typeof opt.done === 'function' ? opt.done : null;
    setMarking(false); edit = { piece: null, turn: opt.turn || nodeNow().fen.split(' ')[1], done }; pick(pals.hand, null);
    document.querySelector('.center').classList.add('editing'); $('stTitle').textContent = 'Doska tahriri'; $('stPlace').textContent = ''; $('stPrevCh').classList.add('hidden'); $('stNextCh').classList.add('hidden');
    $('edTurn').value = edit.turn; $('edErr').textContent = ''; $('edHere').classList.toggle('hidden', cur().free || !!done); $('edFree').classList.toggle('hidden', !!done); $('edNew').textContent = done ? 'Tayyor' : 'Yangi bob qilish';
    cg.setAutoShapes([]);
    cg.set({ fen: from.split(' ')[0], lastMove: undefined, check: false, movable: { free: true, color: 'both', dests: new Map() }, draggable: { deleteOnDropOff: true }, drawable: { enabled: false } });
    document.querySelector('.center').scrollIntoView({ block: 'start' });
  };
  const leaveEdit = () => {
    edit = null; document.querySelector('.center').classList.remove('editing');
    cg.set({ movable: { free: false }, draggable: { deleteOnDropOff: false }, drawable: { enabled: true } }); refresh(); render();
  };
  const editFen = () => {
    const at = (s) => { const p = cg.state.pieces.get(s); return p ? p.color[0] + p.role : ''; }; let cas = '';
    if (at('e1') === 'wking') { if (at('h1') === 'wrook') cas += 'K'; if (at('a1') === 'wrook') cas += 'Q'; }
    if (at('e8') === 'bking') { if (at('h8') === 'brook') cas += 'k'; if (at('a8') === 'brook') cas += 'q'; }
    return `${cg.getFen()} ${$('edTurn').value} ${cas || '-'} - 0 1`;
  };
  const editError = (fen) => {
    const rows = fen.split(' ')[0].split('/'); const b = rows.join('');
    if (b.split('K').length > 2 || b.split('k').length > 2) return 'Har tomonda bittadan ortiq shoh bo\'lmaydi.';
    if (/[pP]/.test(rows[0] + rows[7])) return 'Piyoda birinchi va sakkizinchi qatorda turolmaydi.';
    if (!isFull(fen)) return '';
    try { const c = new Chess(fen.replace(/ ([wb]) \S+ /, (_, t) => ` ${t === 'w' ? 'b' : 'w'} - `)); if (c.inCheck()) return 'Navbati bo\'lmagan tomonning shohi shoh ostida turibdi. "Kim yuradi" ni almashtiring.'; } catch (_) { return 'Bu pozitsiya qoidaga to\'g\'ri kelmaydi.'; }
    return '';
  };
  const editDone = (go) => { const fen = editFen(); const e = editError(fen); $('edErr').textContent = e; if (e) return; const o = cg.state.orientation; leaveEdit(); go(fen, o); };
  $('edStart').onclick = () => { cg.set({ fen: START.split(' ')[0] }); $('edTurn').value = 'w'; };
  $('edClear').onclick = () => { cg.set({ fen: EMPTY }); $('edTurn').value = 'w'; };
  $('edFlip').onclick = () => cg.toggleOrientation();
  $('edCancel').onclick = () => leaveEdit();
  $('edNew').onclick = () => { const f = edit?.done; editDone((fen, orientation) => (f ? f(fen, orientation) : chapterForm(null, { fen, orientation }))); };
  $('edHere').onclick = () => editDone((fen) => { if (!cur().root.kids.length || confirm("Bu bobning yurishlari va javobi tozalanadi. Davom etasizmi?")) send({ t: 'position', fen }); });
  $('edFree').onclick = () => editDone((fen) => send({ t: 'fen', fen }));

  // ---------------- Oynalar ----------------
  const dlg = $('dlg');
  const open = (title, build) => {
    dlg.replaceChildren(); const h = el('div', 'dh'); const x = el('button', 'quiet sq'); x.innerHTML = icon('x'); x.ariaLabel = 'Yopish'; x.onclick = () => dlg.close(); h.append(el('h2', '', title), x);
    const b = el('div', 'db'); dlg.append(h, b); build(b); if (!dlg.open) dlg.showModal();
  };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const field = (box, label, input, value = '') => { const l = el('label', '', label); input.value = value; l.append(input); box.append(l); return input; };
  const btn = (text, fn, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

  // Yangi studiya yoki yangi bob: doskaning o'zidan. PGN kerak emas
  const newBoard = (fresh) => open(fresh ? 'Yangi studiya' : "Bob qo'shish", (b) => {
    const name = field(b, fresh ? 'Studiya nomi' : 'Bob nomi', Object.assign(el('input'), { maxLength: 80, placeholder: fresh ? 'Masalan: Otning kuchi' : 'Masalan: 1-misol' }));
    b.append(el('h3', '', 'Doska qanday boshlansin?'));
    const make = async (fen, orientation = 'white') => {
      const t = name.value.trim(); const ch = { title: fresh ? '1-bob' : t || `${st.chapters.length}-bob`, fen, orientation };
      if (!fresh) { send({ t: 'chadd', chapter: ch }); toast("Bob qo'shildi. Doskada yuring, yurishlar yozib boriladi."); return; }
      try { await api('/study', { method: 'POST', body: JSON.stringify({ title: t || 'Yangi studiya', source: 'file', chapters: [ch] }) }); toast('Studiya tayyor. Doskada yuring, yurishlar yozib boriladi.'); } catch (e) { toast(e.message); }
    };
    const pickEl = (t, sub, fen, fn) => { const x = el('button', 'nb'); x.type = 'button'; const w = el('span', 'cg-wrap mini'); x.append(w, el('b', '', t), el('span', 'small muted', sub)); x.onclick = () => { if (fresh && !sure()) return; dlg.close(); fn(); }; g.append(x); requestAnimationFrame(() => mini(w, fen)); };
    const g = el('div', 'nbs'); b.append(g); const now = nodeNow().fen;
    pickEl("Boshlang'ich holat", 'Hamma dona joyida', START, () => make(START));
    pickEl("Donalarni o'zim qo'yaman", "Bo'sh doskadan boshlanadi", EMPTY + ' w - - 0 1', () => startEdit({ fen: EMPTY, turn: 'w', done: make }));
    if (now !== START) pickEl('Hozirgi holat', 'Doskada turgan pozitsiya', now, () => make(now, cg.state.orientation));
    const row = el('div', 'row'); row.append(btn('PGN yoki FEN qo\'yish', () => chapterForm(null), 'quiet')); b.append(row);
  });
  // Kichik doska rasmi (tanlash tugmalarida)
  const mini = (w, fen) => { const q = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }; const bd = document.createElement('cg-board'); fen.split(' ')[0].split('/').forEach((row, y) => { let x = 0; for (const c of row) { if (/\d/.test(c)) { x += +c; continue; } const p = document.createElement('piece'); p.className = `${q[c.toLowerCase()]} ${c === c.toLowerCase() ? 'black' : 'white'}`; p.style.cssText = `left:${x * 12.5}%;top:${y * 12.5}%`; bd.append(p); x++; } }); w.append(bd); };

  // Kitob mavzulari: guruh qayerda, keyingi mavzuni ochish, "o'tildi" va uyga vazifa
  const openKitob = (start) => open('Kitob mavzulari', (b) => kitobPanel({ box: b, api, canOpen: true, live: !isPrep, toast, start: typeof start === 'string' ? start : null, onOpened: () => dlg.close() }));

  // Bob qo'shish yoki tahrirlash
  const chapterForm = (c, preset = {}) => open(c ? 'Bobni tahrirlash' : 'Yangi bob', (b) => {
    const title = field(b, 'Nomi', Object.assign(el('input'), { maxLength: 80, placeholder: 'Masalan: Rux qanday yuradi' }), c?.title);
    const group = field(b, "Bo'lim (ixtiyoriy)", Object.assign(el('input'), { maxLength: 60, placeholder: 'Masalan: Tushuntirish' }), c ? c.group : cur().free ? '' : cur().group);
    const note = field(b, "Asosiy fikr: doska ostida ko'rinadi", Object.assign(el('textarea'), { maxLength: 700, placeholder: 'Mavzuning mag\'zi, 1-2 gap' }), c?.note);
    const task = field(b, 'Topshiriq (ixtiyoriy)', Object.assign(el('input'), { maxLength: 200, placeholder: 'Masalan: Bir yurishda mot qiling' }), c?.task);
    const ans = field(b, "Javob: siz ko'rsatmaguningizcha o'quvchiga bormaydi", Object.assign(el('input'), { maxLength: 300, placeholder: 'Masalan: Qxf7# yoki e4, d5' }), c ? c.answer?.moves.length ? answerSan() : c.answer?.text || c.answer?.squares.join(', ') || '' : '');
    const vars = field(b, 'Variantlar (ixtiyoriy), vergul bilan', Object.assign(el('input'), { maxLength: 240, placeholder: 'Masalan: Mat, Pat, Yurish bor' }), c?.choices?.join(', '));
    let pgn;
    if (!c && !preset.fen) pgn = field(b, 'PGN yoki FEN (ixtiyoriy). Bo\'sh qolsa, hozirgi doskadagi holat olinadi', Object.assign(el('textarea'), { placeholder: '1. e4 e5 2. Nf3 ...' }));
    const flags = el('div', 'row'); const ck = (t, on) => { const l = el('label', 'ck'); const i = el('input'); i.type = 'checkbox'; i.checked = on; l.append(i, t); flags.append(l); return i; };
    const black = ck('Qora tomondan', (c || preset).orientation === 'black'); const coords = ck("Harf va raqamlar ko'rinsin", c ? c.coords : true); const solo = ck('Faqat bir tomon yuradi', !!c?.solo);
    b.append(flags); const err = el('p', 'small'); err.style.color = 'var(--red)'; b.append(err);
    const row = el('div', 'row');
    row.append(btn(c ? 'Saqlash' : "Bobni qo'shish", () => {
      try {
        const out = { title: title.value, group: group.value, note: note.value, task: task.value, orientation: black.checked ? 'black' : 'white', coords: coords.checked, solo: solo.checked };
        let fen = c ? c.root.fen : preset.fen || nodeNow().fen;
        const src = pgn?.value.trim();
        if (src) { const r = fromPgn(src); fen = r.fen; out.kids = r.kids; if (!out.title) out.title = r.title; }
        const text = ans.value.trim();
        out.choices = vars.value.split(',').map((s) => s.trim()).filter(Boolean);
        const same = text && c && (text === answerSanSafe(c) || text === c.answer?.text);
        out.answer = same ? c.answer : text && out.choices.length ? { text, keys: [text] } : readAnswer(text, fen, solo.checked);
        out.ask = same && !out.choices.length ? c.ask : '';
        if (c) send({ t: 'chedit', id: c.id, ...out }); else send({ t: 'chadd', chapter: { ...out, fen } });
        dlg.close();
      } catch (e) { err.textContent = e.message; }
    }, 'on'));
    if (c) {
      row.append(btn('Yuqoriga', () => send({ t: 'chorder', id: c.id, dir: -1 })), btn('Pastga', () => send({ t: 'chorder', id: c.id, dir: 1 })));
      row.append(btn("O'chirish", () => { if (confirm(`"${c.title}" bobi o'chirilsinmi?`)) { send({ t: 'chdel', id: c.id }); dlg.close(); } }, 'red'));
    }
    b.append(row);
  });
  const answerSanSafe = (c) => (c.answer?.moves.length ? answerSan() : null);
  // "e4, d5" kataklar, "Qxf7#" yoki "Rxe8 Qxe8 Qxe8#" yurishlar, qolgani oddiy matn
  const readAnswer = (text, fen, solo) => {
    if (!text) return null;
    const parts = text.replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,;]+/).filter(Boolean);
    const moves = []; let at = fen;
    for (const p of parts) {
      let m = null; try { const c = loadFen(Chess, at); m = c.move(p); at = c.fen(); if (solo) at = at.replace(/ [wb] /, (t) => (t === ' w ' ? ' b ' : ' w ')); } catch (_) { m = null; }
      if (!m) break; moves.push(m.from + m.to + (m.promotion || ''));
    }
    if (moves.length === parts.length && !/,/.test(text)) return { moves };
    if (parts.every((p) => /^[a-h][1-8]$/.test(p))) return { text, squares: parts };
    // Yurishga o'xshaydi, lekin yurib bo'lmaydi: jim o'tkazilsa, mashq noto'g'ri tekshirilardi
    const odd = parts.find((p) => /^([KQRBN][a-h1-8x]*[a-h][1-8]|[a-h]x[a-h][1-8]|[0O]-[0O](-[0O])?)(=?[QRBN])?[+#]?$/.test(p));
    if (odd && parts.length <= 6) throw new Error(`Javobdagi "${parts[moves.length] || odd}" yurishini bu pozitsiyada qilib bo'lmaydi. Navbat: ${at.split(' ')[1] === 'w' ? 'oq' : 'qora'} yuradi.`);
    return text.length <= 20 ? { text, keys: [text] } : { text };
  };
  // PGN yoki FEN -> bob
  const fromPgn = (src) => {
    if (/^\S+\/\S+\/\S+/.test(src)) return { fen: src, kids: [], title: '' };
    const { tree, headers } = parsePgn(Chess, src);
    const kids = (n) => n.children.map((k) => ({ uci: k.uci, san: k.san, comment: k.comment, kids: kids(k) }));
    const names = [headers.White, headers.Black].filter((x) => x && x !== '?'); return { fen: tree.root.fen, kids: kids(tree.root), title: names.join(' – ') || headers.Event || '' };
  };

  // ---------------- Studiyalar: kitob, saqlanganlar, fayl ----------------
  const api = async (path, opt = {}) => {
    const r = await fetch(`/api/class/${encodeURIComponent(code)}${path}`, { ...opt, headers: { 'X-Class-Key': hostKey, ...(opt.json ? { 'Content-Type': 'application/json' } : opt.body ? { 'Content-Type': 'text/plain' } : {}) }, ...(opt.json ? { body: JSON.stringify(opt.json) } : {}) });
    const j = await r.json().catch(() => ({})); if (!j.success) throw new Error(j.message || 'Ulanib bo\'lmadi. Qayta urinib ko\'ring.'); return j;
  };
  const MINE = 'livo_studiyalar'; // sayt bazasi yoqilguncha studiyalar shu brauzerda turadi
  const sure = () => !st.dirty || confirm("Hozirgi studiyada saqlanmagan o'zgarish bor. Yangisi ochilsinmi?");
  const openLibrary = () => open('Studiyalar', async (b) => {
    const list = el('div', '', 'Yuklanmoqda…'); b.append(list);
    try { lib = await api('/library'); } catch (e) { list.textContent = e.message; return; }
    list.replaceChildren(btn('Yangi studiya yaratish', () => newBoard(true), 'on'));
    const item = (t, sub, go, del) => { const r = el('div', 'lib'); const d = el('div'); d.append(el('b', '', t), el('span', 'small muted', sub)); r.append(d, btn('Ochish', go, 'on')); if (del) { const x = btn('', del, 'quiet sq'); x.innerHTML = icon('trash'); x.ariaLabel = `${t}: o'chirish`; r.append(x); } return r; };
    const done = async (f) => { try { await f(); dlg.close(); } catch (e) { toast(e.message); } };
    if (lib.books.length) { list.append(el('h3', '', 'LIVO kitoblari')); for (const x of lib.books) list.append(item(x.title, `${x.about}${x.about ? ' · ' : ''}${x.chapters} ta bob`, () => sure() && done(() => api('/library/open', { method: 'POST', json: { id: x.id } })))); }
    const local = store.get(MINE, []);
    if (lib.saved.length || local.length) list.append(el('h3', '', 'Mening studiyalarim'));
    for (const x of lib.saved) list.append(item(x.title, `${x.chapters} ta bob`, () => sure() && done(() => api('/library/open', { method: 'POST', json: { id: x.id } })), () => confirm(`"${x.title}" o'chirilsinmi?`) && api(`/library/${x.id}`, { method: 'DELETE' }).then(openLibrary, (e) => toast(e.message))));
    for (const x of local) list.append(item(x.title, `${x.chapters.length} ta bob · shu brauzerda`, () => sure() && done(() => api('/study', { method: 'POST', body: JSON.stringify({ ...x, source: 'file' }) })), () => { if (confirm(`"${x.title}" o'chirilsinmi?`)) { store.set(MINE, store.get(MINE, []).filter((y) => y.sid !== x.sid)); openLibrary(); } }));
    list.append(el('h3', '', 'Fayl')); const row = el('div', 'row'); const f = el('input'); f.type = 'file'; f.accept = '.livo,.json,.pgn,.txt'; f.className = 'hidden';
    f.onchange = () => f.files[0] && done(async () => importFile(await f.files[0].text(), f.files[0].name));
    row.append(btn('Fayldan ochish', () => f.click()), f); list.append(row, el('p', 'small muted', 'Studiya fayli yoki PGN. PGN ichidagi har partiya alohida bob bo\'ladi.'));
  });
  const importFile = async (text, name) => {
    if (!sure()) return;
    let data;
    if (/^\s*\{/.test(text)) data = text;
    else {
      const games = text.replace(/\r/g, '').split(/\n(?=\[Event )/).filter((g) => g.trim());
      const chapters = games.slice(0, 64).map((g, i) => { const r = fromPgn(g.trim()); return { title: r.title || `Partiya ${i + 1}`, fen: r.fen, kids: r.kids }; });
      data = JSON.stringify({ title: name.replace(/\.\w+$/, ''), chapters });
    }
    await api('/study', { method: 'POST', body: data }); toast('Studiya ochildi.');
  };
  const dump = async () => (await api('/study')).study;
  const saveLocal = async () => { const s = await dump(); const all = store.get(MINE, []).filter((x) => x.sid !== s.sid); return store.set(MINE, [s, ...all].slice(0, 30)); };
  const save = async () => {
    try {
      if (!lib) lib = await api('/library');
      if (lib.ready) { await api('/library/save', { method: 'POST', json: {} }); toast('Studiya saqlandi.'); return; }
      if (!(await saveLocal())) throw new Error("Brauzerda joy yetmadi. Studiyani faylga saqlab qo'ying.");
      send({ t: 'saved' }); toast('Studiya shu brauzerda saqlandi.');
    } catch (e) { toast(e.message); }
  };
  const download = (name, text, type) => { const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const fileName = (s) => (s || 'studiya').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
  // Server qayta yonsa, ustoz tomoni studiyani o'zi tiklaydi
  let backT; const BACK = 'livo_study_' + code;
  const backupSoon = () => { clearTimeout(backT); if (st.chapters.length < 2) return; backT = setTimeout(async () => { try { sessionStorage.setItem(BACK, JSON.stringify(await dump())); } catch (_) { /* keyingi safar */ } }, 2500); };
  const restore = async () => {
    if (!isHost() || st.chapters.length > 1) return;
    const raw = sessionStorage.getItem(BACK); if (!raw) return;
    try { await api('/study', { method: 'POST', body: raw }); } catch (_) { /* ustoz qo'lda ochadi */ }
  };

  $('stLib').onclick = openLibrary; $('stAdd').onclick = () => newBoard(false); $('stKitob').onclick = () => openKitob(); $('stDone').onclick = () => openKitob(st.topic); $('stSaveBtn').onclick = save;
  $('stEdit').onclick = () => { const t = prompt('Studiya nomi:', st.title); if (t?.trim()) send({ t: 'stname', title: t }); };

  // ---------------- Dvigatel (faqat ustozga ko'rinadi) ----------------
  const eng = { on: false, w: null, busy: false, want: null, fen: null, lines: [], depth: 0, name: '', fail: false, loading: null };
  const ENGINES = window.LIVO_ENGINES || [{ url: '/engine/sf19.js', name: 'Stockfish 19' }, { url: '/engine/sf18.js', name: 'Stockfish 18' }];
  const tryEngine = (c) => new Promise((res) => {
    let w; try { w = new Worker(c.url); } catch (_) { return res(null); }
    const end = (ok) => { clearTimeout(t); if (!ok) w.terminate(); res(ok ? w : null); }; const t = setTimeout(() => end(false), 60000);
    w.onerror = () => end(false); w.onmessage = (e) => { if (String(e.data).startsWith('readyok')) end(true); }; w.postMessage('uci'); w.postMessage('isready');
  });
  const engStart = () => (eng.loading = eng.loading || (async () => {
    for (const c of ENGINES) { const w = await tryEngine(c); if (!w) continue; eng.w = w; eng.name = c.name; w.onerror = null; w.onmessage = (e) => engLine(String(e.data)); w.postMessage('setoption name MultiPV value 3'); w.postMessage('setoption name Hash value 32'); return; }
    eng.fail = true;
  })());
  const engLine = (l) => {
    if (l.startsWith('bestmove')) { eng.busy = false; if (eng.want) engRun(); else drawEng(); return; }
    const i = eng.fen && parseInfo(l, eng.fen); if (!i || eng.want) return;
    eng.lines[i.k - 1] = i; eng.depth = i.depth; if (!eng.raf) eng.raf = requestAnimationFrame(() => { eng.raf = 0; drawEng(); });
  };
  const engRun = () => { eng.fen = eng.want; eng.want = null; eng.lines = []; eng.depth = 0; eng.busy = true; eng.w.postMessage('position fen ' + eng.fen); eng.w.postMessage('go depth 20'); };
  const engGo = () => {
    if (!eng.on) return;
    const fen = nodeNow().fen; eng.note = '';
    if (!isFull(fen)) eng.note = "Bu mashqda taxtada ikkala shoh yo'q, shuning uchun kompyuter baho bera olmaydi."; else if (loadFen(Chess, fen).isGameOver()) eng.note = "O'yin tugagan holat.";
    if (eng.note) { eng.want = null; eng.lines = []; eng.fen = null; if (eng.busy) eng.w.postMessage('stop'); drawEng(); return; }
    if (eng.fen === fen && !eng.want && (eng.busy || eng.lines.length)) return;
    eng.want = fen; eng.lines = []; drawEng(); if (!eng.w) return; if (eng.busy) eng.w.postMessage('stop'); else engRun();
  };
  const engToggle = async () => {
    eng.on = !eng.on; $('tEng').setAttribute('aria-checked', eng.on); $('evbar').classList.toggle('hidden', !eng.on); $('engBox').classList.toggle('hidden', !eng.on);
    if (!eng.on) { eng.want = null; if (eng.busy) eng.w.postMessage('stop'); autoShapes(); return; }
    engGo(); drawEng(); await engStart(); if (eng.on && eng.want && eng.w && !eng.busy) engRun(); else drawEng();
  };
  const sanLine = (fen, pv, n = 8) => { const c = loadFen(Chess, fen); const out = []; for (const u of pv.slice(0, n)) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch (_) { break; } } return out; };
  const drawEng = () => {
    const box = $('engBox'); if (!eng.on) return; box.replaceChildren();
    if (eng.note) { box.append(el('p', 'muted', eng.note)); $('evbar').firstElementChild.style.height = '50%'; autoShapes(); return; }
    if (eng.fail) { box.append(el('p', 'muted', "Kompyuter tahlili yuklanmadi. Sahifani yangilab ko'ring.")); return; }
    if (!eng.lines[0]) { box.append(el('p', 'muted', eng.w ? 'Hisoblayapti…' : 'Kompyuter tahlili yuklanmoqda…')); return; }
    const f = eng.fen;
    eng.lines.filter(Boolean).forEach((l) => { const s = sanLine(f, l.pv); const b = btn('', () => { if (nodeNow().fen === f) { const u = l.pv[0]; send({ t: 'move', from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } }, 'pvl'); b.title = `${s[0]} yurishini doskada qilish`; b.append(el('span', 'sc', fmtScore(l)), el('span', 'pv', s.join(' '))); box.append(b); });
    box.append(el('p', 'small muted', `${eng.name}, ${eng.depth} chuqurlik. Yurishni bossangiz, u doskada hammaga ko'rinadi.`));
    $('evbar').firstElementChild.style.height = winChance(eng.lines[0].cp) + '%'; $('evbar').classList.toggle('flip', cg.state.orientation === 'black');
    autoShapes();
  };
  const autoShapes = () => { if (isStaffView() && inWall()) return;
    if (edit) return;
    drawClear();
    const a = answerShapes(); const b = eng.on && eng.lines[0] && eng.fen === nodeNow()?.fen ? eng.lines[0].pv[0] : null;
    cg.setAutoShapes(b ? [...a, { orig: b.slice(0, 2), dest: b.slice(2, 4), brush: 'paleBlue' }] : a);
  };

  // ---------------- Debyutlar bazasi ----------------
  const pathFens = () => { const out = []; for (let x = nodeNow(); x; x = x.parent) out.unshift(x.fen); return out; };
  const drawOpening = () => {
    const box = $('opBox');
    if (openWant && isStaffView()) {
      const fen = nodeNow().fen; box.replaceChildren();
      const o = openingOf(pathFens()); if (o) { const h = el('p'); h.append(el('b', '', o.uz), el('span', 'small muted', ` ${o.code}${o.rest ? ' · ' + o.rest : ''}`)); box.append(h); }
      const list = nextOpenings(fen, (san) => { try { const c = loadFen(Chess, fen); c.move(san); return c.fen(); } catch (_) { return null; } }).filter((m) => m.name || m.count);
      for (const m of list.slice(0, 12)) {
        const b = btn('', () => { const c = loadFen(Chess, fen); const r = c.move(m.san); send({ t: 'move', from: r.from, to: r.to, promotion: r.promotion }); }, 'opr'); b.disabled = !isHost();
        b.append(el('b', '', m.san), el('span', 'nm', m.name ? (m.name.uz === o?.uz && m.name.rest ? m.name.rest : m.name.uz + (m.name.rest ? ': ' + m.name.rest : '')) : ''), el('span', 'ct', m.count ? `${m.count} davom` : '')); b.title = m.name?.full || m.san; box.append(b);
      }
      box.append(el('p', 'small muted', list.length ? "Davom: shu yurishdan keyin bazada nechta nomli variant bor." : "Bu holat debyutlar bazasida yo'q."));
    }
    const t = $('stOpen'); const o = openWant ? openingOf(pathFens()) : null; const show = o && nodeNow().parent && isFull(nodeNow().fen);
    t.classList.toggle('hidden', !show); if (show) { t.replaceChildren(el('b', '', o.uz), el('span', 'muted', `${o.code}${o.rest ? ' · ' + o.rest : ''}`)); }
  };
  const openToggle = async () => {
    openWant = !openWant; $('tOpen').setAttribute('aria-checked', openWant); $('opBox').classList.toggle('hidden', !openWant); store.set('livo_debyut', openWant);
    if (openWant) { $('opBox').textContent = 'Yuklanmoqda…'; try { await loadOpenings(); } catch (_) { $('opBox').textContent = "Baza yuklanmadi. Internetni tekshirib, qayta yoqing."; return; } }
    drawOpening();
  };

  $('tEng').onclick = engToggle; $('tOpen').onclick = openToggle; $('tEdit').onclick = () => startEdit();
  $('tBoard').onclick = () => window.open(`/board/#fen=${encodeURIComponent(nodeNow().fen)}`, '_blank');
  $('tAll').onclick = () => send({ t: 'wstart', chapter: true });
  $('tQuiz').onclick = () => send({ t: 'wstart', chapter: true, quiz: true });
  // Ko'rib bo'lingach, keyingi mashqli bobni darrov hammaga berish
  const nextTask = () => { const i = st?.chapters.findIndex((y) => y.id === cur().id); return i >= 0 ? st.chapters.slice(i + 1).find((y) => y.task) : null; };
  const quizNext = () => { const c = nextTask(); if (!c) return; send({ t: 'goto', ch: c.id }); send({ t: 'wstart', chapter: true, quiz: true }); };
  $('tPgn').onclick = () => chapterForm(null);
  $('tCopy').onclick = async () => { try { await navigator.clipboard.writeText(nodeNow().fen); toast('FEN nusxalandi.'); } catch (_) { prompt('FEN:', nodeNow().fen); } };
  $('tPgnOut').onclick = () => {
    try { const t = createTree(Chess, cur().root.fen); const walk = (n, p) => { for (const k of n.kids) { const x = t.play(p, k.san); x.comment = k.comment || ''; walk(k, x); } }; walk(cur().root, t.root); download(fileName(cur().title) + '.pgn', toPgn(t, { Event: cur().title }), 'text/plain'); } catch (_) { toast("Bu bobni PGN qilib bo'lmaydi: taxtada shoh yo'q. Studiya fayli sifatida saqlang."); }
  };
  $('tFile').onclick = async () => { try { const s = await dump(); if (!s.chapters.length) return toast("Avval bob qo'shing."); download(fileName(s.title) + '.livo', JSON.stringify(s), 'application/json'); send({ t: 'saved' }); } catch (e) { toast(e.message); } };

  // ---------------- Ranglar oynasi ----------------
  const openLook = () => open("Ko'rinish", (b) => {
    const group = (title, key, def, list, bg) => { b.append(el('h3', '', title)); const g = el('div', 'swatches'); for (const x of list) { const s = el('button'); s.type = 'button'; const i = el('i'); i.style.background = bg(x); s.append(i, x[1]); s.setAttribute('aria-pressed', store.get(key, def) === x[0]); s.onclick = () => { store.set(key, x[0]); paint(); g.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', y === s)); }; g.append(s); } b.append(g); };
    group('Sahifa rangi', 'livo_mavzu', 'yashil', THEMES, (x) => `linear-gradient(90deg, ${x[2]} 0 68%, ${x[3]} 0)`);
    group('Doska rangi', 'livo_board', 'green', BOARDS, (x) => `conic-gradient(${x[3]} 0 25%, ${x[2]} 0 50%, ${x[3]} 0 75%, ${x[2]} 0) 0 0 / 22px 22px`);
    b.append(el('p', 'small muted', 'Tanlov faqat shu qurilmada saqlanadi.'));
  });
  $('bLook').onclick = openLook;

  // ---------------- Panellar va telefon ----------------
  const showPanel = (p) => { panel = p; document.querySelectorAll('.ptabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.p === p)); document.querySelectorAll('.pn').forEach((x) => x.classList.toggle('on', x.dataset.p === p)); };
  document.querySelectorAll('.ptabs button').forEach((b) => { b.onclick = () => showPanel(b.dataset.p); });
  const mq = matchMedia('(max-width: 900px)');
  const place = () => { const n = $('stPane'); if (mq.matches) $('pnChaps').append(n); else { $('stLeft').append(n); if (panel === 'mavzu') showPanel('yurish'); } $('tabChaps').classList.toggle('hidden', !mq.matches || !isStaffView()); };
  mq.addEventListener('change', place);
  $('stNav').querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => nav(b.dataset.d); });
  const step = (d) => { const c = st.chapters[st.chapters.findIndex((y) => y.id === cur().id) + d]; if (c) send({ t: 'goto', ch: c.id }); };
  $('stPrevCh').onclick = () => step(-1); $('stNextCh').onclick = () => step(1);
  $('stBack').onclick = () => { viewId = null; refresh(); render(); };

  // Kirgandan keyin: rolga qarab nimalar ko'rinadi
  const onRole = ({ prep }) => {
    const staff = isStaffView(); $('stLeft').classList.toggle('hidden', !staff); $('tabTools').classList.toggle('hidden', !isHost()); place();
    $('tAllBox').classList.toggle('hidden', prep); isPrep = prep;
    showPanel(mq.matches ? (staff ? 'mavzu' : 'sinf') : prep || staff ? 'yurish' : 'sinf');
    if (prep) $('tabClass').classList.add('hidden');
    if (isHost()) { restore(); if (store.get('livo_debyut', false) && !openWant) openToggle(); }
  };

  const marksChanged = () => { drawClear(); const m = $('stMarks'); if (m) m.textContent = (cur().shown ? '' : "Hozir faqat sizga ko'rinadi. ") + marksOk(); };

  return { nextTask, quizNext, marksChanged, onStudy, onBoard, onRole, view, autoShapes, shapesChanged, editing: () => !!edit, set onShapes(f) { onShapes = f; }, get study() { return st; } };
}
