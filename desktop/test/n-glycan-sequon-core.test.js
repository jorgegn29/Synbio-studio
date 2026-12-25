'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/n-glycan-sequon-core.js');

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
  'glycosylation clean {',
  '  host: HEK293',
  '  sequence: "MKTAYIAKQRQISFVKSHFSRQ"',
  '}',
].join('\n');

test('valid N-X-S/T sequons are counted and reported; I-NGLY when there are no warnings', () => {
  const text = 'n_glycan {\n  host: CHO\n  sequence: "MKNATGGGNVSGGG"\n}\n';
  const report = core.evaluateSource(text);
  assert.equal(report.designs.length, 1);
  const scan = core.scanSequons('MKNATGGGNVSGGG');
  assert.equal(scan.valid.length, 2);
  assert.deepEqual(scan.valid.map((hit) => hit.position), [3, 9]);
  assert.equal(scan.pro.length, 0);
  assert.equal(codes(text).includes('I-NGLY'), true);
  assert.match(messages(text), /2 sequones válidos/);
  assert.match(messages(text), /3 \(NAT\)/);
  assert.match(messages(text), /9 \(NVS\)/);
  assert.match(messages(text), /10\.1146\/annurev\.bi\.41\.070172\.003325/);
});

test('N-P-S/T is W-NGLY-PRO and is not counted as a valid sequon', () => {
  const text = 'sequon {\n  host: HEK293\n  sequence: "MKNPTGGGNAST"\n}\n';
  const scan = core.scanSequons('MKNPTGGGNAST');
  assert.equal(scan.pro.length, 1);
  assert.equal(scan.pro[0].motif, 'NPT');
  assert.equal(scan.valid.length, 1);
  assert.equal(scan.valid[0].motif, 'NAS');
  assert.equal(codes(text).includes('W-NGLY-PRO'), true);
  assert.equal(codes(text).includes('I-NGLY'), false);
  assert.match(messages(text), /no se glicosila/);
  assert.match(messages(text), /10\.1042\/bj2090331/);
});

test('dna: and rna: prefixes and clearly nucleotide CDS are translated before scanning', () => {
  const dna = 'nglycosylation {\n  sequence: "dna:ATGAAAAACGCGACCTAA"\n}\n';
  const rna = 'glycosylation {\n  sequence: "rna:AUGAAAAACGCGACCUAA"\n}\n';
  const cds = 'n_glycan {\n  cds: "ATGAAAAACGCGACCTAA"\n}\n';
  [dna, rna, cds].forEach((text) => {
    const report = core.evaluateSource(text);
    assert.equal(report.designs[0].sequence.coding, true, text);
    assert.equal(report.designs[0].sequence.protein.indexOf('NAT') >= 0, true, text);
    assert.equal(codes(text).includes('I-NGLY'), true, messages(text));
  });
  assert.equal(core.translateDna('ATGAAAAACGCGACC').indexOf('NAT') >= 0, true);
});

test('required sequons in E. coli or B. subtilis emit W-NGLY-HOST; eukaryotic hosts and pgl do not', () => {
  const ecoli = 'glycosylation {\n  host: E. coli\n  required: true\n  sequence: "MKNATGGG"\n}\n';
  const subtilis = 'n_glycan {\n  host: Bacillus subtilis\n  glycosylation: required\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(codes(ecoli).includes('W-NGLY-HOST'), true);
  assert.equal(codes(subtilis).includes('W-NGLY-HOST'), true);
  assert.match(messages(ecoli), /procariota/);

  ['HEK293', 'CHO', 'levadura', 'Pichia pastoris', 'planta', 'Arabidopsis'].forEach((host) => {
    const text = 'glycosylation {\n  host: ' + host + '\n  required: true\n  sequence: "MKNATGGG"\n}\n';
    assert.equal(codes(text).includes('W-NGLY-HOST'), false, host);
  });

  const pgl = 'glycosylation {\n  host: E. coli\n  required: true\n  system: pgl\n  sequence: "MKNATGGG"\n}\n';
  const campy = 'sequon {\n  host: E. coli\n  glycosylation: required\n  system: Campylobacter jejuni\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(codes(pgl).includes('W-NGLY-HOST'), false);
  assert.equal(codes(campy).includes('W-NGLY-HOST'), false);

  const silentHost = 'glycosylation {\n  host: E. coli\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(codes(silentHost).includes('W-NGLY-HOST'), false);
});

test('E. coli strain names alone emit W-NGLY-HOST when glycosylation is required', () => {
  const strains = [
    'BL21',
    'BL21(DE3)',
    'BL21(DE3) pLysS',
    'DH5alpha',
    'DH5α',
    'DH5a',
    'Rosetta',
    'MG1655',
    'K-12',
    'TOP10',
    'JM109',
    'HB101',
    'XL1-Blue',
    'DH10B',
    'Origami',
    'SHuffle',
    'HMS174',
    'Tuner',
  ];
  strains.forEach((strain) => {
    assert.equal(core.hostClass(strain), 'prokaryote', strain);
  });

  ['strain', 'host', 'organism', 'chassis'].forEach((key) => {
    const text = 'glycosylation {\n  ' + key + ': BL21\n  required: true\n  sequence: "MKNATGGG"\n}\n';
    assert.equal(codes(text).includes('W-NGLY-HOST'), true, key);
    assert.equal(core.parseSource(text).designs[0].host, 'BL21', key);
  });

  ['DH5alpha', 'Rosetta', 'MG1655'].forEach((strain) => {
    const text = 'n_glycan {\n  strain: ' + strain + '\n  glycosylation: required\n  sequence: "MKNATGGG"\n}\n';
    assert.equal(codes(text).includes('W-NGLY-HOST'), true, strain);
  });

  const hek = 'glycosylation {\n  strain: HEK293\n  required: true\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(core.hostClass('HEK293'), 'mammal');
  assert.equal(codes(hek).includes('W-NGLY-HOST'), false);

  const pgl = 'glycosylation {\n  strain: BL21\n  required: true\n  system: pgl\n  sequence: "MKNATGGG"\n}\n';
  const campy = 'sequon {\n  strain: BL21(DE3)\n  glycosylation: required\n  system: Campylobacter jejuni\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(codes(pgl).includes('W-NGLY-HOST'), false);
  assert.equal(codes(campy).includes('W-NGLY-HOST'), false);
});

test('Spanish host tokens with accents and plurals classify without exact string equality', () => {
  assert.equal(core.hostClass('E. coli'), 'prokaryote');
  assert.equal(core.hostClass('bacterias'), 'prokaryote');
  assert.equal(core.hostClass('procariotas'), 'prokaryote');
  assert.equal(core.hostClass('mamíferos'), 'mammal');
  assert.equal(core.hostClass('levaduras'), 'yeast');
  assert.equal(core.hostClass('plantas'), 'plant');
  assert.equal(core.hostClass('HEK293T'), 'mammal');
  const text = 'glycosylation {\n  host: mamíferos\n  required: true\n  sequence: "MKNATGGG"\n}\n';
  assert.equal(codes(text).includes('W-NGLY-HOST'), false);
});

test('declared expected sites that are not valid sequons emit W-NGLY-MISSING', () => {
  const missingPos = 'glycosylation {\n  sequence: "MKNATGGG"\n  expected_sites: 3, 20\n}\n';
  assert.equal(codes(missingPos).includes('W-NGLY-MISSING'), true);
  assert.match(messages(missingPos), /posición 20/);
  assert.equal(/posición 3/.test(messages(missingPos)), false);

  const missingMotif = 'n_glycan {\n  sequence: "MKNATGGG"\n  sites: NQT\n}\n';
  assert.equal(codes(missingMotif).includes('W-NGLY-MISSING'), true);
  assert.match(messages(missingMotif), /NQT/);

  const present = 'sequon {\n  sequence: "MKNATGGG"\n  sites: 3, NAT\n}\n';
  assert.equal(codes(present).includes('W-NGLY-MISSING'), false);
  assert.equal(codes(present).includes('I-NGLY'), true);
});

test('a valid sequon in a declared tag warns only when extra glycosylation is unwanted; no tag means no W-NGLY-TAG', () => {
  const tagged = [
    'glycosylation {',
    '  sequence: "MKTAYIAKQR"',
    '  tag: "NATGGG"',
    '  tag_pos: n',
    '  glycosylation: none',
    '}',
  ].join('\n');
  assert.equal(codes(tagged).includes('W-NGLY-TAG'), true);
  assert.match(messages(tagged), /etiqueta/);

  const junction = [
    'n_glycan {',
    '  sequence: "ATGGGG"',
    '  tag: "MKN"',
    '  tag_pos: n',
    '  extra: false',
    '}',
  ].join('\n');
  assert.equal(codes(junction).includes('W-NGLY-TAG'), true);
  assert.match(messages(junction), /junta/);

  const wanted = 'glycosylation {\n  sequence: "MKTAYIAKQR"\n  tag: "NATGGG"\n  glycosylation: required\n}\n';
  assert.equal(codes(wanted).includes('W-NGLY-TAG'), false);

  const noTag = 'glycosylation {\n  sequence: "MKNATGGG"\n  glycosylation: none\n}\n';
  assert.equal(codes(noTag).includes('W-NGLY-TAG'), false);
});

test('a valid sequon next to Cys emits heuristic W-NGLY-CYS without claiming 3D structure', () => {
  const text = 'glycosylation {\n  host: CHO\n  sequence: "MKCNATGGG"\n}\n';
  assert.equal(codes(text).includes('W-NGLY-CYS'), true);
  assert.match(messages(text), /heurística/);
  assert.match(messages(text), /no se afirma estructura 3D/);
  const far = 'glycosylation {\n  host: CHO\n  sequence: "MKNATGGGC"\n}\n';
  assert.equal(codes(far).includes('W-NGLY-CYS'), false);
});

test('invalid characters emit W-NGLY-CHARS', () => {
  const text = 'glycosylation {\n  sequence: "MKNAT*GGG"\n}\n';
  assert.equal(codes(text).includes('W-NGLY-CHARS'), true);
  assert.match(messages(text), /\*/);
});

test('generic cds or protein fields, comments, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('cds: "ATGAAAAACGCGACCTAA"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('protein: "MKNATGGG"\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// glycosylation { sequence: "MKNATGGG" }\n').diagnostics, []);
  assert.equal(core.hasDeclaredNGlycan('glycosylation: note\n'), false);

  const hidden = '// glycosylation { sequence: "MKNATGGG" }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', 'cds: "MKNATGGG"\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NGlycanSequon'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'NGlycanSequon').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NGlycanSequon'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'NGlycanSequon'), []);
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 43-45', () => {
  const named = [
    'sequence ecto = "MKNATGGG"',
    'glycosylation rec {',
    '  sequence: ecto',
    '  host: HEK293',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredNGlycan(named), true);
  assert.equal(core.evaluateSource(named).designs[0].sequence.protein, 'MKNATGGG');

  const emptyRef = 'sequence empty_ref = "   "\nglycosylation { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nn_glycan { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'sequon { sequence: "protein:   " }', 'glycosylation { sequence: "dna:   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredNGlycan(text), false, text);
  });

  const next = ['glycosylation ecto', '', '// note', '{', '  host: E. coli', '  sequence: "MKAAAAAA"', '}'].join('\n');
  assert.equal(core.hasDeclaredNGlycan(next), true);
  assert.equal(core.parseSource(next).designs[0].host, 'E. coli');

  const quoted = 'glycosylation {\n  sequence: "MK}NATGGG"\n  host: CHO\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].sequence.raw.includes('}'), true);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-NGLY'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'NGlycanSequon').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'NGlycanSequon').rule, 46);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/n-glycan-sequon-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1146\/annurev\.bi\.41\.070172\.003325/);
  assert.match(file, /10\.1042\/bj2090331/);
  assert.match(file, /10\.1146\/annurev\.biochem\.73\.011303\.073752/);
  assert.match(file, /SynBioNGlycanSequon/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /O-glicosilación queda fuera de alcance/);
  assert.match(file, /regla 36 SignalPeptide/);
  assert.match(file, /regla 45\s+TranscriptFidelity/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/n-glycan-sequon-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'NGlycanSequon');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 46);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 41 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'NGlycanSequon'), false);

  const samples = [
    CLEAN,
    'glycosylation { sequence: "MKNPTGGG" }',
    'n_glycan { host: E. coli required: true sequence: "MKNATGGG" }',
    'glycosylation { strain: BL21 required: true sequence: "MKNATGGG" }',
    'gene: GFP',
    'cds: "ATGAAAAACGCGACCTAA"',
    'protein: "MKNATGGG"',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'NGlycanSequon');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'NGlycanSequon').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('a declared linker sequon warns when extra glycosylation is unwanted', () => {
  const text = [
    'glycosylation {',
    '  sequence: "MKTAYIAKQR"',
    '  linker: "GGNATGG"',
    '  glycosylation: avoid',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-NGLY-TAG'), true);
  assert.match(messages(text), /enlazador/);
  const quiet = 'glycosylation {\n  sequence: "MKTAYIAKQR"\n  linker: "GGGGS"\n  glycosylation: avoid\n}\n';
  assert.equal(codes(quiet).includes('W-NGLY-TAG'), false);
});

test('the four opening block names all execute, and a same-line generic protein stays silent', () => {
  ['glycosylation', 'n_glycan', 'sequon', 'nglycosylation'].forEach((kind) => {
    const text = kind + ' {\n  sequence: "MKAAAAAA"\n}\n';
    assert.equal(core.hasDeclaredNGlycan(text), true, kind);
    assert.equal(codes(text).includes('I-NGLY'), true, kind);
  });
  assert.equal(core.hasDeclaredNGlycan('protein recombinant { sequence: "MKNATGGG" }\n'), false);
  assert.deepEqual(core.evaluateSource('protein: "MKNATGGG"\nhost: HEK293\n').diagnostics, []);
});

test('host: E. coli is not truncated and a missing sequence stays deterministic', () => {
  const text = 'glycosylation {\n  host: E. coli\n  sequence: "MKAAAAAA"\n}\n';
  assert.equal(core.parseSource(text).designs[0].host, 'E. coli');
  const missing = 'glycosylation {\n  host: HEK293\n}\n';
  const first = core.evaluateSource(missing);
  const second = core.evaluateSource(missing);
  assert.deepEqual(first.diagnostics, second.diagnostics);
  assert.equal(first.designs.length, 1);
  assert.equal(codes(missing).includes('I-NGLY'), true);
});
