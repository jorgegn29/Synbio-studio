const test = require('node:test');
const assert = require('node:assert/strict');
const passport = require('../src/panels/context-passport-core.js');

const characterized = {
  host: { name: 'E. coli MG1655', category: 'bacteria' },
  medium: 'LB',
  temperatureC: 37,
  origin: 'ColE1',
  copyNumber: 20,
  instrument: 'plate-reader',
  dbtl: { commit: 'abc123', tag: 'validated/v1' },
};

function design(overrides) {
  return { name: 'pTet', passport: { ...characterized, ...overrides } };
}

test('the same context produces no warning and full confidence', () => {
  const result = passport.checkDesign([design()], characterized);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.score, 1);
  assert.equal(result.parts[0].score, 1);
});

test('a host-family change warns and names the host axis', () => {
  const result = passport.checkDesign([design()], { ...characterized, host: { name: 'HEK293', category: 'mammalian' } });
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, 'W-CTX');
  assert.equal(result.diagnostics[0].severity, 'warning');
  assert.ok(result.diagnostics[0].axes.includes('host'));
  assert.match(result.diagnostics[0].message, /extrapolated/);
  assert.ok(result.score < 1);
});

test('a temperature delta above 5 °C warns', () => {
  const below = passport.checkDesign([design()], { ...characterized, temperatureC: 34 });
  const above = passport.checkDesign([design()], { ...characterized, temperatureC: 30 });
  assert.equal(below.diagnostics.length, 0);
  assert.equal(above.diagnostics[0].severity, 'warning');
  assert.deepEqual(above.diagnostics[0].axes, ['temperature']);
  assert.ok(above.score < below.score);
});

test('a part without a passport is an uncharacterized-context info', () => {
  const result = passport.checkDesign([{ name: 'pLac' }], characterized);
  assert.equal(result.diagnostics[0].severity, 'info');
  assert.equal(result.diagnostics[0].code, 'W-CTX');
  assert.match(result.diagnostics[0].message, /uncharacterized context/);
  assert.equal(result.parts[0].score, 0);
});

test('confidence falls as more axes are extrapolated', () => {
  const same = passport.checkDesign([design()], characterized).score;
  const species = passport.checkDesign([design()], { ...characterized, host: 'P. putida' }).score;
  const family = passport.checkDesign([design()], { ...characterized, host: 'HEK293', medium: 'DMEM' }).score;
  const many = passport.checkDesign([design()], {
    ...characterized, host: 'HEK293', medium: 'DMEM', temperatureC: 20, copyNumber: 1, instrument: 'flow-cytometer',
  }).score;
  assert.ok(same > species);
  assert.ok(species > family);
  assert.ok(family > many);
  for (const score of [same, species, family, many]) {
    assert.ok(score >= 0 && score <= 1);
  }
});

test('PROV annotations name the derivation and the characterization activity', () => {
  const prov = passport.toProv(characterized);
  assert.equal(prov.wasDerivedFrom, 'git:abc123');
  assert.equal(prov.wasGeneratedBy.type, 'prov:Activity');
  assert.equal(prov.wasGeneratedBy.host, 'E. coli MG1655');
  assert.equal(prov.wasGeneratedBy.medium, 'LB');
  assert.equal(prov.wasGeneratedBy.temperatureC, 37);
  assert.equal(prov.wasGeneratedBy.origin, 'ColE1');
  assert.equal(prov.wasGeneratedBy.instrument, 'plate-reader');
});
