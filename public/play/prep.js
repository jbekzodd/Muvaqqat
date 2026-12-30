// LIVO «Musobaqa repertuari» (Max): raqibni o'rganish, tayyor variant, xatolar va egizak bot.
// Ochiq ma'lumot: Lichess va Chess.com'ning ochiq API'lari. Hammasi o'yinchining telefonida hisoblanadi.
import * as C from './prep-core.js?v=3';

const MAX_GAMES = 500;     // har saytdan (o'yinchi "Shu yetadi" bossa, kamroq)
const OTB_GAMES = 40;      // musobaqa partiyalari (Lichess translyatsiyalari bazasidan)
const STEP = 10;          // bir bosishda nechta partiya xatolarga tekshiriladi
const STORE = 'prep2';

// ---------------- Dvigatel (brauzerda) ----------------
const makeEngine = () => {
  let w = null; let ready = null; let on = null; let q = Promise.resolve();
  const boot = (url) => new Promise((resolve, reject) => {
    let k; try { k = new Worker(url); } catch (e) { reject(e); return; }
    const t = setTimeout(() => { k.terminate(); reject(new Error('Kompyuter tahlili yuklanmadi')); }, 45000);
    k.onerror = () => { clearTimeout(t); k.terminate(); reject(new Error('Kompyuter tahlili yuklanmadi')); };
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
const J = { headers: { Accept: 'application/json' } };
const lichessGames = async (name, tick, ctl) => {
  const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(name)}?max=${MAX_GAMES}&opening=true&moves=true&evals=true&finished=true`, { headers: { Accept: 'application/x-ndjson' } });
  if (r.status === 404) throw new Error(`Lichess'da "${name}" topilmadi`);
  if (r.status === 429) throw new Error("Lichess ko'p so'rov bo'lgani uchun to'xtatdi. Bir daqiqadan keyin qayta bosing");
  if (!r.ok) throw new Error(`Lichess javob bermadi (kod ${r.status})`);
  const out = []; const other = []; let buf = ''; const dec = new TextDecoder();
  const eat = (l) => { if (!l.trim()) return; try { const j = JSON.parse(l); const g = C.fromLichess(j, name); if (g) out.push(g); else { const v = C.variantOf(j, name); if (v) other.push(v); } } catch (_) { /* buzuq qator */ } };
  const rd = r.body.getReader();
  for (;;) {
    if (ctl.enough) { rd.cancel().catch(() => {}); break; }
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(eat); tick(out.length);
  }
  if (!ctl.enough) eat(buf);
  return { games: out, other };
};
const chesscomGames = async (name, tick, ctl) => {
  const get = async (u) => { const r = await fetch(u); if (r.status === 404) return null; if (!r.ok) throw new Error(`Chess.com javob bermadi (kod ${r.status})`); return r.json(); };
  const ar = await get(`https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/archives`);
  if (!ar) throw new Error(`Chess.com'da "${name}" topilmadi`);
  const out = []; const other = [];
  for (const u of (ar.archives || []).slice(-36).reverse()) {
    if (ctl.enough || out.length >= MAX_GAMES) break;
    for (const g of ((await get(String(u).replace(/^http:/, 'https:')))?.games || []).reverse()) {
      if (out.length >= MAX_GAMES) break;
      const x = C.fromChesscom(g, name); if (x) out.push(x); else { const v = C.variantOf(g, name); if (v) other.push(v); }
    }
    tick(out.length);
  }
  return { games: out, other };
};
const fidePlayer = async (id) => {
  const r = await fetch(`https://lichess.org/api/fide/player/${id}`, J);
  if (r.status === 404) throw new Error(`FIDE'da ${id} raqamli o'yinchi topilmadi`);
  if (!r.ok) throw new Error(`FIDE ma'lumoti olinmadi (kod ${r.status})`);
  return r.json();
};
// Musobaqa partiyalari: Lichess translyatsiyalar bazasi FIDE ID bo'yicha. Har so'rov 4 ta partiya beradi, shuning uchun daraxt bo'ylab yuramiz
const otbGames = async (id, tick, ctl) => {
  const ask = async (color, play) => { const r = await fetch(`https://explorer.lichess.org/broadcasts?player=${id}&color=${color}&play=${play.join(',')}&topGames=0&recentGames=4&moves=12`, J); if (!r.ok) throw new Error(`Musobaqa partiyalari olinmadi (kod ${r.status})`); return r.json(); };
  const found = new Map(); let total = 0; const queue = [['white', [], 1e9], ['black', [], 1e9]]; let calls = 0;
  const add = (g, side) => { const m = /^https:\/\/lichess\.org\/broadcast\/[^/]+\/[^/]+\/(\w{8})\/(\w{8})$/.exec(g?.url || ''); if (m) found.set(m[2], { round: m[1], id: m[2], url: g.url, month: g.month || '', side }); };
  while (queue.length && calls < 36 && found.size < OTB_GAMES && !ctl.enough) {
    queue.sort((a, b) => b[2] - a[2]); const [color, play] = queue.shift(); const d = await ask(color, play); calls++;
    const n = d.white + d.draws + d.black; if (!play.length) total += n; if (!n) continue;
    const side = color === 'white' ? 'White' : 'Black'; (d.recentGames || []).forEach((g) => add(g, side));
    tick(found.size); if (n <= 4) continue; // to'rttagacha bo'lsa, hammasi javobning o'zida keladi
    for (const m of d.moves || []) { const k = m.white + m.draws + m.black; if (m.game) add(m.game, side); else if (k > 1 && play.length < 14) queue.push([color, [...play, m.uci], k - (play.length ? 0 : 0.5)]); }
  }
  const out = []; const list = [...found.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, OTB_GAMES);
  for (const g of list) {
    if (ctl.enough) break;
    const r = await fetch(`https://lichess.org/api/study/${g.round}/${g.id}.pgn?clocks=false&comments=false&variations=false`); if (r.status === 429) break; if (!r.ok) continue;
    const x = C.fromPgn(await r.text(), { side: g.side }, { id: g.id, url: g.url }); if (x) out.push(x); tick(out.length);
  }
  return { games: out, other: [], otbTotal: total };
};
// Bitta odamning hamma manbalari. Bittasi ishlamasa qolganlari bilan davom etadi.
const loadPerson = async (acc, tick, warn, ctl) => {
  const jobs = []; const n = {}; const t = (k) => (v) => { n[k] = v; tick(Object.values(n).reduce((a, x) => a + x, 0)); };
  const add = (name, k, fn) => jobs.push(fn(t(k)).then((r) => ({ name, ...r })));
  if (acc.lichess) add(acc.lichess, 'l', (f) => lichessGames(acc.lichess, f, ctl));
  if (acc.chesscom) add(acc.chesscom, 'c', (f) => chesscomGames(acc.chesscom, f, ctl));
  if (acc.fide) add(null, 'o', (f) => otbGames(acc.fide, f, ctl));
  const fideJob = acc.fide ? fidePlayer(acc.fide).catch((e) => { warn(e.message); return null; }) : null;
  const res = await Promise.allSettled(jobs); const games = [...(acc.pgn || [])]; const other = []; let found; let otbTotal = 0;
  for (const r of res) {
    if (r.status !== 'fulfilled') { warn(/fetch|network|load/i.test(r.reason.message) ? "Internet yoki saytga ulanishda uzilish bo'ldi" : r.reason.message); continue; }
    games.push(...r.value.games); other.push(...r.value.other); otbTotal += r.value.otbTotal || 0; if (!found && r.value.games.length) found = r.value.name;
  }
  const seen = new Set();
  return { name: found, other, otbTotal, games: games.filter((g) => !seen.has(g.id) && seen.add(g.id)).sort((a, b) => b.at - a.at), fide: await fideJob };
};

// ---------------- Ism bilan izlash ----------------
// FIDE ro'yxati va Lichess/Chess.com'dagi o'xshash niklar. Nik odamniki ekani tasdiqlanmagan bo'lsa, shunday deb yoziladi.
const findPeople = async (text) => {
  const out = { fide: [], nicks: [], fail: 0 }; const seen = new Set(); const vars = C.nameVariants(text);
  for (const q of vars) {
    const r = await fetch(`https://lichess.org/api/fide/player?q=${encodeURIComponent(q)}`, J).catch(() => null);
    if (!r?.ok) { out.fail++; if (r?.status === 429) break; continue; }
    for (const p of await r.json()) if (!seen.has(p.id)) { seen.add(p.id); out.fide.push({ ...p, score: C.nameScore(text, p.name) }); }
    if (out.fide.some((p) => p.score === 1)) break;
  }
  const top = Math.max(0, ...out.fide.map((p) => p.score));
  out.fide = out.fide.filter((p) => p.score > 0 && p.score >= Math.min(top, 0.99)).sort((a, b) => b.score - a.score || (b.standard || 0) - (a.standard || 0)).slice(0, 6);
  const words = C.latin(text).split(' ').filter((w) => w.length >= 3); if (words.length < 2) return out;
  const [a, b] = words; const guess = [a + b, b + a, `${a}_${b}`, `${b}_${a}`];
  const ids = new Set();
  for (const term of [a + b, b + a]) { const r = await fetch(`https://lichess.org/api/player/autocomplete?term=${term.slice(0, 20)}`, J).catch(() => null); if (r?.ok) for (const n of await r.json()) ids.add(typeof n === 'string' ? n : n.name || n.id); }
  guess.forEach((g) => ids.add(g));
  const r = await fetch('https://lichess.org/api/users', { method: 'POST', body: [...ids].slice(0, 40).join(',') }).catch(() => null);
  if (r?.ok) for (const u of await r.json()) {
    const n = Object.values(u.perfs || {}).reduce((x, p) => x + (p.games || 0), 0); if (n < 5 || u.disabled || u.tosViolation) continue;
    out.nicks.push({ site: 'lichess', nick: u.username, games: n, sure: C.nameScore(text, u.profile?.realName || [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ')) === 1 });
  }
  const cc = await Promise.all(guess.map((g) => fetch(`https://api.chess.com/pub/player/${g}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)));
  for (const u of cc) if (u?.username && !/closed/.test(u.status || '')) out.nicks.push({ site: 'chesscom', nick: u.username, sure: C.nameScore(text, u.name) === 1 });
  out.nicks = out.nicks.sort((x, y) => y.sure - x.sure || (y.games || 0) - (x.games || 0)).slice(0, 6);
  return out;
};

// ---------------- Raqib kartasi ----------------
const byOpening = (games, white) => C.openingStats(games, white).map((x) => ({ op: x.op, n: x.n, w: x.w, d: x.d_, l: x.n - x.w - x.d_ }));
const STYLE_GAMES = 200; // uslub oxirgi shuncha partiyadan hisoblanadi (telefonda tez bo'lsin)
const NOTE = "Foizlar va xulosalar partiyalardan hisoblangan taxmin. AI xato qilishi mumkin.";
const CSS = `
.pv-find{display:grid;grid-template-columns:1fr auto;gap:8px}.pv-find input{min-width:0;min-height:48px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:var(--surface-2);color:var(--text);font-size:16px;font-weight:600;font-family:inherit}.pv-find input::placeholder{color:var(--muted);opacity:.8}.pv-find input:focus{outline:2px solid var(--lime);outline-offset:0}.pv-find .btn{min-height:48px;padding:0 18px}
.pv-h{font-size:13px;font-weight:800;color:var(--muted);margin:14px 0 6px}.pv-hit{display:block;width:100%;text-align:left;padding:10px 12px;margin-bottom:6px;border-radius:12px;background:var(--surface-2);border:1px solid var(--line);color:var(--text);min-height:48px}.pv-hit b{display:block;font-size:15px}.pv-hit small{color:var(--muted);font-size:13px}.pv-hit.on{border-color:var(--lime);background:rgba(94,220,60,.12)}
.pv-chips{display:flex;flex-wrap:wrap;gap:8px}.pv-chips button{min-height:40px;padding:0 14px;border-radius:99px;border:1px solid var(--line);color:var(--muted);font-weight:700;font-size:14px}.pv-chips button.on{border-color:var(--lime);color:var(--text);background:rgba(94,220,60,.12)}.pv-chips small{opacity:.75}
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
.pv-rep{display:block;width:100%;text-align:left}
.pv-sty{position:relative;height:10px;border-radius:99px;background:linear-gradient(90deg,#3b82f6,#64748b,#f97316);margin:12px 0 6px}.pv-sty i{position:absolute;top:-4px;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:#fff;border:3px solid #0b1410;box-shadow:0 0 0 2px #fff}.pv-ends{display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
.pv-win{display:flex;height:34px;border-radius:10px;overflow:hidden;margin:10px 0 6px;font-weight:800;font-size:14px}.pv-win i{font-style:normal;display:grid;place-items:center;min-width:0;overflow:hidden;color:#fff}.pv-win i:nth-child(1){background:#15803d}.pv-win i:nth-child(2){background:#475569}.pv-win i:nth-child(3){background:#b91c1c}
.pv-tip{display:grid;grid-template-columns:20px 1fr;gap:8px;margin:0 0 10px;font-size:14.5px;line-height:1.45}.pv-tip:last-child{margin:0}.pv-tip b{font-size:16px;line-height:1.3}.pv-cmp{display:grid;grid-template-columns:1fr auto;gap:2px 10px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14.5px}.pv-cmp:last-child{border:0;padding-bottom:0}.pv-cmp small{color:var(--muted);font-size:12.5px;grid-column:1/-1}
.pv-bad{display:grid;grid-template-columns:1fr auto;gap:2px 10px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14.5px;color:var(--text);text-decoration:none}.pv-bad:last-child{border:0}.pv-bad small{color:var(--muted);font-size:13px;grid-column:1/-1}.pv-note{font-size:12px;color:var(--muted);text-align:center;margin:14px 0 0}`;

export const initPrep = ({ $, Chess, Chessground, esc, toast, haptic, store, segPick, destsOf }) => {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const engine = makeEngine(); const root = $('prepRoot');
  let S = null; let job = 0; let names = null; let tab = 'sum';
  const saved = store.get(STORE, {}); const v = (who, k) => esc(saved[who]?.[k] || '');
  const fields = (who) => `<div class="pv-in">
    <label>Lichess<input id="pv-${who}-lichess" maxlength="60" placeholder="nik yoki havola" autocapitalize="off" autocomplete="off" spellcheck="false" value="${v(who, 'lichess')}"></label>
    <label>Chess.com<input id="pv-${who}-chesscom" maxlength="60" placeholder="nik yoki havola" autocapitalize="off" autocomplete="off" spellcheck="false" value="${v(who, 'chesscom')}"></label>
    <label>FIDE ID<input id="pv-${who}-fide" maxlength="12" inputmode="numeric" placeholder="ixtiyoriy" autocomplete="off" value="${v(who, 'fide')}"></label></div>`;
  root.innerHTML = `<div class="label">Raqib</div><div class="card"><div class="pv-find"><input id="pvName" maxlength="60" placeholder="Ism familiya" autocomplete="off" aria-label="Raqibning ism-familiyasi"><button class="btn green" id="pvFind">Izlash</button></div><div id="pvFound"></div>
    <p class="muted" style="margin:12px 0 8px;font-size:13px">Yoki bilganingizni o'zingiz yozing. Bittasi ham yetadi, ko'pini yozsangiz, partiyalari qo'shiladi.</p>${fields('opp')}
    <label class="pv-more" style="display:block;padding-bottom:0">＋ PGN fayl qo'shish<input type="file" id="pvPgn" accept=".pgn,.txt" hidden></label><p class="muted" id="pvPgnTxt" style="margin:4px 0 0;font-size:13px" hidden></p></div>
    <button class="pv-more" id="pvMeBtn">＋ O'zimning hisoblarim</button><div class="card" id="pvMe" hidden>${fields('me')}<button class="btn block" id="pvMine" style="margin-top:10px;font-size:14px">Mening kartam</button></div>
    <button class="btn green block" id="pvGo" style="margin-top:10px;min-height:48px">Raqibni tahlil qilish</button><div id="pvOut"></div>`;
  if (saved.me?.lichess || saved.me?.chesscom || saved.me?.fide) $('pvMe').hidden = false;
  // Ism bilan izlash
  let pgnText = null;
  $('pvPgn').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 4e6) { toast('Fayl 4 MB dan oshmasin'); return; } pgnText = await f.text(); const n = C.splitPgn(pgnText).length; $('pvPgnTxt').hidden = false; $('pvPgnTxt').textContent = n ? `Faylda ${n} ta partiya bor` : "Faylda partiya topilmadi"; if (!n) pgnText = null; };
  const openOut = (u) => { const t = window.Telegram?.WebApp; if (t?.initData && t.openLink) t.openLink(u); else window.open(u, '_blank', 'noopener'); };
  const find = async () => {
    const text = $('pvName').value.trim(); if (C.latin(text).length < 3) { toast("Ism va familiyani yozing"); return; }
    const btn = $('pvFind'); const box = $('pvFound'); btn.disabled = true; box.innerHTML = '<p class="muted" style="margin:10px 0 0">Izlanyapti…</p>';
    try {
      const f = await findPeople(text); const num = (v) => v || '—';
      box.innerHTML = `${f.fide.length ? `<div class="pv-h">FIDE ro'yxatida</div>${f.fide.map((p) => `<button class="pv-hit" data-fide="${Number(p.id)}"><b>${esc(p.title ? p.title + ' ' : '')}${esc(p.name)}</b><small>${esc(p.federation || '')} · klassik ${num(p.standard)} · rapid ${num(p.rapid)} · blits ${num(p.blitz)}</small></button>`).join('')}` : ''}
        ${f.nicks.length ? `<div class="pv-h">O'xshash niklar</div>${f.nicks.map((n) => `<button class="pv-hit" data-site="${n.site}" data-nick="${esc(n.nick)}"><b>${esc(n.nick)}</b><small>${n.site === 'lichess' ? 'Lichess' : 'Chess.com'}${n.games ? ` · ${n.games} partiya` : ''} · ${n.sure ? 'profilida shu ism yozilgan' : "o'sha odam ekani noma'lum, tekshiring"}</small></button>`).join('')}` : ''}
        ${f.fide.length || f.nicks.length ? '' : `<p class="muted" style="margin:10px 0 0">${f.fail ? "Izlash hozir ishlamadi, birozdan keyin qayta bosing." : "FIDE ro'yxati va saytlarda topilmadi. Familiyasini boshqacha yozib ko'ring yoki Googledan izlang."}</p>`}
        <button class="btn block" id="pvGoogle" style="margin-top:10px;font-size:14px">Googledan izlash</button><p class="muted" style="margin:6px 0 0;font-size:13px">Google'da profilini topsangiz, havolasini pastdagi qatorga qo'ying.</p>`;
      box.querySelectorAll('.pv-hit').forEach((b) => { b.onclick = () => { const k = b.dataset.fide ? 'fide' : b.dataset.site; const inp = $(`pv-opp-${k}`); const val = b.dataset.fide || b.dataset.nick; const on = inp.value === val; box.querySelectorAll('.pv-hit').forEach((x) => { if ((x.dataset.fide ? 'fide' : x.dataset.site) === k) x.classList.remove('on'); }); inp.value = on ? '' : val; b.classList.toggle('on', !on); haptic('move'); }; });
      $('pvGoogle').onclick = () => openOut(C.googleUrl(text));
    } catch (e) { box.innerHTML = '<p class="muted" style="margin:10px 0 0">Izlash hozir ishlamadi, internetni tekshirib, qayta bosing.</p>'; } finally { btn.disabled = false; }
  };
  $('pvFind').onclick = find; $('pvName').onkeydown = (e) => { if (e.key === 'Enter') find(); };
  $('pvMeBtn').onclick = () => { $('pvMe').hidden = !$('pvMe').hidden; };
  const read = (who) => {
    const a = {}; for (const k of ['lichess', 'chesscom']) { const n = C.cleanNick($(`pv-${who}-${k}`).value); if (n && !C.nameOk(n)) throw new Error(`"${n}": nik noto'g'ri yozilgan`); if (n) a[k] = n; }
    const f = $(`pv-${who}-fide`).value.replace(/\D/g, ''); if (f) a.fide = f; return a;
  };
  const out = () => $('pvOut');
  const build = async (p) => { const book = C.newBook(); for (let i = 0; i < p.games.length; i++) { C.addGame(book, p.games[i], Chess, names); if (i % 20 === 19) await new Promise((r) => setTimeout(r)); } return study(pack({ ...p, book })); };
  // Kuchi, uslubi, zonalari. Uslub uchun har partiya boshidan oxirigacha yurib chiqiladi
  const study = async (p) => { const f = []; const l = p.games.slice(0, STYLE_GAMES); for (let i = 0; i < l.length; i++) { f.push(C.featuresOf(l[i], Chess)); if (i % 10 === 9) await new Promise((r) => setTimeout(r)); } return { ...p, prof: C.profileOf(p.games), sty: C.styleOf(f) }; };
  const pack = (p) => ({ ...p, asW: byOpening(p.games, true), asB: byOpening(p.games, false) });

  $('pvGo').onclick = async () => {
    let opp, me; try { opp = read('opp'); me = read('me'); } catch (e) { toast(e.message); return; }
    if (pgnText) { const l = C.splitPgn(pgnText).slice(0, 1000); const who = { fide: opp.fide, name: $('pvName').value.trim() || C.mainPlayer(l) }; opp.pgn = l.map((x) => C.fromPgn(x, who)).filter(Boolean); if (!opp.pgn.length) { toast(`Fayldan "${who.name}" partiyalari topilmadi`); return; } }
    if (!opp.lichess && !opp.chesscom && !opp.fide && !opp.pgn) { toast('Raqibning kamida bitta hisobini yozing'); return; }
    store.set(STORE, { opp: { ...opp, pgn: undefined }, me }); const ctl = { enough: false }; const id = ++job; const warns = []; const btn = $('pvGo'); btn.disabled = true;
    out().innerHTML = '<div class="card" style="margin-top:12px"><b id="pvLoad">Partiyalar yuklanmoqda…</b><div class="pv-bar"><i id="pvLoadBar" style="width:6%"></i></div><button class="btn block" id="pvEnough" style="font-size:14px" hidden>Shu yetadi, tahlil qil</button></div>';
    $('pvEnough').onclick = () => { ctl.enough = true; $('pvEnough').disabled = true; };
    const tick = (n) => { if (id !== job || !$('pvLoad')) return; $('pvLoad').textContent = `Raqibning ${n} ta partiyasi yuklandi…`; $('pvLoadBar').style.width = Math.min(94, 6 + 88 * (1 - Math.exp(-n / 250))) + '%'; $('pvEnough').hidden = n < 40; };
    try {
      names = names || await fetch('/board/openings.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      const o = await loadPerson(opp, tick, (m) => warns.push(m), ctl);
      const mine = me.lichess || me.chesscom || me.fide ? await (() => {
        // O'zimning partiyalarim alohida yuklanadi: raqibda "Shu yetadi" bosilgan bo'lsa ham, meniki to'liq kelsin
        const own = { enough: false }; if ($('pvEnough')) { $('pvEnough').hidden = true; $('pvEnough').disabled = false; $('pvEnough').onclick = () => { own.enough = true; $('pvEnough').disabled = true; }; }
        return loadPerson(me, (n) => { if (id !== job || !$('pvLoad')) return; $('pvLoad').textContent = `Sizning ${n} ta partiyangiz yuklandi…`; $('pvEnough').hidden = n < 40; }, (m) => warns.push(`O'zingiz: ${m}`), own);
      })() : null;
      if (id !== job) return;
      if (!o.games.length && !o.fide) throw new Error(warns[0] || "Raqibning partiyalari topilmadi");
      S = { all: o.games, off: new Set(), opp: await build(o), mine: mine?.games.length || mine?.fide ? await build(mine) : null, me, warns, mist: [], done: 0, name: o.fide?.name || o.name || $('pvName').value.trim() || 'Raqib', plans: {}, elo: C.ratingOf(o.games, o.fide) };
      tab = 'sum'; paint(); haptic('success');
    } catch (e) { if (id === job) out().innerHTML = `<div class="card" style="margin-top:12px">${esc(e.message)}</div>`; } finally { btn.disabled = false; }
  };

  const paint = () => {
    stopTwin();
    const has = S.opp.games.length;
    out().innerHTML = `${S.warns.map((w) => `<p class="pv-warn">⚠️ ${esc(w)}</p>`).join('')}
      ${has ? '' : `<div class="card" style="margin-top:12px"><b>${esc(S.opp.fide?.title || '')} ${esc(S.opp.fide?.name || '')}</b><p class="muted">FIDE reytingi: ${S.opp.fide?.standard || '—'}, rapid ${S.opp.fide?.rapid || '—'}, blits ${S.opp.fide?.blitz || '—'}.</p><p class="muted">Musobaqalar bazasida partiyalari topilmadi. Debyutlari va xatolari uchun Lichess yoki Chess.com nikini yoki PGN faylini qo'shing. Egizak bot shu reyting kuchida o'ynaydi.</p></div>`}
      <div class="seg" id="pvTabs" style="margin-top:14px">${(has ? [['sum', 'Karta'], ['deb', 'Debyutlar'], ['err', 'Xatolari'], ['twin', 'Egizak bot']] : [['twin', 'Egizak bot']]).map(([k, t]) => `<button data-v="${k}">${t}</button>`).join('')}</div><div id="pvBody"></div>`;
    if (!has) tab = 'twin';
    const open = (t) => { tab = t; stopTwin(); out().querySelectorAll('#pvTabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === t)); ({ sum: paintSum, deb: paintDeb, err: paintErr, twin: paintTwin })[t](); };
    segPick(out(), '#pvTabs', open); open(tab);
  };
  const body = () => $('pvBody');

  // ----- O'yin turlari: qaysilari hisobga olinishini tanlash -----
  const typesHtml = () => {
    const types = C.typeCounts(S.all); const o = S.opp.other || []; const m = new Map(); for (const x of o) { const v = m.get(x.type) || { n: 0, w: 0, d: 0, l: 0 }; v.n++; v[x.res]++; m.set(x.type, v); }
    return `<div class="label">Qaysi partiyalari hisobga olinsin</div><div class="card"><div class="pv-chips">${types.map(([k, t, n]) => `<button data-tc="${k}" class="${S.off.has(k) ? '' : 'on'}" aria-pressed="${!S.off.has(k)}">${t} <small>${n}</small></button>`).join('')}</div>
      ${S.opp.otbTotal > (S.all.filter((g) => g.tc === 'otb').length) ? `<p class="muted" style="margin:10px 0 0;font-size:13px">Musobaqa bazasida ${S.opp.otbTotal} ta partiyasi bor, oxirgilari olindi.</p>` : ''}
      ${m.size ? `<p class="muted" style="margin:10px 0 0;font-size:13px">Boshqa turlari: ${[...m.entries()].map(([t, v]) => `${esc(t)} ${v.n} ta (natijasi ${C.pct(v)}%)`).join(', ')}. Qoidasi yoki boshlanishi boshqa bo'lgani uchun debyut va xatolarga qo'shilmaydi.</p>` : ''}</div>`;
  };
  const retype = async (k) => {
    const off = new Set(S.off); if (off.has(k)) off.delete(k); else off.add(k);
    const games = S.all.filter((g) => !off.has(g.tc)); if (!games.length) { toast('Kamida bitta tur qolsin'); return; }
    const id = ++job; running = false; const o = await build({ ...S.opp, games }); if (id !== job) return;
    S = { ...S, off, opp: o, mist: [], done: 0, plans: {}, elo: C.ratingOf(games, S.opp.fide) }; haptic('move'); paint();
  };

  // Partiya LIVO'ning o'z tahlilida ochiladi: Lichess yoki Chess.com sayti ochilmaydi
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-livo]'); if (!a) return; e.preventDefault();
    const g = [...(S.opp?.games || []), ...(S.mine?.games || [])].find((x) => String(x.id) === a.dataset.livo); if (!g) return;
    const him = { name: S.opp?.games.includes(g) ? S.name || 'Raqib' : 'Siz', rating: g.rating || null }; const vs = { name: g.vs || '?', rating: g.vr || null };
    const res = g.res === 'd' ? '1/2-1/2' : (g.res === 'w') === g.white ? '1-0' : '0-1';
    const pgn = `[Result "${res}"]\n\n${g.moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ')} ${res}`;
    try { sessionStorage.setItem('livo_review', JSON.stringify({ pgn, white: g.white ? him : vs, black: g.white ? vs : him, orientation: g.white ? 'white' : 'black', site: String(g.id)[0] === 'l' ? 'Lichess' : String(g.id)[0] === 'c' ? 'Chess.com' : null, at: g.at || null, opening: g.op || null })); } catch (_) { return; }
    location.href = '/review/';
  });
  // ----- Karta -----
  const levels = (o) => { const l = C.poolsOf(o.games).filter((x) => x.n >= 3).slice(0, 6).map((x) => [x.name, x.r]); if (o.fide?.standard) l.unshift(['FIDE klassik', o.fide.standard]); if (o.fide?.rapid) l.splice(1, 0, ['FIDE rapid', o.fide.rapid]); return l; };
  const styleHtml = (o, who) => (o.sty ? `<div class="label">${who} uslubi</div><div class="card"><b style="font-size:18px">${o.sty.label} o'yinchi</b><div class="pv-sty"><i style="left:${o.sty.tac}%"></i></div><div class="pv-ends"><span>Pozitsion</span><span>Taktik</span></div>${o.sty.facts.map((f) => `<p class="muted" style="margin:8px 0 0;font-size:14px">${esc(f)}</p>`).join('')}</div>` : '');
  const tips = (l, mark, color) => l.map((t) => `<div class="pv-tip"><b style="color:${color}">${mark}</b><span>${esc(t)}</span></div>`).join('');
  const headHtml = (o, name) => { const r = o.prof; const ov = C.overall(o.games, o.fide); const lv = levels(o);
    return `<div class="card"><b style="font-size:19px">${esc(o.fide?.title ? o.fide.title + ' ' : '')}${esc(name)}</b><div class="pv-num" style="margin-top:12px"><div><b>${ov || '—'}</b><small>umumiy daraja</small></div><div><b>${o.games.length}</b><small>partiya</small></div><div><b>${r.all.s ?? '—'}${r.all.s == null ? '' : '%'}</b><small>natijasi</small></div></div>
      ${lv.length ? `<div style="margin-top:12px">${lv.map(([t, v]) => `<div class="pv-cmp"><span>${esc(t)}</span><b>${v}</b></div>`).join('')}</div>` : ''}${lv.length > 1 ? '<p class="muted" style="margin:8px 0 0;font-size:12.5px">Umumiy daraja: saytlar reytingini bitta o\'lchovga keltirgan taxmin.</p>' : ''}</div>`; };
  const knowHtml = (o, title) => { const r = o.prof; return `<div class="label">${title}</div><div class="card"><div class="pv-num" style="grid-template-columns:repeat(2,1fr)"><div><b>${r.known}</b><small>ta debyutni 3 marta va ko'proq o'ynagan</small></div><div><b>${r.weak}</b><small>tasida natijasi yomon</small></div></div>
      ${[[true, 'Oq bilan', o.book.w], [false, 'Qora bilan', o.book.b]].map(([w, t, bk]) => { const l = C.mainLine(bk, Chess, 8); return l.length ? `<p style="margin:12px 0 0;font-size:14px"><span class="muted">${t} eng ko'p yo'li:</span> ${esc(l.map((m, i) => `${i % 2 ? '' : `${i / 2 + 1}. `}${m.san}`).join(' '))}</p>` : ''; }).join('')}</div>`; };
  const worstHtml = (o, title) => { const l = C.worstGames(o.games, 5); return l.length ? `<div class="label">${title}</div><div class="card">${l.map(({ g, len, low }) => { const t = `<b>${esc(g.op)}</b><span class="muted">${len} yurish</span><small>${esc(g.vs)}${g.vr ? ` (${g.vr})` : ''}ga ${g.white ? 'oq' : 'qora'} bilan yutqazgan${low >= 50 ? `, raqibi ${low} ochko past edi` : ''}</small>`; return /^https:\/\/(lichess\.org|www\.chess\.com)\//.test(g.url || '') ? `<a class="pv-bad" href="/review/" data-livo="${esc(g.id)}">${t}</a>` : `<div class="pv-bad">${t}</div>`; }).join('')}</div>` : ''; };
  const chanceHtml = () => {
    const o = S.opp; const m = S.mine; const base = m && C.baseOf(o, m);
    if (!base) return `<div class="label">Yutish imkoningiz</div><div class="card"><p style="margin:0 0 10px;font-size:14.5px">${S.me?.lichess || S.me?.chesscom || S.me?.fide ? 'Hisobingizda partiya yoki reyting topilmadi, shuning uchun foizni hisoblab bo\'lmadi.' : "Foizni chiqarish uchun sizning kuchingiz ham kerak. Hisobingizni yozing."}</p><button class="btn block" id="pvAddMe" style="font-size:14px">O'zimning hisobimni yozish</button></div>`;
    const dr = m.games.length ? (o.prof.draws + m.prof.draws) / 2 : o.games.length ? o.prof.draws : 0.2; const d = base.b - base.a; const x = C.chance(d, dr); const w = C.chance(d + 35, dr); const b = C.chance(d - 35, dr);
    const met = o.games.filter((g) => [S.me?.lichess, S.me?.chesscom].filter(Boolean).some((n) => n.toLowerCase() === String(g.vs).toLowerCase())); const won = met.filter((g) => g.res === 'l').length; const even = met.filter((g) => g.res === 'd').length;
    return `<div class="label">Yutish imkoningiz</div><div class="card"><div class="pv-win" role="img" aria-label="Yutish ${x.win}%, durang ${x.draw}%, yutqazish ${x.loss}%"><i style="width:${x.win}%">${x.win >= 9 ? x.win + '%' : ''}</i><i style="width:${x.draw}%">${x.draw >= 9 ? x.draw + '%' : ''}</i><i style="width:${x.loss}%">${x.loss >= 9 ? x.loss + '%' : ''}</i></div>
      <div class="pv-ends"><span>Yutish ${x.win}%</span><span>Durang ${x.draw}%</span><span>Yutqazish ${x.loss}%</span></div><p class="muted" style="margin:10px 0 0;font-size:13.5px">Oq bilan yutish ${w.win}%, qora bilan ${b.win}%. Hisob asosi (${esc(base.name)}): siz ${base.b}, raqib ${base.a}.${base.rough ? ' Sizda va raqibda bir xil sayt yoki vaqt turi yo\'q, shuning uchun bu juda taxminiy.' : ''}</p>
      ${met.length ? `<p style="margin:10px 0 0;font-size:14px">O'zaro ${met.length} partiya: siz ${won} yutgansiz, ${even} durang, ${met.length - won - even} yutqazgansiz.</p>` : ''}</div>`;
  };
  const paintSum = () => {
    const o = S.opp; const m = S.mine; const base = m && C.baseOf(o, m); const rows = base && m.games.length ? C.compare(o.prof, m.prof, base) : []; const v = C.verdict({ o: o.prof, sty: o.sty, m: m?.prof, base, rows });
    const show = rows.length > 7 ? [...rows.slice(0, 4), ...rows.slice(-3)] : rows; const few = o.games.length < 15;
    body().innerHTML = `${headHtml(o, S.name)}${chanceHtml()}
      <div class="label">Qayerda yutsa bo'ladi</div><div class="card">${tips(v.good, '✓', '#22c55e') || `<p class="muted" style="margin:0">${few ? "Partiyalari kam, aniq xulosa chiqmadi." : "Partiyalarida aniq zaif joy ko'rinmadi. Kuchli tomonlariga yo'l qo'ymaslikka harakat qiling."}</p>`}</div>
      <div class="label">Nima xavfli, qayerda qiyin</div><div class="card">${tips(v.hard, '!', '#ef4444') || `<p class="muted" style="margin:0">${few ? 'Partiyalari kam, aniq xulosa chiqmadi.' : "O'z darajasidan ajralib turadigan xavfli tomoni ko'rinmadi."}</p>`}</div>
      ${show.length ? `<div class="label">Siz va raqib</div><div class="card">${show.map((r) => `<div class="pv-cmp"><b>${esc(r.t)}</b><b style="color:${r.gap >= 40 ? '#22c55e' : r.gap <= -40 ? '#ef4444' : 'var(--muted)'}">${r.gap >= 40 ? `siz +${r.gap}` : r.gap <= -40 ? `u +${-r.gap}` : 'teng'}</b><small>${esc(r.sub)} · siz ${r.me.s}% (${r.me.n}), u ${r.opp.s}% (${r.opp.n})</small></div>`).join('')}</div>` : ''}
      ${styleHtml(o, 'Raqib')}${knowHtml(o, 'Raqib debyutlari')}${worstHtml(o, 'Raqibning eng yomon partiyalari')}${typesHtml()}
      <button class="btn green block" id="pvPlanGo" style="margin-top:12px;min-height:48px">Tayyor variantni doskada ko'rish</button><p class="pv-note">${NOTE}</p>`;
    body().querySelectorAll('[data-tc]').forEach((b) => { b.onclick = () => retype(b.dataset.tc); });
    $('pvPlanGo').onclick = () => out().querySelector('#pvTabs [data-v="deb"]').click();
    if ($('pvAddMe')) $('pvAddMe').onclick = () => { $('pvMe').hidden = false; $('pvMe').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('pv-me-lichess').focus({ preventScroll: true }); };
  };
  // O'zimning kartam: raqibsiz ham ochiladi
  $('pvMine').onclick = async () => {
    let me; try { me = read('me'); } catch (e) { toast(e.message); return; }
    if (!me.lichess && !me.chesscom && !me.fide) { toast('Kamida bitta hisobingizni yozing'); return; }
    store.set(STORE, { ...store.get(STORE, {}), me }); const id = ++job; running = false; stopTwin(); const btn = $('pvMine'); btn.disabled = true; const warns = [];
    out().innerHTML = '<div class="card" style="margin-top:12px"><b id="pvLoad">Partiyalaringiz yuklanmoqda…</b></div>'; out().scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      names = names || await fetch('/board/openings.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      const p = await build(await loadPerson(me, (n) => { if (id === job && $('pvLoad')) $('pvLoad').textContent = `${n} ta partiyangiz yuklandi…`; }, (m) => warns.push(m), { enough: false })); if (id !== job) return;
      if (!p.games.length && !p.fide) throw new Error(warns[0] || 'Partiyalaringiz topilmadi');
      const all = p.prof.all.d; const good = []; const bad = []; const say = (x, c) => `"${x.op}" (${c}): ${x.n} partiyada ${x.s}%`;
      for (const [l, c] of [[p.prof.oW, 'oq'], [p.prof.oB, 'qora']]) for (const x of l.filter((q) => q.n >= 4)) { if (x.d - all >= C.STRONG) good.push([x.d - all, say(x, c)]); else if (x.d - all <= C.WEAK) bad.push([all - x.d, say(x, c)]); }
      for (const z of p.prof.zones) if (z.n >= 6) { if (z.d - all >= C.STRONG) good.push([z.d - all, `${z.t} (${z.sub}): ${z.s}%`]); else if (z.d - all <= C.WEAK) bad.push([all - z.d, `${z.t} (${z.sub}): ${z.s}%`]); }
      const top = (l) => l.sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => x[1]);
      out().innerHTML = `${warns.map((w) => `<p class="pv-warn">⚠️ ${esc(w)}</p>`).join('')}<div style="margin-top:12px">${headHtml(p, p.fide?.name || p.name || 'Siz')}</div>${good.length ? `<div class="label">Kuchli tomonlaringiz</div><div class="card">${tips(top(good), '✓', '#22c55e')}</div>` : ''}${bad.length ? `<div class="label">Ishlash kerak bo'lgan joylar</div><div class="card">${tips(top(bad), '!', '#ef4444')}</div>` : ''}${styleHtml(p, 'Sizning')}${knowHtml(p, 'Debyutlaringiz')}${worstHtml(p, 'Eng yomon partiyalaringiz')}<p class="pv-note">${NOTE}</p>`; haptic('success');
    } catch (e) { if (id === job) out().innerHTML = `<div class="card" style="margin-top:12px">${esc(e.message)}</div>`; } finally { btn.disabled = false; }
  };

  // ----- Debyutlar: tayyor variant va raqib daraxti doskada -----
  let side = 'w'; // men qaysi rangdaman
  const rows = (list) => list.slice(0, 8).map((x) => { const s = C.pct(x); return `<div class="rep"><b>${esc(x.op)}</b><small>${x.n} partiya</small><span class="sc" style="color:${s >= 55 ? '#22c55e' : s <= 45 ? '#ef4444' : 'var(--muted)'}">${s}%</span><div class="wdl"><i style="width:${x.w / x.n * 100}%"></i><i style="width:${x.d / x.n * 100}%"></i><i style="width:${x.l / x.n * 100}%"></i></div></div>`; }).join('') || '<div class="muted">Bu rang bilan partiyalar yo\'q</div>';
  const paintDeb = async () => {
    const oppWhite = side === 'b'; const id = job;
    body().innerHTML = `<div class="seg" id="pvSide"><button data-v="w">Men oq</button><button data-v="b">Men qora</button></div>
      <div class="label">Tayyor variant</div><div class="card"><div class="pv-board"><div id="pvCg"></div></div><div class="pv-ctl"><button class="btn" id="pvPrev" aria-label="Oldingi yurish">‹</button><button class="btn" id="pvNext" aria-label="Keyingi yurish">›</button></div>
      <p class="pv-say" id="pvSay">Variant tayyorlanmoqda, har yurish kompyuterda tekshirilyapti…</p><div class="pv-line" id="pvLine"></div></div>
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
      const say = cur ? cur.by === 'opp' ? `Raqib shunday yuradi: ${cur.n} partiyada, ${cur.share}% hollarda.` : cur.engine ? "Raqib partiyalarida uchramagan. Kompyuter shu yurishni tavsiya qiladi." : `Siz shunday yuring: raqibning shu yerdagi natijasi ${cur.oppScore}% (${cur.n} partiya).${cur.mineN >= 2 ? " O'zingiz ham o'ynagansiz." : ''}` : free ? "Raqibning partiyalaridagi yurishlarni bosib ko'ryapsiz." : line.length ? "› tugmasini bosing: yashil strelka siz uchun, ko'k raqib uchun." : "Bu rangda partiyalar kam, variant chiqmadi. Pastdagi yurishlarni bosib ko'ring.";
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
      <div class="card" id="pvList">${list.slice(0, shown).map((m, i) => `<div class="pv-m"><div class="mb" data-k="${i}"></div><div><b style="color:${m.kind === 'blunder' ? 'var(--bad)' : 'var(--orange)'}">${esc(C.moveNo(m.ply, m.san))}${m.kind === 'blunder' ? '??' : '?'}</b>${m.bestSan ? `<p>Yaxshirog'i: <b style="font-size:14px;color:var(--lime)">${esc(m.bestSan)}</b></p>` : ''}<p>${m.times ? `Shu xatoni ${m.times} marta qilgan` : `${esc(m.vs)}ga qarshi, ${m.white ? 'oq' : 'qora'} bilan`}</p><p>${esc(m.op)}</p>${/^https:\/\/(lichess\.org|www\.chess\.com)\//.test(m.url || '') ? `<a href="/review/" data-livo="${esc(m.game)}">Partiyani LIVO'da ochish</a>` : ''}</div></div>`).join('') || '<div class="muted">Bu bo\'limda xato topilmadi</div>'}</div>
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
