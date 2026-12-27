// Ochiq bosh sahifa, robots.txt, sitemap.xml va Google tasdiq kodi
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';
process.env.BOT_USERNAME = 'LivoChessTest_bot';
process.env.SITE_URL = 'https://livo.example.com/';

const http = require('http');

const get = (server, p) => new Promise((resolve, reject) => {
  const { port } = server.address();
  http.get(`http://127.0.0.1:${port}${p}`, (res) => {
    let d = '';
    res.on('data', (c) => { d += c; });
    res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body: d }));
  }).on('error', reject);
});

describe('ochiq sayt', () => {
  let server;
  beforeAll(() => { process.env.GOOGLE_SITE_VERIFICATION = '<meta name="google-site-verification" content="abcDEF123_xyz-987" />'; server = require('../src/app').listen(0); });
  afterAll(() => { server.closeAllConnections?.(); server.close(); });

  test('bosh sahifada LIVO Chess sarlavhasi, tavsif, OG va tasdiq kodi bor', async () => {
    const r = await get(server, '/');
    expect(r.status).toBe(200);
    expect(r.body).toMatch(/<title>LIVO Chess/);
    expect(r.body).toMatch(/name="description" content="LIVO Chess/);
    expect(r.body).toContain('property="og:url" content="https://livo.example.com/"');
    expect(r.body).toContain('<meta name="google-site-verification" content="abcDEF123_xyz-987">');
    expect(r.body).toContain('https://t.me/LivoChessTest_bot');
    expect(r.body).not.toContain('{{');
  });

  test('robots.txt sitemap\'ni ko\'rsatadi va yopiq sahifalarni berkitadi', async () => {
    const r = await get(server, '/robots.txt');
    expect(r.body).toContain('Sitemap: https://livo.example.com/sitemap.xml');
    expect(r.body).toContain('Disallow: /admin');
    expect(r.body).not.toMatch(/Disallow: \/\s*$/m);
  });

  test('sitemap.xml bosh sahifani o\'z ichiga oladi', async () => {
    const r = await get(server, '/sitemap.xml');
    expect(r.type).toMatch(/xml/);
    expect(r.body).toContain('<loc>https://livo.example.com/</loc>');
    expect(r.body.match(/<url>/g).length).toBe(7);
    expect(r.body.match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g).length).toBe(7);
  });

  test('xaritadagi har sahifa ochiq: o\'z sarlavhasi, tavsifi, canonical\'i bor, narx va Step yo\'q', async () => {
    const map = (await get(server, '/sitemap.xml')).body;
    const paths = [...map.matchAll(/<loc>https:\/\/livo\.example\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
    const titles = new Set();
    for (const p of paths) {
      const r = await get(server, p);
      expect(r.status).toBe(200);
      const title = /<title>([^<]+)<\/title>/.exec(r.body)[1];
      const desc = /<meta name="description" content="([^"]+)"/.exec(r.body)[1];
      expect(desc.length).toBeGreaterThan(70);
      titles.add(title);
      expect(r.body).toContain(`<link rel="canonical" href="https://livo.example.com${p}">`);
      expect(r.body).not.toMatch(/noindex/);
      expect(r.body).not.toMatch(/\d\s*(so'm|ming so|сум|USD|\$|€)/i);
      expect(r.body).not.toMatch(/step.?by.?step|step metod|step usul/i);
    }
    expect(titles.size).toBe(paths.length);
  });

  test('ilova sahifalari qidiruvga chiqmaydi', async () => {
    for (const p of ['/play/', '/class/', '/app/', '/board/', '/review/', '/admin/']) expect((await get(server, p)).body).toContain('<meta name="robots" content="noindex">');
  });

  test('noto\'g\'ri tasdiq kodi sahifaga qo\'shilmaydi', () => {
    const { verifyCode } = require('../src/routes/site')._test;
    expect(verifyCode('"><script>')).toBeNull();
    expect(verifyCode('abcDEF123_xyz-987')).toBe('abcDEF123_xyz-987');
    expect(verifyCode('')).toBeNull();
  });
});

describe('kurs sahifalari va llms.txt', () => {
  let server;
  beforeAll(() => { server = require('../src/app').listen(0); });
  afterAll(() => { server.closeAllConnections?.(); server.close(); });

  test("bosh sahifaning eng tepasida bepul diagnostika tugmasi bor, narx yo'q", async () => {
    const r = await get(server, '/'); const b = r.body;
    expect(b).toContain('href="/kurs#ariza"');
    expect(b.indexOf('Bepul diagnostika')).toBeGreaterThan(b.indexOf('</header>')); expect(b.indexOf('Bepul diagnostika')).toBeLessThan(b.indexOf('<h1>'));
    expect(b).not.toMatch(/\d\s*(so'm|ming)/i);
    expect((await get(server, '/kurs')).body).toContain('id="ariza"');
  });

  test.each([['/kurs', 'uz', 'Onlayn shaxmat kursi'], ['/kurs/kirill', 'uz-Cyrl', 'Онлайн шахмат курси'], ['/ru/kurs', 'ru', 'Онлайн курсы шахмат'], ['/en/chess-course', 'en', 'Online chess course'], ['/de/schachkurs', 'de', 'Online-Schachkurs']])('%s serverda HTML bo\'lib chiqadi', async (p, lang, h) => {
    const r = await get(server, p);
    expect(r.status).toBe(200);
    expect(r.type).toMatch(/html/);
    expect(r.body).toContain(`<html lang="${lang}">`);
    expect(r.body).toContain(`<h1>${h}`);
    expect(r.body).toContain('"@type":"FAQPage"');
    expect(r.body).toContain('"@type":"EducationalOrganization"');
    expect(r.body).toContain('hreflang="ru" href="https://livo.example.com/ru/kurs"');
    expect(r.body).toContain('hreflang="x-default"');
    expect(r.body).toContain('<details><summary>');
    expect(r.body).not.toMatch(/[A-Za-z]ъ/);
    // JSON-LD to'g'ri JSON
    for (const m of r.body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) expect(() => JSON.parse(m[1])).not.toThrow();
  });

  test('sitemap kurs sahifalari va tillarini o\'z ichiga oladi', async () => {
    const r = await get(server, '/sitemap.xml');
    for (const p of ['/kurs', '/kurs/kirill', '/ru/kurs', '/en/chess-course', '/de/schachkurs']) expect(r.body).toContain(`<loc>https://livo.example.com${p}</loc>`);
    expect(r.body).toContain('xhtml:link rel="alternate" hreflang="uz-Cyrl"');
    expect(r.body).toContain('hreflang="en"');
    expect(r.body).toContain('hreflang="de"');
  });

  test('llms.txt LIVO Chess va Jovliyev Bekzod haqida', async () => {
    const r = await get(server, '/llms.txt');
    expect(r.type).toMatch(/text\/plain/);
    expect(r.body).toMatch(/^# LIVO Chess/);
    expect(r.body).toContain('Jovliyev Bekzod');
    expect(r.body).not.toContain('BEKZODCHESS');
    expect(r.body).toContain('https://livo.example.com/ru/kurs');
  });
});
