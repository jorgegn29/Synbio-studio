const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vendor = path.join(__dirname, '..', 'src', 'vendor', 'proteinmpnn');
const REVISION = '8907e6671bfbfc92303b5f79c4b5e6ce47cdef57';

test('ProteinMPNN sources are present and the weight checkpoint is not committed', () => {
  const license = fs.readFileSync(path.join(vendor, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Justas Dauparas/);
  const runner = fs.readFileSync(path.join(vendor, 'protein_mpnn_run.py'), 'utf8');
  assert.match(runner, new RegExp(REVISION));
  assert.equal(runner.includes('subprocess'), false);
  assert.equal(fs.existsSync(path.join(vendor, 'protein_mpnn_utils.py')), true);
  assert.equal(fs.existsSync(path.join(vendor, 'vanilla_model_weights', 'v_48_020.pt')), false);
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'protein-design.js'), 'utf8');
  assert.match(bridge, /v_48_020/);
  assert.match(bridge, new RegExp(REVISION));
});
