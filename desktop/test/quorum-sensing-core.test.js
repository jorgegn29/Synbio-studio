'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/quorum-sensing-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function messages(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.message).join('\n');
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

const CLEAN = [
  'quorum_sensing lux {',
  '  synthase: LuxI',
  '  signal: 3-oxo-C6-HSL',
  '  receptor: LuxR',
  '  promoter: pLux',
  '  host: E_coli',
  '}',
].join('\n');

test('a declared LuxI/LuxR design reports I-QS', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-QS'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).some((code) => code.indexOf('E-QS') === 0 || code.indexOf('W-QS') === 0), false, messages(CLEAN));
  assert.match(messages(CLEAN), /sin red/);
  assert.equal(messages(CLEAN).includes('Sin red'), false);
  assert.match(messages(CLEAN), /laboratorio húmedo/);
  assert.match(messages(CLEAN), /no predice/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('empty, commented, unrelated and general designs stay silent, including examples and parts.json', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('quorum_sensing { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredQuorumSensing('quorum_sensing { }\n'), false);
  assert.deepEqual(core.evaluateSource('cell_signaling { }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('cell_communication { note: later }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('qs { }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// quorum_sensing lux { synthase: LuxI receptor: LuxR }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* qs { synthase: LuxI signal: 3-oxo-C6-HSL } */\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\norganism: E_coli\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('circuit Quiet {\n  gene: LuxI\n  organism: E_coli\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('induction i { inducer: AHL host: E_coli }\n').diagnostics, []);
  assert.equal(core.hasDeclaredQuorumSensing('gene: luxI\npromoter: pLux\n'), false);

  const hidden = '/* quorum_sensing { synthase: LuxI receptor: LuxR } */\n';
  [hidden, 'gene: GFP\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'QuorumSensing'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'QuorumSensing').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 6);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'QuorumSensing'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'QuorumSensing'), []);
});

test('cell_signaling, cell_communication and qs open the rule; brace may sit on the next line', () => {
  const signaling = [
    'cell_signaling las {',
    '  synthase: LasI',
    '  receptor: LasR',
    '  signal: 3-oxo-C12-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredQuorumSensing(signaling), true);
  assert.equal(codes(signaling).includes('I-QS'), true, messages(signaling));

  const communication = [
    'cell_communication',
    '{',
    '  synthase: rhlI',
    '  receptor: RhlR',
    '  signal: C4-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredQuorumSensing(communication), true);
  assert.equal(codes(communication).includes('E-QS-PAIR'), false, messages(communication));

  const shortAlias = 'qs lux {\n  synthase: luxI\n  receptor: LuxR3\n  signal: 3OC6HSL\n  host: E_coli\n}\n';
  assert.equal(core.hasDeclaredQuorumSensing(shortAlias), true);
  assert.equal(codes(shortAlias).includes('E-QS-PAIR'), false, messages(shortAlias));
});

test('LuxI paired with LasR is E-QS-PAIR', () => {
  const mixed = [
    'quorum_sensing mix {',
    '  synthase: LuxI',
    '  receptor: LasR',
    '  signal: 3-oxo-C6-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(mixed).includes('E-QS-PAIR'), true, messages(mixed));
  assert.match(messages(mixed), /LuxI/);
  assert.match(messages(mixed), /LasR/);
});

test('EsaR and LuxR both use 3-oxo-C6-HSL, but EsaR is a repressor without ligand', () => {
  const lux = [
    'quorum_sensing luxr {',
    '  receptor: LuxR',
    '  signal: 3-oxo-C6-HSL',
    '  promoter: pLux',
    '  host: E_coli',
    '  external_signal: true',
    '}',
  ].join('\n');
  assert.equal(codes(lux).includes('E-QS-PAIR'), false, messages(lux));
  assert.equal(codes(lux).includes('I-QS'), true, messages(lux));

  const esa = [
    'quorum_sensing esa {',
    '  synthase: EsaI',
    '  receptor: EsaR',
    '  signal: 3-oxo-C6-HSL',
    '  promoter: PesaR',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(esa).includes('E-QS-PAIR'), false, messages(esa));
  assert.match(messages(esa), /EsaR/);
  assert.match(messages(esa), /reprime|desreprime|represor/i);

  const swapped = [
    'quorum_sensing swap {',
    '  synthase: LuxI',
    '  receptor: EsaR',
    '  signal: 3-oxo-C6-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(swapped).includes('E-QS-PAIR'), false, messages(swapped));
});

test('E. coli SdiA is a warning or info, not an error', () => {
  const sdia = [
    'quorum_sensing sdia {',
    '  receptor: SdiA',
    '  signal: 3-oxo-C6-HSL',
    '  host: E_coli',
    '  external_signal: true',
    '}',
  ].join('\n');
  const found = codes(sdia);
  assert.equal(found.some((code) => code.indexOf('E-QS') === 0), false, messages(sdia));
  assert.equal(found.includes('W-QS-HOST') || found.includes('I-QS-HOST') || found.includes('I-QS'), true, messages(sdia));
  assert.match(messages(sdia), /SdiA/);
});

test('pH 8 with C4-HSL warns lactonolysis; a short chain at neutral pH does not', () => {
  const alkaline = [
    'quorum_sensing rhl {',
    '  synthase: RhlI',
    '  receptor: RhlR',
    '  signal: C4-HSL',
    '  host: E_coli',
    '  pH: 8',
    '  incubation: 16 h',
    '}',
  ].join('\n');
  assert.equal(codes(alkaline).includes('W-QS-LACTONOLYSIS'), true, messages(alkaline));
  assert.equal(/t1\/2\s*=|half-life of\s*\d|\d+\s*(min|h)\s+half-life/i.test(messages(alkaline)), false);

  const neutralShort = [
    'quorum_sensing rhl {',
    '  synthase: RhlI',
    '  receptor: RhlR',
    '  signal: C4-HSL',
    '  host: E_coli',
    '  pH: 7.0',
    '}',
  ].join('\n');
  assert.equal(codes(neutralShort).includes('W-QS-LACTONOLYSIS'), false, messages(neutralShort));
});

test('luxI under pLux is informational or a mild warning, not a topology error', () => {
  const feedback = [
    'quorum_sensing auto {',
    '  synthase: luxI',
    '  receptor: LuxR',
    '  signal: 3-oxo-C6-HSL',
    '  promoter: pLux',
    '  synthase_promoter: pLux',
    '  host: E_coli',
    '}',
  ].join('\n');
  const found = codes(feedback);
  assert.equal(found.includes('E-QS-PAIR'), false, messages(feedback));
  assert.equal(found.some((code) => code.indexOf('E-QS') === 0), false, messages(feedback));
  assert.equal(found.includes('W-QS-FEEDBACK') || found.includes('I-QS-FEEDBACK') || found.includes('I-QS'), true, messages(feedback));
});

test('a consortium with AiiA warns unless the degrader is declared as intentional clearing', () => {
  const consortium = [
    'quorum_sensing split {',
    '  consortium: true',
    '  population sender {',
    '    role: sender',
    '    synthase: LuxI',
    '    host: E_coli',
    '  }',
    '  population receiver {',
    '    role: receiver',
    '    receptor: LuxR',
    '    promoter: pLux',
    '    host: E_coli',
    '  }',
    '  population clearer {',
    '    degrader: AiiA',
    '    host: Bacillus_subtilis',
    '  }',
    '}',
  ].join('\n');
  assert.equal(codes(consortium).includes('W-QS-DEGRADER'), true, messages(consortium));
  assert.equal(codes(consortium).includes('E-QS-PAIR'), false, messages(consortium));

  const intentional = consortium.replace('degrader: AiiA', 'degrader: AiiA\n    intent: signal_clearing');
  assert.equal(codes(intentional).includes('W-QS-DEGRADER'), false, messages(intentional));
  assert.equal(codes(intentional).includes('E-QS-PAIR'), false, messages(intentional));
});

test('split sender/receiver consortia, case variants and external inducers stay valid', () => {
  const split = [
    'quorum_sensing split {',
    '  consortium: true',
    '  population sender {',
    '    role: sender',
    '    synthase: luxI',
    '    host: E_coli',
    '  }',
    '  population receiver {',
    '    role: receiver',
    '    receptor: LuxR3',
    '    promoter: pLux',
    '    host: E_coli',
    '  }',
    '}',
  ].join('\n');
  assert.equal(codes(split).includes('E-QS-PAIR'), false, messages(split));
  assert.equal(codes(split).some((code) => code.indexOf('E-QS') === 0), false, messages(split));

  const external = [
    'qs receive {',
    '  receptor: LuxR',
    '  promoter: pLux',
    '  external_signal: 3-oxo-C6-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(external).includes('E-QS-PAIR'), false, messages(external));
  assert.equal(codes(external).some((code) => code.indexOf('E-QS') === 0), false, messages(external));

  const custom = [
    'quorum_sensing custom {',
    '  synthase: MySynthaseX',
    '  receptor: CustomR',
    '  signal: mystery-HSL',
    '  host: Unknownium',
    '}',
  ].join('\n');
  assert.equal(codes(custom).some((code) => code.indexOf('E-QS') === 0), false, messages(custom));
});

test('CinI and BjaI signals follow the verified chemistry, and crosstalk is only a possible risk', () => {
  const cin = [
    'quorum_sensing cin {',
    '  synthase: CinI',
    '  receptor: CinR',
    '  signal: 3-OH-C14:1-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(cin).includes('E-QS-PAIR'), false, messages(cin));

  const cinWrong = cin.replace('3-OH-C14:1-HSL', '3-oxo-C6-HSL');
  assert.equal(codes(cinWrong).includes('E-QS-PAIR'), true, messages(cinWrong));

  const bja = [
    'quorum_sensing bja {',
    '  synthase: BjaI',
    '  receptor: BjaR',
    '  signal: isovaleryl-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(bja).includes('E-QS-PAIR'), false, messages(bja));

  const cross = [
    'quorum_sensing two {',
    '  synthase: LuxI',
    '  receptor: LuxR',
    '  signal: 3-oxo-C6-HSL',
    '  synthase_b: TraI',
    '  receptor_b: TraR',
    '  signal_b: 3-oxo-C8-HSL',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(cross).includes('W-QS-CROSS'), true, messages(cross));
  assert.match(messages(cross), /posible|riesgo/i);
  assert.equal(codes(cross).includes('E-QS-PAIR'), false, messages(cross));
});

test('host notes stay quiet for unknown hosts; peptide systems in Gram-negatives warn', () => {
  const unknown = [
    'quorum_sensing u {',
    '  synthase: LuxI',
    '  receptor: LuxR',
    '  signal: 3-oxo-C6-HSL',
    '  host: Mystery_strain_Z',
    '}',
  ].join('\n');
  assert.equal(codes(unknown).some((code) => code.indexOf('E-QS-HOST') === 0), false, messages(unknown));

  const yeastMissing = [
    'quorum_sensing y {',
    '  promoter: pLux',
    '  signal: 3-oxo-C6-HSL',
    '  host: S_cerevisiae',
    '}',
  ].join('\n');
  assert.equal(codes(yeastMissing).includes('W-QS-HOST'), true, messages(yeastMissing));
  assert.equal(codes(yeastMissing).includes('E-QS-HOST'), false, messages(yeastMissing));

  const yeastComplete = [
    'quorum_sensing y {',
    '  synthase: LuxI',
    '  receptor: LuxR',
    '  promoter: pLux',
    '  signal: 3-oxo-C6-HSL',
    '  host: Saccharomyces_cerevisiae',
    '}',
  ].join('\n');
  assert.equal(codes(yeastComplete).includes('W-QS-HOST'), false, messages(yeastComplete));

  const peptide = [
    'quorum_sensing agr {',
    '  system: agr',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(peptide).includes('W-QS-HOST') || codes(peptide).includes('E-QS-HOST'), true, messages(peptide));
});

test('long-chain AHL on solid media or in a consortium warns diffusion only when those data are declared', () => {
  const solid = [
    'quorum_sensing las {',
    '  synthase: LasI',
    '  receptor: LasR',
    '  signal: 3-oxo-C12-HSL',
    '  host: E_coli',
    '  medium: LB agar',
    '  format: solid',
    '}',
  ].join('\n');
  assert.equal(codes(solid).includes('W-QS-DIFFUSION'), true, messages(solid));

  const liquid = [
    'quorum_sensing las {',
    '  synthase: LasI',
    '  receptor: LasR',
    '  signal: 3-oxo-C12-HSL',
    '  host: E_coli',
    '  medium: LB',
    '  format: liquid',
    '}',
  ].join('\n');
  assert.equal(codes(liquid).includes('W-QS-DIFFUSION'), false, messages(liquid));
});

test('malformed input does not crash', () => {
  assert.doesNotThrow(() => core.evaluateSource(null));
  assert.doesNotThrow(() => core.evaluateSource(undefined));
  assert.doesNotThrow(() => core.evaluateSource('{'));
  assert.doesNotThrow(() => core.evaluateSource('quorum_sensing {'));
  assert.doesNotThrow(() => core.evaluateSource('quorum_sensing { synthase: "LuxI } receptor: LuxR" }'));
  assert.doesNotThrow(() => core.hasDeclaredQuorumSensing(null));
  assert.deepEqual(core.evaluateSource('').diagnostics, []);
});

test('SdiA is an orphan receptor and never raises E-QS-PAIR or prints undefined', () => {
  const withSynthase = 'quorum_sensing x {\n  synthase: LuxI\n  receptor: SdiA\n  host: E_coli\n}\n';
  const withoutSynthase = 'quorum_sensing x {\n  receptor: SdiA\n  host: E_coli\n  external_signal: 3-oxo-C6-HSL\n}\n';
  [withSynthase, withoutSynthase].forEach((text) => {
    const found = codes(text);
    const textMessages = messages(text);
    assert.equal(found.includes('E-QS-PAIR'), false, textMessages);
    assert.equal(found.some((code) => code.indexOf('E-QS') === 0), false, textMessages);
    assert.equal(found.includes('W-QS-HOST') || found.includes('I-QS-HOST') || found.includes('I-QS'), true, textMessages);
    assert.match(textMessages, /SdiA/);
    assert.equal(textMessages.includes('undefined'), false, textMessages);
  });
});

test('two orthogonal channels match by cognate compatibility, not declaration order', () => {
  const grouped = [
    'quorum_sensing two {',
    '  synthase: LuxI',
    '  synthase: LasI',
    '  receptor: LasR',
    '  receptor: LuxR',
    '  host: E_coli',
    '}',
  ].join('\n');
  const interleaved = [
    'quorum_sensing two {',
    '  synthase: LuxI',
    '  receptor: LuxR',
    '  synthase: LasI',
    '  receptor: LasR',
    '  host: E_coli',
    '}',
  ].join('\n');
  [grouped, interleaved].forEach((text) => {
    assert.equal(codes(text).includes('E-QS-PAIR'), false, messages(text));
    assert.equal(messages(text).includes('undefined'), false, messages(text));
  });

  const mismatch = 'quorum_sensing mix {\n  synthase: LuxI\n  receptor: LasR\n  host: E_coli\n}\n';
  assert.equal(codes(mismatch).includes('E-QS-PAIR'), true, messages(mismatch));
  assert.match(messages(mismatch), /LuxI/);
  assert.match(messages(mismatch), /LasR/);
  assert.equal(messages(mismatch).includes('undefined'), false, messages(mismatch));
});

test('coverage stays aligned with the engine and the repressilator stays quiet for this rule', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-QS'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'QuorumSensing').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'QuorumSensing').rule, 54);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/quorum-sensing-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /SynBioQuorumSensing/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /laboratorio húmedo/);
  assert.equal(file.includes('Humanidad'), false);
  assert.match(file, /3-OH-C14/);
  assert.match(file, /isovaleryl/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const prevAt = html.indexOf('panels/genetic-code-expansion-core.js');
  const coreAt = html.indexOf('panels/quorum-sensing-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > prevAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'QuorumSensing');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 54);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 48 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'QuorumSensing'), false);

  const samples = [
    CLEAN,
    'quorum_sensing { synthase: LuxI }',
    'qs { receptor: LuxR }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'QuorumSensing');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'QuorumSensing').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});
