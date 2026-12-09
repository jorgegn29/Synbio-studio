const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const screen = require('../src/panels/fragment-biosafety-screen-core.js');
const order = require('../src/panels/fragment-order-sheet-core.js');
const partition = require('../src/panels/synthesis-partition-core.js');
const providers = require('../src/panels/synth-providers.js');
const repro = require('../src/panels/repro-lockfile-core.js');
const diag = require('../src/panels/bio-diagnostics-engine.js');

const MARKER = 'ATGCCGTAAACCGGTACTGA';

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

function rc(sequence) {
  const table = { A: 'T', T: 'A', G: 'C', C: 'G' };
  return sequence.split('').reverse().map((base) => table[base] || 'N').join('');
}

function feasible(length, seed) {
  for (let n = seed; n < seed + 40; n += 1) {
    const candidate = background(length, n);
    if (candidate.includes(MARKER) || rc(candidate).includes(MARKER)) continue;
    if (providers.analyzeComplexity(candidate).feasible) return candidate;
  }
  throw new Error(`no feasible ${length} bp sequence from seed ${seed}`);
}

function withEngine(engine, fn) {
  const previous = globalThis.BioSafetyEngine;
  globalThis.BioSafetyEngine = engine;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.BioSafetyEngine;
    else globalThis.BioSafetyEngine = previous;
  }
}

function clearEngine() {
  return {
    SELECT_AGENT_SIGNATURES: {},
    screenSelectAgents() {
      return { overallAlert: 'CLEAR', hits: [] };
    },
  };
}

function synthesisSource(sequence) {
  return [
    'synthesis {',
    '  method: gibson',
    '  provider: twist',
    `  sequence: ${sequence}`,
    '}',
  ].join('\n');
}

test('a clear engine screen passes every fragment and keeps the order-sheet ids', () => {
  const sequence = feasible(900, 21);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(plan.ok, true);
  const sheet = order.build({ partition: plan, sequence });
  const report = withEngine(clearEngine(), () => screen.build({
    partition: plan,
    sequence,
    screenedAt: '2026-12-08T12:00:00.000Z',
  }));
  assert.equal(report.cleared, true);
  assert.equal(report.status, 'pass');
  assert.equal(report.ok, true);
  assert.match(report.versionToken, /^fragment-screen@1:[0-9a-f]{8}$/);
  assert.deepEqual(report.fragments.map((row) => row.id), sheet.rows.map((row) => row.id));
  assert.deepEqual(report.fragments.map((row) => row.sequence_hash), sheet.rows.map((row) => row.sequence_hash));
  report.fragments.forEach((row) => {
    assert.equal(row.status, 'pass');
    assert.equal(row.signatures.length, 0);
    assert.match(row.sequence_hash, /^[0-9a-f]{64}$/);
    assert.equal(row.length_bp > 0, true);
  });
  assert.equal(report.diagnostics.some((item) => item.code.startsWith('E-FSCR')), false);
  assert.match(report.summary, /cleared/);
  assert.match(report.text, /method: exact-signature\+screenSelectAgents/);
  assert.match(report.text, /version: fragment-biosafety-screen@1/);
  assert.match(report.text, /screened_at: 2026-12-08T12:00:00.000Z/);
  assert.match(report.text, new RegExp(`DBTL-FragScreen: ${report.versionToken}`));
  assert.match(report.text, /fragment_1/);
  assert.match(report.csv, /# cleared: yes/);
  const parsed = JSON.parse(report.json);
  assert.equal(parsed.cleared, true);
  assert.equal(parsed.method, 'exact-signature+screenSelectAgents');
  assert.equal(parsed.method_version, 'fragment-biosafety-screen@1');
  assert.equal(parsed.engine, 'BioSafetyEngine.screenSelectAgents');
  assert.equal(parsed.screened_at, '2026-12-08T12:00:00.000Z');
  assert.equal(parsed.version_token, report.versionToken);
  assert.equal(parsed.fragments[0].status, 'pass');
  assert.equal(parsed.fragments[0].id, sheet.rows[0].id);
  const later = withEngine(clearEngine(), () => screen.build({
    partition: plan,
    sequence,
    screenedAt: '2026-12-09T15:00:00.000Z',
  }));
  assert.equal(later.versionToken, report.versionToken);
  assert.match(later.text, /2026-12-09T15:00:00.000Z/);
});

test('a fragment that contains a regulated signature fails, including on the reverse strand', () => {
  const sequence = feasible(900, 33);
  const forward = sequence.slice(0, 200) + MARKER + sequence.slice(200 + MARKER.length);
  assert.equal(forward.includes(MARKER), true);
  const kept = withEngine({
    SELECT_AGENT_SIGNATURES: { 'synthetic-marker': { sigs: [MARKER] } },
    screenSelectAgents() {
      return { overallAlert: 'CLEAR', hits: [] };
    },
  }, () => partition.plan({ sequence: forward, method: 'gibson', provider: 'twist' }));
  assert.equal(kept.ok, true);
  const keptFragment = kept.fragments.find((fragment) => fragment.sequence.includes(MARKER));
  assert.ok(keptFragment);
  const calls = [];
  const forwardReport = withEngine({
    SELECT_AGENT_SIGNATURES: { 'synthetic-marker': { sigs: [MARKER] } },
    screenSelectAgents(value) {
      calls.push(value);
      return { overallAlert: 'CLEAR', hits: [] };
    },
  }, () => screen.build({
    partition: kept,
    sequence: forward,
    screenedAt: '2026-12-08T12:00:00.000Z',
  }));
  assert.equal(forwardReport.cleared, false);
  assert.equal(forwardReport.status, 'fail');
  const failed = forwardReport.fragments.filter((row) => row.status === 'fail');
  assert.equal(failed.length, 1);
  const hit = failed[0].signatures.find((sig) => sig.id === 'synthetic-marker' && sig.strand === 'forward');
  assert.ok(hit);
  const at = keptFragment.sequence.indexOf(MARKER);
  assert.equal(hit.start, at + 1);
  assert.equal(hit.end, at + MARKER.length);
  assert.equal(calls.length, kept.fragments.length);
  assert.equal(calls.every((value) => kept.fragments.some((fragment) => fragment.sequence === value)), true);
  assert.equal(hit.source, 'select-agent');
  assert.equal(forwardReport.fragments.filter((row) => row.status === 'pass').every((row) => row.signatures.length === 0), true);
  const error = forwardReport.diagnostics.find((item) => item.code === 'E-FSCR-HIT');
  assert.match(error.message, /fragment_/);
  assert.match(error.message, /synthetic-marker/);
  assert.match(error.message, /forward strand/);
  assert.match(error.message, /does not pass screening/);
  assert.equal(forwardReport.diagnostics.some((item) => /alternative cut|split across/i.test(item.message)), false);
  assert.equal(forwardReport.json.includes(MARKER), false);
  assert.equal(forwardReport.csv.includes(MARKER), false);
  assert.equal(forwardReport.text.includes(MARKER), false);
  assert.match(forwardReport.csv, /synthetic-marker\|forward\|/);
  assert.match(forwardReport.text, new RegExp(`${failed[0].id}  ${failed[0].length_bp} bp  ${failed[0].sequence_hash}  fail`));

  const inserted = rc(MARKER);
  assert.notEqual(inserted, MARKER);
  const host = feasible(400, 8);
  const reverseSequence = host.slice(0, 80) + inserted + host.slice(80 + inserted.length);
  const plan = {
    ok: true,
    recommended: true,
    method: 'gibson',
    overlap: 0,
    provider: 'twist',
    versionToken: 'synth-partition@1:feedbeef',
    fragments: [
      { index: 1, start: 0, end: 200, sequence: reverseSequence.slice(0, 200) },
      { index: 2, start: 200, end: reverseSequence.length, sequence: reverseSequence.slice(200) },
    ],
  };
  const reverseReport = withEngine({
    SELECT_AGENT_SIGNATURES: { 'synthetic-marker': { sigs: [MARKER] } },
    screenSelectAgents() {
      return { overallAlert: 'CLEAR', hits: [] };
    },
  }, () => screen.build({ partition: plan, sequence: reverseSequence, screenedAt: '2026-12-08T12:00:00.000Z' }));
  const reverseRow = reverseReport.fragments.find((row) => row.id === 'fragment_1');
  const cleanRow = reverseReport.fragments.find((row) => row.id === 'fragment_2');
  assert.equal(reverseRow.status, 'fail');
  assert.equal(cleanRow.status, 'pass');
  const reverseHit = reverseRow.signatures[0];
  assert.equal(reverseHit.strand, 'reverse');
  assert.equal(reverseHit.id, 'synthetic-marker');
  const rcAt = rc(reverseSequence.slice(0, 200)).indexOf(MARKER);
  assert.equal(reverseHit.start, 200 - (rcAt + MARKER.length) + 1);
  assert.equal(reverseHit.end, 200 - rcAt);
  assert.equal(reverseReport.json.includes(MARKER), false);
  assert.equal(reverseReport.json.includes(inserted), false);
});

test('a caller concern fails a short fragment, and a missing screen is not a pass', () => {
  const sequence = feasible(480, 21);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(plan.ok, true);
  const missing = screen.build({ partition: plan, sequence, screenedAt: '2026-12-08T12:00:00.000Z' });
  assert.equal(globalThis.BioSafetyEngine, undefined);
  assert.equal(missing.cleared, false);
  assert.equal(missing.status, 'incomplete');
  assert.equal(missing.fragments.every((row) => row.status === 'unscanned'), true);
  const engineError = missing.diagnostics.find((item) => item.code === 'E-FSCR-ENGINE');
  assert.match(engineError.message, /could not run/);
  assert.match(engineError.message, /BioSafetyEngine is not available/);
  assert.match(engineError.message, /not a clearance/);
  assert.match(missing.text, /cleared: no/);

  const thrown = withEngine({
    SELECT_AGENT_SIGNATURES: {},
    screenSelectAgents() {
      throw new Error('screen backend offline');
    },
  }, () => screen.build({ partition: plan, sequence }));
  assert.equal(thrown.cleared, false);
  assert.equal(thrown.fragments.every((row) => row.status === 'unscanned'), true);
  assert.ok(thrown.diagnostics.some((item) => item.code === 'E-FSCR-ENGINE' && /fragment_1/.test(item.message) && /could not run/.test(item.message)));

  const oligo = MARKER.slice(0, 12);
  const short = `AA${oligo}AAAA`;
  assert.equal(short.length, 18);
  let kmerCalls = 0;
  const concernReport = withEngine({
    SELECT_AGENT_SIGNATURES: {},
    screenSelectAgents() {
      kmerCalls += 1;
      return { overallAlert: 'CLEAR', hits: [] };
    },
  }, () => screen.build({
    partition: {
      ok: true,
      recommended: true,
      method: 'gibson',
      overlap: 0,
      versionToken: 'synth-partition@1:000000aa',
      fragments: [{ index: 1, start: 0, end: short.length, sequence: short }],
    },
    sequence: short,
    concerns: [oligo],
    screenedAt: '2026-12-08T12:00:00.000Z',
  }));
  assert.equal(kmerCalls, 0);
  assert.equal(concernReport.fragments[0].status, 'fail');
  assert.equal(concernReport.fragments[0].signatures[0].id, 'concern-1');
  assert.equal(concernReport.fragments[0].signatures[0].source, 'concern');
  assert.ok(concernReport.diagnostics.some((item) => item.code === 'E-FSCR-HIT'));

  const shortClear = withEngine(clearEngine(), () => screen.build({
    partition: {
      ok: true,
      recommended: true,
      method: 'gibson',
      overlap: 0,
      versionToken: 'synth-partition@1:000000bb',
      fragments: [{ index: 1, start: 0, end: 18, sequence: 'ACGTACGTACGTACGTAC' }],
    },
    sequence: 'ACGTACGTACGTACGTAC',
  }));
  assert.equal(shortClear.fragments[0].status, 'pass');
  assert.ok(shortClear.diagnostics.some((item) => item.code === 'W-FSCR-SHORT' && /fragment_1/.test(item.message)));
  assert.equal(shortClear.cleared, true);

  const homology = withEngine({
    SELECT_AGENT_SIGNATURES: {},
    screenSelectAgents() {
      return {
        overallAlert: 'HIGH — SIGNIFICANT HOMOLOGY DETECTED',
        hits: [{ agent: 'example-agent', alertLevel: 'HIGH', totalCoverage: 22, matchedSignatures: [{ signature: 'NNNNNNNNNNNN' }] }],
      };
    },
  }, () => screen.build({ partition: plan, sequence }));
  assert.equal(homology.cleared, true);
  assert.equal(homology.fragments.every((row) => row.status === 'pass'), true);
  assert.ok(homology.diagnostics.some((item) => item.code === 'W-FSCR-HOMOLOGY'));
  assert.equal(homology.json.includes('NNNNNNNNNNNN'), false);
  assert.match(homology.json, /example-agent/);

  const blocked = screen.build({ sequence: '' });
  assert.equal(blocked.cleared, false);
  assert.equal(blocked.fragments.length, 0);
  assert.ok(blocked.diagnostics.some((item) => item.code === 'E-FSCR-PARTITION' && /did not run/.test(item.message)));
});

test('the order sheet, the lock, and diagnostics share the fragment screen token', () => {
  const sequence = feasible(2200, 21);
  const source = synthesisSource(sequence);
  const report = withEngine(clearEngine(), () => screen.evaluateSource(source));
  const sheet = withEngine(clearEngine(), () => order.evaluateSource(source));
  assert.equal(report.cleared, true);
  assert.equal(sheet.valid, true);
  assert.deepEqual(sheet.rows.map((row) => row.id), report.fragments.map((row) => row.id));
  assert.match(sheet.csv, new RegExp(`# DBTL-FragScreen: ${report.versionToken}`));
  assert.match(report.text, /DBTL-SynthPartition:/);
  assert.equal(report.signature, null);

  const dbtl = require('../src/panels/dbtl-git-core.js');
  const message = dbtl.buildCommitMessage({ phase: 'build', context: { circuit: 'demo', fragScreen: report.versionToken } });
  assert.ok(message.trailers.includes(`DBTL-FragScreen: ${report.versionToken}`));
  assert.equal(dbtl.parseDbtlTrailers(message.full).fragScreen, report.versionToken);
  const patch = dbtl.buildManifestPatch({ phase: 'build', fragScreen: report.versionToken });
  assert.equal(patch.dbtl.frag_screen, report.versionToken);
  const kept = dbtl.buildManifestPatch({ phase: 'build', previous: patch.dbtl });
  assert.equal(kept.dbtl.frag_screen, report.versionToken);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, kept), false);
  assert.equal(dbtl.manifestNeedsUpdate(patch.dbtl, dbtl.buildManifestPatch({
    phase: 'build',
    fragScreen: `${report.versionToken}ff`,
    previous: patch.dbtl,
  })), true);

  const left = repro.createLock({ design: 'screen-demo', fragScreen: report });
  const right = repro.createLock({ design: 'screen-demo', fragScreen: report.versionToken });
  assert.equal(left.signature, right.signature);
  assert.equal(left.payload.fragScreen, report.versionToken);
  const other = repro.createLock({ design: 'screen-demo', fragScreen: 'fragment-screen@1:00000000' });
  assert.notEqual(left.signature, other.signature);
  const drift = repro.check(left, { design: 'screen-demo', fragScreen: other.payload.fragScreen });
  assert.ok(drift.diagnostics.some((item) => item.code === 'W-REPRO' && /Fragment screen changed/.test(item.message)));
  const diff = repro.diffLock(left, { design: 'screen-demo', fragScreen: other.payload.fragScreen });
  assert.match(diff.text, /Fragment screen:/);
  const env = repro.environmentFromSource(`frag_screen ${report.versionToken}\nsynbio.lock\n`);
  assert.equal(env.fragScreen, report.versionToken);

  const markers = withEngine(clearEngine(), () => diag.runDiagnostics(source).filter((item) => item.source === 'FragScreen'));
  assert.ok(markers.some((item) => item.code === 'FSCR'));
  assert.equal(markers.some((item) => item.code === 'E-FSCR-HIT'), false);
  assert.equal(diag.runDiagnostics('sequence gfp ATGCGTAA').some((item) => item.source === 'FragScreen'), false);

  const failingSource = synthesisSource(sequence.slice(0, 200) + MARKER + sequence.slice(200 + MARKER.length));
  const failingMarkers = withEngine({
    SELECT_AGENT_SIGNATURES: { 'synthetic-marker': { sigs: [MARKER] } },
    screenSelectAgents() {
      return { overallAlert: 'CLEAR', hits: [] };
    },
  }, () => diag.runDiagnostics(failingSource).filter((item) => item.source === 'FragScreen'));
  assert.ok(failingMarkers.some((item) => item.code === 'E-FSCR-HIT' && /does not pass screening/.test(item.message)));
});

test('the cost pane and the export manager expose the fragment screen', () => {
  const root = path.join(__dirname, '..', 'src');
  const cost = fs.readFileSync(path.join(root, 'panels', 'compiler-outputs-engine.js'), 'utf8');
  const tools = fs.readFileSync(path.join(root, 'panels', 'tool-panels-ext.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(cost, /Cribado de fragmentos/);
  assert.match(cost, /FragmentBiosafetyScreen/);
  assert.match(tools, /Cribado de fragmentos/);
  assert.match(html, /fragment-biosafety-screen-core\.js/);
  const orderAt = cost.indexOf('Hoja de pedido');
  const screenAt = cost.indexOf('Cribado de fragmentos');
  assert.equal(orderAt >= 0 && screenAt > orderAt, true);
});
