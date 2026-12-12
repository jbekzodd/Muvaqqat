// LIVO tahlil doskasi — yurishlar daraxti, PGN o'qish/yozish va baholash.
// Brauzerda ham, testlarda ham ishlaydi: Chess klassi tashqaridan beriladi.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const epdOf = (fen) => fen.split(' ').slice(0, 4).join(' ');
export const plyOfFen = (fen) => {
  const p = fen.split(' ');
  return ((Number(p[5]) || 1) - 1) * 2 + (p[1] === 'b' ? 1 : 0);
};

// Baho oqlar nuqtai nazaridan santipeshkada; mat ±10000 (Lichess formulasi)
export const winChance = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);
export const moveAccuracy = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
export const fmtScore = (e) => {
  if (!e) return '';
  if (e.mate !== null && e.mate !== undefined) return (e.mate > 0 ? '#' : '#-') + Math.abs(e.mate);
  return (e.cp >= 0 ? '+' : '') + (e.cp / 100).toFixed(1);
};

export function createTree(Chess, startFen = START_FEN) {
  let uid = 0;
  const node = (parent, move, fen) => ({
    id: ++uid, parent, children: [], fen,
    ply: parent ? parent.ply + 1 : plyOfFen(fen),
    san: move ? move.san : null,
    uci: move ? move.from + move.to + (move.promotion || '') : null,
    from: move ? move.from : null, to: move ? move.to : null, color: move ? move.color : null,
    ev: null, kind: null, loss: null, comment: ''
  });
  const root = node(null, null, new Chess(startFen).fen());
  const byId = new Map([[root.id, root]]);

  const t = {
    root, byId,
    // Yurish qo'shish (bor bo'lsa o'shani qaytaradi). move: SAN matni yoki {from,to,promotion}
    play(parent, move) {
      const c = new Chess(parent.fen);
      let m;
      if (typeof move === 'string') {
        const san = move.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/[!?]+$/, '');
        m = c.move(san);
      } else m = c.move({ from: move.from, to: move.to, promotion: move.promotion || undefined });
      if (!m) throw new Error('illegal');
      const uci = m.from + m.to + (m.promotion || '');
      const old = parent.children.find((x) => x.uci === uci);
      if (old) return old;
      const n = node(parent, m, c.fen());
      parent.children.push(n); byId.set(n.id, n);
      return n;
    },
    isMain(n) { for (let x = n; x.parent; x = x.parent) if (x.parent.children[0] !== x) return false; return true; },
    mainline() { const out = []; let n = root; while (n.children[0]) { n = n.children[0]; out.push(n); } return out; },
    lineEnd(n) { while (n.children[0]) n = n.children[0]; return n; },
    path(n) { const out = []; for (let x = n; x; x = x.parent) out.unshift(x); return out; },
    // Variantni asosiy yo'lga aylantirish (barcha shoxlanishlarda)
    promote(n) {
      for (let x = n; x.parent; x = x.parent) {
        const sib = x.parent.children; const i = sib.indexOf(x);
        if (i > 0) { sib.splice(i, 1); sib.unshift(x); }
      }
    },
    remove(n) {
      if (!n.parent) return null;
      const sib = n.parent.children; sib.splice(sib.indexOf(n), 1);
      const drop = (x) => { byId.delete(x.id); x.children.forEach(drop); };
      drop(n);
      return n.parent;
    }
  };
  return t;
}

// ---------------- PGN ----------------
export function parsePgn(Chess, text) {
  const headers = {};
  const body = String(text || '').replace(/\r/g, '')
    .replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => { headers[k] = v.replace(/\\(.)/g, '$1'); return ''; });
  const tree = createTree(Chess, headers.FEN || START_FEN);
  const re = /\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|\d+\.(?:\.\.)?|\.\.\.|1-0|0-1|1\/2-1\/2|\*|[^\s(){};$]+/g;
  let n = tree.root; const stack = []; let tok; let count = 0;
  while ((tok = re.exec(body))) {
    const s = tok[0];
    if (s[0] === '{') { if (n !== tree.root) n.comment = (n.comment ? n.comment + ' ' : '') + s.slice(1, -1).trim(); continue; }
    if (s[0] === ';' || s[0] === '$' || /^\d+\.(\.\.)?$/.test(s) || s === '...' || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(s)) continue;
    if (s === '(') { stack.push(n); if (n.parent) n = n.parent; continue; }
    if (s === ')') { if (stack.length) n = stack.pop(); continue; }
    if (/^[!?]+$/.test(s)) continue;
    try { n = tree.play(n, s); count++; } catch (_) {
      throw new Error(`"${s}" yurishini o'qib bo'lmadi`);
    }
  }
  return { tree, headers, count };
}

const tokNum = (m, need) => {
  const p = m.ply - 1; const num = Math.floor(p / 2) + 1;
  if (m.color === 'w') return `${num}. ${m.san}`;
  return need ? `${num}... ${m.san}` : m.san;
};
const emit = (first, out) => {
  let need = true; let m = first;
  while (m) {
    out.push(tokNum(m, need)); need = false;
    if (m.comment) { out.push(`{ ${m.comment.replace(/}/g, ')')} }`); need = true; }
    if (m.parent.children[0] === m) {
      for (const s of m.parent.children.slice(1)) { const v = []; emit(s, v); out.push('(' + v.join(' ') + ')'); need = true; }
    }
    m = m.children[0];
  }
};
export function toPgn(tree, headers = {}) {
  const h = { Event: 'LIVO tahlil', Site: 'LIVO Chess', ...headers };
  if (tree.root.fen !== START_FEN) { h.SetUp = '1'; h.FEN = tree.root.fen; }
  const out = [];
  if (tree.root.children[0]) emit(tree.root.children[0], out);
  const head = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '\\$&')}"]`).join('\n');
  return head + '\n\n' + (out.join(' ') + ' *').trim();
}

// ---------------- Yurish bahosi ----------------
// Yurish oldidan va keyingi baho bo'lsa: eng yaxshi / yaxshi / noaniqlik / xato / qo'pol xato
export function classify(n, isBook) {
  if (!n.parent) return;
  if (isBook && isBook(n)) { n.kind = 'book'; n.loss = 0; return; }
  const a = n.parent.ev, b = n.ev;
  if (!a || !b) return;
  const white = n.color === 'w';
  const before = white ? winChance(a.cp) : 100 - winChance(a.cp);
  const after = white ? winChance(b.cp) : 100 - winChance(b.cp);
  const loss = Math.max(0, before - after);
  let kind = 'good';
  if (a.best && n.uci === a.best) kind = 'best';
  else if (loss >= 30) kind = 'blunder';
  else if (loss >= 20) kind = 'mistake';
  else if (loss >= 10) kind = 'inaccuracy';
  n.kind = kind; n.loss = loss;
}

export function accuracy(nodes, color) {
  const list = nodes.filter((n) => n.color === color && n.loss !== null && n.kind);
  if (!list.length) return null;
  const count = (k) => list.filter((n) => n.kind === k).length;
  return {
    acc: list.reduce((s, n) => s + moveAccuracy(n.loss), 0) / list.length,
    inaccuracy: count('inaccuracy'), mistake: count('mistake'), blunder: count('blunder'), best: count('best')
  };
}

// Engine "info" qatorini o'qish. Baho oqlar nuqtai nazaridan qaytadi.
export function parseInfo(line, fen) {
  if (!line.startsWith('info') || !line.includes(' pv ') || / (upper|lower)bound/.test(line)) return null;
  const depth = Number((line.match(/ depth (\d+)/) || [])[1] || 0);
  const k = Number((line.match(/ multipv (\d+)/) || [])[1] || 1);
  const cp = line.match(/ score cp (-?\d+)/); const mate = line.match(/ score mate (-?\d+)/);
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  const pv = line.split(' pv ')[1].trim().split(/\s+/);
  let ev;
  if (mate) { const m = Number(mate[1]); ev = { cp: sign * (m > 0 ? 10000 - m : -10000 - m), mate: sign * m }; }
  else if (cp) ev = { cp: sign * Number(cp[1]), mate: null };
  else return null;
  return { k, depth, ...ev, pv, best: pv[0] };
}
