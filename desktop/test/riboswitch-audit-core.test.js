'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/riboswitch-audit-core.js');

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

const THEO = 'GGCGAUACCAGCCGAAAGGCCCUUGGCAGCGUC';
const MTCT = 'AGUGAUACCAGCAUCGUCUUGAUGCCCUUGGCAGCACU';
const LYS = 'GGAGGAGCGCUUCCUUAUUGUUUAAGCAGCUCCGAGGACCUUGUUUGGAUGAUAGCUAUUUCUUUUGCUGGUCUUUGAAUAAAGCUUAAAAUAGCAGAAAGUAUCAUUGAAUGAAGG';
const XPT = 'GGAUCAUAUAAUCGCGUGGAUAUGGCACGCAAGUUUCUACCGGGCACCGUAAAUGUCCGACUAUGGUC';

const CLEAN = [
  'riboswitch theo {',
  '  type: "theophylline"',
  '  mechanism: "translational_ON"',
  '  target_gene: "lacZ"',
  '  kd: 0.1',
  '  dynamic_range: 20',
  '}',
].join('\n');

test('a declared theophylline riboswitch with the snippet fields reports I-RS', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-RS'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).some((code) => code.indexOf('W-RS-') === 0), false, messages(CLEAN));
  assert.match(messages(CLEAN), /Jenison/);
  assert.match(messages(CLEAN), /Desai/);
  assert.match(messages(CLEAN), /Gallivan/);
  assert.match(messages(CLEAN), /Sin red/);
  assert.match(messages(CLEAN), /no predice ON\/OFF/);
  assert.match(messages(CLEAN), /no calcula Kd/);
  assert.match(messages(CLEAN), /no pliega/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('theophylline aptamer sequences that carry the Jenison motifs stay without W-RS-SEQ', () => {
  [THEO, MTCT].forEach((seq) => {
    const text = CLEAN.replace('}', '  aptamer: "' + seq + '"\n}');
    assert.equal(codes(text).includes('W-RS-SEQ'), false, seq + ' ' + messages(text));
    assert.equal(codes(text).includes('I-RS'), true, messages(text));
  });
});

test('Riboswitch type annotations, comments, empty blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const hello = fs.readFileSync(path.join(__dirname, '../../examples/hello-biology.bio'), 'utf8');
  assert.match(hello, /let sensor: Riboswitch = sense\("HER2"\)/);
  assert.deepEqual(core.evaluateSource(hello).diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch(hello), false);
  assert.deepEqual(diag.runDiagnostics(hello).filter((item) => item.source === 'RiboswitchAudit'), []);

  assert.deepEqual(core.evaluateSource('riboswitch { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch('riboswitch { }\n'), false);
  assert.deepEqual(core.evaluateSource('// riboswitch theo { type: "theophylline" kd: 0.1 }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* riboswitch { type: "guanine" mechanism: "translational_OFF" } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch('riboswitch: note\n'), false);
  assert.deepEqual(core.evaluateSource('toehold { sequence: "' + THEO + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('hammerhead { sequence: "' + THEO + '" }\n').diagnostics, []);

  const hidden = '/* riboswitch { type: "theophylline" kd: 0.1 } */\n';
  [hidden, hello, 'gene: GFP\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RiboswitchAudit'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'RiboswitchAudit').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 6);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RiboswitchAudit'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'RiboswitchAudit'), []);
});

test('an unknown ligand type emits W-RS-TYPE', () => {
  const bad = CLEAN.replace('theophylline', 'caffeine');
  assert.equal(codes(bad).includes('W-RS-TYPE'), true, messages(bad));
  assert.equal(codes(bad).includes('I-RS'), false, messages(bad));
});

test('a theophylline type whose aptamer lacks the Jenison motifs emits W-RS-SEQ', () => {
  const bad = CLEAN.replace('}', '  aptamer: "' + LYS + '"\n}');
  assert.equal(codes(bad).includes('W-RS-SEQ'), true, messages(bad));
  assert.match(messages(bad), /AUACCA/);
  assert.match(messages(bad), /Jenison/);
});

test('a guanine type whose sequence is the theophylline aptamer emits W-RS-SEQ', () => {
  const text = [
    'riboswitch g {',
    '  type: "guanine"',
    '  mechanism: "translational_OFF"',
    '  sequence: "' + THEO + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-RS-SEQ'), true, messages(text));
});

test('the xpt guanine aptamer is not rejected by the unused engine consensus', () => {
  const text = [
    'riboswitch xpt {',
    '  type: "guanine"',
    '  mechanism: "transcription_off"',
    '  aptamer: "' + XPT + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-RS-SEQ'), false, messages(text));
  assert.equal(codes(text).includes('W-RS-CLASS'), false, messages(text));
});

test('a lysine leader that matches the local consensus stays without W-RS-SEQ', () => {
  const text = [
    'riboswitch lys {',
    '  type: "lysine"',
    '  mechanism: "translational_OFF"',
    '  sequence: "' + LYS + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-RS-SEQ'), false, messages(text));
});

test('a translational mechanism with a declared platform and no Shine-Dalgarno emits W-RS-SD', () => {
  const bad = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n  host: E_coli\n}');
  assert.equal(codes(bad).includes('W-RS-SD'), true, messages(bad));
  assert.match(messages(bad), /Shine-Dalgarno/);
  assert.match(messages(bad), /heuríst/);

  const ok = CLEAN.replace('}', '  platform: "AGGAGGUAAUAUG"\n  host: E_coli\n}');
  assert.equal(codes(ok).includes('W-RS-SD'), false, messages(ok));

  const aptamerOnly = CLEAN.replace('}', '  aptamer: "' + THEO + '"\n}');
  assert.equal(codes(aptamerOnly).includes('W-RS-SD'), false, messages(aptamerOnly));

  const yeast = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n  host: S_cerevisiae\n}');
  assert.equal(codes(yeast).includes('W-RS-SD'), false, messages(yeast));
});

test('a mechanism that contradicts the characterized class emits W-RS-CLASS as a warning', () => {
  const guanineOn = [
    'riboswitch g {',
    '  type: "guanine"',
    '  mechanism: "translational_ON"',
    '  kd: 0.1',
    '}',
  ].join('\n');
  assert.equal(codes(guanineOn).includes('W-RS-CLASS'), true, messages(guanineOn));
  assert.match(messages(guanineOn), /aviso/);
  assert.match(messages(guanineOn), /Mandal/);
  assert.equal(core.evaluateSource(guanineOn).diagnostics.find((item) => item.code === 'W-RS-CLASS').severity, 'warning');

  const adenineOff = [
    'riboswitch a {',
    '  type: "adenine"',
    '  mechanism: "translational_OFF"',
    '}',
  ].join('\n');
  assert.equal(codes(adenineOff).includes('W-RS-CLASS'), true, messages(adenineOff));

  const lysineOn = [
    'riboswitch lys {',
    '  type: "lysine"',
    '  mechanism: "translational_ON"',
    '}',
  ].join('\n');
  assert.equal(codes(lysineOn).includes('W-RS-CLASS'), true, messages(lysineOn));
  assert.match(messages(lysineOn), /Grundy/);

  const theoOff = CLEAN.replace('translational_ON', 'translational_OFF');
  assert.equal(codes(theoOff).includes('W-RS-CLASS'), false, messages(theoOff));
});

test('mechanism arrows are read without stripping the arrow first', () => {
  ['OFF->ON', 'OFF→ON', 'OFF>ON'].forEach((mech) => {
    const text = [
      'riboswitch g {',
      '  type: "guanine"',
      '  mechanism: "' + mech + '"',
      '}',
    ].join('\n');
    assert.equal(codes(text).includes('W-RS-CLASS'), true, mech + ' ' + messages(text));
  });

  const theo = CLEAN.replace('translational_ON', 'OFF->ON');
  assert.equal(codes(theo).includes('W-RS-CLASS'), false, messages(theo));
  assert.equal(codes(theo).includes('W-RS-MECH'), false, messages(theo));
});

test('kd and dynamic_range must be positive numbers and invalid values are not rewritten', () => {
  ['0', '-0.1', 'abc', '1.2.3', '0.0'].forEach((raw) => {
    const text = CLEAN.replace('kd: 0.1', 'kd: ' + raw);
    const found = codes(text);
    assert.equal(found.includes('W-RS-KD'), true, raw + ' ' + messages(text));
    assert.equal(found.includes('I-RS'), false, raw + ' ' + messages(text));
    assert.match(messages(text), new RegExp(raw.replace('.', '\\.')));
  });

  ['0', '-20', 'nope', '2.5.1'].forEach((raw) => {
    const text = CLEAN.replace('dynamic_range: 20', 'dynamic_range: ' + raw);
    assert.equal(codes(text).includes('W-RS-RANGE'), true, raw + ' ' + messages(text));
    assert.equal(codes(text).includes('I-RS'), false, raw + ' ' + messages(text));
  });

  assert.equal(codes(CLEAN).includes('W-RS-KD'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-RS-RANGE'), false, messages(CLEAN));
});

test('invalid letters emit W-RS-CHARS', () => {
  const bad = CLEAN.replace('}', '  aptamer: "' + THEO + 'X"\n}');
  assert.equal(codes(bad).includes('W-RS-CHARS'), true, messages(bad));
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 47-51', () => {
  const named = [
    'sequence apt = "' + THEO + '"',
    'riboswitch rec {',
    '  type: "theophylline"',
    '  mechanism: "translational_ON"',
    '  aptamer: apt',
    '  kd: 0.1',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredRiboswitch(named), true);
  assert.equal(core.evaluateSource(named).designs[0].aptamer.rna.indexOf('AUACCA') >= 0, true);

  const emptyRef = 'sequence empty_ref = "   "\nriboswitch { aptamer: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nriboswitch { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'riboswitch { aptamer: "rna:   " }', 'riboswitch { sequence: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredRiboswitch(text), false, text);
  });

  const next = ['riboswitch theo', '', '// note', '{', '  type: "theophylline"', '  mechanism: "translational_ON"', '  kd: 0.1', '}'].join('\n');
  assert.equal(core.hasDeclaredRiboswitch(next), true);

  const quoted = 'riboswitch {\n  type: "theophylline"\n  aptamer: "' + THEO.slice(0, 4) + '}' + THEO.slice(4) + '"\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('a bare value stops at the next key and does not swallow the following field', () => {
  const text = 'riboswitch theo {\n  type: theophylline mechanism: translational_ON\n  kd: 0.1 dynamic_range: 20\n}\n';
  const design = core.evaluateSource(text).designs[0];
  assert.equal(design.type.text, 'theophylline');
  assert.equal(design.mechanism.text, 'translational_ON');
  assert.equal(design.kd.text, '0.1');
  assert.equal(design.range.text, '20');
  assert.equal(codes(text).includes('I-RS'), true, messages(text));
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-RS'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RiboswitchAudit').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RiboswitchAudit').rule, 52);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/riboswitch-audit-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1126\/science\.7510417/);
  assert.match(file, /10\.1021\/ja048634j/);
  assert.match(file, /SynBioRiboswitchAudit/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /no predice ON\/OFF/);
  assert.match(file, /no calcula Kd/);
  assert.match(file, /no pliega/);
  assert.match(file, /regla 47/);
  assert.match(file, /rna-structure-engine/);
  assert.equal(file.includes('Humanidad'), false);
  assert.equal(file.includes('[AG]CUACCAG'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const prevAt = html.indexOf('panels/base-editor-window-core.js');
  const coreAt = html.indexOf('panels/riboswitch-audit-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > prevAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'RiboswitchAudit');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 52);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 46 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'RiboswitchAudit'), false);

  const samples = [
    CLEAN,
    'riboswitch { type: "caffeine" kd: 0.1 }',
    'let sensor: Riboswitch = sense("HER2")',
    'toehold { sequence: "' + THEO + '" }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'RiboswitchAudit');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'RiboswitchAudit').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('rule 47 and the RNA folder still ignore a riboswitch block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const text = CLEAN.replace('}', '  aptamer: "' + THEO + '"\n}');
  assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'ToeholdSwitch'), false);
  assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'HammerheadRibozyme'), false);
});
