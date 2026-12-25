'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/cell-free-txtl-core.js');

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

const CHI = 'GCTGGTGG';
const CHI_RC = 'CCACCAGC';
const LINEAR_SEQ = 'ACGTACGTACGTACGTACGTACGTACGTACGT';
const THREE_CHI = 'AAAA' + CHI + 'TTTT' + CHI_RC + 'GGGG' + CHI + 'CCCC';

const CLEAN = [
  'tx_tl {',
  '  system: E. coli S30 myTXTL',
  '  template: circular',
  '  promoter: J23100',
  '  terminator: B0015',
  '  template_nm: 5',
  '  genes: 1',
  '  duration: 6 h',
  '  format: batch',
  '  temp: 29',
  '}',
].join('\n');

test('clean S30 circular design reports I-TXTL and cites the primary papers', () => {
  const report = core.evaluateSource(CLEAN);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-TXTL']);
  assert.match(report.diagnostics[0].message, /10\.1038\/90802/);
  assert.match(report.diagnostics[0].message, /10\.1002\/bit\.10865/);
  assert.match(report.diagnostics[0].message, /10\.1021\/sb200016s/);
  assert.match(report.diagnostics[0].message, /10\.3791\/50762/);
  assert.match(report.diagnostics[0].message, /10\.1021\/sb400131a/);
  assert.match(report.diagnostics[0].message, /10\.1021\/sb400203p/);
  assert.match(report.diagnostics[0].message, /10\.1021\/acssynbio\.5b00296/);
  assert.match(report.diagnostics[0].message, /10\.1002\/bit\.26333/);
  assert.match(report.diagnostics[0].message, /cinética ODE/);
  assert.equal(core.systemClass('PURE').pure, true);
  assert.equal(core.systemClass('myTXTL').s30, true);
  assert.equal(core.systemClass('germen de trigo').wheat, true);
  assert.equal(core.topologyOf('lineal'), 'linear');
  assert.equal(core.topologyOf('plásmido'), 'circular');
  assert.equal(core.formatOf('diálisis'), 'cecf');
  assert.equal(core.formatOf('lote'), 'batch');
});

test('linear S30 without protection fires W-TXTL-RECBCD; PURE linear stays quiet', () => {
  assert.equal(codes('tx_tl {\n  template: linear\n}\n').includes('W-TXTL-RECBCD'), true);
  assert.equal(codes('txtl {\n  template: pcr\n  system: S30\n}\n').includes('W-TXTL-RECBCD'), true);
  assert.equal(codes('cell_free {\n  template: gblock\n  extract: NEBExpress\n}\n').includes('W-TXTL-RECBCD'), true);
  assert.equal(codes('cellfree {\n  template: lineal\n  protection: GamS + Chi6\n}\n').includes('W-TXTL-RECBCD'), false);
  assert.equal(codes('tx_tl {\n  template: linear\n  gams: true\n}\n').includes('W-TXTL-RECBCD'), false);
  assert.equal(codes('tx_tl {\n  system: PURE\n  template: linear\n  promoter: T7\n}\n').includes('W-TXTL-RECBCD'), false);
  assert.equal(codes('tx_tl {\n  system: PURExpress\n  template: pcr\n  promoter: T7\n}\n').includes('W-TXTL-RECBCD'), false);
  assert.equal(codes(CLEAN).includes('W-TXTL-RECBCD'), false);
});

test('three Chi sites GCTGGTGG or CCACCAGC protect linear S30 DNA', () => {
  assert.equal(core.countChi(THREE_CHI) >= 3, true);
  const protectedSeq = 'tx_tl {\n  template: linear\n  sequence: "' + THREE_CHI + '"\n}\n';
  assert.equal(codes(protectedSeq).includes('W-TXTL-RECBCD'), false);
  const twoChi = 'tx_tl {\n  template: linear\n  sequence: "AAAA' + CHI + 'TTTT' + CHI_RC + 'GGGG"\n}\n';
  assert.equal(core.countChi('AAAA' + CHI + 'TTTT' + CHI_RC + 'GGGG'), 2);
  assert.equal(codes(twoChi).includes('W-TXTL-RECBCD'), true);
  const catalog = 'sequence chi_tpl = "' + THREE_CHI + '"\ntx_tl {\n  template: linear\n  sequence: chi_tpl\n}\n';
  assert.equal(codes(catalog).includes('W-TXTL-RECBCD'), false);
});

test('short linear flanks warn below 150 bp, or below 50 bp with GamS/Chi6', () => {
  assert.equal(codes('tx_tl {\n  template: linear\n  protection: GamS\n  flank_bp: 149\n}\n').includes('W-TXTL-FLANK'), false);
  assert.equal(codes('tx_tl {\n  template: linear\n  flank: 149\n}\n').includes('W-TXTL-FLANK'), true);
  assert.equal(codes('tx_tl {\n  template: linear\n  flank_bp: 150\n  protection: Chi6\n}\n').includes('W-TXTL-FLANK'), false);
  assert.equal(codes('tx_tl {\n  template: linear\n  protection: GamS + Chi6\n  flank_bp: 49\n}\n').includes('W-TXTL-FLANK'), true);
  assert.equal(codes('tx_tl {\n  template: linear\n  protection: GamS + Chi6\n  flank_bp: 50\n}\n').includes('W-TXTL-FLANK'), false);
  assert.equal(codes('tx_tl {\n  system: PURE\n  template: linear\n  promoter: T7\n  flank_bp: 40\n}\n').includes('W-TXTL-FLANK'), false);
});

test('polymerase-promoter mismatches fire W-TXTL-RNAP; S30+T7 with t7_rnap stays clean', () => {
  assert.equal(codes('tx_tl {\n  system: PURE\n  promoter: J23100\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: PURExpress\n  promoter: sigma70\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: PURE\n  promoter: pLac\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: myTXTL\n  promoter: T7\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: S30\n  promoter: SP6\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: S30\n  promoter: T7\n  t7_rnap: true\n  template: circular\n  terminator: T7term\n}\n').includes('W-TXTL-RNAP'), false);
  assert.equal(codes('tx_tl {\n  system: S30\n  promoter: T7\n  supplement: T7\n}\n').includes('W-TXTL-RNAP'), false);
  assert.equal(codes('tx_tl {\n  system: BL21(DE3) extract\n  promoter: T7\n}\n').includes('W-TXTL-RNAP'), false);
  assert.equal(codes('tx_tl {\n  system: wheat_germ\n  promoter: J23100\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: HeLa\n  promoter: tac\n}\n').includes('W-TXTL-RNAP'), true);
  assert.equal(codes('tx_tl {\n  system: PURE\n  promoter: T7\n}\n').includes('W-TXTL-RNAP'), false);
});

test('circular T7 template without terminator fires W-TXTL-TERM', () => {
  assert.equal(codes('tx_tl {\n  system: PURE\n  template: circular\n  promoter: T7\n  terminator: none\n}\n').includes('W-TXTL-TERM'), true);
  assert.equal(codes('tx_tl {\n  system: PURE\n  template: plasmid\n  promoter: T7\n  terminator: false\n}\n').includes('W-TXTL-TERM'), true);
  assert.equal(codes('tx_tl {\n  system: S30\n  template: circular\n  promoter: T7\n  t7_rnap: true\n  readthrough: true\n}\n').includes('W-TXTL-TERM'), true);
  assert.equal(codes('tx_tl {\n  system: PURE\n  template: plásmido\n  promoter: T7\n  terminator: T7term\n}\n').includes('W-TXTL-TERM'), false);
  assert.equal(codes(CLEAN).includes('W-TXTL-TERM'), false);
});

test('batch load above 20 nM or more than 4 cassettes fires W-TXTL-LOAD', () => {
  assert.equal(codes('tx_tl {\n  template_nm: 21\n  format: batch\n}\n').includes('W-TXTL-LOAD'), true);
  assert.equal(codes('tx_tl {\n  dna_nm: 20\n}\n').includes('W-TXTL-LOAD'), false);
  assert.equal(codes('tx_tl {\n  conc_nm: 20.4\n}\n').includes('W-TXTL-LOAD'), false);
  assert.equal(codes('tx_tl {\n  genes: 5\n}\n').includes('W-TXTL-LOAD'), true);
  assert.equal(codes('tx_tl {\n  cassettes: 4\n}\n').includes('W-TXTL-LOAD'), false);
  assert.equal(codes('tx_tl {\n  genes: GFP, RFP, LacI, TetR, cI\n}\n').includes('W-TXTL-LOAD'), true);
  assert.equal(codes('tx_tl {\n  template_nm: 25\n  format: cecf\n}\n').includes('W-TXTL-LOAD'), false);
});

test('batch longer than 8 h warns; CECF longer than 8 h stays quiet', () => {
  assert.equal(codes('tx_tl {\n  duration: 9 h\n  format: batch\n}\n').includes('W-TXTL-BATCH'), true);
  assert.equal(codes('tx_tl {\n  time: 8 h\n}\n').includes('W-TXTL-BATCH'), false);
  assert.equal(codes('tx_tl {\n  duration: 481 min\n}\n').includes('W-TXTL-BATCH'), true);
  assert.equal(codes('tx_tl {\n  duration: 16 h\n  format: cecf\n}\n').includes('W-TXTL-BATCH'), false);
  assert.equal(codes('tx_tl {\n  duration: 12 h\n  format: diálisis\n}\n').includes('W-TXTL-BATCH'), false);
  assert.equal(codes('tx_tl {\n  duration: 10 h\n  mode: continuous\n}\n').includes('W-TXTL-BATCH'), false);
});

test('temperature windows warn outside 22-37 C for S30/PURE and above 30 C for wheat germ', () => {
  assert.equal(codes('tx_tl {\n  temp: 38\n}\n').includes('W-TXTL-TEMP'), true);
  assert.equal(codes('tx_tl {\n  temperature: 21\n  system: PURE\n  promoter: T7\n}\n').includes('W-TXTL-TEMP'), true);
  assert.equal(codes('tx_tl {\n  temp: 37\n}\n').includes('W-TXTL-TEMP'), false);
  assert.equal(codes('tx_tl {\n  temp: 22\n}\n').includes('W-TXTL-TEMP'), false);
  assert.equal(codes('tx_tl {\n  system: wheat_germ\n  temp: 31\n}\n').includes('W-TXTL-TEMP'), true);
  assert.equal(codes('tx_tl {\n  system: germen de trigo\n  temp: 30\n}\n').includes('W-TXTL-TEMP'), false);
  assert.equal(codes('tx_tl {\n  system: wheat_germ\n  temp: 26\n}\n').includes('W-TXTL-TEMP'), false);
});

test('declared disulfides without redox additives fire W-TXTL-REDOX; IAM+GSSG+DsbC stays clean', () => {
  assert.equal(codes('tx_tl {\n  disulfides: true\n}\n').includes('W-TXTL-REDOX'), true);
  assert.equal(codes('tx_tl {\n  bonds: 2\n}\n').includes('W-TXTL-REDOX'), true);
  assert.equal(codes('tx_tl {\n  bonds: >= 1\n}\n').includes('W-TXTL-REDOX'), true);
  assert.equal(codes('tx_tl {\n  system: PURE\n  promoter: T7\n  disulfides: true\n}\n').includes('W-TXTL-REDOX'), true);
  assert.equal(codes('tx_tl {\n  disulfides: true\n  additives: IAM, GSSG/GSH, DsbC\n}\n').includes('W-TXTL-REDOX'), false);
  assert.equal(codes('tx_tl {\n  system: PURE\n  promoter: T7\n  disulfides: true\n  disulfide_enhancer: true\n}\n').includes('W-TXTL-REDOX'), false);
  assert.equal(codes('tx_tl {\n  disulfides: false\n}\n').includes('W-TXTL-REDOX'), false);
});

test('invalid sequence characters warn, and a clean sequence does not', () => {
  assert.equal(codes('tx_tl {\n  sequence: "ACGTACGTNNACGT"\n}\n').includes('W-TXTL-CHARS'), true);
  assert.equal(codes('tx_tl {\n  sequence: "dna: ACGTACGTACGTACGT"\n  template: circular\n  promoter: J23100\n}\n').includes('W-TXTL-CHARS'), false);
  assert.equal(codes(CLEAN).includes('W-TXTL-CHARS'), false);
});

test('catalog references, prefixes, empty separators and next-line braces stay aligned', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const referenced = 'sequence cassette = "' + LINEAR_SEQ + '"\ntx_tl {\n  sequence: cassette\n  template: circular\n  promoter: J23100\n}\n';
  assert.equal(core.hasDeclaredTxTl(referenced), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.EXECUTED);

  const emptyRef = 'sequence empty_ref = "   "\ntx_tl { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ntxtl { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'tx_tl { sequence: "dna:   " }', 'cell_free { system: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredTxTl(text), false, text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.EXECUTED, text);
  });

  const next = ['tx_tl batch', '', '// note', '{', '  system: myTXTL', '  template: circular', '  promoter: J23100', '}'].join('\n');
  assert.equal(core.hasDeclaredTxTl(next), true);
  assert.equal(diag.runDiagnostics(next).some((item) => item.source === 'CellFreeTxTl'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.EXECUTED);

  const commentedBrace = ['cell_free prep', '/* gap */', '{', '  system: PURE', '  promoter: T7', '}'].join('\n');
  assert.equal(core.hasDeclaredTxTl(commentedBrace), true);
});

test('quoted braces and multi-word values keep values intact', () => {
  const quoted = 'tx_tl {\n  sequence: "ACGT}ACGTACGT"\n  template: circular\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].sequence.raw.includes('}'), true);

  function field(text, key) {
    return core.parseSource(text).designs[0][key];
  }
  assert.equal(field('tx_tl {\n  system: E. coli S30 myTXTL\n  promoter: J23100\n}', 'system'), 'E. coli S30 myTXTL');
  assert.equal(field('tx_tl {\n  protection: GamS + Chi6\n  template: linear\n}', 'protection'), 'GamS + Chi6');
  assert.equal(field('tx_tl { system: E. coli S30 myTXTL promoter: J23100 }', 'system'), 'E. coli S30 myTXTL');
  assert.equal(field('tx_tl {\n  additives: IAM, GSSG/GSH, DsbC\n  disulfides: true\n}', 'additives'), 'IAM, GSSG/GSH, DsbC');
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('aav {\n  payload_bp: 3200\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// tx_tl { template: linear }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* txtl { system: PURE } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredTxTl('tx_tl: note\n'), false);

  const hidden = '// tx_tl { template: linear }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'CellFreeTxTl'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'CellFreeTxTl'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'CellFreeTxTl'), []);
  ['W-TXTL-RECBCD', 'CellFreeTxTl', 'cell-free-txtl-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'tx_tl { system: myTXTL template: circular promoter: J23100 terminator: B0015 temp: 29 }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.code === 'I-TXTL'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'CellFreeTxTl').rule, 43);

  const linear = 'tx_tl { template: linear }';
  assert.equal(diag.runDiagnostics(linear).some((item) => item.code === 'W-TXTL-RECBCD'), true);
  assert.equal(coverage.evaluate(linear).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.EXECUTED);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/cell-free-txtl-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/90802/);
  assert.match(file, /10\.1002\/bit\.10865/);
  assert.match(file, /10\.1021\/sb200016s/);
  assert.match(file, /10\.1021\/sb400131a/);
  assert.match(file, /10\.1021\/acssynbio\.5b00296/);
  assert.match(file, /10\.1002\/bit\.26333/);
  assert.match(file, /SynBioCellFreeTxTl/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/cell-free-txtl-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'CellFreeTxTl');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 43);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 43 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'CellFreeTxTl'), false);

  const overlap = 'aav { payload_bp: 3200 }';
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'ViralPack').rule, 42);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'CellFreeTxTl').status, coverage.MISSING);

  const samples = [
    CLEAN,
    linear,
    sameLine,
    'tx_tl { system: PURE template: linear promoter: T7 }',
    'tx_tl { sequence: empty }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'CellFreeTxTl');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'CellFreeTxTl').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});
