'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/disulfide-redox-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

const EVEN = 'ACADCEFGHIKLMNPQRSTVWY';
const ODD3 = 'ACADCECGHIK';
const DENSE = 'ACADCECFCGCHCIK';
const VICINAL = 'ACCDEFGHIK';
const LINKER_CYS = 'GGCGGS';

test('healthy oxidizing cytoplasm reports I-SS and cites the primary papers', () => {
  const text = 'disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle T7 Express\n  compartment: cytoplasm\n}\n';
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-SS']);
  assert.match(report.diagnostics[0].message, /10\.1186\/1475-2859-8-26/);
  assert.match(report.diagnostics[0].message, /10\.1186\/s12934-025-02646-8/);
  assert.match(report.diagnostics[0].message, /10\.1186\/1475-2859-11-56/);
  assert.match(report.diagnostics[0].message, /10\.1186\/s12934-016-0419-5/);
  assert.match(report.diagnostics[0].message, /10\.1016\/j\.pep\.2011\.10\.009/);
  assert.match(report.diagnostics[0].message, /3D/);
  assert.equal(core.hostClass('SHuffle T7 Express').bacterial, true);
  assert.equal(core.oxidizingStrain('SHuffle T7 Express'), true);
  assert.equal(core.hasIsomerase('SHuffle T7 Express', 'cytoplasm'), true);
});

test('reducing bacterial cytoplasm warns, including BL21(DE3) pLysS and K-12', () => {
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: E. coli BL21(DE3) pLysS\n}\n').includes('W-SS-REDUCING'), true);
  assert.equal(codes('redox {\n  protein: "' + EVEN + '"\n  strain: K-12\n  compartment: cytoplasm\n}\n').includes('W-SS-REDUCING'), true);
  assert.equal(codes('cysteine {\n  protein: "' + EVEN + '"\n  host: DH5α\n}\n').includes('W-SS-REDUCING'), true);
  assert.equal(codes('oxidative_folding {\n  protein: "' + EVEN + '"\n  host: MG1655\n  compartment: citoplasma\n}\n').includes('W-SS-REDUCING'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: BL21(DE3) pLysS\n}\n').includes('I-SS'), false);
  const hit = core.evaluateSource('disulfide {\n  protein: "' + EVEN + '"\n  host: E. coli BL21(DE3) pLysS\n}\n');
  assert.match(hit.diagnostics.find((item) => item.code === 'W-SS-REDUCING').message, /de Marco/);
});

test('oxidizing strains and compartments are recognized as compatible', () => {
  [
    'SHuffle T7 Express',
    'Origami B(DE3)',
    'Rosetta-gami 2(DE3)',
    'CyDisCo',
  ].forEach((host) => {
    const text = 'disulfide {\n  protein: "' + EVEN + '"\n  host: ' + host + '\n  compartment: cytoplasm\n}\n';
    assert.equal(codes(text).includes('W-SS-REDUCING'), false, host);
    assert.equal(core.oxidizingStrain(host), true, host);
  });
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: BL21(DE3)\n  compartment: periplasm\n}\n').includes('W-SS-REDUCING'), false);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: BL21(DE3)\n  compartment: periplasma\n}\n').includes('W-SS-REDUCING'), false);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: HEK293T\n  compartment: ER\n}\n').includes('W-SS-REDUCING'), false);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: CHO\n  compartment: reticulo\n}\n').includes('W-SS-REDUCING'), false);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: Pichia\n  pathway: secretion\n  signal: alpha\n}\n').includes('W-SS-REDUCING'), false);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: BL21\n  compartment: secreted\n}\n').includes('W-SS-REDUCING'), false);
});

test('declared redox conflicts fire W-SS-CONFLICT', () => {
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle\n  compartment: cytoplasm\n  pathway: periplasm\n}\n').includes('W-SS-CONFLICT'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle\n  compartment: citoplasma\n  pathway: secretion\n}\n').includes('W-SS-CONFLICT'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle\n  bonds: C2-C4\n  environment: reducing\n}\n').includes('W-SS-CONFLICT'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle\n  compartment: cytoplasm\n}\n').includes('W-SS-CONFLICT'), false);
});

test('odd cysteine counts and bond mismatches warn', () => {
  assert.equal(codes('disulfide {\n  protein: "' + ODD3 + '"\n  host: SHuffle\n  compartment: cytoplasm\n}\n').includes('W-SS-ODD'), true);
  assert.equal(codes('disulfide {\n  protein: "ACADCEC"\n  bonds: 1\n  host: SHuffle\n}\n').includes('W-SS-ODD'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  host: SHuffle\n}\n').includes('W-SS-ODD'), false);
  assert.equal(codes('disulfide {\n  protein: "ACDEFG"\n  bonds: 2\n  host: SHuffle\n}\n').includes('W-SS-MISMATCH'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  bonds: 1\n  host: SHuffle\n}\n').includes('W-SS-MISMATCH'), false);
});

test('declared pairs catch out-of-range, non-cysteine and reused positions', () => {
  const seq = 'ACACDEFGHIK';
  assert.equal(codes('disulfide {\n  protein: "' + seq + '"\n  pairs: C2-C99\n  host: SHuffle\n}\n').includes('W-SS-PAIR'), true);
  assert.equal(codes('disulfide {\n  protein: "' + seq + '"\n  pairs: C2-C3\n  host: SHuffle\n}\n').includes('W-SS-PAIR'), true);
  assert.equal(codes('disulfide {\n  protein: "' + seq + '"\n  pairs: C2-C4, C2-C4\n  host: SHuffle\n}\n').includes('W-SS-PAIR'), true);
  assert.equal(codes('disulfide {\n  protein: "' + seq + '"\n  pairs: C2-C4\n  host: SHuffle\n}\n').includes('W-SS-PAIR'), false);
  assert.equal(codes('disulfide {\n  protein: "' + seq + '"\n  bonds: C2-C4 | C2-C4\n  host: SHuffle\n}\n').includes('W-SS-PAIR'), true);
});

test('dense disulfides without isomerase warn; SHuffle, CyDisCo, DsbC and periplasm stay quiet', () => {
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: Origami B(DE3)\n  compartment: cytoplasm\n}\n').includes('W-SS-ISOMERASE'), true);
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: BL21\n  compartment: cytoplasm\n  helpers: DsbA\n}\n').includes('W-SS-ISOMERASE'), true);
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: SHuffle T7 Express\n}\n').includes('W-SS-ISOMERASE'), false);
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: CyDisCo\n}\n').includes('W-SS-ISOMERASE'), false);
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: BL21\n  helpers: DsbC\n  compartment: cytoplasm\n}\n').includes('W-SS-ISOMERASE'), false);
  assert.equal(codes('disulfide {\n  protein: "' + DENSE + '"\n  host: BL21\n  compartment: periplasm\n}\n').includes('W-SS-ISOMERASE'), false);
  assert.equal(core.hasIsomerase('Origami B(DE3)', 'cytoplasm'), false);
  const hit = core.evaluateSource('disulfide {\n  protein: "' + DENSE + '"\n  host: Origami B(DE3)\n  compartment: cytoplasm\n}\n');
  assert.match(hit.diagnostics.find((item) => item.code === 'W-SS-ISOMERASE').message, /Lobstein/);
});

test('linker cysteines, vicinal CC, termini and cleavage neighbours warn without rewriting', () => {
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  linker: "' + LINKER_CYS + '"\n  host: SHuffle\n}\n').includes('W-SS-LINKER'), true);
  assert.equal(codes('disulfide {\n  protein: "' + EVEN + '"\n  linker: GGGGS\n  host: SHuffle\n}\n').includes('W-SS-LINKER'), false);
  assert.equal(codes('disulfide {\n  protein: "' + VICINAL + '"\n  host: SHuffle\n}\n').includes('W-SS-VICINAL'), true);
  assert.equal(codes('disulfide {\n  protein: "CADEFGHIK"\n  host: SHuffle\n}\n').includes('W-SS-VICINAL'), true);
  assert.equal(codes('disulfide {\n  protein: "AAACENLYFQGAAA"\n  cleavage: TEV\n  host: SHuffle\n}\n').includes('W-SS-VICINAL'), true);
  const before = 'disulfide {\n  protein: "' + VICINAL + '"\n  host: SHuffle\n}\n';
  core.evaluateSource(before);
  assert.equal(before.includes(VICINAL), true);
});

test('invalid characters warn, DNA is translated before counting Cys, and short protein prefixes still count C', () => {
  assert.equal(codes('disulfide {\n  protein: "ACDE*"\n  host: SHuffle\n}\n').includes('W-SS-CHARS'), false);
  assert.equal(codes('disulfide {\n  protein: "ACDEJ"\n  host: SHuffle\n}\n').includes('W-SS-CHARS'), true);
  assert.equal(codes('disulfide {\n  dna: "ATGTGTZZZ"\n  host: SHuffle\n}\n').includes('W-SS-CHARS'), true);
  const dna = core.evaluateSource('disulfide {\n  sequence: "dna:ATGTGTAAA"\n  host: SHuffle\n}\n');
  assert.equal(dna.designs[0].sequence.coding, true);
  assert.equal(dna.designs[0].sequence.protein, 'MCK');
  const cds = core.evaluateSource('disulfide {\n  cds: "ATGTGCGCCTAA"\n  host: SHuffle\n}\n');
  assert.equal(cds.designs[0].sequence.protein.indexOf('C') >= 0, true);
  const short = core.evaluateSource('disulfide {\n  protein: "protein: CACA"\n  host: SHuffle\n}\n');
  assert.equal(short.designs[0].sequence.coding, false);
  assert.equal(core.cysPositions(short.designs[0].sequence.protein).length, 2);
  const rna = core.evaluateSource('disulfide {\n  sequence: "rna: AUGUGUAAA"\n  host: SHuffle\n}\n');
  assert.equal(rna.designs[0].sequence.protein, 'MCK');
});

test('catalog references, prefixes, empty separators and next-line braces stay aligned', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const referenced = 'sequence prot = "' + EVEN + '"\ndisulfide {\n  protein: prot\n  host: SHuffle T7 Express\n}\n';
  assert.equal(core.hasDeclaredDisulfide(referenced), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.EXECUTED);

  const emptyRef = 'sequence empty_ref = "   "\ndisulfide { protein: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nredox { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'disulfide { protein: "dna:   " }', 'cysteine { sequence: "protein:   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredDisulfide(text), false, text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.EXECUTED, text);
  });

  const next = ['disulfide ab', '', '// note', '{', '  protein: "' + EVEN + '"', '  host: SHuffle T7 Express', '}'].join('\n');
  assert.equal(core.hasDeclaredDisulfide(next), true);
  assert.equal(diag.runDiagnostics(next).some((item) => item.source === 'DisulfideRedox'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.EXECUTED);

  const commentedBrace = ['redox fold', '/* gap */', '{', '  protein: "' + EVEN + '"', '  host: Origami 2(DE3)', '}'].join('\n');
  assert.equal(core.hasDeclaredDisulfide(commentedBrace), true);
});

test('quoted braces, multi-word hosts and same-line fields keep the host intact', () => {
  const quoted = 'disulfide {\n  protein: "ACA}DEFGHIK"\n  host: SHuffle T7 Express\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].sequence.raw.includes('}'), true);

  function hostOf(text) {
    return core.parseSource(text).designs[0].host;
  }
  assert.equal(hostOf('disulfide {\n  host: E. coli BL21(DE3) pLysS\n  protein: "' + EVEN + '"\n}'), 'E. coli BL21(DE3) pLysS');
  assert.equal(hostOf('disulfide {\n  strain: SHuffle T7 Express\n  protein: "' + EVEN + '"\n}'), 'SHuffle T7 Express');
  assert.equal(hostOf('disulfide { host: Origami B(DE3) protein: "' + EVEN + '" compartment: cytoplasm }'), 'Origami B(DE3)');
  assert.equal(hostOf('disulfide { host: Rosetta-gami 2(DE3) protein: "' + EVEN + '" }'), 'Rosetta-gami 2(DE3)');
});

test('host and compartment classifiers fold accents and accept Spanish tokens', () => {
  assert.equal(core.compartmentKind('periplasma'), 'periplasm');
  assert.equal(core.compartmentKind('citoplasma'), 'cytoplasm');
  assert.equal(core.compartmentKind('retículo'), 'er');
  assert.equal(core.compartmentKind('reticulo'), 'er');
  assert.equal(core.compartmentKind('extracelular'), 'secreted');
  assert.equal(core.hostClass('mamíferos').eukaryote, true);
  assert.equal(core.hostClass('levaduras').kind, 'yeast');
  assert.equal(core.hostClass('plantas').kind, 'plant');
  assert.equal(core.hostClass('HEK293T').kind, 'mammal');
  assert.equal(core.hostClass('CHO').kind, 'mammal');
  assert.equal(core.hostClass('Pichia').kind, 'yeast');
  assert.equal(core.hostClass('E. coli').bacterial, true);
  assert.equal(core.oxidizingStrain('Origami 2(DE3)'), true);
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('fusion {\n  linker: GGGGS\n  part: "' + EVEN + '"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('secretion {\n  peptide: pelB\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// disulfide { protein: "' + EVEN + '" host: BL21 }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* redox { protein: "' + EVEN + '" } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredDisulfide('disulfide: note\n'), false);

  const hidden = '// disulfide { protein: "' + EVEN + '" }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'DisulfideRedox'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'DisulfideRedox'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'DisulfideRedox'), []);
  ['W-SS-REDUCING', 'DisulfideRedox', 'disulfide-redox-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'disulfide { protein: "' + EVEN + '" host: SHuffle T7 Express compartment: cytoplasm }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.code === 'I-SS'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'DisulfideRedox').rule, 40);

  const reducing = 'disulfide { protein: "' + EVEN + '" host: "E. coli BL21(DE3) pLysS" }';
  assert.equal(diag.runDiagnostics(reducing).some((item) => item.code === 'W-SS-REDUCING'), true);
  assert.equal(coverage.evaluate(reducing).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.EXECUTED);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/disulfide-redox-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1186\/1475-2859-8-26/);
  assert.match(file, /10\.1186\/s12934-025-02646-8/);
  assert.match(file, /10\.1186\/1475-2859-11-56/);
  assert.match(file, /10\.1186\/s12934-016-0419-5/);
  assert.match(file, /10\.1016\/j\.pep\.2011\.10\.009/);
  assert.match(file, /SynBioDisulfideRedox/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/disulfide-redox-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'DisulfideRedox');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 40);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 36 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'DisulfideRedox'), false);

  const overlap = 'optics { reporters: sfGFP, mVenus }';
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'ReporterOptics').rule, 39);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'DisulfideRedox').status, coverage.MISSING);
});
