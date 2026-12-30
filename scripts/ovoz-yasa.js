// Ilova tovushlarini yaratadi: public/play/sfx/*.mp3 (manba: src/play/tahlil/sound.js)
const S = require('../src/play/tahlil/sound'); const V = require('../src/play/tahlil/video');
S.writeFiles(V.ffmpegPath()).then((r) => console.log(r.map(([n, b]) => `${n} ${Math.round(b / 1024)} KB`).join(', ')));
