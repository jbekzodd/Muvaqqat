const { cleanName, validName } = require('../src/services/external');

test('nik: havola, @ yoki bo\'sh joy bilan yozilsa ham olinadi', () => {
  for (const [x, y] of [[' Ali_2012 ', 'Ali_2012'], ['@Ali', 'Ali'], ['lichess.org/@/Ali/all', 'Ali'], ['https://lichess.org/@/Ali?x=1', 'Ali'], ['www.chess.com/member/ali-7', 'ali-7'], ['https://www.chess.com/ru/member/ali7', 'ali7'], ['https://m.chess.com/profile/ali7', 'ali7']]) {
    expect(cleanName(x)).toBe(y); expect(validName(cleanName(x))).toBe(true);
  }
  expect(validName(cleanName('Али'))).toBe(false);
});
