const test = require('node:test');
const assert = require('node:assert/strict');
const units = require('../src/panels/absolute-units-core.js');
const passport = require('../src/panels/context-passport-core.js');
const lock = require('../src/panels/repro-lockfile-core.js');
const sim = require('../src/panels/sim-engine.js');
const diag = require('../src/panels/bio-diagnostics-engine.js');

function line(amounts, slope, blank) {
  return amounts.map((amount) => ({ amount, signal: blank + slope * amount }));
}

test('a linear fluorescein series recovers the absolute amounts', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8, 16], 10, 5),
    blank: [5, 5, 5],
    gain: 1000,
    instrument: 'CLARIOstar',
    lot: 'FL-1',
    calibratedOn: '2026-12-01',
  });
  assert.equal(fit.reliable, true);
  assert.equal(fit.unit, 'MEFL');
  assert.ok(Math.abs(fit.slope - 10) < 1e-9);
  assert.ok(Math.abs(fit.intercept) < 1e-9);
  assert.ok(Math.abs(fit.factor - 0.1) < 1e-9);
  assert.ok(fit.r2 > 0.999);
  assert.equal(fit.factorSe, 0);
  const converted = units.convertValue(45, fit, { gain: 1000, instrument: 'CLARIOstar', assayedOn: '2026-12-01' });
  assert.equal(converted.reliable, true);
  assert.ok(Math.abs(converted.absolute - 4) < 1e-9);
  assert.equal(converted.se, 0);
  assert.deepEqual(converted.codes, []);
});

test('saturation at the top is excluded and a high sample is flagged', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: [
      { amount: 1, signal: 10 },
      { amount: 2, signal: 20 },
      { amount: 4, signal: 40 },
      { amount: 8, signal: 80 },
      { amount: 16, signal: 160 },
      { amount: 32, signal: 200 },
    ],
    blank: 0,
    gain: 1000,
  });
  assert.equal(fit.reliable, true);
  assert.ok(fit.codes.includes('W-CAL-SAT'));
  assert.ok(Math.abs(fit.slope - 10) < 1e-8);
  assert.equal(fit.maxAmount, 16);
  const high = units.convertValue(250, fit, { gain: 1000 });
  assert.equal(high.reliable, false);
  assert.ok(high.codes.includes('W-CAL-SAT'));
  assert.ok(Math.abs(high.absolute - 25) < 1e-8);
});

test('points inside the blank noise are left out of the factor', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: [
      { amount: 0.1, signal: 100 },
      { amount: 1, signal: 110 },
      { amount: 2, signal: 120 },
      { amount: 4, signal: 140 },
      { amount: 8, signal: 180 },
    ],
    blank: [100, 100, 100],
    gain: 50,
  });
  assert.equal(fit.reliable, true);
  assert.equal(fit.n, 4);
  assert.ok(fit.levels.some((level) => level.amount === 0.1 && level.role === 'noise'));
  const converted = units.convertValue(140, fit, { gain: 50 });
  assert.equal(converted.reliable, true);
  assert.ok(Math.abs(converted.absolute - 4) < 1e-8);
});

test('too few valid levels do not produce a factor', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4], 10, 0),
    blank: 0,
  });
  assert.equal(fit.reliable, false);
  assert.equal(fit.factor, null);
  assert.ok(fit.codes.includes('E-CAL-POINTS'));
  const converted = units.convertValue(20, fit, {});
  assert.equal(converted.absolute, null);
  assert.ok(converted.codes.includes('E-CAL-POINTS'));
});

test('a low R² curve is not a usable calibration', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: [
      { amount: 1, signal: 10 },
      { amount: 2, signal: 100 },
      { amount: 4, signal: 15 },
      { amount: 8, signal: 220 },
    ],
    blank: 0,
  });
  assert.equal(fit.reliable, false);
  assert.ok(fit.r2 < 0.98);
  assert.ok(fit.codes.includes('E-CAL-R2'));
  assert.equal(units.convertValue(50, fit, {}).absolute, null);
});

test('a blank above the standards is reported and blocks the factor', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0).map((point) => ({ amount: point.amount, signal: point.signal + 100 })),
    blank: [500],
  });
  assert.equal(fit.reliable, false);
  assert.ok(fit.codes.includes('W-CAL-BLANK'));
  assert.ok(fit.codes.includes('E-CAL-POINTS'));
  assert.equal(fit.factor, null);
});

test('a noisy blank warns while a line above that noise still converts', () => {
  const fit = units.fitCalibrant({
    channel: 'absorbance',
    points: [
      { amount: 1, signal: 400 },
      { amount: 2, signal: 700 },
      { amount: 4, signal: 1300 },
      { amount: 8, signal: 2500 },
    ],
    blank: [0, 0, 90],
  });
  assert.equal(fit.unit, 'particles');
  assert.equal(fit.reliable, true);
  assert.ok(fit.codes.includes('W-CAL-BLANK'));
  const converted = units.convertValue(700, fit, {});
  assert.equal(converted.reliable, true);
  assert.ok(Math.abs(converted.absolute - 2) < 1e-8);
});

test('one wild replicate does not set the slope', () => {
  const points = [];
  [1, 2, 4, 8, 16].forEach((amount) => {
    points.push({ amount, signal: 10 * amount }, { amount, signal: 10 * amount }, { amount, signal: 10 * amount });
  });
  points.push({ amount: 8, signal: 10000 });
  const fit = units.fitCalibrant({ channel: 'fluorescence', points, blank: 0, gain: 1000 });
  assert.equal(fit.reliable, true);
  assert.ok(Math.abs(fit.slope - 10) < 0.5, `slope ${fit.slope}`);
});

test('blank uncertainty widens the converted interval', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 10),
    blank: [9, 11],
    gain: 1000,
    calibratedOn: '2026-12-01',
  });
  assert.equal(fit.reliable, true);
  const converted = units.convertValue(50, fit, { gain: 1000, assayedOn: '2026-12-01' });
  assert.ok(Math.abs(converted.absolute - 4) < 1e-8);
  assert.ok(Math.abs(converted.se - 0.1) < 1e-8);
  assert.ok(converted.interval95[0] < 4 && converted.interval95[1] > 4);
  assert.ok(Math.abs(converted.interval95[1] - converted.interval95[0] - 0.392) < 1e-8);
});

test('a different gain or instrument does not convert', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    instrument: 'CLARIOstar',
    calibratedOn: '2026-12-01',
  });
  const gain = units.convertValue(40, fit, { gain: 800, instrument: 'CLARIOstar', assayedOn: '2026-12-01' });
  assert.equal(gain.absolute, null);
  assert.ok(gain.codes.includes('E-CAL-GAIN'));
  const instrument = units.convertValue(40, fit, { gain: 1000, instrument: 'Spark', assayedOn: '2026-12-01' });
  assert.equal(instrument.absolute, null);
  assert.ok(instrument.codes.includes('E-CAL-INSTRUMENT'));
});

test('an old calibration and a future calibration are expired', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    calibratedOn: '2026-12-01',
  });
  const expired = units.convertValue(40, fit, { gain: 1000, assayedOn: '2026-12-03' });
  assert.equal(expired.absolute, null);
  assert.ok(expired.codes.includes('E-CAL-EXPIRED'));
  const sameDay = units.convertValue(40, fit, { gain: 1000, assayedOn: '2026-12-02' });
  assert.equal(sameDay.reliable, true);
  assert.ok(Math.abs(sameDay.absolute - 4) < 1e-9);
  const backwards = units.convertValue(40, fit, { gain: 1000, assayedOn: '2026-11-30' });
  assert.ok(backwards.codes.includes('E-CAL-EXPIRED'));
  const od = units.fitCalibrant({
    channel: 'absorbance',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    calibratedOn: '2026-12-01',
  });
  assert.equal(units.convertValue(40, od, { assayedOn: '2026-12-08' }).reliable, true);
  assert.ok(units.convertValue(40, od, { assayedOn: '2026-12-09' }).codes.includes('E-CAL-EXPIRED'));
});

test('a reading below the linear window is flagged and still reported', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 10),
    blank: [10],
    gain: 1000,
  });
  const low = units.convertValue(15, fit, { gain: 1000 });
  assert.equal(low.reliable, false);
  assert.ok(low.codes.includes('E-CAL-RANGE'));
  assert.ok(Math.abs(low.absolute - 0.5) < 1e-8);
});

test('carryover after a saturated calibrant is marked, and a rising background is marked', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: [
      { amount: 1, signal: 10 },
      { amount: 2, signal: 20 },
      { amount: 4, signal: 40 },
      { amount: 8, signal: 80 },
      { amount: 16, signal: 400 },
      { amount: 32, signal: 420 },
    ],
    blank: 0,
    gain: 1000,
  });
  assert.equal(fit.reliable, true);
  assert.ok(Math.abs(fit.slope - 10) < 1e-6);
  assert.ok(fit.codes.includes('W-CAL-CARRY'));
  assert.ok(fit.levels.some((level) => level.amount === 16 && level.role === 'carryover'));
  const series = units.convertSeries(
    [{ t: 0, raw: 20 }, { t: 10, raw: 50 }, { t: 20, raw: 90 }, { t: 30, raw: 5000 }],
    fit,
    { gain: 1000, background: [10, 10, 80, 160] },
  );
  assert.equal(series.points[0].reliable, true);
  assert.ok(Math.abs(series.points[0].absolute - 1) < 1e-8);
  assert.equal(series.points[3].reliable, false);
  assert.ok(series.points[3].codes.includes('W-CAL-SAT'));
  assert.ok(series.codes.includes('W-CAL-CARRY'));
});

test('per-cell MEFL propagates both standard errors', () => {
  const cells = units.perCell(
    { absolute: 1000, se: 10, unit: 'MEFL', reliable: true },
    { absolute: 100, se: 5, unit: 'particles', reliable: true },
  );
  assert.equal(cells.perCell, 10);
  assert.ok(Math.abs(cells.se - Math.sqrt(0.26)) < 1e-12);
  assert.equal(cells.unit, 'MEFL/particles');
  assert.equal(cells.reliable, true);
});

test('a plate converts fluorescence, particles, and MEFL per particle', () => {
  const fluorescence = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    instrument: 'CLARIOstar',
    lot: 'FL-1',
    calibratedOn: '2026-12-01',
  });
  const absorbance = units.fitCalibrant({
    channel: 'absorbance',
    points: line([10, 20, 40, 80], 0.01, 0),
    blank: 0,
    instrument: 'CLARIOstar',
    calibratedOn: '2026-12-01',
  });
  const plate = units.convertPlate({
    fluorescence,
    absorbance,
    assay: { gain: 1000, instrument: 'CLARIOstar', assayedOn: '2026-12-01' },
    wells: [{
      id: 'A1',
      fluorescence: 40,
      absorbance: 0.2,
      series: [{ t: 0, raw: 20, absorbance: 0.1 }, { t: 60, raw: 80, absorbance: 0.4 }],
    }],
  });
  const well = plate.wells[0];
  assert.ok(Math.abs(well.fluorescence.absolute - 4) < 1e-8);
  assert.ok(Math.abs(well.absorbance.absolute - 20) < 1e-6);
  assert.ok(Math.abs(well.perCell.perCell - 0.2) < 1e-6);
  assert.ok(Math.abs(well.series.points[1].perCell.perCell - 0.2) < 1e-6);
});

test('cytometry events use the median and flag a saturated tail', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
  });
  const events = [10, 20, 30, 40, 50, 200];
  const converted = units.convertDistribution(events, fit, { gain: 1000 });
  assert.equal(converted.n, 6);
  assert.ok(Math.abs(converted.median - 35) < 1e-9);
  assert.ok(converted.saturatedFraction > 0.01);
  assert.equal(converted.reliable, false);
  assert.ok(converted.codes.includes('W-CAL-SAT'));
});

test('fluorescein micromolar wells become molecules', () => {
  const molecules = units.moleculesFromFluorescein(10, 200);
  assert.ok(Math.abs(molecules - 10 * 200 * 6.02214076e11) < 1);
  const points = units.parseTable('10 200 1000\n5 200 500', { mode: 'fluorescein' });
  assert.equal(points.length, 2);
  assert.ok(Math.abs(points[0].amount - molecules) < 1);
  const particles = units.particlesFromConcentration(1e8, 200);
  assert.equal(particles, 2e7);
  const parsed = units.parseTable('1 10\n2 20 21', { mode: 'amount' });
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].signal, 21);
});

test('reader wells keep the first reading and the kinetic series', () => {
  const wells = units.wellsFromReader({
    wells: {
      A1: { raw: [12, 30], kinetic: [{ time: 0, value: 12 }, { time: 60, value: 30 }] },
      B1: { values: [0.2, 0.4] },
    },
  });
  const a1 = wells.find((well) => well.id === 'A1');
  assert.equal(a1.raw, 12);
  assert.equal(a1.series[1].t, 60);
  assert.equal(a1.series[1].raw, 30);
  assert.equal(wells.find((well) => well.id === 'B1').series.length, 2);
});

test('a calibrated readout is stored on the passport and compared by gain', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    instrument: 'CLARIOstar',
    lot: 'FL-1',
    calibratedOn: '2026-12-01',
  });
  const measured = units.convertValue(40, fit, { gain: 1000, instrument: 'CLARIOstar', assayedOn: '2026-12-01' });
  const base = {
    host: { name: 'E. coli MG1655', category: 'bacteria' },
    medium: 'LB',
    temperatureC: 37,
    origin: 'ColE1',
    copyNumber: 20,
    instrument: 'plate-reader',
  };
  const characterized = units.characterize(base, fit, { ...measured, perCell: { perCell: 0.2, se: 0.01, unit: 'MEFL/particles', reliable: true } });
  assert.equal(characterized.calibration.factor, fit.factor);
  assert.equal(characterized.calibration.gain, 1000);
  assert.equal(characterized.calibration.lot, 'FL-1');
  assert.equal(characterized.readout.absolute, measured.absolute);
  assert.equal(characterized.readout.perCell, 0.2);
  const prov = passport.toProv(characterized);
  assert.equal(prov.wasGeneratedBy.calibration.factor, fit.factor);
  assert.equal(prov.wasGeneratedBy.calibration.factorSe, fit.factorSe);
  assert.equal(prov.wasGeneratedBy.calibration.instrument, 'CLARIOstar');
  assert.equal(prov.wasGeneratedBy.calibration.lot, 'FL-1');
  assert.equal(prov.wasGeneratedBy.readout.perCell, 0.2);
  assert.equal(prov.wasGeneratedBy.readout.unit, 'MEFL');
  const shown = passport.formatCalibration(characterized);
  assert.match(shown, /unit MEFL/);
  assert.match(shown, /factor /);
  assert.match(shown, /factor SE/);
  assert.match(shown, /gain 1000/);
  assert.match(shown, /lot FL-1/);
  assert.match(shown, /reader CLARIOstar/);
  assert.match(shown, /calibrated 2026-12-01/);
  assert.match(prov.wasGeneratedBy.calibrationSummary, /factor /);
  assert.match(prov.wasGeneratedBy.calibrationSummary, /factor SE/);
  assert.ok(shown.includes(String(fit.factor)));
  assert.ok(prov.wasGeneratedBy.calibrationSummary.includes(String(fit.factorSe)));
  const same = passport.checkDesign([{ name: 'pTet', passport: characterized }], { ...base, calibration: characterized.calibration });
  assert.equal(same.diagnostics.length, 0);
  assert.equal(same.score, 1);
  const drifted = passport.checkDesign(
    [{ name: 'pTet', passport: characterized }],
    { ...base, calibration: { ...characterized.calibration, gain: 800 } },
  );
  assert.equal(drifted.score, 1);
  assert.equal(drifted.diagnostics.length, 1);
  assert.equal(drifted.diagnostics[0].code, 'E-CAL-MISMATCH');
  assert.equal(drifted.diagnostics[0].severity, 'error');
  assert.match(drifted.diagnostics[0].message, /gain 1000/);
  assert.match(drifted.diagnostics[0].message, /factor /);
  assert.match(drifted.diagnostics[0].message, /factor SE/);
});

test('the editor passport emits E-CAL-MISMATCH when calibration gains differ', () => {
  const source = [
    'circuit demo {',
    '  promoter: pTet',
    '  passport pTet {',
    '    host: "E. coli MG1655"',
    '    medium: LB',
    '    temperature: 37',
    '    instrument: plate-reader',
    '    cal_gain: 1000',
    '    cal_unit: MEFL',
    '    cal_factor: 0.1',
    '    cal_factor_se: 0.001',
    '    cal_reader: CLARIOstar',
    '    cal_lot: FL-1',
    '    cal_date: 2026-12-01',
    '  }',
    '  context {',
    '    host: "E. coli MG1655"',
    '    medium: LB',
    '    temperature: 37',
    '    instrument: plate-reader',
    '    cal_gain: 800',
    '    cal_unit: MEFL',
    '    cal_factor: 0.1',
    '    cal_factor_se: 0.001',
    '    cal_reader: CLARIOstar',
    '    cal_lot: FL-1',
    '    cal_date: 2026-12-01',
    '    assay_date: 2026-12-01',
    '  }',
    '}',
  ].join('\n');
  const markers = diag.runDiagnostics(source).filter((item) => item.code === 'E-CAL-MISMATCH' || item.code === 'W-CAL' || item.code === 'W-CTX');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'E-CAL-MISMATCH');
  assert.equal(markers[0].severity, 'error');
  assert.match(markers[0].message, /gain 1000/);
  assert.match(markers[0].message, /factor 0\.1/);
  assert.match(markers[0].message, /factor SE 0\.001/);
});

function editorCircuit(passports, contextLines) {
  return [
    'circuit demo {',
    '  promoter: pTet',
    ...passports.flatMap((block) => block),
    '  context {',
    '    host: "E. coli MG1655"',
    '    medium: LB',
    '    temperature: 37',
    '    instrument: plate-reader',
    ...contextLines,
    '  }',
    '}',
  ].join('\n');
}

function passportBlock(name, lines) {
  return [`  passport ${name} {`, '    host: "E. coli MG1655"', '    medium: LB', '    temperature: 37', ...lines, '  }'];
}

test('the editor passport emits E-CAL-MISMATCH for a different lot or reader, and not for the same scale', () => {
  const shared = [
    '    cal_gain: 1000',
    '    cal_unit: MEFL',
    '    cal_channel: fluorescence',
    '    cal_factor: 0.1',
    '    cal_factor_se: 0.001',
    '    cal_date: 2026-12-01',
  ];
  const same = diag.runDiagnostics(editorCircuit(
    [passportBlock('pTet', [...shared, '    cal_reader: CLARIOstar', '    cal_lot: FL-1'])],
    [...shared, '    cal_reader: CLARIOstar', '    cal_lot: FL-1', '    assay_date: 2026-12-01'],
  )).filter((item) => item.code === 'E-CAL-MISMATCH');
  assert.equal(same.length, 0);

  const lot = diag.runDiagnostics(editorCircuit(
    [
      passportBlock('pTet', [...shared, '    cal_reader: CLARIOstar', '    cal_lot: FL-1']),
      passportBlock('pLac', [...shared, '    cal_reader: CLARIOstar', '    cal_lot: FL-2']),
    ],
    ['    assay_date: 2026-12-01'],
  )).filter((item) => item.code === 'E-CAL-MISMATCH');
  assert.equal(lot.length, 1);
  assert.equal(lot[0].severity, 'error');
  assert.match(lot[0].message, /lot FL-2/);

  const reader = diag.runDiagnostics(editorCircuit(
    [
      passportBlock('pTet', [...shared, '    cal_reader: CLARIOstar', '    cal_lot: FL-1']),
      passportBlock('pLac', [...shared, '    cal_reader: Spark', '    cal_lot: FL-1']),
    ],
    ['    assay_date: 2026-12-01'],
  )).filter((item) => item.code === 'E-CAL-MISMATCH');
  assert.equal(reader.length, 1);
  assert.match(reader[0].message, /reader Spark/);
});

test('the editor passport emits E-CAL-MISMATCH when the calibration is expired', () => {
  const lines = [
    '    cal_gain: 1000',
    '    cal_unit: MEFL',
    '    cal_channel: fluorescence',
    '    cal_factor: 0.1',
    '    cal_factor_se: 0.001',
    '    cal_reader: CLARIOstar',
    '    cal_lot: FL-1',
    '    cal_date: 2026-12-01',
  ];
  const expired = diag.runDiagnostics(editorCircuit(
    [passportBlock('pTet', lines)],
    [...lines, '    assay_date: 2026-12-03'],
  )).filter((item) => item.code === 'E-CAL-MISMATCH');
  assert.equal(expired.length, 1);
  assert.equal(expired[0].severity, 'error');
  assert.match(expired[0].message, /older than the assay/);
  assert.match(expired[0].message, /factor 0\.1/);
  assert.match(expired[0].message, /factor SE 0\.001/);

  const held = diag.runDiagnostics(editorCircuit(
    [passportBlock('pTet', lines)],
    [...lines, '    assay_date: 2026-12-03', '    max_age_days: 10'],
  )).filter((item) => item.code === 'E-CAL-MISMATCH');
  assert.equal(held.length, 0);
});

test('synbio.lock records the calibration and warns when the factor changes', () => {
  const fit = units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    instrument: 'CLARIOstar',
    lot: 'FL-1',
    calibratedOn: '2026-12-01',
  });
  const calibration = units.lockRecord(fit);
  const without = lock.createLock({ design: { name: 'demo' }, hostCircuit: '1', databaseClient: '1', databaseCatalog: '1', simulation: { algorithm: 'ode', seed: 1, simEngine: '1', stochasticEngine: '1', parameters: {} } });
  const withCal = lock.createLock({ design: { name: 'demo' }, hostCircuit: '1', databaseClient: '1', databaseCatalog: '1', simulation: { algorithm: 'ode', seed: 1, simEngine: '1', stochasticEngine: '1', parameters: {} }, calibration });
  assert.equal(without.payload.calibration, undefined);
  assert.equal(withCal.payload.calibration.factor, calibration.factor);
  assert.equal(withCal.payload.calibration.lot, 'FL-1');
  assert.notEqual(without.signature, withCal.signature);
  const again = lock.createLock({ design: { name: 'demo' }, simulation: { algorithm: 'ode', seed: 1, simEngine: '1', stochasticEngine: '1', parameters: {} }, hostCircuit: '1', databaseClient: '1', databaseCatalog: '1', calibration: { ...calibration } });
  assert.equal(again.signature, withCal.signature);
  const same = lock.check(withCal, { calibration });
  assert.equal(same.diagnostics.some((item) => item.element === 'calibration'), false);
  const drifted = lock.check(withCal, { calibration: { ...calibration, gain: 800 } });
  const hit = drifted.diagnostics.find((item) => item.element === 'calibration');
  assert.equal(hit.code, 'W-REPRO');
  assert.match(hit.message, /gain/);
  const diff = lock.diffLock(withCal, { calibration: { ...calibration, factor: calibration.factor + 1 } });
  assert.match(diff.text, /Calibration factor/);
  const source = [
    'calibration gain 800',
    'calibration factor 0.2',
    'calibration lot FL-1',
    'calibration instrument CLARIOstar',
    'calibration date 2026-12-01',
    'calibration channel fluorescence',
    'calibration unit MEFL',
    'calibration reliable true',
    'synbio.lock',
    JSON.stringify(withCal),
  ].join('\n');
  const parsed = lock.environmentFromSource(source);
  assert.equal(parsed.calibration.gain, 800);
  assert.equal(parsed.calibration.calibratedOn, '2026-12-01');
  const fromEditor = lock.check(withCal, parsed);
  assert.ok(fromEditor.diagnostics.some((item) => item.element === 'calibration' && item.line === 1));
});

test('a measured MEFL anchors the reporter scale used by later models', () => {
  const code = 'circuit demo\npromoter: BBa_J23100\nrbs: BBa_B0034\ngene: BBa_E0040\nterminator: BBa_B0015\n';
  sim.clearReporterAnchor();
  const model = sim.buildModel(sim.parseCircuit(code));
  const measured = { absolute: model.protein_ss_nM * 10, se: model.protein_ss_nM, unit: 'MEFL', reliable: true };
  const anchor = units.anchorReporter(model.protein_ss_nM, measured);
  assert.ok(Math.abs(anchor.fluorescencePerNM - 10) < 1e-9);
  assert.ok(Math.abs(anchor.fluorescencePerNMSe - 1) < 1e-9);
  sim.applyReporterAnchor(anchor);
  const anchored = sim.buildModel(sim.parseCircuit(code));
  assert.equal(anchored.fluorescenceUnit, 'MEFL');
  assert.equal(anchored.flPerNM, 10);
  assert.ok(Math.abs(anchored.protein_ss_nM * anchored.flPerNM - measured.absolute) < 1e-6);
  const gfp = anchored.watchTargets.find((target) => target.id === 'GFP');
  assert.equal(gfp.unit, 'MEFL');
  assert.equal(gfp.flPerNM, 10);
  const parameters = units.simulationParameters(units.fitCalibrant({
    channel: 'fluorescence',
    points: line([1, 2, 4, 8], 10, 0),
    blank: 0,
    gain: 1000,
    instrument: 'CLARIOstar',
    lot: 'FL-1',
    calibratedOn: '2026-12-01',
  }), anchor);
  assert.equal(parameters.fluorescencePerNM, 10);
  assert.equal(parameters.fluorescenceUnit, 'MEFL');
  assert.equal(parameters.calibrationGain, 1000);
  sim.clearReporterAnchor();
  const restored = sim.buildModel(sim.parseCircuit(code));
  assert.equal(restored.fluorescenceUnit, 'RFU');
  assert.equal(restored.flPerNM, model.flPerNM);
});
