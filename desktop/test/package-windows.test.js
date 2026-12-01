const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pack = require('../scripts/package-windows.js');

test('the Windows package plan names Electron 28.3.3 and the Inno output', () => {
  const info = pack.plan();
  assert.equal(info.electron, '28.3.3');
  assert.equal(info.productName, 'SynBio Studio');
  assert.match(info.installer, /SynBio-Studio-1\.1\.0-Windows-x64-Setup\.exe$/);
  assert.ok(info.steps.includes('ISCC through build-inno-installer.js'));
  assert.match(info.ci, /does not build this installer/);
  const iss = fs.readFileSync(path.join(__dirname, '..', 'installer', 'synbio-studio.iss'), 'utf8');
  assert.match(iss, /OutputBaseFilename=SynBio-Studio-\{#AppVersion\}-Windows-x64-Setup/);
  assert.match(iss, /MessagesFile: "Spanish\.isl"/);
});

test('the production module list keeps runtime libraries and omits the packager tools', () => {
  const modules = pack.productionModules();
  assert.ok(modules.includes('node_modules/jszip'));
  assert.ok(modules.includes('node_modules/@sentry/electron'));
  assert.equal(modules.includes('node_modules/electron'), false);
  assert.equal(modules.includes('node_modules/esbuild'), false);
});

test('packaged paths skip release output, local builds, tests, and model weights', () => {
  assert.equal(pack.ignorePackagedPath('/main.js'), false);
  assert.equal(pack.ignorePackagedPath('/src/panels/app.js'), false);
  assert.equal(pack.ignorePackagedPath('/release/win-unpacked/app.exe'), true);
  assert.equal(pack.ignorePackagedPath('/test/package-windows.test.js'), true);
  assert.equal(pack.ignorePackagedPath('/src/vendor/proteinmpnn/vanilla_model_weights/v_48_020.pt'), true);
});
