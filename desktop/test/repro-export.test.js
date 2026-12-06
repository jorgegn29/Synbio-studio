const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/panels/repro-lockfile-core.js');
const sbol = require('../src/panels/sbol-export.js');
const diag = require('../src/panels/bio-diagnostics-engine.js');

function design() {
  return {
    design: {
      name: 'demo',
      parts: [
        { id: 'pTet', role: 'promoter', sequence: 'TTTACA' },
        { id: 'gfp', role: 'cds', sequence: 'ATGCGT' },
      ],
    },
    hostCircuit: '1',
    databaseClient: '1',
    databaseCatalog: '1',
    simulation: {
      algorithm: 'gillespie',
      seed: 7,
      simEngine: '1',
      stochasticEngine: '1',
      parameters: { k_txn: 0.5, k_tln: 0.2 },
    },
    sequences: [
      { id: 'pTet', sequence: 'TTTACA' },
      { id: 'gfp', sequence: 'ATGCGT' },
    ],
    records: [{ element: 'gfp', accession: 'P42212', version: '3', source: 'uniprot' }],
  };
}

function changed() {
  const next = design();
  next.design = {
    name: 'demo',
    parts: [
      { id: 'pTet', role: 'promoter', sequence: 'TTTACA' },
      { id: 'gfp', role: 'cds', sequence: 'AAAAAA' },
    ],
  };
  next.sequences = [
    { id: 'pTet', sequence: 'TTTACA' },
    { id: 'gfp', sequence: 'AAAAAA' },
  ];
  next.simulation = { ...next.simulation, seed: null, parameters: { k_txn: 0.8, k_tln: 0.2 } };
  return next;
}

const sbolOpts = {
  namespace: 'https://synbio.studio/demo/',
  name: 'demo',
  version: '1',
  components: [
    { displayId: 'gfp', name: 'gfp', type: 'dna', role: 'cds', sequence: 'ATGCGT' },
  ],
};

test('the lock diff names the part, the parameter, and the seed', () => {
  const lock = core.createLock(design());
  const diff = core.diffLock(lock, changed());
  assert.equal(diff.changed, true);
  assert.ok(diff.lines.some((line) => line.section === 'part' && line.element === 'gfp' && /sequence differs/.test(line.text)));
  assert.ok(diff.lines.some((line) => line.section === 'parameter' && line.element === 'k_txn' && /0\.5 -> 0\.8/.test(line.text)));
  assert.ok(diff.lines.some((line) => line.section === 'input' && line.element === 'seed' && /7 -> none/.test(line.text)));
  assert.deepEqual(core.diffLock(lock, design()).lines, []);
});

test('E-REPRO withholds SBOL and GenBank, and W-REPRO keeps the file with the diff', () => {
  const lock = core.createLock(design());
  const blocked = sbol.exportReviewed('sbol', {
    ...sbolOpts,
    lock,
    current: { ...changed(), simulation: { ...changed().simulation, simEngine: '9' } },
  });
  assert.equal(blocked.review.proceed, false);
  assert.equal(blocked.review.status, 'blocked');
  assert.match(blocked.content, /withheld this sbol export/);
  assert.match(blocked.content, /E-REPRO/);
  assert.equal(blocked.content.includes('<sbol:Component'), false);

  const warned = sbol.exportReviewed('sbol', { ...sbolOpts, lock, current: changed() });
  assert.equal(warned.review.proceed, true);
  assert.match(warned.content, /<!-- synbio.lock /);
  assert.match(warned.content, /Part gfp: sequence differs from the lock/);
  assert.match(warned.content, /Parameter k_txn: 0\.5 -> 0\.8/);
  assert.equal(warned.content.includes('<sbol:Component'), true);
  assert.equal(sbol.validateSBOL(warned.content).valid, true);

  const genbank = sbol.exportReviewed('genbank', {
    name: 'demo',
    sequence: 'AAAAAA',
    features: [{ type: 'CDS', start: 1, end: 6, name: 'gfp' }],
    lock,
    current: changed(),
  });
  assert.match(genbank.content, /^LOCUS/);
  assert.match(genbank.content, /COMMENT     Part gfp: sequence differs from the lock/);
  assert.match(genbank.content, /FEATURES/);

  const open = sbol.exportReviewed('sbol', sbolOpts);
  assert.equal(open.review.status, 'unlocked');
  assert.equal(open.content.includes('synbio.lock'), false);
  assert.equal(open.content.startsWith('<?xml'), true);
});

test('diagnostics show the same diff when the editor carries a lock', () => {
  const lock = core.createLock({
    design: { name: 'demo' },
    hostCircuit: '1',
    databaseClient: '1',
    databaseCatalog: '1',
    simulation: {
      algorithm: 'gillespie',
      seed: 7,
      simEngine: '1',
      stochasticEngine: '1',
      parameters: { k_txn: 0.5 },
    },
    sequences: [{ id: 'gfp', sequence: 'ATGCGT' }],
    records: [{ element: 'gfp', accession: 'P42212', version: '3', source: 'uniprot' }],
  });
  const source = [
    'sequence gfp AAAAAA',
    'parameter k_txn 0.8',
    'simulate gillespie seed none',
    'synbio.lock',
    JSON.stringify(lock),
  ].join('\n');
  const markers = diag.runDiagnostics(source);
  const diff = markers.find((item) => item.code === 'REPRO-DIFF');
  assert.ok(diff);
  assert.equal(diff.severity, 'info');
  assert.match(diff.message, /Part gfp: sequence differs from the lock/);
  assert.match(diff.message, /Parameter k_txn: 0\.5 -> 0\.8/);
  assert.match(diff.message, /Input seed: 7 -> none/);
  assert.ok(markers.some((item) => item.code === 'W-REPRO' && /no fixed seed/.test(item.message)));
});
