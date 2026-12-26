'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/prime-editing-pegrna-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function messages(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.message).join('\n');
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

const SPACER = 'GGCCCAGACTGAGCACGTGA';
const PBS = 'CGTGCTCAGTCTG';
const RTT = 'ACGTACATCA';
const TARGET = 'GGCCCAGACTGAGCACGTGATGGACGTACGTA';
const EDIT = 'TGT';

const CLEAN = [
  'pegrna hek3 {',
  '  spacer: "' + SPACER + '"',
  '  pbs: "' + PBS + '"',
  '  rtt: "' + RTT + '"',
  '  target: "' + TARGET + '"',
  '  edit: "' + EDIT + '"',
  '}',
].join('\n');

test('a declared pegRNA with complementary PBS, edit in the RTT and a disrupted PAM reports I-PEG', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-PEG'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-PEG-PBS'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-PEG-RTT'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-PEG-PAM'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-PEG-PBS-LEN'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-PEG-RTT-LEN'), false, messages(CLEAN));
  assert.match(messages(CLEAN), /Anzalone/);
  assert.match(messages(CLEAN), /Nature/);
  assert.match(messages(CLEAN), /576/);
  assert.match(messages(CLEAN), /10\.1038\/s41586-019-1711-4/);
  assert.match(messages(CLEAN), /Sin red/);
  assert.match(messages(CLEAN), /eficiencia/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('sgrna, crispr, gene, sequence, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('sgrna { spacer: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('crispr { spacer: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('grna { guide: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('sequence: "' + SPACER + '"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// pegrna { pbs: "' + PBS + '" rtt: "' + RTT + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('pegrna { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredPegRna('pegrna: note\n'), false);

  const hidden = '/* prime_editing { pbs: "' + PBS + '" rtt: "' + RTT + '" } */\n';
  [hidden, 'sgrna g1 { spacer: "' + SPACER + '" }\n', 'gene: GFP\n', 'sequence: "' + SPACER + '"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'PrimeEditingPegRna'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'PrimeEditingPegRna').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'PrimeEditingPegRna'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'PrimeEditingPegRna'), []);
});

test('PBS or RTT lengths outside the Anzalone windows emit length warnings', () => {
  const shortPbs = CLEAN.replace('pbs: "' + PBS + '"', 'pbs: "CGTGC"');
  assert.equal(codes(shortPbs).includes('W-PEG-PBS-LEN'), true, messages(shortPbs));
  assert.match(messages(shortPbs), /8/);
  assert.match(messages(shortPbs), /heurística|Anzalone/);

  const longPbs = CLEAN.replace('pbs: "' + PBS + '"', 'pbs: "' + PBS + 'AAAAAA"');
  assert.equal(codes(longPbs).includes('W-PEG-PBS-LEN'), true, messages(longPbs));

  const shortRtt = CLEAN.replace('rtt: "' + RTT + '"', 'rtt: "ACGTACA"');
  assert.equal(codes(shortRtt).includes('W-PEG-RTT-LEN'), true, messages(shortRtt));
  assert.match(messages(shortRtt), /10/);

  const start = CLEAN.replace('pbs: "' + PBS + '"', 'pbs: "CGTGCTCA"');
  assert.equal(codes(start).includes('W-PEG-PBS-LEN'), false, messages(start));
});

test('a PBS that is not the reverse complement of the declared binding site emits W-PEG-PBS', () => {
  const bad = CLEAN.replace('pbs: "' + PBS + '"', 'pbs: "AAAAAAAAAAAAA"');
  assert.equal(codes(bad).includes('W-PEG-PBS'), true, messages(bad));
  assert.match(messages(bad), /complementar/);

  const declaredSite = [
    'prime_edit {',
    '  pbs: "CGTGCTCAGTCTG"',
    '  pbs_site: "CAGACTGAGCACG"',
    '  rtt: "' + RTT + '"',
    '  edit: "' + EDIT + '"',
    '}',
  ].join('\n');
  assert.equal(codes(declaredSite).includes('W-PEG-PBS'), false, messages(declaredSite));

  const mismatchSite = declaredSite.replace('pbs_site: "CAGACTGAGCACG"', 'pbs_site: "AAAAAAAAAAAAA"');
  assert.equal(codes(mismatchSite).includes('W-PEG-PBS'), true, messages(mismatchSite));
});

test('an RTT that does not contain the declared edit emits W-PEG-RTT', () => {
  const bad = CLEAN.replace('edit: "' + EDIT + '"', 'edit: "GGGG"');
  assert.equal(codes(bad).includes('W-PEG-RTT'), true, messages(bad));
  assert.match(messages(bad), /edici/);
});

test('an edit that leaves the NGG PAM intact emits W-PEG-PAM', () => {
  const intact = [
    'pegrna {',
    '  spacer: "' + SPACER + '"',
    '  pbs: "' + PBS + '"',
    '  rtt: "ACGTCCATCA"',
    '  target: "' + TARGET + '"',
    '  edit: "A"',
    '}',
  ].join('\n');
  assert.equal(codes(intact).includes('W-PEG-PAM'), true, messages(intact));
  assert.match(messages(intact), /PAM/);
  assert.match(messages(intact), /recort/);
});

test('invalid letters emit W-PEG-CHARS', () => {
  const bad = CLEAN.replace('pbs: "' + PBS + '"', 'pbs: "' + PBS + 'X"');
  assert.equal(codes(bad).includes('W-PEG-CHARS'), true, messages(bad));
});

test('a declared nicking guide is audited and PE3 without a nick is warned', () => {
  const pe3 = CLEAN.replace('edit: "' + EDIT + '"', 'edit: "' + EDIT + '"\n  system: PE3');
  assert.equal(codes(pe3).includes('W-PEG-NICK'), true, messages(pe3));

  const far = CLEAN.replace(
    'edit: "' + EDIT + '"',
    'edit: "' + EDIT + '"\n  nicking_sgrna: "ACGTACGTACGTACGTACGT"\n  nick_distance: 5',
  );
  assert.equal(codes(far).includes('W-PEG-NICK'), true, messages(far));

  const ok = CLEAN.replace(
    'edit: "' + EDIT + '"',
    'edit: "' + EDIT + '"\n  nicking_sgrna: "ACGTACGTACGTACGTACGT"\n  nick_distance: 50',
  );
  assert.equal(codes(ok).includes('W-PEG-NICK'), false, messages(ok));
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 47-49', () => {
  const named = [
    'sequence pbsseq = "' + PBS + '"',
    'sequence rttseq = "' + RTT + '"',
    'prime_editing rec {',
    '  pbs: pbsseq',
    '  rtt: rttseq',
    '  edit: "' + EDIT + '"',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredPegRna(named), true);
  assert.equal(core.evaluateSource(named).designs[0].pbs.rna.indexOf('CGUGCUCAGUCUG') >= 0, true);

  const emptyRef = 'sequence empty_ref = "   "\npegrna { pbs: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nprime_edit { rtt: sep_ref }\n';
  [emptyRef, sepRef, 'pegrna { pbs: "rna:   " }', 'prime_editing { rtt: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredPegRna(text), false, text);
  });

  const next = ['pegrna hh', '', '// note', '{', '  pbs: "' + PBS + '"', '  rtt: "' + RTT + '"', '  edit: "' + EDIT + '"', '}'].join('\n');
  assert.equal(core.hasDeclaredPegRna(next), true);

  const quoted = 'pegrna {\n  pbs: "' + PBS.slice(0, 4) + '}' + PBS.slice(4) + '"\n  rtt: "' + RTT + '"\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-PEG'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'PrimeEditingPegRna').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'PrimeEditingPegRna').rule, 50);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/prime-editing-pegrna-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/s41586-019-1711-4/);
  assert.match(file, /SynBioPrimeEditingPegRna/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /eficiencia/);
  assert.match(file, /regla 30/);
  assert.match(file, /off-target/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const hhrAt = html.indexOf('panels/hammerhead-ribozyme-core.js');
  const coreAt = html.indexOf('panels/prime-editing-pegrna-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > hhrAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'PrimeEditingPegRna');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 50);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 44 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'PrimeEditingPegRna'), false);

  const samples = [
    CLEAN,
    'pegrna { pbs: "CGTGC" rtt: "' + RTT + '" }',
    'pegrna { pbs: "' + PBS + '" rtt: "' + RTT + '" edit: "GGGG" }',
    'sgrna { spacer: "' + SPACER + '" }',
    'gene: GFP',
    'sequence: "' + SPACER + '"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'PrimeEditingPegRna');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'PrimeEditingPegRna').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('the opening block names all execute', () => {
  ['pegrna', 'prime_editing', 'prime_edit', 'pegRNA'].forEach((kind) => {
    const text = kind + ' {\n  pbs: "' + PBS + '"\n  rtt: "' + RTT + '"\n  edit: "' + EDIT + '"\n}\n';
    assert.equal(core.hasDeclaredPegRna(text), true, kind);
    assert.equal(codes(text).includes('I-PEG'), true, kind + ' ' + messages(text));
  });
});

test('rule 30 still ignores a pegRNA block and this rule does not score spacer geometry', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const onlyPeg = CLEAN;
  assert.equal(diag.runDiagnostics(onlyPeg).some((item) => item.source === 'CrisprGuide'), false);
  assert.equal(codes(onlyPeg).some((code) => String(code).indexOf('CRISPR') >= 0), false);
});
