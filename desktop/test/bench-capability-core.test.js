const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bench = require('../src/panels/bench-capability-core.js');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lab.capabilities.json'), 'utf8'));

function step(partial) {
  return { line: 1, ...partial };
}

test('the sample manifest accepts a plan that stays inside the declared bench', () => {
  const result = bench.checkPlan([
    step({ id: 'plate', plate: 96 }),
    step({ id: 'hold', kind: 'incubate', temperatureC: 37, minutes: 30 }),
    step({ id: 'mix', volumeUl: 2, enzyme: 'BsaI', amount: 2, minutes: 5 }),
  ], manifest);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.time.minutes, 35);
  assert.equal(result.time.exceedsShift, false);
  assert.equal(result.reagentUse[0].used, 2);
  assert.equal(bench.versionToken(manifest), 'lab.capabilities@1');
});

test('a 384-well step is an error when the bench declares 96', () => {
  const result = bench.checkPlan([step({ id: 'plate', plate: 384, line: 12 })], manifest);
  assert.equal(result.diagnostics[0].code, 'E-LAB');
  assert.equal(result.diagnostics[0].severity, 'error');
  assert.equal(result.diagnostics[0].line, 12);
  assert.match(result.diagnostics[0].message, /384-well plate/);
  assert.match(result.diagnostics[0].message, /96/);
  assert.match(result.diagnostics[0].fix.summary, /96-well/);
});

test('a gradient without a gradient thermocycler suggests four fixed tubes', () => {
  const once = bench.checkPlan([step({ id: 'pcr', gradient: { min: 52, max: 62 }, line: 20 })], manifest);
  const twice = bench.checkPlan([step({ id: 'pcr', gradient: { min: 52, max: 62 }, line: 20 })], manifest);
  assert.equal(once.diagnostics[0].code, 'W-LAB');
  assert.deepEqual(once.diagnostics[0].fix.temperaturesC, [52, 55, 58, 62]);
  assert.match(once.diagnostics[0].message, /substitute: 4 tubes at 52\/55\/58\/62 °C/);
  assert.deepEqual(once.diagnostics, twice.diagnostics);
});

test('a sub-minimum aliquot suggests an intermediate dilution', () => {
  const result = bench.checkPlan([step({ id: 'mix', volumeUl: 0.4, line: 28 })], manifest);
  assert.equal(result.diagnostics[0].code, 'W-LAB');
  assert.match(result.diagnostics[0].message, /0\.4 µL/);
  assert.match(result.diagnostics[0].message, /1 µL/);
  assert.match(result.diagnostics[0].fix.summary, /intermediate dilution/);
});

test('stock and sequential time are summed against the declaration', () => {
  const result = bench.checkPlan([
    step({ id: 'a', enzyme: 'BsaI', amount: 12, minutes: 130 }),
    step({ id: 'b', enzyme: 'BsaI', amount: 12, minutes: 130 }),
    step({ id: 'c', kind: 'incubate', temperatureC: 42, minutes: 10 }),
  ], manifest);
  const codes = result.diagnostics.map((item) => item.fix.id);
  assert.ok(codes.includes('restock'));
  assert.ok(codes.includes('split-session'));
  assert.ok(codes.includes('use-declared-temperature'));
  assert.equal(result.reagentUse[0].used, 24);
  assert.equal(result.time.minutes, 270);
  assert.equal(result.time.exceedsShift, true);
});

test('a declared bench block in text uses the same checker', () => {
  const source = [
    'bench {',
    '  version: 1',
    '  plates: 96',
    '  gradient: no',
    '  min_volume_uL: 1',
    '  temperatures: 30, 37',
    '  enzyme: BsaI 20 uL',
    '  shift: 240',
    '  instrument: thermocycler',
    '}',
    'plan {',
    '  step plate 384',
    '  step gradient 52-62',
    '}',
  ].join('\n');
  const parsed = bench.parseDeclaredBench(source);
  const result = bench.checkPlan(parsed.steps, parsed.manifest);
  assert.equal(parsed.steps[0].line, 12);
  assert.ok(result.diagnostics.some((item) => item.code === 'E-LAB'));
  assert.ok(result.diagnostics.some((item) => item.fix.id === 'split-gradient'));
});

test('a passport instrument that the bench does not list is the instrument axis', () => {
  const passport = require('../src/panels/context-passport-core.js');
  const characterized = {
    host: 'E. coli MG1655', medium: 'LB', temperatureC: 37, origin: 'ColE1', copyNumber: 20, instrument: 'flow-cytometer',
  };
  const result = passport.checkDesign(
    [{ name: 'pTet', passport: characterized }],
    { ...characterized, benchInstruments: bench.instrumentIds(manifest) },
  );
  assert.ok(result.diagnostics[0].axes.includes('instrument'));
  assert.ok(result.score < 1);
});

test('the manifest version can be stored as a DBTL trailer', () => {
  const dbtl = require('../src/panels/dbtl-git-core.js');
  const token = bench.versionToken(manifest);
  const message = dbtl.buildCommitMessage({ phase: 'build', context: { circuit: 'demo', bench: token } });
  assert.ok(message.trailers.includes(`DBTL-Bench: ${token}`));
  const patch = dbtl.buildManifestPatch({ phase: 'build', bench: token });
  assert.equal(patch.dbtl.bench_manifest, token);
});
