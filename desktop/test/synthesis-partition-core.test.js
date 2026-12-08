const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/panels/synthesis-partition-core.js');
const providers = require('../src/panels/synth-providers.js');
const screen = require('../src/panels/assembly-screening-core.js');

function rc(sequence) {
  const table = { A: 'T', T: 'A', G: 'C', C: 'G' };
  return sequence.split('').reverse().map((base) => table[base] || 'N').join('');
}

function background(length, seed) {
  const bases = ['A', 'C', 'G', 'T'];
  let x = seed >>> 0;
  let out = '';
  let guard = 0;
  while (out.length < length && guard < length * 40) {
    guard += 1;
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const base = bases[(x >>> 16) & 3];
    if (out.length >= 5 && out.slice(-5) === base.repeat(5)) continue;
    out += base;
  }
  if (out.length < length) throw new Error(`background generator stalled at seed ${seed}`);
  return out;
}

function splice(sequence, at, insert) {
  return sequence.slice(0, at) + insert + sequence.slice(at + insert.length);
}

function containsBoth(fragment, left, leftEnd, right, rightEnd) {
  return fragment.start <= left && fragment.end >= leftEnd && fragment.start <= right && fragment.end >= rightEnd;
}

const STEM = 'ATGCCATTCGAGCTAACG';

test('a moved cut breaks a hairpin that the fixed 1500 bp block leaves whole', () => {
  let sequence = null;
  for (let seed = 1; seed < 40 && !sequence; seed += 1) {
    let candidate = background(2960, seed);
    candidate = splice(candidate, 1700, STEM);
    candidate = splice(candidate, 2100, rc(STEM));
    const first = providers.analyzeComplexity(candidate.slice(0, 1500));
    const second = providers.analyzeComplexity(candidate.slice(1460));
    const movedLeft = providers.analyzeComplexity(candidate.slice(0, 1758));
    const movedRight = providers.analyzeComplexity(candidate.slice(1718));
    if (first.feasible && !second.feasible && movedLeft.feasible && movedRight.feasible) sequence = candidate;
  }
  assert.ok(sequence, 'fixture sequence');
  const result = core.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(result.ok, true);
  assert.equal(result.recommended, true);
  assert.ok(result.fragments.length >= 2);
  assert.ok(result.fragments.every((fragment) => fragment.complexity.feasible));
  assert.equal(result.fragments.some((fragment) => containsBoth(fragment, 1700, 1718, 2100, 2118)), false);
  assert.ok(result.diagnostics.some((item) => item.code === 'W-SYN' && /hairpin/.test(item.message) && /1500 bp/.test(item.message)));
  assert.ok(result.metric.fragments >= 2);
  assert.ok(result.cuts.length >= 1);
});

test('no separable partition is E-SYN and recommends no cut', () => {
  let sequence = null;
  for (let seed = 1; seed < 30 && !sequence; seed += 1) {
    const plain = background(1600, seed);
    if (!providers.analyzeComplexity(plain).feasible) continue;
    sequence = splice(splice(plain, 400, STEM), 423, rc(STEM));
  }
  assert.ok(sequence);
  const result = core.plan({ sequence, method: 'gibson', provider: 'twist', maxLength: 3000 });
  assert.equal(result.ok, false);
  assert.equal(result.recommended, false);
  assert.deepEqual(result.cuts, []);
  const error = result.diagnostics.find((item) => item.code === 'E-SYN');
  assert.ok(error);
  assert.match(error.message, /E-SYN: no valid partition; 18 bp hairpin at pos 401 remains whole in any fragment ≤3000 bp/);
});

test('cross-hybridizing overlaps are W-SYN and the junction is reassigned', () => {
  const motif = 'ATGCTAGCGTACGATCCGGAATTCCAGGTCTAGC';
  assert.equal(motif.length, 34);
  let sequence = null;
  for (let seed = 1; seed < 40 && !sequence; seed += 1) {
    let candidate = background(4420, seed);
    candidate = splice(candidate, 1460, `${motif}ACGTAC`);
    candidate = splice(candidate, 2920, `${motif}TGCATG`);
    const shared = screen.sharedStretch(candidate.slice(1460, 1500), candidate.slice(2920, 2960), 34);
    if (shared && shared.length >= 34) sequence = candidate;
  }
  assert.ok(sequence);
  const result = core.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(result.ok, true);
  const warning = result.diagnostics.find((item) => item.code === 'W-SYN' && /identical bp/.test(item.message));
  assert.ok(warning);
  assert.match(warning.message, /W-SYN: overlaps of fragments \d+ and \d+ share 34 identical bp → reassign junction/);
  const overlaps = [];
  for (let i = 1; i < result.fragments.length; i += 1) {
    overlaps.push(sequence.slice(result.fragments[i].start, result.fragments[i].start + result.overlap));
  }
  for (let i = 0; i < overlaps.length; i += 1) {
    for (let j = i + 1; j < overlaps.length; j += 1) {
      const shared = screen.sharedStretch(overlaps[i], overlaps[j], 34);
      assert.equal(shared, null);
    }
  }
});

test('price tiers beat ordering the construct as one gene', () => {
  let sequence = null;
  for (let seed = 1; seed < 40 && !sequence; seed += 1) {
    const candidate = background(2200, seed);
    if (providers.analyzeComplexity(candidate).score >= 70) sequence = candidate;
  }
  assert.ok(sequence);
  const whole = providers.estimatePricing(sequence);
  const result = core.plan({ sequence, method: 'gibson' });
  assert.equal(result.ok, true);
  assert.ok(result.fragments.length >= 2);
  assert.ok(result.metric.costUsd < Number(whole.quotes[0].price));
  result.fragments.forEach((fragment) => {
    assert.ok(fragment.length <= 1800);
    assert.match(fragment.quote.product, /Fragment|eBlocks/);
  });
  const again = core.plan({ method: 'gibson', sequence });
  assert.deepEqual(again.cuts, result.cuts);
  assert.equal(again.versionToken, result.versionToken);
});

test('the cut set is stable when concerns or parts are reordered', () => {
  const sequence = background(1800, 21);
  const concerns = [
    'AACCGGTTAACCGGTTAACCGGTTAA',
    'TTGGCCAATTGGCCAATTGGCCAATT',
  ];
  const forward = core.plan({ sequence, method: 'gibson', provider: 'twist', concerns });
  const backward = core.plan({
    provider: 'twist',
    concerns: [...concerns].reverse(),
    method: 'gibson',
    sequence,
  });
  assert.deepEqual(forward.cuts, backward.cuts);
  assert.equal(forward.versionToken, backward.versionToken);
  assert.equal(
    core.versionToken({ ...forward, fragments: [...forward.fragments].reverse(), cuts: [...forward.cuts].reverse() }),
    forward.versionToken,
  );

  const left = sequence.slice(0, 700);
  const right = sequence.slice(700);
  const shuffled = core.plan({
    method: 'gibson',
    provider: 'twist',
    parts: [
      { id: 'right', order: 1, sequence: right },
      { id: 'left', order: 0, sequence: left },
    ],
  });
  const ordered = core.plan({
    method: 'gibson',
    provider: 'twist',
    parts: [
      { id: 'left', order: 0, sequence: left },
      { id: 'right', order: 1, sequence: right },
    ],
  });
  assert.deepEqual(shuffled.cuts, ordered.cuts);
  assert.equal(shuffled.versionToken, ordered.versionToken);
});

test('fragments stay inside the provider maximum and a caller maximum', () => {
  const sequence = background(4000, 21);
  const idt = core.plan({ sequence, method: 'gibson', provider: 'idt' });
  assert.equal(idt.ok, true);
  assert.ok(idt.fragments.length >= 2);
  idt.fragments.forEach((fragment) => {
    assert.ok(fragment.length <= 3000);
    assert.ok(fragment.length >= 125);
    assert.equal(fragment.quote.provider, 'IDT');
  });
  const covered = idt.fragments[0].start === 0 && idt.fragments[idt.fragments.length - 1].end === sequence.length;
  assert.equal(covered, true);

  const capped = core.plan({ sequence: background(2500, 21), method: 'gibson', provider: 'twist', maxLength: 1000 });
  assert.equal(capped.ok, true);
  capped.fragments.forEach((fragment) => {
    assert.ok(fragment.length <= 1000);
    assert.ok(fragment.length >= 300);
    assert.match(fragment.quote.provider, /Twist/);
  });
});

test('a cut that splits a regulated signature is not recommended', () => {
  const marker = background(120, 8);
  const sequence = splice(background(2960, 21), 1400, marker);
  assert.ok(sequence.indexOf(marker) < 1460);
  assert.ok(sequence.indexOf(marker) + marker.length > 1500);
  const safe = core.plan({ sequence, method: 'gibson', provider: 'twist', concerns: [{ id: 'synthetic-marker', sequence: marker }] });
  assert.equal(safe.ok, true);
  assert.equal(safe.recommended, true);
  const span = { start: sequence.indexOf(marker), end: sequence.indexOf(marker) + marker.length };
  assert.ok(safe.fragments.some((fragment) => span.start >= fragment.start && span.end <= fragment.end));
  assert.ok(safe.diagnostics.some((item) => item.code === 'W-SYN' && /not recommended/.test(item.message) && /synthetic-marker/.test(item.message)));
  assert.ok(safe.diagnostics.some((item) => /full construct/.test(item.message)));

  let blocked = background(3200, 21);
  blocked = splice(blocked, 1500, STEM);
  blocked = splice(blocked, 1650, rc(STEM));
  const refused = core.plan({
    sequence: blocked,
    method: 'gibson',
    provider: 'twist',
    maxLength: 3000,
    concerns: [{ id: 'synthetic-marker', sequence: blocked.slice(1440, 1720) }],
  });
  assert.equal(refused.recommended, false);
  assert.deepEqual(refused.cuts, []);
  const error = refused.diagnostics.find((item) => item.code === 'E-SYN');
  assert.match(error.message, /splits regulated signature synthetic-marker/);
  assert.match(error.message, /not recommended/);
});

test('loaded screen results are recorded for the construct and for each fragment', () => {
  const marker = 'CCGGAATTCCGGAATTCCGGAA';
  const sequence = splice(background(900, 21), 200, marker);
  const calls = [];
  globalThis.BioSafetyEngine = {
    SELECT_AGENT_SIGNATURES: { 'synthetic-marker': { sigs: [marker] } },
    screenSelectAgents(value) {
      calls.push(value);
      const hit = value.includes(marker);
      return {
        overallAlert: hit ? 'HIGH — SIGNIFICANT HOMOLOGY DETECTED' : 'CLEAR',
        hits: hit ? [{}] : [],
      };
    },
  };
  try {
    const result = core.plan({ sequence, method: 'gibson', provider: 'twist' });
    assert.equal(result.ok, true);
    assert.ok(calls.some((value) => value === sequence));
    assert.ok(result.fragments.every((fragment) => calls.includes(fragment.sequence)));
    assert.ok(result.fragments.some((fragment) => fragment.sequence.includes(marker)));
    assert.ok(result.diagnostics.some((item) => item.code === 'W-SYN' && /full-construct screen is HIGH/.test(item.message)));
    assert.equal(result.fragments.some((fragment) => {
      const at = fragment.sequence.indexOf(marker);
      return at >= 0;
    }), true);
  } finally {
    delete globalThis.BioSafetyEngine;
  }
});

test('local GC at the fixed cut is reported when another cut lowers it', () => {
  const hot = 'CGTCCGTCGGGGCCCGGGTCCGCCCGCCCCTTAGGAGCCCCTGGCCCGCC';
  assert.equal(hot.length, 50);
  const sequence = splice(background(2200, 21), 1470, hot);
  const naiveGc = Number(providers.analyzeComplexity(sequence.slice(1460)).maxLocalGC);
  assert.ok(sequence);
  const result = core.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(result.ok, true);
  const warning = result.diagnostics.find((item) => item.code === 'W-SYN' && /local GC/.test(item.message));
  assert.ok(warning, result.diagnostics.map((item) => item.message).join('\n'));
  assert.match(warning.message, /W-SYN: cut at 1500 bp leaves fragment 2 with local GC (\d+)% → alternative cut at (\d+) bp lowers it to (\d+)%/);
  const match = warning.message.match(/local GC (\d+)% → alternative cut at (\d+) bp lowers it to (\d+)%/);
  assert.ok(Number(match[3]) < Number(match[1]));
  assert.ok(Number(match[1]) >= 80);
  assert.ok(naiveGc >= 80);
});

test('assembly method and bench enzymes are read from the source', () => {
  const sequence = background(480, 21);
  const source = [
    'assembly {',
    '  method: golden_gate',
    '}',
    'bench {',
    '  enzyme: BsaI 10 uL',
    '}',
    'synthesis {',
    `  sequence: ${sequence}`,
    '}',
  ].join('\n');
  const result = core.evaluateSource(source);
  assert.equal(result.method, 'golden_gate');
  assert.equal(result.overlap, 4);
  assert.ok(result.enzymes.some((enzyme) => enzyme.name === 'BsaI' && enzyme.overhang === 4));
  assert.equal(result.ok, true);

  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(source).filter((item) => item.source === 'SynthPartition');
  assert.ok(markers.some((item) => item.code === 'SYN'));
  assert.ok(markers.every((item) => item.source === 'SynthPartition'));
});

test('the chosen partition is versioned in the DBTL trailer and the lock signature', () => {
  const sequence = background(900, 21);
  const result = core.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.match(result.versionToken, /^synth-partition@1:[0-9a-f]{8}$/);
  const dbtl = require('../src/panels/dbtl-git-core.js');
  const message = dbtl.buildCommitMessage({ phase: 'build', context: { circuit: 'demo', synthPartition: result.versionToken } });
  assert.ok(message.trailers.includes(`DBTL-SynthPartition: ${result.versionToken}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).synthPartition, result.versionToken);
  const patch = dbtl.buildManifestPatch({ phase: 'build', synthPartition: result.versionToken });
  assert.equal(patch.dbtl.synth_partition, result.versionToken);
  const kept = dbtl.buildManifestPatch({ phase: 'build', previous: patch.dbtl });
  assert.equal(kept.dbtl.synth_partition, result.versionToken);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, kept), false);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, dbtl.buildManifestPatch({
    phase: 'build',
    synthPartition: `${result.versionToken}ff`,
    previous: patch.dbtl,
  })), true);

  const repro = require('../src/panels/repro-lockfile-core.js');
  const left = repro.createLock({ design: 'partition-demo', partition: result });
  const right = repro.createLock({
    design: 'partition-demo',
    partition: { ...result, fragments: [...result.fragments].reverse(), cuts: [...result.cuts].reverse() },
  });
  assert.equal(left.signature, right.signature);
  assert.equal(left.payload.partition, result.versionToken);
  const other = repro.createLock({ design: 'partition-demo', partition: 'synth-partition@1:00000000' });
  assert.notEqual(left.signature, other.signature);
  const drift = repro.check(left, { design: 'partition-demo', partition: other.payload.partition });
  assert.ok(drift.diagnostics.some((item) => item.code === 'W-REPRO' && /Synthesis partition changed/.test(item.message)));
  const diff = repro.diffLock(left, { design: 'partition-demo', partition: other.payload.partition });
  assert.match(diff.text, /Synthesis partition:/);
  const env = repro.environmentFromSource(`partition ${result.versionToken}\nsynbio.lock\n`);
  assert.equal(env.partition, result.versionToken);
});
