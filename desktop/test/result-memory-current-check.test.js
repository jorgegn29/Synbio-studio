const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/result-memory-core.js');
const sim = require('../src/panels/simulation-studio-core.js');
const cellforge = require('../src/panels/cellforge-core.js');
const foldCore = require('../src/panels/fold-studio-core.js');
const foundryRuntime = require('../src/panels/systems-foundry-runtime.js');

function memoryStorage(initial) {
  const data = { ...(initial || {}) };
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    dump() { return { ...data }; },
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
    recordedAt: '2026-12-29T10:00:00.000Z',
    ...overrides,
  };
}

function currentFromSim(overrides = {}) {
  return {
    project: 'repressilator',
    tools: {
      'simulation-studio': {
        available: true,
        source: 'ejemplo',
        model: { ...sim.defaults },
        config: sim.config(),
        cellforgeReference: null,
        ...overrides,
      },
    },
  };
}

function foldPdb() {
  return fs.readFileSync(path.join(__dirname, '../src/assets/fold-1brs-assembly.pdb'), 'utf8');
}

function foldPayload(overrides = {}) {
  const pdbText = overrides.pdbText || foldPdb();
  const report = foldCore.analyzeStructure({
    pdbText,
    meta: { source: 'rcsb', sourceLabel: 'RCSB PDB · Ejemplo local', id: '1BRS' },
    plddt: false,
  });
  return {
    project: 'repressilator',
    provider: 'rcsb',
    providerLabel: 'RCSB PDB · Ejemplo local',
    mode: 'ejemplo',
    input: '1BRS · Ensamblaje 1',
    inputId: '1BRS',
    experimental: true,
    recordedAt: '2026-12-29T10:00:00.000Z',
    report,
    pdbText,
    ...overrides,
    report,
    pdbText,
  };
}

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

test('checkAgainstCurrent classifies a Simulation Studio record as matching or changed', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload());
  const matching = core.checkAgainstCurrent(recorded.store, currentFromSim(), {
    checkedAt: '2026-12-29T12:00:00.000Z',
  });
  assert.equal(matching.readOnly, true);
  assert.equal(matching.records[0].status, 'match');
  assert.equal(matching.records[0].statusLabel, 'coincidente');

  const changedModel = { ...sim.defaults, k_txn: sim.defaults.k_txn * 2 };
  const changed = core.checkAgainstCurrent(recorded.store, currentFromSim({ model: changedModel }));
  assert.equal(changed.records[0].status, 'changed');
  assert.equal(changed.records[0].changeKind, 'own');
  assert.equal(changed.records[0].changes.some((line) => String(line.text).includes('k_txn')), true);
});

test('checkAgainstCurrent marks a tool unchecked when current input cannot be rebuilt', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload());
  const result = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'simulation-studio': { available: false, reason: 'Simulation Studio no está abierto.' },
    },
  });
  assert.equal(result.records[0].status, 'unchecked');
  assert.equal(result.records[0].statusLabel, 'no comprobable');
  assert.match(result.records[0].reason, /Simulation Studio no está abierto/);
});

test('diagnostics check uses the editor text fingerprint and does not write storage', () => {
  const storage = memoryStorage();
  const saved = core.persistDiagnostics(storage, {
    project: 'repressilator',
    sourceText: 'circuit repressilator { }',
    markers: [],
    fileName: 'circuit.bio',
    recordedAt: '2026-12-29T10:00:00.000Z',
  });
  const before = storage.dump();
  const matching = core.checkAgainstCurrent(saved.store, {
    project: 'repressilator',
    tools: { diagnostics: { available: true, sourceText: 'circuit repressilator { }', fileName: 'circuit.bio' } },
  });
  assert.equal(matching.records[0].status, 'match');
  const changed = core.checkAgainstCurrent(saved.store, {
    project: 'repressilator',
    tools: { diagnostics: { available: true, sourceText: 'circuit other { }', fileName: 'circuit.bio' } },
  });
  assert.equal(changed.records[0].status, 'changed');
  assert.deepEqual(storage.dump(), before);
});

test('CellForge check rebuilds the stored input fingerprint from the open model', () => {
  const model = cellforge.demo();
  const snapshot = { model, config: cellforge.config(model), data: [] };
  const recorded = core.recordCellForge(core.emptyStore(), {
    project: 'repressilator',
    snapshot,
    result: { base: { status: 'optimal', objective: 1.2, fluxes: { BIOMASS: 1.2 } } },
    recordedAt: '2026-12-29T10:00:00.000Z',
  });
  const matching = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: { cellforge: { available: true, snapshot } },
  });
  assert.equal(matching.records[0].status, 'match');
  const changedConfig = { ...snapshot, config: { ...snapshot.config, capacityScale: 1.5 } };
  const changed = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: { cellforge: { available: true, snapshot: changedConfig } },
  });
  assert.equal(changed.records[0].status, 'changed');
  assert.equal(changed.records[0].changes.some((line) => String(line.field).includes('capacityScale') || String(line.text).includes('capacityScale')), true);
});

test('Fold Studio check matches local coordinates and does not treat another tool as a sequence change', () => {
  const payload = foldPayload();
  const recorded = core.recordFoldStudio(core.emptyStore(), payload);
  const matching = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'fold-studio': {
        available: true,
        checkable: true,
        provider: 'rcsb',
        providerLabel: 'RCSB PDB · Ejemplo local',
        mode: 'ejemplo',
        input: '1BRS · Ensamblaje 1',
        inputId: '1BRS',
        sequence: payload.report.structure.sequence,
        pdbText: payload.pdbText,
        experimental: true,
      },
    },
  });
  assert.equal(matching.records[0].status, 'match');

  const unchecked = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'fold-studio': {
        available: true,
        checkable: false,
        input: '1BRS',
        mode: 'ejemplo',
        reason: 'Hace falta red.',
      },
    },
  });
  assert.equal(unchecked.records[0].status, 'unchecked');

  const simRun = core.recordSimulation(recorded.store, simPayload({ recordedAt: '2026-12-29T11:00:00.000Z' }));
  const diff = core.diffRuns(simRun.store, recorded.record.id, simRun.record.id);
  assert.equal(diff.text.includes('La secuencia o las coordenadas de entrada cambiaron.'), false);
});

test('Fold Studio does not mark an unchanged ESMFold record as changed when lastJobInput is empty', () => {
  const pdbText = foldPdb();
  const report = foldCore.analyzeStructure({
    pdbText,
    meta: { source: 'esmfold', sourceLabel: 'ESMFold', id: 'secuencia' },
    plddt: false,
  });
  const sequence = report.structure.sequence;
  const recorded = core.recordFoldStudio(core.emptyStore(), {
    project: 'repressilator',
    provider: 'esmfold',
    providerLabel: 'ESMFold',
    mode: 'auto',
    input: sequence,
    inputId: 'secuencia',
    sequence,
    report,
    pdbText,
    recordedAt: '2026-12-29T10:00:00.000Z',
  });
  const incomplete = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'fold-studio': {
        available: true,
        checkable: true,
        input: sequence,
        mode: 'auto',
        sequence,
        pdbText: '',
        provider: '',
        providerLabel: '',
        experimental: false,
        modelVersion: '',
        inputId: sequence,
        lastJobInput: '',
      },
    },
  });
  assert.notEqual(incomplete.records[0].status, 'changed');
  assert.equal(incomplete.records[0].status, 'unchecked');
  assert.equal(incomplete.records[0].changeKind, '');

  const changedSequence = `${sequence.slice(0, -1)}A` === sequence ? `${sequence.slice(0, -1)}G` : `${sequence.slice(0, -1)}A`;
  const sequenceChanged = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'fold-studio': {
        available: true,
        checkable: false,
        input: changedSequence,
        mode: 'auto',
        sequence: changedSequence,
        lastJobInput: '',
      },
    },
  });
  assert.equal(sequenceChanged.records[0].status, 'changed');
});

test('Systems Foundry check detects a changed capacity without rerunning', async () => {
  const run = await foundryRun();
  const recorded = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(run), run });
  const matching = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'systems-foundry': {
        available: true,
        program: run.program,
        policy: run.policy,
        engine: run.engine,
      },
    },
  });
  assert.equal(matching.records[0].status, 'match');
  const changedProgram = foundryProgram({
    nodes: [{ id: 'capacity', op: 'scalar', params: { value: 1.5, kind: 'factor', unit: '1' } }],
  });
  const changed = core.checkAgainstCurrent(recorded.store, {
    project: 'repressilator',
    tools: {
      'systems-foundry': {
        available: true,
        program: changedProgram,
        policy: run.policy,
        engine: run.engine,
      },
    },
  });
  assert.equal(changed.records[0].status, 'changed');
  assert.equal(changed.records[0].changeKind, 'own');
});

test('dependent simulation inherits a CellForge change through the declared reference', () => {
  const model = cellforge.demo();
  const snapshot = { model, config: cellforge.config(model), data: [] };
  const cell = core.recordCellForge(core.emptyStore(), {
    project: 'repressilator',
    snapshot,
    fingerprint: 'cafef00d',
    result: { base: { status: 'optimal', objective: 1.2, fluxes: { BIOMASS: 1.2 } } },
    recordedAt: '2026-12-29T10:00:00.000Z',
  });
  const fingerprint = cell.record.parameters.cellforgeFingerprint;
  const simRun = core.recordSimulation(cell.store, simPayload({
    recordedAt: '2026-12-29T11:00:00.000Z',
    cellforgeReference: { model: model.name, fingerprint, objective: snapshot.config.objective },
  }));
  const current = {
    project: 'repressilator',
    tools: {
      cellforge: { available: true, snapshot: { ...snapshot, config: { ...snapshot.config, capacityScale: 1.5 } } },
      'simulation-studio': {
        available: true,
        source: 'ejemplo',
        model: { ...sim.defaults },
        config: sim.config(),
        cellforgeReference: { model: model.name, fingerprint, objective: snapshot.config.objective },
      },
    },
  };
  const result = core.checkAgainstCurrent(simRun.store, current);
  const simRow = result.records.find((row) => row.tool === 'simulation-studio');
  const cellRow = result.records.find((row) => row.tool === 'cellforge');
  assert.equal(cellRow.status, 'changed');
  assert.equal(simRow.status, 'changed');
  assert.equal(simRow.changeKind, 'inherited');
  assert.equal(simRow.inherited.length, 1);
  assert.match(simRow.inherited[0].chain, /Simulation Studio/);
  assert.match(simRow.inherited[0].chain, /CellForge/);
});

test('missing, ambiguous and corrupt references stay separate warnings', () => {
  const model = cellforge.demo();
  const snapshot = { model, config: cellforge.config(model), data: [] };
  const first = core.recordCellForge(core.emptyStore(), {
    project: 'repressilator',
    snapshot,
    fingerprint: 'dup-fingerprint',
    result: { base: { status: 'optimal', objective: 1.2, fluxes: { BIOMASS: 1.2 } } },
    recordedAt: '2026-12-29T10:00:00.000Z',
  });
  const second = core.recordCellForge(first.store, {
    project: 'repressilator',
    snapshot: { ...snapshot, config: { ...snapshot.config, capacityScale: 0.8 } },
    fingerprint: 'dup-fingerprint',
    result: { base: { status: 'optimal', objective: 0.9, fluxes: { BIOMASS: 0.9 } } },
    recordedAt: '2026-12-29T10:05:00.000Z',
  });
  const fingerprint = first.record.parameters.cellforgeFingerprint;
  assert.equal(fingerprint, second.record.parameters.cellforgeFingerprint);
  const ambiguousSim = core.recordSimulation(second.store, simPayload({
    recordedAt: '2026-12-29T11:00:00.000Z',
    cellforgeReference: { model: model.name, fingerprint, objective: snapshot.config.objective },
  }));
  const missingSim = core.recordSimulation(ambiguousSim.store, simPayload({
    recordedAt: '2026-12-29T11:05:00.000Z',
    source: 'otro',
    cellforgeReference: { model: 'ausente', fingerprint: 'no-such', objective: 'x' },
  }));
  const current = {
    project: 'repressilator',
    tools: {
      cellforge: { available: true, snapshot },
      'simulation-studio': {
        available: true,
        source: 'ejemplo',
        model: { ...sim.defaults },
        config: sim.config(),
        cellforgeReference: { model: model.name, fingerprint, objective: snapshot.config.objective },
      },
    },
  };
  const result = core.checkAgainstCurrent(missingSim.store, current);
  const ambiguous = result.records.find((row) => row.recordedAt === '2026-12-29T11:00:00.000Z');
  const missing = result.records.find((row) => row.recordedAt === '2026-12-29T11:05:00.000Z');
  assert.equal(ambiguous.warnings.some((text) => text.includes('ambigua')), true);
  assert.equal(missing.warnings.some((text) => text.includes('no está entre los registros guardados')), true);

  const broken = core.cloneStore ? null : missingSim.store;
  const tampered = {
    ...missingSim.store,
    records: missingSim.store.records.map((record) => (
      record.id === first.record.id ? { ...record, digest: '0'.repeat(64) } : record
    )),
  };
  const integrity = core.checkAgainstCurrent(tampered, current);
  const cellRow = integrity.records.find((row) => row.id === first.record.id);
  assert.equal(cellRow.warnings.some((text) => text.includes('Integridad')), true);
  void broken;
});

test('project mismatch and sin-proyecto produce warnings', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload({ project: 'sin-proyecto' }));
  const result = core.checkAgainstCurrent(recorded.store, { ...currentFromSim(), project: 'sin-proyecto' });
  assert.equal(result.warnings.some((text) => text.includes('sin-proyecto')), true);
  assert.equal(result.records[0].warnings.some((text) => text.includes('sin-proyecto')), true);
  const other = core.recordSimulation(core.emptyStore(), simPayload({ project: 'alpha' }));
  const crossed = core.checkAgainstCurrent(other.store, { ...currentFromSim(), project: 'beta' });
  assert.equal(crossed.records[0].warnings.some((text) => text.includes('alpha') && text.includes('beta')), true);
});

test('checkAgainstCurrent does not mutate the store or storage', () => {
  const storage = memoryStorage();
  const saved = core.persistSimulation(storage, simPayload());
  const before = JSON.stringify(saved.store);
  const dump = storage.dump();
  core.checkAgainstCurrent(saved.store, currentFromSim());
  assert.equal(JSON.stringify(saved.store), before);
  assert.deepEqual(storage.dump(), dump);
  assert.equal(core.VERSION, 1);
  assert.equal(core.STORAGE_KEY, 'synbio-result-memory');
});

test('stale check token changes when the open tool state changes', () => {
  const recorded = core.recordSimulation(core.emptyStore(), simPayload());
  const current = currentFromSim();
  const check = core.checkAgainstCurrent(recorded.store, current);
  assert.equal(core.checkIsStale(check, current), false);
  const later = currentFromSim({ model: { ...sim.defaults, k_txn: 9 } });
  assert.equal(core.checkIsStale(check, later), true);
});

test('history slider follows the end, keeps a deliberate earlier time and labels one record', () => {
  assert.equal(core.visibleRecordLabel(1), '1 registro visible');
  assert.equal(core.visibleRecordLabel(2), '2 registros visibles');
  const first = { recordedAt: '2026-12-29T10:00:00.000Z' };
  const second = { recordedAt: '2026-12-29T11:00:00.000Z' };
  const initial = core.resolveHistoryUntil([first], { followEnd: true, until: '' });
  assert.equal(initial.until, first.recordedAt);
  assert.equal(initial.index, 0);
  const followed = core.resolveHistoryUntil([first, second], { followEnd: true, until: first.recordedAt });
  assert.equal(followed.until, second.recordedAt);
  assert.equal(followed.index, 1);
  const held = core.resolveHistoryUntil([first, second], { followEnd: false, until: first.recordedAt });
  assert.equal(held.until, first.recordedAt);
  assert.equal(held.followEnd, false);
  const capped = core.resolveHistoryUntil([second], { followEnd: false, until: first.recordedAt });
  assert.equal(capped.until, second.recordedAt);
  assert.match(capped.warning, /Historia hasta/);
});

test('cap eviction keeps the slider at the end when the user was viewing the latest records', () => {
  let store = core.emptyStore();
  for (let i = 0; i < core.RECORD_CAP; i++) {
    store = core.recordSimulation(store, simPayload({
      recordedAt: `2026-12-29T10:${String(i).padStart(2, '0')}:00.000Z`,
      source: `run-${i}`,
      model: { ...sim.defaults, k_txn: sim.defaults.k_txn + i },
    })).store;
  }
  const before = core.resolveHistoryUntil(store.records, { followEnd: true, until: store.records[store.records.length - 1].recordedAt });
  const added = core.recordSimulation(store, simPayload({
    recordedAt: '2026-12-29T18:00:00.000Z',
    source: 'nuevo',
    model: { ...sim.defaults, k_tln: 3 },
  }));
  assert.equal(added.dropped, 1);
  const after = core.resolveHistoryUntil(added.store.records, { followEnd: true, until: before.until });
  assert.equal(after.until, '2026-12-29T18:00:00.000Z');
  assert.equal(after.followEnd, true);
  const visible = added.store.records.filter((record) => record.recordedAt <= after.until);
  assert.equal(visible.length, core.RECORD_CAP);
  assert.equal(visible.some((record) => record.recordedAt === '2026-12-29T18:00:00.000Z'), true);
});

test('recordFinishedSystemsFoundry prefers snapshot.status and rejects contradictory states', async () => {
  const storage = memoryStorage();
  const run = await foundryRun();
  const contradicted = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { status: 'failed' }), run);
  assert.equal(contradicted.saved, false);
  assert.match(contradicted.error, /no coinciden/);
  const snapshotWins = core.recordFinishedSystemsFoundry(storage, foundryPayload(run, { status: 'completed' }), {
    ...run,
    status: '',
  });
  assert.equal(snapshotWins.saved, true);
});

test('a completed Systems Foundry result without values is not stored', () => {
  const storage = memoryStorage();
  const program = foundryProgram();
  const saved = core.recordFinishedSystemsFoundry(storage, {
    project: 'alpha',
    kind: 'run',
    program,
    status: 'completed',
  }, { status: 'completed', program });
  assert.equal(saved.saved, false);
  assert.equal(storage.getItem(core.STORAGE_KEY), null);
});

test('new Systems Foundry output fingerprints cover omitted scalars without storing them', async () => {
  const nodesA = [];
  const nodesB = [];
  const requirements = [];
  for (let i = 0; i < 16; i++) {
    const id = `s${i}`;
    nodesA.push({ id, op: 'scalar', params: { value: i + 1, kind: 'factor', unit: '1' } });
    nodesB.push({ id, op: 'scalar', params: { value: i === 15 ? 99 : i + 1, kind: 'factor', unit: '1' } });
    requirements.push({ id: `r${i}`, node: id, port: 'value', min: 0, unit: '1' });
  }
  const runA = await foundryRun(foundryProgram({ name: 'Omitidos A', nodes: nodesA, requirements }));
  const runB = await foundryRun(foundryProgram({ name: 'Omitidos A', nodes: nodesB, requirements }));
  const first = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(runA), run: runA });
  const second = core.recordSystemsFoundry(core.emptyStore(), { ...foundryPayload(runB), run: runB });
  assert.equal(first.record.metrics.values.length, 12);
  assert.equal(first.record.metrics.valuesOmitted, 4);
  assert.equal(JSON.stringify(first.record).includes('"allValues"'), false);
  assert.notEqual(first.record.outputFingerprint, second.record.outputFingerprint);

  const legacy = core.createRecord({
    ...core.systemsFoundryInput({ ...foundryPayload(runA), run: runA }),
    outputFingerprint: core.fingerprint({ metrics: first.record.metrics }),
    recordedAt: '2026-12-28T10:00:00.000Z',
  });
  const storage = memoryStorage();
  storage.setItem(core.STORAGE_KEY, JSON.stringify({
    schema: core.SCHEMA,
    schemaVersion: 1,
    records: [legacy],
    evidence: [],
  }));
  const loaded = core.load(storage);
  assert.equal(loaded.corrupt, false);
  assert.equal(loaded.store.records[0].id, legacy.id);
});

test('workbench check UI stays escaped, Spanish and read-only', () => {
  const workbench = fs.readFileSync(path.join(__dirname, '../src/panels/result-memory-workbench.js'), 'utf8');
  assert.equal(workbench.includes('Comprobar con lo abierto ahora'), true);
  assert.equal(workbench.includes('checkAgainstCurrent'), true);
  assert.equal(workbench.includes('visibleRecordLabel'), true);
  assert.equal(workbench.includes('resolveHistoryUntil'), true);
  const checkStart = workbench.indexOf('function checkView');
  const checkEnd = workbench.indexOf('function detailView');
  const checkSource = workbench.slice(checkStart, checkEnd);
  assert.equal(checkSource.includes('esc('), true);
  assert.equal(checkSource.includes('persistSimulation'), false);
  assert.equal(checkSource.includes('localStorage.setItem'), false);
});
