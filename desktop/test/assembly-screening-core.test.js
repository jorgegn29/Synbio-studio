const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const screen = require('../src/panels/assembly-screening-core.js');
const build = require('../src/panels/synbio-build-engine.js');

function fill(length, seed) {
  const bases = ['A', 'C', 'G'];
  let x = seed >>> 0;
  let out = '';
  while (out.length < length) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out += bases[x % 3];
  }
  return out;
}

function splice(sequence, at, insert) {
  return sequence.slice(0, at) + insert + sequence.slice(at + insert.length);
}

function part(id, role, order, left, sequence, right) {
  return { id, role, order, left, right, sequence };
}

function manifest(ids) {
  return {
    version: 1,
    id: 'lab.capabilities',
    stock: ids.map((id) => ({ id, kind: 'enzyme', quantity: 10, unit: 'µL' })),
  };
}

function richDesign(method, flank) {
  const backbone = splice(splice(fill(180, 3), 12, 'AAGGCCTTGGATCCAA'), 70, 'AAGGCCTTGGATCCAA');
  return {
    method,
    repeatMinBp: 15,
    parts: [
      part('backbone', 'backbone', 0, flank, backbone, flank),
      part('part2', 'insert', 1, flank, fill(48, 9) + 'ACGGTT', flank),
      part('part3', 'insert', 2, flank, fill(36, 11), flank),
    ],
  };
}

function blockedDesign() {
  return {
    method: 'golden_gate',
    repeatMinBp: 40,
    parts: [
      part('backbone', 'backbone', 0, 'AAAA', fill(80, 4), 'CCCC'),
      part('part2', 'insert', 1, 'CCCC', fill(40, 5), 'GGGA'),
      part('part3', 'insert', 2, 'GGGA', fill(30, 6), 'AAAA'),
    ],
  };
}

function screeningDesign() {
  const backbone = splice(fill(1600, 21), 1500, 'GAATTC');
  const part2 = splice(fill(400, 22), 180, 'TCTAGA');
  return {
    method: 'golden_gate',
    repeatMinBp: 48,
    parts: [
      part('backbone', 'backbone', 0, 'ACGT', backbone, 'TGCA'),
      part('part2', 'insert', 1, 'TGCA', part2, 'TGCA'),
      part('part3', 'insert', 2, 'TGCA', fill(100, 23), 'ACGT'),
    ],
  };
}

function uniqueWindow(sequence, start, end, length) {
  for (let i = start; i + length <= end; i++) {
    const mer = sequence.slice(i, i + length);
    const first = sequence.indexOf(mer);
    if (first === i && sequence.indexOf(mer, i + 1) === -1) return { at: i, mer };
  }
  return null;
}

test('enumeration is deterministic for a Golden Gate plan and a Gibson plan', () => {
  const golden = richDesign('golden_gate', 'AATT');
  const once = screen.enumerate(golden);
  const shuffled = screen.enumerate({ ...golden, parts: [...golden.parts].reverse() });
  assert.deepEqual(once, shuffled);
  for (const kind of ['empty-backbone', 'omitted', 'inverted', 'dimer', 'repeat']) {
    assert.ok(once.modes.some((mode) => mode.kind === kind), kind);
  }
  once.modes.forEach((mode) => {
    assert.equal(typeof mode.sequence, 'string');
    assert.ok(mode.sequence.length >= 40);
    assert.notEqual(mode.sequence, once.correct.sequence);
    assert.match(mode.cause, /overhangs|identical/);
  });
  assert.match(once.modes.find((mode) => mode.kind === 'inverted').cause, /overhangs/);
  assert.equal(screen.enumerate(blockedDesign()).modes.some((mode) => mode.kind === 'inverted'), false);

  const gibson = richDesign('gibson', 'ACGTACGTACGTACGTACGT');
  const g1 = screen.enumerate(gibson);
  const g2 = screen.enumerate({ ...gibson, parts: [gibson.parts[2], gibson.parts[0], gibson.parts[1]] });
  assert.deepEqual(g1, g2);
  assert.ok(g1.modes.some((mode) => mode.kind === 'dimer'));
  assert.match(g1.modes.find((mode) => mode.kind === 'inverted').cause, /homolog/);
  assert.notEqual(g1.correct.sequence, once.correct.sequence);
});

test('parts and steps are read from the build engine', () => {
  const source = [
    'assembly {',
    '  method: golden_gate',
    '  repeat: 30',
    '  part backbone backbone 0 AATT ACGTAATTCCGG AATT',
    '  part part2 insert 1 AATT GGCCAATTACGT AATT',
    '}',
  ].join('\n');
  const extracted = build.extractAssemblyInputs(source);
  assert.equal(extracted.method, 'golden_gate');
  assert.deepEqual(extracted.parts.map((item) => item.id), ['backbone', 'part2']);
  assert.ok(extracted.steps.some((step) => step.kind === 'assemble' && step.part === 'backbone'));
  assert.ok(extracted.steps.some((step) => step.kind === 'circularize'));
  const viaEngine = screen.enumerate(extracted);
  const direct = screen.enumerate({
    method: 'golden_gate',
    repeatMinBp: 30,
    parts: extracted.parts,
  });
  assert.equal(viaEngine.correct.sequence, direct.correct.sequence);
  assert.deepEqual(viaEngine.steps.map((step) => step.kind), ['assemble', 'assemble', 'circularize']);
  assert.deepEqual(
    extracted.steps.filter((step) => step.kind === 'assemble').map((step) => step.part),
    ['backbone', 'part2'],
  );
});

test('a plan blind to the dimer is E-SCR and a covering plan has no error', () => {
  const design = screeningDesign();
  const enumerated = screen.enumerate(design);
  const sequence = enumerated.correct.sequence;
  const backbone = enumerated.correct.spans.find((span) => span.id === 'backbone');
  const body = backbone.start + 4;
  let forward = null;
  let reverseAt = null;
  for (let at = body + 40; at + 1240 <= backbone.end - 20; at++) {
    const fwd = uniqueWindow(sequence, at, at + 20, 20);
    const rev = uniqueWindow(sequence, at + 1220, at + 1240, 20);
    if (fwd && rev && fwd.at === at && rev.at === at + 1220 && fwd.mer !== rev.mer) {
      forward = fwd;
      reverseAt = rev;
      break;
    }
  }
  assert.ok(forward, 'expected a unique primer pair inside the backbone');
  const blind = screen.evaluate(design, {
    gelResolutionBp: 40,
    assays: [{
      id: 'cPCR-1',
      kind: 'colony-pcr',
      forward: forward.mer,
      reverse: screenEnumerateRc(reverseAt.mer),
    }],
  });
  const dimerError = blind.diagnostics.find((item) => item.code === 'E-SCR' && /dimer/.test(item.message));
  assert.ok(dimerError);
  assert.match(dimerError.message, /E-SCR: colony PCR cPCR-1 yields 1240 bp for both the correct construct and the dimer → mode not covered/);
  assert.equal(blind.matrix.find((row) => row.id === 'cPCR-1').expectedBp, 1240);

  const covered = screen.evaluate(design, {
    gelResolutionBp: 40,
    assays: [{ id: 'whole-plasmid', kind: 'whole-plasmid' }],
  });
  assert.equal(covered.diagnostics.some((item) => item.severity === 'error'), false);
  assert.equal(covered.coverage.covered, covered.coverage.total);
  assert.match(covered.coverage.label, /^verification coverage \d+\/\d+ modes$/);
});

function screenEnumerateRc(sequence) {
  const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
  return sequence.split('').reverse().map((base) => table[base]).join('');
}

test('a digest that cannot resolve the inverted insert warns at the gel threshold', () => {
  const design = screeningDesign();
  const stock = manifest(['EcoRI', 'XbaI', 'BsaI']);
  const plan = { assays: [{ id: 'digest-1', kind: 'digest', enzymes: ['EcoRI', 'XbaI'] }] };
  const loose = screen.evaluate(design, { ...plan, gelResolutionBp: 40 }, { manifest: stock });
  const warning = loose.diagnostics.find((item) => item.code === 'W-SCR' && /inverted insert/.test(item.message));
  assert.ok(warning);
  assert.match(warning.message, /W-SCR: EcoRI\+XbaI does not distinguish the inverted insert \(same pattern within ±40 bp\)/);

  const tight = screen.evaluate(design, { ...plan, gelResolutionBp: 20 }, { manifest: stock });
  assert.equal(tight.diagnostics.some((item) => item.code === 'W-SCR' && /inverted insert/.test(item.message)), false);
});

test('Sanger coverage is inside the read or ends a counted distance before the junction', () => {
  const design = screeningDesign();
  const enumerated = screen.enumerate(design);
  const junction = enumerated.correct.junctions.find((item) => item.name === 'part2/part3');
  assert.ok(junction);
  const primerStart = junction.position - 300;
  const primer = enumerated.correct.sequence.slice(primerStart, primerStart + 20);
  assert.equal(enumerated.correct.sequence.indexOf(primer), primerStart);

  const outside = screen.evaluate(design, {
    assays: [{ id: 'SeqF1', kind: 'sanger', primerName: 'SeqF1', primer, length: 160 }],
  });
  assert.ok(outside.diagnostics.some((item) => item.message === 'W-SCR: Sanger read from SeqF1 ends 120 bp before the part2/part3 junction'));

  const inside = screen.evaluate(design, {
    assays: [{ id: 'SeqF1', kind: 'sanger', primerName: 'SeqF1', primer, length: 400 }],
  });
  assert.equal(inside.diagnostics.some((item) => /SeqF1/.test(item.message)), false);
  assert.equal(inside.matrix[0].coveredJunction, true);
});

test('the minimal assay set is stable when parts and stock are reordered', () => {
  const design = screeningDesign();
  const stock = manifest(['XbaI', 'EcoRI', 'BsaI']);
  const first = screen.minimalPlan(design, { manifest: stock, gelResolutionBp: 40 });
  const second = screen.minimalPlan({
    ...design,
    parts: [design.parts[2], design.parts[0], design.parts[1]],
  }, {
    manifest: { ...stock, stock: [...stock.stock].reverse() },
    gelResolutionBp: 40,
  });
  assert.deepEqual(first, second);
  assert.equal(first.coverage.covered, first.coverage.total);
  assert.match(first.coverage.label, /^verification coverage \d+\/\d+ modes$/);
  first.assays.forEach((assay) => {
    if (assay.kind === 'colony-pcr' || assay.kind === 'whole-plasmid') assert.equal(typeof assay.expectedBp, 'number');
    if (assay.kind === 'digest') assert.ok(assay.expectedBands.length > 0);
  });
  const check = screen.evaluate(design, first, { manifest: stock, gelResolutionBp: 40 });
  assert.equal(check.diagnostics.some((item) => item.severity === 'error'), false);
});

test('digest enzymes are limited to the declared stock', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lab.capabilities.json'), 'utf8'));
  assert.deepEqual(screen.stockEnzymes(sample), ['BsaI']);
  const design = screeningDesign();
  const result = screen.evaluate(design, {
    assays: [{ id: 'digest-1', kind: 'digest', enzymes: ['EcoRI', 'XbaI'] }],
  }, { manifest: sample });
  assert.ok(result.diagnostics.some((item) => item.message === 'W-SCR: EcoRI is not in the declared enzyme stock'));
  assert.ok(result.diagnostics.some((item) => item.message === 'W-SCR: XbaI is not in the declared enzyme stock'));
  const proposed = screen.minimalPlan(design, { manifest: sample, gelResolutionBp: 40 });
  proposed.assays.forEach((assay) => {
    if (assay.kind === 'digest') assay.enzymes.forEach((enzyme) => assert.equal(enzyme, 'BsaI'));
  });
  const empty = screen.stockEnzymes({
    stock: [{ id: 'EcoRI', kind: 'enzyme', quantity: 0, unit: 'µL' }, { id: 'BsaI', kind: 'enzyme', quantity: 5, unit: 'µL' }],
  });
  assert.deepEqual(empty, ['BsaI']);
});

test('the chosen plan is versioned, locked, and drawable', () => {
  const design = screeningDesign();
  const stock = manifest(['EcoRI', 'XbaI']);
  const plan = {
    gelResolutionBp: 40,
    assays: [
      { id: 'whole-plasmid', kind: 'whole-plasmid' },
      { id: 'digest-1', kind: 'digest', enzymes: ['EcoRI', 'XbaI'] },
    ],
  };
  const token = screen.versionToken(plan);
  const reordered = screen.versionToken({
    gel: 40,
    assays: [
      { id: 'digest-1', kind: 'digest', enzymes: ['XbaI', 'EcoRI'] },
      { kind: 'plasmid', id: 'whole-plasmid' },
    ],
  });
  assert.equal(token, reordered);
  assert.match(token, /^assembly-screen@1:[0-9a-f]{16}$/);

  const dbtl = require('../src/panels/dbtl-git-core.js');
  const message = dbtl.buildCommitMessage({ phase: 'test', context: { circuit: 'demo', screen: token } });
  assert.ok(message.trailers.includes(`DBTL-Screen: ${token}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).screen, token);
  const patch = dbtl.buildManifestPatch({ phase: 'test', screen: token });
  assert.equal(patch.dbtl.screen_plan, token);
  const kept = dbtl.buildManifestPatch({ phase: 'test', previous: patch.dbtl });
  assert.equal(kept.dbtl.screen_plan, token);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, kept), false);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, dbtl.buildManifestPatch({ phase: 'test', screen: `${token}ff`, previous: patch.dbtl })), true);

  const repro = require('../src/panels/repro-lockfile-core.js');
  const left = repro.createLock({ design: 'screen-demo', screen: plan });
  const right = repro.createLock({
    design: 'screen-demo',
    screen: { gel: 40, assays: [...plan.assays].reverse() },
  });
  assert.equal(left.signature, right.signature);
  assert.equal(left.payload.screen, token);
  const other = repro.createLock({
    design: 'screen-demo',
    screen: { gelResolutionBp: 25, assays: [{ id: 'whole-plasmid', kind: 'whole-plasmid' }] },
  });
  assert.notEqual(left.signature, other.signature);
  const drift = repro.check(left, { design: 'screen-demo', screen: other.payload.screen });
  assert.ok(drift.diagnostics.some((item) => item.code === 'W-REPRO' && /screening plan/.test(item.message)));

  const evaluated = screen.evaluate(design, plan, { manifest: stock });
  const notes = screen.mapAnnotations(evaluated);
  assert.ok(notes.features.some((feature) => feature.size === evaluated.correct.length));
  assert.ok(notes.bands.some((band) => band.lengths.length > 0));
  const map = require('../src/panels/plasmid-map-engine.js');
  const plasmid = map.createPlasmid('screen', evaluated.correct.sequence, 'circular');
  map.applyScreeningAnnotations(plasmid, notes);
  assert.ok(plasmid.features.some((feature) => feature.label.includes('bp')));
  assert.ok(plasmid.expectedBands.length > 0);
  const layout = map.layoutExpectedBands([{ id: 'EcoRI+XbaI', enzymes: ['EcoRI', 'XbaI'], lengths: [400, 1600] }]);
  const longer = layout[0].bands.find((band) => band.length === 1600);
  const shorter = layout[0].bands.find((band) => band.length === 400);
  assert.ok(longer.y < shorter.y);
  const drawn = [];
  map.drawExpectedBands({
    save() {},
    restore() {},
    fillRect(...args) { drawn.push(args); },
  }, notes.bands, { width: 120, height: 80 });
  assert.ok(drawn.length > notes.bands.length);
});

test('a verify block reaches the diagnostics runner', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const design = screeningDesign();
  const partLine = (item) => `  part ${item.id} ${item.role} ${item.order} ${item.left} ${item.sequence} ${item.right}`;
  const blindSource = [
    'assembly {',
    '  method: golden_gate',
    '  repeat: 48',
    ...design.parts.map(partLine),
    '}',
    'verify {',
    '  gel: 40',
    '  digest EcoRI+XbaI',
    '}',
    'bench {',
    '  enzyme: BsaI 20 uL',
    '}',
  ].join('\n');
  const markers = diag.runDiagnostics(blindSource).filter((item) => item.code === 'E-SCR' || item.code === 'W-SCR');
  assert.ok(markers.some((item) => item.code === 'W-SCR' && /not in the declared enzyme stock/.test(item.message)));

  const coveredSource = [
    'assembly {',
    '  method: gibson',
    '  repeat: 48',
    ...design.parts.map(partLine),
    '}',
    'verify {',
    '  plasmid',
    '}',
  ].join('\n');
  const covered = diag.runDiagnostics(coveredSource).filter((item) => item.code === 'E-SCR');
  assert.equal(covered.length, 0);
});
