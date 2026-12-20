'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/synthesis-feasibility-core.js');

const CLEAN = 'AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAATAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTGGCTGAGCGCCCCCTCAGTCTCGTAGAAGACACCGCGTCTG';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function order(body, head) {
  return (head || 'synthesis') + ' {\n' + body + '\n}\n';
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

function gcSeq(n, gcCount) {
  let out = '';
  let left = gcCount;
  for (let i = 0; i < n; i += 1) {
    const remain = n - i;
    if (left > 0 && (left === remain || i % 2 === 0)) {
      out += i % 4 === 0 ? 'G' : 'C';
      left -= 1;
    } else {
      out += i % 2 === 0 ? 'A' : 'T';
    }
  }
  return out;
}

function longClean(n) {
  let x = 91;
  const alphabet = 'ACGT';
  let seq = '';
  while (seq.length < n) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    seq += alphabet[x % 4];
  }
  return seq.slice(0, n);
}

test('a balanced synthesizable fragment reports only I-SYNTH and declares the limits', () => {
  const text = order('  sequence: "' + CLEAN + '"');
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-SYNTH']);
  assert.equal(report.orders[0].fragments[0].dna, CLEAN);
  assert.match(report.diagnostics[0].message, /dificultad relativa/i);
  assert.match(report.diagnostics[0].message, /3000/);
  assert.match(report.diagnostics[0].message, /termodinámico completo/);
  assert.match(report.diagnostics[0].message, /propietarias/);
  assert.match(report.diagnostics[0].message, /Kosuri/);
  assert.match(report.diagnostics[0].message, /Hughes/);
  assert.equal(core.round1(core.gcPercent(CLEAN)) > 25 && core.round1(core.gcPercent(CLEAN)) < 75, true);

  const named = 'gblock frag1 {\n  seq: ' + CLEAN + '\n}\n';
  assert.deepEqual(codes(named), ['I-SYNTH']);
  const hosted = 'gene_synthesis {\n  sequence: "' + CLEAN + '"\n  organism: Escherichia coli\n}\n';
  const hostedReport = core.evaluateSource(hosted);
  assert.equal(hostedReport.orders[0].host.includes('Escherichia'), true);
  const folded = 'synthesis {\n  sequence: "' + CLEAN + '"\n  host: Escherichia coli K-12\n}\n';
  assert.match(core.evaluateSource(folded).diagnostics.find((item) => item.code === 'I-SYNTH').message, /Escherichia coli K-12/);
  const accent = 'synthesis {\n  sequence: "' + CLEAN + '"\n  host: "Saccharomyces cerevisiáe"\n}\n';
  assert.equal(core.evaluateSource(accent).orders[0].host, 'Saccharomyces cerevisiae');
});

test('GC windows, global GC and the exact 25.0 / 75.0 thresholds use the rounded percent', () => {
  const low = order('  sequence: "' + gcSeq(40, 9) + '"');
  assert.equal(core.round1(core.gcPercent(gcSeq(40, 9))), 22.5);
  assert.equal(codes(low).includes('W-SYNTH-GC'), true);

  const atMin = gcSeq(40, 10);
  assert.equal(core.round1(core.gcPercent(atMin)), 25.0);
  assert.equal(core.gcPercent(atMin) < 25, false);
  assert.equal(codes(order('  sequence: "' + atMin + '"')).includes('W-SYNTH-GC'), false);

  const atMax = gcSeq(40, 30);
  assert.equal(core.round1(core.gcPercent(atMax)), 75.0);
  assert.equal(codes(order('  sequence: "' + atMax + '"')).includes('W-SYNTH-GC'), false);

  const high = gcSeq(40, 31);
  assert.equal(core.round1(core.gcPercent(high)), 77.5);
  assert.equal(codes(order('  sequence: "' + high + '"')).includes('W-SYNTH-GC'), true);

  const windowLow = 'A'.repeat(50) + CLEAN;
  assert.equal(codes(order('  sequence: "' + windowLow + '"')).includes('W-SYNTH-GC'), true);

  const raw = (10 / 40) * 100;
  const rounded = core.round1(raw);
  assert.equal(rounded, 25.0);
  if (rounded < core.GC_MIN || rounded > core.GC_MAX) {
    assert.fail('el valor redondeado 25,0 no debe cruzar el umbral');
  }
});

test('homopolymer, exact-repeat and tandem boundaries sit on the declared integers', () => {
  const at9 = CLEAN.slice(0, 20) + 'A'.repeat(9) + CLEAN.slice(20, 50);
  const at10 = CLEAN.slice(0, 20) + 'A'.repeat(10) + CLEAN.slice(20, 50);
  assert.equal(codes(order('  sequence: "' + at9 + '"')).includes('W-SYNTH-HOMOPOLYMER'), false);
  assert.equal(codes(order('  sequence: "' + at10 + '"')).includes('W-SYNTH-HOMOPOLYMER'), true);

  const gc5 = CLEAN.slice(0, 19) + 'T' + 'G'.repeat(5) + 'A' + CLEAN.slice(20, 50);
  const gc6 = CLEAN.slice(0, 19) + 'T' + 'G'.repeat(6) + 'A' + CLEAN.slice(20, 50);
  assert.equal(codes(order('  sequence: "' + gc5 + '"')).includes('W-SYNTH-HOMOPOLYMER'), false);
  assert.equal(codes(order('  sequence: "' + gc6 + '"')).includes('W-SYNTH-HOMOPOLYMER'), true);

  const motif19 = CLEAN.slice(0, 19);
  const motif20 = CLEAN.slice(0, 20);
  const spacer = 'TTAATTAATTAA';
  const shortRep = motif19 + spacer + CLEAN.slice(30, 60) + spacer + motif19;
  const longRep = motif20 + spacer + CLEAN.slice(30, 60) + spacer + motif20;
  assert.equal(codes(order('  sequence: "' + shortRep + '"')).includes('W-SYNTH-REPEAT'), false);
  assert.equal(codes(order('  sequence: "' + longRep + '"')).includes('W-SYNTH-REPEAT'), true);

  const inv = motif20 + spacer + CLEAN.slice(40, 70) + spacer + motif20.split('').reverse().map((ch) => ({ A: 'T', T: 'A', G: 'C', C: 'G' }[ch])).join('');
  assert.equal(codes(order('  sequence: "' + inv + '"')).includes('W-SYNTH-REPEAT'), true);

  const inverted25 = 'ACGTACCTGGAATTCCGGAATCAGTCTACAGTCATGCTAGCTGACTGATCACTGATTCCGGAATTCCAGGTACGT';
  const invertedHit = core.scanInvertedRepeats(inverted25);
  assert.deepEqual(invertedHit, {
    kind: 'invertida',
    seq: inverted25.slice(0, 25),
    first: 1,
    second: 51,
    length: 25,
  });
  const invertedReport = core.evaluateSource('synthesis { sequence: "' + inverted25 + '" }');
  const invertedMarks = invertedReport.diagnostics.filter((item) => item.code === 'W-SYNTH-REPEAT');
  assert.equal(invertedMarks.length, 1);
  assert.equal(invertedMarks[0].repeat.kind, 'invertida');
  assert.equal(invertedMarks[0].repeat.first, 1);
  assert.equal(invertedMarks[0].repeat.second, 51);
  assert.equal(invertedMarks[0].repeat.length, 25);

  const tandem3 = CLEAN.slice(0, 20) + 'A' + 'CAG'.repeat(3) + 'T' + CLEAN.slice(20, 48);
  const tandem4 = CLEAN.slice(0, 20) + 'A' + 'CAG'.repeat(4) + 'T' + CLEAN.slice(20, 48);
  assert.equal(codes(order('  sequence: "' + tandem3 + '"')).includes('W-SYNTH-TANDEM'), false);
  assert.equal(codes(order('  sequence: "' + tandem4 + '"')).includes('W-SYNTH-TANDEM'), true);
});

test('hairpin ΔG, entropy and dinucleotide gates compare the rounded value with the limit', () => {
  const weak = CLEAN;
  assert.equal(codes(order('  sequence: "' + weak + '"')).includes('W-SYNTH-HAIRPIN'), false);

  const strong = CLEAN.slice(0, 20) + 'GGGGGGGG' + 'AAAA' + 'CCCCCCCC' + CLEAN.slice(20, 50);
  const strongReport = core.evaluateSource(order('  sequence: "' + strong + '"'));
  assert.equal(strongReport.diagnostics.some((item) => item.code === 'W-SYNTH-HAIRPIN'), true);
  const hairpin = strongReport.diagnostics.find((item) => item.code === 'W-SYNTH-HAIRPIN');
  assert.match(hairpin.message, /−8,0|-8,0/);
  const roundedDg = hairpin.hairpin.rounded;
  assert.equal(roundedDg < core.HAIRPIN_DG, true);
  if (!(roundedDg < core.HAIRPIN_DG)) assert.fail('el ΔG redondeado debe quedar por debajo de −8,0');

  assert.equal(core.round1(-8.0) < core.HAIRPIN_DG, false);
  assert.equal(core.round1(-8.04), -8.0);
  assert.equal(core.round1(-8.04) < core.HAIRPIN_DG, false);
  assert.equal(core.round1(-8.06), -8.1);
  assert.equal(core.round1(-8.06) < core.HAIRPIN_DG, true);

  const entropyEdge = 'TGGGGGTGGTTGGTGTTCGTGTGTTTTGGTTTCTGTGGGTTTTGGTTGTT';
  assert.equal(entropyEdge.length, 50);
  const entropyReport = core.evaluateSource(order('  sequence: "' + entropyEdge + '"'));
  assert.equal(entropyReport.diagnostics.some((item) => item.code === 'W-SYNTH-COMPLEXITY'), false);
  assert.equal(core.round2(1.197477624140946), 1.2);
  const roundedEntropy = core.round2(1.197477624140946);
  if (roundedEntropy < core.ENTROPY_MIN) assert.fail('1,20 redondeado no debe avisar');
  assert.equal(roundedEntropy < core.ENTROPY_MIN, false);

  const lowEntropy = 'AT'.repeat(25);
  assert.equal(codes(order('  sequence: "' + lowEntropy + '"')).includes('W-SYNTH-COMPLEXITY'), true);

  const biased = 'AAACCCGGGTTT'.repeat(6);
  assert.equal(codes(order('  sequence: "' + biased + '"')).includes('W-SYNTH-DINUC'), true);
  assert.equal(core.round2(1.50) > core.DINUC_BIAS_MAX, false);
  assert.equal(core.round2(1.504) > core.DINUC_BIAS_MAX, false);
  assert.equal(core.round2(1.505) > core.DINUC_BIAS_MAX, true);
});

test('fragment length against 3000 nt is informative and 3000 itself does not raise the assembly note', () => {
  const exact = longClean(3000);
  const over = longClean(3001);
  const exactInfo = core.evaluateSource(order('  sequence: "' + exact + '"')).diagnostics.find((item) => item.code === 'I-SYNTH');
  const overInfo = core.evaluateSource(order('  sequence: "' + over + '"')).diagnostics.find((item) => item.code === 'I-SYNTH');
  assert.match(exactInfo.message, /dentro del tramo típico de 3000/);
  assert.doesNotMatch(exactInfo.message, /por encima de 3000/);
  assert.match(overInfo.message, /por encima de 3000/);
  assert.equal(exact.length > core.FRAGMENT_TYPICAL, false);
  assert.equal(over.length > core.FRAGMENT_TYPICAL, true);
});

test('empty or separator-only sequences stay silent and coverage does not mark EJECUTADA', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  ['synthesis { sequence: "+" }', 'synthesis { sequence: "," }', 'gblock { seq: "  " }', 'synthesis { sequence: "|" }', 'synthesis { }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'SynthesisFeasibility'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'SynthesisFeasibility');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
});

test('empty or separator-only catalog references stay silent and coverage does not mark EJECUTADA', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const reproA = 'sequence empty_ref = "   "\nsynthesis { sequence: empty_ref }\n';
  const reproB = 'sequence sep_ref = " + , | "\nsynthesis { sequence: sep_ref }\n';
  const directSep = 'synthesis { sequence: " + , | " }\n';

  [reproA, reproB, directSep].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'SynthesisFeasibility'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'SynthesisFeasibility');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
  assert.equal(core.evaluateSource(reproB).diagnostics.some((item) => item.code === 'W-SYNTH-CHARS'), false);
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'SynthesisFeasibility');
  }

  const same = 'synthesis s1 {\n  sequence: "' + CLEAN + '"\n}\n';
  const next = ['synthesis s1', '{', '  sequence: "' + CLEAN + '"', '}'].join('\n');
  const blank = ['gblock', '', '{', '  seq: ' + CLEAN, '}'].join('\n');
  const lineComment = ['gene_synthesis g1', '// nota de síntesis', '{', '  dna: "' + CLEAN + '"', '}'].join('\n');
  const blockComment = ['synthesis', '/* nota de síntesis */', '{', '  data: "' + CLEAN + '"', '}'].join('\n');
  const span = ['synthesis frag', '/* nota', '   de síntesis */', '{', '  fragment: "' + CLEAN + '"', '}'].join('\n');
  const tucked = 'synthesis s1 { sequence: "' + CLEAN + '" }';
  const named = 'synthesis { sequence: ' + CLEAN + ' }';

  [same, next, blank, lineComment, blockComment, span, tucked, named].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'I-SYNTH'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'SynthesisFeasibility');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'SynthesisFeasibility');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 34);
  });
  assert.equal(core.evaluateSource(tucked).orders[0].line, 1);
  assert.equal(core.evaluateSource(span).orders[0].name, 'frag');

  const referenced = 'sequence cassette = "' + CLEAN + '"\nsynthesis {\n  sequence: cassette\n}\n';
  assert.equal(published(referenced).some((item) => item.code === 'I-SYNTH'), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'SynthesisFeasibility').status, coverage.EXECUTED);

  const hiddenLine = '// synthesis s1 { sequence: "' + CLEAN + '" }\n';
  const hiddenBlock = ['/*', 'synthesis s1 {', '  sequence: "' + CLEAN + '"', '}', '*/'].join('\n');
  const innerComment = 'synthesis s1 {\n  // sequence: "' + CLEAN + '"\n}\n';
  const noBrace = 'synthesis: cassette\nsequence gfp = "ATG"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + CLEAN + '"\n}\n';
  const fileSeq = 'sequence gfp = "' + CLEAN + '"\n';
  const emptyBlock = 'synthesis s1 {\n  note: hola\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, fileSeq, emptyBlock, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'SynthesisFeasibility').status, coverage.MISSING);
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
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'SynthesisFeasibility');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'SynthesisFeasibility'), []);
  ['W-SYNTH-GC', 'SynthesisFeasibility', 'synthesis-feasibility-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/synthesis-feasibility-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/nmeth\.2918/);
  assert.match(file, /10\.1101\/cshperspect\.a023812/);
  assert.match(file, /10\.1038\/nmeth\.1318/);
  assert.match(file, /10\.1016\/j\.cbpa\.2012\.05\.001/);
  assert.match(file, /Kosuri/);
  assert.match(file, /Hughes/);
  assert.match(file, /Gibson/);
  assert.match(file, /rounded > LIMITE/);
  assert.match(file, /SynBioSynthesisFeasibility/);
  assert.match(file, /normalize\('NFD'\)/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/synthesis-feasibility-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'SynthesisFeasibility');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 34);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 29 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'SynthesisFeasibility'), false);
});
