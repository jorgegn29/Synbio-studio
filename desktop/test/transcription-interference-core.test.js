const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/transcription-interference-core.js');
const sim = require('../src/panels/sim-engine.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

test('leakage fractions are the sim-engine registry table', () => {
  const table = sim.PARAMS.terminatorLeakage;
  assert.equal(core.leakageFor('BBa_B0012').key, 'BBa_B0012');
  assert.equal(core.leakageFor('BBa_B0012').leakage, table.BBa_B0012);
  assert.equal(core.leakageFor('B0012').leakage, 0.15);
  assert.equal(core.leakageFor('B0012').weak, true);
  assert.equal(core.leakageFor('BBa_B0015').leakage, table.BBa_B0015);
  assert.equal(core.leakageFor('B0015').leakage, 0.004);
  assert.equal(core.leakageFor('term_B0015').weak, false);
  assert.equal(core.leakageFor('BBa_B0010').leakage, 0.03);
  assert.equal(core.leakageFor('B1002').leakage, 0.05);
  assert.equal(core.leakageFor('B1002').weak, false);
  assert.equal(core.leakageFor('B1006').leakage, 0.10);
  assert.equal(core.leakageFor('B1006').weak, true);
  const unknown = core.leakageFor('term_made_up');
  assert.equal(unknown.recognized, false);
  assert.equal(unknown.usedDefault, true);
  assert.equal(unknown.leakage, table._default);
  assert.equal(unknown.leakage, 0.05);
  assert.equal(core.leakageFor('term_rrnB').key, 'BBa_B0010');
  assert.equal(core.leakageFor('term_T1').key, 'BBa_B0010');
  assert.equal(core.leakageFor('term_rrnB').weak, false);
  assert.equal(core.leakageFor('term_B0015').key, 'BBa_B0015');
});

test('a tandem with BBa_B0012 warns and BBa_B0015 does not', () => {
  const weak = core.evaluateSource(src([
    'circuit Weak {',
    '  promoter: pA',
    '  rbs: B0034',
    '  gene: a',
    '  terminator: BBa_B0012',
    '  promoter: pB',
    '  rbs: B0034',
    '  gene: b',
    '  terminator: BBa_B0015',
    '}',
  ]));
  assert.deepEqual(codes(weak), ['W-TXI-READTHROUGH']);
  const warning = weak.diagnostics[0];
  assert.equal(warning.line, 5);
  assert.equal(warning.severity, 'warning');
  assert.deepEqual(warning.parts, ['pA', 'BBa_B0012', 'pB']);
  assert.match(warning.message, /pA \(línea 2, gen a\)/);
  assert.match(warning.message, /pB \(línea 6, gen b\)/);
  assert.match(warning.message, /0\.15/);
  assert.match(warning.message, /terminatorLeakage/);
  assert.match(warning.message, /registro iGEM/);
  assert.match(warning.message, /no una medida/);
  assert.match(warning.message, /se asume la hebra directa/);
  assert.equal(warning.message.includes('W-TXI-CONVERGENT'), false);
  assert.equal(warning.message.includes('W-TXI-DIVERGENT'), false);

  const strong = core.evaluateSource(src([
    'circuit Strong {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: BBa_B0015',
    '}',
  ]));
  assert.deepEqual(strong.diagnostics, []);
  assert.equal(strong.assumptions.length, 2);
  assert.equal(strong.assumptions[0].code, 'I-TXI');
  assert.match(strong.assumptions[0].message, /hebra directa/);

  const downstreamOnly = core.evaluateSource(src([
    'circuit Tail {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: BBa_B0012',
    '}',
  ]));
  assert.deepEqual(downstreamOnly.diagnostics, []);

  const alone = core.evaluateSource(src([
    'circuit Alone {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: BBa_B0012',
    '}',
  ]));
  assert.deepEqual(alone.diagnostics, []);
});

test('a unit without a terminator reads through into the next unit', () => {
  const result = core.evaluateSource(src([
    'circuit Open {',
    '  promoter: pA',
    '  gene: a',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.deepEqual(codes(result), ['W-TXI-READTHROUGH']);
  const warning = result.diagnostics[0];
  assert.equal(warning.line, 2);
  assert.match(warning.message, /no tiene terminador/);
  assert.match(warning.message, /por completo/);
  assert.match(warning.message, /pA \(línea 2, gen a\)/);
  assert.match(warning.message, /pB \(línea 4, gen b\)/);
  assert.equal(warning.message.includes('terminatorLeakage'), false);
});

test('an unrecognized terminator uses the default leakage', () => {
  const result = core.evaluateSource(src([
    'circuit Default {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: term_made_up',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.deepEqual(codes(result), ['W-TXI-READTHROUGH']);
  assert.match(result.diagnostics[0].message, /no está en la tabla/);
  assert.match(result.diagnostics[0].message, /0\.05/);
  assert.match(result.diagnostics[0].message, /no una medida/);
});

test('convergent units need a declared opposite strand and no bidirectional terminator', () => {
  const hit = core.evaluateSource(src([
    'circuit Convergent {',
    '  promoter pFwd { strand: forward }',
    '  gene: a',
    '  terminator: B1006',
    '  promoter pRev { strand: reverse }',
    '  gene: b',
    '  terminator: B1006',
    '}',
  ]));
  assert.deepEqual(codes(hit), ['W-TXI-CONVERGENT']);
  assert.equal(hit.diagnostics[0].line, 5);
  assert.match(hit.diagnostics[0].message, /pFwd \(línea 2, gen a\)/);
  assert.match(hit.diagnostics[0].message, /pRev \(línea 5, gen b\)/);
  assert.match(hit.diagnostics[0].message, /antisentido/);
  assert.match(hit.diagnostics[0].message, /B1006, B1006/);
  assert.equal(hit.assumptions.length, 0);

  const insulated = core.evaluateSource(src([
    'circuit Insulated {',
    '  promoter pFwd { strand: forward }',
    '  gene: a',
    '  terminator: B0015',
    '  promoter pRev { strand: reverse }',
    '  gene: b',
    '  terminator: B1006',
    '}',
  ]));
  assert.deepEqual(insulated.diagnostics, []);

  const undeclared = core.evaluateSource(src([
    'circuit Assumed {',
    '  promoter pFwd { strand: forward }',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pRev',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.deepEqual(undeclared.diagnostics, []);
  assert.equal(undeclared.assumptions.some((item) => item.parts.includes('pRev')), true);
  assert.equal(codes(undeclared).includes('W-TXI-CONVERGENT'), false);
});

test('divergent promoters are only the declared head-to-head pair with nothing between them', () => {
  const writtenOrder = core.evaluateSource(src([
    'circuit Written {',
    '  promoter pRev { strand: reverse }',
    '  gene: a',
    '  terminator: B0015',
    '  promoter pFwd { strand: forward }',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.equal(codes(writtenOrder).includes('W-TXI-DIVERGENT'), false);
  assert.deepEqual(writtenOrder.diagnostics, []);

  const arrowOrder = core.evaluateSource('pRev(-) -> gen -> B0015 -> pFwd(+)');
  assert.equal(arrowOrder.units.length, 2);
  assert.equal(arrowOrder.units[0].strand, '-');
  assert.equal(arrowOrder.units[0].strandDeclared, true);
  assert.equal(arrowOrder.units[0].terminator, 'B0015');
  assert.equal(codes(arrowOrder).includes('W-TXI-DIVERGENT'), false);

  const hit = core.evaluateSource(src([
    'circuit Divergent {',
    '  promoter pRev { strand: reverse }',
    '  promoter pFwd { strand: forward }',
    '}',
  ]));
  assert.deepEqual(codes(hit), ['W-TXI-DIVERGENT']);
  assert.equal(hit.diagnostics[0].line, 3);
  assert.match(hit.diagnostics[0].message, /pRev \(línea 2\)/);
  assert.match(hit.diagnostics[0].message, /pFwd \(línea 3\)/);
  assert.match(hit.diagnostics[0].message, /cabeza con cabeza/);
  assert.match(hit.diagnostics[0].message, /sin partes entre ellos/);

  const separated = core.evaluateSource(src([
    'circuit Separated {',
    '  promoter pRev { strand: reverse }',
    '  insulator: RiboJ',
    '  promoter pFwd { strand: forward }',
    '}',
  ]));
  assert.deepEqual(separated.diagnostics, []);

  const blankBeforeBrace = core.evaluateSource(src([
    'promoter pRev',
    '',
    '{',
    '  strand: reverse',
    '}',
    'promoter pFwd { strand: forward }',
  ]));
  assert.equal(blankBeforeBrace.units[0].strand, '-');
  assert.equal(blankBeforeBrace.units[0].strandDeclared, true);
  assert.deepEqual(codes(blankBeforeBrace), ['W-TXI-DIVERGENT']);
});

test('a plasmid and an origin close the last unit onto the first', () => {
  const plasmid = core.evaluateSource(src([
    'plasmid pDemo {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: BBa_B0012',
    '}',
  ]));
  assert.equal(plasmid.circular, true);
  assert.deepEqual(codes(plasmid), ['W-TXI-READTHROUGH']);
  assert.match(plasmid.diagnostics[0].message, /Cierre circular/);
  assert.match(plasmid.diagnostics[0].message, /pB \(línea 5, gen b\)/);
  assert.match(plasmid.diagnostics[0].message, /pA \(línea 2, gen a\)/);
  assert.match(plasmid.diagnostics[0].message, /0\.15/);

  const strongPlasmid = core.evaluateSource(src([
    'plasmid pQuiet {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.equal(strongPlasmid.circular, true);
  assert.deepEqual(strongPlasmid.diagnostics, []);

  const origin = core.evaluateSource(src([
    'circuit WithOrigin {',
    '  origin: ColE1',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0012',
    '}',
  ]));
  assert.equal(origin.circular, true);
  assert.deepEqual(codes(origin), ['W-TXI-READTHROUGH']);
  assert.match(origin.diagnostics[0].message, /Cierre circular/);
});

test('comments do not create units or hide a missing terminator', () => {
  const commented = core.evaluateSource(src([
    'circuit Notes {',
    '  // promoter: pA',
    '  // gene: a',
    '  // terminator: BBa_B0012',
    '  // promoter: pB',
    '  /*',
    '  promoter: ghost',
    '  terminator: B0012',
    '  promoter pRev { strand: reverse }',
    '  */',
    '  promoter: pReal',
    '  gene: only',
    '  terminator: B0015',
    '}',
  ]));
  assert.equal(commented.units.length, 1);
  assert.equal(commented.units[0].promoter, 'pReal');
  assert.deepEqual(commented.diagnostics, []);

  const hiddenTerminator = core.evaluateSource(src([
    'circuit Hidden {',
    '  promoter: pA',
    '  gene: a',
    '  // terminator: B0015',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.deepEqual(codes(hiddenTerminator), ['W-TXI-READTHROUGH']);
  assert.match(hiddenTerminator.diagnostics[0].message, /no tiene terminador/);
});

test('repo examples that already terminate with B0015 do not raise a false warning', () => {
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const compiler = fs.readFileSync(path.join(__dirname, '../../examples/repressilator/repressilator.bio'), 'utf8');
  const hello = fs.readFileSync(path.join(__dirname, '../../examples/hello-biology.bio'), 'utf8');
  const guide = fs.readFileSync(path.join(__dirname, '../../examples/crispr-biosafety/designs/egfp-guide.bio'), 'utf8');

  const canvasReport = core.evaluateSource(canvas);
  assert.equal(canvasReport.circular, false);
  assert.equal(canvasReport.units.length, 3);
  assert.deepEqual(canvasReport.units.map((unit) => unit.terminator), ['B0015', 'B0015', 'B0015']);
  assert.deepEqual(canvasReport.diagnostics, []);
  assert.deepEqual(canvasReport.assumptions.map((item) => item.line), [11, 16, 21]);

  assert.deepEqual(core.evaluateSource(compiler).diagnostics, []);
  assert.equal(core.evaluateSource(compiler).units.length, 3);
  assert.deepEqual(core.evaluateSource(hello).diagnostics, []);
  assert.equal(core.evaluateSource(hello).units.length, 1);
  assert.equal(core.evaluateSource(guide).units.length, 1);
  assert.equal(core.evaluateSource(guide).units[0].promoter, 'pLac');
  assert.deepEqual(core.evaluateSource(guide).diagnostics, []);

  const diag = require('../src/panels/bio-diagnostics-engine.js');
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);
  const weak = src([
    'circuit Weak {',
    '  promoter: pA',
    '  gene: a',
    '  terminator: BBa_B0012',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]);
  const markers = diag.runDiagnostics(weak).filter((item) => item.source === 'TxInterference');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'W-TXI-READTHROUGH');
  assert.equal(markers[0].startLine, 4);
  assert.equal(markers.some((item) => item.code === 'I-TXI'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/transcription-interference-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});

test('declared reverse units leak toward the upstream neighbour', () => {
  const result = core.evaluateSource(src([
    'promoter pDown { strand: reverse }',
    'gene: down',
    'terminator: B0015',
    'promoter pUp { strand: reverse }',
    'gene: up',
    'terminator: B0012',
  ]));
  assert.deepEqual(codes(result), ['W-TXI-READTHROUGH']);
  assert.match(result.diagnostics[0].message, /pUp \(línea 4, gen up\)/);
  assert.match(result.diagnostics[0].message, /pDown \(línea 1, gen down\)/);
  assert.match(result.diagnostics[0].message, /0\.15/);
  assert.equal(result.diagnostics[0].message.includes('se asume'), false);
});

test('a gene block uses the promoter and terminator written inside it', () => {
  const result = core.evaluateSource(src([
    'gene lacI { promoter: pTet, rbs: B0034, terminator: B0012 }',
    'gene tetR { promoter: pLac, rbs: B0034, terminator: B0015 }',
  ]));
  assert.equal(result.units.length, 2);
  assert.equal(result.units[0].promoter, 'pTet');
  assert.equal(result.units[0].genes[0], 'lacI');
  assert.equal(result.units[0].terminator, 'B0012');
  assert.deepEqual(codes(result), ['W-TXI-READTHROUGH']);
  assert.match(result.diagnostics[0].message, /pTet/);
  assert.match(result.diagnostics[0].message, /lacI/);
});

test('example files do not raise false transcriptional warnings', () => {
  const lsp = fs.readFileSync(path.join(__dirname, '../../examples/test-lsp-real.bio'), 'utf8');
  const demo = fs.readFileSync(path.join(__dirname, '../../examples/DEMO-complete-circuit.bioscript'), 'utf8');
  const lspReport = core.evaluateSource(lsp);
  const demoReport = core.evaluateSource(demo);
  assert.deepEqual(lspReport.diagnostics, []);
  assert.deepEqual(demoReport.diagnostics, []);
  const arsenic = demoReport.units.find((unit) => unit.promoter === 'pArs' && unit.promoterLine === 64);
  assert.ok(arsenic);
  assert.equal(arsenic.terminator, 'BBa_B0015');
  const mercury = demoReport.units.find((unit) => unit.promoter === 'pMer');
  assert.ok(mercury);
  assert.equal(mercury.terminator, 'BBa_B0010');
});

test('neighbourhood and circular closure stay inside one circuit or module', () => {
  const split = core.evaluateSource(src([
    'circuit First {',
    '  promoter: pA',
    '  gene: a',
    '}',
    'circuit Second {',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
    'module Third {',
    '  promoter: pC',
    '  gene: c',
    '}',
  ]));
  assert.deepEqual(split.diagnostics, []);

  const wrapped = core.evaluateSource(src([
    'circuit Open {',
    '  origin: ColE1',
    '  promoter: pA',
    '  gene: a',
    '  terminator: B0012',
    '}',
    'module Next {',
    '  promoter: pB',
    '  gene: b',
    '  terminator: B0015',
    '}',
  ]));
  assert.equal(wrapped.circular, true);
  assert.deepEqual(codes(wrapped), ['W-TXI-READTHROUGH']);
  assert.match(wrapped.diagnostics[0].message, /Cierre circular/);
  assert.match(wrapped.diagnostics[0].message, /pA \(línea 3, gen a\)/);
  assert.equal(wrapped.diagnostics[0].message.includes('pB'), false);
});

test('let aliases resolve inside arrow chains', () => {
  const quiet = core.evaluateSource(src([
    'circuit Aliased {',
    '  let t: Terminator = term_B0015',
    '  pA -> rbs -> gA -> t',
    '  pB -> rbs -> gB -> B0015',
    '}',
  ]));
  assert.equal(quiet.units.length, 2);
  assert.equal(quiet.units[0].terminator, 'BBa_B0015');
  assert.equal(quiet.units[0].genes.includes('gA'), true);
  assert.deepEqual(quiet.diagnostics, []);

  const weak = core.evaluateSource(src([
    'let t: Terminator = term_B0012',
    'pA -> rbs -> gA -> t',
    'pB -> rbs -> gB -> B0015',
  ]));
  assert.equal(weak.units[0].terminator, 'BBa_B0012');
  assert.deepEqual(codes(weak), ['W-TXI-READTHROUGH']);
  assert.match(weak.diagnostics[0].message, /0\.15/);
  assert.equal(/no tiene terminador/.test(weak.diagnostics[0].message), false);
});

test('terminator block name and registry resolve the part', () => {
  const named = core.evaluateSource(src([
    'promoter pFwd { strand: forward }',
    'gene: a',
    'terminator tA { name: B0012 }',
    'promoter pRev { strand: reverse }',
    'gene: b',
    'terminator tB { name: B0012 }',
  ]));
  assert.equal(named.units[0].terminator, 'B0012');
  assert.equal(named.units[1].terminator, 'B0012');
  assert.equal(codes(named).includes('W-TXI-CONVERGENT'), false);

  const tandem = core.evaluateSource(src([
    'promoter: pA',
    'gene: a',
    'terminator tA { registry: BBa_B0012 }',
    'promoter: pB',
    'gene: b',
    'terminator: B0015',
  ]));
  assert.equal(tandem.units[0].terminator, 'BBa_B0012');
  assert.deepEqual(codes(tandem), ['W-TXI-READTHROUGH']);
  assert.match(tandem.diagnostics[0].message, /0\.15/);
  assert.match(tandem.diagnostics[0].message, /BBa_B0012/);
});

test('empty and malformed sources do not throw', () => {
  [undefined, null, '', '   ', '{', 'promoter:', '/*', '{{{', 'circuit {', 42, {}, []].forEach((value) => {
    let result = null;
    assert.doesNotThrow(() => {
      result = core.evaluateSource(value);
    });
    assert.ok(result);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.units, []);
    assert.equal(result.circular, false);
  });
});
