'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/crispr-guide-core.js');

const GUIDE = 'GGGCGAGGAGCTGTTCACCG';
const MINUS = 'GACCAGGATGGGCACCACCC';
const HAIRPIN = 'ATCGATAAAATCGATACGTA';
const SCAFFOLD = 'GGCTAAAACGGACGTACGTG';
const POLY = 'GGGCGAGGAGTTTTCACCGA';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function block(body, head) {
  return (head || 'sgrna g1') + ' {\n' + body + '\n}\n';
}

function spacer(sequence, extra) {
  return block('  spacer: "' + sequence + '"' + (extra || ''));
}

function egfpSequence() {
  const text = fs.readFileSync(path.join(__dirname, '../../examples/crispr-biosafety/egfp-target.dna'), 'utf8');
  return text.split('\n').filter((line) => !line.startsWith('>')).join('').replace(/\s+/g, '').toUpperCase();
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('SpCas9 accepts 17–20 nt and rejects other lengths without duplicating a glued PAM', () => {
  [17, 18, 19, 20].forEach((length) => {
    assert.deepEqual(codes(spacer(GUIDE.slice(0, length))), ['I-CRISPR'], 'len ' + length);
  });
  assert.deepEqual(codes(spacer(GUIDE.slice(0, 16))), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(GUIDE + 'AA')), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(GUIDE + 'TGG')), ['W-CRISPR-PAM-IN-SPACER', 'I-CRISPR']);
  assert.equal(codes(spacer(GUIDE + 'TGG')).includes('W-CRISPR-LEN'), false);

  const withG = 'G' + GUIDE;
  assert.equal(withG.length, 21);
  assert.deepEqual(codes(spacer(withG)), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(withG, '\n  promoter: U6')), ['I-CRISPR']);
  assert.match(core.evaluateSource(spacer(withG, '\n  promoter: U6')).diagnostics[0].message, /21 nt/);
  assert.deepEqual(codes(spacer(withG, '\n  promoter: T7')), ['I-CRISPR']);

  const singleG = 'GAGGCGAGGAGCTGTTCACCG';
  assert.equal(singleG.length, 21);
  assert.equal(singleG.startsWith('GG'), false);
  assert.deepEqual(codes(spacer(singleG, '\n  promoter: T7')), ['I-CRISPR-5G', 'I-CRISPR']);
  assert.deepEqual(codes(spacer('AGGGCGAGGAGCTGTTCACCG', '\n  promoter: H1')), ['W-CRISPR-LEN', 'I-CRISPR-5G', 'I-CRISPR']);
});

test('SaCas9 is 21–22 nt with NNGRRT and Cas12a is 20–23 nt with a 5 prime TTTV', () => {
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + 'A"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  cas: SaCas9\n  spacer: "' + GUIDE + 'AA"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + '"')), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + 'CAGGGT"')), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + 'ACAGGGT"')), ['W-CRISPR-PAM-IN-SPACER', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + 'ACCAGGGT"')), ['W-CRISPR-PAM-IN-SPACER', 'I-CRISPR']);
  assert.equal(codes(block('  nuclease: SaCas9\n  spacer: "' + GUIDE + 'ACAGGGT"')).includes('W-CRISPR-LEN'), false);

  const saSpacer = GUIDE + 'A';
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + saSpacer + '"\n  target: "' + saSpacer + 'CAGGGT"')), ['I-CRISPR-TARGET', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + saSpacer + '"\n  target: "' + saSpacer + 'AAAAAA"')), ['W-CRISPR-BAD-PAM', 'I-CRISPR']);

  assert.deepEqual(codes(block('  enzyme: Cas12a\n  spacer: "' + GUIDE + '"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: LbCas12a\n  spacer: "' + GUIDE + 'A"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  cas: AsCas12a\n  spacer: "' + GUIDE + 'AA"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: Cpf1\n  spacer: "' + GUIDE + 'AAA"')), ['I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: Cas12a\n  spacer: "' + GUIDE.slice(0, 19) + '"')), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: Cas12a\n  spacer: "' + GUIDE + 'AAAA"')), ['W-CRISPR-LEN', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: AsCas12a\n  spacer: "TTTA' + GUIDE + '"')), ['W-CRISPR-PAM-IN-SPACER', 'I-CRISPR']);
  assert.equal(codes(block('  nuclease: AsCas12a\n  spacer: "TTTA' + GUIDE + '"')).includes('W-CRISPR-LEN'), false);
  assert.deepEqual(codes(block('  nuclease: Cas12a\n  spacer: "TTTA' + GUIDE + 'AAA"')), ['W-CRISPR-PAM-IN-SPACER', 'I-CRISPR']);
  assert.deepEqual(codes(block('  nuclease: Cas12a\n  spacer: "' + GUIDE + '"\n  target: "TTTA' + GUIDE + '"')), ['I-CRISPR-TARGET', 'I-CRISPR']);
  assert.deepEqual(codes(block('  enzyme: Cpf1\n  spacer: "' + GUIDE + '"\n  target: "AAAA' + GUIDE + 'TTTT"')), ['W-CRISPR-BAD-PAM', 'I-CRISPR']);
  assert.equal(core.classifyNuclease('dCas9').kind, 'sp');
  assert.deepEqual(codes(block('  cas: dCas9\n  spacer: "' + GUIDE + '"')), ['I-CRISPR']);
  assert.equal(core.classifyNuclease('Cas9').name, 'SpCas9');
});

test('TTTT under U6 or a eukaryotic host warns, and an explicit bacterial host without Pol III does not', () => {
  assert.deepEqual(codes(spacer(POLY, '\n  promoter: U6')), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(POLY.replace(/T/g, 'U'), '\n  promoter: hU6')), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes('organism: mamífero\n' + spacer(POLY)), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes('organism: humano\n' + spacer(POLY)), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes('host: levadura\n' + spacer(POLY)), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes('organism: planta\n' + spacer(POLY)), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.deepEqual(codes('organism: "Escherichia coli"\n' + spacer(POLY)), ['I-CRISPR']);
  assert.deepEqual(codes('host: DH5α\n' + spacer(POLY, '\n  promoter: J23119')), ['I-CRISPR']);
  assert.deepEqual(codes('organism: Bacillus subtilis\n' + spacer(POLY)), ['I-CRISPR']);
  assert.deepEqual(codes('organism: Pseudomonas putida\n' + spacer(POLY)), ['I-CRISPR']);
  assert.deepEqual(codes('organism: bacteria\n' + spacer(POLY)), ['I-CRISPR']);
  assert.deepEqual(codes('organism: E_coli\n' + spacer(POLY, '\n  promoter: U6')), ['W-CRISPR-POLY-T', 'I-CRISPR']);
  assert.equal(core.classifyHost('mamífero').kind, 'eukaryote');
  assert.equal(core.classifyHost('DH5α').kind, 'bacteria');
  assert.equal(core.classifyHost('Escherichia coli').kind, 'bacteria');

  const homo = 'AAAAAAAAAAACCCCCGGGG';
  const quiet = core.evaluateSource('organism: E_coli\n' + spacer(homo));
  assert.deepEqual(quiet.diagnostics.map((item) => item.code), ['I-CRISPR']);
  assert.match(quiet.diagnostics[0].message, /homopolímero/);
  assert.match(quiet.diagnostics[0].message, /AAAAA/);
  assert.match(quiet.diagnostics[0].message, /no se emite W-CRISPR-POLY-T/);
});

test('extreme GC, invalid characters, an internal stem, scaffold capture, and the 5 prime G are marked', () => {
  assert.deepEqual(codes(spacer('A'.repeat(16) + 'GCGC')), ['W-CRISPR-GC', 'I-CRISPR']);
  assert.deepEqual(codes(spacer('G'.repeat(16) + 'AAAA')), ['W-CRISPR-GC', 'I-CRISPR']);
  assert.deepEqual(codes(spacer('A'.repeat(15) + 'GCGCG')), ['I-CRISPR']);
  assert.deepEqual(codes(spacer('G'.repeat(15) + 'AAAAA')), ['I-CRISPR']);
  assert.match(core.evaluateSource(spacer('A'.repeat(16) + 'GCGC')).diagnostics[0].message, /heurístic/i);
  assert.match(core.evaluateSource(spacer('A'.repeat(16) + 'GCGC')).diagnostics[0].message, /25/);

  const dirty = core.evaluateSource(spacer('GGGCGAGGAGCTGTTCACNX'));
  assert.deepEqual(dirty.diagnostics.map((item) => item.code), ['W-CRISPR-CHARS', 'I-CRISPR']);
  assert.match(dirty.diagnostics[0].message, /N/);
  assert.equal(dirty.diagnostics.some((item) => item.code === 'W-CRISPR-LEN'), false);

  const stem = core.evaluateSource(spacer(HAIRPIN));
  assert.deepEqual(stem.diagnostics.map((item) => item.code), ['W-CRISPR-HAIRPIN', 'I-CRISPR']);
  assert.match(stem.diagnostics[0].message, /ATCGAT/);
  assert.equal(stem.diagnostics[0].stem, 6);
  assert.equal(stem.diagnostics[0].loop, 3);

  const scaffold = core.evaluateSource(spacer(SCAFFOLD));
  assert.deepEqual(scaffold.diagnostics.map((item) => item.code), ['W-CRISPR-HAIRPIN', 'I-CRISPR']);
  assert.match(scaffold.diagnostics[0].message, /GTTTTAGAGCT/);
  assert.match(scaffold.diagnostics[0].message, /secuestro/);
  assert.equal(scaffold.diagnostics[0].scaffold, 'CTAAAAC');
  assert.deepEqual(codes(block('  nuclease: SaCas9\n  spacer: "' + ('G' + SCAFFOLD) + '"')), ['I-CRISPR']);

  const shifted = 'A' + GUIDE.slice(1);
  assert.deepEqual(codes(spacer(shifted, '\n  promoter: U6')), ['I-CRISPR-5G', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(shifted, '\n  promoter: 7SK')), ['I-CRISPR-5G', 'I-CRISPR']);
  assert.deepEqual(codes(spacer(shifted, '\n  promoter: SNR52')), ['I-CRISPR-5G', 'I-CRISPR']);
  assert.deepEqual(codes(spacer('GA' + GUIDE.slice(2), '\n  promoter: T7')), ['I-CRISPR-5G', 'I-CRISPR']);
  assert.deepEqual(codes(spacer('GG' + GUIDE.slice(2), '\n  promoter: T7')), ['I-CRISPR']);
  const info = core.evaluateSource(spacer(GUIDE)).diagnostics[0];
  assert.match(info.message, /SpCas9/);
  assert.match(info.message, /20 nt/);
  assert.match(info.message, /off-targets genómicos/);
  assert.match(info.message, /Azimuth/);
  assert.match(info.message, /DeepHF/);
  assert.match(info.message, /Rule Set 2/);
});

test('a declared target is checked on both strands of the real EGFP sequence and on synthetic sites', () => {
  const egfp = egfpSequence();
  assert.equal(egfp.length, 117);
  assert.equal(egfp.indexOf(GUIDE), 11);
  const plus = [
    'sequence egfp = "' + egfp + '"',
    'sgrna g1 {',
    '  spacer: "' + GUIDE + '"',
    '  target: egfp',
    '}',
  ].join('\n');
  const plusReport = core.evaluateSource(plus);
  assert.deepEqual(plusReport.diagnostics.map((item) => item.code), ['I-CRISPR-TARGET', 'I-CRISPR']);
  const plusHit = plusReport.diagnostics[0];
  assert.equal(plusHit.strand, '+');
  assert.equal(plusHit.position, 12);
  assert.equal(plusHit.pam, 'GGG');

  const minus = [
    'gene egfp {',
    '  sequence: "' + egfp + '"',
    '}',
    'crispr guide_gfp {',
    '  guide: "' + MINUS + '"',
    '  target: egfp',
    '}',
  ].join('\n');
  const minusReport = core.evaluateSource(minus);
  assert.deepEqual(minusReport.diagnostics.map((item) => item.code), ['I-CRISPR-TARGET', 'I-CRISPR']);
  const minusHit = minusReport.diagnostics[0];
  assert.equal(minusHit.strand, '-');
  assert.equal(minusHit.position, 32);
  assert.equal(minusHit.pam, 'CGG');

  const literal = 'target: "' + egfp + '"';
  assert.equal(core.evaluateSource(block('  spacer: "' + GUIDE + '"\n  ' + literal)).diagnostics[0].code, 'I-CRISPR-TARGET');

  assert.deepEqual(codes(spacer(GUIDE, '\n  target: "' + ('A'.repeat(30) + 'C'.repeat(10)) + '"')), ['W-CRISPR-NO-TARGET', 'I-CRISPR']);
  const bad = core.evaluateSource(spacer(GUIDE, '\n  target: "' + GUIDE + 'AAATTT"'));
  assert.equal(bad.diagnostics[0].code, 'W-CRISPR-BAD-PAM');
  assert.equal(bad.diagnostics[0].message.includes('NAG'), false);
  const nag = core.evaluateSource(spacer(GUIDE, '\n  target: "' + GUIDE + 'AAGTTT"'));
  assert.equal(nag.diagnostics[0].code, 'W-CRISPR-BAD-PAM');
  assert.match(nag.diagnostics[0].message, /NAG/);
  assert.match(nag.diagnostics[0].message, /débil/);

  const multi = GUIDE + 'GGGAAA' + GUIDE + 'AGG';
  const doubled = core.evaluateSource(spacer(GUIDE, '\n  target: "' + multi + '"'));
  assert.equal(doubled.diagnostics[0].code, 'W-CRISPR-MULTI-TARGET');
  assert.match(doubled.diagnostics[0].message, /2 sitios/);
  assert.match(doubled.diagnostics[0].message, /posición 1/);
  assert.match(doubled.diagnostics[0].message, /posición 27/);
  assert.equal(doubled.diagnostics.some((item) => item.code === 'I-CRISPR-TARGET'), false);

  const missing = core.evaluateSource(spacer(GUIDE, '\n  target: absent_gene'));
  assert.deepEqual(missing.diagnostics.map((item) => item.code), ['I-CRISPR']);
  assert.match(missing.diagnostics[0].message, /no se resolvió/);
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const short = GUIDE.slice(0, 16);

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'CrisprGuide');
  }

  const same = 'sgrna g1 {\n  spacer: "' + short + '"\n}\n';
  const next = ['sgrna g1', '{', '  spacer: "' + short + '"', '}'].join('\n');
  const blank = ['sgrna g1', '', '{', '  spacer: "' + short + '"', '}'].join('\n');
  const lineComment = ['sgrna g1', '// nota del guía', '{', '  spacer: "' + short + '"', '}'].join('\n');
  const blockComment = ['grna', '/* nota del guía */', '{', '  guide: "' + short + '"', '}'].join('\n');
  const span = ['crispr guide_gfp', '/* nota', '   del guía */', '{', '  sequence spacer = "' + short + '"', '}'].join('\n');
  const tucked = 'sgrna g1 { spacer: "' + short + '" }';
  const dataLine = ['sgrna', '{ data: "' + short + '" }'].join('\n');

  [same, next, blank, lineComment, blockComment, span, tucked, dataLine].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.deepEqual(marks.map((item) => item.code), ['W-CRISPR-LEN', 'I-CRISPR']);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'CrisprGuide');
    assert.equal(marks[0].severity, 'warning');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'CrisprGuide');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 30);
  });
  assert.equal(core.evaluateSource(next).diagnostics[0].line, 3);
  assert.equal(core.evaluateSource(tucked).diagnostics[0].line, 1);
  assert.equal(core.evaluateSource(span).guides[0].name, 'guide_gfp');

  const hiddenLine = '// sgrna g1 { spacer: "' + short + '" }\n';
  const hiddenBlock = ['/*', 'sgrna g1 {', '  spacer: "' + short + '"', '}', '*/'].join('\n');
  const innerComment = 'sgrna g1 {\n  // spacer: "' + short + '"\n}\n';
  const noBrace = 'sgrna: guide_gfp\nsequence gfp = "' + GUIDE + '"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + egfpSequence() + '"\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, ''].forEach((text) => {
    assert.deepEqual(published(text), []);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'CrisprGuide').status, coverage.MISSING);
  });

  const emptyBlock = 'sgrna g1 {\n  promoter: U6\n}\n';
  assert.deepEqual(published(emptyBlock), []);
  assert.equal(coverage.evaluate(emptyBlock).inventory.find((item) => item.source === 'CrisprGuide').status, coverage.MISSING);

  const yeast = coverage.evaluate('organism: S_cerevisiae\n' + spacer(GUIDE));
  const yeastRow = yeast.inventory.find((item) => item.source === 'CrisprGuide');
  assert.equal(yeastRow.status, coverage.EXECUTED);
  assert.notEqual(yeastRow.status, coverage.NOT_HOST);
});

test('examples and parts.json stay silent, and the module does not fetch', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'CrisprGuide');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'CrisprGuide'), []);
  ['W-CRISPR-LEN', 'CrisprGuide', 'crispr-guide-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/crispr-guide-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/nbt\.2808/);
  assert.match(file, /10\.1038\/nature14299/);
  assert.match(file, /10\.1016\/j\.cell\.2015\.09\.038/);
  assert.match(file, /10\.1038\/nbt\.3026/);
  assert.match(file, /10\.1126\/science\.1246981/);
  assert.match(file, /10\.1038\/ncomms11750/);
  assert.match(file, /Cong/);
  assert.match(file, /GTTTTAGAGCT/);
  assert.match(file, /25/);
  assert.match(file, /75/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/crispr-guide-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'CrisprGuide');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 30);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 40 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'CrisprGuide'), false);
});
