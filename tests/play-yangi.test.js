// Yangi bo'limlar: eslatma, profil va karta, repertuar, tomoshabin izohi, donalar to'plami
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_KEY ||= 'test-key';
process.env.BOT_TOKEN ||= '123456:TEST';
process.env.ESLATMA = '1';
const fs = require('fs'); const path = require('path');
const mockKv = new Map(); const mockLog = new Set();
jest.mock('../src/services/kv', () => ({
  get: async (ns, k) => mockKv.get(`${ns}:${k}`) ?? null, put: async (ns, k, d) => { mockKv.set(`${ns}:${k}`, JSON.parse(JSON.stringify(d))); },
  many: async (ns, ks) => new Map(ks.filter((k) => mockKv.has(`${ns}:${k}`)).map((k) => [String(k), mockKv.get(`${ns}:${k}`)])),
  all: async (ns) => [...mockKv].filter(([k]) => k.startsWith(ns + ':')).map(([k, data]) => ({ key: k.slice(ns.length + 1), data }))
}));
jest.mock('../src/config/database', () => ({ supabase: { from: () => ({ insert: async ({ key }) => (mockLog.has(key) ? { error: { code: '23505' } } : (mockLog.add(key), { error: null })) }) } }));
const E = require('../src/play/eslatma'); const KIT = require('../public/play/play-kit.js'); const K = require('../public/play/kartalar.js');
beforeEach(() => { mockKv.clear(); mockLog.clear(); });

describe('kunlik eslatma', () => {
  test("ketma-ket kunlar: ertasi kuni oshadi, bir kun tashlansa boshidan, bir kunda ikki marta sanalmaydi", () => {
    let x = E.keldi(null, '2026-12-01'); expect(x.s).toBe(1); x = E.keldi(x, '2026-12-01'); expect(x.s).toBe(1);
    x = E.keldi(x, '2026-12-02'); expect(x.s).toBe(2); x = E.keldi(x, '2026-12-04'); expect(x.s).toBe(1);
  });
  test("bugun kirgan, o'chirgan yoki botda yo'q odamga yozilmaydi; oralatib yoziladi, oxiri to'xtaydi", () => {
    const x = { d: '2026-12-01', s: 1, tg: 5 };
    expect(E.tanla(x, '2026-12-01')).toBeNull(); expect(E.tanla({ ...x, off: true }, '2026-12-02')).toBeNull(); expect(E.tanla({ ...x, tg: -7 }, '2026-12-02')).toBeNull();
    const kunlar = []; for (let i = 0; i < 90; i++) if (E.tanla(x, E.kun(Date.parse('2026-12-01') + i * 864e5))) kunlar.push(i); expect(kunlar).toEqual(E.KUNLAR);
  });
  test("matn qoidalari: tugma 24 belgidan oshmaydi, bitta undov, narx va Step yo'q, rasmi bor", () => {
    const hammasi = [...Object.values(E.BOSQICH).flatMap((f) => f(12)), E.debyut(3)];
    for (const m of hammasi) { expect([...m.tugma].length).toBeLessThanOrEqual(24); expect((m.matn.match(/!/g) || []).length).toBeLessThanOrEqual(1); expect(m.matn).not.toMatch(/so'm|\$|Step|BEKZODCHESS/i); expect(fs.existsSync(path.join(__dirname, `../public/play/eslatma/${m.rasm}.jpg`))).toBe(true); }
  });
  test("kuniga bitta: ikkinchi ishga tushishda takrorlanmaydi; botni to'xtatgan odam o'chiriladi", async () => {
    const now = Date.now(); const kecha = E.kun(now - 864e5); mockKv.set('tashrif:a', { d: kecha, s: 1, tg: 11 }); mockKv.set('tashrif:b', { d: kecha, s: 1, tg: 12 }); mockKv.set('tashrif:c', { d: E.kun(now), s: 1, tg: 13 });
    const got = []; const telegram = { sendPhoto: async (tg, p, o) => { if (tg === 12) { const e = new Error('blocked'); e.response = { error_code: 403 }; throw e; } got.push([tg, o.reply_markup.inline_keyboard[0][0].web_app.url]); } };
    const opt = { telegram, base: 'https://x.uz', now, pauza: 0 }; expect(await E.tick(opt)).toEqual({ yuborildi: 1 }); expect(await E.tick(opt)).toEqual({ yuborildi: 0 });
    expect(got).toEqual([[11, 'https://x.uz/play/#v=plan']]); expect(mockKv.get('tashrif:b').off).toBe(true);
  });
});

describe('profil va karta', () => {
  const PR = require('../src/play/profil');
  test("ism majburiy, faqat harf; viloyat faqat O'zbekistonda; bayroq avval O'zbekiston", async () => {
    await expect(PR.save('p1', { ism: '' })).rejects.toThrow(); await expect(PR.save('p1', { ism: '<b>x</b>' })).rejects.toThrow();
    const r = await PR.save('p1', { ism: 'Ali', fam: "G'aniyev", yil: 2012, davlat: 'KZ', viloyat: 'Toshkent' }); expect(r.name).toBe("Ali G'aniyev"); expect(r.d.viloyat).toBeNull();
    expect(PR.pub({ id: 'yangi', rating: 1500, games: 0 }).davlat).toBe('UZ');
  });
  test("tug'ilgan yil hammaga ko'rinadigan qismga tushmaydi", async () => { await PR.save('p2', { ism: 'Ali', yil: 2012, davlat: 'UZ' }); expect(JSON.stringify(PR.pub({ id: 'p2', rating: 1500, games: 0 }))).not.toContain('2012'); });
  test("Max foni oddiy o'yinchiga ochilmaydi", () => { expect(() => PR.setFon('p3', 'koinot', 'free')).toThrow(); expect(() => PR.setFon('p3', 'orol', 'free')).toThrow(); });
  test("3 tadan kam partiyada qobiliyat raqami chiqmaydi", () => { expect(PR.kuch([{ acc: 90 }])).toEqual({ n: 1, need: 3 }); });
  test("unvon 10 o'yindan keyin va reytingga qarab", () => { expect(K.unvonOf(2300, 5)).toBeNull(); expect(K.unvonOf(2300, 10).n).toBe('LIVO grossmeysteri'); expect(K.unvonOf(1000, 10).n).toBe('Shogird'); });
});

test("repertuar: noto'g'ri yurish saqlanmaydi, xatosiz o'tsa oraliq uzayadi, xatoda qaytadan", async () => {
  const R = require('../src/play/repertuar'); await expect(R.save('r1', { moves: ['e4', 'e4'] })).rejects.toThrow();
  let l = await R.save('r1', { nom: 'Italyan', rang: 'w', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] }); const id = l[0].id;
  await expect(R.save('r1', { rang: 'w', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] })).rejects.toThrow();
  l = await R.result('r1', id, { ok: true }); l = await R.result('r1', id, { ok: true }); expect(l[0].daraja).toBe(2); expect(l[0].keyin).toBeGreaterThan(Date.now() + 864e5);
  l = await R.result('r1', id, { ok: false }); expect(l[0].daraja).toBe(0);
});

test("tomoshabin izohi: yurish aytish to'xtatiladi, oddiy gap o'tadi", () => {
  for (const t of ['Nf3 yur', 'e4', "otni f3 ga qo'y", 'Qxh7+', 'O-O']) expect([t, !!KIT.teachesMove(t)]).toEqual([t, true]);
  for (const t of ["zo'r o'yin", 'omad ikkalangizga', 'kim yutadi?', 'qoyil', '5 daqiqa qoldi']) expect([t, !!KIT.teachesMove(t)]).toEqual([t, false]);
});

test("har to'plamda 12 dona va doska bor, bayroqlar to'liq", () => {
  const pub = path.join(__dirname, '../public');
  for (const n of ['samarqand', 'zumrad', 'olov']) { expect(fs.existsSync(`${pub}/play/donalar/${n}-doska.webp`)).toBe(true); for (const p of ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']) for (const c of 'wb') expect(fs.existsSync(`${pub}/play/donalar/${n}-${p}-${c}.svg`)).toBe(true); }
  for (const c of Object.keys(K.DAVLAT)) { const u = K.bayroq(c); if (u) expect([c, fs.existsSync(pub + u)]).toEqual([c, true]); }
});

test("qotib qolgan o'yin aniqlanadi, yangi o'yin va turnir o'yiniga tegilmaydi", () => {
  const G = require('../src/play/games'); const now = Date.now(); const g = (x) => ({ status: 'active', moves: [], createdAt: now, lastAt: now, ready: null, ...x });
  expect(G.isStuck(g({ lastAt: now - 11 * 60000 }), now)).toBe(true); expect(G.isStuck(g({ lastAt: now - 60000 }), now)).toBe(false);
  expect(G.isStuck(g({ lastAt: now - 99 * 60000, tournamentId: 't' }), now)).toBe(false);
  expect(G.isStuck(g({ status: 'waiting', createdAt: now - 7 * 3600e3 }), now)).toBe(true); expect(G.isStuck(g({ status: 'waiting' }), now)).toBe(false);
});

test("do'kondagi har dona doskada ham ko'rinadi: server ruxsati va rasm fayli bor", () => {
  const { ITEMS } = require('../src/play/shop'); const P = require('../src/play/players');
  for (const it of ITEMS.filter((x) => ['king', 'queen', 'knight'].includes(x.slot))) {
    expect([it.id, P.publicPlayer({ id: 'x', name: 'x', rating: 1200, equip: { [it.slot]: it.id } }).skin?.[it.slot]]).toEqual([it.id, it.id.split('-')[1]]);
    for (const c of 'wb') expect([it.id, fs.existsSync(path.join(__dirname, `../public/play/skins/${it.id}-${c}.svg`))]).toEqual([it.id, true]);
  }
});

test('/eslatma namunasi: har kayfiyatdan bittadan, faqat bitta chatga; keyingi safar matnlar boshqa', async () => {
  const ol = async () => { const c = []; await E.namuna({ sendPhoto: async (tg, _p, o) => { c.push([tg, o.caption]); return {}; } }, 'https://x.uz', 77); return c; };
  const a = await ol(); const b = await ol();
  expect(a.length).toBe(7); expect(a.every((x) => x[0] === 77)).toBe(true); expect(new Set(a.map((x) => x[1])).size).toBe(7); expect(a.some((x, i) => x[1] === b[i][1])).toBe(false);
});

test("eslatma matnlari almashadi: yuborilgandan keyin keyingisi keladi, bir aylanib boshidan", async () => {
  const matn = []; const telegram = { sendPhoto: async (_t, _p, o) => { matn.push(o.caption); } }; const kecha = E.kun(Date.now() - 864e5);
  for (let i = 0; i < 4; i++) { mockLog.clear(); mockKv.set('tashrif:a', { ...(mockKv.get('tashrif:a') || {}), d: kecha, s: 1, tg: 11 }); await E.tick({ telegram, base: 'https://x.uz', pauza: 0 }); }
  expect(new Set(matn.slice(0, 3)).size).toBe(3); expect(matn[3]).toBe(matn[0]);
});

test("21:00 dagi xabar faqat 3 kundan beri qoldirmay kirib, bugun kirmaganlarga; bot kun sari jahli chiqadi", async () => {
  const x = { d: '2026-12-01', s: 5, tg: 5 };
  expect(E.tanla(x, '2026-12-02', 0, true).b).toBe('kech'); expect(E.tanla({ ...x, s: 2 }, '2026-12-02', 0, true)).toBeNull(); expect(E.tanla(x, '2026-12-01', 0, true)).toBeNull(); expect(E.tanla(x, '2026-12-03', 0, true)).toBeNull();
  expect([2, 3, 5, 8, 14].map((n) => E.tanla(x, E.kun(Date.parse('2026-12-01') + n * 864e5)).rasm)).toEqual(['uyqu', 'xafa', 'jahl', 'portladi', 'yosh']);
  const got = []; const telegram = { sendPhoto: async (tg) => { got.push(tg); } }; const kecha = E.kun(Date.now() - 864e5);
  mockKv.set('tashrif:a', { d: kecha, s: 4, tg: 1 }); mockKv.set('tashrif:b', { d: kecha, s: 1, tg: 2 }); const opt = { telegram, base: 'https://x.uz', pauza: 0 };
  await E.tick(opt); await E.tick({ ...opt, kech: true }); await E.tick({ ...opt, kech: true }); expect(got).toEqual([1, 2, 1]);
});

test("qaytgan odam: necha kun yo'q bo'lgani birinchi kirishda bir marta aytiladi, bazaga yozilmaydi", async () => {
  mockKv.set('tashrif:p', { d: E.kun(Date.now() - 6 * 864e5), s: 1, tg: 9, o: { 5: 1 } });
  expect((await E.seen({ id: 'p', telegram_id: 9 })).yoq).toBe(6); expect((await E.seen({ id: 'p', telegram_id: 9 })).yoq).toBe(0); expect(mockKv.get('tashrif:p')).toEqual({ d: E.kun(), s: 1, tg: 9, o: { 5: 1 } });
});
