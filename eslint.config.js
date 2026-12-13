// ESLint sozlamasi (yangi "flat" format). `npm run lint` shu faylni o'qiydi.
const node = {
  require: 'readonly', module: 'writable', exports: 'writable', process: 'readonly', console: 'readonly',
  __dirname: 'readonly', __filename: 'readonly', Buffer: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly',
  setInterval: 'readonly', clearInterval: 'readonly', setImmediate: 'readonly', URL: 'readonly', URLSearchParams: 'readonly',
  fetch: 'readonly', AbortController: 'readonly', TextEncoder: 'readonly', TextDecoder: 'readonly', structuredClone: 'readonly',
  FormData: 'readonly', Blob: 'readonly', Intl: 'readonly', AbortSignal: 'readonly', crypto: 'readonly', performance: 'readonly', queueMicrotask: 'readonly'
};
const jest = { describe: 'readonly', it: 'readonly', test: 'readonly', expect: 'readonly', jest: 'readonly',
  beforeAll: 'readonly', afterAll: 'readonly', beforeEach: 'readonly', afterEach: 'readonly' };

module.exports = [
  { ignores: ['node_modules/**', 'public/**', 'coverage/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: node },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-const-assign': 'error'
    }
  },
  { files: ['tests/**/*.js', '**/*.test.js'], languageOptions: { globals: { ...node, ...jest } } }
];
