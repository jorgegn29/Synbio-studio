'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/ivt-mrna-core.js');

const UTR5 = 'GGGCUAGCGUUUAAACUUAAGCUUGCCACC';
const ORF = 'AUGGCUAAACCCUUUGGGAAAUAG';
const UTR3 = 'GCUAGCUAGCUAGCUAGCUAGCUA';
const SEQ = UTR5 + ORF + UTR3 + 'GAATTC';
const HAIRPIN_UTR5 = 'GGGCGCGCGCAAAAGCGCGCGCCACC';
const WEAK_UTR5 = 'GGGCUAGCGUUUAAACUUAAGCUUGCCUCC';
const WEAK_ORF = 'AUGCCUAAACCCUUUGGGAAAUAG';
const UAUG_UTR5 = 'GGGAUGCUAGCGUUUAAACUUGCCACC';
const INTERNAL_ORF = 'AUGGCUUAAACCCUUGGGAAAUAG';
const PAS_UTR3 = 'GCUAAUAAAGCUAGCUAGCUAGCU';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function block(body, head) {
  return (head || 'mrna') + ' {\n' + body + '\n}\n';
}

function healthy(extra) {
  return block(
    '  promoter: T7\n  plus1: GGG\n  utr5: "' + UTR5 + '"\n  orf: "' + ORF + '"\n  utr3: "' + UTR3
      + '"\n  sequence: "' + SEQ + '"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n  modified: m1Psi'
      + (extra ? '\n' + extra : ''),
    'mrna vaccine',
  );
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('healthy T7 IVT mRNA reports only I-MRNA and declares the limits', () => {
  const report = core.evaluateSource(healthy());
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-MRNA']);
  assert.equal(report.designs[0].orf.rna, ORF);
  assert.match(report.diagnostics[0].message, /T7/);
  assert.match(report.diagnostics[0].message, /m1Ψ/);
  assert.match(report.diagnostics[0].message, /Kozak/);
  assert.match(report.diagnostics[0].message, /Schenborn/);
  assert.match(report.diagnostics[0].message, /Karikó/);
  assert.match(report.diagnostics[0].message, /Trepotec/);
  assert.match(report.diagnostics[0].message, /plegamiento real/);
  assert.equal(core.lookupPromoter('T7').name, 'T7');
  assert.equal(core.lookupEnzyme('EcoRI').end, "5'-overhang");

  const named = 'ivt {\n  promoter: T7\n  sequence: "' + SEQ + '"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  assert.equal(codes(named).includes('I-MRNA'), true);
  assert.equal(codes(named).includes('W-MRNA-PROMOTER'), false);
});

test('missing or unknown promoters warn, and a repeated T7 stays a single recognized promoter', () => {
  const missing = healthy().replace('  promoter: T7\n', '');
  assert.equal(codes(missing).includes('W-MRNA-PROMOTER'), true);

  const unknown = core.evaluateSource(healthy().replace('promoter: T7', 'promoter: FakePol'));
  assert.equal(unknown.diagnostics.some((item) => item.code === 'W-MRNA-PROMOTER'), true);
  assert.match(unknown.diagnostics.find((item) => item.code === 'W-MRNA-PROMOTER').message, /FakePol/);
  assert.match(unknown.diagnostics.find((item) => item.code === 'W-MRNA-PROMOTER').message, /No se inventa/);
  assert.equal(unknown.diagnostics.some((item) => item.code === 'W-MRNA-PLUS1'), false);
  assert.equal(core.lookupPromoter('FakePol'), null);

  const repeated = healthy().replace('promoter: T7', 'promoter: T7, t7');
  assert.equal(codes(repeated).includes('W-MRNA-PROMOTER'), false);
  assert.deepEqual(codes(repeated), ['I-MRNA']);
});

test('T7 without GG and SP6 without GA warn on +1; SP6 with GA stays quiet', () => {
  const t7bad = healthy().replace('plus1: GGG', 'plus1: AU');
  assert.equal(codes(t7bad).includes('W-MRNA-PLUS1'), true);
  assert.match(core.evaluateSource(t7bad).diagnostics.find((item) => item.code === 'W-MRNA-PLUS1').message, /GG/);

  const t3bad = healthy().replace('promoter: T7', 'promoter: T3').replace('plus1: GGG', 'plus1: AU');
  assert.equal(codes(t3bad).includes('W-MRNA-PLUS1'), true);

  const sp6okUtr = 'GACUAGCGUUUAAACUUAAGCUUGCCACC';
  const sp6ok = 'mrna {\n  promoter: SP6\n  plus1: GA\n  utr5: "' + sp6okUtr + '"\n  orf: "' + ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "' + sp6okUtr + ORF + UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  assert.deepEqual(codes(sp6ok), ['I-MRNA']);

  const sp6bad = healthy().replace('promoter: T7', 'promoter: SP6').replace('plus1: GGG', 'plus1: GG');
  assert.equal(codes(sp6bad).includes('W-MRNA-PLUS1'), true);
  assert.match(core.evaluateSource(sp6bad).diagnostics.find((item) => item.code === 'W-MRNA-PLUS1').message, /GA/);
});

test('short 5-prime UTR, weak Kozak and upstream AUG warn on a eukaryotic ORF', () => {
  const short = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "GCCACC"\n  orf: "' + ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "GGGCCACCAUGGCUAAACCCUUUGGGAAAUAGGCUAGCUAGCUAGCUAGCUAGCUAGAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  assert.equal(codes(short).includes('W-MRNA-UTR5'), true);
  const twenty = healthy();
  assert.equal(codes(twenty).includes('W-MRNA-UTR5'), false);

  const kozak = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "' + WEAK_UTR5 + '"\n  orf: "' + WEAK_ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "' + WEAK_UTR5 + WEAK_ORF + UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  const kozakReport = core.evaluateSource(kozak);
  assert.equal(kozakReport.diagnostics.some((item) => item.code === 'W-MRNA-KOZAK'), true);
  assert.match(kozakReport.diagnostics.find((item) => item.code === 'W-MRNA-KOZAK').message, /purina/);

  const bacterial = kozak.replace('host: HEK293T', 'host: E. coli');
  assert.equal(codes(bacterial).includes('W-MRNA-KOZAK'), false);

  const uaug = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "' + UAUG_UTR5 + '"\n  orf: "' + ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "' + UAUG_UTR5 + ORF + UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: mamíferos\n}\n';
  assert.equal(codes(uaug).includes('W-MRNA-UAUG'), true);
  assert.match(core.evaluateSource(uaug).diagnostics.find((item) => item.code === 'W-MRNA-UAUG').message, /AUG upstream/);
});

test('a local complementary stem of 8 bp near the cap warns, and 7 bp does not', () => {
  const hairpin = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "' + HAIRPIN_UTR5 + '"\n  orf: "' + ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "' + HAIRPIN_UTR5 + ORF + UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  const report = core.evaluateSource(hairpin);
  assert.equal(report.diagnostics.some((item) => item.code === 'W-MRNA-HAIRPIN'), true);
  assert.match(report.diagnostics.find((item) => item.code === 'W-MRNA-HAIRPIN').message, /complementariedad local/);
  assert.equal(core.hairpinNearCap(HAIRPIN_UTR5) >= 8, true);
  assert.equal(core.hairpinNearCap(UTR5) < 8, true);
  assert.equal(codes(healthy()).includes('W-MRNA-HAIRPIN'), false);
});

test('ORF start, stop, frame and premature internal stops each warn', () => {
  const noStart = healthy().replace('orf: "' + ORF + '"', 'orf: "CCGGCUAAACCCUUUGGGAAAUAG"');
  assert.equal(codes(noStart).includes('W-MRNA-START'), true);

  const noStop = healthy().replace('orf: "' + ORF + '"', 'orf: "AUGGCUAAACCCUUUGGGAAAGGG"');
  assert.equal(codes(noStop).includes('W-MRNA-STOP'), true);

  const frame = healthy().replace('orf: "' + ORF + '"', 'orf: "AUGGCUAAACCCUUUGGGAAAUA"');
  assert.equal(codes(frame).includes('W-MRNA-FRAME'), true);

  const internal = healthy().replace('orf: "' + ORF + '"', 'orf: "' + INTERNAL_ORF + '"');
  const internalReport = core.evaluateSource(internal);
  assert.equal(internalReport.diagnostics.some((item) => item.code === 'W-MRNA-INTERNAL-STOP'), true);
  assert.match(internalReport.diagnostics.find((item) => item.code === 'W-MRNA-INTERNAL-STOP').message, /UAA/);
});

test('cryptic AAUAAA and a polyA tail outside 100-120 nt warn; 100 and 120 do not', () => {
  const pas = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "' + UTR5 + '"\n  orf: "' + ORF
    + '"\n  utr3: "' + PAS_UTR3 + '"\n  sequence: "' + UTR5 + ORF + PAS_UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T\n}\n';
  assert.equal(codes(pas).includes('W-MRNA-POLYA-SIGNAL'), true);

  const dnaPas = pas.replace(PAS_UTR3, 'GCTAATAAAGCTAGCTAGCTAGCT').replace(PAS_UTR3, 'GCTAATAAAGCTAGCTAGCTAGCT');
  assert.equal(codes(dnaPas).includes('W-MRNA-POLYA-SIGNAL'), true);

  assert.equal(codes(healthy().replace('polya: 110', 'polya: 80')).includes('W-MRNA-POLYA-LEN'), true);
  assert.equal(codes(healthy().replace('polya: 110', 'polya: 140')).includes('W-MRNA-POLYA-LEN'), true);
  assert.equal(codes(healthy().replace('polya: 110', 'polya: 100')).includes('W-MRNA-POLYA-LEN'), false);
  assert.equal(codes(healthy().replace('polya: 110', 'polya: 120')).includes('W-MRNA-POLYA-LEN'), false);
  assert.equal(codes(healthy().replace('  polya: 110\n', '')).includes('W-MRNA-POLYA-LEN'), false);
});

test('run-off linearization must be declared, unique, and must not leave a 3-prime overhang', () => {
  assert.equal(codes(healthy().replace('  linearization: EcoRI\n', '')).includes('W-MRNA-CUT'), true);

  const dup = healthy().replace(SEQ, SEQ + 'GAATTC');
  assert.equal(codes(dup).includes('W-MRNA-CUT'), true);
  assert.match(core.evaluateSource(dup).diagnostics.find((item) => item.code === 'W-MRNA-CUT').message, /único/);

  const missingSite = healthy().replace(SEQ, UTR5 + ORF + UTR3);
  assert.equal(codes(missingSite).includes('W-MRNA-CUT'), true);

  const pstSeq = UTR5 + ORF + UTR3 + 'CTGCAG';
  const pst = 'mrna {\n  promoter: T7\n  plus1: GGG\n  utr5: "' + UTR5 + '"\n  orf: "' + ORF
    + '"\n  utr3: "' + UTR3 + '"\n  sequence: "' + pstSeq + '"\n  polya: 110\n  linearization: PstI\n  host: HEK293T\n}\n';
  const pstReport = core.evaluateSource(pst);
  assert.equal(pstReport.diagnostics.some((item) => item.code === 'W-MRNA-OVERHANG'), true);
  assert.match(pstReport.diagnostics.find((item) => item.code === 'W-MRNA-OVERHANG').message, /3'/);
  assert.equal(pstReport.diagnostics.some((item) => item.code === 'W-MRNA-CUT'), false);

  const unknown = core.evaluateSource(healthy().replace('linearization: EcoRI', 'linearization: FakeI'));
  assert.equal(unknown.diagnostics.some((item) => item.code === 'W-MRNA-CUT'), true);
  assert.equal(unknown.diagnostics.some((item) => item.code === 'W-MRNA-OVERHANG'), false);
  assert.match(unknown.diagnostics.find((item) => item.code === 'W-MRNA-CUT').message, /FakeI/);

  const repeated = healthy().replace('linearization: EcoRI', 'linearization: EcoRI, ecori');
  assert.equal(codes(repeated).includes('W-MRNA-CUT'), false);
  assert.equal(codes(repeated).includes('W-MRNA-OVERHANG'), false);
});

test('invalid letters warn, T and U stay equivalent, and modified uridine stays informational', () => {
  assert.equal(codes(healthy().replace(ORF, 'AUGGCUXXXCCCUUUGGGAAAUAG')).includes('W-MRNA-CHARS'), true);
  const dnaWritten = healthy().replace(new RegExp(UTR5, 'g'), UTR5.replace(/U/g, 'T'))
    .replace(new RegExp(ORF, 'g'), ORF.replace(/U/g, 'T'))
    .replace(new RegExp(UTR3, 'g'), UTR3.replace(/U/g, 'T'));
  assert.equal(codes(dnaWritten).includes('W-MRNA-CHARS'), false);
  assert.equal(core.toRna('ATGC'), 'AUGC');
  const psi = core.evaluateSource(healthy().replace('modified: m1Psi', 'modified: pseudouridine'));
  assert.deepEqual(psi.diagnostics.map((item) => item.code), ['I-MRNA']);
  assert.match(psi.diagnostics[0].message, /pseudouridina/);
});

test('coverage stays aligned with the engine for same-line fields, quoted decoys, a leading separator and empty catalog refs', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'mrna { host: "HEK293T" promoter: T7 sequence: "' + SEQ + '" polya: 110 linearization: EcoRI }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'IvtMrna'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED);

  const decoy = 'mrna { host: "x; sequence: AAAA" }';
  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'IvtMrna'), []);
  assert.notEqual(coverage.evaluate(decoy).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(decoy).inventory.find((item) => item.source === 'IvtMrna').status, coverage.MISSING);

  const leading = 'mrna { promoter: T7 sequence: + ' + SEQ + ' polya: 110 linearization: EcoRI }';
  const engineLeading = diag.runDiagnostics(leading).filter((item) => item.source === 'IvtMrna');
  const coverageLeading = coverage.evaluate(leading).inventory.find((item) => item.source === 'IvtMrna');
  assert.equal(engineLeading.length > 0, coverageLeading.status === coverage.EXECUTED);
  assert.equal(engineLeading.length > 0, true);

  const emptyRef = 'sequence empty_ref = "   "\nmrna { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nivt { transcript: sep_ref }\n';
  [emptyRef, sepRef, 'mrna { sequence: "+" }', 'transcript { sequence: "," }', 'mrna { }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'IvtMrna'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'IvtMrna');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'IvtMrna');
  }

  const same = healthy();
  const next = ['mrna vaccine', '{', '  promoter: T7', '  sequence: "' + SEQ + '"', '  polya: 110', '  linearization: EcoRI', '}'].join('\n');
  const blank = ['ivt', '', '{', '  promoter: T7', '  sequence: ' + SEQ, '  polya: 110', '  linearization: EcoRI', '}'].join('\n');
  const lineComment = ['in_vitro_transcription r1', '// nota IVT', '{', '  promoter: T7', '  sequence: "' + SEQ + '"', '  polya: 110', '  linearization: EcoRI', '}'].join('\n');
  const blockComment = ['transcript', '/* nota de ARNm */', '{', '  promoter: T7', '  sequence: "' + SEQ + '"', '  polya: 110', '  linearization: EcoRI', '}'].join('\n');
  const tucked = 'mrna vaccine { promoter: T7 sequence: "' + SEQ + '" polya: 110 linearization: EcoRI }';

  [same, next, blank, lineComment, blockComment, tucked].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'I-MRNA'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.equal(marks[0].source, 'IvtMrna');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'IvtMrna');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 38);
  });

  const referenced = 'sequence tx = "' + SEQ + '"\nmrna {\n  promoter: T7\n  sequence: tx\n  polya: 110\n  linearization: EcoRI\n}\n';
  assert.equal(published(referenced).some((item) => item.code === 'I-MRNA'), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED);

  const hiddenLine = '// mrna vaccine { sequence: "' + SEQ + '" }\n';
  const hiddenBlock = ['/*', 'mrna vaccine {', '  sequence: "' + SEQ + '"', '}', '*/'].join('\n');
  const innerComment = 'mrna vaccine {\n  // sequence: "' + SEQ + '"\n}\n';
  const noBrace = 'mrna: T7\nsequence gfp = "ATG"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + SEQ + '"\n}\n';
  const fileSeq = 'sequence gfp = "' + SEQ + '"\n';
  const promoterOnly = 'promoter: pT7\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, fileSeq, promoterOnly, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'IvtMrna').status, coverage.MISSING);
  });
});

test('quoted braces, empty rna prefixes, and examples plus parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const quoted = 'mrna {\n  promoter: T7\n  sequence: "' + UTR5 + ORF + 'AA}AA' + UTR3 + 'GAATTC"\n  polya: 110\n  linearization: EcoRI\n}\n';
  const quotedReport = core.evaluateSource(quoted);
  assert.equal(quotedReport.designs.length, 1);
  assert.equal(quotedReport.designs[0].sequence.raw.includes('}'), true);

  ['mrna { sequence: "rna:   " }', 'ivt { sequence: "dna: + " }', 'transcript { orf: "protein:   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.evaluateSource(text).designs.length, 0, text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'IvtMrna'), [], text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'IvtMrna');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'IvtMrna'), []);
  ['W-MRNA-CUT', 'IvtMrna', 'ivt-mrna-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/ivt-mrna-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1016\/0092-8674\(86\)90762-2/);
  assert.match(file, /10\.1093\/nar\/15\.20\.8125/);
  assert.match(file, /10\.1093\/nar\/13\.17\.6223/);
  assert.match(file, /10\.1038\/mt\.2008\.200/);
  assert.match(file, /10\.1261\/rna\.069286\.118/);
  assert.match(file, /SynBioIvtMrna/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/ivt-mrna-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'IvtMrna');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 38);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 39 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'IvtMrna'), false);
});

test('unquoted host values with spaces stay intact across lines and on the same line', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function check(text, host) {
    const report = core.evaluateSource(text);
    assert.equal(report.designs.length, 1, text);
    assert.equal(report.designs[0].host, host, text);
    assert.equal(report.designs[0].sequence.rna, core.toRna(SEQ), text);
    assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'IvtMrna'), true, text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED, text);
  }

  check('mrna {\n  host: HEK293T cells\n  promoter: T7\n  sequence: "' + SEQ + '"\n  polya: 110\n  linearization: EcoRI\n}', 'HEK293T cells');
  check('mrna {\n  host: Homo sapiens\n  promoter: T7\n  sequence: "' + SEQ + '"\n  polya: 110\n  linearization: EcoRI\n}', 'Homo sapiens');
  check('mrna { host: HEK293T cells promoter: T7 sequence: "' + SEQ + '" polya: 110 linearization: EcoRI }', 'HEK293T cells');
});

test('host classifiers fold accents and accept HEK293T, mamíferos, plantas and levaduras', () => {
  assert.equal(core.hostClass('HEK293T').kind, 'eukaryote');
  assert.equal(core.hostClass('mamíferos').kind, 'eukaryote');
  assert.equal(core.hostClass('plantas').kind, 'eukaryote');
  assert.equal(core.hostClass('levaduras').kind, 'eukaryote');
  assert.equal(core.hostClass('E. coli').kind, 'prokaryote');
  assert.equal(core.hostClass('').assumed, true);

  ['mamíferos', 'plantas', 'levaduras', 'HEK293T'].forEach((host) => {
    const text = healthy().replace('host: HEK293T', 'host: ' + host);
    assert.equal(codes(text).includes('I-MRNA'), true, host);
    assert.equal(codes(text).includes('W-MRNA-KOZAK'), false, host);
  });
});

test('pipe separators, unknown partners, hyphenated sequences and prefix stripping stay consistent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const piped = 'mrna { promoter: T7 | T7 sequence: "' + SEQ + '" polya: 110 linearization: EcoRI | EcoRI }';
  assert.equal(core.evaluateSource(piped).designs.length, 1);
  assert.equal(codes(piped).includes('W-MRNA-PROMOTER'), false);

  const mixed = healthy().replace('promoter: T7', 'promoter: T7, FakePol');
  assert.equal(codes(mixed).includes('W-MRNA-PROMOTER'), true);
  assert.equal(codes(mixed).includes('W-MRNA-PLUS1'), false);

  const hyphen = UTR5 + '-' + ORF + '-' + UTR3 + '-GAATTC';
  const hyphenText = block('  promoter: T7\n  sequence: "' + hyphen + '"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T');
  const hyphenReport = core.evaluateSource(hyphenText);
  assert.equal(hyphenReport.designs[0].sequence.rna, core.toRna(SEQ));
  assert.equal(hyphenReport.diagnostics.some((item) => item.code === 'W-MRNA-CHARS'), false);
  assert.equal(diag.runDiagnostics(hyphenText).some((item) => item.source === 'IvtMrna'), true);
  assert.equal(coverage.evaluate(hyphenText).inventory.find((item) => item.source === 'IvtMrna').status, coverage.EXECUTED);

  const prefixed = block('  promoter: T7\n  sequence: "rna:' + SEQ + '"\n  polya: 110\n  linearization: EcoRI\n  host: HEK293T');
  assert.equal(core.evaluateSource(prefixed).designs[0].sequence.rna, core.toRna(SEQ));

  const onlyHyphen = 'mrna { sequence: "----" }';
  assert.deepEqual(core.evaluateSource(onlyHyphen).diagnostics, []);
  assert.equal(coverage.evaluate(onlyHyphen).inventory.find((item) => item.source === 'IvtMrna').status, coverage.MISSING);
});
