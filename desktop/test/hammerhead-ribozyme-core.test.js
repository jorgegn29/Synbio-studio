'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/hammerhead-ribozyme-core.js');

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

const HHR = 'GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC';

const CLEAN = [
  'hammerhead hh {',
  '  sequence: "' + HHR + '"',
  '  cleavage: GUC',
  '}',
].join('\n');

test('a declared hammerhead with CUGANGA, GAAA and GUC reports I-HHR', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-HHR'), true);
  assert.equal(codes(CLEAN).includes('W-HHR-CORE'), false);
  assert.equal(codes(CLEAN).includes('W-HHR-CLEAVE'), false);
  assert.match(messages(CLEAN), /CUGANGA/);
  assert.match(messages(CLEAN), /GAAA/);
  assert.match(messages(CLEAN), /RNA \(2012\) 18:871-885/);
  assert.match(messages(CLEAN), /Nucleic Acids Res\. \(1998\) 26:4116-4120/);
  assert.match(messages(CLEAN), /Sin red/);
  assert.match(messages(CLEAN), /energía libre/);
});

test('generic ribozyme, toehold, riboswitch, gene, sequence, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('ribozyme { sequence: "' + HHR + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('toehold { sequence: "' + HHR + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('riboswitch { sequence: "' + HHR + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('sequence: "' + HHR + '"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// hammerhead { sequence: "' + HHR + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('hammerhead { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredHammerhead('hammerhead: note\n'), false);

  const hidden = '/* hammerhead { sequence: "' + HHR + '" cleavage: GUC } */\n';
  [hidden, 'ribozyme RiboJ { sequence: "' + HHR + '" }\n', 'gene: GFP\n', 'sequence: "' + HHR + '"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'HammerheadRibozyme'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'HammerheadRibozyme').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'HammerheadRibozyme'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'HammerheadRibozyme'), []);
});

test('a missing CUGANGA or GAAA motif emits W-HHR-CORE and names the missing motif', () => {
  const noCuga = HHR.replace('CUGAUGA', 'AAAAAAA');
  const missCuga = 'hammerhead {\n  sequence: "' + noCuga + '"\n  cleavage: GUC\n}\n';
  assert.equal(codes(missCuga).includes('W-HHR-CORE'), true);
  assert.match(messages(missCuga), /CUGANGA/);
  assert.match(messages(missCuga), /Falta CUGANGA/);

  const noGaaa = HHR.replace(/GAAA/g, 'CCCC');
  const missGaaa = 'hhr {\n  rna: "' + noGaaa + '"\n  cleavage: GUC\n}\n';
  assert.equal(codes(missGaaa).includes('W-HHR-CORE'), true);
  assert.match(messages(missGaaa), /GAAA/);

  const both = 'hammerhead_ribozyme {\n  ribozyme: "GGGGCCCCAAA"\n}\n';
  assert.equal(codes(both).includes('W-HHR-CORE'), true);
  assert.match(messages(both), /CUGANGA/);
  assert.match(messages(both), /GAAA/);
});

test('a cleavage triplet ending in G emits W-HHR-CLEAVE; GUC is accepted', () => {
  const bad = 'hammerhead {\n  sequence: "' + HHR + '"\n  cleavage: GUG\n}\n';
  assert.equal(codes(bad).includes('W-HHR-CLEAVE'), true);
  assert.match(messages(bad), /GUG/);

  const dnaT = 'hammerhead {\n  sequence: "' + HHR.replace(/U/g, 'T') + '"\n  cleavage_site: GTC\n}\n';
  assert.equal(codes(dnaT).includes('W-HHR-CLEAVE'), false, messages(dnaT));
  assert.equal(codes(dnaT).includes('I-HHR'), true, messages(dnaT));

  const fromSub = 'hammerhead {\n  sequence: "' + HHR + '"\n  substrate: GUG\n}\n';
  assert.equal(codes(fromSub).includes('W-HHR-CLEAVE'), true);

  const longSub = 'hammerhead {\n  sequence: "' + HHR + '"\n  substrate: "AAAAGUGAAAA"\n}\n';
  assert.equal(codes(longSub).includes('W-HHR-CLEAVE'), false, messages(longSub));

  const marked = 'hammerhead {\n  sequence: "' + HHR + '"\n  target: "AAAAGUG|AAAA"\n}\n';
  assert.equal(codes(marked).includes('W-HHR-CLEAVE'), true);
});

test('GAC or GCC is info citing NHH and is not W-HHR-CLEAVE', () => {
  ['GAC', 'GCC'].forEach((triplet) => {
    const text = 'hammerhead {\n  sequence: "' + HHR + '"\n  cleavage: ' + triplet + '\n}\n';
    assert.equal(codes(text).includes('W-HHR-CLEAVE'), false, triplet + ' ' + messages(text));
    const infos = core.evaluateSource(text).diagnostics.filter((item) => item.severity === 'info');
    assert.ok(infos.length >= 1, triplet);
    assert.match(messages(text), /NHH/);
    assert.match(messages(text), /NUH/);
  });
});

test('a declared stem whose two strands are not complementary emits W-HHR-STEM; GU pairs are accepted', () => {
  const bad = 'hammerhead {\n  sequence: "' + HHR + '"\n  cleavage: GUC\n  stem1: "GGGCCC/AAAAAA"\n}\n';
  assert.equal(codes(bad).includes('W-HHR-STEM'), true);
  assert.match(messages(bad), /tallo/);

  const gu = 'hammerhead {\n  sequence: "' + HHR + '"\n  cleavage: GUC\n  stem1: "GGGUUU/AAACUC"\n}\n';
  assert.equal(codes(gu).includes('W-HHR-STEM'), false, messages(gu));
  assert.equal(codes(gu).includes('I-HHR'), true, messages(gu));

  const undeclared = 'hammerhead {\n  sequence: "' + HHR + '"\n  cleavage: GUC\n}\n';
  assert.equal(codes(undeclared).includes('W-HHR-STEM'), false);
});

test('invalid letters emit W-HHR-CHARS', () => {
  const bad = 'hammerhead {\n  sequence: "' + HHR + 'X"\n  cleavage: GUC\n}\n';
  assert.equal(codes(bad).includes('W-HHR-CHARS'), true);
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 46-48', () => {
  const named = [
    'sequence hhseq = "' + HHR + '"',
    'ribozyme_hammerhead rec {',
    '  sequence: hhseq',
    '  cleavage: GUC',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredHammerhead(named), true);
  assert.equal(core.evaluateSource(named).designs[0].sequence.rna.indexOf('CUGAUGA') >= 0, true);

  const emptyRef = 'sequence empty_ref = "   "\nhammerhead { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nhhr { rna: sep_ref }\n';
  [emptyRef, sepRef, 'hammerhead { sequence: "rna:   " }', 'hammerhead_ribozyme { cleavage: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredHammerhead(text), false, text);
  });

  const next = ['hammerhead hh', '', '// note', '{', '  sequence: "' + HHR + '"', '  cleavage: GUC', '}'].join('\n');
  assert.equal(core.hasDeclaredHammerhead(next), true);

  const quoted = 'hammerhead {\n  sequence: "' + HHR.slice(0, 10) + '}' + HHR.slice(10) + '"\n  cleavage: GUC\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-HHR'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'HammerheadRibozyme').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'HammerheadRibozyme').rule, 49);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/hammerhead-ribozyme-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /RNA \(2012\) 18:871-885/);
  assert.match(file, /Nucleic Acids Res\. \(1998\) 26:4116-4120/);
  assert.match(file, /SynBioHammerheadRibozyme/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /energía libre/);
  assert.match(file, /regla 47/);
  assert.match(file, /regla 19/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const recAt = html.indexOf('panels/recombinase-circuit-core.js');
  const coreAt = html.indexOf('panels/hammerhead-ribozyme-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > recAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'HammerheadRibozyme');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 49);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 44 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'HammerheadRibozyme'), false);

  const samples = [
    CLEAN,
    'hammerhead { sequence: "' + HHR.replace('CUGAUGA', 'AAAAAAA') + '" }',
    'hammerhead { sequence: "' + HHR + '" cleavage: GUG }',
    'ribozyme { sequence: "' + HHR + '" }',
    'gene: GFP',
    'sequence: "' + HHR + '"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'HammerheadRibozyme');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'HammerheadRibozyme').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('the four opening block names all execute', () => {
  ['hammerhead', 'hammerhead_ribozyme', 'ribozyme_hammerhead', 'hhr'].forEach((kind) => {
    const text = kind + ' {\n  sequence: "' + HHR + '"\n  cleavage: GUC\n}\n';
    assert.equal(core.hasDeclaredHammerhead(text), true, kind);
    assert.equal(codes(text).includes('I-HHR'), true, kind);
  });
});
