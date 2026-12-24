const express = require('express');
const logger = require('../utils/logger');

/**
 * Stockfish 19 (lite, bitta oqim, WASM) — brauzerda ishlaydi.
 * Worker skripti sahifa bilan bir manzildan ochilishi shart, shuning uchun
 * fayllarni unpkg'dan bir marta olib, xotirada saqlab o'zimiz beramiz:
 *   /engine/sf19.js   va   /engine/sf19.wasm
 * Eski sf18 manzillari ham qoladi: telefonda saqlanib qolgan sahifalar va zaxira uchun.
 */

const { ENGINES, srcOf } = require('../play/engine');
const FILES = {};
for (const e of ENGINES) {
  FILES[`sf${e.major}.js`] = { url: `${srcOf(e)}.js`, type: 'application/javascript' };
  FILES[`sf${e.major}.wasm`] = { url: `${srcOf(e)}.wasm`, type: 'application/wasm' };
}

const cache = new Map(); // nom -> Promise<Buffer>

const load = (name) => {
  if (!cache.has(name)) {
    const p = fetch(FILES[name].url).then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    });
    p.catch((e) => { cache.delete(name); logger.warn(`Stockfish fayli olinmadi (${name}): ${e.message}`); });
    cache.set(name, p);
  }
  return cache.get(name);
};

const router = express.Router();

router.get('/:name', async (req, res) => {
  const f = FILES[req.params.name];
  if (!f) return res.status(404).end();
  try {
    const buf = await load(req.params.name);
    res.set({ 'Content-Type': f.type, 'Cache-Control': 'public, max-age=2592000, immutable' });
    res.send(buf);
  } catch (_) {
    res.status(502).send('Engine unavailable');
  }
});

router.FILES = FILES; // test uchun
module.exports = router;
