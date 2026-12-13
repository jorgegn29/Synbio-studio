const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/intrinsic-terminator-core.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function reverseComplement(seq) {
  return core.reverseComplement(seq);
}

function hairpin(stem, loop, tail) {
  return stem + loop + reverseComplement(stem) + tail;
}

function terminator(sequence, hostLine, extra) {
  return src([
    'circuit Geometry {',
    hostLine || '  host: "E_coli"',
    '  terminator tCustom {',
    extra || '',
    '    sequence: "' + sequence + '"',
    '  }',
    '}',
  ].filter((line) => line !== ''));
}

function repeat(base, count) {
  return base.repeat(count);
}

const GOOD = hairpin('GGGG', 'AAA', repeat('T', 15));
const POOR = hairpin('GGGG', 'AAA', repeat('A', 15));
const THREE = hairpin('GGGG', 'AAA', 'TTT' + repeat('A', 12));
const FOUR = hairpin('GGGG', 'AAA', 'TTTT' + repeat('A', 11));
const SHORT_TAIL = hairpin('GGGG', 'AAA', 'TT');
const POLY_T = repeat('T', 30);
const B0010 = 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC';

function walkExamples(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkExamples(full, out);
    else if (/\.(bio|bioscript)$/i.test(entry.name)) out.push(full);
  });
  return out;
}

test('the citations and the published floors are the ones that were read', () => {
  assert.match(core.KINGSFORD, /Kingsford/);
  assert.match(core.KINGSFORD, /2007/);
  assert.match(core.KINGSFORD, /10\.1186\/gb-2007-8-2-r22/);
  assert.match(core.KINGSFORD, /3 a 13/);
  assert.match(core.KINGSFORD, /≥ 4/);
  assert.match(core.KINGSFORD, /−2\.3/);
  assert.match(core.CHEN, /Chen/);
  assert.match(core.CHEN, /2013/);
  assert.match(core.CHEN, /10\.1038\/nmeth\.2515/);
  assert.match(core.CHEN, /3 o menos/);
  assert.match(core.CHEN, /TS ~ 1/);
  assert.match(core.CHEN, /no basta/);
  assert.match(core.CHEN, /no correlaciona/);
  assert.match(core.CARAFA, /Carafa/);
  assert.match(core.CARAFA, /1990/);
  assert.match(core.HEURISTIC, /heurístic/);
  assert.match(core.HEURISTIC, /No es un modelo de TS/);
  assert.equal(core.LOOP_MIN, 3);
  assert.equal(core.LOOP_MAX, 13);
  assert.equal(core.STEM_MIN, 4);
  assert.equal(core.TAIL, 15);
  assert.equal(core.U_FAIL, 3);
  assert.equal(core.SCORE_MAX_TENTHS, -20);
  assert.equal(core.MIN_SPAN, 11);
  assert.equal(core.pairTenths('G', 'C'), -23);
  assert.equal(core.pairTenths('C', 'G'), -23);
  assert.equal(core.pairTenths('A', 'T'), -9);
  assert.equal(core.pairTenths('T', 'A'), -9);
  assert.equal(core.pairTenths('G', 'T'), 13);
  assert.equal(core.pairTenths('A', 'A'), 35);
  const allT = core.uScore(repeat('T', 15));
  const allA = core.uScore(repeat('A', 15));
  assert.ok(Math.abs(allT - (0.9 * (1 - Math.pow(0.9, 15)) / 0.1)) < 1e-9);
  assert.ok(Math.abs(allA - (0.6 * (1 - Math.pow(0.6, 15)) / 0.4)) < 1e-9);
  assert.ok(allT > 7.14 && allT < 7.15);
  assert.ok(allA > 1.49 && allA < 1.5);
  assert.equal(core.classifyHost('E_coli').kind, 'ecoli');
  assert.equal(core.classifyHost('Escherichia coli K-12').kind, 'ecoli');
  assert.equal(core.classifyHost('K-12').kind, 'ecoli');
  assert.equal(core.classifyHost('MG1655').kind, 'ecoli');
  assert.equal(core.classifyHost('BL21(DE3)').kind, 'ecoli');
  assert.equal(core.classifyHost('E. coli DH5α').kind, 'ecoli');
  assert.equal(core.classifyHost('DH5a').kind, 'ecoli');
  assert.equal(core.classifyHost('TOP10').kind, 'ecoli');
  assert.equal(core.classifyHost('DH10B').kind, 'ecoli');
  assert.equal(core.classifyHost('JM109').kind, 'ecoli');
  assert.equal(core.classifyHost('E. coli Nissle 1917').kind, 'ecoli');
  assert.equal(core.classifyHost('S. cerevisiae').kind, 'not-intrinsic');
  assert.equal(core.classifyHost('HEK293').kind, 'not-intrinsic');
  assert.equal(core.classifyHost('B. subtilis').kind, 'other');
});

test('a 4 bp G-C hairpin and 15 T is silent, and the score is the table sum', () => {
  const report = core.evaluateSource(terminator(GOOD));
  assert.deepEqual(codes(report), []);
  const geometry = report.terminators[0].geometry;
  assert.equal(geometry.reason, 'pass');
  assert.equal(geometry.candidate.pairs, 4);
  assert.equal(geometry.candidate.loop, 3);
  assert.equal(geometry.candidate.scoreTenths, -82);
  assert.equal(geometry.candidate.thymines, 15);
  assert.equal(geometry.candidate.complete, true);
  assert.equal(geometry.candidate.end, 11);
  assert.ok(geometry.candidate.uscore > 7);
});

test('the registry rrnB T1 literal BBa_B0010 is not a stem or U-tract warning', () => {
  assert.equal(B0010.length, 80);
  const report = core.evaluateSource(terminator(B0010));
  assert.deepEqual(codes(report), []);
  assert.equal(report.terminators[0].geometry.reason, 'pass');
  assert.ok(report.terminators[0].geometry.candidate.thymines > 3);
});

test('three or fewer T in a complete tail warns, and four stays silent', () => {
  [POOR, THREE].forEach((sequence) => {
    const report = core.evaluateSource(terminator(sequence));
    assert.deepEqual(codes(report), ['W-TERM-UTRACT']);
    const warning = report.diagnostics[0];
    assert.equal(warning.severity, 'warning');
    assert.equal(warning.line, 4);
    assert.equal(warning.terminator, 'tCustom');
    assert.ok(warning.thymines <= 3);
    assert.equal(warning.pairs, 4);
    assert.equal(warning.scoreTenths, -82);
    assert.match(warning.message, /W-TERM-UTRACT/);
    assert.match(warning.message, /aviso, no un error/);
    assert.match(warning.message, /no predice TS/);
    assert.match(warning.message, /Chen/);
    assert.match(warning.message, /Carafa/);
    assert.match(warning.message, /heurístic/);
    assert.equal(warning.message.includes('error:'), false);
  });

  const four = core.evaluateSource(terminator(FOUR));
  assert.deepEqual(codes(four), []);
  assert.equal(four.terminators[0].geometry.candidate.thymines, 4);

  const rna = core.evaluateSource(terminator(GOOD.replace(/T/g, 'U').toLowerCase()));
  assert.deepEqual(codes(rna), []);
  const spaced = core.evaluateSource(terminator('GGGG AAA CCCC ' + repeat('T', 15)));
  assert.deepEqual(codes(spaced), []);
});

test('a run of T with no hairpin warns, and a literal too short to decide does not', () => {
  const bare = core.evaluateSource(terminator(POLY_T));
  assert.deepEqual(codes(bare), ['W-TERM-STEM']);
  const warning = bare.diagnostics[0];
  assert.equal(warning.severity, 'warning');
  assert.match(warning.message, /W-TERM-STEM/);
  assert.match(warning.message, /aviso, no un error/);
  assert.match(warning.message, /no es una predicción de fuerza/);
  assert.match(warning.message, /Kingsford/);
  assert.match(warning.message, /Chen/);

  const tiny = core.evaluateSource(terminator(repeat('T', 10)));
  assert.deepEqual(codes(tiny), ['I-TERM']);
  assert.equal(tiny.diagnostics[0].severity, 'info');
  assert.match(tiny.diagnostics[0].message, /No se decide/);

  const truncated = core.evaluateSource(terminator(SHORT_TAIL));
  assert.deepEqual(codes(truncated), ['I-TERM']);
  assert.equal(truncated.diagnostics[0].severity, 'info');
  assert.match(truncated.diagnostics[0].message, /no llega a 15/);

  const dirty = core.evaluateSource(terminator('GGGGAAA-CCCC' + repeat('A', 15)));
  assert.deepEqual(codes(dirty), ['I-TERM']);
  assert.match(dirty.diagnostics[0].message, /no es ADN puro/);
});

test('host, strand, and block syntax gate the warning', () => {
  const missing = core.evaluateSource(src([
    'circuit Geometry {',
    '  terminator tCustom {',
    '    sequence: "' + POOR + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(missing), ['I-TERM']);
  assert.match(missing.diagnostics[0].message, /no hay organism, host ni codon_host/);
  assert.equal(missing.diagnostics[0].message.includes('W-TERM'), false);

  const later = core.evaluateSource(src([
    'terminator tCustom {',
    '  sequence: "' + POLY_T + '"',
    '}',
    'host: "BL21"',
  ]));
  assert.deepEqual(codes(later), ['W-TERM-STEM']);

  const codonHost = core.evaluateSource(terminator(POOR, '  codon_host: "E. coli"'));
  assert.deepEqual(codes(codonHost), ['W-TERM-UTRACT']);

  ['TOP10', 'DH10B', 'JM109', 'Nissle', 'MG1655', 'DH5α'].forEach((host) => {
    const report = core.evaluateSource(terminator(POOR, '  host: "' + host + '"'));
    assert.deepEqual(codes(report), ['W-TERM-UTRACT'], host);
  });

  const yeast = core.evaluateSource(terminator(POOR, '  host: "S. cerevisiae"'));
  assert.deepEqual(codes(yeast), []);
  const human = core.evaluateSource(terminator(POLY_T, '  host: "HEK293"'));
  assert.deepEqual(codes(human), []);
  const subtilis = core.evaluateSource(terminator(POOR, '  host: "B. subtilis"'));
  assert.deepEqual(codes(subtilis), ['I-TERM']);
  assert.equal(subtilis.diagnostics[0].severity, 'info');
  assert.match(subtilis.diagnostics[0].message, /no es E. coli/);
  assert.equal(subtilis.diagnostics[0].message.includes('W-TERM'), false);
  const fineOther = core.evaluateSource(terminator(GOOD, '  host: "B. subtilis"'));
  assert.deepEqual(codes(fineOther), []);

  const reversed = core.evaluateSource(terminator(GOOD, '  host: "E_coli"', '    strand: -'));
  assert.deepEqual(codes(reversed), ['I-TERM']);
  assert.equal(reversed.terminators[0].strand, '-');
  assert.match(reversed.diagnostics[0].message, /hebra declarada/);

  const forwardAgain = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: "E_coli"',
    '  terminator tFlip {',
    '    strand: reverse',
    '    sequence: "' + reverseComplement(POOR) + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(forwardAgain), ['W-TERM-UTRACT']);
  assert.equal(forwardAgain.diagnostics[0].strand, '-');
});

test('only a terminator-block literal is scored, in the forms the repo already writes', () => {
  const gene = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: "E_coli"',
    '  gene gfp {',
    '    sequence: "' + POOR + '"',
    '  }',
    '  terminator: B0015',
    '}',
  ]));
  assert.deepEqual(gene.diagnostics, []);
  assert.deepEqual(gene.terminators, []);

  const loose = core.evaluateSource(src([
    'host: "E_coli"',
    'sequence orf = "' + POLY_T + '"',
    'terminator: B0015',
  ]));
  assert.deepEqual(loose.diagnostics, []);

  const named = core.evaluateSource(src([
    'module Sensor {',
    '  organism: "Escherichia coli"',
    '  terminator tNamed { sequence core = "' + POOR + '" }',
    '}',
  ]));
  assert.deepEqual(codes(named), ['W-TERM-UTRACT']);
  assert.equal(named.diagnostics[0].terminator, 'tNamed');
  assert.equal(named.diagnostics[0].line, 3);

  const data = core.evaluateSource(src([
    'plasmid Backbone',
    '{',
    '  host: "K-12"',
    '  terminator tData',
    '',
    '  {',
    '    data: "' + POLY_T + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(data), ['W-TERM-STEM']);
  assert.equal(data.diagnostics[0].line, 7);

  const commented = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: E_coli',
    '  // terminator tHidden { sequence: "' + POOR + '" }',
    '  /* terminator tBlock { sequence: "' + POLY_T + '" } */',
    '  terminator tEmpty (efficiency: 0.98) {}',
    '}',
  ]));
  assert.deepEqual(commented.diagnostics, []);

  const unknownStrand = core.evaluateSource(src([
    'circuit Geometry {',
    '  host: "E_coli"',
    '  terminator tOdd {',
    '    strand: both',
    '    sequence: "' + POOR + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(unknownStrand), ['I-TERM']);
  assert.match(unknownStrand.diagnostics[0].message, /hebra/);
});

test('diagnostics rule 19 publishes TermGeom markers and the repo examples stay clean', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(terminator(POOR)).filter((item) => item.source === 'TermGeom');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'W-TERM-UTRACT');
  assert.equal(markers[0].severity, 'warning');
  assert.equal(markers[0].startLine, 4);

  const quiet = diag.runDiagnostics(terminator(GOOD)).filter((item) => item.source === 'TermGeom');
  assert.deepEqual(quiet, []);

  const stem = diag.runDiagnostics(terminator(POLY_T)).filter((item) => item.source === 'TermGeom');
  assert.equal(stem.length, 1);
  assert.equal(stem[0].code, 'W-TERM-STEM');
  assert.equal(stem[0].severity, 'warning');

  const examples = walkExamples(path.join(__dirname, '../../examples'), []);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const fromEngine = diag.runDiagnostics(text).filter((item) => item.source === 'TermGeom');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(fromEngine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const partsPath = path.join(__dirname, '../../web-demo/public/webviews/parts.json');
  const parts = fs.readFileSync(partsPath, 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.equal(parts.includes('"category":"promoter"'), true);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/intrinsic-terminator-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});
