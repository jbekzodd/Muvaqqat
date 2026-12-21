/**
 * Video vaqt chizig'i (sof funksiya, test qilinadi).
 * Butun partiya ≤ ~15 soniyaga sig'adi: oddiy yurishlar tez, asosiy lahzalar sekin,
 * oxirida natija kartasi. Juda uzun partiyada oddiy yurishlar guruhlab o'tkaziladi.
 *
 * Qaytaradi: [{ type: 'intro'|'ply'|'outro', ply?, dur (s), key? }]
 */
const INTRO = 0.9;
const OUTRO = 3.2;
const KEY = 1.7;
const MIN_STEP = 0.08;
const MAX_STEP = 0.34;

const build = (nPlies, keyPlies = [], total = 15) => {
  const keys = new Set(keyPlies.filter((p) => p >= 0 && p < nPlies));
  const segs = [{ type: 'intro', dur: INTRO }];
  const normal = nPlies - keys.size;
  const rest = Math.max(1.5, total - INTRO - OUTRO - KEY * keys.size);
  let per = normal ? rest / normal : 0;
  // Juda qisqa bo'lsa — bir nechta yurish bitta qadamda (oxirgisi animatsiya bilan)
  let group = 1;
  if (normal && per < MIN_STEP) { group = Math.ceil(MIN_STEP / per); per = (rest / normal) * group; }
  per = Math.min(MAX_STEP, per);
  let pending = 0;
  for (let p = 0; p < nPlies; p++) {
    if (keys.has(p)) { pending = 0; segs.push({ type: 'ply', ply: p, dur: KEY, key: true }); continue; }
    pending++;
    const nextIsKey = keys.has(p + 1);
    if (pending >= group || nextIsKey || p === nPlies - 1) {
      segs.push({ type: 'ply', ply: p, dur: per, key: false, skip: pending - 1 });
      pending = 0;
    }
  }
  segs.push({ type: 'outro', dur: OUTRO });
  return segs;
};

const duration = (segs) => segs.reduce((a, s) => a + s.dur, 0);

module.exports = { build, duration, INTRO, OUTRO, KEY };
