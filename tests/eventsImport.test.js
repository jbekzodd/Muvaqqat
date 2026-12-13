const imp = require('../src/play/eventsImport');

test('chess-results ro\'yxatidan turnirlar olinadi', () => {
  const html = `<tr><td>1</td><td><a href="https://chess-results.com/tnr1551041.aspx?lan=1">Zakovat Olimpiada (Surxondaryo) Ayollar</a></td></tr>
    <tr><td>2</td><td><a href="tnr1551040.aspx?lan=1">Toshkent shahar U10 birinchiligi</a></td></tr>
    <tr><td>3</td><td><a href="tnr1551040.aspx?lan=1">Toshkent shahar U10 birinchiligi</a></td></tr>`;
  const l = imp.parseList(html);
  expect(l).toEqual([{ id: '1551041', title: 'Zakovat Olimpiada (Surxondaryo) Ayollar' }, { id: '1551040', title: 'Toshkent shahar U10 birinchiligi' }]);
});

test('turnir sahifasidan sana, joy va turlar olinadi', () => {
  const html = `<table><tr><td class="CR">Organizer(s)</td><td class="CR">Surxondaryo shaxmat federatsiyasi</td></tr>
    <tr><td class="CR">Location</td><td class="CR">Termiz</td></tr>
    <tr><td class="CR">Number of rounds</td><td class="CR">7</td></tr>
    <tr><td class="CR">Tournament type</td><td class="CR">Swiss-System</td></tr>
    <tr><td class="CR">Time control (Rapid)</td><td class="CR">15 min + 10 sec</td></tr>
    <tr><td class="CR">Date</td><td class="CR">2026/12/20 to 2026/12/21</td></tr></table>`;
  const d = imp.parseDetail(html);
  expect(d.startsOn).toBe('2026-12-20');
  expect(d.endsOn).toBe('2026-12-21');
  expect(d.place).toBe('Termiz');
  expect(d.rounds).toBe(7);
  expect(d.system).toBe('Swiss-System');
  expect(d.timeControl).toMatch(/Rapid/);
});

test('viloyat va yosh nomdan aniqlanadi', () => {
  expect(imp.regionOf('Zakovat (Surxondaryo viloyati)')).toBe('Surxondaryo');
  expect(imp.regionOf('Samarqand ochiq turniri')).toBe('Samarqand');
  expect(imp.regionOf('Open Cup')).toBe(null);
  expect(imp.ageOf('Toshkent U10 birinchiligi')).toBe('kids');
  expect(imp.ageOf('U16 o\'smirlar')).toBe('teens');
  expect(imp.ageOf('Open Rapid')).toBe('all');
});

test('import o\'chirilsa bo\'sh ro\'yxat', () => {
  process.env.EVENTS_IMPORT = 'off';
  expect(imp.imported()).toEqual([]);
  delete process.env.EVENTS_IMPORT;
});
