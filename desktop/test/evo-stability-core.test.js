const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/panels/evo-stability-core.js');

const TERM = 'GCGCGCTACTAGAGCGCGCTACTA';

function kmers(sequence, k) {
  const found = new Set();
  for (let i = 0; i + k <= sequence.length; i++) found.add(sequence.slice(i, i + k));
  return found;
}

function filler(length, avoid) {
  const banned = new Set(avoid);
  const bases = ['A', 'C', 'G', 'T'];
  let seq = '';
  let state = 0xA5A5A5A5;
  let guard = 0;
  while (seq.length < length) {
    guard += 1;
    if (guard > length * 80) throw new Error('filler did not converge');
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const base = bases[state >>> 30];
    const next = seq + base;
    if (/([ACGT])\1{5}$/.test(next)) continue;
    if (next.length >= 12 && banned.has(next.slice(-12))) continue;
    if (next.length >= 12) banned.add(next.slice(-12));
    seq = next;
  }
  return seq;
}

function distinctTerminator(term, avoid) {
  const bases = ['A', 'C', 'G', 'T'];
  const screen = require('../src/panels/assembly-screening-core.js');
  for (let n = 1; n < 8000; n++) {
    let seq = '';
    let state = (n * 997) >>> 0;
    for (let i = 0; i < term.length; i++) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      seq += bases[(state >>> 16) & 3];
    }
    if (/([ACGT])\1{5}/.test(seq)) continue;
    if (screen.sharedStretch(term, seq, 12)) continue;
    const seen = new Set(avoid);
    let ok = true;
    for (let i = 0; i + 12 <= seq.length; i++) {
      const mer = seq.slice(i, i + 12);
      if (seen.has(mer)) ok = false;
      seen.add(mer);
    }
    if (ok) return seq;
  }
  throw new Error('no distinct terminator');
}

function pair(second, extra) {
  const space = filler(1400, kmers(TERM, 12));
  const sequence = TERM + space + second;
  const input = {
    sequence,
    burden: { score: 16 },
    copyNumber: 15,
    parts: [
      { id: 'TT1', role: 'terminator', tu: 'TU1', start: 1, sequence: TERM },
      { id: 'TT2', role: 'terminator', tu: 'TU2', start: 1 + TERM.length + space.length, sequence: second },
    ],
  };
  return Object.assign(input, extra || {});
}

function overlaps(edit, spans) {
  return spans.some((span) => edit.start <= span.end && edit.end >= span.start);
}

test('identical terminators 1.4 kb apart dominate the mutation offer and shorten the half-life', () => {
  const space = filler(1400, kmers(TERM, 12));
  assert.equal(space.length, 1400);
  const other = distinctTerminator(TERM, kmers(TERM + space, 12));
  const identical = core.evaluate(pair(TERM));
  const distinct = core.evaluate(pair(other));
  const warnings = identical.diagnostics.filter((item) => item.code === 'W-EVO');
  assert.ok(warnings.length >= 1);
  const dominant = warnings[0];
  assert.match(dominant.message, /24 bp direct repeat between terminators of TU1 and TU2/);
  const pct = Number(dominant.message.match(/concentrates (\d+)%/)[1]);
  assert.ok(pct >= 50);
  assert.equal(identical.hotspots[0].share, Math.max(...identical.hotspots.map((hot) => hot.share)));
  assert.ok(identical.halfLife < distinct.halfLife);
  assert.equal(identical.selection.source, 'multiscale');
});

test('high burden and high copy shorten the half-life monotonically', () => {
  const base = pair(TERM);
  const copies = [5, 15, 30, 100, 500];
  const byCopy = copies.map((copyNumber) => core.evaluate({ ...base, copyNumber, burden: { score: 40 } }).halfLife);
  for (let i = 1; i < byCopy.length; i++) assert.ok(byCopy[i] <= byCopy[i - 1]);
  assert.ok(byCopy[0] > byCopy[byCopy.length - 1]);
  const scores = [8, 16, 32, 64];
  const byScore = scores.map((score) => core.evaluate({ ...base, copyNumber: 100, burden: { score } }).halfLife);
  for (let i = 1; i < byScore.length; i++) assert.ok(byScore[i] <= byScore[i - 1]);
  assert.ok(byScore[0] > byScore[byScore.length - 1]);
});

test('a protocol longer than the half-life is E-EVO until a checkpoint is inserted', () => {
  const heavy = pair(TERM, { burden: { score: 80 }, copyNumber: 500 });
  const open = core.evaluate(heavy);
  assert.ok(open.halfLife >= 1);
  const total = open.halfLife + Math.max(1, Math.floor((open.halfLife - 1) / 2));
  const over = core.evaluate({ ...heavy, protocol_link: { generations: total } });
  const error = over.diagnostics.find((item) => item.code === 'E-EVO');
  assert.ok(error);
  assert.match(error.message, new RegExp(`E-EVO: your flow consumes ~${total} generations; population falls to 50% functional in ~${over.halfLife}`));
  assert.ok(over.checkpointPlan.length >= 1);
  const cleared = core.evaluate(core.apply({ ...heavy, protocol_link: { generations: total } }, { checkpoints: over.checkpointPlan }));
  assert.equal(cleared.diagnostics.some((item) => item.code === 'E-EVO'), false);
  assert.equal(cleared.halfLife, over.halfLife);
});

test('the functional curve is reproducible and stable when inputs are reordered', () => {
  const design = pair(TERM, {
    checkpoints: [12, 4],
    interactions: [{ id: 'a' }, { id: 'b' }],
    protocol_link: {
      steps: [
        { step: 'Preparar overnight de los clones seleccionados.', duration_min: 15, instrument: 'Shaker incubator' },
        { step: 'Diluir 1:100 a OD inicial.', duration_min: 20, instrument: 'Opentrons OT-2' },
        { step: 'Escalar a biorreactor de producción.', duration_min: 45, instrument: 'Bioreactor' },
      ],
    },
  });
  const first = core.evaluate(design);
  const second = core.evaluate(design);
  assert.deepEqual(first.curve, second.curve);
  const shuffled = core.evaluate({
    ...design,
    parts: design.parts.slice().reverse(),
    checkpoints: design.checkpoints.slice().reverse(),
    interactions: design.interactions.slice().reverse(),
    protocol_link: { steps: design.protocol_link.steps.slice().reverse() },
  });
  assert.deepEqual(first.curve, shuffled.curve);
  assert.equal(first.halfLife, shuffled.halfLife);
  assert.equal(first.versionToken, shuffled.versionToken);
  const account = core.protocolGenerations(design);
  assert.ok(account.preculture > 0);
  assert.ok(account.passages > 0);
  assert.ok(account.scaleup > 0);
});

test('the repair diff skips fixed bases and raises the half-life', () => {
  const fixed = [{ start: 1, end: TERM.length }];
  const design = pair(TERM, {
    inducible: true,
    locks: { copy: true },
    fixed,
  });
  const before = core.evaluate(design);
  assert.equal(before.repair.kind, 'diversify-repeat');
  assert.ok(before.repair.edits.length > 0);
  before.repair.edits.forEach((edit) => assert.equal(overlaps(edit, fixed), false));
  const applied = core.apply(design, before.repair);
  fixed.forEach((span) => {
    assert.equal(applied.sequence.slice(span.start - 1, span.end), design.sequence.slice(span.start - 1, span.end));
  });
  const after = core.evaluate(applied);
  assert.ok(after.halfLife > before.halfLife);

  const coding = 'AAAAAAAAA';
  const cds = {
    sequence: coding,
    copyNumber: 20,
    burden: { score: 20 },
    inducible: true,
    locks: { copy: true },
    fixed: [{ start: 1, end: 3 }],
    parts: [{ id: 'cds1', role: 'cds', type: 'CDS', tu: 'TU1', start: 1, sequence: coding, frame: 0 }],
  };
  const broken = core.evaluate(cds);
  assert.equal(broken.repair.kind, 'synonymous-homopolymer');
  broken.repair.edits.forEach((edit) => assert.equal(overlaps(edit, cds.fixed), false));
  const translated = core.apply(cds, broken.repair);
  assert.equal(/A{6,}/.test(translated.sequence), false);
  assert.notEqual(translated.sequence, coding);
  const code = { AAA: 'K', AAG: 'K' };
  const aa = (seq) => seq.match(/.{3}/g).map((codon) => code[codon]).join('');
  assert.equal(aa(translated.sequence), aa(coding));
  assert.ok(core.evaluate(translated).halfLife > broken.halfLife);
});

test('outline burden, catalog burden, and the protocol words add up on the same scale', () => {
  assert.equal(core.outlineScore({
    parts: [
      { role: 'cds', tu: 'TU1' },
      { role: 'gene', tu: 'TU1' },
      { role: 'reporter', tu: 'TU2' },
    ],
    interactions: [{}],
    bsl: 2,
  }, 5000), 66);
  const computed = core.evaluate({
    sequence: 'ATGAAAGGG',
    copyNumber: 5,
    bsl: 2,
    interactions: [{}],
    parts: [
      { id: 'a', role: 'cds', tu: 'TU1', start: 1, sequence: 'ATG' },
      { id: 'b', role: 'gene', tu: 'TU1', start: 4, sequence: 'AAA' },
      { id: 'c', role: 'reporter', tu: 'TU2', start: 7, sequence: 'GGG' },
    ],
  });
  assert.equal(computed.burden.source, 'bio-outline');
  assert.equal(computed.burden.score, 58);
  const loaded = core.evaluate({
    sequence: 'ATGCATGCATGCATGCATGC',
    burden: { score: 10 },
    copyNumber: 5,
    parts: [{ id: 'ori', type: 'Origin', role: 'origin', strength: '★★★★★', len: 700, start: 1, sequence: 'ATGCATGCAT' }],
  });
  assert.equal(loaded.burden.level, 'high');
  assert.equal(loaded.burden.factor, 4);
});

test('diagnostics, the DBTL trailer, and the lock signature carry the budget', () => {
  const built = pair(TERM, { burden: { score: 80 }, copyNumber: 500 });
  const preview = core.evaluate(built);
  const total = preview.halfLife + 8;
  const source = [
    'evo {',
    '  copy: 500',
    '  burden: 80',
    `  generations: ${total}`,
    `  sequence: ${built.sequence}`,
    `  part TT1 terminator TU1 1 ${TERM}`,
    `  part TT2 terminator TU2 ${1 + TERM.length + 1400} ${TERM}`,
    '}',
  ].join('\n');
  const result = core.evaluateSource(source);
  assert.match(result.versionToken, /^evo-budget@1:[0-9a-f]{8}$/);
  assert.ok(result.diagnostics.some((item) => item.code === 'W-EVO' && /TU1/.test(item.message) && /TU2/.test(item.message)));
  assert.ok(result.diagnostics.some((item) => item.code === 'E-EVO'));

  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(source).filter((item) => item.source === 'EvoStability');
  assert.ok(markers.some((item) => item.code === 'W-EVO' && /direct repeat between terminators of TU1 and TU2/.test(item.message)));
  assert.ok(markers.some((item) => item.code === 'E-EVO'));
  assert.ok(markers.every((item) => item.source === 'EvoStability'));

  const dbtl = require('../src/panels/dbtl-git-core.js');
  const message = dbtl.buildCommitMessage({ phase: 'design', context: { circuit: 'demo', evoBudget: result.versionToken } });
  assert.ok(message.trailers.includes(`DBTL-EvoBudget: ${result.versionToken}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).evoBudget, result.versionToken);
  const patch = dbtl.buildManifestPatch({ phase: 'design', evoBudget: result.versionToken });
  assert.equal(patch.dbtl.evo_budget, result.versionToken);
  const kept = dbtl.buildManifestPatch({ phase: 'design', previous: patch.dbtl });
  assert.equal(kept.dbtl.evo_budget, result.versionToken);

  const repro = require('../src/panels/repro-lockfile-core.js');
  const left = repro.createLock({ design: 'evo-demo', evoBudget: result });
  const right = repro.createLock({
    design: 'evo-demo',
    evoBudget: {
      ...result,
      hotspots: result.hotspots.slice().reverse(),
      protocol: { ...result.protocol, checkpoints: result.protocol.checkpoints.slice().reverse() },
    },
  });
  assert.equal(left.signature, right.signature);
  assert.equal(left.payload.evoBudget, result.versionToken);
  const other = repro.createLock({ design: 'evo-demo', evoBudget: 'evo-budget@1:00000000' });
  assert.notEqual(left.signature, other.signature);
  const drift = repro.check(left, { design: 'evo-demo', evoBudget: other.payload.evoBudget });
  assert.ok(drift.diagnostics.some((item) => item.code === 'W-REPRO' && /Evolutionary budget changed/.test(item.message)));
  const diff = repro.diffLock(left, { design: 'evo-demo', evoBudget: other.payload.evoBudget });
  assert.match(diff.text, /Evolutionary budget:/);
  const env = repro.environmentFromSource(`evo_budget ${result.versionToken}\nsynbio.lock\n`);
  assert.equal(env.evoBudget, result.versionToken);
});
