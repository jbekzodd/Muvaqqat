// Bir nechta Stockfish: navbat, muhimlik, osilgan dvigatel. Haqiqiy dvigatel o'rnida soxtasi ishlaydi.
const { createPool, PRI } = require('../src/play/enginePool');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Soxta dvigatel: "go <ms>" ga shuncha vaqtdan keyin javob beradi; hang — umuman javob bermaydi, die — o'chib qoladi
const farm = (rules = {}) => {
  const f = { made: 0, killed: 0, log: [], fail: false };
  f.launch = async (onLine, onExit) => {
    if (f.fail) throw new Error('ochilmadi');
    const n = ++f.made; const rule = rules[n];
    let t;
    return {
      send: (cmd) => {
        f.log.push([n, cmd]);
        const m = /^go (\d+)/.exec(cmd);
        if (!m || rule === 'hang') return;
        if (rule === 'die') { setTimeout(() => onExit(1), 5); return; }
        t = setTimeout(() => onLine('bestmove e2e4'), Number(m[1]));
      },
      kill: () => { clearTimeout(t); f.killed += 1; }
    };
  };
  return f;
};
const job = (ms, extra = {}) => ({ softMs: 1000, begin: () => (l) => (l.startsWith('bestmove') ? l.split(' ')[1] : undefined), commands: () => [`go ${ms}`], ...extra });
const pools = [];
const make = (o) => { const p = createPool(o); pools.push(p); return p; };
afterEach(() => { for (const p of pools.splice(0)) p.close(); });

test('uchta so\'rovga uchta dvigatel: bir-birini kutmaydi', async () => {
  const f = farm(); const p = make({ size: 3, launch: f.launch });
  const t0 = Date.now();
  expect(await Promise.all([p.run(job(100)), p.run(job(100)), p.run(job(100))])).toEqual(['e2e4', 'e2e4', 'e2e4']);
  expect(Date.now() - t0).toBeLessThan(250);
  expect(f.made).toBe(3);
});

test('dvigatel faqat kerak bo\'lganda ochiladi', async () => {
  const f = farm(); const p = make({ size: 4, launch: f.launch });
  await p.start();
  await p.run(job(5)); await p.run(job(5)); await p.run(job(5));
  expect(f.made).toBe(1);
});

test('tahlil bittasini jonli o\'yinga bo\'sh qoldiradi', async () => {
  const f = farm(); const p = make({ size: 2, launch: f.launch });
  const low = [1, 2, 3].map(() => p.run(job(150, { pri: PRI.LOW })));
  await wait(20);
  const t0 = Date.now();
  await p.run(job(10, { pri: PRI.LIVE }));
  expect(Date.now() - t0).toBeLessThan(100);
  await Promise.all(low);
});

test('bitta dvigatelda ham bot yurishi navbat boshiga o\'tadi, tenglar kelish tartibida', async () => {
  const f = farm(); const p = make({ size: 1, launch: f.launch }); const done = [];
  const go = (n, pri) => p.run(job(10, { pri })).then(() => done.push(n));
  await Promise.all([go('t1', PRI.LOW), go('t2', PRI.LOW), go('t3', PRI.LOW), go('savol', PRI.ASK), go('bot', PRI.LIVE)]);
  expect(done.indexOf('bot')).toBeLessThan(done.indexOf('savol'));
  expect(done.indexOf('savol')).toBeLessThan(done.indexOf('t2'));
  expect(done.indexOf('t2')).toBeLessThan(done.indexOf('t3'));
});

test.each(['hang', 'die'])('dvigatel %s bo\'lsa: yangisi ochiladi, so\'rov javobsiz qolmaydi, navbat davom etadi', async (rule) => {
  const f = farm({ 1: rule }); const p = make({ size: 1, launch: f.launch, stopGraceMs: 30 });
  const r = await Promise.all([p.run(job(5, { softMs: 30 })), p.run(job(5, { softMs: 300 }))]);
  expect(r).toEqual(['e2e4', 'e2e4']);
  expect(f.made).toBe(2);
  expect(p.stats().restarts).toBe(1);
});

test('ikki marta osilsa null qaytadi, abadiy kutmaydi', async () => {
  const f = farm({ 1: 'hang', 2: 'hang' }); const p = make({ size: 1, launch: f.launch, stopGraceMs: 20 });
  expect(await p.run(job(5, { softMs: 20 }))).toBe(null);
  expect(await p.run(job(5))).toBe('e2e4');
});

test('dvigatel umuman ochilmasa xato beradi, keyingi so\'rovda qayta urinadi', async () => {
  const f = farm(); f.fail = true; const p = make({ size: 2, launch: f.launch });
  await expect(p.run(job(5))).rejects.toThrow('ochilmadi');
  f.fail = false;
  expect(await p.run(job(5))).toBe('e2e4');
});

test('xotira yetmasa qo\'shimcha dvigatel ochilmaydi, navbat bilan ishlaydi', async () => {
  const f = farm(); const p = make({ size: 4, launch: f.launch, canGrow: () => false });
  await Promise.all([1, 2, 3].map(() => p.run(job(5))));
  expect(f.made).toBe(1);
});

test('bitta partiya o\'z dvigatelida qoladi; bekor turganlari yopiladi, bittasi qoladi', async () => {
  const f = farm(); const p = make({ size: 3, lowMax: 3, launch: f.launch, idleMs: 60 }); const at = {};
  const seq = async (key) => { for (let i = 0; i < 4; i++) await p.run(job(5, { pri: PRI.LOW, key, commands: () => [`go 5 ${key}`] })); };
  await Promise.all(['a', 'b', 'c'].map(seq));
  for (const [n, c] of f.log) { const k = c.split(' ')[2]; (at[k] = at[k] || new Set()).add(n); }
  expect(Object.values(at).map((s) => s.size)).toEqual([1, 1, 1]);
  await wait(200);
  expect(p.stats().live).toBe(1);
});

test('trim bo\'sh dvigatellarni yopadi, ishlayotganiga tegmaydi', async () => {
  const f = farm(); const p = make({ size: 3, launch: f.launch });
  await Promise.all([1, 2, 3].map(() => p.run(job(10))));
  const busy = p.run(job(60)); p.trim();
  expect(p.stats().live).toBe(1);
  expect(await busy).toBe('e2e4');
});

test('trim(all) oxirgi bo\'sh dvigatelni ham yopadi, keyingi topshiriq uni qayta ochadi', async () => {
  const f = farm(); const p = make({ size: 1, launch: f.launch });
  await p.run(job(5)); p.trim(true); expect(p.stats().live).toBe(0);
  expect(await p.run(job(5))).toBe('e2e4'); expect(p.stats().live).toBe(1);
  const busy = p.run(job(40)); p.trim(true); expect(await busy).toBe('e2e4');
});

test('xotira hisobi: 512 MB serverda 3 ta dvigatel sig\'adi, 4-si ochilmaydi', () => {
  const { fits } = require('../src/play/engine');
  const MB = 1048576; const lim = 512 * MB; const rss = 130 * MB;
  expect(fits(2, rss, lim)).toBe(true);
  expect(fits(3, rss, lim)).toBe(false);
});
