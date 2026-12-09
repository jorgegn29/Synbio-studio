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

const fluorescence = {
  channel: 'fluorescence',
  unit: 'MEFL',
  gain: 1000,
  lot: 'FL-1',
  instrument: 'CLARIOstar',
  factor: 0.1,
  factorSe: 0.001,
  calibratedOn: '2026-12-01',
  reliable: true,
};

function part(name, calibration, extra) {
  return {
    name,
    passport: {
      ...characterized,
      readout: { absolute: 4, se: 0.02, unit: calibration.unit },
      ...extra,
      calibration,
    },
  };
}

function mismatches(result) {
  return result.diagnostics.filter((item) => item.code === 'E-CAL-MISMATCH');
}

test('the same calibration does not emit E-CAL-MISMATCH', () => {
  const result = passport.checkDesign(
    [part('pTet', fluorescence), part('pLac', { ...fluorescence })],
    { ...characterized, calibration: { ...fluorescence }, assayedOn: '2026-12-01' },
  );
  assert.deepEqual(mismatches(result), []);
  assert.equal(result.score, 1);
  assert.equal(result.diagnostics.length, 0);
});

test('a different gain, lot, instrument, unit, or factor emits E-CAL-MISMATCH', () => {
  const gain = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence, gain: 800 }, assayedOn: '2026-12-01' },
  );
  assert.equal(mismatches(gain).length, 1);
  assert.equal(mismatches(gain)[0].severity, 'error');
  assert.equal(gain.score, 1);
  assert.match(mismatches(gain)[0].message, /gain 1000 differs from gain 800/);

  const lot = passport.checkDesign(
    [part('pTet', fluorescence), part('pLac', { ...fluorescence, lot: 'FL-2' })],
    { ...characterized, assayedOn: '2026-12-01' },
  );
  assert.equal(mismatches(lot).length, 1);
  assert.match(mismatches(lot)[0].message, /lot FL-2 differs from lot FL-1/);

  const instrument = passport.checkDesign(
    [part('pTet', fluorescence), part('pLac', { ...fluorescence, instrument: 'Spark' })],
    { ...characterized, assayedOn: '2026-12-01' },
  );
  assert.equal(mismatches(instrument).length, 1);
  assert.match(mismatches(instrument)[0].message, /reader Spark differs from reader CLARIOstar/);

  const unit = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence, unit: 'nM' }, assayedOn: '2026-12-01' },
  );
  assert.equal(mismatches(unit).length, 1);
  assert.match(mismatches(unit)[0].message, /unit MEFL differs from unit nM/);

  const factor = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence, factor: fluorescence.factor + 1e-4 }, assayedOn: '2026-12-01' },
  );
  assert.equal(mismatches(factor).length, 1);
  assert.match(mismatches(factor)[0].message, /factor 0\.1 differs from factor /);

  const within = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence, factor: fluorescence.factor + 1e-9 }, assayedOn: '2026-12-01' },
  );
  assert.deepEqual(mismatches(within), []);

  const omittedLot = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence, lot: '' }, assayedOn: '2026-12-01' },
  );
  assert.deepEqual(mismatches(omittedLot), []);
});

test('an expired calibration emits E-CAL-MISMATCH and a fresh one does not', () => {
  const expiredFluorescence = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence }, assayedOn: '2026-12-03' },
  );
  assert.equal(mismatches(expiredFluorescence).length, 1);
  assert.equal(mismatches(expiredFluorescence)[0].severity, 'error');
  assert.match(mismatches(expiredFluorescence)[0].message, /older than the assay/);

  const freshFluorescence = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence }, assayedOn: '2026-12-02' },
  );
  assert.deepEqual(mismatches(freshFluorescence), []);

  const absorbance = {
    ...fluorescence,
    channel: 'absorbance',
    unit: 'particles',
    lot: 'OD-1',
  };
  const expiredAbsorbance = passport.checkDesign(
    [part('pTet', absorbance)],
    { ...characterized, calibration: { ...absorbance }, assayedOn: '2026-12-09' },
  );
  assert.equal(mismatches(expiredAbsorbance).length, 1);
  assert.match(mismatches(expiredAbsorbance)[0].message, /limit is 7/);

  const freshAbsorbance = passport.checkDesign(
    [part('pTet', absorbance)],
    { ...characterized, calibration: { ...absorbance }, assayedOn: '2026-12-08' },
  );
  assert.deepEqual(mismatches(freshAbsorbance), []);

  const overridden = passport.checkDesign(
    [part('pTet', { ...fluorescence, maxAgeDays: 1 })],
    { ...characterized, calibration: { ...fluorescence, maxAgeDays: 1 }, assayedOn: '2026-12-03', maxAgeDays: 10 },
  );
  assert.deepEqual(mismatches(overridden), []);

  const future = passport.checkDesign(
    [part('pTet', fluorescence)],
    { ...characterized, calibration: { ...fluorescence }, assayedOn: '2026-11-30' },
  );
  assert.equal(mismatches(future).length, 1);
  assert.match(mismatches(future)[0].message, /after the assay/);
});

test('an unreliable calibration stays W-CAL when the absolute scale matches', () => {
  const result = passport.checkDesign(
    [part('pTet', { ...fluorescence, reliable: false })],
    { ...characterized, calibration: { ...fluorescence, reliable: false }, assayedOn: '2026-12-01' },
  );
  assert.deepEqual(mismatches(result), []);
  assert.equal(result.diagnostics.length, 1);
  assert.equal(result.diagnostics[0].code, 'W-CAL');
  assert.equal(result.diagnostics[0].severity, 'info');
  assert.match(result.diagnostics[0].message, /factor 0\.1/);
  assert.match(result.diagnostics[0].message, /factor SE 0\.001/);
});

test('passport display and PROV keep the factor, its standard error, and the MEFL or nM value', () => {
  const mefl = part('pTet', fluorescence).passport;
  const meflShown = passport.formatCalibration(mefl);
  const meflProv = passport.toProv(mefl);
  assert.match(meflShown, /unit MEFL/);
  assert.match(meflShown, /factor 0\.1/);
  assert.match(meflShown, /factor SE 0\.001/);
  assert.match(meflShown, /gain 1000/);
  assert.match(meflShown, /lot FL-1/);
  assert.match(meflShown, /reader CLARIOstar/);
  assert.match(meflShown, /calibrated 2026-12-01/);
  assert.match(meflShown, /readout 4 MEFL/);
  assert.equal(meflProv.wasGeneratedBy.calibration.factor, 0.1);
  assert.equal(meflProv.wasGeneratedBy.calibration.factorSe, 0.001);
  assert.match(meflProv.wasGeneratedBy.calibrationSummary, /factor 0\.1/);
  assert.match(meflProv.wasGeneratedBy.calibrationSummary, /factor SE 0\.001/);

  const nanomolar = {
    ...fluorescence,
    unit: 'nM',
    factor: 2.5,
    factorSe: 0.01,
    gain: 50,
    lot: 'NM-1',
    instrument: 'Synergy',
    calibratedOn: '2026-12-02',
  };
  const nmPassport = part('pLac', nanomolar, { readout: { absolute: 12, se: 0.2, unit: 'nM' } }).passport;
  const nmShown = passport.formatCalibration(nmPassport);
  const nmProv = passport.toProv(nmPassport);
  assert.match(nmShown, /unit nM/);
  assert.match(nmShown, /factor 2\.5/);
  assert.match(nmShown, /factor SE 0\.01/);
  assert.match(nmShown, /readout 12 nM/);
  assert.equal(nmProv.wasGeneratedBy.calibration.factor, 2.5);
  assert.equal(nmProv.wasGeneratedBy.calibration.factorSe, 0.01);
  assert.equal(nmProv.wasGeneratedBy.readout.unit, 'nM');
  assert.equal(nmProv.wasGeneratedBy.readout.absolute, 12);

  const sbol = require('../src/panels/sbol-export.js');
  const xml = sbol.createComponent({
    namespace: 'https://synbio.studio/',
    displayId: 'pLac',
    name: 'pLac',
    type: 'dna',
    role: 'promoter',
    passport: nmPassport,
  });
  assert.match(xml, /factor 2\.5/);
  assert.match(xml, /factor SE 0\.01/);
  assert.match(xml, /unit nM/);
});
