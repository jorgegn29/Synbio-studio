const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const prng = require('../src/panels/seeded-prng.js');
const core = require('../src/panels/repro-lockfile-core.js');
const worker = require('../src/panels/stochastic-worker.js');

function draw(seed, count) {
  const next = prng.mulberry32(seed);
  const out = [];
  for (let i = 0; i < count; i++) out.push(next());
  return out;
}

function snapshot(overrides = {}) {
  return {
    design: { name: 'demo', part: 'gfp' },
    hostCircuit: '1',
    databaseClient: '1',
    databaseCatalog: '1',
    simulation: {
      algorithm: 'gillespie',
      seed: 7,
      simEngine: '1',
      stochasticEngine: '1',
      parameters: { k_txn: 0.5, k_tln: 0.2, d_mRNA: 0.1, d_protein: 0.01 },
      line: 4,
      seedLine: 4,
    },
    records: [{ element: 'gfp', accession: 'P42212', version: '3', source: 'uniprot', line: 2 }],
    sequences: [{ id: 'gfp', sequence: 'ATGCGT', line: 1 }],
    ...overrides,
  };
}

function gillespie(seed, replicaOffset = 0) {
  return worker.simulateGillespie({
    model: { k_txn: 0.8, k_tln: 0.3, d_mRNA: 0.15, d_protein: 0.02, molToNM: 1 },
    tMax: 24,
    maxEvents: 20000,
    nReplicas: 1,
    outputInterval: 1,
    seed,
    replicaOffset,
  });
}

test('mulberry32 repeats a seed and stays inside the unit interval', () => {
  const first = draw(1, 8);
  assert.deepEqual(first, draw(1, 8));
  assert.notDeepEqual(first, draw(2, 8));
  for (const value of first) {
    assert.equal(value >= 0 && value < 1, true);
  }
  assert.equal(prng.mix(5, 1), prng.mix(5, 1));
  assert.notEqual(prng.mix(5, 1), prng.mix(5, 2));
});

test('the same SSA seed repeats a trajectory and a different seed does not', () => {
  const first = gillespie(42);
  const second = gillespie(42);
  const other = gillespie(99);
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, other);
  assert.ok(first[0].length > 4);
  assert.equal(Number.isInteger(first[0][1].mRNA), true);
  assert.equal(Number.isInteger(first[0][1].protein), true);
  assert.deepEqual(gillespie(42), first);
  assert.notDeepEqual(gillespie(42, 0), gillespie(42, 1));
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'stochastic-worker.js'), 'utf8');
  assert.equal(source.includes('Math.random'), false);
});

test('sha256 matches the platform digest', () => {
  for (const text of ['', 'synbio', 'ATGC']) {
    assert.equal(core.sha256(text), crypto.createHash('sha256').update(text).digest('hex'));
  }
});

test('the build signature is stable when keys and record order change', () => {
  const left = core.createLock({
    design: { b: 1, a: { z: 2, y: [3, 1] } },
    hostCircuit: '1',
    databaseClient: '1',
    databaseCatalog: '1',
    simulation: {
      algorithm: 'gillespie',
      seed: 4,
      simEngine: '1',
      stochasticEngine: '1',
      parameters: { k_tln: 2, k_txn: 1 },
    },
    records: [
      { element: 'b', accession: 'NM_000002.1', version: '1', source: 'ncbi' },
      { element: 'a', accession: 'P42212', version: '2', source: 'uniprot', sequence: 'AT GC' },
    ],
    sequences: [{ id: 'gfp', sequence: 'ATGC' }, { id: 'rfp', sequence: 'GGGG' }],
  });
  const right = core.createLock({
    sequences: [{ sequence: 'gggg', id: 'rfp' }, { sequence: 'ATGC', id: 'gfp' }],
    records: [
      { source: 'uniprot', sequence: 'atgc', version: '2', accession: 'P42212', element: 'a' },
      { source: 'ncbi', version: '1', accession: 'NM_000002.1', element: 'b' },
    ],
    simulation: {
      parameters: { k_txn: 1, k_tln: 2 },
      stochasticEngine: '1',
      simEngine: '1',
      seed: 4,
      algorithm: 'gillespie',
    },
    databaseCatalog: '1',
    databaseClient: '1',
    hostCircuit: '1',
    design: { a: { y: [3, 1], z: 2 }, b: 1 },
  });
  assert.equal(left.signature, right.signature);
  assert.equal(left.signature.length, 64);
  assert.equal(core.serialize(left), core.serialize(right));
  assert.equal(left.payload.records[0].sequenceHash, core.sequenceHash('ATGC'));
});

test('drift is reported per axis', () => {
  const base = snapshot();
  const lock = core.createLock(base);
  assert.deepEqual(core.check(lock, base).diagnostics, []);

  const engine = snapshot({
    simulation: { ...base.simulation, simEngine: '2', line: 8 },
  });
  const engineHit = core.check(lock, engine).diagnostics.find((item) => item.element === 'sim-engine');
  assert.equal(engineHit.code, 'E-REPRO');
  assert.equal(engineHit.severity, 'error');
  assert.equal(engineHit.line, 8);
  assert.match(engineHit.message, /sim-engine@1/);
  assert.match(engineHit.message, /sim-engine@2/);

  const stochastic = snapshot({
    simulation: { ...base.simulation, stochasticEngine: '4' },
  });
  const stochasticHit = core.check(lock, stochastic).diagnostics.find((item) => item.element === 'stochastic-engine');
  assert.equal(stochasticHit.code, 'E-REPRO');
  assert.match(stochasticHit.message, /stochastic-engine@4/);

  const accession = snapshot({
    records: [{ ...base.records[0], version: '9', line: 12 }],
  });
  const accessionHit = core.check(lock, accession).diagnostics.find((item) => /updated/.test(item.message));
  assert.equal(accessionHit.code, 'W-REPRO');
  assert.equal(accessionHit.element, 'gfp');
  assert.equal(accessionHit.line, 12);
  assert.match(accessionHit.message, /P42212/);
  assert.match(accessionHit.message, /version 3/);
  assert.match(accessionHit.message, /version 9/);

  const sequence = snapshot({
    sequences: [{ id: 'gfp', sequence: 'AAAAAA', line: 3 }],
  });
  const sequenceHit = core.check(lock, sequence).diagnostics.find((item) => /locked hash/.test(item.message));
  assert.equal(sequenceHit.code, 'W-REPRO');
  assert.equal(sequenceHit.element, 'gfp');
  assert.equal(sequenceHit.line, 3);

  const unseeded = snapshot({
    simulation: { ...base.simulation, seed: null, seedLine: 5 },
  });
  const seedHit = core.check(lock, unseeded).diagnostics.find((item) => item.element === 'seed');
  assert.equal(seedHit.code, 'W-REPRO');
  assert.equal(seedHit.line, 5);
  assert.match(seedHit.message, /no fixed seed/);

  const ode = snapshot({
    simulation: { ...base.simulation, algorithm: 'ode', seed: null },
  });
  assert.deepEqual(core.check(core.createLock(ode), ode).diagnostics, []);

  const algorithm = snapshot({
    simulation: { ...base.simulation, algorithm: 'tau-leaping', line: 6 },
  });
  const algorithmHit = core.check(lock, algorithm).diagnostics.find((item) => item.element === 'algorithm');
  assert.equal(algorithmHit.code, 'W-REPRO');
  assert.equal(algorithmHit.line, 6);
  assert.match(algorithmHit.message, /gillespie/);
  assert.match(algorithmHit.message, /tau-leaping/);
});

test('module versions are read into the lock', () => {
  const host = require('../src/panels/host-circuit-core.js');
  const sim = require('../src/panels/sim-engine.js');
  const stochastic = require('../src/panels/stochastic-engine.js');
  const databases = require('../src/panels/bio-databases.js');
  const lock = core.createLock({
    design: 'demo',
    simulation: { algorithm: 'ode', parameters: {} },
  });
  assert.equal(lock.payload.hostCircuit, String(host.VERSION));
  assert.equal(lock.payload.simulation.simEngine, String(sim.VERSION));
  assert.equal(lock.payload.simulation.stochasticEngine, String(stochastic.VERSION));
  assert.equal(lock.payload.databases.client, String(databases.VERSION));
  assert.equal(lock.payload.databases.catalog, String(databases.CATALOG_VERSION));
});

test('a synbio.lock block in source reaches the diagnostics runner', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const dbtl = require('../src/panels/dbtl-git-core.js');
  const lock = core.createLock({
    design: { name: 'demo' },
    simulation: { algorithm: 'gillespie', seed: 7, parameters: { k_txn: 0.5 } },
    records: [{ element: 'gfp', accession: 'P42212', version: '3', source: 'uniprot' }],
    sequences: [{ id: 'gfp', sequence: 'ATGCGT' }],
  });
  const source = [
    'sequence gfp ATGGGG',
    'accession gfp P42212 4',
    'simulate gillespie seed none',
    'sim_engine 9',
    'synbio.lock',
    JSON.stringify(lock),
  ].join('\n');
  const markers = diag.runDiagnostics(source).filter((item) => item.code === 'E-REPRO' || item.code === 'W-REPRO');
  assert.ok(markers.some((item) => item.code === 'E-REPRO' && item.startLine === 4 && /sim-engine@9/.test(item.message)));
  assert.ok(markers.some((item) => item.code === 'W-REPRO' && item.startLine === 1 && /locked hash/.test(item.message)));
  assert.ok(markers.some((item) => item.code === 'W-REPRO' && item.startLine === 2 && /updated/.test(item.message)));
  assert.ok(markers.some((item) => item.code === 'W-REPRO' && item.startLine === 3 && /no fixed seed/.test(item.message)));

  const plain = 'circuit demo {\n  promoter: BBa_J23100\n  gene: gfp\n}\n';
  assert.equal(diag.runDiagnostics(plain).some((item) => item.code === 'E-REPRO' || item.code === 'W-REPRO'), false);

  const broken = 'circuit demo {\n  gene: gfp\n}\nsynbio.lock\n{ not json\n';
  const brokenHit = diag.runDiagnostics(broken).find((item) => item.code === 'E-REPRO');
  assert.match(brokenHit.message, /could not be read/);

  const token = core.versionToken(lock);
  const message = dbtl.buildCommitMessage({ phase: 'build', context: { circuit: 'demo', repro: token } });
  assert.ok(message.trailers.includes(`DBTL-Repro: ${token}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).repro, token);
  const patch = dbtl.buildManifestPatch({ phase: 'build', repro: token });
  assert.equal(patch.dbtl.repro_lock, token);
  const kept = dbtl.buildManifestPatch({ phase: 'build', previous: patch.dbtl });
  assert.equal(kept.dbtl.repro_lock, token);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, kept), false);
});
