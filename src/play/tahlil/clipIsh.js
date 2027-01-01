/**
 * Partiya videosini alohida jarayonda tayyorlash.
 *
 * Nega: kadr chizish asosiy serverning o'zida bo'lganda kichik serverda sayt va botlar javob bermay qolardi
 * (29-dekabr 10:30 da Render serverni shuning uchun qayta yoqqan). Endi video:
 *   - past muhimlikda ishlaydi (nice): o'yin, dars va sayt birinchi o'rinda;
 *   - xotirasi jarayon yopilishi bilan to'liq qaytadi;
 *   - xotirasi yetmay o'chib qolsa ham server ishlayveradi, xabar rasm bilan ketadi.
 */
const { fork } = require('child_process');
const os = require('os');

if (process.argv[2] === 'klip-ishchi' && process.send) {
  try { os.setPriority(19); } catch (_) { /* ruxsat bo'lmasa odatdagidek */ }
  // Xotira yetmasa tizim serverni emas, shu jarayonni o'chirsin (ffmpeg ham shu qiymatni oladi)
  try { require('fs').writeFileSync('/proc/self/oom_score_adj', '800'); } catch (_) { /* muhim emas */ }
  process.on('disconnect', () => process.exit(1)); // server qayta yonsa yetim qolmasin
  process.once('message', async ({ record, opt }) => {
    const reply = (m) => process.send(m, () => process.exit(0));
    try {
      const C = require('./clip'); const k0 = C.scale(); const r = await C.render(record, opt);
      reply({ ok: r, scale: C.scale() === k0 ? null : C.scale() });
    } catch (e) { reply({ err: e.message }); }
  });
} else {
  let limit = Infinity; // server sust bo'lsa keyingi video kichikroq bo'ladi
  const render = (record, opt = {}) => new Promise((resolve, reject) => {
    const env = { ...process.env }; for (const k of Object.keys(env)) if (/TOKEN|SECRET|KEY|PASSWORD/i.test(k)) delete env[k]; // videoga kalitlar kerak emas
    const p = fork(__filename, ['klip-ishchi'], { serialization: 'advanced', env, execArgv: ['--max-old-space-size=160'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'], detached: true, windowsHide: true });
    let done = false; const stop = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch (_) { p.kill('SIGKILL'); } }; // ffmpeg bilan birga
    const t = setTimeout(() => end(new Error('video juda uzoq tayyorlandi')), (opt.timeout || 90000) + 40000);
    const end = (err, v) => { if (done) return; done = true; clearTimeout(t); if (err) { stop(); reject(err); } else resolve(v); };
    p.on('error', end); p.on('exit', (c, s) => end(new Error(`video jarayoni yopildi (${s || c})`)));
    p.once('message', (m) => { if (m.scale) limit = m.scale; if (m.ok) end(null, m.ok); else end(new Error(m.err)); });
    p.send({ record, opt: { ...opt, maxScale: Math.min(opt.maxScale ?? 9, limit) } }, (e) => { if (e) end(e); });
  });
  module.exports = { render };
}
