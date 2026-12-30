// Tomoshabinlar: har o'yinni kimlar ko'rib turibdi. O'yinchilarning o'zi sanalmaydi, kirmagan odamlar "mehmon" bo'lib sanaladi.
const { publicPlayer } = require('./players');
let D = null; const wait = new Map();
const setup = (d) => { D = d; };
const gather = (id, g) => {
  const seen = new Map(); let mehmon = 0;
  for (const ws of D?.rooms.get(id) || []) { if (!ws.player) { mehmon++; continue; } if (g && D.games.colorOf(g, ws.player.id)) continue; seen.set(ws.player.id, ws.player); }
  return { n: seen.size + mehmon, mehmon, list: [...seen.values()] };
};
const live = new Map(); // id -> oxirgi son
const count = (id) => live.get(id) || 0;
// Bir necha odam birdan kirsa ham xabar bitta ketadi
const changed = (id) => {
  if (!D || !id || wait.has(id)) return;
  const t = setTimeout(async () => {
    wait.delete(id); const set = D.rooms.get(id); if (!set?.size) { D.rooms.delete(id); live.delete(id); return; }
    const g = await D.games.get(id).catch(() => null); if (!g) return; const w = gather(id, g); live.set(id, w.n);
    const msg = { t: 'tomosha', id, n: w.n, mehmon: w.mehmon, list: w.list.slice(0, 50).map(publicPlayer) }; for (const ws of set) D.send(ws, msg);
  }, 250); t.unref?.(); wait.set(id, t);
};
module.exports = { setup, changed, count, gather };
