const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/panels/plate-doe-audit-core.js');
const units = require('../src/panels/absolute-units-core.js');

function wellsFrom(rows) {
  const wells = {};
  rows.forEach((row) => {
    wells[row.id] = {
      conditions: { inductor: row.level },
      condition: `inductor=${row.level}`,
    };
    if (row.blocked) wells[row.id].blocked = true;
  });
  return wells;
}

/* The current auto-assign walks runs in order and writes A1, A2, … B1.
   Twelve replicates of each level fill one row each. */
function rowMajorFactorPlate() {
  const wells = {};
  const letters = 'ABCDEFGH';
  for (let index = 0; index < 24; index++) {
    const row = letters[Math.floor(index / 12)];
    const col = (index % 12) + 1;
    const level = index < 12 ? '0' : '1';
    wells[`${row}${col}`] = {
      sample: `R${String(index + 1).padStart(2, '0')} r1`,
      condition: `inductor=${level}`,
      conditions: { inductor: level },
    };
  }
  return wells;
}

function balancedPlate() {
  const wells = {};
  ['B', 'C', 'D', 'E'].forEach((row, r) => {
    [2, 3, 4, 5].forEach((col, c) => {
      const level = (r + c) % 2 === 0 ? '0' : '1';
      wells[`${row}${col}`] = { conditions: { inductor: level } };
    });
  });
  return wells;
}

function reorder(wells) {
  const out = {};
  Object.keys(wells).reverse().forEach((key) => {
    out[key] = wells[key];
  });
  return out;
}

function auditPlate(wells, extra) {
  return core.audit(Object.assign({
    doe: { replicates: 2, randomization_seed: 42, factors: [{ name: 'inductor', levels: ['0', '1'] }] },
    plate: { format: 96, wells },
    hypothesis: { success_metric: '' },
  }, extra));
}

test('student t quantiles match the published two-sided 5% and 80% points', () => {
  assert.ok(Math.abs(core.studentTQuantile(0.975, 4) - 2.776445105) < 1e-3);
  assert.ok(Math.abs(core.studentTQuantile(0.8, 4) - 0.940703444) < 1e-3);
  assert.ok(Math.abs(core.studentTQuantile(0.975, 2) - 4.30265273) < 1e-3);
});

test('a row-major plate reports E-DOE for the factor aliased with the row', () => {
  const report = auditPlate(rowMajorFactorPlate());
  const row = report.diagnostics.find((item) => item.code === 'E-DOE' && /factor inductor está 100% aliado con la fila/.test(item.message));
  assert.ok(row, report.diagnostics.map((item) => item.message).join('\n'));
  assert.match(row.message, /efecto no separable del gradiente de fila/);
  const alias = report.aliases.find((item) => item.factor === 'inductor' && item.axis === 'row');
  assert.equal(alias.percent, 100);
  assert.equal(alias.separable, false);
});

test('a balanced plate has no E-DOE', () => {
  const report = auditPlate(balancedPlate());
  assert.equal(report.diagnostics.some((item) => item.code === 'E-DOE'), false, report.diagnostics.map((item) => item.message).join('\n'));
  assert.ok(report.aliases.every((item) => item.separable));
  assert.deepEqual(report.swaps, []);
});

test('controls on the border are W-DOE with the border count', () => {
  const wells = balancedPlate();
  ['A1', 'A2', 'A3', 'A12', 'H1', 'H2', 'H12', 'B1', 'B12'].forEach((id) => {
    wells[id] = { role: 'negative', control: true };
  });
  ['C6', 'D6', 'E6'].forEach((id) => {
    wells[id] = { role: 'negative', control: true };
  });
  const report = auditPlate(wells);
  const warning = report.diagnostics.find((item) => item.code === 'W-DOE' && /pocillos de control en el borde/.test(item.message));
  assert.ok(warning);
  assert.equal(warning.message, 'W-DOE: 9/12 pocillos de control en el borde');
  assert.equal(report.diagnostics.some((item) => item.code === 'E-DOE'), false);
});

test('minimum detectable fold uses the measured CV and emits E-DOE when the criterion is smaller', () => {
  const cv = 0.2;
  const n = 3;
  const detected = core.minimumDetectableFold(cv, n, core.DEFAULT_ALPHA, core.DEFAULT_POWER);
  const sigma = Math.sqrt(Math.log(1 + cv * cv));
  const expected = Math.exp((core.studentTQuantile(0.975, 4) + core.studentTQuantile(0.8, 4)) * sigma * Math.sqrt(2 / n));
  assert.ok(Math.abs(detected.fold - expected) < 1e-9);
  assert.ok(detected.fold > 1.5);

  const report = core.audit({
    doe: { replicates: n, randomization_seed: 1 },
    hypothesis: { success_metric: 'la señal debe subir 1.05× respecto al control' },
    noise: { cv },
    plate: { format: 96, wells: {} },
  });
  const error = report.diagnostics.find((item) => item.code === 'E-DOE' && /detectas/.test(item.message));
  assert.ok(error);
  assert.equal(error.message, `E-DOE: con CV ${core.formatCv(cv)} y n=${n} detectas ${core.formatFold(detected.fold)}, tu criterio pide 1.05× → n=${report.power.requiredN}`);
  assert.ok(report.power.requiredN > n);
  assert.equal(report.power.sufficient, false);

  const enough = core.requiredReplicates(cv, 1.05, core.DEFAULT_ALPHA, core.DEFAULT_POWER);
  const passed = core.audit({
    doe: { replicates: enough, randomization_seed: 1 },
    hypothesis: { success_metric: '1.05×' },
    noise: { cv },
    plate: { format: 96, wells: {} },
  });
  assert.equal(passed.power.sufficient, true);
  assert.equal(passed.diagnostics.some((item) => item.code === 'E-DOE'), false);

  const missing = core.audit({
    doe: { replicates: n, randomization_seed: 1 },
    hypothesis: { success_metric: '1.3×' },
    plate: { format: 96, wells: {} },
  });
  assert.ok(missing.diagnostics.some((item) => item.code === 'W-DOE' && item.message === 'W-DOE: no hay calibración medida; no se calcula el efecto mínimo detectable'));
  assert.equal(missing.diagnostics.some((item) => /detectas/.test(item.message)), false);
  assert.equal(missing.power.measured, false);
});

test('blank readings and predictionSe are the measured noise, not a stand-in CV', () => {
  const blank = [100, 110, 90, 105];
  const fit = units.fitCalibrant({ blank, points: [], channel: 'fluorescence' });
  assert.ok(fit.blankN >= 2);
  assert.ok(fit.blankMean > 0);
  const fromBlank = core.audit({
    doe: { replicates: 8, randomization_seed: 1 },
    hypothesis: { success_metric: '2×' },
    noise: { blank },
    plate: { format: 96, wells: {} },
  });
  assert.equal(fromBlank.power.source, 'blankStats');
  assert.ok(Math.abs(fromBlank.power.cv - fit.blankSd / fit.blankMean) < 1e-12);

  const fromSe = core.audit({
    doe: { replicates: 8, randomization_seed: 1 },
    hypothesis: { success_metric: '2×' },
    noise: { predictionSe: 0.074, absolute: 1 },
    plate: { format: 96, wells: {} },
  });
  assert.equal(fromSe.power.source, 'predictionSe');
  assert.ok(Math.abs(fromSe.power.cv - 0.074) < 1e-12);
});

test('the seeded repair is deterministic, lowers the row alias, and never moves a blocked well', () => {
  const wells = rowMajorFactorPlate();
  wells.A1.blocked = true;
  const input = {
    doe: { replicates: 12, randomization_seed: 42, factors: [{ name: 'inductor', levels: ['0', '1'] }] },
    plate: { format: 96, wells, reserveBorder: true },
    pipette: { channels: 8, id: 'p300_multi_gen2' },
    hypothesis: { success_metric: '' },
  };
  const first = core.audit(input);
  const second = core.audit(input);
  assert.deepEqual(first.swaps, second.swaps);
  assert.ok(first.swaps.length >= 1);
  first.swaps.forEach((swap) => {
    assert.notEqual(swap.a, 'A1');
    assert.notEqual(swap.b, 'A1');
    assert.deepEqual(swap.label.split('↔').includes('A1'), false);
  });
  const repaired = core.applySwaps(wells, first.swaps);
  assert.equal(repaired.A1.blocked, true);
  assert.equal(repaired.A1.conditions.inductor, '0');
  const after = auditPlate(repaired, { doe: input.doe, plate: { format: 96, wells: repaired, reserveBorder: true } });
  const row = after.aliases.find((item) => item.factor === 'inductor' && item.axis === 'row');
  assert.ok(row.alias < 1);
  assert.equal(after.diagnostics.some((item) => item.code === 'E-DOE' && /aliado con la fila/.test(item.message)), false);
  const beforeRow = first.aliases.find((item) => item.factor === 'inductor' && item.axis === 'row').alias;
  assert.ok(row.alias < beforeRow);

  const otherSeed = core.audit(Object.assign({}, input, {
    doe: Object.assign({}, input.doe, { randomization_seed: 7 }),
  }));
  assert.ok(otherSeed.swaps.length >= 1);
  otherSeed.swaps.forEach((swap) => {
    assert.notEqual(swap.a, 'A1');
    assert.notEqual(swap.b, 'A1');
  });
});

test('reordering wells or runs does not change the audit', () => {
  const wells = rowMajorFactorPlate();
  const forward = auditPlate(wells);
  const backward = auditPlate(reorder(wells));
  assert.deepEqual(forward.diagnostics, backward.diagnostics);
  assert.deepEqual(forward.swaps, backward.swaps);
  assert.equal(forward.versionToken, backward.versionToken);
  assert.deepEqual(forward.aliases, backward.aliases);

  const runs = [
    { run_id: 'R01', replicate: 1, conditions: { temp: '30', inductor: '0' } },
    { run_id: 'R02', replicate: 1, conditions: { inductor: '0', temp: '37' } },
    { run_id: 'R03', replicate: 1, conditions: { temp: '30', inductor: '1' } },
    { run_id: 'R04', replicate: 1, conditions: { inductor: '1', temp: '37' } },
  ];
  const linked = {
    A1: { run_id: 'R01', sample: 'R01 r1' },
    A2: { run_id: 'R02', sample: 'R02 r1' },
    B1: { run_id: 'R03', sample: 'R03 r1' },
    B2: { run_id: 'R04', sample: 'R04 r1' },
  };
  const base = {
    hypothesis: { success_metric: '' },
    plate: { format: 96, wells: linked },
  };
  const left = core.audit(Object.assign({ doe: { randomization_seed: 3, runs } }, base));
  const right = core.audit(Object.assign({ doe: { randomization_seed: 3, runs: runs.slice().reverse() } }, base, {
    plate: { format: 96, wells: reorder(linked) },
  }));
  assert.deepEqual(left.diagnostics.map((item) => item.message), right.diagnostics.map((item) => item.message));
  assert.deepEqual(left.swaps, right.swaps);
  assert.equal(left.versionToken, right.versionToken);
});

test('a full multichannel column is not split', () => {
  const wells = {};
  'ABCDEFGH'.split('').forEach((row) => {
    wells[`${row}1`] = { conditions: { inductor: '0' } };
    wells[`${row}2`] = { conditions: { inductor: '1' } };
  });
  const report = core.audit({
    doe: { randomization_seed: 11, replicates: 8 },
    plate: { format: 96, wells },
    pipette: 'p300_multi_gen2',
    hypothesis: { success_metric: '' },
  });
  assert.equal(report.constraints.channels, 8);
  assert.equal(report.swaps.length, 0);
  assert.ok(report.diagnostics.some((item) => item.code === 'E-DOE' && /aliado con la columna/.test(item.message)));
  assert.ok(report.diagnostics.some((item) => item.code === 'W-DOE' && /columnas de multicanal/.test(item.message)));
});

test('a plate format the bench does not declare is E-DOE', () => {
  const report = core.audit({
    doe: { randomization_seed: 1 },
    plate: { format: 384, wells: {} },
    manifest: { instruments: [{ id: 'ot2', plateFormats: [96] }] },
    hypothesis: { success_metric: '' },
  });
  assert.ok(report.diagnostics.some((item) => item.code === 'E-DOE' && item.message === 'E-DOE: la placa es de 384 pocillos y el banco declara 96'));
});

test('diagnostics, the DBTL trailer, and the lock signature carry the audit', () => {
  const source = [
    'doe {',
    '  format: 96',
    '  seed: 42',
    '  well B2: inductor=0',
    '  well B3: inductor=0',
    '  well B4: inductor=0',
    '  well C2: inductor=1',
    '  well C3: inductor=1',
    '  well C4: inductor=1',
    '}',
  ].join('\n');
  const result = core.evaluateSource(source);
  assert.match(result.versionToken, /^plate-audit@1:[0-9a-f]{8}$/);
  assert.ok(result.diagnostics.some((item) => item.code === 'E-DOE' && /aliado con la fila/.test(item.message)));

  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(source).filter((item) => item.source === 'PlateDOE');
  assert.ok(markers.some((item) => item.code === 'E-DOE' && /aliado con la fila/.test(item.message)));
  assert.ok(markers.every((item) => item.source === 'PlateDOE'));

  const dbtl = require('../src/panels/dbtl-git-core.js');
  const message = dbtl.buildCommitMessage({ phase: 'test', context: { circuit: 'demo', plateAudit: result.versionToken } });
  assert.ok(message.trailers.includes(`DBTL-PlateAudit: ${result.versionToken}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).plateAudit, result.versionToken);
  const patch = dbtl.buildManifestPatch({ phase: 'test', plateAudit: result.versionToken });
  assert.equal(patch.dbtl.plate_audit, result.versionToken);
  const kept = dbtl.buildManifestPatch({ phase: 'test', previous: patch.dbtl });
  assert.equal(kept.dbtl.plate_audit, result.versionToken);

  const repro = require('../src/panels/repro-lockfile-core.js');
  const left = repro.createLock({ design: 'plate-demo', plateAudit: result });
  const right = repro.createLock({
    design: 'plate-demo',
    plateAudit: { ...result, aliases: result.aliases.slice().reverse(), swaps: result.swaps.slice().reverse() },
  });
  assert.equal(left.signature, right.signature);
  assert.equal(left.payload.plateAudit, result.versionToken);
  const other = repro.createLock({ design: 'plate-demo', plateAudit: 'plate-audit@1:00000000' });
  assert.notEqual(left.signature, other.signature);
  const drift = repro.check(left, { design: 'plate-demo', plateAudit: other.payload.plateAudit });
  assert.ok(drift.diagnostics.some((item) => item.code === 'W-REPRO' && /Plate audit changed/.test(item.message)));
  const diff = repro.diffLock(left, { design: 'plate-demo', plateAudit: other.payload.plateAudit });
  assert.match(diff.text, /Plate audit:/);
  const env = repro.environmentFromSource(`plate_audit ${result.versionToken}\nsynbio.lock\n`);
  assert.equal(env.plateAudit, result.versionToken);
});
