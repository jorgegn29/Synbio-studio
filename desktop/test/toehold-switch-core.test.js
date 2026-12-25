'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/toehold-switch-core.js');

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

function rna(seq) {
  return String(seq || '').toUpperCase().replace(/T/g, 'U');
}

function reverseComplement(seq) {
  const pair = { A: 'U', U: 'A', G: 'C', C: 'G' };
  return rna(seq).split('').reverse().map((ch) => pair[ch] || ch).join('');
}

const SWITCH = 'GGGAAACCCUUUAACCUUGGCCAACCUUGGAGGAGGAUGCCAAGGUUGG';
const TRIGGER = reverseComplement(SWITCH.slice(0, 30));
const LINKER = 'AACCUGGCGGCAGCGCAAAAG';

const CLEAN = [
  'toehold_switch clean {',
  '  switch: "' + SWITCH + '"',
  '  trigger: "' + TRIGGER + '"',
  '  toehold: 12',
  '  linker: "' + LINKER + '"',
  '}',
].join('\n');

test('a declared toehold block with AUG, Shine-Dalgarno and a complementary trigger reports I-TOE', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-TOE'), true);
  assert.equal(codes(CLEAN).some((code) => code.indexOf('W-TOE-') === 0), false);
  assert.match(messages(CLEAN), /10\.1016\/j\.cell\.2014\.10\.002/);
  assert.match(messages(CLEAN), /no calcula energía libre|no predice ON\/OFF|Heurística local/i);
  assert.equal(core.hasDeclaredToehold(CLEAN), true);
});

test('generic riboswitch, rbs, gene or loose sequence stay silent and do not open the rule', () => {
  assert.deepEqual(core.evaluateSource('riboswitch theo {\n  sequence: "' + SWITCH + '"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('rbs {\n  sequence: "AGGAGGAUG"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('sequence sw = "' + SWITCH + '"\n').diagnostics, []);
  assert.equal(core.hasDeclaredToehold('riboswitch {\n  sequence: "' + SWITCH + '"\n}\n'), false);
  assert.equal(core.hasDeclaredToehold('toehold: note\n'), false);
});

test('the four opening block names all execute when they declare real content', () => {
  ['toehold', 'toehold_switch', 'toehold_sensor', 'riboregulator_toehold'].forEach((kind) => {
    const text = kind + ' {\n  switch: "' + SWITCH + '"\n}\n';
    assert.equal(core.hasDeclaredToehold(text), true, kind);
    assert.equal(codes(text).includes('I-TOE'), true, kind);
  });
  const named = 'toehold_sensor ts1 {\n  rna: "' + SWITCH + '"\n}\n';
  assert.equal(core.hasDeclaredToehold(named), true);
  assert.equal(core.parseSource(named).designs[0].name, 'ts1');
});

test('missing AUG in the declared switch emits W-TOE-START', () => {
  const text = 'toehold {\n  switch: "GGGAAACCCUUUAGGAGGCCCCAAA"\n}\n';
  assert.equal(codes(text).includes('W-TOE-START'), true);
  assert.equal(codes(text).includes('I-TOE'), false);
  assert.match(messages(text), /AUG/);
});

test('missing recognizable Shine-Dalgarno emits W-TOE-RBS and does not invent an RBS', () => {
  const text = 'toehold_switch {\n  switch: "GGGAAACCCUUUCCCCAUGCCCC"\n}\n';
  assert.equal(codes(text).includes('W-TOE-RBS'), true);
  assert.equal(codes(text).includes('I-TOE'), false);
  assert.match(messages(text), /Shine-Dalgarno|AGGAGG|AAGGAG/);
  assert.equal(/se inserta|se añade AGGAGG|RBS invent/i.test(messages(text)), false);
});

test('an in-frame stop in a declared linker emits W-TOE-STOP; an undelimitable linker stays quiet', () => {
  const stopped = [
    'toehold_switch {',
    '  switch: "' + SWITCH + '"',
    '  linker: "AACUAGGCGGCAGCGCAAAAG"',
    '}',
  ].join('\n');
  assert.equal(codes(stopped).includes('W-TOE-STOP'), true);
  assert.match(messages(stopped), /parada|UAG|stop/i);

  const dnaStop = 'toehold {\n  switch: "' + SWITCH + '"\n  linker: "AACTAGGCGGCAGCGCAAAAG"\n}\n';
  assert.equal(codes(dnaStop).includes('W-TOE-STOP'), true);

  const cleanLinker = 'toehold {\n  switch: "' + SWITCH + '"\n  linker: "' + LINKER + '"\n}\n';
  assert.equal(codes(cleanLinker).includes('W-TOE-STOP'), false);

  const undelimitable = 'toehold {\n  switch: "GGGAAACCCUUUAGGAGGAUGUAACCC"\n}\n';
  assert.equal(codes(undelimitable).includes('W-TOE-STOP'), false);
});

test('a non-complementary trigger emits W-TOE-TRIGGER and reports mismatches; a missing trigger does not invent the warning', () => {
  const bad = [
    'toehold_switch {',
    '  switch: "' + SWITCH + '"',
    '  trigger: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"',
    '  toehold: 12',
    '}',
  ].join('\n');
  assert.equal(codes(bad).includes('W-TOE-TRIGGER'), true);
  assert.match(messages(bad), /desajust|mismatch|no es complementario/i);

  const dnaTrigger = [
    'toehold {',
    '  switch: "' + SWITCH.replace(/U/g, 'T') + '"',
    '  trigger: "' + TRIGGER.replace(/U/g, 'T') + '"',
    '  toehold: 12',
    '}',
  ].join('\n');
  assert.equal(codes(dnaTrigger).includes('W-TOE-TRIGGER'), false);

  const noTrigger = 'toehold {\n  switch: "' + SWITCH + '"\n}\n';
  assert.equal(codes(noTrigger).includes('W-TOE-TRIGGER'), false);
});

test('a declared toehold length other than 12 nt emits W-TOE-LEN citing the canonical design; undeclared length is not inferred', () => {
  const short = 'toehold_switch {\n  switch: "' + SWITCH + '"\n  toehold: 15\n}\n';
  assert.equal(codes(short).includes('W-TOE-LEN'), true);
  assert.match(messages(short), /12/);
  assert.match(messages(short), /canónic|Green|2014/);
  assert.equal(/imposible/i.test(messages(short)), false);

  const domain = 'toehold {\n  switch: "' + SWITCH + '"\n  toehold: "GGGAAACCCUUUAAA"\n}\n';
  assert.equal(codes(domain).includes('W-TOE-LEN'), true);

  const canonical = 'toehold {\n  switch: "' + SWITCH + '"\n  toehold: 12\n}\n';
  assert.equal(codes(canonical).includes('W-TOE-LEN'), false);

  const undeclared = 'toehold {\n  switch: "' + SWITCH + '"\n}\n';
  assert.equal(codes(undeclared).includes('W-TOE-LEN'), false);
});

test('invalid characters emit W-TOE-CHARS', () => {
  const text = 'toehold {\n  switch: "GGGAAACCCUUUAGGAGGAUG*CCC"\n}\n';
  assert.equal(codes(text).includes('W-TOE-CHARS'), true);
  assert.match(messages(text), /\*/);
});

test('comments, next-line braces, quoted braces and catalog references parse like rules 43-46', () => {
  const hidden = '// toehold_switch { switch: "' + SWITCH + '" }\n';
  assert.deepEqual(core.evaluateSource(hidden).diagnostics, []);
  assert.equal(core.hasDeclaredToehold(hidden), false);

  const blockComment = '/* toehold { switch: "' + SWITCH + '" } */\n';
  assert.equal(core.hasDeclaredToehold(blockComment), false);

  const next = ['toehold_switch sensor', '', '// note', '{', '  switch: "' + SWITCH + '"', '}'].join('\n');
  assert.equal(core.hasDeclaredToehold(next), true);
  assert.equal(core.parseSource(next).designs[0].name, 'sensor');

  const quoted = 'toehold {\n  switch: "GGG}AAACCCUUUAGGAGGAUGCCC"\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].switchSeq.raw.includes('}'), true);

  const named = [
    'sequence sw = "' + SWITCH + '"',
    'sequence trg = "' + TRIGGER + '"',
    'toehold_switch rec {',
    '  switch: sw',
    '  trigger: trg',
    '  toehold: 12',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredToehold(named), true);
  assert.equal(core.evaluateSource(named).designs[0].switchSeq.compact.replace(/T/g, 'U'), SWITCH);
  assert.equal(codes(named).includes('W-TOE-TRIGGER'), false);

  const emptyRef = 'sequence empty_ref = "   "\ntoehold { switch: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ntoehold_switch { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'toehold { switch: "rna:   " }', 'toehold_sensor { sequence: "dna:   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredToehold(text), false, text);
  });
});

test('generic cds or sequence fields, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const hidden = '// toehold_switch { switch: "' + SWITCH + '" }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', 'cds: "' + SWITCH + '"\n', 'sequence: "' + SWITCH + '"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ToeholdSwitch'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'ToeholdSwitch').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ToeholdSwitch'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'ToeholdSwitch'), []);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-TOE'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'ToeholdSwitch').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'ToeholdSwitch').rule, 47);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'NGlycanSequon').rule, 46);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/toehold-switch-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1016\/j\.cell\.2014\.10\.002/);
  assert.match(file, /SynBioToeholdSwitch/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /del bloque/);
  assert.match(file, /no calcula energía libre/);
  assert.match(file, /no predice ON\/OFF/);
  assert.match(file, /regla 29 RbsSpacing/);
  assert.match(file, /regla 19/);
  assert.match(file, /rna-structure-engine/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const glycanAt = html.indexOf('panels/n-glycan-sequon-core.js');
  const coreAt = html.indexOf('panels/toehold-switch-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(glycanAt >= 0 && coreAt > glycanAt && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ToeholdSwitch');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 47);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 41 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ToeholdSwitch'), false);

  const samples = [
    CLEAN,
    'toehold { switch: "GGGAAACCCUUUAGGAGGCCCCAAA" }',
    'toehold_switch { switch: "' + SWITCH + '" toehold: 15 }',
    'riboswitch { sequence: "' + SWITCH + '" }',
    'gene: GFP',
    'rbs { sequence: "AGGAGGAUG" }',
    'cds: "' + SWITCH + '"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'ToeholdSwitch');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'ToeholdSwitch').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('a catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const emptyRef = 'sequence empty_ref = "   "\ntoehold { switch: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ntoehold_switch { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = coverage.evaluate(text).inventory.find((row) => row.source === 'ToeholdSwitch');
    assert.notEqual(item.status, coverage.EXECUTED, text);
    assert.equal(item.status, coverage.MISSING, text);
  });
});

test('T and U are equivalent, a same-line generic sequence stays silent, and diagnostics stay deterministic', () => {
  const dna = 'toehold {\n  sequence: "dna:' + SWITCH.replace(/U/g, 'T') + '"\n}\n';
  assert.equal(core.hasDeclaredToehold(dna), true);
  assert.equal(codes(dna).includes('W-TOE-START'), false);
  assert.equal(codes(dna).includes('W-TOE-RBS'), false);

  assert.equal(core.hasDeclaredToehold('sequence: "' + SWITCH + '"\n'), false);

  const first = core.evaluateSource(CLEAN);
  const second = core.evaluateSource(CLEAN);
  assert.deepEqual(first.diagnostics, second.diagnostics);
});

test('a verified 21 nt linker inside the switch can be delimited for in-frame stops', () => {
  const cleanEmbedded = SWITCH + LINKER;
  const quiet = 'toehold {\n  switch: "' + cleanEmbedded + '"\n}\n';
  assert.equal(codes(quiet).includes('W-TOE-STOP'), false);

  const cds = 'AUGCGUAAA';
  const withStop = SWITCH + 'AACUAGGCGGCAGCGCAAAAG' + cds;
  const text = 'toehold_switch {\n  switch: "' + withStop + '"\n  cds: "' + cds + '"\n}\n';
  assert.equal(codes(text).includes('W-TOE-STOP'), true);

  const undelimitableMutant = SWITCH + 'AACUAGGCGGCAGCGCAAAAG';
  const silent = 'toehold {\n  switch: "' + undelimitableMutant + '"\n}\n';
  assert.equal(codes(silent).includes('W-TOE-STOP'), false);
});

test('a cognate trigger with a T7 GGG leader does not emit a false W-TOE-TRIGGER', () => {
  const text = [
    'toehold_switch {',
    '  switch: "' + SWITCH + '"',
    '  trigger: "GGG' + TRIGGER + '"',
    '  toehold: 12',
    '}',
  ].join('\n');
  assert.equal(TRIGGER.length, 30);
  assert.equal(codes(text).includes('W-TOE-TRIGGER'), false, messages(text));
});

test('a cognate trigger embedded in a long target RNA does not emit a false W-TOE-TRIGGER', () => {
  const longTarget = 'AUGCAUGCAUGCAUGC' + TRIGGER + 'GCUAGCUAGCUAGCUAGCUAGCUAGCUAGCUA';
  assert.equal(longTarget.length >= 60 && longTarget.length <= 100, true);
  const text = [
    'toehold {',
    '  switch: "' + SWITCH + '"',
    '  trigger: "' + longTarget + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-TOE-TRIGGER'), false, messages(text));
});

test('a long RNA without the cognate complement still emits W-TOE-TRIGGER', () => {
  const decoy = 'AUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGCAUGC';
  assert.equal(decoy.length >= 60, true);
  assert.equal(decoy.indexOf(TRIGGER) < 0, true);
  const text = 'toehold_switch {\n  switch: "' + SWITCH + '"\n  trigger: "' + decoy + '"\n  toehold: 12\n}\n';
  assert.equal(codes(text).includes('W-TOE-TRIGGER'), true);
});

test('a declared toehold of 15 nt uses a 33 nt sensor window and still accepts flanking bases', () => {
  const sensor33 = reverseComplement(SWITCH.slice(0, 33));
  assert.equal(sensor33.length, 33);
  const flanked = 'GGG' + sensor33 + 'AAAA';
  const ok = [
    'toehold_switch {',
    '  switch: "' + SWITCH + '"',
    '  trigger: "' + flanked + '"',
    '  toehold: 15',
    '}',
  ].join('\n');
  assert.equal(codes(ok).includes('W-TOE-TRIGGER'), false, messages(ok));
  assert.equal(codes(ok).includes('W-TOE-LEN'), true);

  const short = 'toehold {\n  switch: "' + SWITCH + '"\n  trigger: "' + TRIGGER.slice(0, 8) + '"\n  toehold: 12\n}\n';
  assert.equal(codes(short).includes('W-TOE-TRIGGER'), true);
});
