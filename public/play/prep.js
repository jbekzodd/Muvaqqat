// LIVO «Musobaqa repertuari» (Max): raqibni o'rganish, tayyor variant, xatolar va egizak bot.
// Ochiq ma'lumot: Lichess va Chess.com'ning ochiq API'lari. Hammasi o'yinchining telefonida hisoblanadi.
import * as C from './prep-core.js?v=1';

const MAX_GAMES = 200;
const STEP = 10;          // bir bosishda nechta partiya xatolarga tekshiriladi
const STORE = 'prep2';

// ---------------- Dvigatel (brauzerda) ----------------
const makeEngine = () => {
  let w = null; let ready = null; let on = null; let q = Promise.resolve();
  const boot = (url) => new Promise((resolve, reject) => {
    let k; try { k = new Worker(url); } catch (e) { reject(e); return; }
    const t = setTimeout(() => { k.terminate(); reject(new Error('Dvigatel yuklanmadi')); }, 45000);
    k.onerror = () => { clearTimeout(t); k.terminate(); reject(new Error('Dvigatel yuklanmadi')); };
    k.onmessage = (e) => { if (String(e.data).startsWith('readyok')) { clearTimeout(t); k.onmessage = (m) => on?.(String(m.data)); w = k; resolve(); } };
    k.postMessage('uci'); k.postMessage('setoption name Hash value 16'); k.postMessage('isready');
  });
  const start = () => (ready = ready || boot('/engine/sf19.js').catch(() => boot('/engine/sf18.js')).catch((e) => { ready = null; throw e; }));
  // Natija: { cp, mate (navbatdagi tomon uchun), best, cands: [{uci, cp}] }
  const go = (fen, { movetime = 60, depth = 12, multi = 1, elo = 0 } = {}) => {
    const run = q.then(start).then(() => new Promise((resolve) => {
      const lines = new Map();
      const t = setTimeout(() => w.postMessage('stop'), movetime + 4000);
      on = (s) => {
        if (s.startsWith('info ') && s.includes(' pv ')) {
          const m = / score (cp|mate) (-?\d+)/.exec(s); if (!m) return;
          const k = Number(/ multipv (\d+)/.exec(s)?.[1] || 1); const v = Number(m[2]);
          lines.set(k, { uci: s.split(' pv ')[1].split(' ')[0], cp: m[1] === 'cp' ? v : v > 0 ? 10000 - v : -10000 - v, mate: m[1] === 'mate' ? v : null });
        } else if (s.startsWith('bestmove')) {
          clearTimeout(t); on = null;
          const b = s.split(' ')[1]; const cands = [...lines.values()].sort((a, c) => c.cp - a.cp); const top = lines.get(1);
          resolve({ cp: top?.cp ?? null, mate: top?.mate ?? null, best: b && b !== '(none)' ? b : null, cands });
        }
      };
      w.postMessage(`setoption name MultiPV value ${multi}`);
      w.postMessage(`setoption name UCI_LimitStrength value ${elo ? 'true' : 'false'}`);
      if (elo) w.postMessage(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, elo))}`);
      w.postMessage('position fen ' + fen);
      w.postMessage(`go depth ${depth} movetime ${movetime}`);
    }));
    q = run.catch(() => {});
    return run;
  };
  return { go, start };
};

// ---------------- Partiyalarni yuklash ----------------
const lichessGames = async (name, tick) => {
  const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?max=${MAX_GAMES}&opening=true&moves=true&evals=true&finished=true&perfType=bullet,blitz,rapid,classical,correspondence`, { headers: { Accept: 'application/x-ndjson' } });
  if (r.status === 404) throw new Error(`Lichess'da "${name}" topilmadi`);
  if (r.status === 429) throw new Error("Lichess ko'p so'rov bo'lgani uchun to'xtatdi. Bir daqiqadan keyin qayta bosing");
  if (!r.ok) throw new Error(`Lichess javob bermadi (kod ${r.status})`);
  const out = []; let buf = ''; const dec = new TextDecoder();
  const eat = (l) => { if (!l.trim()) return; try { const g = C.fromLichess(JSON.parse(l), name); if (g) out.push(g); } catch (_) { /* buzuq qator */ } };
  const rd = r.body.getReader();
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(eat); tick(out.length);
  }
  eat(buf);
  return out;
};
const chesscomGames = async (name, tick) => {
  const get = async (u) => { const r = await fetch(u); if (r.status === 404) return null; if (!r.ok) throw new Error(`Chess.com javob bermadi (kod ${r.status})`); return r.json(); };
  const ar = await get(`https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/archives`);
  if (!ar) throw new Error(`Chess.com'da "${name}" topilmadi`);
  const out = [];
  for (const u of (ar.archives || []).slice(-6).reverse()) {
    for (const g of ((await get(String(u).replace(/^http:/, 'https:')))?.games || []).reverse()) { if (out.length >= MAX_GAMES) break; const x = C.fromChesscom(g, name); if (x) out.push(x); }
    tick(out.length); if (out.length >= MAX_GAMES) break;
  }
  return out;
};
const fidePlayer = async (id) => {
  const r = await fetch(`https://lichess.org/api/fide/player/${id}`, { headers: { Accept: 'application/json' } });
  if (r.status === 404) throw new Error(`FIDE'da ${id} raqamli o'yinchi topilmadi`);
  if (!r.ok) throw new Error(`FIDE ma'lumoti olinmadi (kod ${r.status})`);
  return r.json();
};
// Bitta odamning 1-3 hisobi. Bittasi ishlamasa qolganlari bilan davom etadi.
const loadPerson = async (acc, tick, warn) => {
  const jobs = []; let n = { l: 0, c: 0 }; const t = (k) => (v) => { n = { ...n, [k]: v }; tick(n.l + n.c); };
  if (acc.lichess) jobs.push(lichessGames(acc.lichess, t('l')));
  if (acc.chesscom) jobs.push(chesscomGames(acc.chesscom, t('c')));
  const fideJob = acc.fide ? fidePlayer(acc.fide).catch((e) => { warn(e.message); return null; }) : null;
  const res = await Promise.allSettled(jobs); const games = [];
  const order = [acc.lichess, acc.chesscom].filter(Boolean); // topilgan birinchi hisob nomi
  const found = order.find((_, i) => res[i].status === 'fulfilled' && res[i].value.length);
  for (const r of res) if (r.status === 'fulfilled') games.push(...r.value); else warn(/fetch|network|load/i.test(r.reason.message) ? "Internet yoki saytga ulanishda uzilish bo'ldi" : r.reason.message);
  return { name: found, games: games.sort((a, b) => b.at - a.at), fide: await fideJob };
};

// ---------------- Xulosa va maslahat ----------------
const ecoStyle = (eco) => { const c = (eco || '')[0]; return c === 'C' ? 'open' : c === 'B' ? 'semi' : c ? 'closed' : null; };
const byOpening = (games, white) => { const m = new Map(); for (const g of games) if (g.white === white) { const v = m.get(g.op) || { n: 0, w: 0, d: 0, l: 0 }; v.n++; v[g.res]++; m.set(g.op, v); } return [...m.entries()].map(([op, v]) => ({ op, ...v })).sort((a, b) => b.n - a.n); };
const adviceOf = (o, mine) => {
  const tips = []; const st = { open: 0, semi: 0, closed: 0 };
  for (const g of o.games) { const k = ecoStyle(g.eco); if (k) st[k]++; }
  const tot = st.open + st.semi + st.closed || 1; const p = (x) => Math.round(x / tot * 100);
  if (o.games.length >= 10) tips.push(p(st.open) >= 50 ? `Raqib asosan ochiq o'yinlarni o'ynaydi (${p(st.open)}%). Yopiqroq pozitsiyani tanlang: d4, c4 yoki London tizimi.` : p(st.closed) >= 50 ? `Raqib ko'proq yopiq debyutlarni o'ynaydi (${p(st.closed)}%). Ochiq, taktik o'yinni tanlang: markazni tez oching.` : p(st.semi) >= 50 ? `Raqib ko'proq yarim ochiq debyutlarni o'ynaydi (${p(st.semi)}%), ya'ni e4 ga e5 dan boshqa javoblar. Tayyor variantni shularga qarab o'rganing.` : "Raqib har xil debyutlarni teng o'ynaydi. O'zingizga qulay debyutni tanlang.");
  const weak = (l) => l.filter((v) => v.n >= 3).sort((a, b) => C.pct(a) - C.pct(b))[0];
  const wB = weak(o.asB); if (wB && C.pct(wB) < 50) tips.push(`Oq bilan: raqib qora bilan "${wB.op}"da yomon o'ynaydi (natijasi ${C.pct(wB)}%). Shu debyutga olib boring.`);
  const wW = weak(o.asW); if (wW && C.pct(wW) < 50) tips.push(`Qora bilan: raqib oq bilan "${wW.op}"da qiynaladi (${C.pct(wW)}%). Shunga qarshi variantni tayyorlang.`);
  if (mine?.games.length) for (const [my, op, label] of [[mine.asW, o.asB, 'Oq bilan'], [mine.asB, o.asW, 'Qora bilan']]) {
    const best = my.filter((v) => v.n >= 3).map((v) => ({ op: v.op, d: C.pct(v) - C.pct(op.find((x) => x.op === v.op) || { n: 0, w: 0, d: 0 }), has: op.some((x) => x.op === v.op && x.n >= 2) })).filter((x) => x.has && x.d > 0).sort((a, b) => b.d - a.d)[0];
    if (best) tips.push(`${label}: "${best.op}"ni ikkalangiz ham o'ynaysiz, sizning natijangiz ${best.d}% yuqori. Shuni o'ynang.`);
  }
  const loss = o.games.filter((g) => g.res === 'l').map((g) => Math.ceil(g.moves.length / 2)).sort((a, b) => a - b);
  if (loss.length >= 5) tips.push(`Yutqazgan partiyalari odatda ${loss[Math.floor(loss.length / 2)]}-yurish atrofida tugaydi.`);
  return { tips, st, tot };
};

const CSS = `
.pv-in{display:grid;gap:8px}.pv-in label{display:grid;grid-template-columns:92px 1fr;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--muted)}
.pv-in input{min-width:0;width:100%;min-height:44px;padding:0 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface-2);color:var(--text);font-size:16px;font-weight:600;font-family:inherit}.pv-in input::placeholder{color:var(--muted);opacity:.7}.pv-in input:focus{outline:2px solid var(--lime);outline-offset:0}.pv-more{font-size:13px;font-weight:800;color:var(--lime);padding:10px 0}
.pv-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin:10px 0}.pv-bar i{display:block;height:100%;background:var(--accent);transition:width .3s}
.pv-warn{font-size:13px;color:var(--gold);margin:8px 0}
.pv-board{width:100%;max-width:400px;aspect-ratio:1;margin:0 auto;position:relative}.pv-board>div{position:absolute;inset:0}
.pv-ctl{display:flex;gap:8px;justify-content:center;margin:10px 0}.pv-ctl .btn{flex:1;max-width:96px;min-height:44px;font-size:18px}
.pv-line{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0}.pv-line button{padding:8px 9px;border-radius:9px;font-weight:700;font-size:14px;color:var(--muted);background:var(--surface-2)}.pv-line button.me{color:var(--lime)}.pv-line button.on{outline:2px solid var(--lime);color:var(--text)}
.pv-say{font-size:14px;line-height:1.45;min-height:42px;text-align:center}
.pv-next{display:grid;gap:4px}.pv-next button{display:grid;grid-template-columns:64px 1fr auto;gap:10px;align-items:center;text-align:left;padding:10px 4px;border-bottom:1px solid var(--line);font-size:14px;min-height:44px}.pv-next small{color:var(--muted)}
.pv-m{display:grid;grid-template-columns:132px 1fr;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}.pv-m:last-child{border:0}.pv-m .mb{width:132px;height:132px;position:relative}.pv-m b{font-size:17px}.pv-m p{margin:3px 0;font-size:13.5px;color:var(--muted)}.pv-m a{color:var(--lime);font-weight:700;font-size:13px}
.pv-num{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center}.pv-num b{display:block;font-size:22px}.pv-num small{color:var(--muted);font-size:12px}
.pv-rep{display:block;width:100%;text-align:left}`;

export const initPrep = ({ $, Chess, Chessground, esc, toast, haptic, store, segPick, destsOf }) => {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const engine = makeEngine(); const root = $('prepRoot');
  let S = null; let job = 0; let names = null; let tab = 'sum';
  const saved = store.get(STORE, {}); const v = (who, k) => esc(saved[who]?.[k] || '');
  const fields = (who) => `<div class="pv-in">
    <label>Lichess<input id="pv-${who}-lichess" maxlength="60" placeholder="nik yoki havola" autocapitalize="off" autocomplete="off" spellcheck="false" value="${v(who, 'lichess')}"></label>
    <label>Chess.com<input id="pv-${who}-chesscom" maxlength="60" placeholder="nik yoki havola" autocapitalize="off" autocomplete="off" spellcheck="false" value="${v(who, 'chesscom')}"></label>
    <label>FIDE ID<input id="pv-${who}-fide" maxlength="12" inputmode="numeric" placeholder="ixtiyoriy" autocomplete="off" value="${v(who, 'fide')}"></label></div>`;
  root.innerHTML = `<div class="label">Raqib</div><div class="card">${fields('opp')}<p class="muted" style="margin:8px 0 0;font-size:13px">Bittasi ham yetadi. Ikkitasini yozsangiz, partiyalari qo'shib o'rganiladi.</p></div>
    <button class="pv-more" id="pvMeBtn">＋ O'zimning hisoblarim</button><div class="card" id="pvMe" hidden>${fields('me')}</div>
    <button class="btn green block" id="pvGo" style="margin-top:10px;min-height:48px">Raqibni tahlil qilish</button><div id="pvOut"></div>`;
  if (saved.me?.lichess || saved.me?.chesscom) $('pvMe').hidden = false;
  $('pvMeBtn').onclick = () => { $('pvMe').hidden = !$('pvMe').hidden; };
  const read = (who) => {
    const a = {}; for (const k of ['lichess', 'chesscom']) { const n = C.cleanNick($(`pv-${who}-${k}`).value); if (n && !C.nameOk(n)) throw new Error(`"${n}": nik noto'g'ri yozilgan`); if (n) a[k] = n; }
    const f = $(`pv-${who}-fide`).value.replace(/\D/g, ''); if (f) a.fide = f; return a;
  };
  const out = () => $('pvOut');
  const pack = (p) => ({ ...p, asW: byOpening(p.games, true), asB: byOpening(p.games, false) });

  $('pvGo').onclick = async () => {
    let opp, me; try { opp = read('opp'); me = read('me'); } catch (e) { toast(e.message); return; }
    if (!opp.lichess && !opp.chesscom && !opp.fide) { toast('Raqibning kamida bitta hisobini yozing'); return; }
    store.set(STORE, { opp, me }); const id = ++job; const warns = []; const btn = $('pvGo'); btn.disabled = true;
    out().innerHTML = '<div class="card" style="margin-top:12px"><b id="pvLoad">Partiyalar yuklanmoqda…</b><div class="pv-bar"><i id="pvLoadBar" style="width:6%"></i></div></div>';
    const tick = (n) => { if (id !== job || !$('pvLoad')) return; $('pvLoad').textContent = `Raqibning ${n} ta partiyasi yuklandi…`; $('pvLoadBar').style.width = Math.min(92, 6 + n / 2) + '%'; };
    try {
      names = names || await fetch('/board/openings.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      const o = await loadPerson(opp, tick, (m) => warns.push(m));
      const mine = me.lichess || me.chesscom ? await loadPerson(me, () => {}, (m) => warns.push(`O'zingiz: ${m}`)) : null;
      if (id !== job) return;
      const build = async (p) => { const book = C.newBook(); for (let i = 0; i < p.games.length; i++) { C.addGame(book, p.games[i], Chess, names); if (i % 20 === 19) await new Promise((r) => setTimeout(r)); } return pack({ ...p, book }); };
      if (!o.games.length && !o.fide) throw new Error(warns[0] || "Raqibning partiyalari topilmadi");
      S = { opp: await build(o), mine: mine?.games.length ? await build(mine) : null, warns, mist: [], done: 0, name: o.fide?.name || o.name || 'Raqib', plans: {}, elo: C.ratingOf(o.games, o.fide) };
      tab = 'sum'; paint(); haptic('success');
    } catch (e) { if (id === job) out().innerHTML = `<div class="card" style="margin-top:12px">${esc(e.message)}</div>`; } finally { btn.disabled = false; }
  };

  const paint = () => {
    stopTwin();
    const has = S.opp.games.length;
    out().innerHTML = `${S.warns.map((w) => `<p class="pv-warn">⚠️ ${esc(w)}</p>`).join('')}
      ${has ? '' : `<div class="card" style="margin-top:12px"><b>${esc(S.opp.fide?.title || '')} ${esc(S.opp.fide?.name || '')}</b><p class="muted">FIDE reytingi: ${S.opp.fide?.standard || '—'}, rapid ${S.opp.fide?.rapid || '—'}, blits ${S.opp.fide?.blitz || '—'}.</p><p class="muted">FIDE partiyalarni bermaydi. Debyutlari va xatolari uchun Lichess yoki Chess.com nikini ham yozing. Egizak bot shu reyting kuchida o'ynaydi.</p></div>`}
      <div class="seg" id="pvTabs" style="margin-top:14px">${(has ? [['sum', 'Xulosa'], ['deb', 'Debyutlar'], ['err', 'Xatolari'], ['twin', 'Egizak bot']] : [['twin', 'Egizak bot']]).map(([k, t]) => `<button data-v="${k}">${t}</button>`).join('')}</div><div id="pvBody"></div>`;
    if (!has) tab = 'twin';
    const open = (t) => { tab = t; stopTwin(); out().querySelectorAll('#pvTabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === t)); ({ sum: paintSum, deb: paintDeb, err: paintErr, twin: paintTwin })[t](); };
    segPick(out(), '#pvTabs', open); open(tab);
  };
  const body = () => $('pvBody');

  // ----- Xulosa -----
  const paintSum = () => {
    const o = S.opp; const { tips, st, tot } = adviceOf(o, S.mine); const all = { n: o.games.length, w: 0, d: 0, l: 0 }; for (const g of o.games) all[g.res]++;
    const f = o.fide; const p = (x) => Math.round(x / tot * 100);
    body().innerHTML = `<div class="card"><div class="pv-num"><div><b>${o.games.length}</b><small>partiya</small></div><div><b>${S.elo || '—'}</b><small>o'rtacha reyting</small></div><div><b>${C.pct(all)}%</b><small>natijasi</small></div></div>
      ${f ? `<p class="muted" style="margin:10px 0 0">FIDE: ${esc(f.title ? f.title + ' ' : '')}${esc(f.name)}, ${f.standard || '—'}</p>` : ''}
      <p class="muted" style="margin:10px 0 0">Ochiq ${p(st.open)}% · Yarim ochiq ${p(st.semi)}% · Yopiq ${p(st.closed)}%</p></div>
      <div class="label">Qanday yutish mumkin</div><div class="card">${tips.map((t) => `<p style="margin:0 0 10px;font-size:14.5px;line-height:1.45">• ${esc(t)}</p>`).join('') || "Xulosa uchun partiyalar kam."}</div>
      <button class="btn green block" id="pvPlanGo" style="margin-top:12px;min-height:48px">Tayyor variantni doskada ko'rish</button>`;
    $('pvPlanGo').onclick = () => out().querySelector('#pvTabs [data-v="deb"]').click();
  };

  // ----- Debyutlar: tayyor variant va raqib daraxti doskada -----
  let side = 'w'; // men qaysi rangdaman
  const rows = (list) => list.slice(0, 8).map((x) => { const s = C.pct(x); return `<div class="rep"><b>${esc(x.op)}</b><small>${x.n} partiya</small><span class="sc" style="color:${s >= 55 ? '#22c55e' : s <= 45 ? '#ef4444' : 'var(--muted)'}">${s}%</span><div class="wdl"><i style="width:${x.w / x.n * 100}%"></i><i style="width:${x.d / x.n * 100}%"></i><i style="width:${x.l / x.n * 100}%"></i></div></div>`; }).join('') || '<div class="muted">Bu rang bilan partiyalar yo\'q</div>';
  const paintDeb = async () => {
    const oppWhite = side === 'b'; const id = job;
    body().innerHTML = `<div class="seg" id="pvSide"><button data-v="w">Men oq</button><button data-v="b">Men qora</button></div>
      <div class="label">Tayyor variant</div><div class="card"><div class="pv-board"><div id="pvCg"></div></div><div class="pv-ctl"><button class="btn" id="pvPrev" aria-label="Oldingi yurish">‹</button><button class="btn" id="pvNext" aria-label="Keyingi yurish">›</button></div>
      <p class="pv-say" id="pvSay">Variant tayyorlanmoqda, har yurish dvigatelda tekshirilyapti…</p><div class="pv-line" id="pvLine"></div></div>
      <div class="label">Shu pozitsiyada raqibning partiyalari</div><div class="card pv-next" id="pvNextMoves"></div>
      <div class="label">Raqib ${oppWhite ? 'oq' : 'qora'} bilan nima o'ynaydi</div><div class="card">${rows(oppWhite ? S.opp.asW : S.opp.asB)}</div><p class="safe">Foiz: raqibning shu debyutdagi natijasi. Qizil: u yomon o'ynaydigan debyut.</p>`;
    body().querySelectorAll('#pvSide button').forEach((b) => b.classList.toggle('on', b.dataset.v === side));
    segPick(body(), '#pvSide', (x) => { side = x; paintDeb(); });
    const cg = Chessground($('pvCg'), { orientation: side === 'w' ? 'white' : 'black', coordinates: true, animation: { duration: 180 }, movable: { free: false, color: undefined }, drawable: { enabled: false } });
    const bk = oppWhite ? S.opp.book.w : S.opp.book.b; let line = []; let at = 0; let free = null;
    const posAt = (k) => { const c = new Chess(); (free || line.map((m) => m.san)).slice(0, k).forEach((s) => c.move(s)); return c; };
    const draw = () => {
      const c = posAt(at); const h = c.history({ verbose: true }).pop(); const cur = !free && at ? line[at - 1] : null; const nx = !free ? line[at] : null;
      cg.set({ fen: c.fen(), turnColor: c.turn() === 'w' ? 'white' : 'black', lastMove: h ? [h.from, h.to] : undefined, check: c.inCheck() });
      cg.setAutoShapes(nx ? [{ orig: nx.uci.slice(0, 2), dest: nx.uci.slice(2, 4), brush: nx.by === 'me' ? 'green' : 'blue' }] : []);
      const say = cur ? cur.by === 'opp' ? `Raqib shunday yuradi: ${cur.n} partiyada, ${cur.share}% hollarda.` : cur.engine ? "Raqib partiyalarida uchramagan. Dvigatel shu yurishni tavsiya qiladi." : `Siz shunday yuring: raqibning shu yerdagi natijasi ${cur.oppScore}% (${cur.n} partiya).${cur.mineN >= 2 ? " O'zingiz ham o'ynagansiz." : ''}` : free ? "Raqibning partiyalaridagi yurishlarni bosib ko'ryapsiz." : line.length ? "› tugmasini bosing: yashil strelka siz uchun, ko'k raqib uchun." : "Bu rangda partiyalar kam, variant chiqmadi. Pastdagi yurishlarni bosib ko'ring.";
      const last = !free && at === line.length && cur?.cp != null ? ` Baho sizga ${cur.cp >= 0 ? '+' : ''}${(Math.max(-1500, Math.min(1500, cur.cp)) / 100).toFixed(1)}.` : '';
      $('pvSay').textContent = say + last;
      $('pvLine').innerHTML = (free || line.map((m) => m.san)).map((s, i) => `<button data-i="${i + 1}" class="${(!free && line[i].by === 'me') ? 'me ' : ''}${i + 1 === at ? 'on' : ''}">${i % 2 ? '' : `${i / 2 + 1}. `}${esc(s)}</button>`).join('') + (free ? '<button data-i="reset" class="me">↺ Tayyor variantga qaytish</button>' : '');
      $('pvLine').querySelectorAll('button').forEach((b) => { b.onclick = () => { if (b.dataset.i === 'reset') { free = null; at = 0; } else at = Number(b.dataset.i); draw(); }; });
      const list = C.movesAt(bk, c.fen()); const tot = list.reduce((a, x) => a + x.n, 0); const oppTurn = (c.turn() === 'w') === oppWhite;
      $('pvNextMoves').innerHTML = list.slice(0, 6).map((x) => `<button data-s="${esc(x.san)}"><b>${esc(x.san)}</b><small>${oppTurn ? 'raqib' : 'unga qarshi'} · ${x.n} marta (${Math.round(x.n / tot * 100)}%)</small><span class="sc" style="color:${C.pct(x) <= 45 ? '#22c55e' : C.pct(x) >= 55 ? '#ef4444' : 'var(--muted)'}">raqib ${C.pct(x)}%</span></button>`).join('') || '<span class="muted">Bu yergacha yetgan partiyasi yo\'q</span>';
      $('pvNextMoves').querySelectorAll('button').forEach((b) => { b.onclick = () => { free = [...(free || line.map((m) => m.san)).slice(0, at), b.dataset.s]; at++; haptic('move'); draw(); }; });
    };
    const len = () => (free || line).length;
    $('pvPrev').onclick = () => { if (at) { at--; draw(); } }; $('pvNext').onclick = () => { if (at < len()) { at++; haptic('move'); draw(); } };
    const key = side;
    if (!S.plans[key]) {
      const evalPos = (fen) => engine.go(fen, { movetime: 250, depth: 14 });
      const args = { opp: S.opp.book, mine: S.mine?.book, oppWhite, Chess };
      S.plans[key] = await C.buildPlan({ ...args, evalPos }).catch(() => C.buildPlan(args)); // dvigatel yuklanmasa ham variant chiqadi
    }
    if (id !== job || tab !== 'deb' || side !== key) return;
    line = S.plans[key]; draw(); requestAnimationFrame(() => cg.redrawAll());
  };

  // ----- Xatolar: har partiya dvigatelda tekshiriladi (sayt tahlili bor bo'lsa — tayyori olinadi) -----
  let running = false; let filter = 'all'; let shown = 12;
  const PH = { open: 'Debyutda', mid: "O'rta o'yinda", end: 'Endshpilda' };
  const paintErr = () => {
    const s = C.summarizeMistakes(S.mist, S.done); const left = S.opp.games.length - S.done;
    const list = (filter === 'rep' ? s.repeated : S.mist.filter((m) => filter === 'all' || m.phase === filter)).slice().sort((a, b) => (b.times || 0) - (a.times || 0) || b.loss - a.loss);
    body().innerHTML = `<div class="card"><div class="pv-num"><div><b>${S.done}</b><small>partiya tekshirildi</small></div><div><b>${s.total}</b><small>xato</small></div><div><b>${s.blunders}</b><small>qo'pol xato</small></div></div>
      ${s.total ? `<p style="margin:12px 0 0;font-size:14.5px">Eng ko'p xatosi: <b>${PH[Object.entries(s.phase).sort((a, b) => b[1] - a[1])[0][0]].toLowerCase()}</b>. Debyut ${s.phase.open}, o'rta o'yin ${s.phase.mid}, endshpil ${s.phase.end}.</p>` : ''}
      <div id="pvErrProg">${running ? `<div class="pv-bar"><i style="width:${Math.round(S.done / Math.max(1, S.goal) * 100)}%"></i></div><p class="muted" id="pvErrTxt">Tekshirilyapti…</p>` : ''}</div>
      <div class="pv-ctl" style="margin-bottom:0">${running ? '<button class="btn" id="pvStop" style="max-width:none;font-size:14px">To\'xtatish</button>' : left > 0 ? `<button class="btn green" id="pvMore" style="max-width:none;font-size:14px">${S.done ? 'Yana' : ''} ${Math.min(STEP, left)} ta partiya</button>${left > STEP ? `<button class="btn" id="pvAll" style="max-width:none;font-size:14px">Hammasi (${left})</button>` : ''}` : '<span class="muted">Hamma partiyalari tekshirildi</span>'}</div></div>
      ${S.mist.length ? `<div class="seg" id="pvF" style="margin-top:12px">${[['all', 'Hammasi'], ['rep', `Takror (${s.repeated.length})`], ['open', 'Debyut'], ['mid', "O'rta"], ['end', 'Oxiri']].map(([k, t]) => `<button data-v="${k}" class="${k === filter ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="card" id="pvList">${list.slice(0, shown).map((m, i) => `<div class="pv-m"><div class="mb" data-k="${i}"></div><div><b style="color:${m.kind === 'blunder' ? 'var(--bad)' : 'var(--orange)'}">${esc(C.moveNo(m.ply, m.san))}${m.kind === 'blunder' ? '??' : '?'}</b>${m.bestSan ? `<p>Yaxshirog'i: <b style="font-size:14px;color:var(--lime)">${esc(m.bestSan)}</b></p>` : ''}<p>${m.times ? `Shu xatoni ${m.times} marta qilgan` : `${esc(m.vs)}ga qarshi, ${m.white ? 'oq' : 'qora'} bilan`}</p><p>${esc(m.op)}</p>${/^https:\/\/(lichess\.org|www\.chess\.com)\//.test(m.url || '') ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">Partiyani ochish</a>` : ''}</div></div>`).join('') || '<div class="muted">Bu bo\'limda xato topilmadi</div>'}</div>
      ${list.length > shown ? `<button class="btn block" id="pvShow" style="margin-top:10px">Yana ko'rsatish (${list.length - shown})</button>` : ''}` : ''}`;
    body().querySelectorAll('.pv-m .mb').forEach((el) => { const m = list[Number(el.dataset.k)]; const g = Chessground(el, { fen: m.fen, orientation: m.white ? 'white' : 'black', viewOnly: true, coordinates: false, animation: { enabled: false } });
      g.setAutoShapes([{ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'red' }, ...(m.best ? [{ orig: m.best.slice(0, 2), dest: m.best.slice(2, 4), brush: 'green' }] : [])]); });
    if ($('pvStop')) $('pvStop').onclick = () => { running = false; };
    if ($('pvMore')) $('pvMore').onclick = () => check(STEP); if ($('pvAll')) $('pvAll').onclick = () => check(1e6);
    if ($('pvShow')) $('pvShow').onclick = () => { shown += 12; paintErr(); };
    segPick(body(), '#pvF', (x) => { filter = x; shown = 12; paintErr(); });
    if (!S.done && !running) check(STEP);
  };
  const check = async (n) => {
    if (running) return; running = true; const id = job; const T = S; T.goal = Math.min(T.opp.games.length, T.done + n); if (tab === 'err') paintErr();
    const ok = () => running && id === job;
    try {
      while (ok() && T.done < T.goal) {
        const g = T.opp.games[T.done]; let ev;
        if (g.ready) ev = C.evalsFromReady(g);
        else {
          ev = []; const c = new Chess(); const k = Math.min(g.moves.length, 160);
          for (let i = 0; i <= k; i++) {
            if (!ok()) return;
            if (c.isGameOver()) ev.push({ cp: 0 }); else { const w = c.turn() === 'w' ? 1 : -1; const e = await engine.go(c.fen(), { movetime: 70, depth: 12 }); ev.push({ cp: e.cp == null ? null : e.cp * w, best: e.best }); }
            if (i < k) c.move(g.moves[i]);
            if (tab === 'err' && $('pvErrTxt') && i % 6 === 0) { $('pvErrTxt').textContent = `${T.done + 1}-partiya: ${Math.round(i / k * 100)}%`; }
          }
        }
        T.mist.push(...C.mistakesOf(g, ev, Chess)); T.done++;
        if (g.ready) await new Promise((r) => setTimeout(r));
        if (tab === 'err' && ok() && (!g.ready || T.done % 10 === 0)) paintErr();
      }
    } catch (e) { toast(e.message); } finally { if (id === job) running = false; else running = false; if (id === job && tab === 'err') paintErr(); }
  };

  // ----- Egizak bot -----
  let tw = null; const stopTwin = () => { tw = null; };
  const paintTwin = () => {
    const elo = Math.max(600, Math.min(3000, S.elo || 1500));
    body().innerHTML = `<div class="card"><b style="font-size:17px">${esc(S.name)} egizagi</b><p class="muted" style="margin:6px 0 12px">${S.opp.games.length ? `Debyutda raqibning ${S.opp.games.length} ta partiyasidagi yurishlarni o'ynaydi, keyin ${elo} kuchida davom etadi.` : `${elo} kuchida o'ynaydi.`} Reytingga ta'sir qilmaydi.</p>
      <div class="pv-ctl" style="margin:0"><button class="btn green" id="pvTw" style="max-width:none;font-size:15px">Oq bilan o'ynash</button><button class="btn" id="pvTb" style="max-width:none;font-size:15px">Qora bilan</button></div></div>
      <div id="pvTwin"></div>`;
    $('pvTw').onclick = () => twinStart(true, elo); $('pvTb').onclick = () => twinStart(false, elo);
  };
  const twinStart = (white, elo) => {
    const chess = new Chess(); const t = tw = { chess, white, elo, book: 0 };
    $('pvTwin').innerHTML = `<div class="card" style="margin-top:12px"><div class="pv-board"><div id="pvTg"></div></div><p class="pv-say" id="pvTs"></p><div class="pv-ctl"><button class="btn" id="pvUndo" style="max-width:none;font-size:14px">Yurishni qaytarish</button><button class="btn" id="pvAgain" style="max-width:none;font-size:14px">Boshidan</button></div><div class="pv-line" id="pvTl"></div></div>`;
    $('pvTwin').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const col = white ? 'white' : 'black'; const say = (s) => { $('pvTs').textContent = s; };
    const cg = Chessground($('pvTg'), { orientation: col, coordinates: true, animation: { duration: 200 }, movable: { free: false, showDests: true, events: { after: (o, d) => user(o, d) } }, premovable: { enabled: false } });
    const over = () => { if (!chess.isGameOver()) return false; const w = chess.isCheckmate() ? (chess.turn() === 'w') !== white : null; say(w == null ? 'Durang.' : w ? "Yutdingiz! Endi rangni almashtirib ko'ring." : "Egizak yutdi. «Xatolari» bo'limida uning zaif joylarini ko'ring."); haptic(w ? 'success' : 'error'); return true; };
    const draw = () => {
      const mine = (chess.turn() === 'w') === white && !chess.isGameOver(); const h = chess.history({ verbose: true }).pop();
      cg.set({ fen: chess.fen(), turnColor: chess.turn() === 'w' ? 'white' : 'black', lastMove: h ? [h.from, h.to] : undefined, check: chess.inCheck(), movable: { color: mine ? col : undefined, dests: mine ? destsOf(chess) : new Map() } });
      $('pvTl').innerHTML = chess.history().map((s, i) => `<button disabled>${i % 2 ? '' : `${i / 2 + 1}. `}${esc(s)}</button>`).join('');
    };
    const reply = async () => {
      draw(); if (over()) return; say("Egizak o'ylayapti…"); const fen = chess.fen();
      const bk = S.opp.games.length ? C.twinBook(S.opp.book, !white, fen) : null; let u = bk;
      const t0 = Date.now();
      try {
        if (!u) { const k = C.strength(elo); const r = elo > C.HUMAN_MAX ? await engine.go(fen, { movetime: 700, depth: 30, elo }) : await engine.go(fen, { movetime: 700, depth: k.depth, multi: 8 }); u = elo > C.HUMAN_MAX ? r.best : C.twinChoose(r.cands, elo) || r.best; }
      } catch (e) { if (tw === t) say(e.message + ". Sahifani yangilab ko'ring."); return; }
      await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - t0))));
      if (tw !== t || chess.fen() !== fen || !u) return;
      chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); haptic('move'); draw();
      if (!over()) say(bk ? "Bu yurish raqibning o'z partiyalaridan. Navbat sizda." : 'Navbat sizda.');
    };
    const user = (o, d) => { let m = null; try { m = chess.move({ from: o, to: d, promotion: 'q' }); } catch (_) { /* noto'g'ri yurish */ } if (!m) { draw(); return; } haptic('move'); reply(); };
    $('pvUndo').onclick = () => { if ((chess.turn() === 'w') !== white && !chess.isGameOver()) return; chess.undo(); if ((chess.turn() === 'w') !== white) chess.undo(); draw(); if ((chess.turn() === 'w') === white) say('Navbat sizda.'); else reply(); };
    $('pvAgain').onclick = () => twinStart(white, elo);
    draw(); requestAnimationFrame(() => cg.redrawAll()); if (white) say('Siz boshlaysiz.'); else reply();
  };
};
