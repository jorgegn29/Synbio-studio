const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/result-memory-core.js');
const lock = require('../src/panels/repro-lockfile-core.js');
const sim = require('../src/panels/simulation-studio-core.js');
const cellforge = require('../src/panels/cellforge-core.js');
const foldCore = require('../src/panels/fold-studio-core.js');
const foundry = require('../src/panels/systems-foundry-core.js');
const foundryRuntime = require('../src/panels/systems-foundry-runtime.js');

function memoryStorage(initial) {
  const data = { ...(initial || {}) };
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    dump() { return data; },
  };
}

function quotaStorage(limit) {
  const inner = memoryStorage();
  return {
    getItem: (key) => inner.getItem(key),
    setItem(key, value) {
      if (String(value).length > limit) {
        const error = new Error('quota exceeded');
        error.name = 'QuotaExceededError';
        throw error;
      }
      inner.setItem(key, value);
    },
    dump: () => inner.dump(),
  };
}

function simPayload(overrides = {}) {
  return {
    project: 'repressilator',
    source: 'ejemplo',
    model: { ...sim.defaults },
    config: sim.config(),
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
    recordedAt: '2026-12-27T10:00:00.000Z',
    ...overrides,
  };
}

test('records a Simulation Studio run with fingerprints, seed, metrics and a SHA-256 digest', () => {
  const result = core.recordSimulation(core.emptyStore(), simPayload({
    cellforgeReference: { model: 'e_coli_core', fingerprint: 'abc123', objective: 'biomass' },
  }));
  assert.equal(result.duplicate, false);
  const record = result.record;
  assert.equal(record.tool, 'simulation-studio');
  assert.equal(record.project, 'repressilator');
  assert.equal(record.seed, 42);
  assert.equal(record.metrics.peak, 12.5);
  assert.equal(record.parameters.model.k_txn, sim.defaults.k_txn);
  assert.equal(record.digest, core.digestOf(record));
  assert.equal(record.digest, lock.sha256(lock.canonicalize({
    id: record.id,
    schemaVersion: 1,
    tool: record.tool,
    project: record.project,
    recordedAt: record.recordedAt,
    inputFingerprint: record.inputFingerprint,
    parameters: record.parameters,
    seed: record.seed,
    metrics: record.metrics,
    outputFingerprint: record.outputFingerprint,
    diagnostics: record.diagnostics,
    dependencies: record.dependencies,
    model: record.model,
  })));
  assert.equal(record.dependencies[0].kind, 'cellforge-reference');
  assert.equal(record.dependencies[0].fingerprint, 'abc123');
  assert.equal(JSON.stringify(record).includes('trajectory'), false);
});

test('does not store full trajectories even if a caller passes them', () => {
  const run = sim.run({ model: { ...sim.defaults }, config: sim.config() });
  const result = core.recordSimulation(core.emptyStore(), simPayload({
    metrics: { ...run.metrics, base: run.base, band: run.band, variants: run.variants },
  }));
  assert.equal(result.record.metrics.peak, run.metrics.peak);
  assert.equal(result.record.metrics.base, undefined);
  assert.equal(result.record.metrics.band, undefined);
  assert.equal(result.record.metrics.variants, undefined);
});

test('deduplicates diagnostics only when input and output fingerprints match', () => {
  let store = core.emptyStore();
  const first = core.recordDiagnostics(store, {
    project: 'p1',
    sourceText: 'circuit repressilator {}',
    markers: [{ code: 'W-GC', severity: 'warning', message: 'GC alto', source: 'BioDiag' }],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  store = first.store;
  const second = core.recordDiagnostics(store, {
    project: 'p1',
    sourceText: 'circuit repressilator {}',
    markers: [{ code: 'W-GC', severity: 'warning', message: 'GC alto', source: 'BioDiag' }],
    recordedAt: '2026-12-27T11:00:00.000Z',
  });
  assert.equal(second.duplicate, true);
  assert.equal(second.store.records.length, 1);
  assert.equal(second.record.id, first.record.id);

  store = core.recordSimulation(store, simPayload()).store;
  const again = core.recordSimulation(store, simPayload({ recordedAt: '2026-12-27T12:00:00.000Z' }));
  assert.equal(again.duplicate, true);
  assert.equal(again.store.records.filter((row) => row.tool === 'simulation-studio').length, 1);
});

test('keeps two simulation records when the same inputs produce a different output', () => {
  let store = core.recordSimulation(core.emptyStore(), simPayload()).store;
  const changed = core.recordSimulation(store, simPayload({
    metrics: { peak: 99, peakTime: 10, final: 9, auc: 12, crossing: 4 },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  assert.equal(changed.duplicate, false);
  assert.equal(changed.store.records.length, 2);
  const evidence = core.evidenceFor(changed.store, changed.record.id);
  assert.equal(evidence.deterministic.some((row) => row.basis === 'identical-inputs-different-output' && row.relation === 'contradicts'), true);
});

test('detects accidental alteration of a record digest', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload());
  const tampered = { ...recorded.record, metrics: { ...recorded.record.metrics, peak: 0 } };
  const report = core.verifyRecord(tampered, recorded.store);
  assert.equal(report.ok, false);
  assert.equal(report.issues.some((item) => item.code === 'digest-mismatch'), true);
});

test('reports a missing diagnostics reference', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit x {}',
    markers: [],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const simRecord = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
  }));
  const stripped = {
    ...simRecord.store,
    records: simRecord.store.records.filter((row) => row.id !== diag.record.id),
  };
  const provenance = core.provenance(stripped, simRecord.record.id);
  assert.equal(provenance.dependencies[0].present, false);
  assert.equal(provenance.integrity.issues.some((item) => item.code === 'missing-reference'), true);
});

test('diffs two runs of the same model and names the changed parameter', () => {
  const first = core.recordSimulation(core.emptyStore(), simPayload());
  const second = core.recordSimulation(first.store, simPayload({
    config: { ...sim.config(), amplitude: 2 },
    metrics: { peak: 20, peakTime: 70, final: 11, auc: 1100, crossing: 30 },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  const diff = core.diffRuns(second.store, first.record.id, second.record.id);
  assert.equal(diff.ok, true);
  assert.equal(diff.sameModel, true);
  assert.equal(diff.lines.some((line) => String(line.field).includes('amplitude')), true);
  const evidence = core.evidenceFor(second.store, second.record.id);
  assert.equal(evidence.deterministic.some((row) => row.basis === 'changed-parameter' && row.relation === 'contextualizes'), true);
});

test('stores only declared evidence relations and rejects an unknown one', () => {
  const first = core.recordSimulation(core.emptyStore(), simPayload());
  const second = core.recordSimulation(first.store, simPayload({
    config: { ...sim.config(), seed: 7 },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  const declared = core.declareEvidence(second.store, {
    from: first.record.id,
    to: second.record.id,
    relation: 'supports',
    note: 'misma tendencia',
    declaredAt: '2026-12-27T12:05:00.000Z',
  });
  const evidence = core.evidenceFor(declared.store, second.record.id);
  assert.equal(evidence.declared.length, 1);
  assert.equal(evidence.declared[0].relation, 'supports');
  assert.throws(() => core.declareEvidence(declared.store, {
    from: first.record.id,
    to: second.record.id,
    relation: 'guesses',
  }), /supports, contradicts o contextualizes/);
});

test('caps the number of stored records and drops the oldest', () => {
  let store = core.emptyStore();
  for (let i = 0; i < core.RECORD_CAP + 5; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    })).store;
  }
  assert.equal(store.records.length, core.RECORD_CAP);
  assert.equal(store.records.some((row) => row.seed === 1), false);
  assert.equal(store.records.some((row) => row.seed === core.RECORD_CAP + 5), true);
});

test('load treats corrupt or unversioned storage as an empty memory', () => {
  const corrupt = memoryStorage({ [core.STORAGE_KEY]: '{not json' });
  const loaded = core.load(corrupt);
  assert.equal(loaded.corrupt, true);
  assert.equal(loaded.store.records.length, 0);

  const wrong = memoryStorage({ [core.STORAGE_KEY]: JSON.stringify({ schema: 'other', schemaVersion: 1, records: [], evidence: [] }) });
  assert.equal(core.load(wrong).corrupt, true);

  const old = memoryStorage({ [core.STORAGE_KEY]: JSON.stringify({ schema: core.SCHEMA, schemaVersion: 99, records: [], evidence: [] }) });
  assert.equal(core.load(old).corrupt, true);
});

test('save recovers from a full quota by dropping older records', () => {
  const storage = quotaStorage(1800);
  let store = core.emptyStore();
  for (let i = 0; i < 12; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 11, 0, i)).toISOString(),
    })).store;
  }
  const saved = core.save(storage, store);
  assert.equal(saved.ok, true);
  assert.equal(saved.quota, true);
  assert.ok(saved.dropped > 0);
  const loaded = core.load(storage);
  assert.ok(loaded.store.records.length < store.records.length);
});

test('a save failure does not throw and does not prevent a later simulation', () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('disk full'); },
  };
  const persisted = core.persistSimulation(storage, simPayload());
  assert.equal(persisted.saved, false);
  const result = sim.run({ model: { ...sim.defaults }, config: sim.config() });
  assert.equal(Number.isFinite(result.metrics.peak), true);
});

test('provenance lists the diagnostics record a simulation depended on', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit x {}',
    markers: [{ code: 'I-OK', severity: 'info', message: 'ok' }],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const recorded = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
  }));
  const provenance = core.provenance(recorded.store, recorded.record.id);
  assert.equal(provenance.dependencies[0].present, true);
  assert.equal(provenance.dependents.length, 0);
  const reverse = core.provenance(recorded.store, diag.record.id);
  assert.equal(reverse.dependents[0].id, recorded.record.id);
});

test('live diagnostic hooks in app.js do not record result memory', () => {
  const app = fs.readFileSync(path.join(__dirname, '../src/panels/app.js'), 'utf8');
  const live = [
    'const bioDiagnostics = window.BioDiagnostics?.runDiagnostics ? window.BioDiagnostics.runDiagnostics(text) : [];',
    'const bioMarkers = window.BioDiagnostics.runDiagnostics(source);',
    'const bioMarkers = window.BioDiagnostics.runDiagnostics(code);',
  ];
  for (const snippet of live) {
    const at = app.indexOf(snippet);
    assert.ok(at >= 0, snippet);
    const windowText = app.slice(Math.max(0, at - 200), at + snippet.length + 200);
    assert.equal(windowText.includes('ResultMemory'), false);
    assert.equal(windowText.includes('persistDiagnostics'), false);
  }
});

test('Simulation Studio still keeps session history and records after a finished run', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/simulation-studio-workbench.js'), 'utf8');
  assert.equal(source.includes('state.history.push'), true);
  assert.equal(source.includes('recordSimulationRun'), true);
  assert.equal(source.includes('cellforgeReference'), true);
  assert.equal(source.includes('launchSnapshot'), true);
});

test('does not attach editor diagnostics when the simulation is the example model', () => {
  const storage = memoryStorage();
  let diagnosticsCalls = 0;
  const result = core.recordFinishedSimulation(storage, {
    ...simPayload(),
    derivedFromEditor: false,
    editorSourceText: 'circuit otro { gene: gfp }',
    editorFileName: 'otro.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics() {
      diagnosticsCalls += 1;
      return [{ code: 'W-GC', severity: 'warning', message: 'GC alto' }];
    },
  });
  assert.equal(diagnosticsCalls, 0);
  assert.equal(result.record.dependencies.length, 0);
  assert.equal(core.load(storage).store.records.length, 1);
  assert.equal(core.load(storage).store.records[0].tool, 'simulation-studio');
});

test('attaches diagnostics only when the simulation derives from that editor source', () => {
  const storage = memoryStorage();
  const sourceText = 'circuit repressilator { gene: lacI }';
  const result = core.recordFinishedSimulation(storage, {
    ...simPayload({ source: 'repressilator · parámetros estimados por SimEngine a partir de partes' }),
    derivedFromEditor: true,
    editorSourceText: sourceText,
    editorFileName: 'repressilator.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics(text) {
      assert.equal(text, sourceText);
      return [{ code: 'I-OK', severity: 'info', message: 'ok' }];
    },
  });
  const store = core.load(storage).store;
  assert.equal(store.records.length, 2);
  assert.equal(result.record.dependencies[0].kind, 'diagnostics-record');
  assert.equal(core.provenance(store, result.record.id).dependencies[0].present, true);
});

test('records the launch snapshot even if later context would differ', () => {
  const storage = memoryStorage();
  const snapshot = {
    project: 'alpha',
    source: 'ejemplo',
    model: { ...sim.defaults },
    config: sim.config(),
    cellforgeReference: { model: 'e_coli_core', fingerprint: 'launch-fp', objective: 'biomass' },
    derivedFromEditor: false,
    recordedAt: '2026-12-27T10:00:00.000Z',
  };
  const recorded = core.recordFinishedSimulation(storage, snapshot, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  });
  assert.equal(recorded.record.project, 'alpha');
  assert.equal(recorded.record.dependencies[0].fingerprint, 'launch-fp');
  const later = core.recordFinishedSimulation(storage, {
    ...snapshot,
    project: 'beta',
    cellforgeReference: { model: 'e_coli_core', fingerprint: 'later-fp', objective: 'biomass' },
    recordedAt: '2026-12-27T11:00:00.000Z',
  }, {
    metrics: { peak: 13, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  });
  assert.equal(later.record.project, 'beta');
  assert.equal(core.load(storage).store.records.find((row) => row.project === 'alpha').dependencies[0].fingerprint, 'launch-fp');
});

test('cap eviction prunes dangling diagnostics dependencies without reporting corruption', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit x {}',
    markers: [{ code: 'I-OK', severity: 'info', message: 'ok' }],
    recordedAt: '2026-12-27T09:00:00.000Z',
  });
  let store = diag.store;
  for (let i = 0; i < core.RECORD_CAP; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      diagnosticsRecordId: diag.record.id,
      diagnosticsFingerprint: diag.record.outputFingerprint,
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    })).store;
  }
  assert.equal(store.records.length, core.RECORD_CAP);
  assert.equal(store.records.some((row) => row.id === diag.record.id), false);
  assert.equal(store.records.every((row) => (row.dependencies || []).every((dep) => dep.kind !== 'diagnostics-record')), true);
  assert.equal(core.verifyStore(store).ok, true);
});

test('quota eviction also prunes dangling diagnostics dependencies', () => {
  const storage = quotaStorage(2200);
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit x {}',
    markers: [],
    recordedAt: '2026-12-27T09:00:00.000Z',
  });
  let store = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
    recordedAt: '2026-12-27T10:00:00.000Z',
  })).store;
  for (let i = 0; i < 8; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 2 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 11, 0, i)).toISOString(),
    })).store;
  }
  const saved = core.save(storage, store);
  assert.equal(saved.ok, true);
  const loaded = core.load(storage);
  assert.equal(loaded.corrupt, false);
  assert.equal(core.verifyStore(loaded.store).ok, true);
  assert.equal(loaded.store.records.every((row) => (row.dependencies || []).every((dep) => dep.kind !== 'diagnostics-record' || loaded.store.records.some((item) => item.id === dep.ref))), true);
});

test('a pre-existing missing diagnostics reference survives a later save and is still reported', () => {
  const storage = memoryStorage();
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit x {}',
    markers: [{ code: 'I-OK', severity: 'info', message: 'ok' }],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const recorded = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
  }));
  const stripped = {
    ...recorded.store,
    records: recorded.store.records.filter((row) => row.id !== diag.record.id),
  };
  const saved = core.save(storage, stripped);
  assert.equal(saved.ok, true);
  const loaded = core.load(storage);
  const simulation = loaded.store.records.find((row) => row.tool === 'simulation-studio');
  assert.equal(simulation.dependencies.some((dep) => dep.kind === 'diagnostics-record' && dep.ref === diag.record.id), true);
  assert.equal(core.verifyRecord(simulation, loaded.store).issues.some((item) => item.code === 'missing-reference'), true);
});

test('a tampered record that loses an evicted dependency still reports digest-mismatch', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit x {}',
    markers: [],
    recordedAt: '2026-12-27T09:00:00.000Z',
  });
  const recorded = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
    recordedAt: '2026-12-27T09:30:00.000Z',
  }));
  const tampered = {
    ...recorded.store,
    records: recorded.store.records.map((row) => (
      row.id === recorded.record.id ? { ...row, digest: '0'.repeat(64) } : row
    )),
  };
  let store = tampered;
  for (let i = 0; i < core.RECORD_CAP - 1; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 100 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    })).store;
  }
  const remaining = store.records.find((row) => row.id === recorded.record.id);
  assert.ok(remaining);
  assert.equal(remaining.dependencies.some((dep) => dep.kind === 'diagnostics-record'), false);
  assert.equal(remaining.digest, '0'.repeat(64));
  assert.equal(core.verifyRecord(remaining, store).issues.some((item) => item.code === 'digest-mismatch'), true);
});

test('does not attach a diagnostics dependency unless that diagnostics record was saved', () => {
  const data = {};
  let writes = 0;
  const storage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) {
      writes += 1;
      if (writes === 1) throw new Error('disk full');
      data[key] = String(value);
    },
  };
  const result = core.recordFinishedSimulation(storage, {
    ...simPayload({ source: 'repressilator · parámetros estimados por SimEngine a partir de partes' }),
    derivedFromEditor: true,
    editorSourceText: 'circuit repressilator { gene: lacI }',
    editorFileName: 'repressilator.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics() { return [{ code: 'I-OK', severity: 'info', message: 'ok' }]; },
  });
  assert.equal(result.saved, true);
  assert.equal((result.record.dependencies || []).some((dep) => dep.kind === 'diagnostics-record'), false);
  assert.equal(core.load(storage).store.records.every((row) => row.tool !== 'diagnostics'), true);
});

test('treats non-object records and null evidence as corrupt storage', () => {
  const badRecords = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({ schema: core.SCHEMA, schemaVersion: 1, records: ['nope'], evidence: [] }),
  });
  assert.equal(core.load(badRecords).corrupt, true);
  assert.equal(core.load(badRecords).store.records.length, 0);

  const badEvidence = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({ schema: core.SCHEMA, schemaVersion: 1, records: [], evidence: [null] }),
  });
  assert.equal(core.load(badEvidence).corrupt, true);
});

test('keeps two diagnostics records when the same text produces different markers', () => {
  const first = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit same {}',
    markers: [{ code: 'W-GC', severity: 'warning', message: 'GC alto' }],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const second = core.recordDiagnostics(first.store, {
    project: 'p1',
    sourceText: 'circuit same {}',
    markers: [{ code: 'E-LEN', severity: 'error', message: 'demasiado corto' }],
    recordedAt: '2026-12-27T11:00:00.000Z',
  });
  assert.equal(second.duplicate, false);
  assert.equal(second.store.records.length, 2);
});

function fillCap(store, startSeed) {
  let next = store;
  for (let i = 0; i < core.RECORD_CAP; i++) {
    next = core.recordSimulation(next, simPayload({
      config: { ...sim.config(), seed: startSeed + i },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 12, 0, i)).toISOString(),
    })).store;
  }
  return next;
}

test('an older-timestamped new record survives the record cap', () => {
  const storage = memoryStorage();
  const filled = fillCap(core.emptyStore(), 100);
  core.save(storage, filled);
  const persisted = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 7 },
    recordedAt: '2020-01-01T00:00:00.000Z',
  }));
  assert.equal(persisted.saved, true);
  const loaded = core.load(storage);
  assert.equal(loaded.store.records.some((row) => row.id === persisted.record.id), true);
  assert.equal(loaded.store.records.length, core.RECORD_CAP);
});

test('an older-timestamped new record survives quota eviction', () => {
  const probe = memoryStorage();
  core.persistSimulation(probe, simPayload({ config: { ...sim.config(), seed: 3 } }));
  const one = probe.dump()[core.STORAGE_KEY].length;
  const storage = quotaStorage(one * 3 + 40);
  core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 11 },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 12 },
    recordedAt: '2026-12-27T13:00:00.000Z',
  }));
  const persisted = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 13 },
    recordedAt: '2020-01-01T00:00:00.000Z',
  }));
  assert.equal(persisted.saved, true);
  assert.equal(core.load(storage).store.records.some((row) => row.id === persisted.record.id), true);
});

test('a quota smaller than one record leaves the previous value intact and returns failure', () => {
  const storage = quotaStorage(20);
  const before = storage.getItem(core.STORAGE_KEY);
  const persisted = core.persistSimulation(storage, simPayload());
  assert.equal(persisted.saved, false);
  assert.equal(persisted.dropped, 0);
  assert.match(String(persisted.error), /intacta|no cabe|guardar/i);
  assert.equal(storage.getItem(core.STORAGE_KEY), before);
});

test('a failed save reports dropped 0 even after in-memory quota eviction', () => {
  const packed = memoryStorage();
  let store = core.emptyStore();
  for (let i = 0; i < 4; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 20 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 14, 0, i)).toISOString(),
    })).store;
  }
  core.save(packed, store);
  const previous = packed.getItem(core.STORAGE_KEY);
  const storage = quotaStorage(40);
  storage.getItem = (key) => (key === core.STORAGE_KEY ? previous : null);
  const saved = core.save(storage, store, { protectRecordIds: [store.records[store.records.length - 1].id] });
  assert.equal(saved.ok, false);
  assert.equal(saved.dropped, 0);
  assert.equal(storage.getItem(core.STORAGE_KEY), previous);
});

test('cap eviction is counted in dropped and written to the notice', () => {
  const storage = memoryStorage();
  core.save(storage, fillCap(core.emptyStore(), 300));
  const persisted = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 3 },
    recordedAt: '2026-12-27T18:00:00.000Z',
  }));
  assert.equal(persisted.saved, true);
  assert.equal(persisted.dropped, 1);
  assert.match(persisted.notice, /Se descartó 1 registro anterior para hacer sitio\./);
  assert.equal(core.readNotice(storage), persisted.notice);
  assert.equal(core.load(storage).store.records.length, core.RECORD_CAP);
  const later = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 4 },
    recordedAt: '2026-12-27T18:30:00.000Z',
  }));
  assert.equal(later.saved, true);
  assert.match(core.readNotice(storage), /Se descart/);
});

test('finished simulation combines backup, discard and failure into one notice', () => {
  const packed = memoryStorage({ [core.STORAGE_KEY]: '{not json' });
  const recovered = core.persistSimulation(packed, simPayload({
    config: { ...sim.config(), seed: 41 },
    recordedAt: '2026-12-27T10:00:00.000Z',
  }));
  assert.equal(recovered.saved, true);
  assert.match(recovered.notice, /copia de seguridad/);

  const filled = memoryStorage();
  core.save(filled, fillCap(core.emptyStore(), 400));
  const current = filled.getItem(core.STORAGE_KEY);
  const tight = quotaStorage(2000);
  tight.getItem = (key) => {
    if (key === core.STORAGE_KEY && !tight._wrote) return current;
    return filled.getItem(key);
  };
  tight.setItem = (key, value) => {
    if (key === core.STORAGE_KEY && String(value).length > 2000) {
      const error = new Error('quota exceeded');
      error.name = 'QuotaExceededError';
      throw error;
    }
    if (key === core.STORAGE_KEY) tight._wrote = true;
    filled.setItem(key, value);
  };
  tight.removeItem = (key) => filled.removeItem(key);
  const finished = core.recordFinishedSimulation(tight, {
    ...simPayload({
      source: 'repressilator · parámetros estimados por SimEngine a partir de partes',
      model: { ...sim.defaults, blob: 'x'.repeat(4000) },
      recordedAt: '2026-12-27T19:00:00.000Z',
    }),
    derivedFromEditor: true,
    editorSourceText: 'circuit repressilator { gene: lacI }',
    editorFileName: 'repressilator.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics() { return [{ code: 'I-OK', severity: 'info', message: 'ok' }]; },
  });
  assert.equal(finished.saved, false);
  assert.ok(finished.dropped > 0);
  assert.match(finished.notice, /Se descart/);
  assert.match(finished.notice, /no cabe|guardar|intacta/i);
  assert.equal(core.readNotice(tight), finished.notice);
  assert.equal((finished.notice.match(/Se descart/g) || []).length, 1);
});

test('evidence under tight quota keeps the new link and both records', () => {
  const first = core.recordSimulation(core.emptyStore(), simPayload({ recordedAt: '2026-12-27T10:00:00.000Z' }));
  const second = core.recordSimulation(first.store, simPayload({
    config: { ...sim.config(), seed: 9 },
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const packed = memoryStorage();
  core.save(packed, second.store);
  const base = packed.dump()[core.STORAGE_KEY].length;
  const storage = quotaStorage(base + 400);
  storage.setItem(core.STORAGE_KEY, packed.dump()[core.STORAGE_KEY]);
  const declared = core.persistEvidence(storage, {
    from: first.record.id,
    to: second.record.id,
    relation: 'supports',
    declaredAt: '2026-12-27T12:00:00.000Z',
  });
  if (declared.saved) {
    const loaded = core.load(storage);
    assert.equal(loaded.store.evidence.some((link) => link.id === declared.link.id), true);
    assert.equal(loaded.store.records.some((row) => row.id === first.record.id), true);
    assert.equal(loaded.store.records.some((row) => row.id === second.record.id), true);
  } else {
    assert.equal(storage.getItem(core.STORAGE_KEY), packed.dump()[core.STORAGE_KEY]);
  }
});

test('a duplicate under quota is not evicted by its own persist call', () => {
  const storage = memoryStorage();
  const first = core.persistSimulation(storage, simPayload());
  const raw = storage.getItem(core.STORAGE_KEY);
  const tight = quotaStorage(raw.length);
  tight.setItem(core.STORAGE_KEY, raw);
  const again = core.persistSimulation(tight, simPayload({ recordedAt: '2026-12-27T15:00:00.000Z' }));
  assert.equal(again.duplicate, true);
  assert.equal(again.saved, true);
  assert.equal(core.load(tight).store.records.some((row) => row.id === first.record.id), true);
});

test('finished simulation does not attach diagnostics that cannot be saved under quota', () => {
  const markers = Array.from({ length: 40 }, (_, i) => ({
    code: `W-${i}`,
    severity: 'warning',
    message: `aviso ${i} ${'x'.repeat(80)}`,
  }));
  const diagStore = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit repressilator { gene: lacI }',
    markers,
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const simStore = core.recordSimulation(core.emptyStore(), simPayload());
  const diagSize = JSON.stringify(diagStore.store).length;
  const simSize = JSON.stringify(simStore.store).length;
  assert.ok(diagSize > simSize);
  const storage = quotaStorage(Math.floor((diagSize + simSize) / 2));
  const finished = core.recordFinishedSimulation(storage, {
    ...simPayload({ source: 'repressilator · parámetros estimados por SimEngine a partir de partes' }),
    derivedFromEditor: true,
    editorSourceText: 'circuit repressilator { gene: lacI }',
    editorFileName: 'repressilator.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics() { return markers; },
  });
  const loaded = core.load(storage);
  if (finished.saved) {
    const deps = finished.record.dependencies || [];
    assert.equal(deps.every((dep) => dep.kind !== 'diagnostics-record' || loaded.store.records.some((row) => row.id === dep.ref)), true);
  }
  assert.equal(loaded.store.records.some((row) => row.tool === 'simulation-studio'), finished.saved);
});

test('corrupt and future-version storage are not silently overwritten', () => {
  const corruptRaw = '{not json';
  const corrupt = memoryStorage({ [core.STORAGE_KEY]: corruptRaw });
  const recovered = core.persistSimulation(corrupt, simPayload());
  assert.equal(recovered.saved, true);
  assert.equal(corrupt.getItem(core.BACKUP_KEY), corruptRaw);
  assert.equal(core.load(corrupt).corrupt, false);

  const blocked = memoryStorage({
    [core.STORAGE_KEY]: '{still broken',
    [core.BACKUP_KEY]: '{older backup',
  });
  const refused = core.persistSimulation(blocked, simPayload());
  assert.equal(refused.saved, false);
  assert.equal(blocked.getItem(core.STORAGE_KEY), '{still broken');
  assert.equal(blocked.getItem(core.BACKUP_KEY), '{older backup');

  const futureRaw = JSON.stringify({ schema: core.SCHEMA, schemaVersion: 99, records: [], evidence: [] });
  const future = memoryStorage({ [core.STORAGE_KEY]: futureRaw });
  const futureSave = core.persistSimulation(future, simPayload());
  assert.equal(futureSave.saved, false);
  assert.equal(future.getItem(core.STORAGE_KEY), futureRaw);
});

test('pending notices accumulate across duplicates, later saves and later failures', () => {
  const storage = memoryStorage();
  core.save(storage, fillCap(core.emptyStore(), 500));
  const first = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 8 },
    recordedAt: '2026-12-27T20:00:00.000Z',
  }));
  assert.equal(first.saved, true);
  assert.equal(first.dropped, 1);
  const afterDrop = core.readNotice(storage);
  assert.match(afterDrop, /Se descartó 1 registro anterior para hacer sitio\./);

  const duplicate = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 8 },
    recordedAt: '2026-12-27T20:05:00.000Z',
  }));
  assert.equal(duplicate.duplicate, true);
  assert.equal(core.readNotice(storage), afterDrop);

  const quiet = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 9 },
    recordedAt: '2026-12-27T20:10:00.000Z',
  }));
  assert.equal(quiet.saved, true);
  assert.match(core.readNotice(storage), /Se descartaron 2 registros anteriores/);
  assert.equal((core.readNotice(storage).match(/Se descart/g) || []).length, 1);

  const failing = {
    getItem: (key) => storage.getItem(key),
    setItem(key, value) {
      if (key === core.STORAGE_KEY) throw new Error('disk full');
      storage.setItem(key, value);
    },
    removeItem: (key) => storage.removeItem(key),
  };
  const failed = core.persistSimulation(failing, simPayload({
    config: { ...sim.config(), seed: 10 },
    recordedAt: '2026-12-27T20:15:00.000Z',
  }));
  assert.equal(failed.saved, false);
  assert.match(core.readNotice(storage), /Se descartaron 2 registros anteriores/);
  assert.match(core.readNotice(storage), /disk full/);
});

test('finished simulation does not double-count diagnostics drops in the pending notice', () => {
  const storage = memoryStorage();
  core.save(storage, fillCap(core.emptyStore(), 600));
  const finished = core.recordFinishedSimulation(storage, {
    ...simPayload({
      source: 'repressilator · parámetros estimados por SimEngine a partir de partes',
      recordedAt: '2026-12-27T21:00:00.000Z',
    }),
    derivedFromEditor: true,
    editorSourceText: 'circuit repressilator { gene: lacI }',
    editorFileName: 'repressilator.bio',
  }, {
    metrics: { peak: 12.5, peakTime: 80, final: 10, auc: 1000, crossing: 40 },
    targetFraction: 0.5,
  }, {
    runDiagnostics() { return [{ code: 'I-OK', severity: 'info', message: 'ok' }]; },
  });
  assert.equal(finished.saved, true);
  assert.equal(finished.dropped, 2);
  assert.match(finished.notice, /Se descartaron 2 registros anteriores/);
  assert.equal(core.readNotice(storage), finished.notice);
  assert.equal((finished.notice.match(/Se descart/g) || []).length, 1);
});

test('a second corruption can be exported and reset only after explicit confirmation', () => {
  const storage = memoryStorage({ [core.STORAGE_KEY]: '{first broken' });
  const first = core.persistSimulation(storage, simPayload());
  assert.equal(first.saved, true);
  assert.equal(storage.getItem(core.BACKUP_KEY), '{first broken');

  storage.setItem(core.STORAGE_KEY, '{second broken');
  const blocked = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 12 },
  }));
  assert.equal(blocked.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), '{second broken');
  assert.equal(storage.getItem(core.BACKUP_KEY), '{first broken');

  const recovery = core.corruptRecovery(storage);
  assert.equal(recovery.blocked, true);
  const exported = core.corruptExport(storage);
  assert.equal(exported.current.content, '{second broken');
  assert.equal(exported.backup.content, '{first broken');

  assert.equal(core.resetCorruptMemory(storage, { confirmed: false }).ok, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), '{second broken');
  const reset = core.resetCorruptMemory(storage, { confirmed: true });
  assert.equal(reset.ok, true);
  assert.equal(storage.getItem(core.BACKUP_KEY), '{first broken');
  const resumed = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 13 },
  }));
  assert.equal(resumed.saved, true);

  const futureRaw = JSON.stringify({ schema: core.SCHEMA, schemaVersion: 99, records: [], evidence: [] });
  const future = memoryStorage({ [core.STORAGE_KEY]: futureRaw });
  assert.equal(core.resetCorruptMemory(future, { confirmed: true }).ok, false);
  assert.equal(future.getItem(core.STORAGE_KEY), futureRaw);
});

test('stored memory JSON keeps only schema, schemaVersion, records and evidence', () => {
  const storage = memoryStorage();
  const persisted = core.persistSimulation(storage, simPayload());
  assert.equal(persisted.saved, true);
  const parsed = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.deepEqual(Object.keys(parsed).sort(), ['evidence', 'records', 'schema', 'schemaVersion']);
});

test('does not compare runs of the same model across different projects', () => {
  const first = core.recordSimulation(core.emptyStore(), simPayload({ project: 'alpha' }));
  const second = core.recordSimulation(first.store, simPayload({
    project: 'beta',
    config: { ...sim.config(), amplitude: 2 },
    metrics: { peak: 20, peakTime: 70, final: 11, auc: 1100, crossing: 30 },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  const evidence = core.evidenceFor(second.store, second.record.id);
  assert.equal(evidence.deterministic.length, 0);
});

function freezeStore(store) {
  return JSON.stringify(store);
}

test('result history reconstructs provenance, consecutive diffs, evidence and integrity without mutating the store', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit repressilator { gene: lacI }',
    fileName: 'repressilator.bio',
    markers: [{ code: 'I-OK', severity: 'info', message: 'ok' }],
    recordedAt: '2026-12-27T09:00:00.000Z',
  });
  const first = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
    cellforgeReference: { model: 'e_coli_core', fingerprint: 'cf-1', objective: 'biomass' },
    recordedAt: '2026-12-27T10:00:00.000Z',
  }));
  const second = core.recordSimulation(first.store, simPayload({
    config: { ...sim.config(), amplitude: 2, seed: 7 },
    metrics: { peak: 20, peakTime: 70, final: 11, auc: 1100, crossing: 30 },
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const declared = core.declareEvidence(second.store, {
    from: first.record.id,
    to: second.record.id,
    relation: 'supports',
    note: 'misma tendencia',
    declaredAt: '2026-12-27T11:05:00.000Z',
  });
  const laterDeclared = core.declareEvidence(declared.store, {
    from: second.record.id,
    to: first.record.id,
    relation: 'contextualizes',
    declaredAt: '2026-12-27T11:06:00.000Z',
  });
  const before = freezeStore(laterDeclared.store);
  const history = core.resultHistory(laterDeclared.store, first.record.id);
  assert.equal(freezeStore(laterDeclared.store), before);
  assert.equal(history.readOnly, true);
  assert.equal(history.missing, false);
  assert.equal(history.provenance.diagnostics[0].ref, diag.record.id);
  assert.equal(history.provenance.diagnostics[0].recordedAt, '2026-12-27T09:00:00.000Z');
  assert.equal(history.provenance.external[0].kind, 'cellforge-reference');
  assert.equal(history.provenance.external[0].label, 'CellForge');
  assert.equal(history.provenance.external[0].external, true);
  assert.equal(history.provenance.external[0].stored, false);
  assert.equal(history.record === laterDeclared.store.records.find((row) => row.id === first.record.id), false);
  assert.equal(history.record.id, first.record.id);
  history.record.metrics.peak = -1;
  assert.equal(laterDeclared.store.records.find((row) => row.id === first.record.id).metrics.peak, first.record.metrics.peak);
  assert.equal(history.runs.shown.map((row) => row.id).join(','), `${first.record.id},${second.record.id}`);
  assert.equal(history.runs.steps.length, 1);
  assert.equal(history.runs.steps[0].diff.ok, true);
  assert.equal(history.runs.steps[0].diff.lines.some((line) => String(line.field).includes('amplitude')), true);
  assert.equal(history.runs.steps[0].diff.lines.some((line) => line.field === 'seed'), true);
  assert.equal(history.runs.steps[0].inputChanged, true);
  assert.equal(history.runs.steps[0].outputChanged, true);
  assert.equal(history.evidence.declared.shown[0].declaredAt, '2026-12-27T11:05:00.000Z');
  assert.equal(history.evidence.declared.shown[1].declaredAt, '2026-12-27T11:06:00.000Z');
  assert.match(history.evidence.declared.shown[0].otherLabel, /Simulation Studio/);
  assert.equal(history.evidence.declared.shown[0].otherLabel.includes(second.record.id), false);
  assert.equal(history.evidence.automatic.shown.length > 0, true);
  assert.equal(history.evidence.automatic.shown.every((row) => row.scientificSupport === false), true);
  assert.equal(history.evidence.automatic.shown.some((row) => row.comparisonLabel === 'parámetro cambiado'), true);
  assert.equal(Array.isArray(history.summaryLines), true);
  assert.equal(history.summaryLines.length > 2, true);
  assert.match(history.summary, /Simulation Studio/);
  assert.equal(history.summary.includes(first.record.id), false);
  assert.equal(history.summary.includes('simulation-studio'), false);
  assert.equal(history.summary.includes(first.record.recordedAt), false);
  assert.equal(history.summary.includes('pueden mezclarse'), false);
  assert.match(history.summary, /declarada por el usuario/i);
  assert.match(history.summary, /Comparaciones automáticas deterministas/);
  assert.match(history.summary, /No son apoyo científico/);
  assert.match(history.summary, /solo incluye registros que siguen guardados/);
  assert.match(history.summary, /tope o la cuota pueden haber retirado otros/);
  assert.match(history.summary, /no de revisiones de diseño ni del historial del editor/);
  assert.match(history.summary, /1 par consecutivo mostrado cambió/);
  assert.equal(history.summary.includes('expuls'), false);
  assert.equal(history.integrity.ok, true);

  const reverse = core.resultHistory(laterDeclared.store, diag.record.id);
  assert.equal(reverse.provenance.dependents.shown[0].id, first.record.id);
  assert.equal(reverse.provenance.dependents.shown[0].recordedAt, first.record.recordedAt);
  assert.match(reverse.provenance.dependents.shown[0].label, /Simulation Studio/);
  assert.equal(reverse.provenance.dependents.shown[0].label.includes(first.record.id), false);
  assert.match(history.provenance.diagnostics[0].label, /Diagnósticos/);
  assert.match(history.provenance.diagnostics[0].label, /repressilator\.bio/);
  assert.equal(history.provenance.diagnostics[0].label.includes(diag.record.id), false);
});

test('result history groups diagnostics by file name and warns when the name is empty or the project is sin-proyecto', () => {
  const first = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit a {}',
    fileName: 'a.bio',
    markers: [{ code: 'W-GC', severity: 'warning', message: 'GC alto' }],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const otherFile = core.recordDiagnostics(first.store, {
    project: 'p1',
    sourceText: 'circuit b {}',
    fileName: 'b.bio',
    markers: [{ code: 'E-LEN', severity: 'error', message: 'corto' }],
    recordedAt: '2026-12-27T11:00:00.000Z',
  });
  const sameFile = core.recordDiagnostics(otherFile.store, {
    project: 'p1',
    sourceText: 'circuit a { gene: x }',
    fileName: 'a.bio',
    markers: [{ code: 'I-OK', severity: 'info', message: 'ok' }],
    recordedAt: '2026-12-27T12:00:00.000Z',
  });
  const history = core.resultHistory(sameFile.store, first.record.id);
  assert.equal(history.runs.total, 2);
  assert.equal(history.runs.shown.every((row) => row.fileName === 'a.bio'), true);
  assert.equal(history.evidence.automatic.shown.every((row) => row.from !== otherFile.record.id), true);

  const unnamed = core.recordDiagnostics(core.emptyStore(), {
    project: 'sin-proyecto',
    sourceText: 'circuit unnamed {}',
    fileName: '',
    markers: [],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const unnamedHistory = core.resultHistory(unnamed.store, unnamed.record.id);
  assert.equal(unnamedHistory.warnings.some((item) => /sin-proyecto/.test(item) && /no relacionados/.test(item)), true);
  assert.equal(unnamedHistory.warnings.some((item) => /archivo/.test(item) && /vacío/.test(item)), true);
  assert.equal(unnamedHistory.summary.includes('pueden mezclarse'), false);
});

test('result history uses a stable order when dates tie and reports omitted runs and comparisons', () => {
  let store = core.emptyStore();
  const ids = [];
  for (let i = 0; i < core.HISTORY_RUN_LIMIT + 5; i++) {
    const recorded = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      recordedAt: '2026-12-27T10:00:00.000Z',
    }));
    store = recorded.store;
    ids.push(recorded.record.id);
  }
  const selected = ids[Math.floor(ids.length / 2)];
  const history = core.resultHistory(store, selected);
  const ordered = history.runs.shown.map((row) => row.id);
  const resorted = ordered.slice().sort((a, b) => a.localeCompare(b));
  assert.deepEqual(ordered, resorted);
  assert.equal(history.runs.shown.some((row) => row.id === selected), true);
  assert.equal(history.runs.omitted, 5);
  assert.match(history.summary, /Se omitieron 5 ejecuciones/);
  assert.equal(history.evidence.automatic.total > core.HISTORY_COMPARISON_LIMIT, true);
  assert.equal(history.evidence.automatic.shown.length, core.HISTORY_COMPARISON_LIMIT);
  assert.equal(history.evidence.automatic.omitted, history.evidence.automatic.total - core.HISTORY_COMPARISON_LIMIT);
  assert.match(history.summary, /Se omitieron \d+ comparaciones automáticas/);
  const selectedRecord = store.records.find((row) => row.id === selected);
  const shownDistances = history.evidence.automatic.shown.map((row) => {
    const other = store.records.find((item) => item.id === row.from);
    return Math.abs(Date.parse(other.recordedAt) - Date.parse(selectedRecord.recordedAt));
  });
  const omitted = history.evidence.automatic.total - history.evidence.automatic.shown.length;
  assert.equal(omitted > 0, true);
});

test('history keeps identical-input comparisons first and the comparisons closest in time', () => {
  let store = core.recordSimulation(core.emptyStore(), simPayload({
    recordedAt: '2026-12-27T12:00:00.000Z',
  })).store;
  const selected = store.records[0];
  store = core.recordSimulation(store, simPayload({
    metrics: { peak: 99, peakTime: 10, final: 9, auc: 12, crossing: 4 },
    recordedAt: '2026-12-27T12:30:00.000Z',
  })).store;
  for (let i = 0; i < core.HISTORY_COMPARISON_LIMIT + 3; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 3 },
      recordedAt: new Date(Date.UTC(2026, 11, 20, 10, 0, i)).toISOString(),
    })).store;
  }
  store = core.recordSimulation(store, simPayload({
    config: { ...sim.config(), amplitude: 2 },
    metrics: { peak: 20, peakTime: 70, final: 11, auc: 1100, crossing: 30 },
    recordedAt: '2026-12-27T12:10:00.000Z',
  })).store;
  const history = core.resultHistory(store, selected.id);
  assert.equal(history.evidence.automatic.shown[0].basis, 'identical-inputs-different-output');
  assert.equal(history.evidence.automatic.shown[0].comparisonLabel, 'distinta salida');
  const shownTimes = history.evidence.automatic.shown.slice(1).map((row) => {
    const other = store.records.find((item) => item.id === row.from);
    return Math.abs(Date.parse(other.recordedAt) - Date.parse(selected.recordedAt));
  });
  const omittedRows = store.records.filter((row) => (
    row.id !== selected.id && !history.evidence.automatic.shown.some((item) => item.from === row.id)
  ));
  if (omittedRows.length && shownTimes.length) {
    const farthestShown = Math.max(...shownTimes);
    const nearestOmitted = Math.min(...omittedRows.map((row) => Math.abs(Date.parse(row.recordedAt) - Date.parse(selected.recordedAt))));
    assert.equal(farthestShown <= nearestOmitted, true);
  }
});

test('history limits dependent simulations and reports the omitted count', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'repressilator',
    sourceText: 'circuit x {}',
    fileName: 'x.bio',
    markers: [],
    recordedAt: '2026-12-27T09:00:00.000Z',
  });
  let store = diag.store;
  for (let i = 0; i < core.HISTORY_DEPENDENT_LIMIT + 1; i++) {
    store = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      diagnosticsRecordId: diag.record.id,
      diagnosticsFingerprint: diag.record.outputFingerprint,
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    })).store;
  }
  const history = core.resultHistory(store, diag.record.id);
  assert.equal(history.provenance.dependents.total, core.HISTORY_DEPENDENT_LIMIT + 1);
  assert.equal(history.provenance.dependents.shown.length, core.HISTORY_DEPENDENT_LIMIT);
  assert.equal(history.provenance.dependents.omitted, 1);
  assert.match(history.summary, /Se omitió 1 simulación dependiente/);
});

test('result history reports digest mismatch and missing references', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit x {}',
    fileName: 'x.bio',
    markers: [],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const recorded = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
  }));
  const tampered = {
    ...recorded.store,
    records: recorded.store.records
      .filter((row) => row.id !== diag.record.id)
      .map((row) => (row.id === recorded.record.id ? { ...row, digest: '0'.repeat(64) } : row)),
  };
  const history = core.resultHistory(tampered, recorded.record.id);
  assert.equal(history.integrity.ok, false);
  assert.equal(history.integrity.issues.some((item) => item.code === 'digest-mismatch'), true);
  assert.equal(history.integrity.issues.some((item) => item.code === 'missing-reference'), true);
  assert.match(history.summary, /Integridad:/);
});

test('opening result history does not write storage', () => {
  const writes = [];
  const storage = memoryStorage();
  const persisted = core.persistSimulation(storage, simPayload());
  const wrapped = {
    getItem: (key) => storage.getItem(key),
    setItem(key, value) {
      writes.push(key);
      storage.setItem(key, value);
    },
    removeItem: (key) => storage.removeItem(key),
  };
  const loaded = core.load(wrapped);
  const history = core.resultHistory(loaded.store, persisted.record.id);
  assert.equal(history.missing, false);
  assert.deepEqual(writes, []);
});

test('corrupt recovery stays reachable when the backup cannot be written and the notice is gone', () => {
  const writes = [];
  const raw = '{not json';
  const storage = {
    getItem(key) {
      if (key === core.STORAGE_KEY) return raw;
      if (key === core.BACKUP_KEY) return null;
      if (key === core.NOTICE_KEY) return null;
      return null;
    },
    setItem(key) {
      writes.push(key);
      throw new Error('quota exceeded');
    },
  };
  const recovery = core.corruptRecovery(storage);
  assert.equal(recovery.needed, true);
  assert.equal(recovery.blocked, false);
  assert.equal(recovery.future, false);
  assert.match(recovery.message, /próxima escritura intentará guardar una copia de seguridad/);
  assert.match(recovery.message, /Si el guardado falla/);
  assert.equal(/no se puede guardar/.test(recovery.message), false);
  assert.deepEqual(writes, []);
  const refused = core.persistSimulation(storage, simPayload());
  assert.equal(refused.saved, false);
  core.clearNotice(storage);
  const again = core.corruptRecovery(storage);
  assert.equal(again.needed, true);
  assert.equal(again.blocked, false);
  const blockedStorage = memoryStorage({
    [core.STORAGE_KEY]: '{still broken',
    [core.BACKUP_KEY]: '{older backup',
  });
  const blockedRecovery = core.corruptRecovery(blockedStorage);
  assert.equal(blockedRecovery.needed, true);
  assert.equal(blockedRecovery.blocked, true);
  assert.match(blockedRecovery.message, /no se puede guardar/);
  const futureRaw = JSON.stringify({ schema: core.SCHEMA, schemaVersion: 99, records: [], evidence: [] });
  const future = memoryStorage({ [core.STORAGE_KEY]: futureRaw });
  const futureRecovery = core.corruptRecovery(future);
  assert.equal(futureRecovery.needed, false);
  assert.equal(futureRecovery.future, true);
  assert.equal(core.resetCorruptMemory(future, { confirmed: true }).ok, false);
  assert.equal(future.getItem(core.STORAGE_KEY), futureRaw);
});

test('the 400-evidence cap warns only after a successful write and accumulates separately', () => {
  const storage = memoryStorage();
  let store = core.emptyStore();
  const records = [];
  for (let i = 0; i < 30; i++) {
    const recorded = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    }));
    store = recorded.store;
    records.push(recorded.record);
  }
  core.save(storage, store);
  const relations = core.RELATIONS;
  let declared = 0;
  outer: for (let i = 0; i < records.length; i++) {
    for (let j = 0; j < records.length; j++) {
      if (i === j) continue;
      for (const relation of relations) {
        const result = core.persistEvidence(storage, {
          from: records[i].id,
          to: records[j].id,
          relation,
          declaredAt: new Date(Date.UTC(2026, 11, 27, 12, 0, declared)).toISOString(),
        });
        assert.equal(result.saved, true);
        declared += 1;
        if (declared === core.EVIDENCE_CAP) break outer;
      }
    }
  }
  assert.equal(core.load(storage).store.evidence.length, core.EVIDENCE_CAP);
  assert.equal(core.readNotice(storage), '');

  const existing = new Set(core.load(storage).store.evidence.map((link) => `${link.from}|${link.to}|${link.relation}`));
  let extraInput = null;
  findExtra: for (let i = 0; i < records.length; i++) {
    for (let j = 0; j < records.length; j++) {
      if (i === j) continue;
      for (const relation of relations) {
        const key = `${records[i].id}|${records[j].id}|${relation}`;
        if (!existing.has(key)) {
          extraInput = { from: records[i].id, to: records[j].id, relation };
          break findExtra;
        }
      }
    }
  }
  assert.ok(extraInput);
  const extra = core.persistEvidence(storage, {
    ...extraInput,
    declaredAt: '2026-12-27T18:00:00.000Z',
  });
  assert.equal(extra.saved, true);
  assert.equal(extra.evidenceDropped, 1);
  assert.match(extra.notice, /Se descartó 1 enlace de evidencia anterior para hacer sitio\./);
  assert.equal(core.load(storage).store.evidence.length, core.EVIDENCE_CAP);
  assert.equal(core.load(storage).store.evidence.some((link) => link.id === extra.link.id), true);

  const failing = {
    getItem: (key) => storage.getItem(key),
    setItem(key, value) {
      if (key === core.STORAGE_KEY) throw new Error('disk full');
      storage.setItem(key, value);
    },
    removeItem: (key) => storage.removeItem(key),
  };
  const afterExtra = new Set(core.load(storage).store.evidence.map((link) => `${link.from}|${link.to}|${link.relation}`));
  let failedInput = null;
  findFailed: for (let i = 0; i < records.length; i++) {
    for (let j = 0; j < records.length; j++) {
      if (i === j) continue;
      for (const relation of relations) {
        const key = `${records[i].id}|${records[j].id}|${relation}`;
        if (!afterExtra.has(key)) {
          failedInput = { from: records[i].id, to: records[j].id, relation };
          break findFailed;
        }
      }
    }
  }
  assert.ok(failedInput);
  const failed = core.persistEvidence(failing, {
    ...failedInput,
    declaredAt: '2026-12-27T18:05:00.000Z',
  });
  assert.equal(failed.saved, false);
  assert.equal(failed.evidenceDropped, 0);
  assert.match(core.readNotice(storage), /Se descartó 1 enlace de evidencia anterior para hacer sitio\./);
  assert.equal((core.readNotice(storage).match(/enlace de evidencia/g) || []).length, 1);
});

test('history view source stays read-only, escaped and in Spanish', () => {
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes('Historia del resultado'), true);
  assert.equal(workbench.includes('resultHistory'), true);
  assert.equal(workbench.includes('recovery.needed'), true);
  const historyStart = workbench.indexOf('function historyView');
  const historyEnd = workbench.indexOf('function render');
  const historySource = workbench.slice(historyStart, historyEnd);
  assert.equal(historySource.includes('esc('), true);
  assert.equal(historySource.includes('persistSimulation'), false);
  assert.equal(historySource.includes('persistEvidence'), false);
  assert.equal(historySource.includes('localStorage.setItem'), false);
});

function cellforgeSnapshot(overrides = {}) {
  const model = cellforge.demo();
  const snapshot = {
    model,
    config: cellforge.config(model),
    data: [],
    dataSource: 'Sin datos',
    attachments: [],
    links: { circuit: null, simulation: null },
    name: 'Escenario de trabajo',
    ...overrides,
  };
  if (overrides.config) snapshot.config = { ...cellforge.config(model), ...overrides.config };
  return snapshot;
}

function cellforgeResult(overrides = {}) {
  return {
    engine: cellforge.VERSION,
    modelId: 'demo-bacteria',
    base: {
      status: 'optimal',
      objective: 1.25,
      fluxes: { EXPORT: 1.25, ATPM: 8.39, SECRET: 99 },
      ...(overrides.base || {}),
    },
    band: { low: 1, high: 1.4, feasible: 20, total: 24 },
    ensemble: [{ status: 'optimal', objective: 1.2 }],
    ...overrides,
  };
}

function cellforgePayload(overrides = {}) {
  const snapshot = overrides.snapshot || cellforgeSnapshot(overrides.snapshotOverrides);
  return {
    project: 'repressilator',
    snapshot,
    fingerprint: overrides.fingerprint || cellforge.fingerprint(snapshot),
    result: overrides.result || cellforgeResult(),
    recordedAt: '2026-12-27T10:00:00.000Z',
    ...overrides,
    snapshot,
  };
}

test('records a finished CellForge run with summary metrics and without flux vectors', () => {
  const payload = cellforgePayload();
  const result = core.recordCellForge(core.emptyStore(), payload);
  assert.equal(result.duplicate, false);
  const record = result.record;
  assert.equal(record.tool, 'cellforge');
  assert.equal(record.project, 'repressilator');
  assert.equal(record.model, payload.snapshot.model.name);
  assert.equal(record.seed, 42);
  assert.equal(record.parameters.modelId, payload.snapshot.model.id);
  assert.equal(record.parameters.modelName, payload.snapshot.model.name);
  assert.equal(record.parameters.objective, payload.snapshot.config.objective);
  assert.equal(record.parameters.config.pool, payload.snapshot.config.pool);
  assert.equal(record.parameters.cellforgeFingerprint, payload.fingerprint);
  assert.equal(record.parameters.cellforgeFingerprint.length, 8);
  assert.equal(record.metrics.status, 'optimal');
  assert.equal(record.metrics.objective, 1.25);
  assert.equal(record.metrics.unit, 'mmol/gDW/h');
  assert.equal(record.metrics.reactions, payload.snapshot.model.reactions.length);
  assert.equal(record.inputFingerprint.length, 64);
  assert.equal(record.outputFingerprint.length, 64);
  assert.notEqual(record.inputFingerprint, payload.fingerprint);
  assert.equal(JSON.stringify(record).includes('SECRET'), false);
  assert.equal(record.metrics.fluxes, undefined);
  assert.equal(record.digest, core.digestOf(record));
});

test('deduplicates CellForge records only when input and output fingerprints match', () => {
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload());
  const same = core.recordCellForge(first.store, cellforgePayload({
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  assert.equal(same.duplicate, true);
  assert.equal(same.store.records.length, 1);
  const changed = core.recordCellForge(same.store, cellforgePayload({
    result: cellforgeResult({ base: { status: 'optimal', objective: 2.5, fluxes: { EXPORT: 2.5 } } }),
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  assert.equal(changed.duplicate, false);
  assert.equal(changed.store.records.length, 2);
});

test('a CellForge memory failure does not throw from recordFinishedCellForge', () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('disk full'); },
  };
  const finished = core.recordFinishedCellForge(storage, cellforgePayload(), cellforgeResult());
  assert.equal(finished.saved, false);
  const model = cellforge.demo();
  const solved = cellforge.solve(model, cellforge.config(model), []);
  assert.equal(solved.status, 'optimal');
});

test('old result-memory stores still load after CellForge recording is added', () => {
  const storage = memoryStorage();
  const persisted = core.persistSimulation(storage, simPayload());
  const loaded = core.load(storage);
  assert.equal(loaded.corrupt, false);
  assert.equal(loaded.store.schemaVersion, 1);
  assert.equal(loaded.store.records[0].id, persisted.record.id);
  const raw = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.deepEqual(Object.keys(raw).sort(), ['evidence', 'records', 'schema', 'schemaVersion']);
});

test('links a simulation to the unique stored CellForge run in the same project', () => {
  const cf = core.recordCellForge(core.emptyStore(), cellforgePayload({ project: 'alpha' }));
  const simRun = core.recordSimulation(cf.store, simPayload({
    project: 'alpha',
    cellforgeReference: { model: cf.record.model, fingerprint: cf.record.parameters.cellforgeFingerprint, objective: 'EXPORT' },
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const provenance = core.provenance(simRun.store, simRun.record.id);
  assert.equal(provenance.dependencies[0].match, 'unique');
  assert.equal(provenance.dependencies[0].stored, true);
  assert.equal(provenance.dependencies[0].record.id, cf.record.id);
  const reverse = core.provenance(simRun.store, cf.record.id);
  assert.equal(reverse.dependents.some((item) => item.id === simRun.record.id), true);
  const history = core.resultHistory(simRun.store, simRun.record.id);
  assert.equal(history.provenance.storedSources.length, 1);
  assert.equal(history.provenance.external.length, 0);
  assert.match(history.provenance.storedSources[0].label, /CellForge/);
  assert.equal(history.provenance.storedSources[0].label.includes(cf.record.id), false);
  assert.match(history.summary, /registro CellForge guardado/);
  const reverseHistory = core.resultHistory(simRun.store, cf.record.id);
  assert.equal(reverseHistory.provenance.dependents.shown[0].id, simRun.record.id);
  const graph = core.graph(simRun.store);
  assert.equal(graph.edges.some((edge) => edge.from === cf.record.id && edge.to === simRun.record.id), true);
});

test('keeps an unmatched CellForge reference external and does not claim eviction', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload({
    cellforgeReference: { model: 'e_coli_core', fingerprint: 'deadbeef', objective: 'biomass' },
  }));
  const history = core.resultHistory(recorded.store, recorded.record.id);
  assert.equal(history.provenance.external[0].kind, 'cellforge-reference');
  assert.equal(history.provenance.external[0].stored, false);
  assert.equal(history.provenance.storedSources.length, 0);
  assert.match(history.summary, /dependencia externa CellForge/);
  assert.match(history.summary, /No está entre los registros guardados/);
  assert.equal(history.summary.includes('expuls'), false);
  assert.equal(history.summary.includes('evict'), false);
});

test('does not pick a CellForge record when more than one stored run shares the fingerprint', () => {
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    project: 'alpha',
    fingerprint: 'abcd1234',
  }));
  const second = core.recordCellForge(first.store, cellforgePayload({
    project: 'alpha',
    fingerprint: 'abcd1234',
    result: cellforgeResult({ base: { status: 'optimal', objective: 3.5, fluxes: { EXPORT: 3.5 } } }),
    recordedAt: '2026-12-27T10:30:00.000Z',
  }));
  assert.equal(second.store.records.filter((row) => row.tool === 'cellforge').length, 2);
  const simRun = core.recordSimulation(second.store, simPayload({
    project: 'alpha',
    cellforgeReference: { model: 'Bacteria · red ilustrativa', fingerprint: 'abcd1234', objective: 'EXPORT' },
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const provenance = core.provenance(simRun.store, simRun.record.id);
  assert.equal(provenance.dependencies[0].match, 'ambiguous');
  assert.equal(provenance.dependencies[0].record, null);
  const history = core.resultHistory(simRun.store, simRun.record.id);
  assert.equal(history.provenance.ambiguous.length, 1);
  assert.equal(history.provenance.storedSources.length, 0);
  assert.match(history.summary, /ambigua/);
  assert.equal(core.provenance(simRun.store, first.record.id).dependents.length, 0);
  assert.equal(core.provenance(simRun.store, second.record.id).dependents.length, 0);
});

test('does not match a CellForge reference across projects', () => {
  const cf = core.recordCellForge(core.emptyStore(), cellforgePayload({
    project: 'beta',
    fingerprint: 'ffff0001',
  }));
  const simRun = core.recordSimulation(cf.store, simPayload({
    project: 'alpha',
    cellforgeReference: { model: cf.record.model, fingerprint: 'ffff0001', objective: 'EXPORT' },
  }));
  const provenance = core.provenance(simRun.store, simRun.record.id);
  assert.equal(provenance.dependencies[0].match, 'none');
  assert.equal(provenance.dependencies[0].stored, false);
  const history = core.resultHistory(simRun.store, simRun.record.id);
  assert.equal(history.provenance.external.length, 1);
  assert.equal(history.provenance.storedSources.length, 0);
  assert.equal(core.provenance(simRun.store, cf.record.id).dependents.length, 0);
});

test('history grouping keeps CellForge separate from simulations and diagnostics', () => {
  const cf = core.recordCellForge(core.emptyStore(), cellforgePayload({
    project: 'alpha',
    recordedAt: '2026-12-27T10:00:00.000Z',
  }));
  const later = core.recordCellForge(cf.store, cellforgePayload({
    project: 'alpha',
    snapshotOverrides: { config: { pool: 0.2 } },
    result: cellforgeResult({ base: { status: 'optimal', objective: 0.8, fluxes: { EXPORT: 0.8 } } }),
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const simRun = core.recordSimulation(later.store, simPayload({
    project: 'alpha',
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  const diag = core.recordDiagnostics(simRun.store, {
    project: 'alpha',
    sourceText: 'circuit x {}',
    fileName: 'x.bio',
    markers: [],
    recordedAt: '2026-12-27T13:00:00.000Z',
  });
  const history = core.resultHistory(diag.store, later.record.id);
  assert.equal(history.runs.total, 2);
  assert.equal(history.runs.shown.every((row) => row.tool === 'cellforge'), true);
  assert.equal(history.record.tool, 'cellforge');
  assert.match(history.summary, /CellForge/);
  assert.equal(history.summary.includes('cellforge'), false);
});

test('missing diagnostics references are described without the internal id', () => {
  const diag = core.recordDiagnostics(core.emptyStore(), {
    project: 'p1',
    sourceText: 'circuit x {}',
    fileName: 'x.bio',
    markers: [],
    recordedAt: '2026-12-27T10:00:00.000Z',
  });
  const recorded = core.recordSimulation(diag.store, simPayload({
    diagnosticsRecordId: diag.record.id,
    diagnosticsFingerprint: diag.record.outputFingerprint,
  }));
  const stripped = {
    ...recorded.store,
    records: recorded.store.records.filter((row) => row.id !== diag.record.id),
  };
  const integrity = core.verifyRecord(stripped.records[0], stripped);
  const missing = integrity.issues.find((item) => item.code === 'missing-reference');
  assert.ok(missing);
  assert.equal(missing.message.includes(diag.record.id), false);
  assert.equal(missing.message.includes('rm_'), false);
  assert.match(missing.message, /diagnósticos/);
  const history = core.resultHistory(stripped, recorded.record.id);
  assert.equal(history.summary.includes(diag.record.id), false);
  assert.equal(history.integrity.issues.some((item) => String(item.message).includes('rm_')), false);
});

test('result memory dates use the Spanish locale', () => {
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  const coreSource = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-core.js'), 'utf8');
  assert.equal(workbench.includes("toLocaleString('es')"), true);
  assert.equal(workbench.includes('toLocaleString()'), false);
  assert.equal(coreSource.includes("toLocaleString('es')"), true);
  assert.equal(coreSource.includes('toLocaleString()'), false);
  const recorded = core.recordSimulation(core.emptyStore(), simPayload());
  const history = core.resultHistory(recorded.store, recorded.record.id);
  const formatted = new Date('2026-12-27T10:00:00.000Z').toLocaleString('es');
  assert.equal(history.summary.includes(formatted) || history.summary.includes(formatted.split(',')[0]), true);
});

test('record-cap eviction counts evidence links removed with those records', () => {
  const storage = memoryStorage();
  let store = fillCap(core.emptyStore(), 500);
  const ordered = store.records.slice().sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
  const declared = core.declareEvidence(store, {
    from: ordered[0].id,
    to: ordered[1].id,
    relation: 'supports',
    declaredAt: '2026-12-27T12:30:00.000Z',
  });
  core.save(storage, declared.store);
  const persisted = core.persistSimulation(storage, simPayload({
    config: { ...sim.config(), seed: 9 },
    recordedAt: '2026-12-27T18:00:00.000Z',
  }));
  assert.equal(persisted.saved, true);
  assert.equal(persisted.dropped, 1);
  assert.equal(persisted.evidenceDropped, 1);
  assert.match(persisted.notice, /Se descartó 1 registro anterior para hacer sitio\./);
  assert.match(persisted.notice, /Se descartó 1 enlace de evidencia anterior para hacer sitio\./);
  assert.equal(core.load(storage).store.evidence.length, 0);

  const failing = {
    getItem: (key) => storage.getItem(key),
    setItem(key, value) {
      if (key === core.STORAGE_KEY) throw new Error('disk full');
      storage.setItem(key, value);
    },
    removeItem: (key) => storage.removeItem(key),
  };
  const beforeNotice = core.readNotice(storage);
  const failed = core.persistSimulation(failing, simPayload({
    config: { ...sim.config(), seed: 10 },
    recordedAt: '2026-12-27T19:00:00.000Z',
  }));
  assert.equal(failed.saved, false);
  assert.equal(failed.evidenceDropped, 0);
  assert.match(beforeNotice, /Se descartó 1 enlace de evidencia anterior para hacer sitio\./);
  assert.equal((core.readNotice(storage).match(/enlace de evidencia/g) || []).length, 1);
});

test('CellForge workbench records finished runs and comparisons without changing its 12-run history', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/cellforge-workbench.js'), 'utf8');
  assert.equal(source.includes('recordCellForgeRun'), true);
  assert.equal(source.includes('currentProject'), true);
  assert.equal(source.includes("||'sin-proyecto'"), true);
  assert.equal(source.includes('projectAtLaunch'), true);
  assert.equal(source.includes('slice(0,12)'), true);
  assert.equal(source.includes("kind==='landscape'"), true);
  assert.equal(source.includes("kind==='calibrate'"), true);
  const landscapeAt = source.indexOf("if(kind==='landscape')");
  const calibrateAt = source.indexOf("kind==='calibrate'");
  const recordCallAt = source.indexOf('recordFinishedMemory(state.comparison');
  const singleRecordAt = source.indexOf('recordFinishedMemory([row]');
  assert.equal(landscapeAt >= 0 && recordCallAt > landscapeAt, true);
  assert.equal(calibrateAt >= 0 && singleRecordAt > calibrateAt, true);
  assert.equal(source.includes('a memory failure must not break CellForge'), true);
  assert.equal(source.includes('scenariosAtLaunch'), true);
  assert.equal(source.includes('storedCellforgeFingerprint'), true);
});

test('CellForge input fingerprint uses solve inputs and ignores the run name', () => {
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    snapshotOverrides: { name: 'Escenario A' },
  }));
  const renamedSnapshot = cellforgeSnapshot({ name: 'Escenario B' });
  const renamed = core.recordCellForge(first.store, cellforgePayload({
    snapshot: renamedSnapshot,
    fingerprint: cellforge.fingerprint(renamedSnapshot),
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  assert.equal(first.record.inputFingerprint, renamed.record.inputFingerprint);
  assert.notEqual(first.record.parameters.cellforgeFingerprint, cellforge.fingerprint(renamedSnapshot));
  assert.equal(renamed.duplicate, true);
  assert.equal(renamed.store.records.length, 1);
  assert.equal(JSON.stringify(first.record.parameters).includes('reactions'), false);
  const changedModel = cellforge.demo();
  changedModel.reactions[0].upper = changedModel.reactions[0].upper + 1;
  const other = core.recordCellForge(core.emptyStore(), cellforgePayload({
    snapshot: cellforgeSnapshot({ model: changedModel }),
  }));
  assert.notEqual(first.record.inputFingerprint, other.record.inputFingerprint);
});

test('CellForge output fingerprint distinguishes flux vectors with the same objective', () => {
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    result: cellforgeResult({
      elapsedMs: 12,
      base: { status: 'optimal', objective: 1.25, fluxes: { EXPORT: 1.25, ATPM: 8 } },
    }),
  }));
  const second = core.recordCellForge(first.store, cellforgePayload({
    result: cellforgeResult({
      elapsedMs: 99,
      base: { status: 'optimal', objective: 1.25, fluxes: { EXPORT: 1.25, ATPM: 9 } },
    }),
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  assert.equal(second.duplicate, false);
  assert.equal(second.store.records.length, 2);
  assert.notEqual(first.record.outputFingerprint, second.record.outputFingerprint);
  assert.equal(first.record.metrics.objective, second.record.metrics.objective);
  assert.equal(JSON.stringify(first.record).includes('elapsedMs'), false);
  assert.equal(first.record.metrics.fluxes, undefined);
  const timed = core.recordCellForge(core.emptyStore(), cellforgePayload({
    result: cellforgeResult({
      elapsedMs: 500,
      base: { status: 'optimal', objective: 1.25, fluxes: { EXPORT: 1.25, ATPM: 8 } },
    }),
  }));
  assert.equal(timed.record.outputFingerprint, first.record.outputFingerprint);
});

test('CellForge diffs hide the FNV fingerprint and explain unexplained input changes', () => {
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    snapshotOverrides: { name: 'Uno' },
  }));
  const model = cellforge.clone(first.store.records[0] && cellforge.demo());
  const changedModel = cellforge.demo();
  changedModel.reactions.find((row) => row.id === 'CARBON').upper = 9;
  const second = core.recordCellForge(first.store, cellforgePayload({
    snapshot: cellforgeSnapshot({ model: changedModel, name: 'Dos' }),
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  const diff = core.diffRuns(second.store, first.record.id, second.record.id);
  assert.equal(diff.lines.some((line) => String(line.field).includes('cellforgeFingerprint')), false);
  assert.equal(diff.text.includes('cellforgeFingerprint'), false);
  assert.match(diff.text, /contenido del modelo o las observaciones cambiaron/);
  const evidence = core.evidenceFor(second.store, second.record.id);
  assert.equal(evidence.deterministic.some((row) => String(row.text).includes('cellforgeFingerprint')), false);
  assert.equal(evidence.deterministic.some((row) => /contenido del modelo o las observaciones cambiaron/.test(row.text)), true);
  assert.equal(model.id, changedModel.id);
});

test('CellForge history does not talk about diagnostics records', () => {
  const recorded = core.recordCellForge(core.emptyStore(), cellforgePayload());
  const history = core.resultHistory(recorded.store, recorded.record.id);
  assert.match(history.summary, /esta ejecución CellForge no declara una fuente guardada/);
  assert.equal(history.summary.includes('diagnósticos'), false);
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes('Esta ejecución CellForge no declara una fuente guardada.'), true);
});

test('compare records the scenario copy captured at launch', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/cellforge-workbench.js'), 'utf8');
  assert.equal(source.includes('scenariosAtLaunch'), true);
  assert.equal(source.includes('record(scenariosAtLaunch[i],x)'), true);
  assert.equal(source.includes('scenarios:scenariosAtLaunch||undefined'), true);
  assert.equal(source.includes('record(state.scenarios[i],x)'), false);
});

test('record and evidence caps accumulate dropped evidence in one save', () => {
  let store = core.emptyStore();
  const records = [];
  for (let i = 0; i < core.RECORD_CAP + 1; i++) {
    const recorded = core.recordSimulation(store, simPayload({
      config: { ...sim.config(), seed: i + 1 },
      recordedAt: new Date(Date.UTC(2026, 11, 27, 10, 0, i)).toISOString(),
    }));
    store = recorded.store;
    records.push(recorded.record);
  }
  assert.equal(store.records.length, core.RECORD_CAP);
  store = {
    ...store,
    records: [
      core.recordSimulation(core.emptyStore(), simPayload({
        config: { ...sim.config(), seed: 999 },
        recordedAt: '2026-12-20T00:00:00.000Z',
      })).record,
      ...store.records,
    ],
  };
  const oldest = store.records.slice().sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)))[0];
  const others = store.records.filter((record) => record.id !== oldest.id);
  const evidence = [];
  const makeLink = (from, to, relation, declaredAt, index) => {
    const payload = {
      id: `ev_${index}`,
      from,
      to,
      relation,
      declaredAt,
      note: '',
    };
    return { ...payload, digest: core.sha256(core.canonicalize(payload)) };
  };
  for (let i = 0; i < core.EVIDENCE_CAP + 1; i++) {
    const from = others[i % others.length];
    const to = others[(i + 1) % others.length];
    evidence.push(makeLink(
      from.id,
      to.id,
      core.RELATIONS[i % core.RELATIONS.length],
      new Date(Date.UTC(2026, 11, 27, 12, 0, i)).toISOString(),
      i,
    ));
  }
  evidence.push(makeLink(oldest.id, others[0].id, 'supports', '2026-12-27T13:00:00.000Z', core.EVIDENCE_CAP + 1));
  store.evidence = evidence;
  const storage = memoryStorage();
  const saved = core.save(storage, store);
  assert.equal(saved.ok, true);
  assert.equal(saved.dropped, 1);
  assert.equal(saved.evidenceDropped >= 2, true);
  assert.equal(core.load(storage).store.records.length, core.RECORD_CAP);
  assert.equal(core.load(storage).store.evidence.length, core.EVIDENCE_CAP);
});

test('a renamed duplicate run still links a simulation through the stored CellForge fingerprint', () => {
  const firstSnapshot = cellforgeSnapshot({ name: 'Primera' });
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    project: 'alpha',
    snapshot: firstSnapshot,
    fingerprint: cellforge.fingerprint(firstSnapshot),
  }));
  const renamedSnapshot = cellforgeSnapshot({ name: 'Segunda' });
  const renamedFingerprint = cellforge.fingerprint(renamedSnapshot);
  const second = core.recordCellForge(first.store, cellforgePayload({
    project: 'alpha',
    snapshot: renamedSnapshot,
    fingerprint: renamedFingerprint,
    recordedAt: '2026-12-27T11:00:00.000Z',
  }));
  assert.equal(second.duplicate, true);
  assert.notEqual(renamedFingerprint, first.record.parameters.cellforgeFingerprint);
  const resolved = core.storedCellforgeFingerprint(second.store, {
    project: 'alpha',
    snapshot: renamedSnapshot,
    fingerprint: renamedFingerprint,
    result: cellforgeResult(),
  });
  assert.equal(resolved, first.record.parameters.cellforgeFingerprint);
  const missed = core.recordSimulation(second.store, simPayload({
    project: 'alpha',
    cellforgeReference: { model: first.record.model, fingerprint: renamedFingerprint, objective: 'EXPORT' },
  }));
  assert.equal(core.provenance(missed.store, missed.record.id).dependencies[0].match, 'none');
  const linked = core.recordSimulation(second.store, simPayload({
    project: 'alpha',
    cellforgeReference: { model: first.record.model, fingerprint: resolved, objective: 'EXPORT' },
    recordedAt: '2026-12-27T12:00:00.000Z',
  }));
  assert.equal(core.provenance(linked.store, linked.record.id).dependencies[0].match, 'unique');
  assert.equal(core.provenance(linked.store, linked.record.id).dependencies[0].record.id, first.record.id);
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/cellforge-workbench.js'), 'utf8');
  assert.equal(source.includes('storedCellforgeFingerprint'), true);
});

test('history view hides the until control and other views keep it', () => {
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  const renderStart = workbench.indexOf('function render');
  const renderEnd = workbench.indexOf('function recordDiagnosticsFromEditor');
  const renderSource = workbench.slice(renderStart, renderEnd);
  assert.equal(renderSource.includes('Historia hasta'), true);
  assert.equal(renderSource.includes("state.view === 'history' || state.view === 'check' ? ''"), true);
  assert.equal(renderSource.includes('data-rm="until"'), true);
  const untilAt = renderSource.indexOf('Historia hasta');
  const gateAt = renderSource.lastIndexOf("state.view === 'history' || state.view === 'check' ? ''", untilAt);
  assert.equal(gateAt >= 0 && gateAt < untilAt, true);
  assert.equal(workbench.includes("if (target.dataset.rm === 'until')"), true);
});

function foldPdb() {
  return fs.readFileSync(path.join(__dirname, '../src/assets/fold-1brs-assembly.pdb'), 'utf8');
}

function foldReport(overrides = {}) {
  const pdbText = overrides.pdbText || foldPdb();
  return foldCore.analyzeStructure({
    pdbText,
    sequence: overrides.sequence,
    meta: {
      source: overrides.provider || 'rcsb',
      sourceLabel: overrides.providerLabel || 'RCSB PDB · Ejemplo local',
      id: overrides.inputId || '1BRS',
    },
    plddt: false,
  });
}

function foldPayload(overrides = {}) {
  const pdbText = overrides.pdbText || foldPdb();
  const report = overrides.report || foldReport({ pdbText, ...overrides });
  return {
    project: 'repressilator',
    provider: 'rcsb',
    providerLabel: 'RCSB PDB · Ejemplo local',
    mode: 'ejemplo',
    input: '1BRS · Ensamblaje 1',
    inputId: '1BRS',
    experimental: true,
    recordedAt: '2026-12-28T10:00:00.000Z',
    report,
    pdbText,
    ...overrides,
    report,
    pdbText,
  };
}

test('records a finished Fold Studio job with summary metrics and without PDB coordinates', () => {
  const payload = foldPayload();
  const result = core.recordFoldStudio(core.emptyStore(), payload);
  assert.equal(result.duplicate, false);
  const record = result.record;
  assert.equal(record.tool, 'fold-studio');
  assert.equal(record.project, 'repressilator');
  assert.equal(record.model, 'rcsb');
  assert.equal(record.seed, null);
  assert.equal(record.parameters.provider, 'rcsb');
  assert.equal(record.parameters.inputId, '1BRS');
  assert.equal(record.parameters.sequenceLength, payload.report.structure.sequence.length);
  assert.equal(record.parameters.sequenceFingerprint, core.sha256(payload.report.structure.sequence));
  assert.equal(record.parameters.sequenceFingerprint.length, 64);
  assert.equal(record.parameters.structureFingerprint, core.sha256(payload.pdbText));
  assert.equal(record.metrics.residues, payload.report.structure.residueCount);
  assert.equal(record.metrics.foldLabel, payload.report.foldClass.label);
  assert.equal(record.metrics.radiusOfGyration, payload.report.geometry.radiusOfGyration);
  assert.equal(record.inputFingerprint.length, 64);
  assert.equal(record.outputFingerprint.length, 64);
  assert.equal(record.digest, core.digestOf(record));
  const stored = JSON.stringify(record);
  assert.equal(stored.includes('ATOM'), false);
  assert.equal(stored.includes(payload.pdbText.slice(0, 40)), false);
  assert.equal(record.metrics.contacts, undefined);
  assert.equal(record.parameters.pdbText, undefined);
  assert.equal((record.dependencies || []).length, 0);
});

test('deduplicates Fold Studio records only when input and output fingerprints match', () => {
  const first = core.recordFoldStudio(core.emptyStore(), foldPayload());
  const same = core.recordFoldStudio(first.store, foldPayload({
    recordedAt: '2026-12-28T11:00:00.000Z',
  }));
  assert.equal(same.duplicate, true);
  assert.equal(same.store.records.length, 1);
  const otherPdb = `${foldPdb()}\nREMARK changed coordinates marker\n`;
  const changed = core.recordFoldStudio(same.store, foldPayload({
    pdbText: otherPdb,
    report: foldReport({ pdbText: otherPdb }),
    recordedAt: '2026-12-28T12:00:00.000Z',
  }));
  assert.equal(changed.duplicate, false);
  assert.equal(changed.store.records.length, 2);
});

test('Fold Studio input fingerprint covers sequence and result-changing parameters', () => {
  const first = core.recordFoldStudio(core.emptyStore(), foldPayload({
    provider: 'esmfold',
    experimental: false,
    mode: 'sequence',
    sequence: foldReport().structure.sequence,
  }));
  const same = core.recordFoldStudio(first.store, foldPayload({
    provider: 'esmfold',
    experimental: false,
    mode: 'sequence',
    sequence: foldReport().structure.sequence,
    recordedAt: '2026-12-28T11:00:00.000Z',
  }));
  assert.equal(same.duplicate, true);
  const otherProvider = core.recordFoldStudio(core.emptyStore(), foldPayload({
    provider: 'alphafold',
    experimental: false,
    mode: 'accession',
    sequence: foldReport().structure.sequence,
  }));
  assert.notEqual(first.record.inputFingerprint, otherProvider.record.inputFingerprint);
  const otherSequence = `${foldReport().structure.sequence}A`;
  const changedSeq = core.recordFoldStudio(core.emptyStore(), foldPayload({
    provider: 'esmfold',
    experimental: false,
    mode: 'sequence',
    sequence: otherSequence,
  }));
  assert.notEqual(first.record.inputFingerprint, changedSeq.record.inputFingerprint);
  const plddtOn = core.recordFoldStudio(core.emptyStore(), foldPayload({ importPlddt: true }));
  const plddtOff = core.recordFoldStudio(core.emptyStore(), foldPayload({ importPlddt: false }));
  assert.notEqual(plddtOn.record.inputFingerprint, plddtOff.record.inputFingerprint);
});

test('recordFinishedFoldStudio stores only successful jobs and uses the project captured at launch', () => {
  const storage = memoryStorage();
  const payload = foldPayload({ project: 'alpha', status: 'done' });
  const finished = core.recordFinishedFoldStudio(storage, payload, {
    report: payload.report,
    pdbText: payload.pdbText,
    status: 'done',
  });
  assert.equal(finished.saved, true);
  assert.equal(finished.record.project, 'alpha');
  const failed = core.recordFinishedFoldStudio(storage, { ...payload, status: 'error', project: 'beta' }, {
    report: payload.report,
    pdbText: payload.pdbText,
    status: 'error',
  });
  assert.equal(failed.saved, false);
  assert.equal(failed.skipped, true);
  const running = core.recordFinishedFoldStudio(storage, { ...payload, status: 'running' }, {
    report: payload.report,
    pdbText: payload.pdbText,
    status: 'running',
  });
  assert.equal(running.saved, false);
  const hydrated = core.recordFinishedFoldStudio(storage, { ...payload, hydrated: true, project: 'gamma' }, {
    report: payload.report,
    pdbText: payload.pdbText,
    status: 'done',
  });
  assert.equal(hydrated.saved, false);
  assert.equal(core.load(storage).store.records.length, 1);
  assert.equal(core.load(storage).store.records[0].project, 'alpha');
});

test('a Fold Studio memory failure does not throw from recordFinishedFoldStudio', () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('disk full'); },
  };
  const payload = foldPayload();
  const finished = core.recordFinishedFoldStudio(storage, payload, {
    report: payload.report,
    pdbText: payload.pdbText,
    status: 'done',
  });
  assert.equal(finished.saved, false);
  const report = foldReport();
  assert.equal(report.ok, true);
});

test('null Fold Studio inputs are rejected without writing', () => {
  const storage = memoryStorage();
  const missingSnapshot = core.recordFinishedFoldStudio(storage, null, { report: foldReport(), pdbText: foldPdb() });
  const missingResult = core.recordFinishedFoldStudio(storage, foldPayload(), null);
  assert.equal(missingSnapshot.saved, false);
  assert.equal(missingResult.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), null);
});

test('Fold Studio workbench records finished jobs, captures the project at launch and skips hydration', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/fold-studio-engine.js'), 'utf8');
  assert.equal(source.includes('recordFoldStudioRun'), true);
  assert.equal(source.includes('currentProject'), true);
  assert.equal(source.includes("|| 'sin-proyecto'"), true);
  assert.equal(source.includes('project: launchProject()'), true);
  assert.equal(source.includes("job.status !== 'done'"), true);
  assert.equal(source.includes('a memory failure must not break Fold Studio'), true);
  const hydrateStart = source.indexOf('function hydrate');
  const hydrateEnd = source.indexOf('function esc');
  const hydrateSource = source.slice(hydrateStart, hydrateEnd);
  assert.equal(hydrateSource.includes('recordFoldStudioRun'), false);
  assert.equal(hydrateSource.includes('recordFinishedMemory'), false);
  assert.equal(source.includes('Trabajo interrumpido al cerrar SynBio Studio.'), true);
  const finishStart = source.indexOf('async function finishStructure');
  const finishEnd = source.indexOf('function runPrediction');
  const finishSource = source.slice(finishStart, finishEnd);
  assert.equal(finishSource.includes("job.status = 'done'"), true);
  assert.equal(finishSource.includes('recordFinishedMemory'), true);
});

test('Fold Studio history uses a readable Spanish label and does not invent provenance', () => {
  const recorded = core.recordFoldStudio(core.emptyStore(), foldPayload({ project: 'alpha' }));
  const history = core.resultHistory(recorded.store, recorded.record.id);
  assert.match(history.summary, /Fold Studio/);
  assert.equal(history.summary.includes('fold-studio'), false);
  assert.match(history.summary, /este trabajo de Fold Studio no declara una fuente guardada/);
  assert.equal(history.provenance.storedSources.length, 0);
  assert.equal((recorded.record.dependencies || []).length, 0);
  const graph = core.graph(recorded.store);
  assert.equal(graph.edges.length, 0);
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes("if (tool === 'fold-studio') return 'Fold Studio';"), true);
  assert.equal(workbench.includes('Este trabajo de Fold Studio no declara una fuente guardada.'), true);
  assert.equal(workbench.includes('recordFoldStudioRun'), true);
  assert.equal(workbench.includes('esc('), true);
});

test('old result-memory stores still load after Fold Studio recording is added', () => {
  const storage = memoryStorage();
  const persisted = core.persistSimulation(storage, simPayload());
  const loaded = core.load(storage);
  assert.equal(loaded.corrupt, false);
  assert.equal(loaded.store.schemaVersion, 1);
  assert.equal(loaded.store.records[0].id, persisted.record.id);
  const raw = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.deepEqual(Object.keys(raw).sort(), ['evidence', 'records', 'schema', 'schemaVersion']);
});

test('recordFinishedCellForge rejects null inputs without writing an empty record', () => {
  const storage = memoryStorage();
  const missingSnapshot = core.recordFinishedCellForge(storage, null, cellforgeResult());
  const missingResult = core.recordFinishedCellForge(storage, cellforgePayload(), null);
  const bothMissing = core.recordFinishedCellForge(storage, null, null);
  assert.equal(missingSnapshot.saved, false);
  assert.equal(missingResult.saved, false);
  assert.equal(bothMissing.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), null);
});

test('sending a renamed duplicate CellForge run uses the stored fingerprint of the launch project', () => {
  const firstSnapshot = cellforgeSnapshot({ name: 'Primera' });
  const first = core.recordCellForge(core.emptyStore(), cellforgePayload({
    project: 'alpha',
    snapshot: firstSnapshot,
    fingerprint: cellforge.fingerprint(firstSnapshot),
  }));
  const renamedSnapshot = cellforgeSnapshot({ name: 'Segunda' });
  const renamedFingerprint = cellforge.fingerprint(renamedSnapshot);
  const second = core.recordCellForge(first.store, cellforgePayload({
    project: 'alpha',
    snapshot: renamedSnapshot,
    fingerprint: renamedFingerprint,
    recordedAt: '2026-12-28T11:00:00.000Z',
  }));
  assert.equal(second.duplicate, true);
  const wrongProject = core.storedCellforgeFingerprint(second.store, {
    project: 'beta',
    snapshot: renamedSnapshot,
    fingerprint: renamedFingerprint,
    result: cellforgeResult(),
  });
  assert.equal(wrongProject, renamedFingerprint);
  const launchProject = core.storedCellforgeFingerprint(second.store, {
    project: 'alpha',
    snapshot: renamedSnapshot,
    fingerprint: renamedFingerprint,
    result: cellforgeResult(),
  });
  assert.equal(launchProject, first.record.parameters.cellforgeFingerprint);
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/cellforge-workbench.js'), 'utf8');
  assert.equal(source.includes('project:projectAtLaunch'), true);
  assert.equal(source.includes('row.project||launchProject()'), true);
});

test('compare defaults to a record of the same tool and model when one exists', () => {
  const simRun = core.recordSimulation(core.emptyStore(), simPayload({
    project: 'alpha',
    recordedAt: '2026-12-28T10:00:00.000Z',
  }));
  const fold = core.recordFoldStudio(simRun.store, foldPayload({
    project: 'alpha',
    recordedAt: '2026-12-28T11:00:00.000Z',
  }));
  const laterFold = core.recordFoldStudio(fold.store, foldPayload({
    project: 'alpha',
    provider: 'esmfold',
    experimental: false,
    recordedAt: '2026-12-28T12:00:00.000Z',
  }));
  const sameModel = core.recordFoldStudio(laterFold.store, foldPayload({
    project: 'alpha',
    pdbText: `${foldPdb()}\nREMARK second rcsb\n`,
    recordedAt: '2026-12-28T13:00:00.000Z',
  }));
  const chosen = core.defaultCompareRecord(sameModel.store.records, fold.record);
  assert.equal(chosen.tool, 'fold-studio');
  assert.equal(chosen.model, 'rcsb');
  assert.equal(chosen.id, sameModel.record.id);
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes('defaultCompareRecord'), true);
  assert.equal(workbench.includes('herramientas distintas'), true);
  const detailStart = workbench.indexOf('function detailView');
  const detailEnd = workbench.indexOf('function historyView');
  const detailSource = workbench.slice(detailStart, detailEnd);
  assert.equal(detailSource.includes('others[0] && others[0].id'), false);
});

function foundryProgram(overrides = {}) {
  return {
    format: 'systems-foundry',
    version: 1,
    name: 'Escalar de memoria',
    nodes: [{ id: 'capacity', op: 'scalar', params: { value: 1, kind: 'factor', unit: '1' } }],
    requirements: [{ id: 'cap', node: 'capacity', port: 'value', min: 0.5, unit: '1' }],
    ...overrides,
  };
}

async function foundryRun(program = foundryProgram(), options = {}) {
  return foundryRuntime.execute(program, options);
}

function foundryPayload(run, overrides = {}) {
  return {
    project: 'repressilator',
    program: run.program,
    kind: 'run',
    policy: run.policy,
    engine: run.engine,
    recordedAt: '2026-12-29T10:00:00.000Z',
    ...overrides,
  };
}

test('records a finished Systems Foundry run with summary metrics and without full artifacts', async () => {
  const run = await foundryRun();
  const result = core.recordSystemsFoundry(core.emptyStore(), {
    ...foundryPayload(run),
    run,
  });
  assert.equal(result.duplicate, false);
  const record = result.record;
  assert.equal(record.tool, 'systems-foundry');
  assert.equal(record.project, 'repressilator');
  assert.equal(record.model, 'Escalar de memoria');
  assert.equal(record.metrics.status, 'completed');
  assert.equal(record.metrics.nodes, 1);
  assert.equal(record.metrics.requirements, 'pass');
  assert.equal(record.metrics.values[0].value, 1);
  assert.equal(record.metrics.values[0].unit, '1');
  assert.equal(record.inputFingerprint.length, 64);
  assert.equal(record.outputFingerprint.length, 64);
  assert.equal(record.digest, core.digestOf(record));
  const stored = JSON.stringify(record);
  assert.equal(stored.includes('elapsedMs'), false);
  assert.equal(record.metrics.artifacts, undefined);
  assert.equal(record.parameters.program, undefined);
  assert.equal(stored.includes('"events"'), false);
  assert.equal(stored.includes('"tasks"'), false);
  assert.equal((record.dependencies || []).length, 0);
  assert.notEqual(record.inputFingerprint, run.programHash);
});

test('Systems Foundry output fingerprint ignores execution time and caps stored scalars', async () => {
  const run = await foundryRun();
  const first = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(run), run });
  const timed = {
    ...run,
    stats: { ...run.stats, elapsedMs: 9999 },
    at: '2026-12-29T11:00:00.000Z',
  };
  const second = core.recordSystemsFoundry(first.store, {
    ...foundryPayload(timed, { recordedAt: '2026-12-29T11:00:00.000Z' }),
    run: timed,
  });
  assert.equal(second.duplicate, true);
  assert.equal(first.record.outputFingerprint, second.record.outputFingerprint);

  const manyNodes = [];
  const manyRequirements = [];
  for (let i = 0; i < 16; i++) {
    const id = `s${i}`;
    manyNodes.push({ id, op: 'scalar', params: { value: i + 1, kind: 'factor', unit: '1' } });
    manyRequirements.push({ id: `r${i}`, node: id, port: 'value', min: 0, unit: '1' });
  }
  const wide = await foundryRun(foundryProgram({
    name: 'Muchos escalares',
    nodes: manyNodes,
    requirements: manyRequirements,
  }));
  const capped = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(wide), run: wide });
  assert.equal(capped.record.metrics.values.length, 12);
  assert.equal(capped.record.metrics.valuesOmitted, 4);
  assert.equal(capped.record.metrics.requirementItems.length, 12);
  assert.equal(capped.record.metrics.requirementsOmitted, 4);
});

test('deduplicates Systems Foundry records only when input and output fingerprints match', async () => {
  const run = await foundryRun();
  const first = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(run), run });
  const same = core.recordSystemsFoundry(first.store, {
    ...foundryPayload(run, { recordedAt: '2026-12-29T11:00:00.000Z' }),
    run,
  });
  assert.equal(same.duplicate, true);
  assert.equal(same.store.records.length, 1);
  const changedProgram = foundryProgram({
    nodes: [{ id: 'capacity', op: 'scalar', params: { value: 2, kind: 'factor', unit: '1' } }],
  });
  const changedRun = await foundryRun(changedProgram);
  const changed = core.recordSystemsFoundry(same.store, {
    ...foundryPayload(changedRun, { recordedAt: '2026-12-29T12:00:00.000Z' }),
    run: changedRun,
  });
  assert.equal(changed.duplicate, false);
  assert.equal(changed.store.records.length, 2);
  assert.notEqual(first.record.inputFingerprint, changed.record.inputFingerprint);
});

test('recordFinishedSystemsFoundry stores only successful runs and uses the project captured at launch', async () => {
  const storage = memoryStorage();
  const run = await foundryRun();
  const finished = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { project: 'alpha' }), run);
  assert.equal(finished.saved, true);
  assert.equal(finished.record.project, 'alpha');

  const failed = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { project: 'beta' }), {
    ...run,
    status: 'failed',
  });
  assert.equal(failed.saved, false);
  assert.equal(failed.skipped, true);

  const cancelled = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { project: 'beta' }), {
    ...run,
    status: 'cancelled',
  });
  assert.equal(cancelled.saved, false);

  const unmet = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { project: 'beta' }), {
    ...run,
    status: 'requirements-failed',
  });
  assert.equal(unmet.saved, false);

  const running = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { project: 'beta' }), {
    ...run,
    status: 'running',
  });
  assert.equal(running.saved, false);

  const hydrated = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, {
    project: 'gamma',
    hydrated: true,
  }), run);
  assert.equal(hydrated.saved, false);

  const search = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, {
    project: 'delta',
    kind: 'search',
  }), run);
  assert.equal(search.saved, false);

  assert.equal(core.load(storage).store.records.length, 1);
  assert.equal(core.load(storage).store.records[0].project, 'alpha');
});

test('a Systems Foundry memory failure does not throw from recordFinishedSystemsFoundry', async () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('disk full'); },
  };
  const run = await foundryRun();
  const finished = core.recordFinishedSystemsFoundry(storage, foundryPayload(run), run);
  assert.equal(finished.saved, false);
  assert.equal(run.status, 'completed');
});

test('Systems Foundry workbench records completed program runs, captures the project at launch and skips hydration', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/panels/systems-foundry-workbench.js'), 'utf8');
  assert.equal(source.includes('recordSystemsFoundryRun'), true);
  assert.equal(source.includes('currentProject'), true);
  assert.equal(source.includes("||'sin-proyecto'"), true);
  assert.equal(source.includes('projectAtLaunch'), true);
  assert.equal(source.includes('programAtLaunch'), true);
  assert.equal(source.includes("run.status==='completed'"), true);
  assert.equal(source.includes('a memory failure must not break Systems Foundry'), true);
  const readyStart = source.indexOf('const ready=');
  const readyEnd = source.indexOf('function program()');
  const readySource = source.slice(readyStart, readyEnd);
  assert.equal(readySource.includes('recordSystemsFoundryRun'), false);
  assert.equal(readySource.includes('recordFinishedMemory'), false);
  const executeStart = source.indexOf('async function execute');
  const executeEnd = source.indexOf('async function connector');
  const executeSource = source.slice(executeStart, executeEnd);
  assert.equal(executeSource.includes('recordFinishedMemory'), true);
  assert.equal(executeSource.includes("kind==='benchmark'"), true);
  assert.equal(executeSource.includes("kind==='resilience'"), true);
  assert.equal(executeSource.includes("kind==='search'"), true);
  const recordAt = executeSource.indexOf('recordFinishedMemory');
  const runAt = executeSource.indexOf('R.execute(p,options)');
  assert.equal(recordAt > runAt, true);
  const benchmarkAt = executeSource.indexOf("kind==='benchmark'");
  const searchAt = executeSource.indexOf("kind==='search'");
  assert.equal(recordAt > benchmarkAt && recordAt > searchAt, true);
});

test('Systems Foundry history uses a readable Spanish label and does not invent provenance', async () => {
  const run = await foundryRun();
  const recorded = core.recordSystemsFoundry(core.emptyStore(), {
    ...foundryPayload(run, { project: 'alpha' }),
    run,
  });
  const history = core.resultHistory(recorded.store, recorded.record.id);
  assert.match(history.summary, /Systems Foundry/);
  assert.equal(history.summary.includes('systems-foundry'), false);
  assert.match(history.summary, /esta ejecución de Systems Foundry no declara una fuente guardada/);
  assert.equal(history.summary.includes('diagnósticos'), false);
  assert.equal(history.provenance.storedSources.length, 0);
  assert.equal((recorded.record.dependencies || []).length, 0);
  const graph = core.graph(recorded.store);
  assert.equal(graph.edges.length, 0);
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes("if (tool === 'systems-foundry') return 'Systems Foundry';"), true);
  assert.equal(workbench.includes('Esta ejecución de Systems Foundry no declara una fuente guardada.'), true);
  assert.equal(workbench.includes('recordSystemsFoundryRun'), true);
  assert.equal(workbench.includes('esc('), true);
});

test('old result-memory stores still load after Systems Foundry recording is added', () => {
  const storage = memoryStorage();
  const persisted = core.persistSimulation(storage, simPayload());
  const loaded = core.load(storage);
  assert.equal(loaded.corrupt, false);
  assert.equal(loaded.store.schemaVersion, 1);
  assert.equal(loaded.store.records[0].id, persisted.record.id);
});

test('recordFinishedCellForge and recordFinishedFoldStudio reject empty or incomplete objects without writing', () => {
  const storage = memoryStorage();
  const emptyCellforge = core.recordFinishedCellForge(storage, {}, {});
  const incompleteCellforge = core.recordFinishedCellForge(storage, { project: 'alpha' }, { status: 'optimal' });
  const emptyFold = core.recordFinishedFoldStudio(storage, {}, {});
  const incompleteFold = core.recordFinishedFoldStudio(storage, { project: 'alpha', status: 'done' }, { status: 'done' });
  assert.equal(emptyCellforge.saved, false);
  assert.equal(incompleteCellforge.saved, false);
  assert.equal(emptyFold.saved, false);
  assert.equal(incompleteFold.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), null);
});

test('recordFinishedSystemsFoundry rejects empty or incomplete objects without writing', () => {
  const storage = memoryStorage();
  const empty = core.recordFinishedSystemsFoundry(storage, {}, {});
  const incomplete = core.recordFinishedSystemsFoundry(storage, { project: 'alpha', kind: 'run' }, { status: 'completed' });
  const missing = core.recordFinishedSystemsFoundry(storage, null, null);
  assert.equal(empty.saved, false);
  assert.equal(incomplete.saved, false);
  assert.equal(missing.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), null);
});

test('comparing different tools uses readable Spanish labels in the difference line', async () => {
  const simRun = core.recordSimulation(core.emptyStore(), simPayload({
    recordedAt: '2026-12-29T10:00:00.000Z',
  }));
  const run = await foundryRun();
  const foundryRecord = core.recordSystemsFoundry(simRun.store, {
    ...foundryPayload(run, { recordedAt: '2026-12-29T11:00:00.000Z' }),
    run,
  });
  const fold = core.recordFoldStudio(foundryRecord.store, foldPayload({
    recordedAt: '2026-12-29T12:00:00.000Z',
  }));
  const simToFold = core.diffRuns(fold.store, simRun.record.id, fold.record.id);
  assert.match(simToFold.text, /herramienta: Simulation Studio → Fold Studio/);
  assert.equal(simToFold.text.includes('simulation-studio'), false);
  assert.equal(simToFold.text.includes('fold-studio'), false);
  assert.equal(simToFold.text.includes('La secuencia o las coordenadas de entrada cambiaron.'), false);
  const foldToFoundry = core.diffRuns(fold.store, fold.record.id, foundryRecord.record.id);
  assert.match(foldToFoundry.text, /herramienta: Fold Studio → Systems Foundry/);
  assert.equal(foldToFoundry.text.includes('systems-foundry'), false);
});

