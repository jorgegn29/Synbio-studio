const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const core = require('../src/panels/reporter-readout-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function byCode(result, code) {
  return result.diagnostics.find((item) => item.code === code);
}

function src(lines) {
  return lines.join('\n');
}

function block(lines) {
  return src([
    'circuit Readout {',
    '  organism: E_coli',
    '  readout {',
    ...lines.map((line) => '    ' + line),
    '  }',
    '}',
  ]);
}

test('table values are the published point estimates and the supplement t_gr is not a default', () => {
  assert.equal(Object.keys(core.REPORTERS).length, 46);
  assert.equal(core.REPORTERS.sfGFP.t37.t50, 13.6);
  assert.equal(core.REPORTERS.sfGFP.t37.ci50, 0.9);
  assert.equal(core.REPORTERS.sfGFP.t37.t90, 39.1);
  assert.equal(core.REPORTERS.sfGFP.t37.ci90, 4.7);
  assert.equal(core.REPORTERS['mCherry-L'].t37.t50, 37.0);
  assert.equal(core.REPORTERS.mScarlet.t37.t50, 132.4);
  assert.equal(core.REPORTERS.mScarlet.t37.ci50, 7.5);
  assert.equal(core.REPORTERS.wtGFP.t32.t50, 58);
  assert.equal(core.REPORTERS.wtGFP.t32.estimated, 'plus60');
  assert.equal(core.REPORTERS.wtGFP.t32.ci50, null);
  assert.equal(core.REPORTERS['mRuby3 Addgene'].t32.t50, 243.7);
  assert.equal(core.REPORTERS['mRuby3 Addgene'].t32.estimated, 'copy');
  assert.equal(core.REPORTERS.mRuby3.t32.estimated, null);
  assert.equal(core.fluorescentFraction(13.6, 13.6), 0.5);
  assert.equal(core.fluorescentFraction(13.6, 28.5), 1 / (1 + 13.6 / 28.5));
  assert.ok(Math.abs(core.taggedFraction(13.6, 28.5, 0) - core.fluorescentFraction(13.6, 28.5)) < 1e-12);
  assert.match(core.CITE.balleza, /10\.1038\/nmeth\.4509/);
  assert.match(core.CITE.balleza, /28\.5/);
  assert.match(core.CITE.andersen, /10\.1128\/AEM\.64\.6\.2240-2246\.1998/);
  assert.match(core.CITE.keiler, /10\.1126\/science\.274\.5287\.990/);
  assert.match(core.HEURISTICS['tag-sum'], /heurístico/);
  assert.match(core.HEURISTICS['cut-majority'], /0\.5/);
  assert.match(core.HEURISTICS['mcherry-is-mcherry-L'], /heurístico/);
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/reporter-readout-core.js'), 'utf8');
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('createLock'), false);

  const noClock = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'measure_at: 5 min',
  ]));
  assert.equal(codes(noClock).includes('I-READ-DILUTION'), true);
  assert.equal(noClock.diagnostics.some((item) => /F_mat = 0\./.test(item.message)), false);
  assert.match(byCode(noClock, 'I-READ-DILUTION').message, /no se usa el t_gr = 28\.5/);
});

test('an early minute is a cohort warning and a minute inside the t50 interval is not', () => {
  const early = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 5 min',
  ]));
  assert.equal(codes(early).includes('W-READ-EARLY'), true);
  assert.equal(codes(early).includes('W-READ-FRACTION'), false);
  assert.match(byCode(early, 'W-READ-EARLY').message, /cloranfenicol/);
  assert.match(byCode(early, 'W-READ-EARLY').message, /10\.1038\/nmeth\.4509/);
  assert.match(byCode(early, 'W-READ-EARLY').message, /otro E\. coli/);

  const inside = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 13.6 min',
  ]));
  assert.equal(codes(inside).includes('I-READ-CI'), true);
  assert.equal(codes(inside).includes('W-READ-EARLY'), false);

  const late = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 80 min',
  ]));
  assert.equal(codes(late).includes('I-READ-COHORT'), true);
  assert.equal(codes(late).includes('W-READ-FRACTION'), false);
  assert.match(byCode(late, 'I-READ-FRACTION').message, /no queda por debajo/);

  const mg = core.evaluate({
    reporter: 'sfGFP',
    organism: 'MG1655',
    temperature: 37,
    doublingMin: 60,
    measureAtMin: 5,
  });
  assert.equal(codes(mg).includes('W-READ-EARLY'), true);
  assert.equal(byCode(mg, 'W-READ-EARLY').message.includes('otro E. coli'), false);
});

test('a slow protein under a short division time warns only when the whole interval is dark', () => {
  const dark = core.evaluateSource(block([
    'reporter: mScarlet',
    'temperature: 37 C',
    'doubling: 20 min',
    'measure_at: 500 min',
  ]));
  assert.equal(codes(dark).includes('W-READ-FRACTION'), true);
  assert.equal(codes(dark).includes('I-READ-COHORT'), true);
  assert.match(byCode(dark, 'W-READ-FRACTION').message, /0\.5/);
  assert.match(byCode(dark, 'W-READ-FRACTION').message, /mayoría|corte/);

  const straddle = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 14 min',
    'measure_at: 80 min',
  ]));
  assert.equal(codes(straddle).includes('W-READ-FRACTION'), false);
  assert.match(byCode(straddle, 'I-READ-FRACTION').message, /cruza el corte/);

  const warm = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 36.5 C',
    'doubling: 60 min',
    'measure_at: 80 min',
  ]));
  assert.equal(codes(warm).includes('I-READ-TEMP'), false);
  assert.match(byCode(warm, 'I-READ-COHORT').message, /37°C/);

  const off = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 36.4 C',
    'doubling: 60 min',
    'measure_at: 5 min',
  ]));
  assert.deepEqual(codes(off), ['I-READ-TEMP']);
  assert.equal(off.diagnostics.some((item) => item.severity === 'warning'), false);
});

test('ambiguous names and aliases do not invent a row', () => {
  const venus = core.evaluateSource(block([
    'reporter: Venus',
    'temperature: 37 C',
    'doubling: 20 min',
    'measure_at: 5 min',
  ]));
  assert.deepEqual(codes(venus), ['I-READ-AMBIGUOUS']);
  assert.match(byCode(venus, 'I-READ-AMBIGUOUS').message, /mVenus NB/);
  assert.match(byCode(venus, 'I-READ-AMBIGUOUS').message, /Venus SX/);
  assert.equal(venus.diagnostics.some((item) => item.severity === 'warning'), false);

  const gfp = core.evaluateSource(block(['reporter: GFP', 'temperature: 37 C']));
  assert.equal(codes(gfp).includes('I-READ-AMBIGUOUS'), true);
  assert.equal(codes(gfp).includes('W-READ-EARLY'), false);

  const cherry = core.evaluateSource(block([
    'reporter: mCherry',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 10 min',
  ]));
  assert.equal(codes(cherry).includes('I-READ-ALIAS'), true);
  assert.equal(codes(cherry).includes('W-READ-EARLY'), true);
  assert.match(byCode(cherry, 'I-READ-ALIAS').message, /mCherry-L/);
  assert.match(byCode(cherry, 'I-READ-ALIAS').message, /heurístico/);
  assert.match(byCode(cherry, 'W-READ-EARLY').message, /37/);

  assert.equal(core.lookupReporter('sfGFP').status, 'exact');
  assert.equal(core.lookupReporter('mCherry').status, 'alias');
  assert.equal(core.lookupReporter('mRFP1*').id, 'mRFP1*');
  assert.equal(core.lookupReporter('not-a-protein').status, 'unknown');
});

test('the maturation table stays in E. coli and the ssrA rate stays on Gfpmut3*', () => {
  const yeast = core.evaluateSource(src([
    'organism: S_cerevisiae',
    'readout {',
    '  reporter: sfGFP',
    '  temperature: 37 C',
    '  doubling: 90 min',
    '  measure_at: 5 min',
    '}',
  ]));
  assert.equal(codes(yeast).includes('I-READ-HOST'), true);
  assert.equal(codes(yeast).includes('W-READ-EARLY'), false);
  assert.equal(yeast.diagnostics.some((item) => item.severity === 'warning'), false);

  const tagged = core.evaluateSource(block([
    'reporter: mScarlet',
    'temperature: 37 C',
    'doubling: 20 min',
    'measure_at: 500 min',
    'tag: LAA',
  ]));
  assert.equal(codes(tagged).includes('W-READ-FRACTION'), false);
  assert.equal(codes(tagged).includes('W-READ-TAG'), false);
  assert.match(byCode(tagged, 'I-READ-TAG').message, /40/);
  assert.match(byCode(tagged, 'I-READ-TAG').message, /Gfpmut3/);
  assert.match(byCode(tagged, 'I-READ-TAG').message, /heurístico/);
  assert.match(byCode(tagged, 'I-READ-TAG').message, /0\.018/);
  assert.match(byCode(tagged, 'I-READ-TAG').message, /10\.1128\/AEM\.64\.6\.2240-2246\.1998/);

  const bySlope = core.taggedFraction(4.1, 20, 0.018);
  const byHalf = core.taggedFraction(4.1, 20, Math.log(2) / 40);
  assert.ok(bySlope < 0.9 && byHalf < 0.9);
  assert.ok(bySlope > 0.5 && byHalf > 0.5);
  const warned = core.evaluate({
    reporter: 'mGFPmut3',
    organism: 'E_coli',
    temperature: 37,
    doublingMin: 20,
    measureAtMin: 80,
    tag: 'LAA',
    fractionMin: 0.9,
  });
  assert.equal(codes(warned).includes('W-READ-TAG'), true);
  assert.equal(codes(warned).includes('W-READ-FRACTION'), false);
  assert.match(byCode(warned, 'W-READ-TAG').message, /heurístico/);

  const quiet = core.evaluate({
    reporter: 'GFPmut3',
    organism: 'E_coli',
    temperature: 37,
    doublingMin: 20,
    tag: 'AANDENYALAA',
  });
  assert.equal(codes(quiet).includes('W-READ-TAG'), false);
  assert.equal(codes(quiet).includes('I-READ-ALIAS'), true);
  assert.equal(codes(quiet).includes('I-READ-TAG'), true);

  const mid = (bySlope + byHalf) / 2;
  assert.ok((bySlope < mid) !== (byHalf < mid));
  const split = core.evaluate({
    reporter: 'mGFPmut3',
    organism: 'MG1655',
    temperature: 37,
    doublingMin: 20,
    tag: 'LAA',
    fractionMin: mid,
  });
  assert.equal(codes(split).includes('W-READ-TAG'), false);
  assert.match(byCode(split, 'I-READ-TAG').message, /lados distintos/);

  const putida = core.evaluateSource(src([
    'organism: P_putida',
    'readout {',
    '  reporter: sfGFP',
    '  temperature: 37 C',
    '  doubling: 40 min',
    '  measure_at: 5 min',
    '  tag: LVA',
    '}',
  ]));
  assert.equal(codes(putida).includes('W-READ-EARLY'), false);
  assert.equal(codes(putida).includes('I-READ-HOST'), true);
  assert.match(byCode(putida, 'I-READ-TAG').message, /0\.0115/);
  assert.match(byCode(putida, 'I-READ-TAG').message, /60/);
  assert.equal(putida.diagnostics.some((item) => /F_mat = 0\./.test(item.message)), false);

  const unknown = core.evaluateSource(block([
    'reporter: mScarlet',
    'temperature: 37 C',
    'doubling: 20 min',
    'measure_at: 500 min',
    'tag: DAS',
  ]));
  assert.equal(codes(unknown).includes('W-READ-FRACTION'), false);
  assert.match(byCode(unknown, 'I-READ-TAG').message, /No se inventa una vida media/);
});

test('a steady claim between t50 and t90 is separate from a parse error', () => {
  const claim = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 20 min',
    'claim: steady',
  ]));
  assert.equal(codes(claim).includes('I-READ-T90'), true);
  assert.equal(codes(claim).includes('W-READ-CLAIM'), true);
  assert.match(byCode(claim, 'W-READ-CLAIM').message, /tampoco certifica/);

  const hours = core.evaluateSource(block([
    'reporter: "sfGFP"',
    'temperature: 37 C',
    'doubling: 1 h',
    'measure_at: 1 h',
  ]));
  assert.equal(codes(hours).includes('I-READ-COHORT'), true);
  assert.equal(codes(hours).includes('E-READ-PARSE'), false);

  const bad = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'measure_at: 10',
  ]));
  assert.equal(codes(bad).includes('E-READ-PARSE'), true);
  assert.equal(bad.diagnostics.some((item) => item.severity === 'warning'), false);

  const open = core.evaluateSource('readout {\n  reporter: sfGFP\n');
  assert.equal(codes(open).includes('E-READ-PARSE'), true);

  const both = core.evaluateSource(src([
    'organism: S_cerevisiae',
    'readout {',
    '  organism: E_coli',
    '  reporter: sfGFP',
    '  temperature: 37 C',
    '  doubling: 60 min',
    '  measure_at: 5 min',
    '}',
  ]));
  assert.equal(codes(both).includes('W-READ-EARLY'), true);
  assert.equal(codes(both).includes('I-READ-HOST'), false);

  const commented = core.evaluateSource(src([
    '// readout {',
    '//   reporter: sfGFP',
    'organism: E_coli',
  ]));
  assert.deepEqual(commented.diagnostics, []);

  const twice = core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 5 min',
  ]));
  assert.deepEqual(twice, core.evaluateSource(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 5 min',
  ])));
});

test('diagnostics rule 23 stays silent without a readout block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const hit = diag.runDiagnostics(block([
    'reporter: sfGFP',
    'temperature: 37 C',
    'doubling: 60 min',
    'measure_at: 5 min',
  ])).filter((item) => item.source === 'ReporterReadout');
  assert.equal(hit.length > 0, true);
  assert.equal(hit.some((item) => item.code === 'W-READ-EARLY'), true);
  assert.equal(hit[0].startLine > 1, true);

  const plain = 'circuit Only {\n  organism: E_coli\n  gene: gfp\n}\n';
  assert.equal(diag.runDiagnostics(plain).some((item) => item.source === 'ReporterReadout'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/reporter-readout-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const changelog = fs.readFileSync(path.join(__dirname, '../../CHANGELOG.md'), 'utf8');
  assert.match(changelog, /reporter-readout-core\.js/);
  assert.match(changelog, /SynBio-Studio-1\.1\.0-Windows-x64-Setup\.exe/);
  assert.match(changelog, /17 de noviembre de 2026/);

  function walk(dir, out) {
    fs.readdirSync(dir).forEach((name) => {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full, out);
      else out.push(full);
    });
  }
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes('W-READ-EARLY'), false, file);
    assert.equal(text.includes('ReporterReadout'), false, file);
  });
  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(parts.includes('W-READ-EARLY'), false);
  assert.equal(parts.includes('ReporterReadout'), false);
});
