// Ota-ona hisoboti: imzoli havola, haqiqiy ma'lumotdan matn, faqat rozilik + tasdiq bo'lsa yuborish
const db = { tables: {}, missing: false };
const query = (name) => {
  let rows = () => db.tables[name] || [];
  const filters = []; let patch = null; let single = false; let lim = null;
  const q = {
    select: () => q, order: () => q,
    limit: (n) => { lim = n; return q; },
    eq: (c, v) => { filters.push((r) => r[c] === v); return q; },
    gte: (c, v) => { filters.push((r) => String(r[c]) >= String(v)); return q; },
    lt: (c, v) => { filters.push((r) => String(r[c]) < String(v)); return q; },
    in: (c, vs) => { filters.push((r) => vs.includes(r[c])); return q; },
    is: (c) => { filters.push((r) => r[c] == null); return q; },
    not: (c) => { filters.push((r) => r[c] != null); return q; },
    or: () => q,
    maybeSingle: () => { single = true; return q; },
    update: (p) => { patch = p; return q; },
    upsert: (row) => {
      const t = (db.tables[name] = db.tables[name] || []);
      const i = t.findIndex((r) => r.student_id === row.student_id && r.week === row.week);
      if (i >= 0) t[i] = { ...t[i], ...row }; else t.push({ ...row });
      return Promise.resolve({ error: null });
    },
    then: (ok, bad) => {
      if (db.missing && name.startsWith('parent_')) return Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'Could not find the table' } }).then(ok, bad);
      let out = rows().filter((r) => filters.every((f) => f(r)));
      if (patch) out.forEach((r) => Object.assign(r, patch));
      if (lim) out = out.slice(0, lim);
      return Promise.resolve({ data: single ? out[0] || null : out, error: null }).then(ok, bad);
    }
  };
  return q;
};
jest.mock('../src/config/database', () => ({ supabase: { from: (n) => query(n) } }));
jest.mock('../src/services/activity', () => ({ minutesOf: async () => [
  { minute: '2026-12-10T10:00:00Z', source: 'app' }, { minute: '2026-12-10T10:00:00Z', source: 'play' }, { minute: '2026-12-11T12:05:00Z', source: 'class' }
] }));
jest.mock('../src/services/external', () => ({}));
const P = require('../src/services/parentReport');

const SID = '0b8f2c1e-7a4d-4e2b-9c1a-3d5e6f708192';
const NOW = Date.parse('2026-12-13T14:00:00Z'); // yakshanba 19:00 Toshkent

beforeEach(() => {
  db.missing = false;
  db.tables = {
    students: [{ id: SID, name: 'Ali', telegram_id: 77, puzzle_rating: 1620, puzzles_solved: 140, streak: 4, status: 'approved' }],
    coin_log: [{ student_id: SID, amount: 5, reason: 'puzzle', created_at: '2026-12-10T09:00:00Z' }, { student_id: SID, amount: 5, reason: 'puzzle', created_at: '2026-12-11T09:00:00Z' }],
    group_attendance: [{ student_id: SID, status: 'present', day: '2026-12-09' }, { student_id: SID, status: 'absent', day: '2026-12-11' }],
    parent_links: [
      { id: 'a', student_id: SID, parent_telegram_id: 501, consent_at: 'x', approved_at: 'y', stopped_at: null },
      { id: 'b', student_id: SID, parent_telegram_id: 502, consent_at: 'x', approved_at: null, stopped_at: null },
      { id: 'c', student_id: SID, parent_telegram_id: 503, consent_at: 'x', approved_at: 'y', stopped_at: 'z' }
    ],
    parent_reports: []
  };
});

test("havola kodi to'g'ri o'qiladi, o'zgartirilgani rad etiladi", () => {
  const code = P.linkCode(SID);
  expect(code).toMatch(/^p[A-Za-z0-9_-]{32}$/);
  expect(P.readCode(code)).toBe(SID);
  const bad = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  expect(P.readCode(bad)).toBeNull();
  expect(P.readCode('p123')).toBeNull();
  expect(() => P.linkCode('emas-uuid')).toThrow();
});

test("hisobot faqat haqiqiy ma'lumotdan tuziladi", async () => {
  const d = await P.build(db.tables.students[0], NOW, { online: false, prev: null });
  expect(d.puzzles).toBe(2);
  expect(d.attendance).toEqual({ present: 1, late: 0, absent: 1 });
  expect(d.minutes.total).toBe(2); // bir daqiqadagi ikki manba bir marta sanaladi
  expect(d.minutes.days).toBe(2);
  const text = P.render(d);
  expect(text).toContain('Ali');
  expect(text).toContain('2 ta yechdi');
  expect(Array.isArray(P.advice(d))).toBe(true);
});

test('jadval yaratilmagan bo\'lsa hech narsa yuborilmaydi', async () => {
  db.missing = true;
  const sent = [];
  const r = await P.sendWeekly(NOW, async (id) => sent.push(id));
  expect(r.skipped).toBe('no-table');
  expect(sent).toEqual([]);
});

test("faqat rozi bo'lgan va tasdiqlangan ota-onaga, haftada bir marta", async () => {
  const sent = [];
  const send = async (id, text) => sent.push({ id, text });
  const r = await P.sendWeekly(NOW, send);
  expect(sent.map((s) => s.id)).toEqual([501]);
  expect(r).toEqual({ students: 1, sent: 1 });
  expect(db.tables.parent_reports[0].sent_count).toBe(1);
  const again = await P.sendWeekly(NOW, send);
  expect(again.sent).toBe(0);
  expect(sent).toHaveLength(1);
});
