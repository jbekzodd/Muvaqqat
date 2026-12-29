const { isHidden, visible, isHiddenStudent } = require('../src/play/hidden');
test('egasining sinov akkauntlari reytingda ko\'rinmaydi', () => {
  expect(isHidden({ username: 'jbc1o' })).toBe(true);
  expect(isHidden({ username: 'BekzodD_AI' })).toBe(true);
  expect(isHidden({ username: 'jovliyev_bekzod' })).toBe(false);
  expect(isHidden({ username: null })).toBe(false);
  expect(visible([{ username: 'ZR_agent' }, { username: 'x' }]).length).toBe(1);
  expect(isHiddenStudent({ name: 'Nortoy Jovliyev' })).toBe(true);
  expect(isHiddenStudent({ name: 'Bekzod Jovliyev' })).toBe(true);
  expect(isHiddenStudent({ name: 'jb' })).toBe(true);
  expect(isHiddenStudent({ name: 'Malika Jovliyeva' })).toBe(false);
  expect(isHiddenStudent({ name: 'Nigora' })).toBe(false);
});
