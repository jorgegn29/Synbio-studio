'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/signal-peptide-core.js');

const HEALTHY = 'MKKLLLLLLLLAAQA';
const HYDRO_EQ = 'MKKAAALTSTQQAQA';
const HYDRO_LOW = 'MKKAAALSSTQQAQA';
const SHORT_H = 'MKKLLLLQQQQQAQA';
const WEAK_H = 'MKKSSSSSSSSSAAQA';
const CLEAVE_BAD = 'MKKLLLLLLLLDDDKD';
const LEN_45 = 'MKK' + 'L'.repeat(37) + 'AAAQA';
const LEN_46 = 'MKK' + 'L'.repeat(38) + 'AAAQA';
const LEN_14 = 'MKKLLLLLLAAAQA';
const TORA = 'MNNNDLFQASRRRFLAQLGGLTVAGMLGPSLLTPRRATA';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function block(body, head) {
  return (head || 'secretion') + ' {\n' + body + '\n}\n';
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

function dnaOf(aa) {
  const codon = {
    A: 'GCT', C: 'TGC', D: 'GAC', E: 'GAA', F: 'TTC', G: 'GGC', H: 'CAC',
    I: 'ATC', K: 'AAA', L: 'CTG', M: 'ATG', N: 'AAC', P: 'CCG', Q: 'CAG',
    R: 'CGT', S: 'TCT', T: 'ACT', V: 'GTT', W: 'TGG', Y: 'TAC',
  };
  return aa.split('').map((residue) => codon[residue]).join('');
}

test('canonical healthy Sec peptide reports only I-SEC and declares the limits', () => {
  const text = block(
    '  peptide: "' + HEALTHY + '"\n  cargo: "MKTAYIAK"\n  pathway: sec\n  host: "Escherichia coli"',
    'secretion enz1',
  );
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-SEC']);
  assert.equal(report.designs[0].peptide.aa, HEALTHY);
  assert.match(report.diagnostics[0].message, /regiones n\/h\/c/);
  assert.match(report.diagnostics[0].message, /hidrofobicidad media/);
  assert.match(report.diagnostics[0].message, /carga neta/);
  assert.match(report.diagnostics[0].message, /corte predicho/);
  assert.match(report.diagnostics[0].message, /von Heijne/);
  assert.match(report.diagnostics[0].message, /Kyte/);
  assert.match(report.diagnostics[0].message, /red neuronal/);
  assert.match(report.diagnostics[0].message, /eficiencia de secreción/);
  assert.equal(core.hostClass('Escherichia coli'), 'ecoli');

  const named = 'signal {\n  peptide: pelB\n  host: "e. coli"\n  pathway: spi\n}\n';
  assert.deepEqual(codes(named), ['I-SEC']);
  assert.equal(core.evaluateSource(named).designs[0].peptide.named.name, 'pelb');

  const dna = block('  peptide: "' + dnaOf(HEALTHY) + '"\n  pathway: sec\n  host: bacteria');
  assert.equal(core.evaluateSource(dna).designs[0].peptide.kind, 'dna');
  assert.equal(core.evaluateSource(dna).designs[0].peptide.aa, HEALTHY);
  assert.deepEqual(codes(dna), ['I-SEC']);
});

test('short or weakly hydrophobic h-region warns, and a 7 aa core does not', () => {
  assert.equal(codes(block('  peptide: "' + SHORT_H + '"\n  pathway: sec')).includes('W-SEC-HLEN'), true);
  assert.equal(codes(block('  peptide: "' + WEAK_H + '"\n  pathway: sec')).includes('W-SEC-HHYDRO'), true);
  const seven = 'MKKLLLLLLLAAAQA';
  assert.equal(core.findArchitecture(seven).hLen, 7);
  assert.equal(codes(block('  peptide: "' + seven + '"\n  pathway: sec')).includes('W-SEC-HLEN'), false);
  assert.equal(codes(block('  peptide: "' + HEALTHY + '"\n  pathway: sec')).includes('W-SEC-HHYDRO'), false);
});

test('von Heijne (−3,−1) violation warns, and A/G/S/C at both positions does not', () => {
  const bad = core.evaluateSource(block('  peptide: "' + CLEAVE_BAD + '"\n  pathway: sec'));
  assert.equal(bad.diagnostics.some((item) => item.code === 'W-SEC-CLEAVE'), true);
  assert.match(bad.diagnostics.find((item) => item.code === 'W-SEC-CLEAVE').message, /−3/);
  assert.equal(core.cleavageOf(HEALTHY, '').ok, true);
  assert.equal(codes(block('  peptide: "' + HEALTHY + '"\n  pathway: sec')).includes('W-SEC-CLEAVE'), false);
  assert.equal(codes(block('  peptide: "MKKLLLLLLLLGSGSA"\n  pathway: sec')).includes('W-SEC-CLEAVE'), false);
});

test('correct Tat motif stays informative, and a Sec route with folded cargo warns', () => {
  const tat = block('  peptide: torA\n  pathway: tat\n  host: ecoli');
  const tatCodes = codes(tat);
  assert.equal(tatCodes.includes('W-SEC-TAT'), false);
  assert.equal(tatCodes.includes('I-SEC'), true);
  assert.equal(core.tatMotif(TORA).rr, true);
  assert.equal(core.evaluateSource(tat).designs[0].peptide.aa, TORA);

  const missing = block('  peptide: "' + HEALTHY + '"\n  pathway: tat');
  assert.equal(codes(missing).includes('W-SEC-TAT'), true);

  const mismatch = block('  peptide: torA\n  pathway: sec\n  folded: cofactor\n  host: ecoli');
  assert.equal(codes(mismatch).includes('W-SEC-PATH'), true);

  const vice = block('  peptide: "' + HEALTHY + '"\n  pathway: tat\n  folded: unfolded');
  assert.equal(codes(vice).includes('W-SEC-PATH'), true);
});

test('N-terminal His-tag covering the signal peptide warns', () => {
  const tagged = block('  peptide: "' + HEALTHY + '"\n  tag: 6xHis\n  tag_pos: n\n  pathway: sec');
  assert.equal(codes(tagged).includes('W-SEC-TAG'), true);
  const covered = block('  peptide: "HHHHHHMKKLLLLLLLLAAAQA"\n  pathway: sec');
  assert.equal(codes(covered).includes('W-SEC-TAG'), true);
  const cterm = block('  peptide: "' + HEALTHY + '"\n  tag: 6xHis\n  tag_pos: c\n  pathway: sec');
  assert.equal(codes(cterm).includes('W-SEC-TAG'), false);
});

test('peptide out of frame or not starting at codon 1 warns W-SEC-START', () => {
  const frame = block('  peptide: "' + dnaOf(HEALTHY) + 'A"\n  pathway: sec');
  assert.equal(codes(frame).includes('W-SEC-START'), true);

  const noStart = block('  peptide: "GTG' + dnaOf(HEALTHY).slice(3) + '"\n  pathway: sec');
  assert.equal(codes(noStart).includes('W-SEC-START'), true);

  const aaNoMet = block('  peptide: "AKKLLLLLLLLAAAQA"\n  pathway: sec');
  assert.equal(codes(aaNoMet).includes('W-SEC-START'), true);

  assert.equal(codes(block('  peptide: "' + dnaOf(HEALTHY) + '"\n  pathway: sec')).includes('W-SEC-START'), false);
});

test('signal peptide used outside its usual host warns, with accent folding and plurals', () => {
  assert.equal(core.hostClass('levadura'), 'yeast');
  assert.equal(core.hostClass('levaduras'), 'yeast');
  assert.equal(core.hostClass('mamífero'), 'mammal');
  assert.equal(core.hostClass('mamíferos'), 'mammal');
  assert.equal(core.hostClass('HEK293T'), 'mammal');
  assert.equal(core.hostClass('Bacillus subtilis'), 'bacillus');
  assert.equal(core.hostClass('bacterias'), 'ecoli');

  const yeast = 'secretion {\n  peptide: pelB\n  host: "levadura S. cerevisiae"\n}\n';
  assert.equal(codes(yeast).includes('W-SEC-HOST'), true);
  const mammal = 'signal_peptide {\n  peptide: pelB\n  organism: "mamíferos HEK293"\n}\n';
  assert.equal(codes(mammal).includes('W-SEC-HOST'), true);
  const fit = 'export {\n  peptide: pelB\n  host: "E. coli"\n}\n';
  assert.equal(codes(fit).includes('W-SEC-HOST'), false);
  const yeastFit = 'secretion {\n  peptide: alpha_factor\n  host: levaduras\n}\n';
  assert.equal(codes(yeastFit).includes('W-SEC-HOST'), false);
});

test('exact numeric frontiers compare the rounded value with the limit', () => {
  assert.equal(LEN_45.length, 45);
  assert.equal(LEN_46.length, 46);
  assert.equal(LEN_14.length, 14);
  assert.equal(core.round2(core.findArchitecture(HYDRO_EQ).hydro), 1);
  assert.equal(core.round2(core.findArchitecture(HYDRO_LOW).hydro), 0.99);
  assert.equal(core.H_HYDRO_MIN, 1);

  assert.equal(codes(block('  peptide: "' + LEN_45 + '"\n  pathway: sec')).includes('W-SEC-LEN'), false);
  assert.equal(codes(block('  peptide: "' + LEN_46 + '"\n  pathway: sec')).includes('W-SEC-LEN'), true);
  assert.equal(codes(block('  peptide: "' + HEALTHY + '"\n  pathway: sec')).includes('W-SEC-LEN'), false);
  assert.equal(codes(block('  peptide: "' + LEN_14 + '"\n  pathway: sec')).includes('W-SEC-LEN'), true);

  const atLimit = core.evaluateSource(block('  peptide: "' + HYDRO_EQ + '"\n  pathway: sec'));
  assert.equal(atLimit.diagnostics.some((item) => item.code === 'W-SEC-HHYDRO'), false);
  const below = core.evaluateSource(block('  peptide: "' + HYDRO_LOW + '"\n  pathway: sec'));
  assert.equal(below.diagnostics.some((item) => item.code === 'W-SEC-HHYDRO'), true);
  assert.match(below.diagnostics.find((item) => item.code === 'W-SEC-HHYDRO').message, /0,99/);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/signal-peptide-core.js'), 'utf8');
  assert.match(file, /rounded < LIMITE|hydroRounded < H_HYDRO_MIN/);
  assert.match(file, /if \(rounded > LIMITE\)|roundedLen > maxLen/);
});

test('coverage stays aligned with the engine for same-line fields, quoted decoys, a leading separator and empty catalog refs', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'secretion { host: "E. coli" peptide: "' + HEALTHY + '" }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'SignalPeptide'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED);

  const decoy = 'secretion { host: "x; peptide: AAAA" }';
  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'SignalPeptide'), []);
  assert.notEqual(coverage.evaluate(decoy).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(decoy).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.MISSING);

  const leading = 'secretion { peptide: + ' + HEALTHY + ' }';
  const engineLeading = diag.runDiagnostics(leading).filter((item) => item.source === 'SignalPeptide');
  const coverageLeading = coverage.evaluate(leading).inventory.find((item) => item.source === 'SignalPeptide');
  assert.equal(engineLeading.length > 0, coverageLeading.status === coverage.EXECUTED);
  assert.equal(engineLeading.length > 0, true);

  const emptyRef = 'sequence empty_ref = "   "\nsecretion { peptide: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nsignal { peptide: sep_ref }\n';
  [emptyRef, sepRef, 'secretion { peptide: "+" }', 'signal_peptide { cargo: "," }', 'export { }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'SignalPeptide'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'SignalPeptide');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'SignalPeptide');
  }

  const same = 'secretion s1 {\n  peptide: "' + HEALTHY + '"\n}\n';
  const next = ['secretion s1', '{', '  peptide: "' + HEALTHY + '"', '}'].join('\n');
  const blank = ['signal', '', '{', '  peptide: ' + HEALTHY, '}'].join('\n');
  const lineComment = ['signal_peptide p1', '// nota de secreción', '{', '  peptide: "' + HEALTHY + '"', '}'].join('\n');
  const blockComment = ['export', '/* nota Tat */', '{', '  peptide: "' + HEALTHY + '"', '}'].join('\n');
  const span = ['secretion frag', '/* nota', '   de secreción */', '{', '  peptide: "' + HEALTHY + '"', '}'].join('\n');
  const tucked = 'secretion s1 { peptide: "' + HEALTHY + '" pathway: sec }';

  [same, next, blank, lineComment, blockComment, span, tucked].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'I-SEC'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.equal(marks[0].source, 'SignalPeptide');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'SignalPeptide');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 36);
  });

  const referenced = 'sequence sp = "' + HEALTHY + '"\nsecretion {\n  peptide: sp\n}\n';
  assert.equal(published(referenced).some((item) => item.code === 'I-SEC'), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED);

  const hiddenLine = '// secretion s1 { peptide: "' + HEALTHY + '" }\n';
  const hiddenBlock = ['/*', 'secretion s1 {', '  peptide: "' + HEALTHY + '"', '}', '*/'].join('\n');
  const innerComment = 'secretion s1 {\n  // peptide: "' + HEALTHY + '"\n}\n';
  const noBrace = 'secretion: cassette\nsequence gfp = "ATG"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + dnaOf(HEALTHY) + '"\n}\n';
  const fileSeq = 'sequence gfp = "' + HEALTHY + '"\n';
  const emit = 'emit_signal("cancer_detected", intensity: high);\n';
  const emptyBlock = 'secretion s1 {\n  note: hola\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, fileSeq, emit, emptyBlock, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.MISSING);
  });
});

test('invalid letters warn, and examples plus parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const dirty = HEALTHY.slice(0, 8) + 'Z' + HEALTHY.slice(9);
  assert.equal(codes(block('  peptide: "' + dirty + '"\n  pathway: sec')).includes('W-SEC-CHARS'), true);
  assert.equal(codes(block('  peptide: "MKK LLL LLL LLA AAQ A"\n  pathway: sec')).includes('W-SEC-CHARS'), false);

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'SignalPeptide');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'SignalPeptide'), []);
  ['W-SEC-LEN', 'SignalPeptide', 'signal-peptide-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/signal-peptide-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1111\/j\.1432-1033\.1983\.tb07424\.x/);
  assert.match(file, /10\.1007\/BF01868635/);
  assert.match(file, /10\.1016\/0022-2836\(82\)90515-0/);
  assert.match(file, /10\.1046\/j\.1365-2958\.1996\.00114\.x/);
  assert.match(file, /10\.1016\/S1369-5274\(03\)00035-3/);
  assert.match(file, /10\.1186\/1471-2105-9-S12-S15/);
  assert.match(file, /10\.1016\/j\.ejcb\.2018\.06\.003/);
  assert.match(file, /von Heijne/);
  assert.match(file, /Kyte/);
  assert.match(file, /Berks/);
  assert.match(file, /Owji/);
  assert.match(file, /SynBioSignalPeptide/);
  assert.match(file, /normalize\('NFD'\)/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/signal-peptide-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'SignalPeptide');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 36);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 31 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'SignalPeptide'), false);
});

test('unquoted same-line fields stop before the next known key', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const both = 'secretion { pathway: sec peptide: pelB }';
  const parsed = core.evaluateSource(both);
  assert.equal(parsed.designs.length, 1);
  assert.equal(parsed.designs[0].pathway, 'sec');
  assert.equal(parsed.designs[0].peptide.raw, 'pelB');
  assert.equal(parsed.designs[0].peptide.named.name, 'pelb');
  assert.equal(coverage.evaluate(both).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED);
  assert.equal(diag.runDiagnostics(both).some((item) => item.source === 'SignalPeptide'), true);

  const host = 'secretion { peptide: pelB host: mammal }';
  const hostReport = core.evaluateSource(host);
  assert.equal(hostReport.designs[0].peptide.raw, 'pelB');
  assert.equal(hostReport.designs[0].host, 'mammal');
  assert.equal(hostReport.diagnostics.some((item) => item.code === 'W-SEC-HOST'), true);
  assert.equal(hostReport.diagnostics.some((item) => item.code === 'W-SEC-CHARS'), false);
});

test('a C-terminal (−3,−1) match with another nearby cleavage site emits W-SEC-AMBIG', () => {
  const text = 'secretion { peptide: "MKKLLLLLLLLAAAAAAAA" }';
  const cut = core.cleavageOf('MKKLLLLLLLLAAAAAAAA', '');
  assert.equal(cut.ok, true);
  assert.equal(cut.ambiguous, true);
  assert.equal(codes(text).includes('W-SEC-AMBIG'), true);
  assert.equal(codes(block('  peptide: "' + HEALTHY + '"\n  pathway: sec')).includes('W-SEC-AMBIG'), false);
});

test('canonical Tat peptides on a declared Sec route emit W-SEC-PATH', () => {
  ['sufI', 'torA'].forEach((name) => {
    const text = 'secretion { peptide: ' + name + '; pathway: sec }';
    assert.equal(codes(text).includes('W-SEC-PATH'), true, name);
  });
  assert.equal(core.tatMotif('MSLSRRQFIQASGIALCAGAVPLKASA').consensus, true);
  assert.equal(/[ST]RR.[FL][LMIV]/.test(TORA), true);
});

test('internal stop codons are not stripped and emit W-SEC-STOP', () => {
  const aa = 'secretion { peptide: "MKK*LLLLLLLLAAQA" }';
  const aaReport = core.evaluateSource(aa);
  assert.equal(aaReport.designs[0].peptide.aa.includes('*'), true);
  assert.equal(aaReport.diagnostics.some((item) => item.code === 'W-SEC-STOP'), true);

  const dna = dnaOf(HEALTHY);
  const withStop = dna.slice(0, 9) + 'TAA' + dna.slice(9);
  const dnaReport = core.evaluateSource('secretion { peptide: "' + withStop + '" }\n');
  assert.equal(dnaReport.designs[0].peptide.kind, 'dna');
  assert.equal(dnaReport.designs[0].peptide.aa.includes('*'), true);
  assert.equal(dnaReport.diagnostics.some((item) => item.code === 'W-SEC-STOP'), true);
});

test('empty dna or protein prefixes do not open the rule or mark coverage EJECUTADA', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  ['secretion { peptide: "dna:   " }', 'secretion { peptide: "protein:   " }', 'secretion { peptide: "aa: + " }'].forEach((text) => {
    const report = core.evaluateSource(text);
    assert.deepEqual(report.diagnostics, [], text);
    assert.equal(report.designs.length, 0, text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'SignalPeptide'), [], text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED, text);
  });
});

test('His-tag after the initiator methionine, quoted braces, and plant hosts are scored', () => {
  const his = 'secretion { peptide: "MHHHHHHKKLLLLLLLLAAQA" }';
  assert.equal(codes(his).includes('W-SEC-TAG'), true);

  const quoted = 'secretion {\n  peptide: "' + HEALTHY + '"\n  cargo: "MK}TA"\n  pathway: sec\n}\n';
  const quotedReport = core.evaluateSource(quoted);
  assert.equal(quotedReport.designs.length, 1);
  assert.equal(quotedReport.designs[0].peptide.aa, HEALTHY);
  assert.equal(quotedReport.designs[0].cargo.raw, 'MK}TA');

  assert.equal(core.hostClass('planta'), 'plant');
  assert.equal(core.hostClass('plantas'), 'plant');
  assert.equal(core.hostClass('Arabidopsis thaliana'), 'plant');
  assert.equal(codes('secretion {\n  peptide: pelB\n  host: plantas\n}\n').includes('W-SEC-HOST'), true);
});

test('unquoted host values with spaces stay intact across lines and on the same line', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function check(text, host, expectHostWarn) {
    const report = core.evaluateSource(text);
    assert.equal(report.designs.length, 1, text);
    assert.equal(report.designs[0].host, host, text);
    assert.equal(report.designs[0].peptide.raw, 'pelB', text);
    assert.equal(report.diagnostics.some((item) => item.code === 'W-SEC-HOST'), expectHostWarn, text);
    assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'SignalPeptide'), true, text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'SignalPeptide').status, coverage.EXECUTED, text);
  }

  check('secretion {\n  host: E. coli\n  peptide: pelB\n}', 'E. coli', false);
  check('secretion {\n  host: Pichia pastoris\n  peptide: pelB\n}', 'Pichia pastoris', true);
  check('secretion { host: E. coli peptide: pelB }', 'E. coli', false);
});
