'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/degenerate-codon-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function assay(body, head) {
  return (head || 'mutagenesis ActiveSite') + ' {\n' + body + '\n}\n';
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('NDT and the 22c-trick report exact counts, no warnings, and only I-DEGEN', () => {
  assert.equal(core.expandCodon('NDT').length, 12);
  assert.equal(core.expandCodon('VHG').length, 9);
  assert.deepEqual(core.expandCodon('TGG'), ['TGG']);

  const ndt = assay('  site: "NDT"');
  const ndtReport = core.evaluateSource(ndt);
  assert.deepEqual(ndtReport.diagnostics.map((item) => item.code), ['I-DEGEN']);
  assert.equal(ndtReport.assays[0].sites[0].codonCount, 12);
  assert.equal(ndtReport.assays[0].sites[0].uniqueAA, 12);
  assert.equal(ndtReport.assays[0].sites[0].stopCount, 0);
  assert.equal(ndtReport.assays[0].sites[0].ratio, 1);
  assert.match(ndtReport.diagnostics[0].message, /equimolar/);
  assert.match(ndtReport.diagnostics[0].message, /fosforamiditas/);
  assert.match(ndtReport.diagnostics[0].message, /estabilidad térmica/);
  assert.match(ndtReport.diagnostics[0].message, /Patrick/);

  const trick = assay('  site: "NDT + VHG + TGG"');
  const trickReport = core.evaluateSource(trick);
  assert.deepEqual(trickReport.diagnostics.map((item) => item.code), ['I-DEGEN']);
  assert.equal(trickReport.assays[0].sites[0].codonCount, 22);
  assert.equal(trickReport.assays[0].sites[0].uniqueAA, 20);
  assert.equal(trickReport.assays[0].sites[0].stopCount, 0);
  assert.equal(trickReport.assays[0].sites[0].ratio, 2);
  assert.deepEqual(trickReport.assays[0].sites[0].overlap, []);

  const named = 'saturation lib1 {\n  codon: NDT\n}\n';
  assert.deepEqual(codes(named), ['I-DEGEN']);
  const positioned = 'degenerate d1 {\n  site: Y145 NNK\n}\n';
  assert.equal(core.evaluateSource(positioned).assays[0].sites[0].label, 'Y145');
  assert.equal(core.evaluateSource(positioned).assays[0].sites[0].codonCount, 32);
});

test('NNN and NNK/NNS emit stop and redundancy-bias warnings with the exact percentages', () => {
  const nnn = assay('  codon: NNN');
  const nnnReport = core.evaluateSource(nnn);
  assert.equal(nnnReport.assays[0].sites[0].codonCount, 64);
  assert.equal(nnnReport.assays[0].sites[0].stopCount, 3);
  assert.equal(nnnReport.assays[0].sites[0].ratio, 6);
  assert.equal(nnnReport.diagnostics.some((item) => item.code === 'W-DEGEN-STOP'), true);
  assert.equal(nnnReport.diagnostics.some((item) => item.code === 'W-DEGEN-BIAS'), true);
  assert.match(nnnReport.diagnostics.find((item) => item.code === 'W-DEGEN-STOP').message, /4,69%/);
  assert.match(nnnReport.diagnostics.find((item) => item.code === 'W-DEGEN-BIAS').message, /6:1/);
  assert.match(nnnReport.diagnostics.find((item) => item.code === 'W-DEGEN-STOP').message, /NDT/);
  assert.match(nnnReport.diagnostics.find((item) => item.code === 'W-DEGEN-STOP').message, /22c-trick/);

  ['NNK', 'NNS'].forEach((scheme) => {
    const text = assay('  site: "' + scheme + '"');
    const report = core.evaluateSource(text);
    assert.equal(report.assays[0].sites[0].codonCount, 32, scheme);
    assert.equal(report.assays[0].sites[0].stopCount, 1, scheme);
    assert.equal(report.assays[0].sites[0].ratio, 3, scheme);
    assert.equal(report.diagnostics.some((item) => item.code === 'W-DEGEN-STOP'), true, scheme);
    assert.equal(report.diagnostics.some((item) => item.code === 'W-DEGEN-BIAS'), true, scheme);
    assert.match(report.diagnostics.find((item) => item.code === 'W-DEGEN-STOP').message, /3,13%/);
    assert.match(report.diagnostics.find((item) => item.code === 'W-DEGEN-BIAS').message, /3:1/);
  });
});

test('overlapping mixtures, malformed mixtures, invalid characters and wrong length are marked', () => {
  const overlap = assay('  site: "NNK + TGG"');
  const overlapReport = core.evaluateSource(overlap);
  assert.equal(overlapReport.diagnostics.some((item) => item.code === 'W-DEGEN-OVERLAP'), true);
  assert.match(overlapReport.diagnostics.find((item) => item.code === 'W-DEGEN-OVERLAP').message, /TGG/);
  assert.equal(overlapReport.assays[0].sites[0].overlap.indexOf('TGG') >= 0, true);

  const malformed = assay('  site: "NDT + + VHG"');
  const malformedReport = core.evaluateSource(malformed);
  assert.equal(malformedReport.diagnostics.some((item) => item.code === 'W-DEGEN-CHARS'), true);
  assert.match(malformedReport.diagnostics.find((item) => item.code === 'W-DEGEN-CHARS').message, /vacío|mal formado/);

  const chars = assay('  codon: NNX');
  const charsReport = core.evaluateSource(chars);
  assert.equal(charsReport.diagnostics.some((item) => item.code === 'W-DEGEN-CHARS'), true);
  assert.match(charsReport.diagnostics.find((item) => item.code === 'W-DEGEN-CHARS').message, /X/);

  const short = assay('  site: "NN"');
  assert.equal(codes(short).includes('W-DEGEN-LEN'), true);
  assert.match(core.evaluateSource(short).diagnostics.find((item) => item.code === 'W-DEGEN-LEN').message, /2 letras|no 3/);

  const long = assay('  site: NNKT');
  assert.equal(codes(long).includes('W-DEGEN-LEN'), true);
});

test('combinatorial undersampling and explosion follow the declared budget and selection', () => {
  const two = 'mutagenesis pair {\n  codons: "NNK, NNK"\n  colonies: 100\n}\n';
  const twoReport = core.evaluateSource(two);
  assert.equal(twoReport.assays[0].sites.length, 2);
  assert.equal(twoReport.assays[0].uniqueProduct, 400);
  assert.equal(twoReport.diagnostics.some((item) => item.code === 'W-DEGEN-UNDERSAMPLED'), true);
  const under = twoReport.diagnostics.find((item) => item.code === 'W-DEGEN-UNDERSAMPLED');
  assert.match(under.message, /100/);
  assert.match(under.message, /N_95/);
  assert.equal(twoReport.assays[0].n95 > 100, true);
  assert.equal(twoReport.assays[0].budget < twoReport.assays[0].n95, true);

  const enough = 'mutagenesis pair {\n  site: NNK\n  site: NNK\n  colonies: ' + twoReport.assays[0].n95 + '\n}\n';
  const enoughReport = core.evaluateSource(enough);
  assert.equal(enoughReport.diagnostics.some((item) => item.code === 'W-DEGEN-UNDERSAMPLED'), false);
  assert.equal(enoughReport.assays[0].budget, enoughReport.assays[0].n95);

  const five = 'saturation {\n  sites: "NNK, NNK, NNK, NNK, NNK"\n}\n';
  const fiveReport = core.evaluateSource(five);
  assert.equal(fiveReport.assays[0].uniqueProduct, 3200000);
  assert.equal(fiveReport.diagnostics.some((item) => item.code === 'W-DEGEN-EXPLOSION'), true);
  assert.match(fiveReport.diagnostics.find((item) => item.code === 'W-DEGEN-EXPLOSION').message, /1e5|100000/);

  const facs = 'saturation {\n  sites: "NNK, NNK, NNK, NNK, NNK"\n  selection: facs\n}\n';
  const facsReport = core.evaluateSource(facs);
  assert.equal(facsReport.assays[0].uniqueProduct, 3200000);
  assert.equal(facsReport.diagnostics.some((item) => item.code === 'W-DEGEN-EXPLOSION'), false);

  ['growth', 'phage', 'yeast_display', 'high_throughput'].forEach((sel) => {
    const text = 'mutagenesis {\n  sites: "NNK, NNK, NNK, NNK, NNK"\n  selection: ' + sel + '\n}\n';
    assert.equal(core.evaluateSource(text).diagnostics.some((item) => item.code === 'W-DEGEN-EXPLOSION'), false, sel);
  });
});

test('empty or separator-only sites stay silent and coverage does not mark EJECUTADA', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  ['mutagenesis c8 { site: "+" }', 'mutagenesis c9 { site: "," }', 'saturation { codon: "  " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'DegenerateCodon'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'DegenerateCodon');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'DegenerateCodon');
  }

  const same = 'mutagenesis m1 {\n  site: "NNK"\n}\n';
  const next = ['mutagenesis m1', '{', '  site: "NNK"', '}'].join('\n');
  const blank = ['saturation', '', '{', '  codon: NNK', '}'].join('\n');
  const lineComment = ['degenerate d1', '// nota de saturación', '{', '  site: NNK', '}'].join('\n');
  const blockComment = ['mutagenesis', '/* nota de saturación */', '{', '  codon: NNK', '}'].join('\n');
  const span = ['mutagenesis ActiveSite', '/* nota', '   de saturación */', '{', '  site: NNK', '}'].join('\n');
  const tucked = 'mutagenesis m1 { site: "NNK" }';
  const named = 'saturation { codon: NNK }';

  [same, next, blank, lineComment, blockComment, span, tucked, named].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'W-DEGEN-STOP'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'DegenerateCodon');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'DegenerateCodon');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 33);
  });
  assert.equal(core.evaluateSource(next).diagnostics.find((item) => item.code === 'W-DEGEN-STOP').line, 1);
  assert.equal(core.evaluateSource(tucked).assays[0].line, 1);
  assert.equal(core.evaluateSource(span).assays[0].name, 'ActiveSite');

  const inline = 'mutagenesis m1 { site: "NDT" }';
  assert.deepEqual(published(inline).map((item) => item.code), ['I-DEGEN']);
  assert.equal(coverage.evaluate(inline).inventory.find((item) => item.source === 'DegenerateCodon').status, coverage.EXECUTED);

  const hiddenLine = '// mutagenesis m1 { site: "NNK" }\n';
  const hiddenBlock = ['/*', 'mutagenesis m1 {', '  site: "NNK"', '}', '*/'].join('\n');
  const innerComment = 'mutagenesis m1 {\n  // site: "NNK"\n}\n';
  const noBrace = 'mutagenesis: ActiveSite\nsequence gfp = "ATG"\n';
  const geneOnly = 'gene GFP {\n  sequence: "ATGAAATAA"\n}\n';
  const emptyBlock = 'mutagenesis m1 {\n  note: hola\n}\n';
  const libraryOnly = 'library {\n  scheme: NNK\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, emptyBlock, libraryOnly, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'DegenerateCodon').status, coverage.MISSING);
  });
});

test('examples and parts.json stay silent, and the module does not fetch', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'DegenerateCodon');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'DegenerateCodon'), []);
  ['W-DEGEN-STOP', 'DegenerateCodon', 'degenerate-codon-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/degenerate-codon-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1093\/protein\/gzg057/);
  assert.match(file, /10\.1016\/j\.bioeng\.2004\.11\.002/);
  assert.match(file, /10\.1002\/cbic\.200800298/);
  assert.match(file, /10\.1021\/sb300037w/);
  assert.match(file, /Patrick/);
  assert.match(file, /Bosley/);
  assert.match(file, /Reetz/);
  assert.match(file, /Kille/);
  assert.match(file, /22c-trick/);
  assert.match(file, /equimolar/);
  assert.match(file, /fosforamiditas/);
  assert.match(file, /SynBioDegenerateCodon/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/degenerate-codon-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'DegenerateCodon');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 33);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 45 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'DegenerateCodon'), false);
});
