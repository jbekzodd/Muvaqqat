/**
 * Turnir juftliklari — faqat hisob-kitob, baza va Telegram'ga tegmaydi.
 *
 * O'yinchi: { id, rating, score, opponents: Set<id>, colors: ['w'|'b'], hadBye }
 * Natija: [{ white, black }] — black === null bo'lsa "bay" (raqibsiz, 1 ochko).
 */

const byRank = (a, b) => (b.score - a.score) || (b.rating - a.rating) || String(a.id).localeCompare(String(b.id));

const colorDiff = (p) => p.colors.filter((c) => c === 'w').length - p.colors.filter((c) => c === 'b').length;

// Kim oq bilan o'ynaydi: oqlari kamroq bo'lgan; teng bo'lsa — oldingi o'yinda qora bo'lgan
const assignColors = (p, q, round) => {
  const dp = colorDiff(p), dq = colorDiff(q);
  if (dp !== dq) return dp < dq ? { white: p, black: q } : { white: q, black: p };
  const lp = p.colors.at(-1), lq = q.colors.at(-1);
  if (lp !== lq) return lp === 'b' || lq === 'w' ? { white: p, black: q } : { white: q, black: p };
  // Hech farq yo'q — reytingi yuqori o'yinchi toq turlarda oq
  return round % 2 ? { white: p, black: q } : { white: q, black: p };
};

/**
 * Shveytsariya tizimi: bir xil ochkodagilar uchrashadi,
 * bir raqib bilan ikki marta tushmaydi (iloji bo'lsa).
 */
const swissPairings = (players, round) => {
  const list = [...players].sort(byRank);
  const result = [];

  // Toq son — ro'yxat oxiridagi, hali bay olmagan o'yinchi bay oladi
  if (list.length % 2 === 1) {
    let idx = list.length - 1;
    while (idx > 0 && list[idx].hadBye) idx -= 1;
    const [bye] = list.splice(idx, 1);
    result.push({ white: bye, black: null });
  }

  let budget = 20000; // juda ko'p o'yinchida cheksiz qidirmaslik uchun
  const solve = (rest, allowRepeat) => {
    if (rest.length === 0) return [];
    if (--budget < 0) return null;
    const [p, ...others] = rest;
    for (let i = 0; i < others.length; i++) {
      const q = others[i];
      if (!allowRepeat && p.opponents.has(q.id)) continue;
      const tail = solve(others.filter((_, j) => j !== i), allowRepeat);
      if (tail) return [[p, q], ...tail];
    }
    return null;
  };

  let pairs = solve(list, false);
  if (!pairs) { budget = 20000; pairs = solve(list, true); }

  const games = pairs.map(([p, q]) => assignColors(p, q, round));
  // Yuqori ochkolilar birinchi stollarda
  games.sort((a, b) => byRank(
    [a.white, a.black].sort(byRank)[0],
    [b.white, b.black].sort(byRank)[0]
  ));
  return [...games, ...result];
};

// 1,2,3,...,n -> olimpiya tizimining standart tartibi (1–8, 4–5, 2–7, 3–6 …)
const bracketOrder = (size) => {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
};

/**
 * Olimpiya tizimi, 1-tur: reyting bo'yicha saralanadi, kuchlilar
 * oxirida uchrashadi; o'yinchilar soni 2^n bo'lmasa — kuchlilar bay oladi.
 */
const knockoutFirstRound = (players) => {
  const seeds = [...players].sort((a, b) => b.rating - a.rating);
  let size = 1;
  while (size < seeds.length) size *= 2;
  const order = bracketOrder(size);
  const games = [];
  for (let i = 0; i < order.length; i += 2) {
    const a = seeds[order[i] - 1] || null;
    const b = seeds[order[i + 1] - 1] || null;
    if (!a && !b) continue;
    if (!b || !a) games.push({ white: a || b, black: null });
    else games.push({ white: a, black: b });
  }
  return games;
};

// Keyingi tur: qo'shni stollar g'oliblari uchrashadi (1-stol g'olibi – 2-stol g'olibi …)
const knockoutNextRound = (winnersInBoardOrder, round) => {
  const games = [];
  for (let i = 0; i < winnersInBoardOrder.length; i += 2) {
    const p = winnersInBoardOrder[i];
    const q = winnersInBoardOrder[i + 1];
    if (!q) games.push({ white: p, black: null });
    else games.push(assignColors(p, q, round));
  }
  return games;
};

const knockoutRounds = (n) => Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));

/**
 * Jadval: ochko, keyin Buxgolts (raqiblar ochkolari yig'indisi), keyin reyting.
 * pairings: [{ white_id, black_id, result }]
 */
const standings = (players, pairings) => {
  const score = new Map(players.map((p) => [p.id, 0]));
  const opps = new Map(players.map((p) => [p.id, []]));
  for (const g of pairings) {
    if (!g.result) continue;
    if (g.result === 'bye') { score.set(g.white_id, (score.get(g.white_id) || 0) + 1); continue; }
    const [w, b] = { '1-0': [1, 0], '0-1': [0, 1], '1/2-1/2': [0.5, 0.5], '0-0': [0, 0] }[g.result] || [0, 0];
    score.set(g.white_id, (score.get(g.white_id) || 0) + w);
    score.set(g.black_id, (score.get(g.black_id) || 0) + b);
    opps.get(g.white_id)?.push(g.black_id);
    opps.get(g.black_id)?.push(g.white_id);
  }
  return players
    .map((p) => ({
      ...p,
      score: score.get(p.id) || 0,
      buchholz: (opps.get(p.id) || []).reduce((s, o) => s + (score.get(o) || 0), 0)
    }))
    .sort((a, b) => (Number(a.withdrawn) - Number(b.withdrawn)) || (b.score - a.score) || (b.buchholz - a.buchholz) || (b.rating - a.rating));
};

module.exports = {
  swissPairings,
  knockoutFirstRound,
  knockoutNextRound,
  knockoutRounds,
  standings,
  bracketOrder
};
