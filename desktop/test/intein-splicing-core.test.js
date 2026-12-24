'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/intein-splicing-core.js');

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

const CLEAN = [
  'intein {',
  '  intein: Mxe GyrA',
  '  mode: c_cleavage',
  '  sequence: "CITGDALVALPEGESVRIADIVPGARPNSDNN"',
  '  c_extein: CFN',
  '  inducer: DTT',
  '}',
].join('\n');

const CLEAN_SPLICE = [
  'split_intein npu {',
  '  intein: Npu DnaE',
  '  mode: splicing',
  '  n_intein: "CLSYETEILTVEYGLLPIGKIVEKRIECTVYSVDNNGNIYTQPVAQWHDRGEQEVFEYCLEDGSLIRATKDHKFMTVDGQMLPIDEIFERELDLMRVDNLPN"',
  '  c_intein: "MIKIATRKYLGKQNVYDIGVERDHNFALKNGFIASN"',
  '  c_extein: CFN',
  '}',
].join('\n');

test('clean GyrA design reports I-INT and cites the primary papers', () => {
  const report = core.evaluateSource(CLEAN);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-INT']);
  assert.match(report.diagnostics[0].message, /10\.1146\/annurev\.biochem\.69\.1\.447/);
  assert.match(report.diagnostics[0].message, /10\.1002\/pro\.5560071103/);
  assert.match(report.diagnostics[0].message, /10\.1074\/jbc\.274\.26\.18359/);
  assert.match(report.diagnostics[0].message, /10\.1016\/S0167-4838\(98\)00157-5/);
  assert.match(report.diagnostics[0].message, /10\.1016\/j\.febslet\.2006\.02\.045/);
  assert.match(report.diagnostics[0].message, /10\.1016\/j\.febslet\.2009\.02\.003/);
  assert.match(report.diagnostics[0].message, /heurística de junta/);
  assert.equal(core.inteinOf('GyrA').id, 'Mxe GyrA');
  assert.equal(core.inteinOf('Mxe-GyrA').id, 'Mxe GyrA');
  assert.equal(core.inteinOf('DnaB').id, 'Ssp DnaB');
  assert.equal(core.inteinOf('Npu').id, 'Npu DnaE');
  assert.equal(core.inteinOf('Ssp DnaE').id, 'Ssp DnaE');
  assert.equal(core.inteinOf('DnaE').id, 'DnaE');
  assert.equal(core.inteinOf('Mtu RecA').id, 'Mtu RecA');
  assert.equal(core.inteinOf('RecA').id, 'Mtu RecA');
});

test('unknown intein fires W-INT-UNKNOWN and known aliases stay quiet', () => {
  assert.equal(codes('intein {\n  intein: FakeIntein\n  c_extein: CFN\n}\n').includes('W-INT-UNKNOWN'), true);
  assert.equal(codes('intein {\n  intein: VMA\n}\n').includes('W-INT-UNKNOWN'), true);
  assert.equal(codes('intein {\n  intein: Ssp\n}\n').includes('W-INT-UNKNOWN'), true);
  assert.equal(codes(CLEAN).includes('W-INT-UNKNOWN'), false);
  assert.equal(codes('intein {\n  intein: GyrA\n  c_extein: C\n}\n').includes('W-INT-UNKNOWN'), false);
  assert.equal(codes('self_cleavage {\n  intein: Ssp-DnaB\n  n_extein: G\n}\n').includes('W-INT-UNKNOWN'), false);
  const unknownSplit = 'split_intein {\n  intein: FakeIntein\n  fragment: n\n}\n';
  assert.equal(codes(unknownSplit).includes('W-INT-UNKNOWN'), true);
  assert.equal(codes(unknownSplit).includes('W-INT-SPLIT'), false);
});

test('splicing junction P blocks and C/S/T stay quiet; other residues warn', () => {
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  mode: splicing\n  c_extein: PFN\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: Ssp DnaE\n  plus1: P\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: Mtu RecA\n  c_extein: AKL\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein_splicing {\n  intein: DnaE\n  plus1: G\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  c_extein: CFN\n}\n').includes('W-INT-JUNCTION'), false);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  c_extein: SFN\n}\n').includes('W-INT-JUNCTION'), false);
  assert.equal(codes('intein {\n  intein: Mtu RecA\n  plus1: T\n}\n').includes('W-INT-JUNCTION'), false);
  assert.equal(codes(CLEAN_SPLICE).includes('W-INT-JUNCTION'), false);
});

test('GyrA C-terminal junction warns on P at +1 and on a non-Asn intein C-terminus', () => {
  assert.equal(codes('self_cleavage {\n  intein: Mxe GyrA\n  plus1: P\n  inducer: MESNA\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: GyrA\n  sequence: "CITGDALVALPEGESVRIA"\n  c_extein: C\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes(CLEAN).includes('W-INT-JUNCTION'), false);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  plus1: C\n}\n').includes('W-INT-JUNCTION'), false);
});

test('DnaB first residue and -1 P are junction heuristics', () => {
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  sequence: "ALSYDTEILTVEN"\n}\n').includes('W-INT-JUNCTION'), false);
  assert.equal(codes('intein {\n  intein: DnaB\n  sequence: "GLSYDTEILTVE"\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  n_extein: MKTAP\n}\n').includes('W-INT-JUNCTION'), true);
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  minus1: G\n  sequence: "CLSYDTEILTVEN"\n}\n').includes('W-INT-JUNCTION'), false);
});

test('declared GyrA conditions without thiol fire W-INT-INDUCER; omitted conditions stay quiet', () => {
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  inducer: pH 6.5\n}\n').includes('W-INT-INDUCER'), true);
  assert.equal(codes('intein {\n  intein: GyrA\n  buffer: "20 mM Tris pH 8.5"\n}\n').includes('W-INT-INDUCER'), true);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  cleavage: temperature\n}\n').includes('W-INT-INDUCER'), true);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  inducer: DTT\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  buffer: "50 mM MESNA"\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  thiol: BME\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  c_extein: C\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes(CLEAN).includes('W-INT-INDUCER'), false);
});

test('DnaB thiol-only inducer without pH or temperature fires W-INT-INDUCER', () => {
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  inducer: DTT\n}\n').includes('W-INT-INDUCER'), true);
  assert.equal(codes('intein {\n  intein: DnaB\n  inducer: pH 6.5\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  buffer: "pH 7.0"\n  temp: 25\n}\n').includes('W-INT-INDUCER'), false);
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  n_extein: G\n}\n').includes('W-INT-INDUCER'), false);
});

test('split intein with only one fragment fires W-INT-SPLIT; both fragments stay quiet', () => {
  assert.equal(codes('split_intein {\n  intein: Npu DnaE\n  fragment: n\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), true);
  assert.equal(codes('intein {\n  intein: Ssp DnaE\n  n_intein: "CLSYETEILTVE"\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), true);
  assert.equal(codes('split_intein {\n  intein: Npu DnaE\n  split: true\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), true);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  fragment: c\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), true);
  assert.equal(codes(CLEAN_SPLICE).includes('W-INT-SPLIT'), false);
  assert.equal(codes('split_intein {\n  intein: Npu DnaE\n  n_intein: "CLSY"\n  c_intein: "MIKI"\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), false);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  c_extein: C\n}\n').includes('W-INT-SPLIT'), false);
});

test('oxidizing buffer on thiol-dependent GyrA fires W-INT-REDOX', () => {
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  buffer: "oxidizing GSSG"\n  inducer: DTT\n}\n').includes('W-INT-REDOX'), true);
  assert.equal(codes('intein {\n  intein: GyrA\n  buffer: "H2O2 peroxide"\n}\n').includes('W-INT-REDOX'), true);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  buffer: "50 mM DTT"\n}\n').includes('W-INT-REDOX'), false);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  buffer: oxidizing\n  c_extein: C\n}\n').includes('W-INT-REDOX'), false);
  assert.equal(codes(CLEAN).includes('W-INT-REDOX'), false);
});

test('declared temperature below 4 C or above 42 C fires W-INT-TEMP; 4 and 42 stay quiet', () => {
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  c_extein: C\n  temp: 3\n}\n').includes('W-INT-TEMP'), true);
  assert.equal(codes('intein {\n  intein: Mxe GyrA\n  temperature: 43\n}\n').includes('W-INT-TEMP'), true);
  assert.equal(codes('intein {\n  intein: Ssp DnaB\n  temp: 4\n}\n').includes('W-INT-TEMP'), false);
  assert.equal(codes('intein {\n  intein: Mtu RecA\n  plus1: C\n  temp: 42\n}\n').includes('W-INT-TEMP'), false);
  assert.equal(codes('intein {\n  intein: Npu DnaE\n  c_extein: C\n  temp: 37\n}\n').includes('W-INT-TEMP'), false);
  assert.equal(codes(CLEAN).includes('W-INT-TEMP'), false);
});

test('invalid sequence characters warn, and a clean sequence does not', () => {
  assert.equal(codes('intein {\n  sequence: "CITGBDAL"\n  intein: Mxe GyrA\n}\n').includes('W-INT-CHARS'), true);
  assert.equal(codes('intein {\n  sequence: "protein: CITGDALVALPEGESVRIADIVPGARPNSDNA"\n  intein: GyrA\n  c_extein: C\n}\n').includes('W-INT-CHARS'), false);
  assert.equal(codes(CLEAN).includes('W-INT-CHARS'), false);
});

test('catalog references, prefixes, empty separators and next-line braces stay aligned', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const referenced = 'sequence gyra = "CITGDALVALPEGESVRIADIVPGARPNSDNA"\nintein {\n  sequence: gyra\n  intein: Mxe GyrA\n  c_extein: C\n}\n';
  assert.equal(core.hasDeclaredIntein(referenced), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.EXECUTED);

  const emptyRef = 'sequence empty_ref = "   "\nintein { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nsplit_intein { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'intein { sequence: "protein:   " }', 'self_cleavage { intein: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredIntein(text), false, text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.EXECUTED, text);
  });

  const next = ['intein gyra', '', '// note', '{', '  intein: Mxe GyrA', '  c_extein: C', '}'].join('\n');
  assert.equal(core.hasDeclaredIntein(next), true);
  assert.equal(diag.runDiagnostics(next).some((item) => item.source === 'InteinSplicing'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.EXECUTED);

  const commentedBrace = ['self_cleavage prep', '/* gap */', '{', '  intein: Ssp DnaB', '}'].join('\n');
  assert.equal(core.hasDeclaredIntein(commentedBrace), true);
});

test('quoted braces and multi-word values keep values intact', () => {
  const quoted = 'intein {\n  sequence: "CITG}DALVAL"\n  intein: Mxe GyrA\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].sequence.raw.includes('}'), true);

  function field(text, key) {
    return core.parseSource(text).designs[0][key];
  }
  assert.equal(field('intein {\n  intein: Mxe GyrA\n  host: E. coli\n}', 'intein'), 'Mxe GyrA');
  assert.equal(field('intein {\n  host: E. coli BL21\n  intein: GyrA\n}', 'host'), 'E. coli BL21');
  assert.equal(field('intein { intein: Mxe GyrA host: E. coli }', 'intein'), 'Mxe GyrA');
  assert.equal(field('intein {\n  inducer: DTT MESNA\n  intein: GyrA\n}', 'inducer'), 'DTT MESNA');
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// intein { intein: Mxe GyrA }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* split_intein { intein: Npu DnaE } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredIntein('intein: note\n'), false);

  const hidden = '// intein { intein: Mxe GyrA }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'InteinSplicing'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'InteinSplicing'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'InteinSplicing'), []);
  ['W-INT-JUNCTION', 'InteinSplicing', 'intein-splicing-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'intein { intein: Mxe GyrA mode: c_cleavage c_extein: CFN inducer: DTT }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.code === 'I-INT'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'InteinSplicing').rule, 44);

  const junction = 'intein { intein: Npu DnaE plus1: P }';
  assert.equal(diag.runDiagnostics(junction).some((item) => item.code === 'W-INT-JUNCTION'), true);
  assert.equal(coverage.evaluate(junction).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.EXECUTED);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/intein-splicing-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1146\/annurev\.biochem\.69\.1\.447/);
  assert.match(file, /10\.1002\/pro\.5560071103/);
  assert.match(file, /10\.1074\/jbc\.274\.26\.18359/);
  assert.match(file, /10\.1016\/S0167-4838\(98\)00157-5/);
  assert.match(file, /10\.1016\/j\.febslet\.2006\.02\.045/);
  assert.match(file, /10\.1016\/j\.febslet\.2009\.02\.003/);
  assert.match(file, /SynBioInteinSplicing/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/intein-splicing-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'InteinSplicing');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 44);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 40 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'InteinSplicing'), false);

  const overlap = 'cleavage { protease: TEV cargo: "GSSHHHHHH" }';
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'NDegron').rule, 41);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'InteinSplicing').status, coverage.MISSING);

  const samples = [
    CLEAN,
    junction,
    sameLine,
    CLEAN_SPLICE,
    'intein { sequence: empty }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'InteinSplicing');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'InteinSplicing').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});
