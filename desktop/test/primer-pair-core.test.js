'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/primer-pair-core.js');

const EGFP = fs.readFileSync(path.join(__dirname, '../../examples/crispr-biosafety/egfp-target.dna'), 'utf8')
  .split(/\n/)
  .filter((line) => line && !line.startsWith('>'))
  .join('')
  .replace(/\s+/g, '')
  .toUpperCase();

const FWD = 'ATGGTGAGCAAGGGCGAGGA';
const REV = 'GCCGGACACGCTGAACTT';
const REV_SITE = core.revcomp(REV);

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function assay(body, head) {
  return (head || 'pcr AmpGfp') + ' {\n' + body + '\n}\n';
}

function validBody(extra) {
  return '  template: "' + EGFP + '"\n  forward: "' + FWD + '"\n  reverse: "' + REV + '"'
    + (extra ? '\n' + extra : '');
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('a valid EGFP forward+reverse pair reports nearest-neighbor Tm, no warnings, and the exact amplicon', () => {
  assert.equal(EGFP.startsWith('ATGGTGAGCAAGGGCGAGGA'), true);
  assert.equal(EGFP.includes(REV_SITE), true);
  const text = assay(validBody());
  const report = core.evaluateSource(text);
  const found = report.diagnostics.map((item) => item.code);
  assert.equal(found.includes('W-PCR-LEN'), false);
  assert.equal(found.includes('W-PCR-GC'), false);
  assert.equal(found.includes('W-PCR-TM-RANGE'), false);
  assert.equal(found.includes('W-PCR-TM-DIFF'), false);
  assert.equal(found.includes('W-PCR-3END'), false);
  assert.equal(found.includes('W-PCR-DIMER'), false);
  assert.equal(found.includes('W-PCR-HAIRPIN'), false);
  assert.equal(found.includes('W-PCR-NO-BIND'), false);
  assert.equal(found.includes('W-PCR-MULTI-BIND'), false);
  assert.equal(found.includes('W-PCR-ORIENT'), false);
  assert.equal(found.includes('W-PCR-CHARS'), false);
  assert.deepEqual(found, ['I-PCR-AMPLICON', 'I-PCR']);
  const amp = report.diagnostics[0];
  assert.equal(amp.severity, 'info');
  assert.equal(amp.size, 96);
  assert.equal(amp.start, 1);
  assert.equal(amp.end, 96);
  assert.match(amp.message, /96 pb/);
  assert.match(amp.message, /1–96/);
  const info = report.diagnostics[1];
  assert.equal(info.severity, 'info');
  assert.match(info.message, /SantaLucia 1998/);
  assert.match(info.message, /50 mM/);
  assert.match(info.message, /250 nM/);
  assert.match(info.message, /ΔTm/);
  assert.match(info.message, /Q5\/Phusion/);
  assert.match(info.message, /Mg²⁺|Mg2\+/);
  assert.match(info.message, /DMSO/);
  assert.match(info.message, /genoma completo/);
  assert.match(info.message, /BLAST|inespecíficos/);
  const tmF = core.calcTm(FWD);
  const tmR = core.calcTm(REV);
  assert.equal(tmF >= 50 && tmF <= 72, true);
  assert.equal(tmR >= 50 && tmR <= 72, true);
  assert.equal(Math.abs(tmF - tmR) <= 5, true);
  assert.match(info.message, new RegExp(String(tmF).replace('.', '[,.]')));
  assert.equal(report.assays[0].primers[0].binding, FWD);
  assert.equal(report.assays[0].amplicon.size, 96);

  const sameLine = 'pcr p1 { forward: "' + FWD + '", reverse: "' + REV + '", template: "' + EGFP + '" }';
  assert.deepEqual(codes(sameLine), ['I-PCR-AMPLICON', 'I-PCR']);

  const named = [
    'sequence egfp = "' + EGFP + '"',
    'sequence fwdEgfp = "' + FWD + '"',
    'sequence revEgfp = "' + REV + '"',
    'primers AmpGfp {',
    '  template: egfp',
    '  forward: fwdEgfp',
    '  reverse: revEgfp',
    '  anneal: 58',
    '}',
  ].join('\n');
  const namedReport = core.evaluateSource(named);
  assert.deepEqual(namedReport.diagnostics.map((item) => item.code), ['I-PCR-AMPLICON', 'I-PCR']);
  assert.equal(namedReport.assays[0].primers[0].via, 'sequence');
  assert.equal(namedReport.assays[0].template.via, 'sequence');
  assert.match(namedReport.diagnostics[1].message, /[Aa]nneal\/ta 58/);
});

test('a reverse written on the plus strand, a double bind, and divergent primers are marked', () => {
  const direct = assay(
    '  template: "' + EGFP + '"\n  forward: "' + FWD + '"\n  reverse: "' + REV_SITE + '"',
  );
  const directReport = core.evaluateSource(direct);
  assert.equal(directReport.diagnostics.some((item) => item.code === 'W-PCR-NO-BIND'), true);
  const noBind = directReport.diagnostics.find((item) => item.code === 'W-PCR-NO-BIND');
  assert.match(noBind.message, /orientación directa/);
  assert.match(noBind.message, /falta el complemento inverso del cebador reverse/);
  assert.equal(directReport.diagnostics.some((item) => item.code === 'I-PCR-AMPLICON'), false);

  const doubled = assay(
    '  template: "' + FWD + 'ACGTACGTAC' + FWD + EGFP.slice(20) + '"\n  forward: "' + FWD + '"\n  reverse: "' + REV + '"',
  );
  const multi = core.evaluateSource(doubled);
  assert.equal(multi.diagnostics.some((item) => item.code === 'W-PCR-MULTI-BIND'), true);
  assert.match(multi.diagnostics.find((item) => item.code === 'W-PCR-MULTI-BIND').message, /sitios exactos/);

  const divergedTemplate = REV_SITE + 'ACGTACGTACGTACGTAC' + FWD;
  const diverged = assay(
    '  template: "' + divergedTemplate + '"\n  forward: "' + FWD + '"\n  reverse: "' + REV + '"',
  );
  const orient = core.evaluateSource(diverged);
  assert.equal(orient.diagnostics.some((item) => item.code === 'W-PCR-ORIENT'), true);
  assert.match(orient.diagnostics.find((item) => item.code === 'W-PCR-ORIENT').message, /divergente/);
  assert.equal(orient.diagnostics.some((item) => item.code === 'I-PCR-AMPLICON'), false);
});

test('a 5-prime cloning tail does not distort Tm or the template search', () => {
  const tailed = assay(
    '  template: "' + EGFP + '"\n  forward: "gcggccgc|' + FWD + '"\n  reverse: "aagctt+' + REV + '"',
  );
  const report = core.evaluateSource(tailed);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-PCR-AMPLICON', 'I-PCR']);
  assert.equal(report.assays[0].primers[0].tail5, 'GCGGCCGC');
  assert.equal(report.assays[0].primers[0].binding, FWD);
  assert.equal(report.assays[0].primers[1].tail5, 'AAGCTT');
  assert.equal(report.assays[0].primers[1].binding, REV);
  assert.equal(core.calcTm(report.assays[0].primers[0].binding), core.calcTm(FWD));
  assert.equal(core.splitTail('gcggccgc|' + FWD).binding, FWD);
  assert.equal(report.diagnostics[0].size, 96);
  assert.match(report.diagnostics[1].message, /cola 5/);
});

test('length, GC, degenerate bases, Tm range and Tm difference emit the declared warnings', () => {
  const short = assay('  forward: "ATGGTGAGCAAGGGCG"\n  reverse: "' + REV + '"');
  assert.equal(codes(short).includes('W-PCR-LEN'), true);
  assert.match(core.evaluateSource(short).diagnostics.find((item) => item.code === 'W-PCR-LEN').message, /16 nt/);

  const long = assay('  forward: "ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTG"');
  assert.equal(codes(long).includes('W-PCR-LEN'), true);

  const gc = assay('  reverse: "GGTGGCATCGCCCTCGCCCT"');
  const gcReport = core.evaluateSource(gc);
  assert.equal(gcReport.diagnostics.some((item) => item.code === 'W-PCR-GC'), true);
  assert.match(gcReport.diagnostics.find((item) => item.code === 'W-PCR-GC').message, /75/);

  const chars = assay('  forward: "ATGGTGAGCAAGGGCGAGGN"');
  const charsReport = core.evaluateSource(chars);
  assert.equal(charsReport.diagnostics.some((item) => item.code === 'W-PCR-CHARS'), true);
  assert.match(charsReport.diagnostics.find((item) => item.code === 'W-PCR-CHARS').message, /N/);
  assert.equal(charsReport.assays[0].primers[0].tm, null);
  assert.match(charsReport.diagnostics.find((item) => item.code === 'I-PCR').message, /no se inventa|sin Tm nearest-neighbor/);

  const cold = assay('  primer: "ATATATATATATATATATAT"');
  assert.equal(codes(cold).includes('W-PCR-TM-RANGE'), true);
  assert.equal(codes(cold).includes('W-PCR-GC'), true);

  const hot = assay('  primer: "GCGCGCGCGCGCGCGCGCGC"');
  assert.equal(codes(hot).includes('W-PCR-TM-RANGE'), true);

  const diff = assay('  forward: "' + FWD + '"\n  reverse: "GGTGGCATCGCCCTCGCCCT"');
  const diffReport = core.evaluateSource(diff);
  assert.equal(diffReport.diagnostics.some((item) => item.code === 'W-PCR-TM-DIFF'), true);
  assert.match(diffReport.diagnostics.find((item) => item.code === 'W-PCR-TM-DIFF').message, /5 °C/);
});

test('an exact 5.0 C Tm difference does not emit W-PCR-TM-DIFF after rounding', () => {
  const text = 'pcr exact5 { forward: "GAGGAGATGGGAGAGGGAGGGGGG"; reverse: "AGGGGAAAGGAGAAGAGAGAGGGA" }';
  const report = core.evaluateSource(text);
  assert.equal(core.calcTm('GAGGAGATGGGAGAGGGAGGGGGG'), 64.4);
  assert.equal(core.calcTm('AGGGGAAAGGAGAAGAGAGAGGGA'), 59.4);
  assert.equal(Math.abs(64.4 - 59.4) > 5, true);
  assert.equal(report.assays[0].tmDiff, 5);
  assert.equal(report.diagnostics.some((item) => item.code === 'W-PCR-TM-DIFF'), false);
});

test('separator-only primers stay silent and a leftover separator is W-PCR-CHARS', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  ['pcr c8 { forward: "|" }', 'pcr c9 { forward: "+" }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'PrimerPair'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'PrimerPair');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });

  const doubled = 'pcr dbl { forward: "AAAA|CTGGACTAGTCAGTC|ATGCTG" }';
  const doubledReport = core.evaluateSource(doubled);
  assert.equal(doubledReport.diagnostics.some((item) => item.code === 'W-PCR-CHARS'), true);
  assert.match(doubledReport.diagnostics.find((item) => item.code === 'W-PCR-CHARS').message, /\|/);
  assert.equal(diag.runDiagnostics(doubled).some((item) => item.source === 'PrimerPair' && item.code === 'W-PCR-CHARS'), true);
});

test('3-prime GC clamp or homopolymer, 3-prime dimers, and an internal hairpin are marked', () => {
  const clamp = assay('  forward: "ATGGTGAGCAAGGGCGCGCG"');
  assert.equal(codes(clamp).includes('W-PCR-3END'), true);
  assert.match(core.evaluateSource(clamp).diagnostics.find((item) => item.code === 'W-PCR-3END').message, /G\/C|GC/);

  const homo = assay('  forward: "ATGGTGAGCAAGGGCGAAAA"');
  assert.equal(codes(homo).includes('W-PCR-3END'), true);
  assert.match(core.evaluateSource(homo).diagnostics.find((item) => item.code === 'W-PCR-3END').message, /AAAA|homopolímero/);

  const self = assay('  primer: "ACGTACGTACGTACGTACGT"');
  assert.equal(codes(self).includes('W-PCR-DIMER'), true);
  assert.match(core.evaluateSource(self).diagnostics.find((item) => item.code === 'W-PCR-DIMER').message, /autodímero/);

  const hetero = assay('  forward: "' + FWD + '"\n  reverse: "' + core.revcomp(FWD) + '"');
  const heteroReport = core.evaluateSource(hetero);
  assert.equal(heteroReport.diagnostics.some((item) => item.code === 'W-PCR-DIMER' && /heterodímero/.test(item.message)), true);

  const hairpin = assay('  primer: "GCGCGTTTTTCGCGCATGAA"');
  const hairpinReport = core.evaluateSource(hairpin);
  assert.equal(hairpinReport.diagnostics.some((item) => item.code === 'W-PCR-HAIRPIN'), true);
  assert.match(hairpinReport.diagnostics.find((item) => item.code === 'W-PCR-HAIRPIN').message, /tallo invertido-complementario/);
  assert.equal(core.findHairpin('GCGCGTTTTTCGCGCATGAA').stem >= 5, true);
  assert.equal(core.findHairpin(FWD), null);
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const broken = 'ATGGTGAGCAAGGGCG';

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'PrimerPair');
  }

  const same = 'pcr p1 {\n  forward: "' + broken + '"\n}\n';
  const next = ['pcr p1', '{', '  forward: "' + broken + '"', '}'].join('\n');
  const blank = ['pcr p1', '', '{', '  forward: "' + broken + '"', '}'].join('\n');
  const lineComment = ['pcr p1', '// nota de la PCR', '{', '  forward: "' + broken + '"', '}'].join('\n');
  const blockComment = ['primers', '/* nota de la PCR */', '{', '  fwd: "' + broken + '"', '}'].join('\n');
  const span = ['pcr AmpGfp', '/* nota', '   de la PCR */', '{', '  f: "' + broken + '"', '}'].join('\n');
  const tucked = 'pcr p1 { forward: "' + broken + '" }';
  const named = 'primers { r: "' + broken + '" }';

  [same, next, blank, lineComment, blockComment, span, tucked, named].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'W-PCR-LEN'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'PrimerPair');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'PrimerPair');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 32);
  });
  assert.equal(core.evaluateSource(next).diagnostics.find((item) => item.code === 'W-PCR-LEN').line, 3);
  assert.equal(core.evaluateSource(tucked).assays[0].line, 1);
  assert.equal(core.evaluateSource(span).assays[0].name, 'AmpGfp');

  const inline = 'pcr p1 { forward: "' + FWD + '", reverse: "' + REV + '", template: "' + EGFP + '" }';
  assert.deepEqual(published(inline).map((item) => item.code), ['I-PCR-AMPLICON', 'I-PCR']);
  assert.equal(coverage.evaluate(inline).inventory.find((item) => item.source === 'PrimerPair').status, coverage.EXECUTED);

  const hiddenLine = '// pcr p1 { forward: "' + broken + '" }\n';
  const hiddenBlock = ['/*', 'pcr p1 {', '  forward: "' + broken + '"', '}', '*/'].join('\n');
  const innerComment = 'pcr p1 {\n  // forward: "' + broken + '"\n}\n';
  const noBrace = 'pcr: AmpGfp\nsequence gfp = "' + EGFP + '"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + EGFP + '"\n}\n';
  const emptyBlock = 'pcr p1 {\n  note: hola\n}\n';
  const templateOnly = 'pcr p1 {\n  template: "' + EGFP + '"\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, emptyBlock, templateOnly, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'PrimerPair').status, coverage.MISSING);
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
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'PrimerPair');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'PrimerPair'), []);
  ['W-PCR-LEN', 'PrimerPair', 'primer-pair-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/primer-pair-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1073\/pnas\.95\.4\.1460/);
  assert.match(file, /10\.1021\/bi034621r/);
  assert.match(file, /10\.1101\/gr\.3\.3\.s30/);
  assert.match(file, /10\.1093\/nar\/gks596/);
  assert.match(file, /SantaLucia/);
  assert.match(file, /Owczarzy/);
  assert.match(file, /Dieffenbach/);
  assert.match(file, /Untergasser/);
  assert.match(file, /Q5\/Phusion/);
  assert.match(file, /genoma completo|complete genome/);
  assert.match(file, /SynBioPrimerPair/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/primer-pair-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'PrimerPair');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 32);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 28 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'PrimerPair'), false);
});
