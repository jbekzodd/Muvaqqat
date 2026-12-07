const { swissPairings, knockoutFirstRound, knockoutNextRound, standings, bracketOrder } = require('../src/play/pairing');

const mk = (n) => Array.from({ length: n }, (_, i) => ({
  id: 'p' + (i + 1), rating: 2000 - i * 50, score: 0, opponents: new Set(), colors: [], hadBye: false
}));

test('shveytsariya: juft sonda hamma juftlanadi, bay yo\'q', () => {
  const games = swissPairings(mk(8), 1);
  expect(games).toHaveLength(4);
  expect(games.every((g) => g.black)).toBe(true);
  const ids = games.flatMap((g) => [g.white.id, g.black.id]);
  expect(new Set(ids).size).toBe(8);
});

test('shveytsariya: toq sonda eng pastdagi bay oladi', () => {
  const games = swissPairings(mk(5), 1);
  const bye = games.find((g) => !g.black);
  expect(bye.white.id).toBe('p5');
});

test('shveytsariya: bir raqib bilan qayta tushmaydi', () => {
  const ps = mk(4);
  // 1-turda p1-p2, p3-p4 o'ynagan, hammasi durang
  ps[0].opponents.add('p2'); ps[1].opponents.add('p1');
  ps[2].opponents.add('p4'); ps[3].opponents.add('p3');
  const games = swissPairings(ps, 2);
  for (const g of games) expect(g.white.opponents.has(g.black.id)).toBe(false);
});

test('shveytsariya: rangi navbatlanadi', () => {
  const ps = mk(2).map((p) => ({ ...p }));
  ps[0].colors = ['w']; ps[1].colors = ['b'];
  const [g] = swissPairings(ps, 2);
  expect(g.white.id).toBe('p2');
});

test('olimpiya: standart tartib va kuchlilarga bay', () => {
  expect(bracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  const games = knockoutFirstRound(mk(6));
  const byes = games.filter((g) => !g.black).map((g) => g.white.id);
  expect(byes.sort()).toEqual(['p1', 'p2']);
  expect(games).toHaveLength(4);
});

test('olimpiya: keyingi tur g\'oliblardan tuziladi', () => {
  const ps = mk(4);
  const games = knockoutNextRound([ps[0], ps[3]], 2);
  expect(games).toHaveLength(1);
  expect([games[0].white.id, games[0].black.id].sort()).toEqual(['p1', 'p4']);
});

test('jadval: ochko va Buxgolts', () => {
  const ps = mk(4).map((p) => ({ id: p.id, rating: p.rating, withdrawn: false }));
  const table = standings(ps, [
    { white_id: 'p1', black_id: 'p2', result: '1-0' },
    { white_id: 'p3', black_id: 'p4', result: '1/2-1/2' }
  ]);
  expect(table[0].id).toBe('p1');
  expect(table[0].score).toBe(1);
  expect(table.find((r) => r.id === 'p3').score).toBe(0.5);
});
