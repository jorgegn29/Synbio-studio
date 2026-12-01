const test = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../package.json');

const RUNTIME = {
  '@sentry/electron': '7.10.0',
  '3dmol': '2.5.5',
  'chart.js': '4.4.1',
  'electron-updater': '6.8.3',
  jszip: '3.10.1',
  'monaco-editor': '0.45.0',
  'onnxruntime-web': '1.24.3',
  'sql.js': '1.14.1',
  three: '0.180.0',
  xterm: '5.3.0',
  'xterm-addon-fit': '0.8.0',
};

test('desktop dependencies match the versions packed in the v1.1.0 installer', () => {
  assert.equal(pkg.version, '1.1.0');
  assert.deepEqual(pkg.dependencies, RUNTIME);
  assert.equal(pkg.devDependencies.electron, '28.3.3');
  assert.equal(pkg.optionalDependencies['node-pty'], '1.1.0');
  for (const version of Object.values({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies })) {
    assert.equal(version.includes('^') || version.includes('~'), false);
  }
});
