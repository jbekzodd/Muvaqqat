const express = require('express');
const logger = require('../utils/logger');

/**
 * Stockfish 18 (lite, bitta oqim, WASM) — brauzerda ishlaydi.
 * Worker skripti sahifa bilan bir manzildan ochilishi shart, shuning uchun
 * fayllarni unpkg'dan bir marta olib, xotirada saqlab o'zimiz beramiz:
 *   /engine/sf18.js   va   /engine/sf18.wasm
 */

const VERSION = '18.0.8';
const SRC = `https://unpkg.com/stockfish@${VERSION}/bin/stockfish-18-lite-single`;
const FILES = {
  'sf18.js': { url: `${SRC}.js`, type: 'application/javascript' },
  'sf18.wasm': { url: `${SRC}.wasm`, type: 'application/wasm' }
};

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

module.exports = router;
