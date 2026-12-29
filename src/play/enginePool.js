/**
 * Bir nechta Stockfish'ni boshqaradigan navbat.
 *
 * - Har Stockfish alohida jarayon; soni sozlamadan olinadi (size). Birinchisi doim tayyor,
 *   qolganlari kerak bo'lganda ochiladi va bekor tursa yopiladi: xotira behuda band bo'lmaydi.
 * - Muhimlik: 0 — jonli o'yindagi bot yurishi, 1 — javob kutayotgan o'quvchi, 2 — partiya tahlili.
 *   Dvigatel 2 ta va undan ko'p bo'lsa, tahlil bittasini doim jonli o'yinlarga bo'sh qoldiradi (lowMax).
 * - Bitta partiyaning pozitsiyalari (key) imkon bo'lsa o'sha dvigatelga boradi: xotirasidagi hisob saqlanadi.
 * - Osilgan yoki o'chgan dvigatel yopiladi, o'rniga yangisi ochiladi, topshiriq boshqasida bir marta qaytariladi.
 *
 * Bu fayl UCI jarayonini qanday ochishni bilmaydi: launch(onLine, onExit) tashqaridan beriladi (test uchun ham qulay).
 * launch qaytaradi: Promise<{ send(cmd), kill() }> — dvigatel "readyok" degandan keyin.
 */
const PRI = { LIVE: 0, ASK: 1, LOW: 2 };

const createPool = ({ size = 1, lowMax = Math.max(1, size - 1), launch, idleMs = 5 * 60000, stopGraceMs = 3000, coolMs = 60000, canGrow = () => true, log = {} }) => {
  const workers = new Set(); // { send, kill, job, key, starting, idleTimer }
  const waiting = [];        // muhimlik, keyin kelish tartibida
  let restarts = 0; let coolUntil = 0; let seq = 0;

  const drop = (w, why) => {
    if (!workers.delete(w)) return;
    clearTimeout(w.idleTimer);
    try { w.kill?.(); } catch (_) { /* allaqachon o'chgan */ }
    const job = w.job; w.job = null;
    if (job) {
      clearTimeout(job.stopT); clearTimeout(job.killT);
      restarts += 1; log.warn?.(`Stockfish to'xtadi (${why}) — yangisi ochiladi`);
      if (job.tries < 2) insert(job); else job.resolve(null);
    }
    pump();
  };

  // Bitta dvigatel doim qoladi, qolganlari bekor tursa yopiladi
  const park = (w) => {
    clearTimeout(w.idleTimer);
    w.idleTimer = setTimeout(() => { if (!w.job && workers.size > 1) drop(w, 'bekor'); }, idleMs);
    w.idleTimer.unref?.();
  };

  const finish = (w, result) => {
    const job = w.job; w.job = null;
    clearTimeout(job.stopT); clearTimeout(job.killT);
    park(w);
    job.resolve(result);
    pump();
  };

  const assign = (w, job) => {
    clearTimeout(w.idleTimer);
    w.job = job; job.tries += 1;
    const onLine = job.begin();
    w.onLine = (line) => { const r = onLine(line); if (r !== undefined) finish(w, r); };
    // Vaqtida tugamasa avval "stop" deymiz, unga ham javob bo'lmasa dvigatel osilgan hisoblanadi
    job.stopT = setTimeout(() => {
      w.send('stop');
      job.killT = setTimeout(() => drop(w, 'osilib qoldi'), stopGraceMs);
    }, job.softMs);
    const other = !job.key || w.key !== job.key;
    w.key = job.key;
    for (const c of job.commands({ fresh: other })) w.send(c);
  };

  const grow = () => {
    const w = { job: null, key: null, starting: true, onLine: null, idleTimer: null };
    workers.add(w);
    let gone = false;
    const p = launch((line) => { if (w.job && w.onLine && !gone) w.onLine(line); }, (why) => { gone = true; if (!w.starting) drop(w, why); });
    w.ready = p.then((h) => {
      w.send = h.send; w.kill = h.kill; w.starting = false;
      if (gone) { drop(w, 'ishga tushishi bilan o\'chdi'); throw new Error('Stockfish ishga tushmadi'); }
      park(w);
      pump();
    }).catch((err) => {
      workers.delete(w);
      coolUntil = Date.now() + coolMs; // qo'shimcha dvigatelni har so'rovda qayta-qayta ochmaymiz
      log.warn?.(`Stockfish: ${err.message}`);
      // Boshqa dvigatel bo'lmasa kutayotganlar abadiy qolmasin
      if (!workers.size) for (const j of waiting.splice(0)) j.reject(err);
      throw err;
    });
    w.ready.catch(() => {});
    return w;
  };

  const lowBusy = () => [...workers].filter((w) => w.job?.pri === PRI.LOW).length;
  const next = (low) => waiting.findIndex((j) => j.pri < PRI.LOW || low);

  function pump() {
    for (;;) {
      const i = next(lowBusy() < lowMax);
      if (i < 0) return;
      const job = waiting[i];
      const free = [...workers].filter((w) => !w.starting && !w.job);
      const w = free.find((x) => job.key && x.key === job.key) || free.find((x) => !x.key) || free[0];
      if (!w) break;
      waiting.splice(i, 1);
      assign(w, job);
    }
    // Bo'sh dvigatel yo'q: kutayotganlar soni ochilayotganlardan ko'p bo'lsa, yana bittasini ochamiz
    const starting = [...workers].filter((w) => w.starting).length;
    const wants = Math.min(waiting.length, waiting.filter((j) => j.pri < PRI.LOW).length + Math.max(0, lowMax - lowBusy()));
    if (wants > starting && workers.size < size && (!workers.size || (Date.now() >= coolUntil && canGrow(workers.size)))) { grow(); pump(); }
  }

  function insert(job) {
    // Qaytarilgan topshiriq o'z o'rniga (seq bo'yicha) qaytadi
    const at = waiting.findIndex((j) => j.pri > job.pri || (j.pri === job.pri && j.seq > job.seq));
    if (at < 0) waiting.push(job); else waiting.splice(at, 0, job);
  }

  /**
   * begin() → qator qabul qiluvchi: natija tayyor bo'lsa uni qaytaradi, bo'lmasa undefined
   * commands({ fresh }) → dvigatelga yuboriladigan buyruqlar; softMs — shundan keyin "stop"
   */
  const run = ({ pri = PRI.ASK, key = null, begin, commands, softMs }) => new Promise((resolve, reject) => {
    insert({ pri, key, begin, commands, softMs, resolve, reject, tries: 0, seq: seq++ });
    pump();
  });

  // Ortiqcha bo'sh dvigatellarni darrov yopadi (xotira boshqa ishga kerak bo'lganda). all: oxirgi bo'shini ham;
  // keyingi topshiriq kelsa, dvigatel o'zi qayta ochiladi
  const trim = (all = false) => { for (const w of [...workers]) if ((all || workers.size > 1) && !w.job && !w.starting) drop(w, 'bekor'); };

  const start = () => {
    const w = [...workers][0] || grow();
    return w.ready;
  };

  return {
    run, start, trim, size, lowMax,
    stats: () => ({ size, live: [...workers].filter((w) => !w.starting).length, busy: [...workers].filter((w) => w.job).length, waiting: waiting.length, restarts }),
    close: () => { for (const w of [...workers]) { workers.delete(w); clearTimeout(w.idleTimer); if (w.job) { clearTimeout(w.job.stopT); clearTimeout(w.job.killT); } try { w.kill?.(); } catch (_) { /* e'tiborsiz */ } } }
  };
};

module.exports = { createPool, PRI };
