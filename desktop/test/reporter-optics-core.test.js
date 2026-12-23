'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/reporter-optics-core.js');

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

test('healthy separated reporters stay silent and the curated table cites FPbase', () => {
  assert.deepEqual(codes('optics {\n  reporters: mTagBFP2, mCherry\n}\n'), []);
  assert.deepEqual(codes('fluorescence_panel {\n  reporters: mTagBFP2, mCherry\n}\n'), []);
  assert.deepEqual(codes('panel {\n  reporters: mTagBFP2, mCherry\n}\n'), []);
  assert.deepEqual(codes('gene: GFP\ngene: mCherry\n'), []);
  assert.equal(core.lookupFp('sfGFP').em, 510);
  assert.equal(core.lookupFp('mVenus').em, 528);
  assert.equal(core.lookupFp('mCherry').brightness, Math.round(72000 * 0.22));
  assert.equal(core.lookupFp('miRFP670').cofactor, 'biliverdin');
  assert.equal(core.lookupFp('DsRed').oligomer, 'tetramer');
  assert.match(core.LAMBERT, /10\.1038\/s41592-019-0352-8/);
  assert.match(core.LIMIT, /laboratorio húmedo/);
});

test('severe overlap and moderate bleedthrough fire, and spectral_unmixing silences them', () => {
  assert.equal(codes('optics { reporters: sfGFP, mVenus }').includes('E-OPT-SPECTRAL-OVERLAP'), true);
  assert.equal(codes('optics { reporters: mCherry, mScarlet-I }').includes('E-OPT-SPECTRAL-OVERLAP'), true);
  assert.equal(codes('optics { reporters: mCerulean, GFP }').includes('W-OPT-BLEEDTHROUGH'), true);
  assert.equal(codes('optics { reporters: sfGFP, mVenus spectral_unmixing: true }').includes('E-OPT-SPECTRAL-OVERLAP'), false);
  assert.equal(codes('optics {\n  reporters: mCerulean, GFP\n  spectral_unmixing: true\n}\n').includes('W-OPT-BLEEDTHROUGH'), false);
  const overlap = core.evaluateSource('optics { reporters: sfGFP, mVenus }');
  assert.match(overlap.diagnostics[0].message, /10\.1038\/s41592-019-0352-8/);
  assert.match(overlap.diagnostics[0].message, /10\.1021\/acssynbio\.4c00807/);
});

test('declared filters catch a shared emission band and a peak outside the window', () => {
  assert.equal(codes('optics { reporters: sfGFP, mCherry filters: 500-620 }').includes('E-OPT-FILTER-COLLISION'), true);
  assert.equal(codes('optics { reporters: mCherry filters: 500-540 }').includes('W-OPT-EXCITATION-MISMATCH'), true);
  assert.equal(codes('optics {\n  reporters: mCherry\n  em: 610/20\n  ex: 587/20\n}\n').includes('W-OPT-EXCITATION-MISMATCH'), false);
  assert.equal(codes('optics { reporters: mCherry channels: FITC }').includes('W-OPT-EXCITATION-MISMATCH'), true);
});

test('medium and chassis autofluorescence cross flavins, pyoverdine, chlorophyll and F420', () => {
  assert.equal(codes('optics {\n  reporters: sfGFP\n  medium: LB\n}\n').includes('W-OPT-MEDIA-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mVenus\n  medium: YPD\n}\n').includes('W-OPT-MEDIA-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mCherry\n  medium: LB\n}\n').includes('W-OPT-MEDIA-AUTOFL'), false);
  assert.equal(codes('optics {\n  reporters: mTagBFP2\n  host: P_putida\n}\n').includes('W-OPT-CHASSIS-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mCerulean\n  host: Chlamydomonas\n}\n').includes('W-OPT-CHASSIS-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mCherry\n  chassis: Synechocystis\n}\n').includes('W-OPT-CHASSIS-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mTagBFP2\n  host: Streptomyces\n}\n').includes('W-OPT-CHASSIS-AUTOFL'), true);
  assert.equal(codes('optics {\n  reporters: mCherry\n  host: E_coli\n}\n').includes('W-OPT-CHASSIS-AUTOFL'), false);
  const putida = core.evaluateSource('optics {\n  reporters: mTagBFP2\n  host: P_putida\n}\n');
  assert.match(putida.diagnostics.find((item) => item.code === 'W-OPT-CHASSIS-AUTOFL').message, /10\.1021\/acssynbio\.5c00723/);
  const chloro = core.evaluateSource('optics {\n  reporters: mCerulean\n  host: Chlamydomonas\n}\n');
  assert.match(chloro.diagnostics.find((item) => item.code === 'W-OPT-CHASSIS-AUTOFL').message, /10\.1038\/s41477-025-02126-2/);
});

test('parasitic FRET fires in a fusion unless intent is fret, and oligomers stay informational', () => {
  assert.equal(codes('fusion {\n  part: CFP\n  part: YFP\n}\n').includes('W-OPT-PARASITIC-FRET'), true);
  assert.equal(codes('fusion {\n  part: GFP\n  part: mCherry\n}\n').includes('W-OPT-PARASITIC-FRET'), true);
  assert.equal(codes('fusion {\n  part: BFP\n  part: GFP\n}\n').includes('W-OPT-PARASITIC-FRET'), true);
  assert.equal(codes('fusion {\n  part: CFP\n  part: YFP\n  intent: fret\n}\n').includes('W-OPT-PARASITIC-FRET'), false);
  assert.equal(codes('fusion {\n  part: DsRed\n  part: mCherry\n}\n').includes('I-OPT-OLIGOMER'), true);
  assert.equal(codes('fusion {\n  part: dTomato\n  part: mCherry\n}\n').includes('I-OPT-OLIGOMER'), true);
  assert.equal(codes('fusion {\n  part: EGFP\n  part: mCherry\n}\n').includes('I-OPT-OLIGOMER'), true);
  assert.equal(codes('fusion {\n  part: mCherry\n  part: mTagBFP2\n}\n').includes('I-OPT-OLIGOMER'), false);
});

test('ratiometric brightness, NIR cofactor and anaerobic oxygen use the declared cuts', () => {
  assert.equal(codes('optics {\n  reporters: sfGFP, iRFP713\n  mode: ratiometric\n  host: HEK293\n  biliverdin: yes\n}\n').includes('W-OPT-BRIGHTNESS-GAP'), true);
  assert.equal(codes('optics {\n  reporters: mTagBFP2, mCherry\n  mode: ratiometric\n}\n').includes('W-OPT-BRIGHTNESS-GAP'), false);
  assert.equal(codes('optics {\n  reporter: miRFP670\n  host: E_coli\n}\n').includes('W-OPT-COFACTOR-REQ'), true);
  assert.equal(codes('optics {\n  reporter: iRFP713\n  host: E_coli\n  ho1: yes\n}\n').includes('W-OPT-COFACTOR-REQ'), false);
  assert.equal(codes('optics {\n  reporter: miRFP670\n  host: HEK293\n}\n').includes('W-OPT-COFACTOR-REQ'), false);
  const nir = core.evaluateSource('optics {\n  reporter: miRFP670\n  host: E_coli\n}\n');
  assert.match(nir.diagnostics.find((item) => item.code === 'W-OPT-COFACTOR-REQ').message, /10\.1038\/s41592-026-03316-2/);
  assert.equal(codes('optics {\n  reporters: sfGFP\n  oxygen: anaerobic\n}\n').includes('E-OPT-OXYGEN-REQ'), true);
  assert.equal(codes('optics {\n  reporter: miRFP670\n  host: HEK293\n  oxygen: anaerobic\n}\n').includes('E-OPT-OXYGEN-REQ'), false);
});

test('comments, a single GFP, imports and healthy coexpression stay silent', () => {
  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// optics { reporters: sfGFP, mVenus }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* optics { reporters: sfGFP, mVenus } */\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('import { GFP, mCherry } from "reporters";\n').diagnostics, []);
  assert.equal(core.hasDeclaredOptics('gene: GFP\n'), false);
  assert.equal(core.hasDeclaredOptics('optics { reporters: mCherry }\n'), true);
  assert.equal(core.hasDeclaredOptics('gene: GFP\ngene: mCherry\n'), true);
});

test('coverage stays aligned with the engine and examples plus parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'optics { reporters: mTagBFP2, mCherry }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'ReporterOptics'), false);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'ReporterOptics').status, coverage.EXECUTED);

  const overlap = 'optics { reporters: sfGFP, mVenus }';
  assert.equal(diag.runDiagnostics(overlap).some((item) => item.code === 'E-OPT-SPECTRAL-OVERLAP'), true);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'ReporterOptics').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(overlap).inventory.find((item) => item.source === 'ReporterOptics').rule, 39);

  const next = ['optics panel', '{', '  reporters: mCherry', '  filters: 500-540', '}'].join('\n');
  assert.equal(diag.runDiagnostics(next).some((item) => item.code === 'W-OPT-EXCITATION-MISMATCH'), true);
  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'ReporterOptics').status, coverage.EXECUTED);

  const hidden = '// optics { reporters: sfGFP, mVenus }\n';
  const single = 'circuit Quiet {\n  gene: GFP\n}\n';
  [hidden, single, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ReporterOptics'), [], text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'ReporterOptics').status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ReporterOptics'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'ReporterOptics'), []);
  ['W-OPT-BLEEDTHROUGH', 'ReporterOptics', 'reporter-optics-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/reporter-optics-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/s41592-019-0352-8/);
  assert.match(file, /10\.1038\/s41592-026-03316-2/);
  assert.match(file, /10\.1021\/acssynbio\.5c00723/);
  assert.match(file, /10\.1021\/acssynbio\.4c00807/);
  assert.match(file, /10\.1038\/s41477-025-02126-2/);
  assert.match(file, /SynBioReporterOptics/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/reporter-optics-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ReporterOptics');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 39);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 38 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ReporterOptics'), false);
});
