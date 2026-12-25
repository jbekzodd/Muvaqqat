const F = require('./fen');

/**
 * "Hammaga bitta savol": devor vazifasining bir turi (wall.js).
 *  1) ask    — har bir o'quvchi o'z doskasida bir marta javob beradi: yuradi, katak belgilaydi,
 *              yozadi yoki variant tanlaydi. Javobi to'g'rimi yoki yo'qmi, o'quvchiga aytilmaydi.
 *  2) review — ustoz javoblarni birma-bir hammaning ekraniga chiqaradi: avval xatolar, keyin to'g'rilari.
 *              O'quvchilar boshqalarning javobini faqat shu bosqichda, ustoz ko'rsatganini ko'radi.
 * To'g'ri javob faqat ustoz "To'g'ri javob"ni bosganda ketadi.
 */

const ASKS = ['move', 'mark', 'text', 'choice'];
const SQ = /^[a-h][1-8]$/;
const uci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// "0-0" va "O-O", "e8=Q" va "e8Q" bir xil. x, + va # yozilishi shart: yozuv mashqida aynan shu o'rgatiladi
const norm = (s) => line(s, 60).replace(/[‘’ʻʼ`]/g, "'").replace(/[\s.]/g, '').replace(/=/g, '').replace(/[0oO](-[0oO])+/g, (m) => m.replace(/[oO]/g, '0'));
const sameText = (a, key) => {
  if (/^\d+( \d+)*$/.test(key)) return (String(a).match(/\d+/g) || []).map(Number).join(' ') === key.split(' ').map(Number).join(' ');
  const [x, y] = [norm(a), norm(key)];
  // Telefon birinchi harfni o'zi katta qiladi: "E4" ham "e4". Fil (B) va b-piyoda adashmasin
  return x === y || (/^[ac-h]/.test(y) && x.charAt(0).toLowerCase() + x.slice(1) === y) || (/^[a-z' ]{3,}$/i.test(y) && x.toLowerCase() === y.toLowerCase());
};

const setup = (q = {}) => ({
  ask: ASKS.includes(q.ask) ? q.ask : 'move',
  squares: (q.squares || []).filter((s) => SQ.test(s)),
  keys: (q.keys || []).map((k) => line(k, 60)).filter(Boolean),
  choices: (q.choices || []).map((k) => line(k, 40)).filter(Boolean).slice(0, 6),
  say: String(q.say || '').slice(0, 700),
  phase: 'ask', order: [], at: null, reveal: false, names: false
});

// Bitta dona nishonga borishi kerak ("ot yulduzgacha"): yo'l boshqacha bo'lishi mumkin, yurishlar soni teng bo'lsa to'g'ri
const pathOk = (moves, solution) => {
  if (moves.length !== solution.length) return false;
  if (moves.some((u, i) => (i ? u.slice(0, 2) !== moves[i - 1].slice(2, 4) : u.slice(0, 2) !== solution[0].slice(0, 2)))) return false;
  const [a, b] = [moves.at(-1), solution.at(-1)];
  return a.slice(2, 4) === b.slice(2, 4) || !!(a[4] && b[4]);
};

const mates = (fen, u) => {
  if (!F.isFull(fen)) return false;
  const r = F.step(fen, uci(u));
  return !!r && F.load(r.fen).isCheckmate();
};

// 'correct' | 'wrong' | 'answered' (javobi oldindan yozilmagan: bahoni ustoz qo'yadi)
const judge = (task, ans) => {
  const q = task.quiz;
  const say = (ok) => (ok ? 'correct' : 'wrong');
  if (q.ask === 'mark') {
    if (!q.squares.length) return 'answered';
    return say(ans.squares.length === q.squares.length && ans.squares.every((s) => q.squares.includes(s)));
  }
  if (q.ask === 'text' || q.ask === 'choice') return q.keys.length ? say(q.keys.some((k) => sameText(ans.text, k))) : 'answered';
  const sol = task.solution;
  if (!sol.length) return 'answered';
  const moves = ans.moves.map((m) => m.uci);
  if (task.solo && sol.length > 1) return say(pathOk(moves, sol));
  const u = moves[0];
  return say(u === sol[0] || task.also.includes(u) || (mates(task.fen, u) && mates(task.fen, sol[0])));
};

const label = (ans, ask) => (!ans ? '' : ask === 'mark' ? [...ans.squares].sort().join(', ') : ask === 'move' ? ans.moves.map((m) => m.san).join(' ') : ans.text);

const marks = (task, ans) => (!ans || task.quiz.ask !== 'mark' ? [] : ans.squares.map((s) => ({
  orig: s, brush: !task.quiz.squares.length ? 'blue' : task.quiz.squares.includes(s) ? 'green' : 'red'
})));

// Xato javoblar oldin; bir xil javoblar yonma-yon turadi
const RANK = { wrong: 0, answered: 1, correct: 2 };
const order = (task) => [...task.boards.values()].filter((b) => b.ans)
  .sort((a, b) => (RANK[a.status] ?? 1) - (RANK[b.status] ?? 1) || label(a.ans, task.quiz.ask).localeCompare(label(b.ans, task.quiz.ask)))
  .map((b) => b.pid);

const answerShapes = (task) => [
  ...task.quiz.squares.map((s) => ({ orig: s, brush: 'green' })),
  ...task.solution.slice(0, task.solo ? undefined : 1).map((u) => ({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'green' }))
];

module.exports = { ASKS, setup, judge, label, marks, order, answerShapes, pathOk, sameText };
