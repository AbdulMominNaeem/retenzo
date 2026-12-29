const { normalise } = require('../src/baseUrl');

test('BASE_URL works with or without its scheme', () => {
  expect(normalise('retenzodoesit.vercel.app')).toBe('https://retenzodoesit.vercel.app');
  expect(normalise(' "https://a.example/" ')).toBe('https://a.example');
  expect(normalise('localhost:4000')).toBe('http://localhost:4000');
  expect(normalise(undefined)).toBe('');
});
