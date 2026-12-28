'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/genetic-code-expansion-core.js');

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

const CDS = 'ATGAAATAGGCCTAA';

const CLEAN = [
  'genetic_code_expansion amber {',
  '  cds: "' + CDS + '"',
  '  reassigned_codon: TAG',
  '  ncaa: pAzF',
  '  orthogonal_pair: "Mj-TyrRS/tRNA"',
  '  host: E_coli',
  '  rf1_deleted: true',
  '}',
].join('\n');

test('a declared amber suppression design reports I-GCE', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-GCE'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).some((code) => code.indexOf('E-GCE') === 0 || code.indexOf('W-GCE') === 0), false, messages(CLEAN));
  assert.match(messages(CLEAN), /Wang/);
  assert.match(messages(CLEAN), /sin red/);
  assert.equal(messages(CLEAN).includes('Sin red'), false);
  assert.match(messages(CLEAN), /no genera secuencias/);
  assert.match(messages(CLEAN), /no diseña pares/);
  assert.match(messages(CLEAN), /laboratorio húmedo/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('empty, commented, alias and general designs stay silent, including examples and parts.json', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('genetic_code_expansion { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredGeneticCodeExpansion('genetic_code_expansion { }\n'), false);
  assert.deepEqual(core.evaluateSource('amber_suppression { }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('ncaa_incorporation { note: later }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// genetic_code_expansion amber { cds: "' + CDS + '" reassigned_codon: TAG }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* amber_suppression { reassigned_codon: TAG ncaa: pAzF } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredGeneticCodeExpansion('gce { cds: "' + CDS + '" reassigned_codon: TAG }\n'), false);
  assert.equal(core.hasDeclaredGeneticCodeExpansion('ncaa { ncaa: pAzF }\n'), false);
  assert.deepEqual(core.evaluateSource('gce { cds: "' + CDS + '" reassigned_codon: TAG }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('ncaa { ncaa: pAzF host: E_coli }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\nc ds: "' + CDS + '"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('circuit Quiet {\n  gene: GFP\n  organism: E_coli\n}\n').diagnostics, []);

  const hidden = '/* genetic_code_expansion { cds: "' + CDS + '" reassigned_codon: TAG } */\n';
  [hidden, 'gene: GFP\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'GeneticCodeExpansion'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'GeneticCodeExpansion').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 6);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'GeneticCodeExpansion'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'GeneticCodeExpansion'), []);
});

test('amber_suppression and ncaa_incorporation open the rule; brace may sit on the next line', () => {
  const amber = [
    'amber_suppression site {',
    '  cds: "' + CDS + '"',
    '  reassigned_codon: uag',
    '  ncaa: pAzF',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredGeneticCodeExpansion(amber), true);
  assert.equal(codes(amber).includes('I-GCE'), true, messages(amber));

  const ncaa = [
    'ncaa_incorporation',
    '{',
    '  cds: "' + CDS + '"',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  host: E_coli',
    '  rf1_deleted: yes',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredGeneticCodeExpansion(ncaa), true);
  assert.equal(codes(ncaa).includes('E-GCE-CODON'), false, messages(ncaa));
});

test('T/U and case are equivalent; a stop codon is valid; a sense codon warns', () => {
  ['TAG', 'tag', 'UAG', 'uag', 'Uag'].forEach((codon) => {
    const text = CLEAN.replace('reassigned_codon: TAG', 'reassigned_codon: ' + codon);
    assert.equal(codes(text).includes('E-GCE-CODON'), false, codon + ' ' + messages(text));
    assert.equal(codes(text).includes('W-GCE-SENSE'), false, codon + ' ' + messages(text));
  });

  const ochre = CLEAN.replace('reassigned_codon: TAG', 'reassigned_codon: TAA').replace(CDS, 'ATGAAATAAGCCTAA');
  assert.equal(codes(ochre).includes('E-GCE-CODON'), false, messages(ochre));

  const sense = CLEAN.replace('reassigned_codon: TAG', 'reassigned_codon: AGT').replace(CDS, 'ATGAAAAGTGCCTAA');
  assert.equal(codes(sense).includes('W-GCE-SENSE'), true, messages(sense));
  assert.equal(codes(sense).includes('E-GCE-CODON'), false, messages(sense));
  assert.match(messages(sense), /huésped recodificado/);
});

test('invalid codon length or letters are E-GCE-CODON', () => {
  ['TA', 'TAGGA', 'TAX', 'N'].forEach((codon) => {
    if (!codon) return;
    const text = CLEAN.replace('reassigned_codon: TAG', 'reassigned_codon: ' + codon);
    assert.equal(codes(text).includes('E-GCE-CODON'), true, codon + ' ' + messages(text));
    assert.equal(codes(text).includes('I-GCE'), false, codon + ' ' + messages(text));
  });
});

test('zero in-frame sites warn; the terminal stop is not counted as a site', () => {
  const none = CLEAN.replace(CDS, 'ATGAAAGCCTAA');
  assert.equal(codes(none).includes('W-GCE-SITE'), true, messages(none));
  assert.match(messages(none), /0 sitios/);

  const terminalOnly = CLEAN.replace(CDS, 'ATGAAAGCCTAG').replace('}', '  terminal_stop: TAG\n}');
  assert.equal(codes(terminalOnly).includes('W-GCE-SITE'), true, messages(terminalOnly));
  assert.equal(codes(terminalOnly).includes('E-GCE-STOP'), true, messages(terminalOnly));
});

test('a terminal stop that matches the reassigned codon is E-GCE-STOP and suggests another stop', () => {
  const clash = CLEAN.replace(CDS, 'ATGAAATAGGCCTAG');
  assert.equal(codes(clash).includes('E-GCE-STOP'), true, messages(clash));
  assert.match(messages(clash), /otro stop|TAA|TGA/);
  assert.match(messages(clash), /extensión C-terminal|traspaso/);

  const declared = CLEAN.replace('}', '  terminal_stop: UAG\n}');
  assert.equal(codes(declared).includes('E-GCE-STOP'), true, messages(declared));
});

test('a CDS without a terminal stop and without terminal_stop warns', () => {
  const open = CLEAN.replace(CDS, 'ATGAAATAGGCC');
  assert.equal(codes(open).includes('W-GCE-TERM'), true, messages(open));
});

test('bacterial release-factor notes: UAA and UGA warn; UAG without rf1_deleted is info', () => {
  const ochre = [
    'genetic_code_expansion ochre {',
    '  cds: "ATGAAATAAGCCTGA"',
    '  reassigned_codon: TAA',
    '  ncaa: pAzF',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(ochre).includes('W-GCE-RF'), true, messages(ochre));
  assert.match(messages(ochre), /RF1/);
  assert.match(messages(ochre), /RF2/);
  assert.equal(codes(ochre).includes('E-GCE-RF'), false, messages(ochre));

  const umber = [
    'genetic_code_expansion umber {',
    '  cds: "ATGAAATGAGCCTAA"',
    '  reassigned_codon: TGA',
    '  ncaa: pAzF',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(umber).includes('W-GCE-RF'), true, messages(umber));
  assert.match(messages(umber), /RF2/);
  assert.match(messages(umber), /Trp|Sec/);

  const amberRf1 = CLEAN.replace('  rf1_deleted: true\n', '');
  assert.equal(codes(amberRf1).includes('I-GCE-RF1'), true, messages(amberRf1));
  assert.equal(codes(amberRf1).includes('W-GCE-RF'), false, messages(amberRf1));
  assert.match(messages(amberRf1), /RF1/);
  assert.match(messages(amberRf1), /práctica habitual|practica habitual/);
});

test('eukaryotic hosts do not get RF1/RF2 logic', () => {
  const yeast = CLEAN.replace('host: E_coli', 'host: S_cerevisiae').replace('  rf1_deleted: true\n', '').replace('Mj-TyrRS/tRNA', 'E.coli-TyrRS/tRNA');
  assert.equal(codes(yeast).includes('W-GCE-RF'), false, messages(yeast));
  assert.equal(codes(yeast).includes('I-GCE-RF1'), false, messages(yeast));
  assert.equal(codes(yeast).includes('I-GCE-ERF'), true, messages(yeast));
  assert.match(messages(yeast), /eRF1/);
});

test('known pair-host mismatches are E-GCE-HOST; unknown pair or host is info', () => {
  const mjYeast = CLEAN.replace('host: E_coli', 'host: HEK293').replace('  rf1_deleted: true\n', '');
  assert.equal(codes(mjYeast).includes('E-GCE-HOST'), true, messages(mjYeast));
  assert.match(messages(mjYeast), /Methanocaldococcus|Mj/);

  const ecoliOnEcoli = CLEAN.replace('Mj-TyrRS/tRNA', 'E.coli-TyrRS/tRNA');
  assert.equal(codes(ecoliOnEcoli).includes('E-GCE-HOST'), true, messages(ecoliOnEcoli));

  const pylOk = CLEAN.replace('Mj-TyrRS/tRNA', 'PylRS/tRNA-Pyl');
  assert.equal(codes(pylOk).includes('E-GCE-HOST'), false, messages(pylOk));

  const pylYeast = CLEAN.replace('Mj-TyrRS/tRNA', 'Methanosarcina-PylRS/tRNA').replace('host: E_coli', 'host: HEK293').replace('  rf1_deleted: true\n', '');
  assert.equal(codes(pylYeast).includes('E-GCE-HOST'), false, messages(pylYeast));

  const unknownPair = CLEAN.replace('Mj-TyrRS/tRNA', 'CustomPairXYZ');
  assert.equal(codes(unknownPair).includes('I-GCE-PAIR'), true, messages(unknownPair));
  assert.equal(codes(unknownPair).includes('E-GCE-HOST'), false, messages(unknownPair));
  assert.match(messages(unknownPair), /no se evalúa|no se evalua/);

  const unknownHost = CLEAN.replace('host: E_coli', 'host: MysteryOrganism');
  assert.equal(codes(unknownHost).includes('I-GCE-PAIR'), true, messages(unknownHost));
  assert.equal(codes(unknownHost).includes('E-GCE-HOST'), false, messages(unknownHost));
});

test('pair names match tokens, not substrings', () => {
  const decoy = CLEAN.replace('Mj-TyrRS/tRNA', 'protocolMjTyrRSnote');
  assert.equal(codes(decoy).includes('E-GCE-HOST'), false, messages(decoy));
  assert.equal(codes(decoy).includes('I-GCE-PAIR'), true, messages(decoy));

  const coliDecoy = [
    'genetic_code_expansion ochre {',
    '  cds: "ATGAAATAAGCCTGA"',
    '  reassigned_codon: TAA',
    '  ncaa: pAzF',
    '  host: protocol_coli_note',
    '}',
  ].join('\n');
  assert.equal(codes(coliDecoy).includes('W-GCE-RF'), false, messages(coliDecoy));
});

test('only aars or only trna warns; mixed known pairs error', () => {
  const onlyAars = [
    'genetic_code_expansion half {',
    '  cds: "' + CDS + '"',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  aars: MjTyrRS',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(codes(onlyAars).includes('W-GCE-PAIR'), true, messages(onlyAars));

  const mixed = [
    'genetic_code_expansion mix {',
    '  cds: "' + CDS + '"',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  aars: MjTyrRS',
    '  trna: tRNA-Pyl',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(codes(mixed).includes('E-GCE-PAIR'), true, messages(mixed));
});

test('two ncaa on the same codon error; distinct codons are valid with an orthogonality note', () => {
  const clash = [
    'genetic_code_expansion two {',
    '  cds: "' + CDS + '"',
    '  assignments: "TAG:pAzF, UAG:BocK"',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(codes(clash).includes('E-GCE-NCAA'), true, messages(clash));

  const both = [
    'genetic_code_expansion two {',
    '  cds: "ATGAAATAATAGTGA"',
    '  assignment: TAG:pAzF',
    '  assignment: TAA:BocK',
    '  terminal_stop: TGA',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(codes(both).includes('E-GCE-NCAA'), false, messages(both));
  assert.equal(codes(both).includes('I-GCE-MULTI'), true, messages(both));
  assert.match(messages(both), /ortogonal/);
});

test('quadruplet sites must be 4 nt, in frame, non-overlapping, and keep CDS length consistent', () => {
  const ok = [
    'genetic_code_expansion quad {',
    '  cds: "ATGAGGATAA"',
    '  reassigned_codon: AGGA',
    '  quadruplet_sites: 4',
    '  ncaa: pAzF',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(ok).includes('E-GCE-QUAD'), false, messages(ok));
  assert.equal(codes(ok).includes('I-GCE-QUAD'), true, messages(ok));
  assert.match(messages(ok), /ribosoma ortogonal/);

  const short = ok.replace('reassigned_codon: AGGA', 'reassigned_codon: AGG');
  assert.equal(codes(short).includes('E-GCE-QUAD'), true, messages(short));

  const frame = ok.replace('quadruplet_sites: 4', 'quadruplet_sites: 5');
  assert.equal(codes(frame).includes('E-GCE-QUAD'), true, messages(frame));

  const overlap = [
    'genetic_code_expansion quad {',
    '  cds: "ATGAGGAAGGCTAA"',
    '  reassigned_codon: AGGA',
    '  quadruplet_sites: "4, 6"',
    '  host: E_coli',
    '}',
  ].join('\n');
  assert.equal(codes(overlap).includes('E-GCE-QUAD'), true, messages(overlap));

  const length = ok.replace('ATGAGGATAA', 'ATGAGGATAAA');
  assert.equal(codes(length).includes('E-GCE-LEN'), true, messages(length));
});

test('NMD note fires only in eukaryotes with exon_junctions and an internal reassigned stop >50 nt upstream', () => {
  const cds = 'ATG' + 'AAA'.repeat(30) + 'TAG' + 'GCC'.repeat(20) + 'TAA';
  const yeast = [
    'genetic_code_expansion nmd {',
    '  cds: "' + cds + '"',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  orthogonal_pair: "E.coli-TyrRS/tRNA"',
    '  host: HEK293',
    '  exon_junctions: 150',
    '}',
  ].join('\n');
  assert.equal(codes(yeast).includes('I-GCE-NMD'), true, messages(yeast));

  const near = yeast.replace('exon_junctions: 150', 'exon_junctions: 120');
  assert.equal(codes(near).includes('I-GCE-NMD'), false, messages(near));

  const bacteria = yeast.replace('host: HEK293', 'host: E_coli').replace('E.coli-TyrRS/tRNA', 'Mj-TyrRS/tRNA');
  assert.equal(codes(bacteria).includes('I-GCE-NMD'), false, messages(bacteria));
});

test('invalid letters and incoherent CDS length are errors; invalid numbers warn and are not rewritten', () => {
  const chars = CLEAN.replace(CDS, 'ATGAAATAGGCCTAX');
  assert.equal(codes(chars).includes('E-GCE-CHARS'), true, messages(chars));

  const len = CLEAN.replace(CDS, 'ATGAAATAGGCCT');
  assert.equal(codes(len).includes('E-GCE-LEN'), true, messages(len));

  ['-1', '4.5', '0', '999'].forEach((raw) => {
    const text = [
      'genetic_code_expansion quad {',
      '  cds: "ATGAGGATAA"',
      '  reassigned_codon: AGGA',
      '  quadruplet_sites: ' + raw,
      '  host: E_coli',
      '}',
    ].join('\n');
    assert.equal(codes(text).includes('W-GCE-NUM'), true, raw + ' ' + messages(text));
    assert.match(messages(text), new RegExp(raw.replace('.', '\\.')));
  });
});

test('catalog references, quoted values and parsing edge cases follow the riboswitch gate', () => {
  const named = [
    'sequence reporter = "' + CDS + '"',
    'genetic_code_expansion amber {',
    '  cds: reporter',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredGeneticCodeExpansion(named), true);
  assert.equal(codes(named).includes('I-GCE'), true, messages(named));

  const emptyRef = 'sequence empty_ref = "   "\ngenetic_code_expansion { cds: empty_ref }\n';
  assert.equal(core.hasDeclaredGeneticCodeExpansion(emptyRef), false);

  const quotedBrace = 'genetic_code_expansion amber { cds: "ATGAAA}TAGTAA" reassigned_codon: TAG ncaa: pAzF host: E_coli rf1_deleted: true }';
  assert.equal(core.evaluateSource(quotedBrace).designs.length, 1);
});

test('coverage stays aligned with the engine and other stop rules do not change on unrelated designs', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-GCE'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'GeneticCodeExpansion').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'GeneticCodeExpansion').rule, 53);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/genetic-code-expansion-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /Wang/);
  assert.match(file, /SynBioGeneticCodeExpansion/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /no genera secuencias/);
  assert.match(file, /laboratorio húmedo/);
  assert.equal(file.includes('Humanidad'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const prevAt = html.indexOf('panels/riboswitch-audit-core.js');
  const coreAt = html.indexOf('panels/genetic-code-expansion-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > prevAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'GeneticCodeExpansion');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 53);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 47 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'GeneticCodeExpansion'), false);

  const samples = [
    CLEAN,
    'genetic_code_expansion { cds: "' + CDS + '" }',
    'gce { cds: "' + CDS + '" reassigned_codon: TAG }',
    'ncaa { ncaa: pAzF }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'GeneticCodeExpansion');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'GeneticCodeExpansion').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });

  const fusion = 'fusion f {\n  domain: "ATGAAATAGGCCTAA"\n}\n';
  const before = diag.runDiagnostics(fusion).filter((item) => item.source === 'FusionFrame').map((item) => item.code);
  assert.equal(diag.runDiagnostics(fusion).some((item) => item.source === 'GeneticCodeExpansion'), false);
  assert.deepEqual(diag.runDiagnostics(fusion).filter((item) => item.source === 'FusionFrame').map((item) => item.code), before);

  const mrna = 'mrna m { sequence: "GGGAAAUGGCUAAAUAGUAA" promoter: T7 }\n';
  assert.equal(diag.runDiagnostics(mrna).some((item) => item.source === 'GeneticCodeExpansion'), false);
});

test('E-GCE-STOP fires only when the last in-frame codon is a matching stop, or terminal_stop matches', () => {
  const senseEnd = 'genetic_code_expansion x { cds: "ATGAAAGCCTAGGGG" reassigned_codon: GGG host: E_coli }';
  assert.equal(codes(senseEnd).includes('E-GCE-STOP'), false, messages(senseEnd));
  assert.equal(codes(senseEnd).includes('W-GCE-TERM'), true, messages(senseEnd));
  assert.equal(codes(senseEnd).includes('W-GCE-SITE'), false, messages(senseEnd));

  const quadEnd = 'genetic_code_expansion x { cds: "ATGAAAGCCTAAAGGA" reassigned_codon: AGGA quadruplet_sites: 13 host: E_coli }';
  assert.equal(codes(quadEnd).includes('E-GCE-STOP'), false, messages(quadEnd));
  assert.equal(codes(quadEnd).includes('W-GCE-TERM'), true, messages(quadEnd));

  const realStop = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAG" reassigned_codon: TAG host: E_coli rf1_deleted: true }';
  assert.equal(codes(realStop).includes('E-GCE-STOP'), true, messages(realStop));

  const declared = CLEAN.replace('}', '  terminal_stop: UAG\n}');
  assert.equal(codes(declared).includes('E-GCE-STOP'), true, messages(declared));
});

test('E-GCE-HOST for E.coli-TyrRS is limited to E. coli; other bacteria get a note, not that error', () => {
  const subtilis = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG rf1_deleted: true orthogonal_pair: "E.coli-TyrRS/tRNA" host: "Bacillus subtilis" }';
  assert.equal(codes(subtilis).includes('E-GCE-HOST'), false, messages(subtilis));
  assert.equal(codes(subtilis).some((code) => code === 'W-GCE-HOST' || code === 'I-GCE-HOST' || code === 'I-GCE-PAIR'), true, messages(subtilis));
  assert.match(messages(subtilis), /E\. coli|otra bacteria|no se evalúa|no se documenta/);

  const ecoli = CLEAN.replace('Mj-TyrRS/tRNA', 'E.coli-TyrRS/tRNA');
  assert.equal(codes(ecoli).includes('E-GCE-HOST'), true, messages(ecoli));

  ['Mj-TyrRS/tRNA', 'PylRS/tRNA-Pyl'].forEach((pair) => {
    const text = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG rf1_deleted: true orthogonal_pair: "' + pair + '" host: "Bacillus subtilis" }';
    assert.equal(codes(text).includes('E-GCE-HOST'), false, pair + ' ' + messages(text));
    assert.equal(codes(text).includes('I-GCE'), false, pair + ' ' + messages(text));
    assert.equal(codes(text).some((code) => code === 'W-GCE-HOST' || code === 'I-GCE-HOST' || code === 'I-GCE-PAIR'), true, pair + ' ' + messages(text));
  });
});

test('a contradictory pair, case-folded ncaa names, missing catalog refs, scerevisiae, and duplicate quadruplet errors', () => {
  const mixed = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG rf1_deleted: true orthogonal_pair: "Mj PylRS" host: E_coli }';
  assert.equal(codes(mixed).includes('W-GCE-PAIR'), true, messages(mixed));
  assert.equal(codes(mixed).includes('I-GCE'), false, messages(mixed));

  const sameNcaa = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAA" assignments: "TAG:pAzF, TAG:pazf" host: E_coli rf1_deleted: true }';
  assert.equal(codes(sameNcaa).includes('E-GCE-NCAA'), false, messages(sameNcaa));

  const missing = 'genetic_code_expansion x { cds: missing reassigned_codon: TAG host: E_coli }';
  assert.equal(codes(missing).includes('E-GCE-CHARS'), false, messages(missing));
  assert.match(messages(missing), /no existe/);

  const yeast = 'genetic_code_expansion x { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG orthogonal_pair: "E.coli-TyrRS/tRNA" host: scerevisiae }';
  assert.equal(codes(yeast).includes('I-GCE-PAIR'), false, messages(yeast));
  assert.equal(codes(yeast).includes('E-GCE-HOST'), false, messages(yeast));
  assert.equal(codes(yeast).includes('I-GCE-ERF'), true, messages(yeast));

  const dup = 'genetic_code_expansion quad { cds: "ATGAGGATAA" quadruplet_codon: AGG quadruplet_sites: 4 host: E_coli }';
  assert.equal(codes(dup).filter((code) => code === 'E-GCE-QUAD').length, 1, messages(dup));
});

test('documentation includes a syntax example that the audit accepts as written', () => {
  const readme = fs.readFileSync(path.join(__dirname, '../../README.md'), 'utf8');
  const changelog = fs.readFileSync(path.join(__dirname, '../../CHANGELOG.md'), 'utf8');
  const desktop = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8');
  const example = [
    'genetic_code_expansion amber {',
    '  cds: "ATGAAATAGGCCTAA"',
    '  reassigned_codon: TAG',
    '  ncaa: pAzF',
    '  orthogonal_pair: "Mj-TyrRS/tRNA"',
    '  host: E_coli',
    '  rf1_deleted: true',
    '}',
  ].join('\n');
  [readme, changelog, desktop].forEach((doc) => {
    assert.equal(doc.includes('cds: "ATGAAATAGGCCTAA"'), true);
    assert.equal(doc.includes('orthogonal_pair: "Mj-TyrRS/tRNA"'), true);
  });
  assert.equal(codes(example).includes('I-GCE'), true, messages(example));
  assert.equal(codes(example).some((code) => code.indexOf('E-GCE') === 0 || code.indexOf('W-GCE') === 0), false, messages(example));
});
