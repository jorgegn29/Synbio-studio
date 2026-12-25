'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/n-degron-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

const CLEAN = [
  'cleavage {',
  '  protease: TEV',
  '  site: ENLYFQ',
  '  cargo: "GSSHHHHHH"',
  '  spacer: GGGGS',
  '  host: E. coli',
  '  buffer: "50 mM Tris, 1 mM DTT"',
  '}',
].join('\n');

test('clean TEV design reports I-NDEG and cites the primary papers', () => {
  const report = core.evaluateSource(CLEAN);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-NDEG']);
  assert.match(report.diagnostics[0].message, /10\.1126\/science\.1962196/);
  assert.match(report.diagnostics[0].message, /10\.1016\/S0006-291X\(02\)00574-0/);
  assert.match(report.diagnostics[0].message, /10\.1023\/B:JSFG\.0000029237\.70316\.52/);
  assert.match(report.diagnostics[0].message, /10\.1002\/pro\.666/);
  assert.match(report.diagnostics[0].message, /10\.1073\/pnas\.1816596116/);
  assert.match(report.diagnostics[0].message, /3D/);
  assert.equal(core.proteaseOf('TEV').id, 'TEV');
  assert.equal(core.proteaseOf('HRV 3C').id, 'HRV 3C');
  assert.equal(core.proteaseOf('PreScission').id, 'HRV 3C');
  assert.equal(core.proteaseOf('Ulp1').id, 'SUMO');
  assert.equal(core.proteaseOf('Trombina').id, 'Thrombin');
  assert.equal(core.proteaseOf('Enteroquinasa').id, 'Enterokinase');
});

test('unknown protease fires W-NDEG-UNKNOWN and known aliases stay quiet', () => {
  assert.equal(codes('cleavage {\n  protease: SuperCut\n  cargo: "GSSHHHHHH"\n}\n').includes('W-NDEG-UNKNOWN'), true);
  assert.equal(codes('protease {\n  enzyme: FakeProteaseX\n  cargo: "GAAA"\n}\n').includes('W-NDEG-UNKNOWN'), true);
  assert.equal(codes(CLEAN).includes('W-NDEG-UNKNOWN'), false);
  assert.equal(codes('tag_removal {\n  protease: WELQut\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-UNKNOWN'), false);
  const hit = core.evaluateSource('ndegron {\n  protease: MysteryCut\n  cargo: "GAAA"\n}\n');
  assert.match(hit.diagnostics.find((item) => item.code === 'W-NDEG-UNKNOWN').message, /tabla local fija/);
});

test('cryptic internal protease motifs fire W-NDEG-INTERNAL', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSENLYFQGAAA"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes('cleavage {\n  protease: HRV 3C\n  cargo: "GPLEVLFQGPGSS"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes('cleavage {\n  protease: Thrombin\n  cargo: "GSLVPRGSAAA"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes('cleavage {\n  protease: Factor Xa\n  cargo: "GSIEGR AAA"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes('cleavage {\n  protease: Enterokinase\n  cargo: "GSDDDDKAAA"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes('cleavage {\n  protease: WELQut\n  cargo: "GSWELQAAA"\n  spacer: GGGGS\n}\n').includes('W-NDEG-INTERNAL'), true);
  assert.equal(codes(CLEAN).includes('W-NDEG-INTERNAL'), false);
});

test('SUMO does not treat GG as a cryptic internal site', () => {
  const text = 'cleavage {\n  protease: SUMO\n  cargo: "GSSGGHHHHHH"\n  spacer: GGGGS\n  host: E. coli\n}\n';
  assert.equal(codes(text).includes('W-NDEG-INTERNAL'), false);
  assert.equal(codes(text).includes('I-NDEG'), true);
  assert.equal(core.proteaseOf('Ulp1').skipInternalGG, true);
  assert.deepEqual(core.proteaseOf('SUMO').motifs, []);
});

test('incompatible or slow P1 residues fire W-NDEG-P1P', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "PSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  p1_prime: V\n  cargo: "VSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "KSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: HRV 3C\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: HRV 3C\n  cargo: "APSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: SUMO\n  cargo: "PSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: Thrombin\n  cargo: "PSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: Factor Xa\n  cargo: "RSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: Enterokinase\n  cargo: "PSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes('cleavage {\n  protease: WELQut\n  cargo: "PSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), true);
  assert.equal(codes(CLEAN).includes('W-NDEG-P1P'), false);
  assert.equal(codes('cleavage {\n  protease: HRV 3C\n  cargo: "GPSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-P1P'), false);
});

test('bacterial N-degron flags F/L/W/Y and R/K, including default host and BL21 qualifiers', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "FSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "LSSHHHHHH"\n  spacer: GGGGS\n  host: E. coli BL21(DE3) pLysS\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "WSSHHHHHH"\n  spacer: GGGGS\n  host: bacterias\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "YSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "RSSHHHHHH"\n  spacer: GGGGS\n  host: "E. coli BL21(DE3) pLysS"\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "KSSHHHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes(CLEAN).includes('W-NDEG-UNSTABLE'), false);
  assert.equal(core.hostClass('E. coli BL21(DE3) pLysS').bacterial, true);
  assert.equal(core.hostClass('').bacterial, true);
  const hit = core.evaluateSource('cleavage {\n  protease: TEV\n  cargo: "FSSHHHHHH"\n  spacer: GGGGS\n}\n');
  assert.match(hit.diagnostics.find((item) => item.code === 'W-NDEG-UNSTABLE').message, /Tobias/);
});

test('eukaryotic N-degron uses Arg/N-degron residues for HEK293T, mammals, yeast and plants', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "RSSHHHHHH"\n  spacer: GGGGS\n  host: HEK293T\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "HSSHHHHHH"\n  spacer: GGGGS\n  host: mamíferos\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "ISSHHHHHH"\n  spacer: GGGGS\n  host: levaduras\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "DSSHHHHHH"\n  spacer: GGGGS\n  host: CHO\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "NSSHHHHHH"\n  spacer: GGGGS\n  host: Pichia\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "CSSHHHHHH"\n  spacer: GGGGS\n  host: plantas\n}\n').includes('W-NDEG-UNSTABLE'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  host: HEK293T\n}\n').includes('W-NDEG-UNSTABLE'), false);
  assert.equal(core.hostClass('HEK293T').eukaryote, true);
  assert.equal(core.hostClass('mamíferos').kind, 'mammal');
  assert.equal(core.hostClass('mamiferos').kind, 'mammal');
  assert.equal(core.hostClass('levaduras').kind, 'yeast');
  assert.equal(core.hostClass('plantas').kind, 'plant');
  assert.equal(core.hostClass('CHO').kind, 'mammal');
  assert.equal(core.hostClass('Pichia').kind, 'yeast');
  const hit = core.evaluateSource('cleavage {\n  protease: TEV\n  cargo: "RSSHHHHHH"\n  spacer: GGGGS\n  host: HEK293T\n}\n');
  assert.match(hit.diagnostics.find((item) => item.code === 'W-NDEG-UNSTABLE').message, /Varshavsky A\. 2019/);
});

test('cysteine proteases with oxidizing buffer or disulfides fire W-NDEG-BUFFER unless compatibility is noted', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  redox: oxidizing\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: HRV 3C\n  cargo: "GPSSHHHHHH"\n  spacer: GGGGS\n  buffer: oxidante\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: SUMO\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  disulfides: true\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  bonds: 2\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  bonds: 2\n  note: compatible with DTT\n}\n').includes('W-NDEG-BUFFER'), false);
  assert.equal(codes(CLEAN).includes('W-NDEG-BUFFER'), false);
});

test('calcium proteases with EDTA or EGTA fire W-NDEG-BUFFER', () => {
  assert.equal(codes('cleavage {\n  protease: Factor Xa\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  buffer: "50 mM Tris, 1 mM EDTA"\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: Enterokinase\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  additives: EGTA\n}\n').includes('W-NDEG-BUFFER'), true);
  assert.equal(codes('cleavage {\n  protease: Factor Xa\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  buffer: "50 mM Tris, 2 mM CaCl2"\n}\n').includes('W-NDEG-BUFFER'), false);
  assert.equal(codes('cleavage {\n  protease: Thrombin\n  cargo: "GSSHHHHHH"\n  spacer: GGGGS\n  buffer: "50 mM Tris, 1 mM EDTA"\n}\n').includes('W-NDEG-BUFFER'), false);
});

test('short spacers fire W-NDEG-SPACER and three residues stay quiet', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GG\n}\n').includes('W-NDEG-SPACER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  linker: G\n}\n').includes('W-NDEG-SPACER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: 0\n}\n').includes('W-NDEG-SPACER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: 2\n}\n').includes('W-NDEG-SPACER'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHHHHHH"\n  spacer: GGG\n}\n').includes('W-NDEG-SPACER'), false);
  assert.equal(codes(CLEAN).includes('W-NDEG-SPACER'), false);
});

test('invalid characters warn, and dna:/rna: prefixes are translated before scoring', () => {
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "GSSHJHHHH"\n  spacer: GGGGS\n}\n').includes('W-NDEG-CHARS'), true);
  assert.equal(codes('cleavage {\n  protease: TEV\n  cargo: "dna:GGN"\n  spacer: GGGGS\n}\n').includes('W-NDEG-CHARS'), true);
  const dna = core.evaluateSource('cleavage {\n  protease: TEV\n  sequence: "dna:ATGAAA"\n  spacer: GGGGS\n}\n');
  assert.equal(dna.designs[0].sequence.coding, true);
  assert.equal(dna.designs[0].sequence.protein, 'MK');
  const rna = core.evaluateSource('cleavage {\n  protease: TEV\n  cargo: "rna:GGUUCUUCUCAUCAUCAUCAUCAU"\n  spacer: GGGGS\n}\n');
  assert.equal(rna.designs[0].cargo.coding, true);
  assert.equal(rna.designs[0].cargo.protein.charAt(0), 'G');
  assert.equal(codes(CLEAN).includes('W-NDEG-CHARS'), false);
});

test('catalog references, prefixes, empty separators and next-line braces stay aligned', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const referenced = 'sequence carga = "GSSHHHHHH"\ncleavage {\n  protease: TEV\n  cargo: carga\n  spacer: GGGGS\n}\n';
  assert.equal(core.hasDeclaredNdegron(referenced), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'NDegron').status, coverage.EXECUTED);

  const emptyRef = 'sequence empty_ref = "   "\ncleavage { cargo: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nndegron { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'cleavage { cargo: "dna:   " }', 'protease { sequence: "protein:   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredNdegron(text), false, text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'NDegron').status, coverage.EXECUTED, text);
  });

  const next = ['cleavage tag', '', '// note', '{', '  protease: TEV', '  cargo: "GSSHHHHHH"', '  spacer: GGGGS', '}'].join('\n');
  assert.equal(core.hasDeclaredNdegron(next), true);
  assert.equal(diag.runDiagnostics(next).some((item) => item.source === 'NDegron'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'NDegron').status, coverage.EXECUTED);

  const commentedBrace = ['tag_removal cut', '/* gap */', '{', '  protease: TEV', '  cargo: "GSSHHHHHH"', '}'].join('\n');
  assert.equal(core.hasDeclaredNdegron(commentedBrace), true);
});

test('quoted braces, multi-word hosts, proteases and buffers keep values intact', () => {
  const quoted = 'cleavage {\n  cargo: "GSS}HHHHHH"\n  protease: TEV\n  spacer: GGGGS\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
  assert.equal(report.designs[0].cargo.raw.includes('}'), true);

  function field(text, key) {
    return core.parseSource(text).designs[0][key];
  }
  assert.equal(field('cleavage {\n  host: E. coli BL21(DE3) pLysS\n  protease: TEV\n  cargo: "GSSHHHHHH"\n}', 'host'), 'E. coli BL21(DE3) pLysS');
  assert.equal(field('cleavage {\n  protease: HRV 3C\n  cargo: "GPSSHHHHHH"\n}', 'protease'), 'HRV 3C');
  assert.equal(field('cleavage { protease: TEV host: E. coli BL21(DE3) pLysS cargo: "GSSHHHHHH" }', 'host'), 'E. coli BL21(DE3) pLysS');
  assert.equal(field('cleavage {\n  buffer: 50 mM Tris, 1 mM EDTA\n  protease: Factor Xa\n  cargo: "GSSHHHHHH"\n}', 'buffer'), '50 mM Tris, 1 mM EDTA');
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('fusion {\n  linker: GGGGS\n  part: "GSSHHHHHH"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('disulfide {\n  protein: "ACDEFGHIK"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// cleavage { protease: TEV cargo: "GSSHHHHHH" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* ndegron { protease: TEV } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredNdegron('cleavage: note\n'), false);

  const hidden = '// cleavage { protease: TEV cargo: "GSSHHHHHH" }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NDegron'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'NDegron').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NDegron'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'NDegron'), []);
  ['W-NDEG-UNSTABLE', 'NDegron', 'n-degron-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'cleavage { protease: TEV site: ENLYFQ cargo: "GSSHHHHHH" spacer: GGGGS host: E. coli }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.code === 'I-NDEG'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'NDegron').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'NDegron').rule, 41);

  const unstable = 'cleavage { protease: TEV cargo: "FSSHHHHHH" spacer: GGGGS host: "E. coli BL21(DE3) pLysS" }';
  assert.equal(diag.runDiagnostics(unstable).some((item) => item.code === 'W-NDEG-UNSTABLE'), true);
  assert.equal(coverage.evaluate(unstable).inventory.find((item) => item.source === 'NDegron').status, coverage.EXECUTED);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/n-degron-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1126\/science\.1962196/);
  assert.match(file, /10\.1016\/S0006-291X\(02\)00574-0/);
  assert.match(file, /10\.1023\/B:JSFG\.0000029237\.70316\.52/);
  assert.match(file, /10\.1002\/pro\.666/);
  assert.match(file, /10\.1073\/pnas\.1816596116/);
  assert.match(file, /SynBioNDegron/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/n-degron-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'NDegron');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 41);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 41 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'NDegron'), false);

  const overlap = 'optics { reporters: sfGFP, mVenus }';
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'DisulfideRedox').rule, 40);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'NDegron').status, coverage.MISSING);
});

test('P1 prime can be read from the residue after the cleavage site in sequence', () => {
  const text = 'cleavage {\n  protease: TEV\n  sequence: "MHHHHHHENLYFQGSSHHHHHH"\n  spacer: GGGGS\n}\n';
  const report = core.evaluateSource(text);
  assert.equal(report.designs.length, 1);
  assert.equal(report.diagnostics.some((item) => item.code === 'W-NDEG-P1P'), false);
  assert.equal(report.diagnostics.some((item) => item.code === 'I-NDEG'), true);
  const proline = 'cleavage {\n  protease: TEV\n  sequence: "MHHHHHHENLYFQPSSHHHHHH"\n  spacer: GGGGS\n}\n';
  assert.equal(codes(proline).includes('W-NDEG-P1P'), true);
});
