const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/chassis-nutrition-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function byCode(result, code) {
  return result.diagnostics.filter((item) => item.code === code);
}

function src(lines) {
  return lines.join('\n');
}

test('citations are primary, doses are not cutoffs, and the module stays offline', () => {
  assert.match(core.CITE.durfee, /10\.1128\/JB\.01695-07/);
  assert.match(core.CITE.durfee, /76/);
  assert.match(core.CITE.jensen, /10\.1128\/jb\.175\.11\.3401-3407\.1993/);
  assert.match(core.CITE.jensen, /10-15%/);
  assert.match(core.CITE.jensen, /20 μg\/ml/);
  assert.match(core.CITE.sherman, /10\.1016\/S0076-6879\(02\)50954-X/);
  assert.match(core.CITE.sherman, /20 μg\/L/);
  assert.match(core.CITE.sherman, /400 μg\/L/);
  assert.match(core.CITE.brachmann, /10\.1002/);
  assert.match(core.CITE.mortimer, /10\.1093\/genetics\/113\.1\.35/);
  assert.match(core.CITE.yanisch, /10\.1016\/0378-1119\(85\)90120-9/);
  assert.match(core.CITE.studier, /10\.1016\/j\.pep\.2005\.01\.016/);
  assert.match(core.CITE.anderson, /10\.1073\/pnas\.32\.5\.120/);
  assert.match(core.CITE.cowie, /10\.1128\/jb\.60\.3\.233-248\.1950/);
  assert.match(core.CITE.bertani, /10\.1128\/jb\.62\.3\.293-300\.1951/);
  assert.match(core.CITE.jacob, /10\.1016\/S0022-2836\(61\)80072-7/);
  assert.match(core.CITE.legrain, /10\.1111\/j\.1432-1033\.1972\.tb01814\.x/);
  assert.match(core.CITE.demerec, /10\.1093\/genetics\/54\.1\.61/);
  assert.match(core.HEURISTICS['dh5a-name'], /heurístico/);
  assert.match(core.HEURISTICS['rich-broth'], /heurístico/);
  assert.match(core.HEURISTICS['top10-alias'], /heurístico/);
  assert.match(core.HEURISTICS['dose-not-compared'], /no se compara/);
  assert.match(core.HEURISTICS['sd-dropout-ambiguous'], /SD-Ura/);
  assert.equal(core.STRAINS.BY4743.requirements.map((item) => item.nutrient).indexOf('methionine'), -1);
  assert.equal(core.STRAINS.BY4743.requirements.map((item) => item.nutrient).indexOf('lysine'), -1);
  assert.equal(core.STRAINS.DH10B.requirements.length, 1);
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/chassis-nutrition-core.js'), 'utf8');
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('createLock'), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
});

test('DH5α on M9 glucose is missing thiamine and is not an arginine auxotroph', () => {
  const gap = core.evaluateSource(src([
    'circuit Gap {',
    '  strain: DH5alpha',
    '  medium: M9',
    '  carbon: glucose',
    '}',
  ]));
  assert.equal(codes(gap).includes('E-NUT-GAP'), true);
  assert.equal(byCode(gap, 'E-NUT-GAP').length, 1);
  assert.match(byCode(gap, 'E-NUT-GAP')[0].message, /tiamina/);
  assert.match(byCode(gap, 'E-NUT-GAP')[0].message, /heurístico/);
  assert.match(byCode(gap, 'E-NUT-GAP')[0].message, /10\.1093\/nar\/17\.9\.3469/);
  assert.equal(codes(gap).includes('I-NUT-ARGF'), true);
  assert.match(byCode(gap, 'I-NUT-ARGF')[0].message, /arginina/);
  assert.equal(gap.diagnostics.some((item) => /arginina falta/.test(item.message)), false);

  const fed = core.evaluateSource(src([
    'circuit Fed {',
    '  strain: DH5α',
    '  medium: M9 glucose',
    '  supplement: thiamine',
    '}',
  ]));
  assert.equal(codes(fed).includes('E-NUT-GAP'), false);
  assert.equal(codes(fed).includes('I-NUT-COVER'), true);

  const plus = core.evaluateSource(src([
    'circuit Plus {',
    '  strain: DH5a',
    '  genotype: thi+',
    '  medium: M9',
    '  carbon: glucose',
    '}',
  ]));
  assert.equal(codes(plus).includes('E-NUT-GAP'), false);
});

test('lactose is an error only when it is the sole carbon and lac is deleted', () => {
  const sole = core.evaluateSource(src([
    'circuit Sole {',
    '  strain: DH5alpha',
    '  medium: M9',
    '  carbon: lactose',
    '  supplement: thiamine',
    '}',
  ]));
  assert.equal(codes(sole).includes('E-NUT-CARBON'), true);
  assert.match(byCode(sole, 'E-NUT-CARBON')[0].message, /10\.1016\/S0022-2836\(61\)80072-7/);
  assert.equal(codes(sole).includes('E-NUT-GAP'), false);

  const both = core.evaluateSource(src([
    'circuit Both {',
    '  strain: DH5alpha',
    '  medium: M9',
    '  carbon: glucose, lactose',
    '  supplement: thiamine',
    '}',
  ]));
  assert.equal(codes(both).includes('E-NUT-CARBON'), false);
});

test('DH10B is a strict leucine auxotroph and a yeast LEU2 marker is not applied', () => {
  const gap = core.evaluateSource(src([
    'circuit Leu {',
    '  strain: DH10B',
    '  medium: M9 + 0.4% glucose',
    '}',
  ]));
  assert.deepEqual(byCode(gap, 'E-NUT-GAP').map((item) => item.message.includes('leucina')), [true]);
  assert.match(byCode(gap, 'E-NUT-GAP')[0].message, /10\.1128\/JB\.01695-07/);
  assert.match(byCode(gap, 'E-NUT-GAP')[0].message, /no se comparan|No es una curva/);
  assert.equal(gap.heuristics.includes('dose-not-compared'), true);
  assert.equal(codes(gap).includes('E-NUT-CARBON'), false);

  const yeastMarker = core.evaluateSource(src([
    'circuit YeastMarker {',
    '  strain: DH10B',
    '  medium: M9 glucose',
    '  marker: LEU2',
    '}',
  ]));
  assert.equal(codes(yeastMarker).includes('E-NUT-GAP'), true);
  assert.equal(codes(yeastMarker).includes('I-NUT-MARKER'), true);

  const covered = core.evaluateSource(src([
    'circuit Covered {',
    '  strain: DH10B',
    '  medium: M9 glucose',
    '  marker: leuABCD',
    '}',
  ]));
  assert.equal(codes(covered).includes('E-NUT-GAP'), false);
  assert.equal(codes(covered).includes('I-NUT-COVER'), true);

  const rich = core.evaluateSource(src([
    'circuit Rich {',
    '  strain: DH10B',
    '  medium: LB',
    '  select: leucine',
    '}',
  ]));
  assert.equal(codes(rich).includes('E-NUT-GAP'), false);
  assert.equal(codes(rich).includes('I-NUT-RICH'), true);
  assert.equal(codes(rich).includes('W-NUT-SELECT'), true);
  assert.match(byCode(rich, 'I-NUT-RICH')[0].message, /heurístico/);
});

test('omit removes the rich-broth assumption and TOP10 is only an alias', () => {
  const omitted = core.evaluateSource(src([
    'circuit Omit {',
    '  strain: DH5alpha',
    '  medium: LB',
    '  omit: thiamine',
    '}',
  ]));
  assert.equal(codes(omitted).includes('E-NUT-GAP'), true);
  assert.match(byCode(omitted, 'E-NUT-GAP')[0].message, /tiamina/);

  const alias = core.evaluateSource(src([
    'circuit Alias {',
    '  strain: TOP10',
    '  medium: M9 glucose',
    '}',
  ]));
  assert.equal(codes(alias).includes('I-NUT-ALIAS'), true);
  assert.equal(alias.heuristics.includes('top10-alias'), true);
  assert.match(byCode(alias, 'E-NUT-GAP')[0].message, /leucina/);
  assert.match(byCode(alias, 'E-NUT-GAP')[0].message, /heurístico/);
});

test('BL21 is a prototroph and M9 still needs a carbon source', () => {
  const ok = core.evaluateSource(src([
    'circuit Ok {',
    '  strain: BL21(DE3)',
    '  medium: M9',
    '  carbon: glucose',
    '}',
  ]));
  assert.equal(codes(ok).includes('E-NUT-GAP'), false);
  assert.equal(codes(ok).includes('W-NUT-RPH'), false);
  assert.equal(codes(ok).includes('I-NUT-OK'), true);
  assert.match(byCode(ok, 'I-NUT-OK')[0].message, /10\.1016\/j\.pep\.2005\.01\.016/);

  const hungry = core.evaluateSource(src([
    'circuit Hungry {',
    '  strain: BL21',
    '  medium: M9',
    '}',
  ]));
  assert.equal(codes(hungry).includes('W-NUT-CARBON'), true);
  assert.equal(codes(hungry).includes('E-NUT-GAP'), false);
});

test('MG1655 on minimal medium is a pyrimidine warning, not an auxotrophy', () => {
  const slow = core.evaluateSource(src([
    'circuit Slow {',
    '  strain: "K-12 MG1655 (ATCC 700926)"',
    '  genotype: F- lambda- ilvG- rfb-50 rph-1',
    '  medium: M9 minimal + 0.4% glucose',
    '}',
  ]));
  assert.equal(codes(slow).includes('W-NUT-RPH'), true);
  assert.equal(codes(slow).includes('E-NUT-GAP'), false);
  assert.match(byCode(slow, 'W-NUT-RPH')[0].message, /10-15%/);
  assert.match(byCode(slow, 'W-NUT-RPH')[0].message, /no un corte|no se compara/);

  const fed = core.evaluateSource(src([
    'circuit Fed {',
    '  strain: W3110',
    '  medium: M9 glucose',
    '  supplement: uracil',
    '}',
  ]));
  assert.equal(codes(fed).includes('W-NUT-RPH'), false);
  assert.equal(codes(fed).includes('E-NUT-GAP'), false);
});

test('JM109 proline is on the F prime until the file says F-', () => {
  const held = core.evaluateSource(src([
    'circuit Held {',
    '  strain: JM109',
    '  medium: M9 glucose',
    '  supplement: thiamine',
    '}',
  ]));
  assert.equal(codes(held).includes('E-NUT-GAP'), false);
  assert.equal(codes(held).includes('I-NUT-COVER'), true);
  assert.match(held.diagnostics.map((item) => item.message).join('\n'), /F/);
  assert.equal(held.heuristics.includes('f-prime-assumed'), true);

  const cured = core.evaluateSource(src([
    'circuit Cured {',
    '  strain: JM109',
    '  genotype: F-',
    '  medium: M9 glucose',
    '}',
  ]));
  const curedText = byCode(cured, 'E-NUT-GAP').map((item) => item.message).join('\n');
  assert.equal(byCode(cured, 'E-NUT-GAP').length, 2);
  assert.match(curedText, /prolina/);
  assert.match(curedText, /tiamina/);
});

test('BY strains follow Brachmann, including the heterozygous diploid', () => {
  const a = core.evaluateSource(src([
    'circuit A {',
    '  strain: BY4741',
    '  medium: SD',
    '}',
  ]));
  const gaps = byCode(a, 'E-NUT-GAP').map((item) => item.message).join('\n');
  assert.match(gaps, /histidina/);
  assert.match(gaps, /leucina/);
  assert.match(gaps, /metionina/);
  assert.match(gaps, /uracilo/);
  assert.equal(/lisina/.test(gaps), false);
  assert.equal(codes(a).includes('I-NUT-RICH'), false);

  const complete = core.evaluateSource(src([
    'circuit Complete {',
    '  strain: BY4741',
    '  medium: SC',
    '}',
  ]));
  assert.equal(codes(complete).includes('E-NUT-GAP'), false);

  const drop = core.evaluateSource(src([
    'circuit Drop {',
    '  strain: BY4741',
    '  medium: SC-Ura',
    '  marker: URA3',
    '  select: ura3',
    '}',
  ]));
  assert.equal(codes(drop).includes('E-NUT-GAP'), false);
  assert.equal(codes(drop).includes('W-NUT-SELECT'), false);

  const b = core.evaluateSource(src([
    'circuit B {',
    '  strain: BY4742',
    '  medium: SD',
    '}',
  ]));
  const gapsB = byCode(b, 'E-NUT-GAP').map((item) => item.message).join('\n');
  assert.match(gapsB, /lisina/);
  assert.equal(/metionina/.test(gapsB), false);

  const diploid = core.evaluateSource(src([
    'circuit Diploid {',
    '  strain: BY4743',
    '  genotype: met15Δ0/MET15 LYS2/lys2Δ0',
    '  medium: SD',
    '}',
  ]));
  const gapsD = byCode(diploid, 'E-NUT-GAP').map((item) => item.message).join('\n');
  assert.match(gapsD, /histidina/);
  assert.match(gapsD, /leucina/);
  assert.match(gapsD, /uracilo/);
  assert.equal(/metionina/.test(gapsD), false);
  assert.equal(/lisina/.test(gapsD), false);
  assert.equal(codes(diploid).includes('I-NUT-HETERO'), true);
});

test('S288C needs biotin that SD lists and M9 does not, and gal2 is not a growth failure', () => {
  const sd = core.evaluateSource(src([
    'circuit Sd {',
    '  strain: S288C',
    '  medium: SD',
    '}',
  ]));
  assert.equal(codes(sd).includes('E-NUT-GAP'), false);
  assert.equal(codes(sd).includes('I-NUT-COVER'), true);
  assert.match(byCode(sd, 'I-NUT-COVER')[0].message, /biotina/);

  const m9 = core.evaluateSource(src([
    'circuit M9 {',
    '  strain: S288C',
    '  medium: M9 glucose',
    '}',
  ]));
  assert.match(byCode(m9, 'E-NUT-GAP')[0].message, /biotina/);
  assert.match(byCode(m9, 'E-NUT-GAP')[0].message, /10\.1093\/genetics\/113\.1\.35/);

  const gal = core.evaluateSource(src([
    'circuit Gal {',
    '  strain: S288C',
    '  medium: SD',
    '  carbon: galactose',
    '}',
  ]));
  assert.equal(codes(gal).includes('I-NUT-GAL2'), true);
  assert.equal(codes(gal).includes('E-NUT-CARBON'), false);
  assert.equal(codes(gal).includes('E-NUT-GAP'), false);
});

test('unknown names and the ambiguous SD-Ura token do not invent a gap', () => {
  const unknown = core.evaluateSource(src([
    'circuit Mine {',
    '  strain: MyLabStrain',
    '  medium: M9 glucose',
    '}',
  ]));
  assert.equal(codes(unknown).includes('E-NUT-GAP'), false);
  assert.equal(codes(unknown).includes('I-NUT-UNKNOWN'), true);

  const potato = core.evaluateSource(src([
    'circuit Potato {',
    '  strain: DH10B',
    '  medium: potato water',
    '}',
  ]));
  assert.equal(codes(potato).includes('E-NUT-GAP'), false);
  assert.equal(codes(potato).includes('W-NUT-MEDIUM'), true);

  const ambiguous = core.evaluateSource(src([
    'circuit Ambiguous {',
    '  strain: BY4741',
    '  medium: SD-Ura',
    '}',
  ]));
  assert.equal(codes(ambiguous).includes('E-NUT-GAP'), false);
  assert.equal(codes(ambiguous).includes('W-NUT-MEDIUM'), true);
  assert.match(byCode(ambiguous, 'W-NUT-MEDIUM')[0].message, /SD-Ura/);

  const bare = core.evaluateSource(src([
    'circuit Bare {',
    '  strain: DH10B',
    '}',
  ]));
  assert.equal(codes(bare).includes('I-NUT-NOMEDIUM'), true);
  assert.equal(codes(bare).includes('E-NUT-GAP'), false);

  const empty = core.evaluateSource('circuit Empty {\n  organism: E_coli\n}');
  assert.deepEqual(empty.diagnostics, []);
  assert.equal(empty.applicable, false);
});

test('DH5α on SD is covered by the vitamin table, not by the rich-broth heuristic', () => {
  const sd = core.evaluateSource(src([
    'circuit OnSd {',
    '  strain: DH5alpha',
    '  medium: SD',
    '}',
  ]));
  assert.equal(codes(sd).includes('E-NUT-GAP'), false);
  assert.equal(codes(sd).includes('I-NUT-RICH'), false);
  assert.equal(codes(sd).includes('I-NUT-COVER'), true);
});

test('a frozen input is not mutated and an orphan selection is not coexistence', () => {
  const box = Object.freeze({ strain: 'BL21', medium: 'LB', select: 'leucine' });
  const report = core.evaluate(box);
  assert.equal(codes(report).includes('W-NUT-ORPHAN'), true);
  assert.match(byCode(report, 'W-NUT-ORPHAN')[0].message, /coexistencia/);
  assert.deepEqual(box, { strain: 'BL21', medium: 'LB', select: 'leucine' });
  assert.doesNotThrow(() => core.evaluate(null));
  assert.doesNotThrow(() => core.evaluate(4));
});

test('diagnostics rule 25 publishes the gap and stays silent on the canvas', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const hit = diag.runDiagnostics(src([
    'circuit Rule {',
    '  strain: DH10B',
    '  medium: M9 glucose',
    '}',
  ])).filter((item) => item.source === 'ChassisNutrition');
  assert.equal(hit.some((item) => item.code === 'E-NUT-GAP'), true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ChassisNutrition'), false);
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/chassis-nutrition-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ChassisNutrition');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 25);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 42 calladas.');
  const declared = coverage.evaluate(src([
    'circuit Named {',
    '  strain: BL21',
    '  medium: LB',
    '}',
  ]));
  assert.equal(declared.inventory.find((item) => item.source === 'ChassisNutrition').status, coverage.EXECUTED);

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  ['E-NUT-GAP', 'ChassisNutrition', 'chassis-nutrition-core'].forEach((token) => {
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
    assert.equal(text.includes('E-NUT-GAP'), false, file);
    assert.equal(text.includes('ChassisNutrition'), false, file);
  });
});
