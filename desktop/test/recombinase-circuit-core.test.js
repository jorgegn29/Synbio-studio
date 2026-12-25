'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/recombinase-circuit-core.js');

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

const ATTB = core.CANON.bxb1_attb;
const ATTP = core.CANON.bxb1_attp;

const CLEAN = [
  'integrase landing {',
  '  enzyme: Bxb1',
  '  operation: integration',
  '  attB: ' + ATTB,
  '  attP: ' + ATTP,
  '  strand: +/+',
  '}',
].join('\n');

test('a valid Bxb1 landing pad emits I-REC and cites the declared literature', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-REC'), true);
  assert.equal(codes(CLEAN).includes('E-REC'), false);
  assert.equal(codes(CLEAN).includes('W-REC'), false);
  assert.match(messages(CLEAN), /10\.1016\/S1097-2765\(03\)00444-1/);
  assert.match(messages(CLEAN), /10\.1093\/nar\/gkt580/);
  assert.match(messages(CLEAN), /10\.1016\/j\.molcel\.2026\.05\.018/);
  assert.match(messages(CLEAN), /10\.1038\/s41587-026-03186-1/);
  assert.match(messages(CLEAN), /10\.1093\/nar\/gkaf1444/);
  assert.match(messages(CLEAN), /sin red/);
  assert.match(messages(CLEAN), /laboratorio húmedo/);
});

test('palindromic CDN, mismatched CDN and reverse-complement collisions emit E-REC', () => {
  const pal = 'recombinase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  cdn: AT\n}\n';
  assert.equal(codes(pal).includes('E-REC'), true);
  assert.match(messages(pal), /palindrómico/);

  ['TA', 'CG', 'GC'].forEach((cdn) => {
    const text = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  cdn: ' + cdn + '\n}\n';
    assert.equal(codes(text).includes('E-REC'), true, cdn);
  });

  const mismatch = 'recombinase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  cdn_b: GT\n  cdn_p: GA\n}\n';
  assert.equal(codes(mismatch).includes('E-REC'), true);
  assert.match(messages(mismatch), /no comparten/);

  const rc = 'rmce {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  attB2: ' + ATTB + '\n  cdn_b2: AC\n}\n';
  assert.equal(codes(rc).includes('E-REC'), true);
  assert.match(messages(rc), /complemento inverso/);
  assert.equal(core.revComp('GT'), 'AC');
});

test('strand polarity that disagrees with inversion or excision emits E-REC', () => {
  const invertDirect = 'recombinase {\n  enzyme: Bxb1\n  operation: inversion\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  strand: +/+\n}\n';
  assert.equal(codes(invertDirect).includes('E-REC'), true);
  assert.match(messages(invertDirect), /escisión/);

  const invertOk = 'recombinase {\n  enzyme: Bxb1\n  operation: inversion\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  strand: +/-\n}\n';
  assert.equal(codes(invertOk).includes('E-REC'), false);
  assert.equal(codes(invertOk).includes('I-REC'), true);

  const exciseInverted = 'recombinase {\n  enzyme: Bxb1\n  operation: excision\n  attL: ' + ATTB + '\n  attR: ' + ATTP + '\n  strand: +/-\n  rdf: gp47\n}\n';
  assert.equal(codes(exciseInverted).includes('E-REC'), true);
  assert.match(messages(exciseInverted), /invierte/);
});

test('attL+attR without cognate RDF is E-REC; attB+attP with RDF is W-REC', () => {
  const excision = 'integrase {\n  enzyme: Bxb1\n  operation: excision\n  attL: ' + ATTB + '\n  attR: ' + ATTP + '\n}\n';
  assert.equal(codes(excision).includes('E-REC'), true);
  assert.match(messages(excision), /gp47/);

  const withRdf = 'integrase {\n  enzyme: Bxb1\n  operation: excision\n  attL: ' + ATTB + '\n  attR: ' + ATTP + '\n  rdf: gp47\n}\n';
  assert.equal(codes(withRdf).includes('E-REC'), false);
  assert.equal(codes(withRdf).includes('I-REC'), true);

  const phi = 'integrase {\n  enzyme: PhiC31\n  operation: excision\n  attL: ' + core.CANON.phic31_attb + '\n  attR: ' + core.CANON.phic31_attp + '\n}\n';
  assert.equal(codes(phi).includes('E-REC'), true);
  assert.match(messages(phi), /gp3/);

  const inhibited = 'integrase {\n  enzyme: Bxb1\n  operation: integration\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  rdf: gp47\n}\n';
  assert.equal(codes(inhibited).includes('W-REC'), true);
  assert.match(messages(inhibited), /inhibe la integración/);
});

test('minimum attB/attP length and intramolecular spacing use rounded thresholds', () => {
  const shortB = 'integrase {\n  enzyme: Bxb1\n  attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATC\n  attP: ' + ATTP + '\n}\n';
  assert.equal(ATTB.length, 38);
  assert.equal(ATTP.length, 48);
  assert.equal(codes(shortB).includes('E-REC'), true);
  assert.match(messages(shortB), /38 pb/);

  const shortP = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAAC\n}\n';
  assert.equal(codes(shortP).includes('E-REC'), true);
  assert.match(messages(shortP), /48 pb/);

  const warn = 'landing_pad {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  spacing: 80\n}\n';
  assert.equal(codes(warn).includes('W-REC'), true);
  const hard = 'landing_pad {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  spacing: 40\n}\n';
  assert.equal(codes(hard).includes('E-REC'), true);
  const ok = 'landing_pad {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  spacing: 100\n}\n';
  assert.equal(codes(ok).includes('W-REC'), false);
  assert.equal(codes(ok).includes('E-REC'), false);
});

test('loxP x lox511 warns; unidirectional lock without lox71+lox66 warns; lox71+lox66 is accepted', () => {
  const cross = 'recombinase {\n  enzyme: Cre\n  lox_left: loxP\n  lox_right: lox511\n  operation: excision\n  strand: +/+\n}\n';
  assert.equal(codes(cross).includes('W-REC'), true);
  assert.match(messages(cross), /lox511/);

  const ortho = 'recombinase {\n  enzyme: Cre\n  lox_left: loxP\n  lox_right: lox2272\n  operation: rmce\n}\n';
  assert.equal(codes(ortho).includes('W-REC'), true);

  const uni = 'recombinase {\n  enzyme: Cre\n  lox_left: loxP\n  lox_right: loxP\n  unidirectional: true\n  operation: inversion\n  strand: +/-\n}\n';
  assert.equal(codes(uni).includes('W-REC'), true);
  assert.match(messages(uni), /lox71\+lox66/);

  const locked = 'recombinase {\n  enzyme: Cre\n  lox_left: lox71\n  lox_right: lox66\n  unidirectional: true\n  operation: integration\n}\n';
  assert.equal(codes(locked).includes('W-REC'), false);
  assert.equal(codes(locked).includes('I-REC'), true);

  const flp = 'recombinase {\n  enzyme: Flp\n  frt_left: FRT\n  frt_right: F3\n  operation: rmce\n}\n';
  assert.equal(codes(flp).includes('W-REC'), true);
});

test('a coding scar with length not divisible by 3 or an internal stop emits E-REC', () => {
  const frame = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  in_frame: true\n}\n';
  assert.equal(codes(frame).includes('E-REC'), true);
  assert.match(messages(frame), /marco/);

  const scar = core.scarSerine({ dna: ATTB }, { dna: ATTP });
  assert.ok(scar.attL.length > 0);
  assert.equal(scar.attL.length % 3 !== 0 || scar.attR.length % 3 !== 0, true);

  const coding = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  junction: coding\n}\n';
  assert.equal(codes(coding).includes('E-REC'), true);
});

test('generic gene, circuit, sequence, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('circuit Quiet {\n  gene: GFP\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('sequence: "' + ATTB + '"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// recombinase { enzyme: Bxb1 attB: ' + ATTB + ' }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('recombinase { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredRecombinase('recombinase: note\n'), false);

  const hidden = '// landing_pad { enzyme: Bxb1 attB: ' + ATTB + ' }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', 'sequence: "' + ATTB + '"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RecombinaseCircuit'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'RecombinaseCircuit').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RecombinaseCircuit'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'RecombinaseCircuit'), []);
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 43-46', () => {
  const named = [
    'sequence attb = "' + ATTB + '"',
    'sequence attp = "' + ATTP + '"',
    'integrase rec {',
    '  enzyme: Bxb1',
    '  attB: attb',
    '  attP: attp',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredRecombinase(named), true);
  assert.equal(core.evaluateSource(named).designs[0].sites.attB.dna, ATTB);

  const emptyRef = 'sequence empty_ref = "   "\nintegrase { attB: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nlanding_pad { attP: sep_ref }\n';
  [emptyRef, sepRef, 'rmce { attB: "dna:   " }', 'site_recombination { enzyme: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredRecombinase(text), false, text);
  });

  const next = ['integrase landing', '', '// note', '{', '  enzyme: Bxb1', '  attB: ' + ATTB, '  attP: ' + ATTP, '}'].join('\n');
  assert.equal(core.hasDeclaredRecombinase(next), true);

  const quoted = 'integrase {\n  enzyme: Bxb1\n  attB: "' + ATTB + '"\n  attP: "' + ATTP.slice(0, 10) + '}' + ATTP.slice(10) + '"\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-REC'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RecombinaseCircuit').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RecombinaseCircuit').rule, 48);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/recombinase-circuit-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1016\/S1097-2765\(03\)00444-1/);
  assert.match(file, /10\.1093\/nar\/gkt580/);
  assert.match(file, /10\.1016\/j\.molcel\.2026\.05\.018/);
  assert.match(file, /SynBioRecombinaseCircuit/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /laboratorio húmedo/);
  assert.match(file, /regla 28/);
  assert.match(file, /regla 35/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/recombinase-circuit-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'RecombinaseCircuit');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 48);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 42 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'RecombinaseCircuit'), false);

  const samples = [
    CLEAN,
    'recombinase { enzyme: Bxb1 attB: ' + ATTB + ' attP: ' + ATTP + ' cdn: AT }',
    'integrase { enzyme: Cre lox_left: loxP lox_right: lox511 }',
    'gene: GFP',
    'sequence: "' + ATTB + '"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'RecombinaseCircuit');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'RecombinaseCircuit').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('the five opening block names all execute, and PhiC31 / TP901-1 canonical sites stay clean', () => {
  ['recombinase', 'integrase', 'landing_pad', 'rmce', 'site_recombination'].forEach((kind) => {
    const text = kind + ' {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n}\n';
    assert.equal(core.hasDeclaredRecombinase(text), true, kind);
    assert.equal(codes(text).includes('I-REC'), true, kind);
  });
  const phi = 'integrase {\n  enzyme: PhiC31\n  attB: ' + core.CANON.phic31_attb + '\n  attP: ' + core.CANON.phic31_attp + '\n}\n';
  assert.equal(core.CANON.phic31_attb.length >= 34, true);
  assert.equal(core.CANON.phic31_attp.length >= 39, true);
  assert.equal(codes(phi).includes('I-REC'), true, messages(phi));
  const tp = 'integrase {\n  enzyme: TP901-1\n  attB: ' + core.CANON.tp901_attb + '\n  attP: ' + core.CANON.tp901_attp + '\n}\n';
  assert.equal(core.CANON.tp901_attb.length >= 31, true);
  assert.equal(core.CANON.tp901_attp.length >= 50, true);
  assert.equal(codes(tp).includes('I-REC'), true, messages(tp));
});

test('CDN is read from the canonical core even with flanking bases, and a short site does not invent a CDN mismatch', () => {
  const flanked = 'integrase {\n  enzyme: Bxb1\n  attB: A' + ATTB + '\n  attP: ' + ATTP + '\n}\n';
  assert.equal(codes(flanked).includes('E-REC'), false, messages(flanked));
  assert.equal(codes(flanked).includes('I-REC'), true, messages(flanked));

  const phi = 'integrase {\n  attB: ' + core.CANON.phic31_attb + '\n  attP: ' + core.CANON.phic31_attp + '\n}\n';
  assert.equal(codes(phi).includes('E-REC'), false, messages(phi));
  assert.equal(/TG/.test(messages(phi)) && /no comparten/.test(messages(phi)), false);

  const short = 'integrase {\n  enzyme: Bxb1\n  attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATC\n  attP: ' + ATTP + '\n}\n';
  assert.equal(codes(short).includes('E-REC'), true);
  assert.match(messages(short), /38 pb/);
  assert.equal(/no comparten/.test(messages(short)), false, messages(short));
  assert.equal(/es palindrómico/.test(messages(short)), false, messages(short));
});

test('attB and attP names resolve with the declared enzyme, including qualified prefixes', () => {
  const phi = 'integrase {\n  enzyme: PhiC31\n  attB: attB\n  attP: attP\n}\n';
  const phiDesign = core.parseSource(phi).designs[0];
  assert.equal(phiDesign.sites.attB.dna, core.CANON.phic31_attb);
  assert.equal(phiDesign.sites.attP.dna, core.CANON.phic31_attp);
  assert.equal(codes(phi).includes('I-REC'), true, messages(phi));

  const late = 'integrase {\n  attB: attB\n  attP: attP\n  enzyme: PhiC31\n}\n';
  assert.equal(core.parseSource(late).designs[0].sites.attB.dna, core.CANON.phic31_attb);

  const tp = 'integrase {\n  enzyme: TP901-1\n  attB: attB\n  attP: attP\n}\n';
  const tpDesign = core.parseSource(tp).designs[0];
  assert.equal(tpDesign.sites.attB.length, core.CANON.tp901_attb.length);
  assert.equal(tpDesign.sites.attP.length, 50);
  assert.equal(codes(tp).includes('E-REC'), false, messages(tp));

  const qual = 'integrase {\n  enzyme: PhiC31\n  attB: phic31_attb\n  attP: phic31_attp\n}\n';
  assert.equal(core.parseSource(qual).designs[0].sites.attB.dna, core.CANON.phic31_attb);
  assert.equal(core.parseSource(qual).designs[0].sites.attP.length, 39);
  assert.equal(codes(qual).includes('I-REC'), true, messages(qual));

  const tpQual = 'integrase {\n  enzyme: TP901-1\n  attB: tp901_attb\n  attP: tp901_attp\n}\n';
  assert.equal(core.parseSource(tpQual).designs[0].sites.attP.dna, core.CANON.tp901_attp);
  assert.equal(codes(tpQual).includes('I-REC'), true, messages(tpQual));
});

test('a lone minus polarity is kept, so an antiparallel inversion is not scored as +/+', () => {
  const anti = 'recombinase {\n  enzyme: Bxb1\n  operation: inversion\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  attb_strand: -\n  attp_strand: +\n}\n';
  const design = core.parseSource(anti).designs[0];
  assert.equal(design.strandB, '-');
  assert.equal(design.strandP, '+');
  assert.equal(codes(anti).includes('E-REC'), false, messages(anti));
  assert.equal(codes(anti).includes('I-REC'), true, messages(anti));

  const lone = 'recombinase {\n  enzyme: Bxb1\n  operation: inversion\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  strand: -\n}\n';
  assert.equal(core.parseSource(lone).designs[0].strand, '-');
  assert.match(messages(lone), /-\/-/);
});

test('junction noncoding and non-coding are not treated as coding scars', () => {
  ['noncoding', 'non-coding', 'non_coding', 'no_coding', 'no codificante'].forEach((junction) => {
    const text = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  junction: ' + junction + '\n}\n';
    assert.equal(core.parseSource(text).designs[0].inFrame, false, junction);
    assert.equal(codes(text).includes('E-REC'), false, junction + ' ' + messages(text));
    assert.equal(codes(text).includes('I-REC'), true, junction);
  });
  const coding = 'integrase {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  junction: coding\n}\n';
  assert.equal(codes(coding).includes('E-REC'), true);
});

test('the right lox/FRT site length and the second RMCE CDN pair are checked', () => {
  const right = 'recombinase {\n  enzyme: Cre\n  lox_left: loxP\n  lox_right: ATAACTTCGTATAATGTATGCTATACGAAGTTA\n}\n';
  assert.equal(codes(right).includes('E-REC'), true);
  assert.match(messages(right), /derecho/);
  assert.match(messages(right), /33 pb/);

  const rmce = 'rmce {\n  enzyme: Bxb1\n  attB: ' + ATTB + '\n  attP: ' + ATTP + '\n  attB2: ' + ATTB + '\n  attP2: ' + ATTP + '\n  cdn_b2: GT\n  cdn_p2: GA\n}\n';
  assert.equal(codes(rmce).includes('E-REC'), true);
  assert.match(messages(rmce), /attB2 \(GT\) y attP2 \(GA\)/);
});
