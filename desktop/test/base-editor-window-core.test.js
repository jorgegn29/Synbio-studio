'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/base-editor-window-core.js');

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

const SPACER = 'TTTATTCGTGGATTTATTTA';
const ABE_SPACER = 'GGTTTAGTGGATTTATTTAA';

const CLEAN = [
  'cbe be4 {',
  '  editor: BE4max',
  '  spacer: "' + SPACER + '"',
  '  position: 7',
  '  cas: SpCas9',
  '  pam: NGG',
  '}',
].join('\n');

const CLEAN_ABE = [
  'abe abe710 {',
  '  editor: ABE7.10',
  '  spacer: "' + ABE_SPACER + '"',
  '  position: 6',
  '  cas: SpCas9',
  '  pam: NGG',
  '}',
].join('\n');

test('a declared CBE with the target C inside the window reports I-BE', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-BE'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-BE-WINDOW'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-BE-BYSTANDER'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-BE-CONTEXT'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-BE-PAM'), false, messages(CLEAN));
  assert.match(messages(CLEAN), /Komor/);
  assert.match(messages(CLEAN), /Nature/);
  assert.match(messages(CLEAN), /533/);
  assert.match(messages(CLEAN), /10\.1038\/nature17946/);
  assert.match(messages(CLEAN), /distal al PAM/);
  assert.match(messages(CLEAN), /Sin red/);
  assert.match(messages(CLEAN), /eficiencia/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('a declared ABE7.10 with the target A inside positions 4-7 reports I-BE', () => {
  assert.equal(codes(CLEAN_ABE).includes('I-BE'), true, messages(CLEAN_ABE));
  assert.match(messages(CLEAN_ABE), /Gaudelli/);
  assert.match(messages(CLEAN_ABE), /10\.1038\/nature24644/);
});

test('sgrna, crispr, pegrna, gene, sequence, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('sgrna { spacer: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('crispr { spacer: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('grna { guide: "' + SPACER + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('pegrna { spacer: "' + SPACER + '" pbs: "CGTGCTCAGTCTG" rtt: "ACGTACATCA" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('sequence: "' + SPACER + '"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// cbe { spacer: "' + SPACER + '" position: 7 }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('cbe { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredBaseEditor('base_editor: note\n'), false);

  const hidden = '/* abe { spacer: "' + ABE_SPACER + '" position: 6 } */\n';
  [hidden, 'sgrna g1 { spacer: "' + SPACER + '" }\n', 'gene: GFP\n', 'sequence: "' + SPACER + '"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'BaseEditorWindow'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'BaseEditorWindow').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'BaseEditorWindow'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'BaseEditorWindow'), []);
});

test('a target outside the described window emits W-BE-WINDOW', () => {
  const outside = CLEAN.replace('position: 7', 'position: 2');
  assert.equal(codes(outside).includes('W-BE-WINDOW'), true, messages(outside));
  assert.match(messages(outside), /4/);
  assert.match(messages(outside), /8/);
  assert.match(messages(outside), /distal al PAM/);

  const declared = CLEAN.replace('position: 7', 'position: 7\n  window: 4-8');
  assert.equal(codes(declared).includes('W-BE-WINDOW'), false, messages(declared));

  const noEditor = [
    'base_editor {',
    '  spacer: "' + SPACER + '"',
    '  position: 2',
    '}',
  ].join('\n');
  assert.equal(codes(noEditor).includes('W-BE-WINDOW'), false, messages(noEditor));
});

test('another C inside the CBE window emits W-BE-BYSTANDER', () => {
  const bystander = CLEAN.replace('spacer: "' + SPACER + '"', 'spacer: "TTTCTTCGTGGATTTATTTA"');
  assert.equal(codes(bystander).includes('W-BE-BYSTANDER'), true, messages(bystander));
  assert.match(messages(bystander), /colateral/);
});

test('another A inside the ABE window emits W-BE-BYSTANDER', () => {
  const bystander = CLEAN_ABE.replace('spacer: "' + ABE_SPACER + '"', 'spacer: "GGTTTAATGGATTTATTTAA"');
  assert.equal(codes(bystander).includes('W-BE-BYSTANDER'), true, messages(bystander));
});

test('a G immediately 5-prime of the target C emits W-BE-CONTEXT', () => {
  const gc = CLEAN.replace('spacer: "' + SPACER + '"', 'spacer: "TTTATGCGTCGATTTATTTA"');
  assert.equal(core.evaluateSource(gc).designs[0].spacer.dna.charAt(6), 'C');
  assert.equal(core.evaluateSource(gc).designs[0].spacer.dna.charAt(5), 'G');
  assert.equal(codes(gc).includes('W-BE-CONTEXT'), true, messages(gc));
  assert.match(messages(gc), /GC/);
  assert.match(messages(gc), /Komor/);
});

test('a declared PAM incompatible with the declared Cas emits W-BE-PAM', () => {
  const bad = CLEAN.replace('pam: NGG', 'pam: NNGRRT');
  assert.equal(codes(bad).includes('W-BE-PAM'), true, messages(bad));
  assert.match(messages(bad), /PAM/);

  const sa = CLEAN.replace('cas: SpCas9', 'cas: SaCas9').replace('pam: NGG', 'pam: NNGRRT');
  assert.equal(codes(sa).includes('W-BE-PAM'), false, messages(sa));

  const noCas = CLEAN.replace('  cas: SpCas9\n', '').replace('pam: NGG', 'pam: NNGRRT');
  assert.equal(codes(noCas).includes('W-BE-PAM'), false, messages(noCas));
});

test('invalid letters emit W-BE-CHARS', () => {
  const bad = CLEAN.replace('spacer: "' + SPACER + '"', 'spacer: "' + SPACER + 'X"');
  assert.equal(codes(bad).includes('W-BE-CHARS'), true, messages(bad));
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 47-50', () => {
  const named = [
    'sequence spacerseq = "' + SPACER + '"',
    'base_editing rec {',
    '  editor: BE3',
    '  spacer: spacerseq',
    '  position: 7',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredBaseEditor(named), true);
  assert.equal(core.evaluateSource(named).designs[0].spacer.dna.indexOf(SPACER) >= 0, true);

  const emptyRef = 'sequence empty_ref = "   "\ncbe { spacer: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nabe { spacer: sep_ref }\n';
  [emptyRef, sepRef, 'cbe { spacer: "rna:   " }', 'base_editor { spacer: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredBaseEditor(text), false, text);
  });

  const next = ['cbe hh', '', '// note', '{', '  editor: BE4max', '  spacer: "' + SPACER + '"', '  position: 7', '}'].join('\n');
  assert.equal(core.hasDeclaredBaseEditor(next), true);

  const quoted = 'cbe {\n  spacer: "' + SPACER.slice(0, 4) + '}' + SPACER.slice(4) + '"\n  editor: BE3\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-BE'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'BaseEditorWindow').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'BaseEditorWindow').rule, 51);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/base-editor-window-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/nature17946/);
  assert.match(file, /10\.1038\/nature24644/);
  assert.match(file, /SynBioBaseEditorWindow/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /eficiencia/);
  assert.match(file, /regla 30/);
  assert.match(file, /regla 50/);
  assert.match(file, /off-target/);
  assert.equal(file.includes('Humanidad'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const pegAt = html.indexOf('panels/prime-editing-pegrna-core.js');
  const coreAt = html.indexOf('panels/base-editor-window-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > pegAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'BaseEditorWindow');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 51);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 45 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'BaseEditorWindow'), false);

  const samples = [
    CLEAN,
    'cbe { spacer: "' + SPACER + '" position: 2 editor: BE3 }',
    'sgrna { spacer: "' + SPACER + '" }',
    'pegrna { spacer: "' + SPACER + '" }',
    'gene: GFP',
    'sequence: "' + SPACER + '"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'BaseEditorWindow');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'BaseEditorWindow').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('the opening block names all execute', () => {
  ['base_editor', 'base_editing', 'cbe', 'abe'].forEach((kind) => {
    const editor = kind === 'abe' ? 'ABE7.10' : 'BE4max';
    const spacer = kind === 'abe' ? ABE_SPACER : SPACER;
    const position = kind === 'abe' ? 6 : 7;
    const text = kind + ' {\n  editor: ' + editor + '\n  spacer: "' + spacer + '"\n  position: ' + position + '\n}\n';
    assert.equal(core.hasDeclaredBaseEditor(text), true, kind);
    assert.equal(codes(text).includes('I-BE'), true, kind + ' ' + messages(text));
  });
});

test('edit arrows classify CBE and ABE without an editor field', () => {
  const cbeSpacer = 'TTTTTTCTTTTTTTTTTTTT';
  ['C→T', 'C->T', 'C>T', 'C to T'].forEach((edit) => {
    ['base_editor', 'base_editing'].forEach((kind) => {
      const text = kind + ' x {\n  edit: "' + edit + '"\n  spacer: "' + cbeSpacer + '"\n  position: 2\n}\n';
      const found = codes(text);
      assert.equal(found.includes('I-BE'), false, edit + ' ' + kind + ' ' + messages(text));
      assert.equal(found.includes('W-BE-WINDOW'), true, edit + ' ' + kind + ' ' + messages(text));
      assert.equal(found.includes('W-BE-TARGET'), true, edit + ' ' + kind + ' ' + messages(text));
    });
  });

  const abeSpacer = 'GGGGGGGAGGGGGGGGGGGG';
  ['A→G', 'A->G', 'A>G', 'A to G'].forEach((edit) => {
    ['base_editor', 'base_editing'].forEach((kind) => {
      const text = kind + ' y {\n  edit: "' + edit + '"\n  spacer: "' + abeSpacer + '"\n  position: 2\n}\n';
      const found = codes(text);
      assert.equal(found.includes('I-BE'), false, edit + ' ' + kind + ' ' + messages(text));
      assert.equal(found.includes('W-BE-WINDOW'), true, edit + ' ' + kind + ' ' + messages(text));
      assert.equal(found.includes('W-BE-TARGET'), true, edit + ' ' + kind + ' ' + messages(text));
    });
  });

  const bystander = 'base_editor z {\n  edit: "C→T"\n  spacer: "TTTCTTCGTGGATTTATTTA"\n  position: 7\n}\n';
  assert.equal(codes(bystander).includes('W-BE-BYSTANDER'), true, messages(bystander));
  assert.equal(codes(bystander).includes('I-BE'), false, messages(bystander));

  const gc = 'base_editing g {\n  edit: "C->T"\n  spacer: "TTTATGCGTCGATTTATTTA"\n  position: 7\n}\n';
  assert.equal(codes(gc).includes('W-BE-CONTEXT'), true, messages(gc));
  assert.equal(codes(gc).includes('I-BE'), false, messages(gc));
});

test('position must be a positive integer and invalid values warn instead of being rewritten', () => {
  ['-7', '0', '7.0'].forEach((raw) => {
    const text = CLEAN.replace('position: 7', 'position: ' + raw);
    const found = codes(text);
    assert.equal(found.includes('W-BE-POS'), true, raw + ' ' + messages(text));
    assert.equal(found.includes('I-BE'), false, raw + ' ' + messages(text));
    assert.match(messages(text), /entero positivo/);
    assert.equal(found.includes('W-BE-WINDOW'), false, raw + ' ' + messages(text));
  });

  const ok = CLEAN.replace('position: 7', 'position: 7');
  assert.equal(codes(ok).includes('W-BE-POS'), false, messages(ok));
  assert.equal(codes(ok).includes('I-BE'), true, messages(ok));
});

test('rule 30 and rule 50 still ignore a base-editor block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.source === 'CrisprGuide'), false);
  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.source === 'PrimeEditingPegRna'), false);
});
