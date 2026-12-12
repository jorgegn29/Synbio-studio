const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/sigma70-promoter-core.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function promoter(sequence, hostLine) {
  return src([
    'circuit Geometry {',
    hostLine || '  host: "E_coli"',
    '  promoter pCustom {',
    '    sequence: "' + sequence + '"',
    '  }',
    '}',
  ]);
}

function repeat(base, count) {
  return base.repeat(count);
}

function consensus(spacer) {
  return 'TTGACA' + repeat('A', spacer) + 'TATAAT';
}

const LIBRARY = {
  J23100: 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC',
  J23101: 'TTTACAGCTAGCTCAGTCCTAGGTATTATGCTAGC',
  J23106: 'TTTACGGCTAGCTCAGTCCTAGGTATAGTGCTAGC',
  J23118: 'TTGACAGCTAGCTCAGTCCTAGGGATTGTGCTAGC',
  J23119: 'TTGACAGCTAGCTCAGTCCTAGGTATAATGCTAGC',
  R0040: 'TCCCTATCAGTGATAGAGATTGACATCCCTATCAGTGATAGAGATACTGAGCAC',
  R0011: 'AATTGTGAGCGGATAACAATTGACATTGTGAGCGGATAACAAGATACTGAGCACA',
  R0010: 'CAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGACTGGAAAGCGGGCAGTGAGCGCAACGCAATTAATGTGAGTTAGCTCACTCATTAGGCACCCCAGGCTTTACACTTTATGCTTCCGGCTCGTATGTTGTGTGGAATTGTGAGCGGATAACAATTTCACACA',
  pTrc: 'TTGACAATTAATCATCCGGCTCGTATAATGTGTGGAATTGTGAGCGGATAACAATTTCACACAGGAAACAGACC',
  pBAD: 'AAGAAACCAATTGTCCATATTGCATCAGACATTGCCGTCACTGCGTCTTTTACTGGCTCTTCTCGCTAACCAAACCGGTAACCCCGCTTATTAAAAGCATTCTGTAACAAAGCGGGACCAAAGCCATGACAAAAACGCGTAACAAAAGTGTCTATAATCACGGCAGAAAAGTCCACATTGATTATTTGCACGGCGTCACACTTTGCTATGCCATAGCATTTTTATCCATAAGATTAGCGGATCCTACCTGACGCTTTTTATCGCAACTCTCTACTGTTTCTCCATA',
  snippet: 'TGTTTGACAATTAATCATCCGGCTCGTATAATGTGTGG',
  pT7: 'TAATACGACTCACTATAGGG',
};

function walkExamples(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkExamples(full, out);
    else if (/\.(bio|bioscript)$/i.test(entry.name)) out.push(full);
  });
  return out;
}

test('the citations and the heuristic floors are the published ones', () => {
  assert.match(core.HARLEY, /Harley/);
  assert.match(core.HARLEY, /1987/);
  assert.match(core.HARLEY, /92%/);
  assert.match(core.HARLEY, /17±1/);
  assert.match(core.HARLEY, /TTGACA/);
  assert.match(core.HARLEY, /TATAAT/);
  assert.match(core.KLEIN, /Klein/);
  assert.match(core.KLEIN, /10\.1038\/s41598-021-03817-4/);
  assert.match(core.KLEIN, /15 y 19/);
  assert.match(core.MITCHELL, /Mitchell/);
  assert.match(core.MITCHELL, /2003/);
  assert.match(core.MITCHELL, /-15\/-14/);
  assert.match(core.STUDIER, /Studier/);
  assert.match(core.STUDIER, /1986/);
  assert.match(core.STUDIER, /TAATACGACTCACTATA/);
  assert.match(core.HEURISTIC, /heurístic/);
  assert.equal(core.CONSENSUS_35, 'TTGACA');
  assert.equal(core.CONSENSUS_10, 'TATAAT');
  assert.equal(core.SPACER_MIN, 12);
  assert.equal(core.SPACER_MAX, 23);
  assert.equal(core.MIN_EACH, 3);
  assert.equal(core.MIN_TOTAL, 7);
  assert.equal(core.bandOf(17), 'consensus');
  assert.equal(core.bandOf(16), 'consensus');
  assert.equal(core.bandOf(18), 'consensus');
  assert.equal(core.bandOf(15), 'high');
  assert.equal(core.bandOf(19), 'high');
  assert.equal(core.bandOf(14), 'low');
  assert.equal(core.bandOf(20), 'low');
  assert.equal(core.classifyHost('E_coli').kind, 'ecoli');
  assert.equal(core.classifyHost('Escherichia coli K-12').kind, 'ecoli');
  assert.equal(core.classifyHost('ecoli_k12').kind, 'ecoli');
  assert.equal(core.classifyHost('E. coli DH5α').kind, 'ecoli');
  assert.equal(core.classifyHost('DH5alpha').kind, 'ecoli');
  assert.equal(core.classifyHost('S. cerevisiae').kind, 'not-sigma70');
  assert.equal(core.classifyHost('yeast_s288c').kind, 'not-sigma70');
  assert.equal(core.classifyHost('HEK293').kind, 'not-sigma70');
  assert.equal(core.classifyHost('B. subtilis').kind, 'other');
  assert.equal(core.classifyHost('P_putida').kind, 'other');
});

test('a 17 bp consensus spacer is silent and the snippet promoter is that geometry', () => {
  [16, 17, 18].forEach((spacer) => {
    const report = core.evaluateSource(promoter(consensus(spacer)));
    assert.deepEqual(codes(report), [], 'spacer ' + spacer);
    const geometry = report.promoters[0].geometry;
    assert.equal(geometry.located, true);
    assert.equal(geometry.spacer, spacer);
    assert.equal(geometry.m35, 6);
    assert.equal(geometry.m10, 6);
    assert.equal(geometry.band, 'consensus');
  });

  const snippet = core.evaluateSource(promoter(LIBRARY.snippet));
  assert.deepEqual(codes(snippet), []);
  const geometry = snippet.promoters[0].geometry;
  assert.equal(geometry.spacer, 17);
  assert.equal(geometry.position, 4);
  assert.equal(geometry.minus35, 'TTGACA');
  assert.equal(geometry.minus10, 'TATAAT');
  assert.equal(geometry.m35, 6);
  assert.equal(geometry.m10, 6);
  assert.equal(geometry.extended10, false);
});

test('registry promoter literals are not spacer warnings', () => {
  Object.keys(LIBRARY).forEach((name) => {
    const report = core.evaluateSource(promoter(LIBRARY[name]));
    assert.deepEqual(report.diagnostics, [], name);
  });
});

test('a spacer outside 15–19 bp warns, and 15 or 19 bp stays info', () => {
  [12, 14, 20, 23].forEach((spacer) => {
    const report = core.evaluateSource(promoter(consensus(spacer)));
    assert.deepEqual(codes(report), ['W-SIGMA-SPACER'], 'spacer ' + spacer);
    const warning = report.diagnostics[0];
    assert.equal(warning.severity, 'warning');
    assert.equal(warning.spacer, spacer);
    assert.equal(warning.position, 1);
    assert.equal(warning.minus35, 'TTGACA');
    assert.equal(warning.minus10, 'TATAAT');
    assert.equal(warning.line, 4);
    assert.match(warning.message, /W-SIGMA-SPACER/);
    assert.match(warning.message, /pCustom/);
    assert.match(warning.message, new RegExp(spacer + ' bp'));
    assert.match(warning.message, /aviso, no un error/);
    assert.match(warning.message, /Harley/);
    assert.match(warning.message, /Klein/);
    assert.match(warning.message, /heurístic/);
    assert.match(warning.message, /no es un modelo de expresión/);
    assert.equal(warning.message.includes('W-SIGMA-SPACER: el promotor pCustom'), true);
  });

  [15, 19].forEach((spacer) => {
    const report = core.evaluateSource(promoter(consensus(spacer)));
    assert.deepEqual(codes(report), ['I-SIGMA-SPACER'], 'spacer ' + spacer);
    const info = report.diagnostics[0];
    assert.equal(info.severity, 'info');
    assert.equal(info.spacer, spacer);
    assert.match(info.message, /informativo, no un aviso de fallo/);
    assert.match(info.message, /Harley/);
    assert.match(info.message, /Klein/);
  });
});

test('the extended -10 TG is reported and does not change the band', () => {
  const withTg = core.evaluateSource(promoter('TTGACA' + repeat('A', 11) + 'TGA' + 'TATAAT'));
  assert.deepEqual(codes(withTg), ['W-SIGMA-SPACER']);
  assert.equal(withTg.diagnostics[0].extended10, true);
  assert.equal(withTg.diagnostics[0].spacer, 14);
  assert.match(withTg.diagnostics[0].message, /TG de -15\/-14 está presente/);
  assert.match(withTg.diagnostics[0].message, /Mitchell/);

  const withoutTg = core.evaluateSource(promoter(consensus(14)));
  assert.equal(withoutTg.diagnostics[0].extended10, false);
  assert.equal(withoutTg.diagnostics[0].code, 'W-SIGMA-SPACER');
  assert.match(withoutTg.diagnostics[0].message, /no está presente/);
});

test('a missing host is one info marker and never a spacer warning', () => {
  const missing = core.evaluateSource(src([
    'circuit Geometry {',
    '  promoter pFar {',
    '    sequence: "' + consensus(14) + '"',
    '  }',
    '  promoter pNear {',
    '    sequence: "' + consensus(12) + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(missing), ['I-SIGMA']);
  assert.equal(missing.diagnostics[0].severity, 'info');
  assert.match(missing.diagnostics[0].message, /no hay organism, host ni codon_host/);
  assert.equal(missing.diagnostics[0].message.includes('W-SIGMA-SPACER'), false);

  const later = core.evaluateSource(src([
    'circuit Geometry {',
    '  promoter pCustom {',
    '    sequence: "' + consensus(14) + '"',
    '  }',
    '  organism: "Escherichia coli"',
    '}',
  ]));
  assert.deepEqual(codes(later), ['W-SIGMA-SPACER']);

  const codonHost = core.evaluateSource(promoter(consensus(14), '  codon_host: "E. coli"'));
  assert.deepEqual(codes(codonHost), ['W-SIGMA-SPACER']);
});

test('a non-E. coli host does not receive the E. coli warning', () => {
  const yeast = core.evaluateSource(promoter(consensus(14), '  host: "S. cerevisiae"'));
  assert.deepEqual(yeast.diagnostics, []);

  const human = core.evaluateSource(promoter(consensus(14), '  host: "HEK293"'));
  assert.deepEqual(human.diagnostics, []);

  const subtilis = core.evaluateSource(promoter(consensus(14), '  host: "B. subtilis"'));
  assert.deepEqual(codes(subtilis), ['I-SIGMA']);
  assert.equal(subtilis.diagnostics[0].severity, 'info');
  assert.equal(subtilis.diagnostics[0].spacer, 14);
  assert.match(subtilis.diagnostics[0].message, /no es E\. coli/);
  assert.match(subtilis.diagnostics[0].message, /no se aplican como aviso/);

  const fine = core.evaluateSource(promoter(consensus(17), '  host: "B. subtilis"'));
  assert.deepEqual(fine.diagnostics, []);
});

test('T7, impure literals, and a sequence that is not a promoter stay silent or info', () => {
  const t7 = core.evaluateSource(promoter(LIBRARY.pT7));
  assert.deepEqual(t7.diagnostics, []);
  assert.equal(t7.promoters[0].reason, 't7');
  assert.equal(t7.promoters[0].geometry, null);

  const placeholder = core.evaluateSource(promoter('TTGACA-N17-TATAAT'));
  assert.deepEqual(codes(placeholder), ['I-SIGMA']);
  assert.match(placeholder.diagnostics[0].message, /no es ADN puro/);
  assert.equal(placeholder.diagnostics[0].message.includes('W-SIGMA-SPACER'), false);

  const lowercase = core.evaluateSource(promoter('ttgaca' + repeat('a', 14) + 'tataat'));
  assert.deepEqual(codes(lowercase), ['W-SIGMA-SPACER']);

  const rna = core.evaluateSource(promoter('UUGACA' + repeat('A', 14) + 'UAUAAU'));
  assert.deepEqual(codes(rna), ['W-SIGMA-SPACER']);

  const spaced = core.evaluateSource(promoter('TTGACA ' + repeat('A', 14) + ' TATAAT'));
  assert.equal(core.evaluateSource(promoter(consensus(14))).diagnostics[0].spacer, spaced.diagnostics[0].spacer);

  const gene = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: E_coli',
    '  gene gfp {',
    '    sequence: "' + consensus(14) + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(gene.diagnostics, []);
  assert.equal(gene.promoters.length, 0);

  const loose = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: E_coli',
    '  let promoter: Promoter = pLac',
    '  sequence decoy = "' + consensus(14) + '"',
    '}',
  ]));
  assert.deepEqual(loose.diagnostics, []);

  const declared = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: E_coli',
    '  promoter pCI;',
    '  promoter: pLac',
    '}',
  ]));
  assert.deepEqual(declared.diagnostics, []);
});

test('comments, data literals, named sequences, and module blocks follow the real syntax', () => {
  const commented = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: E_coli',
    '  // promoter pHidden { sequence: "' + consensus(14) + '" }',
    '  /* promoter pBlock { sequence: "' + consensus(12) + '" } */',
    '}',
  ]));
  assert.deepEqual(commented.diagnostics, []);

  const data = core.evaluateSource(src([
    'module Sensor {',
    '  organism: "Escherichia coli"',
    '  promoter pData {',
    '    data: "' + consensus(14) + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(data), ['W-SIGMA-SPACER']);
  assert.equal(data.diagnostics[0].line, 4);

  const named = core.evaluateSource(src([
    'promoter pNamed { sequence core = "' + consensus(20) + '" }',
    'host: ecoli_bl21',
  ]));
  assert.deepEqual(codes(named), ['W-SIGMA-SPACER']);
  assert.equal(named.diagnostics[0].spacer, 20);
  assert.equal(named.diagnostics[0].promoter, 'pNamed');
  assert.equal(named.diagnostics[0].line, 1);
});

test('diagnostics rule 18 publishes Sigma70 markers and the examples stay clean', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(promoter(consensus(14))).filter((item) => item.source === 'Sigma70');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'W-SIGMA-SPACER');
  assert.equal(markers[0].severity, 'warning');
  assert.equal(markers[0].startLine, 4);

  const quiet = diag.runDiagnostics(promoter(consensus(17))).filter((item) => item.source === 'Sigma70');
  assert.deepEqual(quiet, []);

  const examples = walkExamples(path.join(__dirname, '../../examples'), []);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const fromEngine = diag.runDiagnostics(text).filter((item) => item.source === 'Sigma70');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(fromEngine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/sigma70-promoter-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});
