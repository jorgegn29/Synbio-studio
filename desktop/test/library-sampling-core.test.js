const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const core = require('../src/panels/library-sampling-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function exactFraction(V, L) {
  return 1 - Math.exp(L * Math.log1p(-1 / V));
}

const NNK_COUNTS = {
  A: 2, C: 1, D: 1, E: 1, F: 1, G: 2, H: 1, I: 1, K: 1, L: 3, M: 1,
  N: 1, P: 2, Q: 1, R: 3, S: 3, T: 2, V: 2, W: 1, Y: 1, '*': 1,
};

test('codon counts come from the standard code and the NC-IUB letters', () => {
  const nnk = core.expandCodon('NNK');
  const counted = {};
  nnk.forEach((codon) => {
    const aa = core.GENETIC_CODE[codon];
    counted[aa] = (counted[aa] || 0) + 1;
  });
  assert.equal(nnk.length, 32);
  assert.deepEqual(counted, NNK_COUNTS);
  assert.deepEqual(core.describeScheme('NNK').aminoAcidCounts, NNK_COUNTS);
  assert.equal(core.describeScheme('NNN').codonCount, 64);
  assert.equal(core.describeScheme('NNN').aminoAcidCounts['*'], 3);

  const nns = core.describeScheme('NNS');
  assert.equal(nns.codonCount, 32);
  assert.equal(nns.codons.includes('TTT'), false);
  assert.equal(nns.codons.includes('TTC'), true);
  assert.equal(core.describeScheme('NNK').codons.includes('TTT'), true);
  assert.deepEqual(nns.aminoAcidCounts, NNK_COUNTS);

  const ndt = core.describeScheme('NDT');
  assert.equal(ndt.codonCount, 12);
  assert.equal(ndt.stopProbability, 0);
  assert.deepEqual(ndt.aminoAcidCounts, {
    C: 1, D: 1, F: 1, G: 1, H: 1, I: 1, L: 1, N: 1, R: 1, S: 1, V: 1, Y: 1,
  });

  const tang = core.describeScheme('TANG');
  assert.equal(tang.codonCount, 20);
  assert.equal(tang.stopProbability, 0);
  assert.equal(Object.keys(tang.aminoAcidCounts).length, 20);
  Object.keys(tang.aminoAcidCounts).forEach((aa) => {
    assert.equal(tang.aminoAcidCounts[aa], 1);
  });

  const trick = core.describeScheme('22C');
  assert.equal(trick.codonCount, 22);
  assert.equal(trick.stopProbability, 0);
  assert.equal(trick.aminoAcidCounts.L, 2);
  assert.equal(trick.aminoAcidCounts.V, 2);
  assert.equal(trick.aminoAcidCounts.A, 1);
  assert.equal(trick.aminoAcidCounts['*'], undefined);
  assert.match(trick.citation, /12:9:1/);
  assert.match(trick.citation, /10\.1021\/sb300037w/);
  assert.match(tang.citation, /12:6:1:1/);
  assert.match(tang.citation, /10\.2144\/000113820/);
  assert.match(core.CITE.nciub, /10\.1042\/bj2290281/);
  assert.match(core.CITE.osawa, /10\.1128\/mr\.56\.1\.229-264\.1992/);
  assert.match(ndt.citation, /no la mezcla/);
});

test('22c amino acids keep the published 1/22 and 2/22 weights', () => {
  const trick = core.evaluate({ scheme: '22c-trick', outcome: 'amino', clones: 1 });
  assert.equal(trick.libraries[0].equiprobable, false);
  assert.equal(trick.libraries[0].variantCount, 20);
  assert.ok(Math.abs(trick.libraries[0].rarestProbability - (1 / 22)) < 1e-12);
  assert.ok(Math.abs(trick.libraries[0].commonestProbability - (2 / 22)) < 1e-12);
  assert.equal(trick.libraries[0].stopFraction, 0);

  const codons = core.evaluate({ scheme: '22C', outcome: 'codon', clones: 1 });
  assert.equal(codons.libraries[0].equiprobable, true);
  assert.equal(codons.libraries[0].variantCount, 22);

  const tang = core.evaluate({ scheme: 'small-intelligent', clones: 4 });
  assert.equal(tang.libraries[0].equiprobable, true);
  assert.equal(tang.libraries[0].variantCount, 20);
  assert.equal(codes(tang).includes('I-LIB-STOP'), false);
});

test('NNK expected coverage uses independent draws, not the Poisson shortcut', () => {
  assert.equal(core.drawsForUniformFraction(32, 0.95), 95);
  let byLoop = 1;
  while (exactFraction(32, byLoop) < 0.95) byLoop += 1;
  assert.equal(byLoop, 95);
  assert.ok(exactFraction(32, 94) < 0.95);

  const low = core.evaluate({ scheme: 'NNK', clones: 94, target: 0.95 });
  const high = core.evaluate({ scheme: 'NNK', clones: 95, target: 0.95 });
  assert.ok(codes(low).includes('E-LIB-DEPTH'));
  assert.equal(codes(high).includes('E-LIB-DEPTH'), false);
  assert.ok(Math.abs(high.libraries[0].expectedFraction - exactFraction(32, 95)) < 1e-12);
  assert.ok(Math.abs(high.libraries[0].expectedFraction - (1 - Math.exp(-95 / 32))) > 1e-4);
  assert.match(high.diagnostics.find((item) => item.code === 'I-LIB').message, /heurístico/);
  assert.match(high.diagnostics.find((item) => item.code === 'I-LIB').message, /10\.1093\/protein\/gzg057/);
  assert.match(high.diagnostics.find((item) => item.code === 'I-LIB').message, /10\.1038\/srep10654/);
  assert.ok(codes(high).includes('I-LIB-STOP'));

  const unnamed = core.evaluate({ scheme: 'NNK', clones: 10 });
  assert.equal(codes(unnamed).includes('E-LIB-DEPTH'), false);
  assert.equal(unnamed.libraries[0].clonesRequired, null);
});

test('complete coverage of one NNK site is the occupancy count, not Feller', () => {
  assert.equal(core.occupancyComplete(2, 2), 0.5);
  assert.ok(Math.abs(core.occupancyComplete(3, 3) - (6 / 27)) < 1e-12);
  assert.equal(core.occupancyComplete(32, 5001), null);
  assert.ok(core.occupancyComplete(32, 203) >= 0.95);
  assert.ok(core.occupancyComplete(32, 202) < 0.95);
  assert.ok(core.fellerComplete(32, 203) < 0.95);
  assert.ok(core.fellerComplete(32, 205) < 0.95);
  assert.ok(core.fellerComplete(32, 206) >= 0.95);

  const at = core.evaluate({ scheme: 'NNK', clones: 203, target: 0.95, metric: 'complete' });
  const under = core.evaluate({ scheme: 'NNK', clones: 202, target: 0.95, metric: 'complete' });
  assert.equal(at.libraries[0].completeMethod, 'exact-occupancy');
  assert.equal(codes(at).includes('E-LIB-DEPTH'), false);
  assert.equal(codes(at).includes('W-LIB-APPROX'), false);
  assert.ok(codes(under).includes('E-LIB-DEPTH'));
  assert.equal(at.libraries[0].clonesRequired, 203);

  const wide = core.evaluate({
    scheme: 'NNK', positions: 2, clones: 100, target: 0.95, metric: 'complete',
  });
  assert.equal(wide.libraries[0].variantCount, 1024);
  assert.equal(wide.libraries[0].completeMethod, 'feller');
  assert.ok(codes(wide).includes('W-LIB-APPROX'));
  assert.equal(codes(wide).includes('E-LIB-DEPTH'), false);
  assert.match(wide.diagnostics.find((item) => item.code === 'W-LIB-APPROX').message, /no se cierra como error/);
});

test('amino-acid redundancy can meet the mean target and still miss the rarest codon class', () => {
  let split = null;
  for (let clones = 1; clones < 200; clones += 1) {
    const report = core.evaluate({
      scheme: 'NNK', outcome: 'amino', metric: 'fraction', target: 0.95, clones,
    });
    const found = codes(report);
    if (found.includes('W-LIB-RARE') && !found.includes('E-LIB-DEPTH')) {
      split = report;
      break;
    }
  }
  assert.ok(split, 'NNK amino acids should separate mean coverage from the rarest residue');
  assert.ok(split.libraries[0].expectedFraction >= 0.95);
  assert.ok(split.libraries[0].rarestInclusion < 0.95);
  assert.match(split.diagnostics.find((item) => item.code === 'W-LIB-RARE').message, /no es un umbral biológico/i);

  const uniform = core.evaluate({ scheme: 'NNK', outcome: 'codon', clones: 95, target: 0.95 });
  assert.equal(codes(uniform).includes('W-LIB-RARE'), false);
});

test('programmed factors, weighted variants, and the plate count stay separate', () => {
  const factors = core.evaluate({
    factors: [{ name: 'promoter', levels: 3 }, { name: 'rbs', levels: 4 }],
    clones: 5,
    target: 0.5,
  });
  assert.equal(factors.libraries[0].variantCount, 12);
  assert.equal(factors.libraries[0].kind, 'factors');
  assert.match(factors.libraries[0].assumptions, /sesgo de ensamblaje/);

  const three = core.evaluate({
    variants: [
      { name: 'a', weight: 1 },
      { name: 'b', weight: 1 },
      { name: 'c', weight: 1 },
    ],
    clones: 3,
    metric: 'complete',
  });
  assert.ok(Math.abs(three.libraries[0].completeProbability - (6 / 27)) < 1e-9);
  assert.equal(three.libraries[0].completeMethod, 'exact-occupancy');

  const uneven = core.evaluate({
    variants: [{ name: 'common', weight: 9 }, { name: 'rare', weight: 1 }],
    clones: 1,
    metric: 'complete',
    target: 0.5,
  });
  assert.equal(uneven.libraries[0].completeMethod, 'inclusion-exclusion');
  assert.ok(uneven.libraries[0].completeProbability < 1e-9);
  assert.ok(codes(uneven).includes('E-LIB-DEPTH'));

  const plate = core.evaluate({
    scheme: 'NNK', clones: 200, plates: 1, wells: 96, controls: 0, target: 0.95,
  });
  assert.ok(codes(plate).includes('W-LIB-PLATE'));
  assert.equal(codes(plate).includes('E-LIB-DEPTH'), false);
  assert.equal(plate.libraries[0].drawSource, 'clones');

  const wells = core.evaluate({ scheme: 'NNK', plates: 1, wells: 96, target: 0.95 });
  assert.equal(wells.libraries[0].drawSource, 'wells');
  assert.equal(wells.libraries[0].draws, 96);
  assert.equal(codes(wells).includes('E-LIB-DEPTH'), false);

  const short = core.evaluate({
    scheme: 'NNK', plates: 1, wells: 96, controls: 10, target: 0.95,
  });
  assert.equal(short.libraries[0].draws, 86);
  assert.ok(codes(short).includes('E-LIB-DEPTH'));
});

test('a bad block is an input error and does not invent a sample', () => {
  assert.ok(codes(core.evaluate({})).includes('E-LIB-INPUT'));
  assert.equal(codes(core.evaluate({ scheme: 'NNK', factors: [{ name: 'a', levels: 2 }] })).includes('E-LIB-INPUT'), true);
  assert.ok(codes(core.evaluate({ scheme: 'MAX' })).includes('E-LIB-INPUT'));
  assert.ok(codes(core.evaluate({ scheme: 'NNK', target: 1 })).includes('E-LIB-INPUT'));
  assert.equal(codes(core.evaluate({ scheme: 'NNK', target: 1 })).includes('I-LIB'), false);
  const nnn = core.evaluate({ scheme: 'NNN', positions: 2, clones: 10 });
  assert.ok(Math.abs(nnn.libraries[0].stopFraction - (1 - ((61 / 64) ** 2))) < 1e-12);
});

test('the BioScript block matches the object API and ignores comments and quotes', () => {
  const source = [
    'library Combo {',
    '  factor promoter: 3',
    '  factor rbs: 4',
    '  clones: 5',
    '  target: 0.5',
    '}',
  ].join('\n');
  const fromSource = core.evaluateSource(source);
  assert.equal(fromSource.libraries[0].variantCount, 12);
  assert.equal(fromSource.libraries[0].line, 1);
  assert.deepEqual(fromSource, core.evaluateSource(source));

  const commented = '// library {\n//   scheme: NNK\n//   clones: 1\n//   target: 0.5\n// }';
  assert.deepEqual(core.evaluateSource(commented).diagnostics, []);

  const quoted = [
    'gene g {',
    '  note: "',
    'library {',
    '  scheme: NNK',
    '  clones: 1',
    '  target: 0.5',
    '}',
    '"',
    '}',
  ].join('\n');
  assert.deepEqual(core.evaluateSource(quoted).diagnostics, []);

  const real = [
    '// library { scheme: NNN clones: 1 target: 0.5 }',
    'library Real {',
    '  scheme: NNK',
    '  clones: 95',
    '  target: 0.95',
    '}',
  ].join('\n');
  const parsed = core.evaluateSource(real);
  assert.equal(parsed.libraries.length, 1);
  assert.equal(parsed.libraries[0].name, 'Real');
  assert.equal(codes(parsed).includes('E-LIB-DEPTH'), false);

  assert.deepEqual(core.evaluateSource(''), { version: 1, libraries: [], diagnostics: [] });
  assert.deepEqual(core.evaluateSource(null), { version: 1, libraries: [], diagnostics: [] });
  assert.ok(codes(core.evaluateSource('library {\n  scheme: NNK\n')).includes('E-LIB-INPUT'));
});

test('examples and the parts catalog stay free of this audit', () => {
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/library-sampling-core.js'), 'utf8');
  assert.equal(file.includes('require('), false);
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('Humanidad'), false);
  assert.equal(file.includes('createLock'), false);

  const root = path.join(__dirname, '../..');
  function walk(dir, out) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(bio|bioscript)$/i.test(entry.name)) out.push(full);
    });
    return out;
  }
  walk(path.join(root, 'examples'), []).forEach((example) => {
    const report = core.evaluateSource(fs.readFileSync(example, 'utf8'));
    assert.deepEqual(report.diagnostics, [], example);
  });

  const parts = fs.readFileSync(path.join(root, 'web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(parts.includes('E-LIB'), false);
  assert.equal(parts.includes('LibrarySampling'), false);
  assert.equal(parts.includes('SnapGene'), false);
  assert.equal(parts.includes('Benchling'), false);
  assert.equal(parts.includes('Geneious'), false);
});

test('diagnostics rule 21 publishes the short sample and stays silent on the canvas', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const source = [
    'organism: E_coli',
    'library Saturation {',
    '  scheme: NNK',
    '  clones: 10',
    '  target: 0.95',
    '}',
  ].join('\n');
  const markers = diag.runDiagnostics(source).filter((item) => item.source === 'LibrarySample');
  assert.equal(markers[0].code, 'E-LIB-DEPTH');
  assert.equal(markers[0].severity, 'error');
  assert.equal(markers[0].startLine, 2);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/library-sampling-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});
