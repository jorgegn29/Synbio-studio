const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/reagent-stability-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function byCode(result, code) {
  return result.diagnostics.filter((item) => item.code === code);
}

function src(lines) {
  return lines.join('\n');
}

function stock(lines) {
  return src([
    'reagents {',
    '  protocol_date: 2026-06-01',
    '  chassis: E_coli',
  ].concat(lines, ['}']));
}

const QUIET_AMP = [
  '  reagent Amp {',
  '    kind: ampicillin',
  '    lot: L-1',
  '    expiry: 2027-01-01',
  '    storage_c: -20',
  '    freeze_thaw: 0',
  '    solvent: water',
  '    sterilize: filter',
  '    concentration: 50 ug/ml',
  '    duration_h: 8',
  '  }',
];

test('citations keep the published figures and the cutoffs say they are heuristic', () => {
  assert.match(core.CITE.sambrook, /20 μg\/ml/);
  assert.match(core.CITE.sambrook, /50 μg\/ml/);
  assert.match(core.CITE.sambrook, /60 μg\/ml/);
  assert.match(core.CITE.sambrook, /170 μg\/ml/);
  assert.match(core.CITE.sambrook, /0,22 μm/);
  assert.match(core.CITE.sambrook, /0,8 M/);
  assert.match(core.CITE.studier, /10\.1016\/0076-6879\(90\)85008-C/);
  assert.match(core.CITE.studier, /20 μg\/ml/);
  assert.match(core.CITE.studier, /10\^7/);
  assert.match(core.CITE.studier, /200/);
  assert.match(core.CITE.studier, /1000/);
  assert.match(core.CITE.inoue, /10\.1016\/0378-1119\(90\)90336-P/);
  assert.match(core.CITE.inoue, /40 días/);
  assert.match(core.CITE.hanahan, /10\.1016\/S0022-2836\(83\)80284-8/);
  assert.match(core.CITE.lindahl, /10\.1021\/bi00769a018/);
  assert.match(core.CITE.cordsmeier, /10\.1002\/cbic\.202200391/);
  assert.match(core.CITE.cordsmeier, /2686/);
  assert.match(core.CITE.cordsmeier, /16 ciclos/);
  assert.equal(core.DOSE.ampicillin.min, 20);
  assert.equal(core.DOSE.ampicillin.max, 50);
  assert.equal(core.DOSE.carbenicillin.max, 60);
  assert.equal(core.DOSE.chloramphenicol.max, 170);
  assert.equal(core.DOSE.kanamycin.min, 10);
  assert.equal(core.DOSE.tetracycline.max, 50);
  assert.equal(core.OVERNIGHT_H, 16);
  assert.equal(core.DNA_CYCLES_ASSAYED, 16);
  Object.keys(core.HEURISTICS).forEach((id) => {
    assert.match(core.HEURISTICS[id], /heurístico/, id);
  });
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/reagent-stability-core.js'), 'utf8');
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('createLock'), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
});

test('a stock inside the cited window is silent', () => {
  const quiet = core.evaluateSource(stock(QUIET_AMP.concat([
    '  reagent Carb {',
    '    kind: carbenicillin',
    '    lot: L-2',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 60 ug/ml',
    '    duration_h: 8',
    '  }',
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -80',
    '    freeze_thaw: 1',
    '  }',
    '  reagent EcoRI {',
    '    kind: enzyme',
    '    lot: L-4',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: 50% glycerol',
    '    freeze_thaw: 1',
    '  }',
    '  reagent Plasmid {',
    '    kind: dna',
    '    lot: L-5',
    '    expiry: 2027-01-01',
    '    solvent: TE',
    '    storage_c: -20',
    '  }',
    '  reagent Tet {',
    '    kind: tetracycline',
    '    lot: L-6',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: ethanol',
    '    concentration: 10 ug/ml',
    '    light: dark',
    '  }',
    '  reagent Iptg {',
    '    kind: IPTG',
    '    lot: L-7',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '  }',
    '  reagent Broth {',
    '    kind: LB',
    '    lot: L-8',
    '    expiry: 2027-01-01',
    '    storage_c: 4',
    '  }',
  ])));
  assert.deepEqual(quiet.diagnostics, []);
  assert.equal(quiet.applicable, true);

  const closed = core.evaluateSource('reagents {\n}');
  assert.deepEqual(closed.diagnostics, []);
  assert.equal(closed.applicable, false);
  const plain = core.evaluateSource('circuit Plain {\n  organism: E_coli\n  strain: DH5alpha\n  medium: LB\n}');
  assert.deepEqual(plain.diagnostics, []);
  const commented = core.evaluateSource(src([
    '// reagents {',
    'circuit Note {',
    '  organism: E_coli',
    '}',
    '/*',
    'reagents {',
    '  reagent Amp { kind: ampicillin }',
    '}',
    '*/',
  ]));
  assert.deepEqual(commented.diagnostics, []);
});

test('E-STAB-EXPIRED compares the two written dates and does not fire on the expiry day', () => {
  const late = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2024-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.equal(codes(late).includes('E-STAB-EXPIRED'), true);
  assert.match(byCode(late, 'E-STAB-EXPIRED')[0].message, /2024-01-01/);
  assert.match(byCode(late, 'E-STAB-EXPIRED')[0].message, /2026-06-01/);
  assert.equal(byCode(late, 'E-STAB-EXPIRED')[0].severity, 'error');
  assert.equal(byCode(late, 'E-STAB-EXPIRED')[0].line > 1, true);

  const sameDay = core.evaluateSource(stock([
    '  protocol_date: 2027-01-01',
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.equal(codes(sameDay).includes('E-STAB-EXPIRED'), false);

  const noProtocol = core.evaluateSource(src([
    'reagents {',
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '    chassis: E_coli',
    '  }',
    '}',
  ]));
  assert.equal(codes(noProtocol).includes('E-STAB-EXPIRED'), false);
  assert.equal(codes(noProtocol).includes('I-STAB-DATE'), true);
});

test('W-STAB-TRACE is a missing lot, a missing date, or a date that is not ISO', () => {
  const neither = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(neither, 'W-STAB-TRACE')[0].message, /lote ni fecha/);

  const noDate = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(noDate, 'W-STAB-TRACE')[0].message, /caducidad/);
  assert.equal(codes(noDate).includes('E-STAB-EXPIRED'), false);

  const messy = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 01/06/2024',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(messy, 'W-STAB-TRACE')[0].message, /AAAA-MM-DD/);
  assert.equal(codes(messy).includes('E-STAB-EXPIRED'), false);
});

test('W-STAB-TEMP flags competent cells, enzymes out of glycerol, warm stocks, and warm medium', () => {
  const cells = core.evaluateSource(stock([
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '  }',
  ]));
  assert.match(byCode(cells, 'W-STAB-TEMP')[0].message, /heurístico/);
  assert.match(byCode(cells, 'W-STAB-TEMP')[0].message, /90336-P/);
  assert.match(byCode(cells, 'W-STAB-TEMP')[0].message, /nitrógeno líquido/);

  const cold = core.evaluateSource(stock([
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -70',
    '  }',
  ]));
  assert.equal(codes(cold).includes('W-STAB-TEMP'), false);

  const enzyme = core.evaluateSource(stock([
    '  reagent EcoRI {',
    '    kind: enzyme',
    '    lot: L-4',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '  }',
  ]));
  assert.match(byCode(enzyme, 'W-STAB-TEMP')[0].message, /glicerol/);
  assert.match(byCode(enzyme, 'W-STAB-TEMP')[0].message, /50%/);
  assert.match(byCode(enzyme, 'W-STAB-TEMP')[0].message, /heurístico/);

  const amp = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage: room',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(amp, 'W-STAB-TEMP')[0].message, /Tabla A2-1/);
  assert.match(byCode(amp, 'W-STAB-TEMP')[0].message, /heurístico/);
  assert.match(byCode(amp, 'W-STAB-TEMP')[0].message, /25°C/);

  const broth = core.evaluateSource(stock([
    '  reagent Broth {',
    '    kind: LB',
    '    lot: L-8',
    '    expiry: 2027-01-01',
    '    storage_c: 25',
    '  }',
  ]));
  assert.match(byCode(broth, 'W-STAB-TEMP')[0].message, /heurístico/);
  assert.equal(codes(broth).includes('W-STAB-DOSE'), false);
});

test('W-STAB-FREEZE and I-STAB-FREEZE follow the cited cycle counts', () => {
  const cells = core.evaluateSource(stock([
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -80',
    '    freeze_thaw: 2',
    '  }',
  ]));
  assert.match(byCode(cells, 'W-STAB-FREEZE')[0].message, /heurístico/);
  assert.match(byCode(cells, 'W-STAB-FREEZE')[0].message, /80284-8/);
  assert.equal(codes(cells).includes('W-STAB-TEMP'), false);

  const once = core.evaluateSource(stock([
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -80',
    '    freeze_thaw: 1',
    '  }',
  ]));
  assert.equal(codes(once).includes('W-STAB-FREEZE'), false);

  const enzyme = core.evaluateSource(stock([
    '  reagent EcoRI {',
    '    kind: enzyme',
    '    lot: L-4',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: glycerol',
    '    freeze_thaw: 2',
    '  }',
  ]));
  assert.match(byCode(enzyme, 'W-STAB-FREEZE')[0].message, /heurístico/);
  assert.match(byCode(enzyme, 'W-STAB-FREEZE')[0].message, /50%/);

  const dna = core.evaluateSource(stock([
    '  reagent Plasmid {',
    '    kind: dna',
    '    lot: L-5',
    '    expiry: 2027-01-01',
    '    solvent: TE',
    '    freeze_thaw: 16',
    '  }',
  ]));
  assert.equal(codes(dna).includes('W-STAB-FREEZE'), false);
  assert.match(byCode(dna, 'I-STAB-FREEZE')[0].message, /2686/);
  assert.match(byCode(dna, 'I-STAB-FREEZE')[0].message, /cbic\.202200391/);

  const past = core.evaluateSource(stock([
    '  reagent Plasmid {',
    '    kind: dna',
    '    lot: L-5',
    '    expiry: 2027-01-01',
    '    solvent: TE',
    '    freeze_thaw: 17',
    '  }',
  ]));
  assert.match(byCode(past, 'W-STAB-FREEZE')[0].message, /heurístico/);
  assert.equal(codes(past).includes('I-STAB-FREEZE'), false);
});

test('W-STAB-BETA relates a declared ampicillin culture to Studier and does not invent a carbenicillin half-life', () => {
  const overnight = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 16',
    '  }',
  ]));
  const beta = byCode(overnight, 'W-STAB-BETA')[0];
  assert.equal(beta.severity, 'warning');
  assert.match(beta.message, /heurístico/);
  assert.match(beta.message, /85008-C/);
  assert.match(beta.message, /20 μg\/ml/);
  assert.match(beta.message, /10\^7/);
  assert.match(beta.message, /1000/);
  assert.match(beta.message, /satélite/);
  assert.equal(codes(overnight).includes('I-STAB-BETA'), false);

  const short = core.evaluateSource(stock(QUIET_AMP));
  assert.equal(codes(short).includes('W-STAB-BETA'), false);

  const carb = core.evaluateSource(stock([
    '  reagent Carb {',
    '    kind: carbenicillin',
    '    lot: L-2',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 60 ug/ml',
    '    duration_h: 18',
    '  }',
  ]));
  assert.equal(codes(carb).includes('W-STAB-BETA'), false);
  assert.equal(byCode(carb, 'I-STAB-BETA')[0].severity, 'info');
  assert.match(byCode(carb, 'I-STAB-BETA')[0].message, /heurístico/);
  assert.match(byCode(carb, 'I-STAB-BETA')[0].message, /no se le inventa|no se inventa|No se le copia|no se le copia|factor/i);
});

test('W-STAB-DNA is water rather than Tris-EDTA, and W-STAB-SOLVENT is a missing or foreign solvent', () => {
  const water = core.evaluateSource(stock([
    '  reagent Plasmid {',
    '    kind: dna',
    '    lot: L-5',
    '    expiry: 2027-01-01',
    '    solvent: water',
    '  }',
  ]));
  assert.match(byCode(water, 'W-STAB-DNA')[0].message, /heurístico/);
  assert.match(byCode(water, 'W-STAB-DNA')[0].message, /bi00769a018/);
  assert.equal(codes(water).includes('W-STAB-SOLVENT'), false);

  const te = core.evaluateSource(stock([
    '  reagent Plasmid {',
    '    kind: dna',
    '    lot: L-5',
    '    expiry: 2027-01-01',
    '    solvent: Tris-EDTA',
    '  }',
  ]));
  assert.equal(codes(te).includes('W-STAB-DNA'), false);
  assert.equal(codes(te).includes('W-STAB-SOLVENT'), false);

  const bare = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(bare, 'W-STAB-SOLVENT')[0].message, /agua/);
  assert.equal(codes(bare).includes('I-STAB-HEAT'), true);

  const ethanol = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: ethanol',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(ethanol, 'W-STAB-SOLVENT')[0].message, /etanol|agua/);
  assert.equal(byCode(ethanol, 'W-STAB-SOLVENT').length, 1);

  const cam = core.evaluateSource(stock([
    '  reagent Cam {',
    '    kind: chloramphenicol',
    '    lot: L-9',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 25 ug/ml',
    '  }',
  ]));
  assert.match(byCode(cam, 'W-STAB-SOLVENT')[0].message, /etanol/);

  const iptg = core.evaluateSource(stock([
    '  reagent Iptg {',
    '    kind: IPTG',
    '    lot: L-7',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: ethanol',
    '    sterilize: filter',
    '  }',
  ]));
  assert.match(byCode(iptg, 'W-STAB-SOLVENT')[0].message, /agua/);
  assert.equal(codes(iptg).includes('W-STAB-DOSE'), false);
});

test('W-STAB-HEAT is an autoclave on a thermolabile stock and I-STAB-HEAT does not assume one', () => {
  const iptg = core.evaluateSource(stock([
    '  reagent Iptg {',
    '    kind: IPTG',
    '    lot: L-7',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: autoclave',
    '  }',
  ]));
  assert.match(byCode(iptg, 'W-STAB-HEAT')[0].message, /0,22/);
  assert.match(byCode(iptg, 'W-STAB-HEAT')[0].message, /0,8 M/);
  assert.equal(codes(iptg).includes('I-STAB-HEAT'), false);

  const cells = core.evaluateSource(stock([
    '  reagent Cells {',
    '    kind: competent',
    '    lot: L-3',
    '    expiry: 2027-01-01',
    '    storage_c: -80',
    '    sterilize: autoclave',
    '  }',
  ]));
  assert.match(byCode(cells, 'W-STAB-HEAT')[0].message, /heurístico/);

  const omitted = core.evaluateSource(stock([
    '  reagent Kan {',
    '    kind: kanamycin',
    '    lot: L-10',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    concentration: 50 ug/ml',
    '  }',
  ]));
  assert.equal(byCode(omitted, 'I-STAB-HEAT')[0].severity, 'info');
  assert.match(byCode(omitted, 'I-STAB-HEAT')[0].message, /0,22/);
  assert.equal(codes(omitted).includes('W-STAB-HEAT'), false);
  assert.equal(codes(omitted).includes('W-STAB-DOSE'), false);
});

test('W-STAB-DOSE uses the Sambrook columns for E. coli and does not export them to another chassis', () => {
  const high = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 100 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(high, 'W-STAB-DOSE')[0].message, /20-50/);
  assert.match(byCode(high, 'W-STAB-DOSE')[0].message, /100/);
  assert.equal(codes(high).includes('I-STAB-DOSE'), false);

  const low = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 0.01 mg/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.match(byCode(low, 'W-STAB-DOSE')[0].message, /10 μg\/ml|10 ug\/ml/);

  const amplified = core.evaluateSource(stock([
    '  reagent Cam {',
    '    kind: chloramphenicol',
    '    lot: L-9',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: ethanol',
    '    concentration: 170 ug/ml',
    '  }',
  ]));
  assert.equal(codes(amplified).includes('W-STAB-DOSE'), false);

  const edges = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 20 ug/ml',
    '    duration_h: 8',
    '  }',
  ]));
  assert.equal(codes(edges).includes('W-STAB-DOSE'), false);

  const unitless = core.evaluateSource(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50',
    '    duration_h: 8',
    '  }',
  ]));
  assert.equal(codes(unitless).includes('W-STAB-DOSE'), false);
  assert.match(byCode(unitless, 'I-STAB-DOSE')[0].message, /heurístico/);

  const yeast = core.evaluateSource(src([
    'reagents {',
    '  protocol_date: 2026-06-01',
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 100 ug/ml',
    '    chassis: S_cerevisiae',
    '    duration_h: 8',
    '  }',
    '}',
  ]));
  assert.equal(codes(yeast).includes('W-STAB-DOSE'), false);
  assert.match(byCode(yeast, 'I-STAB-DOSE')[0].message, /heurístico/);

  const noHost = core.evaluateSource(src([
    'reagents {',
    '  protocol_date: 2026-06-01',
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 100 ug/ml',
    '    duration_h: 8',
    '  }',
    '}',
  ]));
  assert.equal(codes(noHost).includes('W-STAB-DOSE'), false);
  assert.match(byCode(noHost, 'I-STAB-DOSE')[0].message, /chasis/);

  const rif = core.evaluateSource(stock([
    '  reagent Rif {',
    '    kind: rifampicin',
    '    lot: L-11',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    concentration: 100 ug/ml',
    '    light: foil',
    '  }',
  ]));
  assert.equal(codes(rif).includes('W-STAB-DOSE'), false);
  assert.match(byCode(rif, 'I-STAB-DOSE')[0].message, /heurístico/);
  assert.equal(codes(rif).includes('W-STAB-LIGHT'), false);
});

test('W-STAB-LIGHT and I-STAB-MG stay on the photosensitive stocks', () => {
  const tet = core.evaluateSource(stock([
    '  reagent Tet {',
    '    kind: tetracycline',
    '    lot: L-6',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '    solvent: ethanol',
    '    concentration: 10 ug/ml',
    '    light: ambient',
    '    magnesium: yes',
    '  }',
  ]));
  assert.match(byCode(tet, 'W-STAB-LIGHT')[0].message, /opaco/);
  assert.match(byCode(tet, 'I-STAB-MG')[0].message, /magnesio/);
  assert.match(byCode(tet, 'I-STAB-MG')[0].message, /Tabla A2-1/);

  const rif = core.evaluateSource(stock([
    '  reagent Rif {',
    '    kind: rifampicin',
    '    lot: L-11',
    '    expiry: 2027-01-01',
    '    storage_c: -20',
    '  }',
  ]));
  assert.match(byCode(rif, 'W-STAB-LIGHT')[0].message, /heurístico/);
  assert.match(byCode(rif, 'W-STAB-LIGHT')[0].message, /R3501/);
});

test('I-STAB-KIND does not invent a row, and a frozen object is not mutated', () => {
  const mystery = core.evaluateSource(stock([
    '  reagent Odd {',
    '    kind: spectinomycin',
    '    lot: L-12',
    '    expiry: 2027-01-01',
    '  }',
  ]));
  assert.match(byCode(mystery, 'I-STAB-KIND')[0].message, /heurístico/);
  assert.equal(codes(mystery).includes('W-STAB-DOSE'), false);
  assert.equal(codes(mystery).includes('W-STAB-SOLVENT'), false);
  assert.equal(codes(mystery).includes('W-STAB-TRACE'), false);

  const box = Object.freeze({
    protocol_date: '2026-06-01',
    chassis: 'E_coli',
    reagents: Object.freeze([
      Object.freeze({
        kind: 'ampicillin',
        lot: 'L-1',
        expiry: '2020-01-01',
        storage_c: -20,
        solvent: 'water',
        sterilize: 'filter',
        concentration: '100 ug/ml',
        duration_h: 18,
      }),
    ]),
  });
  const report = core.evaluate(box);
  assert.equal(codes(report).includes('E-STAB-EXPIRED'), true);
  assert.equal(codes(report).includes('W-STAB-DOSE'), true);
  assert.equal(codes(report).includes('W-STAB-BETA'), true);
  assert.deepEqual(box, {
    protocol_date: '2026-06-01',
    chassis: 'E_coli',
    reagents: [{
      kind: 'ampicillin',
      lot: 'L-1',
      expiry: '2020-01-01',
      storage_c: -20,
      solvent: 'water',
      sterilize: 'filter',
      concentration: '100 ug/ml',
      duration_h: 18,
    }],
  });
  assert.doesNotThrow(() => core.evaluate(null));
  assert.doesNotThrow(() => core.evaluate(4));
  assert.deepEqual(core.evaluate(null).diagnostics, []);
});

test('diagnostics rule 26 publishes the expiry and stays silent without a reagents block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const hit = diag.runDiagnostics(stock([
    '  reagent Amp {',
    '    kind: ampicillin',
    '    lot: L-1',
    '    expiry: 2020-01-01',
    '    storage_c: -20',
    '    solvent: water',
    '    sterilize: filter',
    '    concentration: 50 ug/ml',
    '    duration_h: 8',
    '  }',
  ])).filter((item) => item.source === 'ReagentStability');
  assert.equal(hit.some((item) => item.code === 'E-STAB-EXPIRED'), true);

  const plain = diag.runDiagnostics(src([
    'circuit Plain {',
    '  organism: E_coli',
    '  strain: DH5alpha',
    '  medium: M9',
    '  sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
    '}',
  ]));
  assert.equal(plain.some((item) => item.source === 'ReagentStability'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ReagentStability'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/reagent-stability-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ReagentStability');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 26);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 29 calladas.');
  const declared = coverage.evaluate('circuit Named {\n  reagents {\n  }\n}');
  assert.equal(declared.inventory.find((item) => item.source === 'ReagentStability').status, coverage.EXECUTED);

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(diag.runDiagnostics(parts).some((item) => item.source === 'ReagentStability'), false);
  ['E-STAB-EXPIRED', 'ReagentStability', 'reagent-stability-core'].forEach((token) => {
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
    assert.equal(text.includes('E-STAB-EXPIRED'), false, file);
    assert.equal(text.includes('ReagentStability'), false, file);
    const markers = diag.runDiagnostics(text).filter((item) => item.source === 'ReagentStability');
    assert.deepEqual(markers, [], file);
  });
});

test('an opening brace on the next line is the same reagents block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const body = [
    '  reagent amp {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
  ];
  const same = ['reagents {'].concat(body, ['}']).join('\n');
  const next = ['reagents', '{'].concat(body, ['}']).join('\n');
  const indented = ['reagents', '  {'].concat(body, ['}']).join('\n');
  const blank = ['reagents', '', '{'].concat(body, ['}']).join('\n');
  const inner = [
    'reagents {',
    '  reagent amp',
    '  {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
    '}',
  ].join('\n');
  const both = [
    'reagents',
    '{',
    '  reagent amp',
    '  {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
    '}',
  ].join('\n');

  function marks(text) {
    return diag.runDiagnostics(text)
      .filter((item) => item.source === 'ReagentStability')
      .map((item) => item.code);
  }

  const expected = ['W-STAB-TRACE', 'I-STAB-DATE', 'W-STAB-SOLVENT', 'I-STAB-HEAT'];
  assert.deepEqual(marks(same), expected);
  [next, indented, blank, inner, both].forEach((text) => {
    assert.deepEqual(marks(text), expected);
  });

  const sameReport = core.evaluateSource(same);
  const nextReport = core.evaluateSource(next);
  assert.equal(sameReport.applicable, true);
  assert.equal(nextReport.applicable, true);
  assert.equal(sameReport.diagnostics.find((item) => item.code === 'W-STAB-TRACE').line, 2);
  assert.equal(nextReport.diagnostics.find((item) => item.code === 'W-STAB-TRACE').line, 3);
  assert.equal(core.evaluateSource(inner).diagnostics.find((item) => item.code === 'W-STAB-TRACE').line, 2);
  assert.deepEqual(
    sameReport.diagnostics.map((item) => item.message),
    nextReport.diagnostics.map((item) => item.message),
  );

  const emptySame = core.evaluateSource('reagents {\n}\n');
  const emptyNext = core.evaluateSource('reagents\n{\n}\n');
  assert.equal(emptySame.applicable, false);
  assert.equal(emptyNext.applicable, false);
  assert.deepEqual(emptySame.diagnostics, []);
  assert.deepEqual(emptyNext.diagnostics, []);

  const absent = 'circuit Plain {\n  organism: E_coli\n}\n';
  assert.deepEqual(marks(absent), []);
  assert.equal(coverage.evaluate(absent).inventory.find((item) => item.source === 'ReagentStability').status, coverage.MISSING);
  assert.deepEqual(marks('reagents\n'), []);
  assert.equal(coverage.evaluate('reagents\n').inventory.find((item) => item.source === 'ReagentStability').status, coverage.MISSING);

  const otherBlock = [
    'reagents',
    'circuit c {',
    '  reagent amp {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(marks(otherBlock), []);
  assert.equal(core.evaluateSource(otherBlock).applicable, false);

  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'ReagentStability').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(same).inventory.find((item) => item.source === 'ReagentStability').status, coverage.EXECUTED);
});

test('a comment between the reagents header and the brace still runs stability', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const tail = [
    '{',
    '  reagent amp {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
    '}',
  ];
  const lineComment = ['reagents', '// nota de lote'].concat(tail).join('\n');
  const blockComment = ['reagents', '/* nota de lote */'].concat(tail).join('\n');
  const blockSpan = ['reagents', '/* nota', '   de lote */'].concat(tail).join('\n');
  const expected = ['W-STAB-TRACE', 'I-STAB-DATE', 'W-STAB-SOLVENT', 'I-STAB-HEAT'];

  function marks(text) {
    return diag.runDiagnostics(text)
      .filter((item) => item.source === 'ReagentStability')
      .map((item) => item.code);
  }

  [lineComment, blockComment, blockSpan].forEach((text) => {
    assert.deepEqual(marks(text), expected);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'ReagentStability').status, coverage.EXECUTED);
  });

  const hidden = [
    '// reagents',
    '// {',
    '//   reagent amp { kind: ampicillin expires: 2020-01-01 }',
  ].join('\n');
  assert.deepEqual(marks(hidden), []);
  assert.equal(coverage.evaluate(hidden).inventory.find((item) => item.source === 'ReagentStability').status, coverage.MISSING);
});

test('a reagent written on the reagents opening-brace line is read', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const tucked = [
    'reagents',
    '{ reagent amp {',
    '    kind: ampicillin',
    '    expires: 2020-01-01',
    '  }',
    '}',
  ].join('\n');
  const marks = diag.runDiagnostics(tucked)
    .filter((item) => item.source === 'ReagentStability')
    .map((item) => item.code);
  assert.deepEqual(marks, ['W-STAB-TRACE', 'I-STAB-DATE', 'W-STAB-SOLVENT', 'I-STAB-HEAT']);
  const report = core.evaluateSource(tucked);
  assert.equal(report.applicable, true);
  assert.equal(report.reagents.length, 1);
  assert.equal(report.reagents[0].name, 'amp');
  assert.equal(report.diagnostics.find((item) => item.code === 'W-STAB-TRACE').line, 2);
});
