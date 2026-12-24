'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/viral-packaging-core.js');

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

function dna(length, seed) {
  const alphabet = 'ACGT';
  let state = seed || 1;
  let out = '';
  while (out.length < length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out += alphabet[state % 4];
  }
  return out
    .replace(/AATAAA/g, 'AATGAA')
    .replace(/ATTAAA/g, 'ATTGAA')
    .replace(/[CA]AGGT[AG]AGT/g, 'CAGCTAGCT');
}

const CLEAN = [
  'aav {',
  '  payload_bp: 3200',
  '  backbone_bp: 5200',
  '  cloning_strain: Stbl3',
  '  cloning_temp: 30',
  '  elements: ITR, CMV, GFP',
  '}',
].join('\n');

const CLEAN_LENTI = [
  'lentivirus {',
  '  payload_bp: 5000',
  '  cloning_strain: Stbl3',
  '  cloning_temp: 30',
  '  elements: psi, RRE, cPPT, WPRE, EF1a',
  '}',
].join('\n');

test('clean ssAAV design reports I-VIR and cites the primary papers', () => {
  const report = core.evaluateSource(CLEAN);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-VIR']);
  assert.match(report.diagnostics[0].message, /10\.1089\/hum\.1996\.7\.17-2101/);
  assert.match(report.diagnostics[0].message, /PMID:19904234/);
  assert.match(report.diagnostics[0].message, /10\.1089\/104303401753153947/);
  assert.match(report.diagnostics[0].message, /PMC8141603/);
  assert.match(report.diagnostics[0].message, /PMC11320455/);
  assert.match(report.diagnostics[0].message, /10\.3390\/cells15242292/);
  assert.match(report.diagnostics[0].message, /título viral/);
  assert.equal(core.vectorClass('aav', ''), 'ssaav');
  assert.equal(core.vectorClass('scaav', ''), 'scaav');
  assert.equal(core.vectorClass('aav', 'scAAV'), 'scaav');
  assert.equal(core.vectorClass('lentivirus', ''), 'lentivirus');
  assert.equal(core.strainClass('DH5α').unstable, true);
  assert.equal(core.strainClass('Stbl3').stable, true);
});

test('ssAAV oversize, hard limit and undersize without stuffer', () => {
  assert.equal(codes('aav {\n  payload_bp: 4800\n}\n').includes('W-VIR-OVERPACK'), true);
  assert.equal(codes('aav {\n  payload_bp: 4700\n}\n').includes('W-VIR-OVERPACK'), false);
  assert.equal(codes('aav {\n  payload_bp: 5100\n}\n').includes('E-VIR-HARD-LIMIT'), true);
  assert.equal(codes('aav {\n  payload_bp: 5000\n}\n').includes('E-VIR-HARD-LIMIT'), false);
  assert.equal(codes('aav {\n  payload_bp: 2400\n}\n').includes('W-VIR-UNDERPACK'), true);
  assert.equal(codes('aav {\n  payload_bp: 2500\n}\n').includes('W-VIR-UNDERPACK'), false);
  assert.equal(codes('aav {\n  payload_bp: 2400\n  stuffer: true\n}\n').includes('W-VIR-UNDERPACK'), false);
  assert.equal(codes(CLEAN).includes('W-VIR-OVERPACK'), false);
  assert.equal(codes(CLEAN).includes('E-VIR-HARD-LIMIT'), false);
});

test('scAAV and lentivirus/retrovirus packaging limits', () => {
  assert.equal(codes('scaav {\n  payload_bp: 2400\n}\n').includes('W-VIR-OVERPACK'), true);
  assert.equal(codes('scaav {\n  payload_bp: 2300\n}\n').includes('W-VIR-OVERPACK'), false);
  assert.equal(codes('scaav {\n  payload_bp: 2600\n}\n').includes('E-VIR-HARD-LIMIT'), true);
  assert.equal(codes('aav {\n  type: scAAV\n  payload_bp: 2600\n}\n').includes('E-VIR-HARD-LIMIT'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 8600\n}\n').includes('W-VIR-OVERPACK'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 8500\n}\n').includes('W-VIR-OVERPACK'), false);
  assert.equal(codes('lentivirus {\n  payload_bp: 9600\n}\n').includes('E-VIR-HARD-LIMIT'), true);
  assert.equal(codes('retrovirus {\n  insert_bp: 9600\n}\n').includes('E-VIR-HARD-LIMIT'), true);
  assert.equal(codes('viral_vector {\n  type: lentivirus\n  size_bp: 8600\n}\n').includes('W-VIR-OVERPACK'), true);
});

test('short AAV backbone reports I-VIR-BACKBONE-CROSSPACK', () => {
  const hit = codes('aav {\n  payload_bp: 3200\n  backbone_bp: 4200\n  cloning_strain: Stbl3\n  cloning_temp: 30\n}\n');
  assert.equal(hit.includes('I-VIR-BACKBONE-CROSSPACK'), true);
  assert.equal(hit.includes('I-VIR'), true);
  assert.equal(codes(CLEAN).includes('I-VIR-BACKBONE-CROSSPACK'), false);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  backbone_size: 4.2kb\n}\n').includes('I-VIR-BACKBONE-CROSSPACK'), true);
});

test('internal polyA in forward lenti/retro cassettes fires E-VIR-INTERNAL-POLYA', () => {
  assert.equal(codes('lentivirus {\n  sequence: "ACGTACGTACGAATAAACGTACGT"\n}\n').includes('E-VIR-INTERNAL-POLYA'), true);
  assert.equal(codes('retrovirus {\n  sequence: "ACGTACGATTAAACGTACGTACGT"\n}\n').includes('E-VIR-INTERNAL-POLYA'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  elements: psi, RRE, cPPT, WPRE, SV40pA\n}\n').includes('E-VIR-INTERNAL-POLYA'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  elements: psi, RRE, cPPT, WPRE, bGHpA\n}\n').includes('E-VIR-INTERNAL-POLYA'), true);
  assert.equal(codes(CLEAN_LENTI).includes('E-VIR-INTERNAL-POLYA'), false);
  assert.equal(codes(CLEAN).includes('E-VIR-INTERNAL-POLYA'), false);
});

test('inverted lenti/retro cassette fires W-VIR-ANTISENSE-DSRNA', () => {
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  orientation: reverse\n}\n').includes('W-VIR-ANTISENSE-DSRNA'), true);
  assert.equal(codes('retrovirus {\n  payload_bp: 4000\n  orientation: inverted\n}\n').includes('W-VIR-ANTISENSE-DSRNA'), true);
  assert.equal(codes(CLEAN_LENTI).includes('W-VIR-ANTISENSE-DSRNA'), false);
});

test('cryptic splice donors and forward lentiviral introns warn', () => {
  assert.equal(codes('lentivirus {\n  sequence: "ACGTACGTCAGGTAAGTACGTACG"\n}\n').includes('W-VIR-CRYPTIC-SPLICE'), true);
  assert.equal(codes('lentivirus {\n  sequence: "ACGTACGTAAGGTGAGTACGTACG"\n}\n').includes('W-VIR-CRYPTIC-SPLICE'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  intron: chimeric\n}\n').includes('W-VIR-LENTI-INTRON'), true);
  assert.equal(codes(CLEAN_LENTI).includes('W-VIR-CRYPTIC-SPLICE'), false);
  assert.equal(codes(CLEAN_LENTI).includes('W-VIR-LENTI-INTRON'), false);
  assert.equal(codes('aav {\n  sequence: "ACGTACGTCAGGTAAGTACGTACG"\n  payload_bp: 3200\n}\n').includes('W-VIR-CRYPTIC-SPLICE'), false);
});

test('duplicate cassette elements or 45 bp direct repeats fire W-VIR-REPEAT-RECOMB', () => {
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  promoters: EF1a, EF1a\n  elements: psi, RRE, cPPT, WPRE\n}\n').includes('W-VIR-REPEAT-RECOMB'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  elements: ITR, U6, U6, GFP\n}\n').includes('W-VIR-REPEAT-RECOMB'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  linkers: P2A, P2A\n  elements: psi, RRE, cPPT, WPRE\n}\n').includes('W-VIR-REPEAT-RECOMB'), true);
  const motif = 'ACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTACGTA';
  assert.equal(motif.length, 45);
  const repeated = 'aav {\n  sequence: "GGGG' + motif + 'TTTT' + motif + 'CCCC"\n}\n';
  assert.equal(codes(repeated).includes('W-VIR-REPEAT-RECOMB'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  elements: ITR, CMV, GFP, ITR\n}\n').includes('W-VIR-REPEAT-RECOMB'), false);
});

test('RecA+ cloning strains and 37 C warn; Stbl3 at 30 C stays quiet', () => {
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: DH5a\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  strain: DH5α\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  host: TOP10\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: XL1-Blue\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: BL21\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: JM109\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: Stbl2\n}\n').includes('W-VIR-CLONING-STRAIN'), false);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: "NEB Stable"\n}\n').includes('W-VIR-CLONING-STRAIN'), false);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_strain: SURE\n}\n').includes('W-VIR-CLONING-STRAIN'), false);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_temp: 37\n}\n').includes('W-VIR-CLONING-TEMP'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  temp: 37 C\n}\n').includes('W-VIR-CLONING-TEMP'), true);
  assert.equal(codes('aav {\n  payload_bp: 3200\n  cloning_temp: 30\n}\n').includes('W-VIR-CLONING-TEMP'), false);
  assert.equal(codes('cloning_strain: DH5α\ncloning_temp: 37\naav {\n  payload_bp: 3200\n}\n').includes('W-VIR-CLONING-STRAIN'), true);
  assert.equal(codes('cloning_strain: DH5α\ncloning_temp: 37\naav {\n  payload_bp: 3200\n}\n').includes('W-VIR-CLONING-TEMP'), true);
});

test('declared cis lists warn when ITR or lentiviral elements are missing, or WPRE is inverted', () => {
  assert.equal(codes('aav {\n  payload_bp: 3200\n  elements: CMV, GFP\n}\n').includes('W-VIR-MISSING-CIS'), true);
  assert.equal(codes('scaav {\n  payload_bp: 1800\n  cis: CMV, GFP\n}\n').includes('W-VIR-MISSING-CIS'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  elements: EF1a, GFP\n}\n').includes('W-VIR-MISSING-CIS'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  elements: psi, RRE, cPPT, WPRE_inv\n}\n').includes('W-VIR-MISSING-CIS'), true);
  assert.equal(codes('lentivirus {\n  payload_bp: 5000\n  elements: psi, RRE, cPPT, WPRE\n  wpre: inverted\n}\n').includes('W-VIR-MISSING-CIS'), true);
  assert.equal(codes(CLEAN).includes('W-VIR-MISSING-CIS'), false);
  assert.equal(codes(CLEAN_LENTI).includes('W-VIR-MISSING-CIS'), false);
});

test('invalid sequence characters warn, and payload length can come from the resolved sequence', () => {
  assert.equal(codes('aav {\n  sequence: "ACGTACGTNNACGT"\n}\n').includes('W-VIR-CHARS'), true);
  const seq = dna(3200, 7);
  const report = core.evaluateSource('aav {\n  sequence: "' + seq + '"\n  cloning_strain: Stbl3\n  cloning_temp: 30\n}\n');
  assert.equal(report.designs[0].sizeBp, 3200);
  assert.equal(codes(CLEAN).includes('W-VIR-CHARS'), false);
});

test('catalog references, prefixes, empty separators and next-line braces stay aligned', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const referenced = 'sequence cassette = "ACGTACGTACGTACGTACGTACGTACGTACGT"\naav {\n  sequence: cassette\n  payload_bp: 3200\n}\n';
  assert.equal(core.hasDeclaredViral(referenced), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'ViralPack').status, coverage.EXECUTED);

  const emptyRef = 'sequence empty_ref = "   "\naav { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nlentivirus { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'aav { sequence: "dna:   " }', 'viral { payload_bp: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredViral(text), false, text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'ViralPack').status, coverage.EXECUTED, text);
  });

  const next = ['aav pack', '', '// note', '{', '  payload_bp: 3200', '  backbone_bp: 5200', '  cloning_strain: Stbl3', '}'].join('\n');
  assert.equal(core.hasDeclaredViral(next), true);
  assert.equal(diag.runDiagnostics(next).some((item) => item.source === 'ViralPack'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'ViralPack').status, coverage.EXECUTED);

  const commentedBrace = ['scaav pack', '/* gap */', '{', '  payload_bp: 1800', '}'].join('\n');
  assert.equal(core.hasDeclaredViral(commentedBrace), true);
});

test('quoted braces and multi-word strain names keep values intact', () => {
  const quoted = 'aav {\n  sequence: "ACGT}ACGTACGT"\n  payload_bp: 3200\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].sequence.raw.includes('}'), true);

  function field(text, key) {
    return core.parseSource(text).designs[0][key];
  }
  assert.equal(field('aav {\n  cloning_strain: NEB Stable\n  payload_bp: 3200\n}', 'strain'), 'NEB Stable');
  assert.equal(field('viral {\n  type: ssAAV\n  payload_bp: 3200\n}', 'type'), 'ssAAV');
  assert.equal(field('aav { payload_bp: 3200 cloning_strain: NEB Stable }', 'strain'), 'NEB Stable');
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// aav { payload_bp: 3200 }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* lentivirus { payload_bp: 5000 } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredViral('aav: note\n'), false);

  const hidden = '// aav { payload_bp: 3200 }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ViralPack'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'ViralPack').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ViralPack'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'ViralPack'), []);
  ['W-VIR-OVERPACK', 'ViralPack', 'viral-packaging-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'aav { payload_bp: 3200 backbone_bp: 5200 cloning_strain: Stbl3 cloning_temp: 30 elements: ITR, CMV, GFP }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.code === 'I-VIR'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'ViralPack').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'ViralPack').rule, 42);

  const over = 'aav { payload_bp: 5100 }';
  assert.equal(diag.runDiagnostics(over).some((item) => item.code === 'E-VIR-HARD-LIMIT'), true);
  assert.equal(coverage.evaluate(over).inventory.find((item) => item.source === 'ViralPack').status, coverage.EXECUTED);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/viral-packaging-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1089\/hum\.1996\.7\.17-2101/);
  assert.match(file, /PMID:19904234/);
  assert.match(file, /10\.1089\/104303401753153947/);
  assert.match(file, /PMC8141603/);
  assert.match(file, /PMC11320455/);
  assert.match(file, /10\.3390\/cells15242292/);
  assert.match(file, /SynBioViralPack/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/viral-packaging-core.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ViralPack');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 42);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 39 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ViralPack'), false);

  const overlap = 'cleavage { protease: TEV cargo: "GSSHHHHHH" }';
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'NDegron').rule, 41);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'ViralPack').status, coverage.MISSING);
});
