const test = require('node:test');
const assert = require('node:assert/strict');
const dbtl = require('../src/panels/dbtl-git-core.js');

test('the cycle order is design, build, test, learn', () => {
  assert.deepEqual(dbtl.PHASE_ORDER, ['design', 'build', 'test', 'learn']);
  assert.equal(dbtl.nextPhase('design'), 'build');
  assert.equal(dbtl.nextPhase('learn'), 'design');
  assert.equal(dbtl.PHASES.design.spanish, 'Diseño');
});

test('experiment branches and synthesis tags keep a stable shape', () => {
  assert.equal(dbtl.buildBranchName('Represión de pLac'), 'experiment/represion-de-plac');
  const tag = dbtl.buildSynthesisTagName({ version: '1.1.0', provider: 'Twist', date: '2026-11-09T00:00:00Z' });
  assert.match(tag, /^synthesis\/v1\.1\.0-twist-2026-11-09$/);
});
