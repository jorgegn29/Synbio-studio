'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/fusion-frame-core.js');

const CDS = 'ATGAAAGGGAAAGGGAAA';
const LINKER_GS = 'GGTGGTGGTGGTAGT';
const TAG = 'CACCACCACCACCACCACTAA';
const TAG_OPEN = 'CACCACCACCACCACCAC';
const REPEAT = 'GGTGGCGGTGGCTCTGGTGGCGGTGGCTCT';
const VARIED = 'GGTGGAGGCGGGTCTGGCGGGGGTGGAAGC';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function fusion(body, head) {
  return (head || 'fusion HisGfp') + ' {\n' + body + '\n}\n';
}

function withParts(cds, linker, tag, extra) {
  return (extra || '') + fusion(
    '  cds: "' + cds + '"\n  linker: "' + linker + '"\n  tag: "' + tag + '"',
  );
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('a valid DNA fusion with a GS linker and a His6 stop has only the summary', () => {
  const text = withParts(CDS, LINKER_GS, TAG);
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-FUS']);
  const info = report.diagnostics[0];
  assert.equal(info.severity, 'info');
  assert.match(info.message, /3 segmentos/);
  assert.match(info.message, /17 aa/);
  assert.match(info.message, /54 nt/);
  assert.match(info.message, /Marco conservado: sí/);
  assert.match(info.message, /flexible tipo GS/);
  assert.match(info.message, /plegamiento 3D/);
  assert.match(info.message, /estabilidad térmica/);
  assert.match(info.message, /solubilidad/);
  assert.match(info.message, /actividad enzimática/);
  assert.match(info.message, /no predice/i);
  assert.equal(core.findDnaRepeat(LINKER_GS), null);
  assert.equal(core.translateDna(LINKER_GS).aa, 'GGGGS');

  const sameLine = 'fusion f1 { cds: "ATGAAAGGG", linker: "GGGGS", tag: "CACCACCACCACCACCACTAA" }';
  assert.deepEqual(codes(sameLine), ['I-FUS']);
  assert.match(core.evaluateSource(sameLine).diagnostics[0].message, /flexible tipo GS/);

  const rigid = fusion('  cds: "' + CDS + '"\n  linker: aa:EAAAKEAAAK\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(rigid), ['I-FUS']);
  assert.match(core.evaluateSource(rigid).diagnostics[0].message, /rígido tipo EAAAK/);

  const custom = fusion('  cds: "' + CDS + '"\n  linker: aa:HHHHHH\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(custom), ['I-FUS']);
  assert.match(core.evaluateSource(custom).diagnostics[0].message, /personalizado/);
  assert.equal(codes(fusion('  cds: "' + CDS + '"\n  linker: aa:GGS\n  tag: "' + TAG + '"')).includes('W-FUS-SHORT-LINKER'), false);
});

test('an internal stop before the linker or tag, and a star in amino acids, are marked', () => {
  const dna = fusion('  cds: "ATGAAATAAGGGAAA"\n  linker: aa:GGGGS\n  tag: "' + TAG + '"');
  const dnaReport = core.evaluateSource(dna);
  assert.deepEqual(dnaReport.diagnostics.map((item) => item.code), ['W-FUS-INTERNAL-STOP', 'I-FUS']);
  assert.match(dnaReport.diagnostics[0].message, /TAA/);
  assert.match(dnaReport.diagnostics[0].message, /codón 3/);
  assert.equal(dnaReport.diagnostics[0].severity, 'warning');

  const early = fusion('  cds: "ATGAAATAA"\n  linker: aa:GGGGS\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(early), ['W-FUS-INTERNAL-STOP', 'I-FUS']);

  const aa = fusion('  domain: aa:MK*LL\n  linker: aa:GGGGS\n  tag: aa:HHHHHH');
  const aaReport = core.evaluateSource(aa);
  assert.deepEqual(aaReport.diagnostics.map((item) => item.code), ['W-FUS-INTERNAL-STOP', 'I-FUS']);
  assert.match(aaReport.diagnostics[0].message, /residuo 3/);
  assert.equal(aaReport.diagnostics[0].message.includes('W-FUS-NO-START'), false);
  assert.equal(codes(aa).includes('W-FUS-NO-STOP'), false);

  const terminalAa = fusion('  domain: aa:MKTLLL\n  tag: aa:HHHHHH*');
  assert.deepEqual(codes(terminalAa), ['I-FUS']);

  const terminalDna = withParts(CDS, LINKER_GS, TAG);
  assert.equal(codes(terminalDna).includes('W-FUS-INTERNAL-STOP'), false);
});

test('DNA whose length is not a multiple of 3 breaks the frame', () => {
  const text = fusion('  cds: "ATGAAAG"\n  linker: aa:GGGGS\n  tag: "' + TAG + '"');
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['W-FUS-FRAMESHIFT', 'I-FUS']);
  assert.match(report.diagnostics[0].message, /7 nt/);
  assert.match(report.diagnostics[0].message, /resto 1/);
  assert.match(report.diagnostics[1].message, /Marco conservado: no/);
  assert.equal(report.diagnostics[0].remainder, 1);
});

test('a missing ATG warns, GTG or TTG in explicit E. coli does not, and a missing final stop warns', () => {
  const noStart = fusion('  cds: "AAAGGGAAAGGGAAAGGG"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(noStart), ['W-FUS-NO-START', 'I-FUS']);
  assert.match(core.evaluateSource(noStart).diagnostics[0].message, /AAA/);

  const gtgBare = fusion('  cds: "GTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(gtgBare), ['W-FUS-NO-START', 'I-FUS']);

  const gtgColi = 'organism: E_coli\n' + fusion('  cds: "GTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  const gtgReport = core.evaluateSource(gtgColi);
  assert.deepEqual(gtgReport.diagnostics.map((item) => item.code), ['I-FUS']);
  assert.match(gtgReport.diagnostics[0].message, /GTG/);
  assert.match(gtgReport.diagnostics[0].message, /no se emite W-FUS-NO-START/);

  const ttgColi = 'organism: Escherichia coli\n' + fusion('  cds: "TTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(ttgColi), ['I-FUS']);
  assert.match(core.evaluateSource(ttgColi).diagnostics[0].message, /TTG/);

  const inside = fusion('  organism: E_coli\n  cds: "GTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(inside), ['I-FUS']);

  const gtgHuman = 'organism: humano\n' + fusion('  cds: "GTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(gtgHuman), ['W-FUS-NO-START', 'I-FUS']);
  const ttgYeast = 'organism: levadura\n' + fusion('  cds: "TTGAAAGGGAAAGGGAAA"\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(ttgYeast), ['W-FUS-NO-START', 'I-FUS']);

  const noStop = fusion('  cds: "' + CDS + '"\n  tag: "' + TAG_OPEN + '"');
  const stopReport = core.evaluateSource(noStop);
  assert.deepEqual(stopReport.diagnostics.map((item) => item.code), ['W-FUS-NO-STOP', 'I-FUS']);
  assert.match(stopReport.diagnostics[0].message, /CAC/);
  assert.match(stopReport.diagnostics[0].message, /TAA/);

  const aaTail = fusion('  cds: "' + CDS + '"\n  tag: aa:HHHHHH');
  assert.equal(codes(aaTail).includes('W-FUS-NO-STOP'), false);
  assert.equal(codes(fusion('  domain: aa:MKTLLL\n  cds: "AAAGGGAAAGGGAAAGGG"')).includes('W-FUS-NO-START'), false);

  assert.equal(core.classifyHost('Escherichia coli').kind, 'bacteria');
  assert.equal(core.classifyHost('E_coli').kind, 'bacteria');
  assert.equal(core.classifyHost('DH5α').kind, 'bacteria');
  assert.equal(core.classifyHost('mamífero').kind, 'eukaryote');
  assert.equal(core.classifyHost('procariota').kind, 'bacteria');
  assert.equal(core.classifyHost('eucariota').kind, 'eukaryote');
  assert.equal(core.classifyHost('Bacillus subtilis').kind, 'bacteria');
  assert.equal(core.foldHost('mamífero').includes('mamifero'), true);
});

test('short, hydrophobic, cysteine, and exact DNA repeats in linkers are marked, and synonymous codons are not', () => {
  const short = fusion('  cds: "' + CDS + '"\n  linker: aa:GS\n  tag: "' + TAG + '"');
  const shortReport = core.evaluateSource(short);
  assert.deepEqual(shortReport.diagnostics.map((item) => item.code), ['W-FUS-SHORT-LINKER', 'I-FUS']);
  assert.match(shortReport.diagnostics[0].message, /2 aminoácidos/);
  assert.match(shortReport.diagnostics[0].message, /10\.1016\/j\.addr\.2012\.09\.039/);
  assert.deepEqual(codes(fusion('  cds: "' + CDS + '"\n  linker: aa:G\n  tag: "' + TAG + '"')), ['W-FUS-SHORT-LINKER', 'I-FUS']);
  assert.deepEqual(codes(fusion('  cds: "' + CDS + '"\n  linker: dna:GGTGGT\n  tag: "' + TAG + '"')), ['W-FUS-SHORT-LINKER', 'I-FUS']);

  const half = fusion('  cds: "' + CDS + '"\n  linker: aa:LLLGGG\n  tag: "' + TAG + '"');
  assert.equal(codes(half).includes('W-FUS-HYDROPHOBIC'), false);
  const oily = fusion('  cds: "' + CDS + '"\n  linker: aa:LLLLGG\n  tag: "' + TAG + '"');
  const oilyReport = core.evaluateSource(oily);
  assert.deepEqual(oilyReport.diagnostics.map((item) => item.code), ['W-FUS-HYDROPHOBIC', 'I-FUS']);
  assert.match(oilyReport.diagnostics[0].message, /4 de 6/);
  assert.match(oilyReport.diagnostics[0].message, /50%/);
  assert.equal(oilyReport.diagnostics[0].message.includes('W-FUS-SHORT-LINKER'), false);

  const cys = fusion('  cds: "' + CDS + '"\n  linker: aa:GGGGC\n  tag: "' + TAG + '"');
  const cysReport = core.evaluateSource(cys);
  assert.deepEqual(cysReport.diagnostics.map((item) => item.code), ['W-FUS-CYS-LINKER', 'I-FUS']);
  assert.match(cysReport.diagnostics[0].message, /cisteína/i);

  const dnaCys = fusion('  cds: "' + CDS + '"\n  linker: "GGTGGTTGTGGTTCT"\n  tag: "' + TAG + '"');
  assert.equal(core.translateDna('GGTGGTTGTGGTTCT').aa, 'GGCGS');
  assert.deepEqual(codes(dnaCys), ['W-FUS-CYS-LINKER', 'I-FUS']);
  const dnaLetters = fusion('  cds: "' + CDS + '"\n  linker: "GGCGGTGGCGGTAGC"\n  tag: "' + TAG + '"');
  assert.equal(core.translateDna('GGCGGTGGCGGTAGC').aa, 'GGGGS');
  assert.equal(codes(dnaLetters).includes('W-FUS-CYS-LINKER'), false);

  const repeated = fusion('  cds: "' + CDS + '"\n  linker: "' + REPEAT + '"\n  tag: "' + TAG + '"');
  const repeatReport = core.evaluateSource(repeated);
  assert.deepEqual(repeatReport.diagnostics.map((item) => item.code), ['W-FUS-LINK-REPEAT', 'I-FUS']);
  assert.match(repeatReport.diagnostics[0].message, /GGTGGCGGTGGCTCT/);
  assert.match(repeatReport.diagnostics[0].message, /15 nt/);
  assert.equal(repeatReport.diagnostics[0].first, 1);
  assert.equal(repeatReport.diagnostics[0].second, 16);
  assert.match(repeatReport.diagnostics[1].message, /flexible tipo GS/);

  const varied = fusion('  cds: "' + CDS + '"\n  linker: "' + VARIED + '"\n  tag: "' + TAG + '"');
  assert.equal(core.translateDna(VARIED).aa, 'GGGGSGGGGS');
  assert.equal(core.findDnaRepeat(VARIED), null);
  assert.deepEqual(codes(varied), ['I-FUS']);
  assert.equal(codes(varied).includes('W-FUS-LINK-REPEAT'), false);
});

test('a 2A peptide warns in an explicit bacterial host and stays quiet in human or yeast', () => {
  const p2a = 'organism: E_coli\n' + fusion('  cds: "' + CDS + '"\n  peptide2a: P2A\n  tag: "' + TAG + '"');
  const p2aReport = core.evaluateSource(p2a);
  assert.deepEqual(p2aReport.diagnostics.map((item) => item.code), ['W-FUS-2A-PROK', 'I-FUS']);
  assert.match(p2aReport.diagnostics[0].message, /P2A/);
  assert.match(p2aReport.diagnostics[0].message, /10\.1099\/0022-1317-82-5-1027/);
  assert.match(p2aReport.diagnostics[0].message, /10\.1038\/nbt957/);
  assert.match(p2aReport.diagnostics[0].message, /80S/);
  assert.match(p2aReport.diagnostics[0].message, /70S/);
  assert.match(p2aReport.diagnostics[1].message, /péptido 2A/);
  assert.equal(p2aReport.diagnostics.map((item) => item.code).includes('W-FUS-CYS-LINKER'), false);

  const t2a = 'host: Bacillus subtilis\n' + fusion('  cds: "' + CDS + '"\n  2a: T2A\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(t2a), ['W-FUS-2A-PROK', 'I-FUS']);
  assert.equal(codes(t2a).includes('W-FUS-CYS-LINKER'), false);

  const motif = 'organism: procariota\n' + fusion(
    '  cds: "' + CDS + '"\n  linker: aa:GSGATNFSLLKQAGDVEENPGP\n  tag: "' + TAG + '"',
  );
  const motifReport = core.evaluateSource(motif);
  assert.equal(motifReport.diagnostics[0].code, 'W-FUS-2A-PROK');
  assert.match(motifReport.diagnostics[0].message, /DXEXNPGP|DVEENPGP|2A/);
  assert.match(motifReport.diagnostics.map((item) => item.code).join(','), /I-FUS/);
  assert.equal(motifReport.diagnostics.some((item) => item.code === 'W-FUS-CYS-LINKER'), false);
  assert.equal(motifReport.diagnostics.some((item) => item.code === 'W-FUS-HYDROPHOBIC'), false);

  ['organism: humano', 'organism: levadura', 'host: mamífero', 'organism: eucariota'].forEach((host) => {
    const text = host + '\n' + fusion('  cds: "' + CDS + '"\n  peptide2a: P2A\n  tag: "' + TAG + '"');
    const report = core.evaluateSource(text);
    assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-FUS'], host);
    assert.match(report.diagnostics[0].message, /no se emite W-FUS-2A-PROK/);
  });

  const unnamed = fusion('  cds: "' + CDS + '"\n  peptide2a: P2A\n  tag: "' + TAG + '"');
  assert.deepEqual(codes(unnamed), ['I-FUS']);
  assert.match(core.evaluateSource(unnamed).diagnostics[0].message, /no se emite W-FUS-2A-PROK/);
});

test('a sequence name declared outside the fusion block resolves to DNA', () => {
  const text = [
    'sequence gfp = "' + CDS + '"',
    'sequence his = "' + TAG + '"',
    'fusion HisGfp {',
    '  cds: gfp',
    '  linker: aa:GGGGS',
    '  tag: his',
    '}',
  ].join('\n');
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-FUS']);
  assert.equal(report.fusions[0].segments[0].kind, 'dna');
  assert.equal(report.fusions[0].segments[0].dna, CDS);
  assert.equal(report.fusions[0].segments[0].via, 'sequence');
  assert.equal(report.fusions[0].segments[2].dna, TAG);
  assert.match(report.diagnostics[0].message, /Marco conservado: sí/);
  assert.match(report.diagnostics[0].message, /flexible tipo GS/);

  const prefixed = fusion('  part: dna:' + CDS + '\n  domain: protein:GGGGS\n  segment: aa:HHHHHH');
  const parsed = core.evaluateSource(prefixed);
  assert.deepEqual(parsed.diagnostics.map((item) => item.code), ['I-FUS']);
  assert.equal(parsed.fusions[0].segments[0].kind, 'dna');
  assert.equal(parsed.fusions[0].segments[1].kind, 'aa');
  assert.equal(parsed.fusions[0].segments[1].aa, 'GGGGS');
  assert.equal(parsed.fusions[0].segments[2].aa, 'HHHHHH');
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const broken = 'ATGAAAG';
  const close = '  tag: "' + TAG + '"';

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'FusionFrame');
  }

  const same = 'fusion f1 {\n  cds: "' + broken + '"\n' + close + '\n}\n';
  const next = ['fusion f1', '{', '  cds: "' + broken + '"', close, '}'].join('\n');
  const blank = ['fusion f1', '', '{', '  cds: "' + broken + '"', close, '}'].join('\n');
  const lineComment = ['fusion f1', '// nota de la fusión', '{', '  cds: "' + broken + '"', close, '}'].join('\n');
  const blockComment = ['fusion', '/* nota de la fusión */', '{', '  cds: "' + broken + '"', close, '}'].join('\n');
  const span = ['fusion HisGfp', '/* nota', '   de la fusión */', '{', '  cds: "' + broken + '"', close, '}'].join('\n');
  const tucked = 'fusion f1 { cds: "' + broken + '", tag: "' + TAG + '" }';
  const named = 'fusion { cds: dna:' + broken + ', tag: "' + TAG + '" }';

  [same, next, blank, lineComment, blockComment, span, tucked, named].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.deepEqual(marks.map((item) => item.code), ['W-FUS-FRAMESHIFT', 'I-FUS']);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'FusionFrame');
    assert.equal(marks[0].severity, 'warning');
    assert.equal(marks[1].severity, 'info');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'FusionFrame');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 31);
  });
  assert.equal(core.evaluateSource(next).diagnostics[0].line, 3);
  assert.equal(core.evaluateSource(next).diagnostics[1].line, 1);
  assert.equal(core.evaluateSource(tucked).diagnostics[0].line, 1);
  assert.equal(core.evaluateSource(span).fusions[0].name, 'HisGfp');

  const inline = 'fusion f1 { cds: "' + CDS + '", linker: "GGGGS", tag: "' + TAG + '" }';
  assert.deepEqual(published(inline).map((item) => item.code), ['I-FUS']);
  assert.equal(coverage.evaluate(inline).inventory.find((item) => item.source === 'FusionFrame').status, coverage.EXECUTED);

  const hiddenLine = '// fusion f1 { cds: "' + broken + '" }\n';
  const hiddenBlock = ['/*', 'fusion f1 {', '  cds: "' + broken + '"', '}', '*/'].join('\n');
  const innerComment = 'fusion f1 {\n  // cds: "' + broken + '"\n}\n';
  const noBrace = 'fusion: HisGfp\nsequence gfp = "' + CDS + '"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + CDS + 'TAA"\n}\n';
  const sequenceKey = 'fusion f1 {\n  sequence: "' + CDS + '"\n}\n';
  const emptyBlock = 'fusion f1 {\n  note: hola\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, sequenceKey, emptyBlock, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'FusionFrame').status, coverage.MISSING);
  });

  const yeast = coverage.evaluate('organism: S_cerevisiae\n' + withParts(CDS, LINKER_GS, TAG));
  const yeastRow = yeast.inventory.find((item) => item.source === 'FusionFrame');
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
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'FusionFrame');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'FusionFrame'), []);
  ['W-FUS-FRAMESHIFT', 'FusionFrame', 'fusion-frame-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/fusion-frame-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1016\/j\.addr\.2012\.09\.039/);
  assert.match(file, /10\.1099\/0022-1317-82-5-1027/);
  assert.match(file, /10\.1038\/nbt957/);
  assert.match(file, /Chen/);
  assert.match(file, /Donnelly/);
  assert.match(file, /Szymczak/);
  assert.match(file, /GGGGS/);
  assert.match(file, /EAAAK/);
  assert.match(file, /plegamiento 3D|3D folding/);
  assert.match(file, /solubility|solubilidad/);
  assert.match(file, /enzymatic activity|actividad enzimática/);
  assert.match(file, /SynBioFusionFrame/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/fusion-frame-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'FusionFrame');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 31);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 41 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'FusionFrame'), false);
});
