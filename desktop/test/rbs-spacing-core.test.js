const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/rbs-spacing-core.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function rbs(sequence, hostLine) {
  return src([
    'circuit Geometry {',
    hostLine || '  host: "E_coli"',
    '  rbs rCustom {',
    '    sequence: "' + sequence + '"',
    '  }',
    '}',
  ]);
}

function gagt(aligned, codon) {
  return 'GAGGT' + 'A'.repeat(aligned) + (codon || 'ATG');
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(bio|bioscript|json)$/i.test(entry.name)) out.push(full);
  });
}

test('Chen D5 oligo is the aligned optimum of 5 and D3 and D4 are not warnings', () => {
  const d5 = core.locate('TCGATGAGGTCACATATG');
  assert.equal(d5.reason, 'match');
  assert.equal(d5.core, 'GAGGT');
  assert.equal(d5.codon, 'ATG');
  assert.equal(d5.aligned, 5);
  assert.deepEqual(codes(core.evaluateSource(rbs('TCGATGAGGTCACATATG'))), []);

  const d4 = core.locate('TCGATGAGGTCCATATG');
  assert.equal(d4.aligned, 4);
  assert.equal(d4.codon, 'ATG');
  const near = core.evaluateSource(rbs('TCGATGAGGTCCATATG'));
  assert.deepEqual(codes(near), ['I-RBS-SPACE']);
  assert.equal(near.diagnostics[0].severity, 'info');
  assert.match(near.diagnostics[0].message, /80/);
  assert.match(near.diagnostics[0].message, /no es un umbral/);

  const d3 = core.locate('TCGATGAGGTCATATG');
  assert.equal(d3.aligned, 3);
  assert.deepEqual(codes(core.evaluateSource(rbs('TCGATGAGGTCATATG'))), ['I-RBS-SPACE']);
  assert.equal(core.evaluateSource(rbs('TCGATGAGGTCATATG')).diagnostics[0].message.includes('W-RBS'), false);
});

test('aligned spacing follows SDref on the GAGGU series and on both Ringquist minima', () => {
  assert.equal(core.locate(gagt(5)).aligned, 5);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5)))), []);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(4)))), ['I-RBS-SPACE']);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(6)))), ['I-RBS-SPACE']);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(7)))), ['I-RBS-SPACE']);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(15)))), ['I-RBS-SPACE']);

  const interpolated = core.evaluateSource(rbs(gagt(8)));
  assert.deepEqual(codes(interpolated), ['I-RBS-SPACE']);
  assert.match(interpolated.diagnostics[0].message, /heurístic/i);

  const taagg = core.locate('TAAGG' + 'A'.repeat(9) + 'ATG');
  assert.equal(taagg.aligned, 5);
  assert.equal(taagg.codon, 'ATG');
  assert.deepEqual(codes(core.evaluateSource(rbs('TAAGG' + 'A'.repeat(9) + 'ATG'))), []);

  const minimum = core.locate('TAAGGAGG' + 'AAA' + 'ATG');
  assert.equal(minimum.core, 'TAAGGAGG');
  assert.equal(minimum.aligned, 2);
  assert.deepEqual(codes(core.evaluateSource(rbs('TAAGGAGG' + 'AAA' + 'ATG'))), ['I-RBS-SPACE']);

  const aagga = core.locate('AAGGA' + 'AAAAA' + 'ATG');
  assert.equal(aagga.core, 'AAGGA');
  assert.equal(aagga.aligned, 2);

  const below = core.locate('TAAGGAGG' + 'AA' + 'ATG');
  assert.equal(below.aligned, 1);
  const short = core.evaluateSource(rbs('TAAGGAGG' + 'AA' + 'ATG'));
  assert.deepEqual(codes(short), ['W-RBS-SHORT']);
  assert.equal(short.diagnostics[0].severity, 'warning');
  assert.match(short.diagnostics[0].message, /heurístic/i);
  assert.match(short.diagnostics[0].message, /no es una predicción/);

  assert.equal(core.locate(gagt(0)).aligned, 0);
  assert.deepEqual(codes(core.evaluateSource(rbs('GAGGTATG'))), ['W-RBS-SHORT']);
  const tooLong = core.evaluateSource(rbs(gagt(16)));
  assert.deepEqual(codes(tooLong), ['W-RBS-LONG']);
  assert.match(tooLong.diagnostics[0].message, /heurístic/i);
  assert.match(tooLong.diagnostics[0].message, /15/);
  assert.equal(tooLong.diagnostics[0].message.includes('TIR'), false);
});

test('start codon hierarchy, a missing start, and a pasted-backwards core', () => {
  const gug = core.evaluateSource(rbs(gagt(5, 'GTG')));
  assert.deepEqual(codes(gug), ['W-RBS-ALT']);
  assert.match(gug.diagnostics[0].message, /GTG/);
  assert.match(gug.diagnostics[0].message, /10\.1111\/j\.1365-2958\.1992\.tb01561\.x/);
  assert.equal(gug.diagnostics[0].severity, 'warning');

  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5, 'TTG')))), ['W-RBS-ALT']);

  const ctg = core.evaluateSource(rbs(gagt(5, 'CTG')));
  assert.deepEqual(codes(ctg), ['W-RBS-NONCANON']);
  assert.match(ctg.diagnostics[0].message, /0,007/);
  assert.match(ctg.diagnostics[0].message, /no son umbrales/);

  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5, 'ATT')))), ['W-RBS-NONCANON']);

  const leader = core.evaluateSource(rbs('GAGGTAAAAAA'));
  assert.deepEqual(codes(leader), ['W-RBS-NOSTART']);
  assert.deepEqual(codes(core.evaluateSource(rbs('AAAGAGGAGAAA'))), ['W-RBS-NOSTART']);

  const jammed = core.locate('AAAGAGGAGAAAATG');
  assert.equal(jammed.core, 'AGGAG');
  assert.equal(jammed.aligned, 1);
  assert.deepEqual(codes(core.evaluateSource(rbs('AAAGAGGAGAAAATG'))), ['W-RBS-SHORT']);

  const scar = core.locate('AAAGAGGAGAAATACTAGATG');
  assert.equal(scar.aligned, 7);
  assert.equal(scar.codon, 'ATG');
  assert.deepEqual(codes(core.evaluateSource(rbs('AAAGAGGAGAAATACTAGATG'))), ['I-RBS-SPACE']);

  const backwards = core.evaluateSource(rbs('CCTCCTAAAAAAATG'));
  assert.deepEqual(codes(backwards), ['W-RBS-REVERSE']);
  assert.match(backwards.diagnostics[0].message, /CCTCCT/);
  assert.match(backwards.diagnostics[0].message, /AGGAGG/);
  assert.deepEqual(codes(core.evaluateSource(rbs('AGGAGGAAAAAAATGCCTCCT'))), []);

  const both = core.evaluateSource(rbs('GAGGTGTG'));
  assert.deepEqual(codes(both).slice().sort(), ['W-RBS-ALT', 'W-RBS-SHORT']);
});

test('a stop immediately after the start and an out-of-frame ATG in the spacer', () => {
  const stop = core.evaluateSource(rbs(gagt(5) + 'TAA'));
  assert.deepEqual(codes(stop), ['W-RBS-STOP']);
  assert.match(stop.diagnostics[0].message, /TAA/);
  assert.match(stop.diagnostics[0].message, /heurístic/i);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5) + 'TAG'))), ['W-RBS-STOP']);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5) + 'TGA'))), ['W-RBS-STOP']);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5)))), []);

  const frameSeq = 'GAGGT' + 'A' + 'ATG' + 'A' + 'ATG';
  const frame = core.locate(frameSeq);
  assert.equal(frame.aligned, 5);
  assert.equal(frame.codon, 'ATG');
  assert.equal(frame.frames.length, 1);
  assert.equal(frame.frames[0].inFrame, false);
  const marked = core.evaluateSource(rbs(frameSeq));
  assert.deepEqual(codes(marked), ['W-RBS-FRAME']);
  assert.match(marked.diagnostics[0].message, /heurístic/i);
  assert.match(marked.diagnostics[0].message, /10\.1093\/nar\/gkx070/);
});

test('host gate matches the bacterial geometry rules', () => {
  assert.deepEqual(codes(core.evaluateSource(rbs('GAGGTATG', '  organism: S_cerevisiae'))), []);
  assert.deepEqual(codes(core.evaluateSource(rbs('GAGGTATG', '  host: HEK293'))), []);
  assert.deepEqual(codes(core.evaluateSource(rbs('GAGGTATG', '  codon_host: A_thaliana'))), []);
  assert.equal(core.classifyHost('S. cerevisiae').kind, 'not-rbs');
  assert.equal(core.classifyHost('yeast_s288c').kind, 'not-rbs');
  assert.equal(core.classifyHost('E_coli').kind, 'ecoli');
  assert.equal(core.classifyHost('Escherichia coli').kind, 'ecoli');
  assert.equal(core.classifyHost('BL21(DE3)').kind, 'ecoli');
  assert.equal(core.classifyHost('DH5α').kind, 'ecoli');

  const subtilis = core.evaluateSource(rbs('GAGGTATG', '  organism: B_subtilis'));
  assert.deepEqual(codes(subtilis), ['I-RBS']);
  assert.equal(subtilis.diagnostics[0].message.includes('W-RBS'), false);
  assert.match(subtilis.diagnostics[0].message, /B_subtilis/);

  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(5), '  organism: B_subtilis'))), []);
  assert.deepEqual(codes(core.evaluateSource(rbs(gagt(4), '  organism: P_putida'))), ['I-RBS']);

  const missing = core.evaluateSource(rbs('GAGGTATG', '  gene: gfp'));
  assert.deepEqual(codes(missing), ['I-RBS']);
  assert.equal(missing.diagnostics[0].message.includes('W-RBS'), false);

  const two = core.evaluateSource(src([
    'circuit Bare {',
    '  rbs a { sequence: "GAGGTATG" }',
    '  rbs b { sequence: "CCTCCTAAAAAAATG" }',
    '}',
  ]));
  assert.deepEqual(codes(two), ['I-RBS']);
});

test('organism levadura stays silent and coverage marks the rule not applicable', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const text = rbs('GAGGTATG', '  organism: levadura');
  const markers = diag.runDiagnostics(text).filter((item) => item.source === 'RbsSpacing');
  assert.deepEqual(markers, []);
  assert.equal(markers.some((item) => item.code === 'I-RBS' || String(item.code || '').startsWith('W-RBS') || item.code === 'I-RBS-SPACE'), false);
  const row = coverage.evaluate(text).inventory.find((item) => item.source === 'RbsSpacing');
  assert.equal(row.status, coverage.NOT_HOST);
  assert.equal(row.status, 'NO APLICABLE AL HUÉSPED');
  assert.equal(core.classifyHost('levadura').kind, 'not-rbs');
  ['komagataella', 'lipolytica', 'marxianus', 'pombe', 'mamífero', 'hela', 'jurkat', 'ipsc', 'arabidopsis', 'nicotiana', 'chlamydomonas', 'physcomitrella', 'planta'].forEach((name) => {
    assert.equal(core.classifyHost(name).kind, 'not-rbs', name);
  });
});

test('only an rbs block sequence is read, and comments and impure literals stay quiet or informational', () => {
  assert.deepEqual(codes(core.evaluateSource(src([
    'circuit Other {',
    '  organism: E_coli',
    '  gene g { sequence: "GAGGTATG" }',
    '  cds c { sequence: "CCTCCTAAAAAAATG" }',
    '  promoter p { sequence: "GAGGTATG" }',
    '  sequence loose = "GAGGTATG"',
    '  rbs: B0034',
    '  rbs rbs_tetR (strength: 0.3) {}',
    '}',
  ]))), []);

  const commented = core.evaluateSource(src([
    'circuit Hidden {',
    '  host: E_coli',
    '  // rbs bad { sequence: "GAGGTATG" }',
    '  /* rbs worse { sequence: "CCTCCTAAAAAAATG" } */',
    '}',
  ]));
  assert.deepEqual(commented.diagnostics, []);

  const data = core.evaluateSource(src([
    'module Sensor {',
    '  organism: "Escherichia coli"',
    '  rbs rData {',
    '    data: "' + gagt(16) + '"',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(data), ['W-RBS-LONG']);
  assert.equal(data.diagnostics[0].line, 4);

  const named = core.evaluateSource(src([
    'rbs rNamed { sequence core = "' + gagt(0) + '" }',
    'host: ecoli_bl21',
  ]));
  assert.deepEqual(codes(named), ['W-RBS-SHORT']);
  assert.equal(named.diagnostics[0].line, 1);

  const rna = core.evaluateSource(rbs('gagguaaaaaaug'));
  assert.deepEqual(codes(rna), []);

  const impure = core.evaluateSource(rbs('GAGGT-N5-ATG'));
  assert.deepEqual(codes(impure), ['I-RBS']);
  assert.match(impure.diagnostics[0].message, /heurístic/i);

  const tiny = core.evaluateSource(rbs('ATG'));
  assert.deepEqual(codes(tiny), ['I-RBS']);
  assert.equal(tiny.diagnostics[0].message.includes('W-RBS'), false);

  const original = rbs(gagt(5));
  core.evaluateSource(original);
  assert.equal(original.includes(gagt(5)), true);
});

test('the opening brace may sit on the next line, after a comment, or beside the sequence', () => {
  const body = '  sequence: "GAGGTATG"';
  const same = src(['rbs rCustom {', body, '}', 'host: E_coli']);
  const next = src(['rbs rCustom', '{', body, '}', 'host: E_coli']);
  const blank = src(['rbs rCustom', '', '{', body, '}', 'host: E_coli']);
  const lineComment = src(['rbs rCustom', '// nota de la unión', '{', body, '}', 'host: E_coli']);
  const blockComment = src(['rbs rCustom', '/* nota de la unión */', '{', body, '}', 'host: E_coli']);
  const span = src(['rbs rCustom', '/* nota', '   de la unión */', '{', body, '}', 'host: E_coli']);
  const tucked = src(['rbs rCustom', '{ sequence: "GAGGTATG" }', 'host: E_coli']);
  [same, next, blank, lineComment, blockComment, span, tucked].forEach((text) => {
    assert.deepEqual(codes(core.evaluateSource(text)), ['W-RBS-SHORT']);
  });
  assert.equal(core.evaluateSource(next).diagnostics[0].line, 3);
  assert.equal(core.evaluateSource(tucked).diagnostics[0].line, 2);
});

test('diagnostics rule 29 publishes RbsSpacing markers and the examples stay clean', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const markers = diag.runDiagnostics(rbs('GAGGTATG')).filter((item) => item.source === 'RbsSpacing');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'W-RBS-SHORT');
  assert.equal(markers[0].severity, 'warning');
  assert.equal(markers[0].startLine, 4);

  const quiet = diag.runDiagnostics(rbs(gagt(5))).filter((item) => item.source === 'RbsSpacing');
  assert.deepEqual(quiet, []);

  const next = src([
    'circuit Geometry {',
    '  host: E_coli',
    '  rbs rCustom',
    '  // comentario',
    '  {',
    '    sequence: "GAGGTATG"',
    '  }',
    '}',
  ]);
  const fromEngine = diag.runDiagnostics(next).filter((item) => item.source === 'RbsSpacing');
  assert.equal(fromEngine.length, 1);
  assert.equal(fromEngine[0].code, 'W-RBS-SHORT');
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'RbsSpacing').status, coverage.EXECUTED);

  const tucked = src([
    'rbs rCustom',
    '{ sequence: "CCTCCTAAAAAAATG" }',
    'organism: E_coli',
  ]);
  assert.equal(diag.runDiagnostics(tucked).some((item) => item.source === 'RbsSpacing' && item.code === 'W-RBS-REVERSE'), true);

  const hidden = src([
    'circuit Hidden {',
    '  host: E_coli',
    '  // rbs rCustom { sequence: "GAGGTATG" }',
    '}',
  ]);
  assert.deepEqual(diag.runDiagnostics(hidden).filter((item) => item.source === 'RbsSpacing'), []);
  assert.equal(coverage.evaluate(hidden).inventory.find((item) => item.source === 'RbsSpacing').status, coverage.MISSING);

  const yeast = coverage.evaluate(rbs('GAGGTATG', '  organism: S_cerevisiae'));
  const yeastRow = yeast.inventory.find((item) => item.source === 'RbsSpacing');
  assert.equal(yeastRow.status, coverage.NOT_HOST);
  assert.equal(yeastRow.risk, 0);
  assert.match(yeastRow.reason, /S_cerevisiae/);
  assert.match(yeastRow.reason, /levadura/);
  assert.deepEqual(diag.runDiagnostics(rbs('GAGGTATG', '  organism: S_cerevisiae')).filter((item) => item.source === 'RbsSpacing'), []);

  const declared = coverage.evaluate(rbs(gagt(5)));
  assert.equal(declared.inventory.find((item) => item.source === 'RbsSpacing').status, coverage.EXECUTED);
  const absent = coverage.evaluate('circuit Plain {\n  organism: E_coli\n  rbs: B0034\n}\n');
  assert.equal(absent.inventory.find((item) => item.source === 'RbsSpacing').status, coverage.MISSING);

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'RbsSpacing');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'RbsSpacing'), []);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/rbs-spacing-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1093\/nar\/22\.23\.4953/);
  assert.match(file, /10\.1111\/j\.1365-2958\.1992\.tb01561\.x/);
  assert.match(file, /10\.1093\/nar\/gkx070/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/rbs-spacing-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(coverage.evaluate(canvas).summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 29 calladas.');
  assert.equal(coverage.evaluate(canvas).inventory.find((item) => item.source === 'CrisprGuide').status, coverage.MISSING);
});
