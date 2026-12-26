const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

// public/board/tree.js brauzer moduli — testda "export"larni olib tashlab yuklaymiz
globalThis.LivoAcc = require('../public/review/accuracy');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'board', 'tree.js'), 'utf8');
const names = [...src.matchAll(/export (?:const|function) (\w+)/g)].map((m) => m[1]);
// eslint-disable-next-line no-new-func
const T = new Function(src.replace(/export /g, '') + `\nreturn { ${names.join(', ')} };`)();

describe('tahlil doskasi daraxti', () => {
  test('variantli PGN o\'qiladi va qayta yoziladi', () => {
    const pgn = '1. e4 e5 (1... c5 2. Nf3 (2. c3) 2... d6) 2. Nf3 {asosiy} Nc6 3. Bb5 *';
    const { tree, count } = T.parsePgn(Chess, pgn);
    expect(count).toBe(9);
    expect(tree.mainline().map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    const e4 = tree.root.children[0];
    expect(e4.children.map((n) => n.san)).toEqual(['e5', 'c5']);
    const out = T.toPgn(tree);
    expect(out).toContain('1. e4 e5 (1... c5 2. Nf3 (2. c3) 2... d6) 2. Nf3 { asosiy } 2... Nc6 3. Bb5 *');
    // qayta o'qilganda bir xil
    const again = T.parsePgn(Chess, out);
    expect(T.toPgn(again.tree)).toBe(out);
  });

  test('yangi yurish shoxlanish hosil qiladi, asosiy qilish va o\'chirish ishlaydi', () => {
    const t = T.createTree(Chess);
    const e4 = t.play(t.root, { from: 'e2', to: 'e4' });
    const e5 = t.play(e4, 'e5');
    const c5 = t.play(e4, { from: 'c7', to: 'c5' });
    expect(t.play(e4, 'e5')).toBe(e5); // bor yurish takrorlanmaydi
    expect(t.isMain(e5)).toBe(true);
    expect(t.isMain(c5)).toBe(false);
    t.promote(c5);
    expect(t.isMain(c5)).toBe(true);
    expect(t.mainline().map((n) => n.san)).toEqual(['e4', 'c5']);
    expect(t.remove(e5)).toBe(e4);
    expect(e4.children.length).toBe(1);
    expect(t.byId.has(e5.id)).toBe(false);
  });

  test('FEN dan boshlangan pozitsiya va qora navbatdagi raqamlar', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const t = T.createTree(Chess, fen);
    const b = t.play(t.root, 'Bc4'); t.play(b, 'Nf6');
    const out = T.toPgn(t);
    expect(out).toContain('[FEN "' + fen + '"]');
    expect(out).toContain('3. Bc4 Nf6 *');
    expect(T.parsePgn(Chess, out).tree.mainline().length).toBe(2);
  });

  test('noto\'g\'ri yurish tushunarli xato beradi', () => {
    expect(() => T.parsePgn(Chess, '1. e4 e5 2. Ke3')).toThrow(/Ke3/);
  });

  test('dvigatel qatori oqlar nuqtai nazariga o\'giriladi va yurish baholanadi', () => {
    const fenB = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const i = T.parseInfo('info depth 18 seldepth 22 multipv 2 score cp 35 nodes 1 pv e7e5 g1f3', fenB);
    expect(i).toMatchObject({ k: 2, depth: 18, cp: -35, best: 'e7e5' });
    expect(T.parseInfo('info depth 18 multipv 1 score cp 35 lowerbound pv e7e5', fenB)).toBeNull();
    const m = T.parseInfo('info depth 9 score mate 3 pv d8h4', fenB);
    expect(m.mate).toBe(-3);
    expect(T.fmtScore(m)).toBe('#-3');

    const t = T.createTree(Chess);
    const e4 = t.play(t.root, 'e4'); const f6 = t.play(e4, 'f6');
    e4.ev = { cp: 30, best: 'e7e5' }; f6.ev = { cp: 450 };
    T.classify(f6);
    expect(f6.kind).toBe('blunder');
    const acc = T.accuracy([f6], 'b');
    expect(acc.blunder).toBe(1);
    expect(acc.acc).toBeLessThan(50);
  });
});
