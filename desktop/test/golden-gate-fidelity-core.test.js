'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/golden-gate-fidelity-core.js');

const SET1 = ['TGCC', 'GCAA', 'ACTA', 'TTAC', 'CAGA', 'TGTG', 'GAGC', 'AGGA', 'ATTC', 'CGAA', 'ATAG', 'AAGG', 'AACT', 'AAAA', 'ACCG'];

function block(name, lines) {
  return ['golden_gate ' + name + ' {', ...lines, '}'].join('\n');
}

function junctions(pairs) {
  return block('pot', pairs.map((pair, index) => '  junction j' + index + ': ' + pair));
}

function codes(report) {
  return report.diagnostics.map((item) => item.code);
}

function byCode(report, code) {
  return report.diagnostics.filter((item) => item.code === code);
}

test('Table 1 set 1 of Potapov 2018 draws no mark and a one-base difference stays quiet', () => {
  const clean = core.evaluateSource(junctions(SET1));
  assert.equal(clean.applicable, true);
  assert.deepEqual(clean.diagnostics, []);
  assert.deepEqual(clean.heuristics, []);

  const near = core.evaluateSource(junctions(['TGCC', 'AGCC']));
  assert.deepEqual(near.diagnostics, []);

  const singleMismatch = core.evaluateSource(junctions(['AACT', 'ACTT']));
  assert.deepEqual(singleMismatch.diagnostics, []);

  ['TACA', 'TAGA', 'TGAA', 'TCAA', 'AAAA', 'AAGA', 'CCAA'].forEach((seq) => {
    assert.deepEqual(codes(core.evaluateSource(junctions([seq]))), [], seq);
  });
});

test('the same overhang twice is a cross-ligation, and the two strands of one pair are one junction', () => {
  const dup = core.evaluateSource(junctions(['TGCC', 'GCAA', 'TGCC']));
  assert.deepEqual(codes(dup), ['E-OH-DUP']);
  assert.match(byCode(dup, 'E-OH-DUP')[0].message, /TGCC/);
  assert.match(byCode(dup, 'E-OH-DUP')[0].message, /doi:10\.1021\/acssynbio\.8b00333/);
  assert.equal(byCode(dup, 'E-OH-DUP')[0].severity, 'error');

  const both = core.evaluateSource(junctions(['TGCC', 'GGCA']));
  assert.deepEqual(codes(both), ['E-OH-COMPLEMENT']);
  assert.match(byCode(both, 'E-OH-COMPLEMENT')[0].message, /Tabla 1/);

  const written = core.evaluateSource(block('one', ['  junction entry: "tgcc/ggca"']));
  assert.deepEqual(written.diagnostics, []);
  assert.equal(written.blocks[0].junctions[0].seq, 'TGCC');

  const triple = core.evaluateSource(junctions(['TGCC', 'TGCC', 'GGCA']));
  assert.equal(codes(triple).filter((code) => code === 'E-OH-DUP').length, 1);
  assert.equal(codes(triple).includes('E-OH-COMPLEMENT'), true);

  const pots = core.evaluateSource([
    block('one', ['  junction a: TGCC']),
    block('two', ['  junction b: TGCC']),
  ].join('\n'));
  assert.deepEqual(pots.diagnostics, []);
  assert.equal(pots.blocks.length, 2);
});

test('a palindrome can ligate to itself, and TTAA or TATA are the poor-reacting pair', () => {
  const pal = core.evaluateSource(junctions(['AATT']));
  assert.deepEqual(codes(pal), ['W-OH-PAL']);
  assert.match(byCode(pal, 'W-OH-PAL')[0].message, /autoligación|complemento inverso/);
  assert.doesNotMatch(byCode(pal, 'W-OH-PAL')[0].message, /2[,.]88|98[,.]5|23\s*%/);

  const distinct = core.evaluateSource(junctions(['AATT', 'CTAG']));
  assert.deepEqual(codes(distinct), ['W-OH-PAL', 'W-OH-PAL']);

  ['TTAA', 'TATA'].forEach((seq) => {
    const report = core.evaluateSource(junctions([seq]));
    assert.equal(codes(report).includes('W-OH-PAL'), true, seq);
    assert.equal(codes(report).includes('W-OH-POOR'), true, seq);
    assert.match(byCode(report, 'W-OH-POOR')[0].message, /TTAA y TATA/);
    assert.doesNotMatch(byCode(report, 'W-OH-POOR')[0].message, /%/, seq);
  });
});

test('TAAA/ATTT keeps the published FP drop and does not become a threshold', () => {
  ['TAAA', 'ATTT'].forEach((seq) => {
    const report = core.evaluateSource(junctions([seq, 'TGCC']));
    assert.deepEqual(codes(report), ['W-OH-SLOW']);
    const message = byCode(report, 'W-OH-SLOW')[0].message;
    assert.match(message, /~30%/);
    assert.match(message, /~33%/);
    assert.match(message, /no son un umbral/);
    assert.match(message, /TNNA/);
    assert.match(message, /doi:10\.1021\/acssynbio\.8b00333/);
  });
});

test('GGCG and GGCC are the named low-fidelity examples, and 100% GC stays qualitative', () => {
  const ggcg = core.evaluateSource(junctions(['GGCG']));
  assert.equal(codes(ggcg).includes('W-OH-LOWFID'), true);
  assert.equal(codes(ggcg).includes('W-OH-GC'), true);
  assert.equal(codes(ggcg).includes('W-OH-PAL'), false);
  assert.match(byCode(ggcg, 'W-OH-LOWFID')[0].message, /heurístico/i);
  assert.deepEqual(ggcg.heuristics, ['lowfid-presence']);
  assert.doesNotMatch(byCode(ggcg, 'W-OH-LOWFID')[0].message, /2[,.]88/);

  const cgcc = core.evaluateSource(junctions(['CGCC']));
  assert.match(byCode(cgcc, 'W-OH-LOWFID')[0].message, /GGCG/);

  const ggcc = core.evaluateSource(junctions(['GGCC']));
  ['W-OH-PAL', 'W-OH-GC', 'W-OH-LOWFID'].forEach((code) => {
    assert.equal(codes(ggcc).includes(code), true, code);
  });
  assert.match(byCode(ggcc, 'W-OH-GC')[0].message, /GCCG\/CGGC/);
  assert.match(byCode(ggcc, 'W-OH-GC')[0].message, /GCCC\/CGGC/);
  assert.doesNotMatch(byCode(ggcc, 'W-OH-GC')[0].message, /23/);

  const gggg = core.evaluateSource(junctions(['GGGG']));
  assert.deepEqual(codes(gggg), ['W-OH-GC']);

  const gcgc = core.evaluateSource(junctions(['GCGC']));
  assert.deepEqual(codes(gcgc).slice().sort(), ['W-OH-GC', 'W-OH-PAL']);
});

test('a length, a base, or a non-complementary pair is not scored with the four-base profile', () => {
  const short = core.evaluateSource(junctions(['ATG']));
  assert.deepEqual(codes(short), ['I-OH-LEN']);
  assert.equal(byCode(short, 'I-OH-LEN')[0].severity, 'info');

  const ambiguous = core.evaluateSource(junctions(['TGNC']));
  assert.deepEqual(codes(ambiguous), ['I-OH-BASE']);

  const pair = core.evaluateSource(junctions(['TGCC/AAAA']));
  assert.deepEqual(codes(pair), ['E-OH-PAIR']);
  assert.match(byCode(pair, 'E-OH-PAIR')[0].message, /Watson-Crick/);
  assert.doesNotMatch(byCode(pair, 'E-OH-PAIR')[0].message, /%/);
});

test('the rule stays shut without its block and does not read an assembly part line', () => {
  assert.equal(core.evaluateSource('circuit Plain {\n  organism: E_coli\n  overlap: "ATGCATGCATGCATGCATGCATGC"\n}').applicable, false);
  assert.deepEqual(core.evaluateSource('// golden_gate {\n//   junction a: AATT\n').diagnostics, []);
  assert.equal(core.evaluateSource('// golden_gate {\n//   junction a: AATT\n').applicable, false);
  const empty = core.evaluateSource('golden_gate {\n  enzyme: BsaI\n}\n');
  assert.equal(empty.applicable, true);
  assert.deepEqual(empty.diagnostics, []);

  const assembly = [
    'assembly {',
    '  method: golden_gate',
    '  part vector backbone 0 AATT ATGCATGCATGCATGCATGCATGC TGCC',
    '}',
  ].join('\n');
  assert.equal(core.evaluateSource(assembly).applicable, false);
  assert.deepEqual(core.evaluateSource(assembly).diagnostics, []);

  assert.deepEqual(core.evaluate(null).diagnostics, []);
  assert.doesNotThrow(() => core.evaluate(4));

  const box = Object.freeze({
    name: 'lac',
    junctions: Object.freeze([
      Object.freeze({ id: 'scar', overhang: 'AATT', line: 4 }),
    ]),
  });
  const report = core.evaluate(box);
  assert.equal(codes(report).includes('W-OH-PAL'), true);
  assert.equal(report.diagnostics[0].line, 4);
  assert.deepEqual(box, { name: 'lac', junctions: [{ id: 'scar', overhang: 'AATT', line: 4 }] });

  const once = core.evaluateSource(junctions(['AATT', 'GGGG']));
  const twice = core.evaluateSource(junctions(['AATT', 'GGGG']));
  assert.deepEqual(once.diagnostics, twice.diagnostics);

  const oneLine = core.evaluateSource('golden_gate { junction entry: TGCC }');
  assert.equal(oneLine.applicable, true);
  assert.deepEqual(oneLine.diagnostics, []);
  assert.equal(oneLine.blocks[0].junctions[0].seq, 'TGCC');
});

test('a brace on a later line scores the same overhangs and does not take another block', () => {
  function marks(report) {
    return report.diagnostics.map((item) => ({
      severity: item.severity,
      code: item.code,
      message: item.message,
    }));
  }

  const body = ['  junction a: GGCG', '  junction b: TTAA'];
  const same = core.evaluateSource(['golden_gate {', ...body, '}'].join('\n'));
  const next = core.evaluateSource(['golden_gate', '{', ...body, '}'].join('\n'));
  const named = core.evaluateSource(['golden_gate lac', '{', ...body, '}'].join('\n'));
  const blanks = core.evaluateSource(['golden_gate lac', '', '  ', '{', ...body, '}'].join('\n'));

  assert.ok(same.diagnostics.length > 1);
  assert.deepEqual(marks(next), marks(same));
  assert.deepEqual(marks(named), marks(same));
  assert.deepEqual(marks(blanks), marks(same));
  assert.equal(same.diagnostics[0].line, 2);
  assert.equal(next.diagnostics[0].line, 3);
  assert.equal(named.blocks[0].name, 'lac');
  assert.equal(blanks.blocks[0].name, 'lac');

  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const published = diag.runDiagnostics(['golden_gate', '{', ...body, '}'].join('\n'))
    .filter((item) => item.source === 'OverhangFidelity');
  assert.deepEqual(published.map((item) => item.code), next.diagnostics.map((item) => item.code));
  assert.deepEqual(published.map((item) => item.message), next.diagnostics.map((item) => item.message));

  const silent = core.evaluateSource([
    'circuit Plain {',
    '  organism: E_coli',
    '  sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
    '}',
  ].join('\n'));
  assert.equal(silent.applicable, false);
  assert.deepEqual(silent.diagnostics, []);
  assert.equal(diag.runDiagnostics(silent && [
    'circuit Plain {',
    '  organism: E_coli',
    '  sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
    '}',
  ].join('\n')).some((item) => item.source === 'OverhangFidelity'), false);

  const otherBlock = [
    'golden_gate',
    'circuit Later {',
    '  junction a: GGCG',
    '  junction b: TTAA',
    '}',
  ].join('\n');
  assert.equal(core.evaluateSource(otherBlock).applicable, false);
  assert.deepEqual(core.evaluateSource(otherBlock).diagnostics, []);

  const kept = core.evaluateSource([
    'golden_gate',
    'circuit Later {',
    '  junction a: AATT',
    '}',
    'golden_gate real',
    '{',
    ...body,
    '}',
  ].join('\n'));
  assert.equal(kept.blocks.length, 1);
  assert.equal(kept.blocks[0].name, 'real');
  assert.deepEqual(marks(kept), marks(same));
});

test('diagnostics rule 28 publishes the duplicate and stays silent on examples and parts', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const hit = diag.runDiagnostics(junctions(['TGCC', 'TGCC'])).filter((item) => item.source === 'OverhangFidelity');
  assert.equal(hit.some((item) => item.code === 'E-OH-DUP'), true);
  assert.equal(hit[0].source, 'OverhangFidelity');

  const plain = diag.runDiagnostics([
    'circuit Plain {',
    '  organism: E_coli',
    '  method: golden_gate',
    '  assembly { method: golden_gate }',
    '  overlap: "ATGCATGCATGCATGCATGCATGC"',
    '  sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
    '}',
  ].join('\n'));
  assert.equal(plain.some((item) => item.source === 'OverhangFidelity'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'OverhangFidelity'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/golden-gate-fidelity-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'OverhangFidelity');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 28);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 34 calladas.');
  const declared = coverage.evaluate('circuit Named {\n  golden_gate {\n    junction entry: TGCC\n  }\n}');
  assert.equal(declared.inventory.find((item) => item.source === 'OverhangFidelity').status, coverage.EXECUTED);
  assert.equal(diag.runDiagnostics(declared && 'circuit Named {\n  golden_gate {\n    junction entry: TGCC\n  }\n}').some((item) => item.source === 'OverhangFidelity' && item.severity !== 'info'), false);

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(diag.runDiagnostics(parts).some((item) => item.source === 'OverhangFidelity'), false);
  ['E-OH-DUP', 'OverhangFidelity', 'golden-gate-fidelity-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  function walk(dir, out) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(bio|bioscript|json)$/i.test(entry.name)) out.push(full);
    });
  }
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes('E-OH-DUP'), false, file);
    assert.equal(text.includes('OverhangFidelity'), false, file);
    const markers = diag.runDiagnostics(text).filter((item) => item.source === 'OverhangFidelity');
    assert.deepEqual(markers, [], file);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/golden-gate-fidelity-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('Humanidad'), false);
  assert.equal(core.CITE.potapov.includes('doi:10.1021/acssynbio.8b00333'), true);
});

test('a comment between the golden_gate header and the brace still scores the overhang', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const tail = [
    '{',
    '  junction a: GGCG',
    '}',
  ];
  const lineComment = ['golden_gate', '// nota de unión'].concat(tail).join('\n');
  const namedComment = ['golden_gate lac', '// nota de unión'].concat(tail).join('\n');
  const blockComment = ['golden_gate', '/* nota de unión */'].concat(tail).join('\n');
  const blockSpan = ['golden_gate', '/* nota', '   de unión */'].concat(tail).join('\n');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'OverhangFidelity');
  }

  [lineComment, namedComment, blockComment, blockSpan].forEach((text) => {
    const report = core.evaluateSource(text);
    const marks = published(text);
    assert.deepEqual(marks.map((item) => item.code), ['W-OH-GC', 'W-OH-LOWFID']);
    assert.deepEqual(marks.map((item) => item.code), report.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), report.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), report.diagnostics.map((item) => item.line));
    assert.equal(report.blocks[0].junctions[0].seq, 'GGCG');
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'OverhangFidelity').status, coverage.EXECUTED);
  });
  assert.equal(core.evaluateSource(namedComment).blocks[0].name, 'lac');

  const hidden = [
    '// golden_gate',
    '// {',
    '//   junction a: GGCG',
  ].join('\n');
  const hiddenBlock = [
    '/*',
    'golden_gate',
    '{',
    '  junction a: GGCG',
    '}',
    '*/',
  ].join('\n');
  [hidden, hiddenBlock].forEach((text) => {
    assert.deepEqual(published(text), []);
    assert.equal(core.evaluateSource(text).applicable, false);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'OverhangFidelity').status, coverage.MISSING);
  });
});

test('a junction written on the golden_gate opening-brace line is read', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const tucked = [
    'golden_gate',
    '{ junction a: GGCG }',
  ].join('\n');
  const named = [
    'golden_gate lac',
    '// nota de unión',
    '{ junction a: GGCG }',
  ].join('\n');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'OverhangFidelity');
  }

  [tucked, named].forEach((text) => {
    const report = core.evaluateSource(text);
    const marks = published(text);
    assert.deepEqual(marks.map((item) => item.code), ['W-OH-GC', 'W-OH-LOWFID']);
    assert.deepEqual(marks.map((item) => item.startLine), report.diagnostics.map((item) => item.line));
    assert.equal(report.blocks[0].junctions.length, 1);
    assert.equal(report.blocks[0].junctions[0].id, 'a');
    assert.equal(report.blocks[0].junctions[0].seq, 'GGCG');
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'OverhangFidelity').status, coverage.EXECUTED);
  });
  assert.equal(core.evaluateSource(tucked).diagnostics.find((item) => item.code === 'W-OH-GC').line, 2);
  assert.equal(core.evaluateSource(named).blocks[0].name, 'lac');
  assert.equal(core.evaluateSource(named).diagnostics.find((item) => item.code === 'W-OH-GC').line, 3);
});
