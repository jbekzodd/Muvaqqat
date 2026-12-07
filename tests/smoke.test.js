// Hamma modullar xatosiz yuklanishini va /health ishlashini tekshiradi.
// Haqiqiy bazaga yoki Telegram'ga ulanmaydi.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_KEY = process.env.SUPABASE_KEY || 'test-key';
process.env.BOT_TOKEN = process.env.BOT_TOKEN || '123456:TEST';

const http = require('http');

test('bot va scheduler modullari yuklanadi', () => {
  expect(require('../src/bot').bot).toBeDefined();
  expect(typeof require('../src/scheduler').startScheduler).toBe('function');
  for (const t of ['sendReminders', 'updateStats', 'weeklyReport', 'checkOverdueHomework', 'updateWeakAreas']) {
    expect(typeof require(`../src/scheduler/tasks/${t}`)).toBe('function');
  }
});

test('/health javob beradi', async () => {
  const app = require('../src/app');
  const server = app.listen(0);
  const { port } = server.address();
  const body = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/health`, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });
  server.close();
  expect(body.status).toBe('OK');
});

test('telefon raqam bir xil ko\'rinishga keltiriladi', () => {
  const { normalizePhone } = require('../src/utils/validators');
  expect(normalizePhone('+998 90 123-45-67')).toBe('+998901234567');
  expect(normalizePhone('90 123 45 67')).toBe('+998901234567');
  expect(normalizePhone('998901234567')).toBe('+998901234567');
  expect(normalizePhone('12345')).toBeNull();
  expect(normalizePhone('')).toBeNull();
});

test('admin sayt ochiladi, API esa kirishsiz yopiq', async () => {
  const app = require('../src/app');
  const server = app.listen(0);
  const { port } = server.address();
  const get = (path) => new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: d }));
    }).on('error', reject);
  });
  const page = await get('/admin/');
  const students = await get('/api/admin/students');
  server.close();
  expect(page.status).toBe(200);
  expect(page.body).toContain('Ustoz paneli');
  expect(students.status).toBe(401);
});

test("o'quvchi ilovasi /app manzilida ochiladi", async () => {
  const app = require('../src/app');
  const server = app.listen(0);
  const { port } = server.address();
  const res = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/app/`, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; });
      r.on('end', () => resolve({ status: r.statusCode, body: d }));
    }).on('error', reject);
  });
  server.close();
  expect(res.status).toBe(200);
  expect(res.body).toContain('LIVO Chess');
});
