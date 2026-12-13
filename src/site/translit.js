/**
 * O'zbek lotin yozuvidan kirill yozuviga o'girish (sahifa matni uchun).
 * Brend va texnik so'zlar (LIVO Chess, Telegram, Stockfish ...) o'zgarmaydi.
 */
const KEEP = /(LIVO Chess Maktab|LIVO Chess Play|LIVO Chess|BEKZODCHESS|Telegram['’]?|Stockfish|Lichess|Chess\.com|LIVO|@[A-Za-z0-9_]+|https?:\/\/\S+|\{\{[^}]+\}\})/g;
const APOS = "['’‘ʻʼ`]";
const PAIRS = [
  [new RegExp('O' + APOS, 'g'), 'Ў'], [new RegExp('o' + APOS, 'g'), 'ў'],
  [new RegExp('G' + APOS, 'g'), 'Ғ'], [new RegExp('g' + APOS, 'g'), 'ғ'],
  [/tsi/g, 'ци'], [/SH/g, 'Ш'], [/Sh/g, 'Ш'], [/sh/g, 'ш'], [/CH/g, 'Ч'], [/Ch/g, 'Ч'], [/ch/g, 'ч'],
  [/YO/g, 'Ё'], [/Yo/g, 'Ё'], [/yo/g, 'ё'], [/YU/g, 'Ю'], [/Yu/g, 'Ю'], [/yu/g, 'ю'],
  [/YA/g, 'Я'], [/Ya/g, 'Я'], [/ya/g, 'я'], [/YE/g, 'Е'], [/Ye/g, 'Е'], [/ye/g, 'е'],
  [/(^|[^A-Za-zА-яЁёЎўҚқҒғҲҳ])E/g, '$1Э'], [/(^|[^A-Za-zА-яЁёЎўҚқҒғҲҳ])e/g, '$1э'],
  [new RegExp(APOS, 'g'), 'ъ'],
];
const ONE = { a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', c: 'с', w: 'в' };
const word = (s) => {
  let t = s;
  for (const [re, to] of PAIRS) t = t.replace(re, to);
  return t.replace(/[A-Za-z]/g, (ch) => { const l = ONE[ch.toLowerCase()]; return ch === ch.toLowerCase() ? l : l.toUpperCase(); });
};
const toCyrl = (text) => String(text).split(KEEP).map((part, i) => (i % 2 ? part : word(part))).join('');
module.exports = { toCyrl };
