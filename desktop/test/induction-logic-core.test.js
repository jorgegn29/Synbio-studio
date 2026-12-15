const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const core = require('../src/panels/induction-logic-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function src(lines) {
  return lines.join('\n');
}

function byCode(result, code) {
  return result.diagnostics.find((item) => item.code === code);
}

test('citations resolve to the papers and doses are not cutoffs', () => {
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/induction-logic-core.js'), 'utf8');
  assert.match(core.CITE.zubay, /10\.1073\/pnas\.66\.1\.104/);
  assert.match(core.CITE.silverstone, /10\.1073\/pnas\.66\.3\.773/);
  assert.match(core.CITE.deboer, /10\.1073\/pnas\.80\.1\.21/);
  assert.match(core.CITE.amann, /10\.1016\/0378-1119\(83\)90222-6/);
  assert.match(core.CITE.muller, /10\.1073\/pnas\.59\.4\.1259/);
  assert.match(core.CITE.muller, /no usa un factor/);
  assert.match(core.CITE.studier1986, /10\.1016\/0022-2836\(86\)90385-2/);
  assert.match(core.CITE.studier1990, /10\.1016\/0076-6879\(90\)85008-C/);
  assert.match(core.CITE.guzman, /10\.1128\/jb\.177\.14\.4121-4130\.1995/);
  assert.match(core.CITE.siegele, /10\.1073\/pnas\.94\.15\.8168/);
  assert.match(core.CITE.khlebnikov, /10\.1099\/00221287-147-12-3241/);
  assert.match(core.CITE.englesberg, /10\.1128\/jb\.84\.1\.137-146\.1962/);
  assert.match(core.CITE.lutz, /10\.1093\/nar\/25\.6\.1203/);
  assert.match(core.CITE.woodcock, /10\.1093\/nar\/17\.9\.3469/);
  assert.match(core.CITE.grant, /10\.1073\/pnas\.87\.12\.4645/);
  assert.match(core.CITE.yanisch, /10\.1016\/0378-1119\(85\)90120-9/);
  assert.match(core.CITE.blattner, /10\.1126\/science\.277\.5331\.1453/);
  assert.match(core.CITE.nehlin, /10\.1002\/j\.1460-2075\.1991\.tb04901\.x/);
  assert.match(core.HEURISTICS['mg1655-wildtype'], /heurístico/);
  assert.match(core.HEURISTICS['trc-with-tac'], /heurístico/);
  assert.match(core.HEURISTICS['t7lac-lacIq'], /heurístico/);
  assert.match(core.HEURISTICS['top10-as-dh10b'], /heurístico/);
  assert.match(core.HEURISTICS['bba-r0010'], /heurístico/);
  const literals = file.match(/'[^'\n]*'|"[^"\n]*"/g) || [];
  literals.forEach((item) => {
    assert.equal(/[<>]=?\s*\d/.test(item), false, item);
  });
  assert.equal(/\bmM\b/.test(file), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('createLock'), false);
  assert.equal(core.classifyPromoter('pLac').family, 'lac');
  assert.equal(core.classifyPromoter('pLacUV5').family, 'lacUV5');
  assert.equal(core.classifyPromoter('pTrc').heuristic, 'trc-with-tac');
  assert.equal(core.classifyPromoter('BBa_R0010').heuristic, 'bba-r0010');
  assert.equal(core.classifyPromoter('BBa_R0011'), null);
  assert.equal(core.classifyPromoter('BBa_J23100'), null);
  assert.equal(core.classifyPromoter('pT7').id, 'pt7');
  assert.equal(core.classifyPromoter('T7lac').family, 't7lac');
  assert.equal(core.cardFromFlat('dh5a'), 'dh5a');
  assert.equal(core.resolveHost({ strain: 'DH5α' }).lacI, 'absent');
  assert.equal(core.resolveHost({ strain: 'JM109' }).lacIq, true);
  assert.equal(core.resolveHost({ strain: 'BL21(DE3)' }).de3, true);
  assert.equal(core.resolveHost({ strain: 'BL21' }).de3, false);
  assert.equal(core.resolveHost({ strain: 'MG1655', genotype: 'ΔlacX74' }).lacI, 'absent');
  assert.equal(core.resolveHost({ strain: 'DH5α', genotype: 'lacIq' }).lacI, 'present');
  assert.equal(core.resolveHost({ strain: 'DH5α', organism: 'BL21' }).conflict, true);
});

test('wild-type lac on glucose is not lacUV5 and tac is left unjudged', () => {
  const wild = core.evaluate({ promoters: ['pLac'], carbon: 'glucose' });
  assert.deepEqual(codes(wild), ['W-IND-LAC-GLUCOSE']);
  assert.match(byCode(wild, 'W-IND-LAC-GLUCOSE').message, /10\.1073\/pnas\.66\.1\.104/);
  assert.match(byCode(wild, 'W-IND-LAC-GLUCOSE').message, /no se calcula un factor/i);

  const uv = core.evaluate({ promoters: ['pLacUV5'], carbon: 'glucosa' });
  assert.deepEqual(codes(uv), ['I-IND-LACUV5']);
  assert.match(byCode(uv, 'I-IND-LACUV5').message, /10\.1073\/pnas\.66\.3\.773/);
  assert.equal(codes(uv).includes('W-IND-LAC-GLUCOSE'), false);

  const tac = core.evaluate({ promoters: ['pTrc'], carbon: 'glucose' });
  assert.deepEqual(codes(tac), ['I-IND-TAC-GLUCOSE', 'W-IND-LACIQ']);
  assert.match(byCode(tac, 'I-IND-TAC-GLUCOSE').message, /heurístico/);
  assert.match(byCode(tac, 'I-IND-TAC-GLUCOSE').message, /10\.1073\/pnas\.80\.1\.21/);
  assert.equal(codes(tac).includes('W-IND-LAC-GLUCOSE'), false);

  const glycerol = core.evaluate({ promoters: ['pLac'], carbon: 'glycerol' });
  assert.deepEqual(codes(glycerol), ['I-IND-CARBON']);
  assert.match(byCode(glycerol, 'I-IND-CARBON').message, /no se certifica/);

  const low = core.evaluate({ promoters: ['pLac'], carbon: 'glucose', dose: '0.01' });
  const high = core.evaluate({ promoters: ['pLac'], carbon: 'glucose', dose: '10' });
  assert.deepEqual(low.diagnostics, high.diagnostics);
  assert.ok(codes(low).includes('I-IND-DOSE'));
  assert.equal(low.diagnostics.some((item) => item.message.includes('0.01')), false);
  assert.equal(high.diagnostics.some((item) => item.message.includes('dose: 10')), false);
});

test('PBAD glucose, homogeneity, and araD are separate claims', () => {
  const glucose = core.evaluate({ promoters: ['pBAD'], medium: 'M9 + glucose' });
  assert.deepEqual(codes(glucose), ['W-IND-BAD-GLUCOSE']);
  assert.match(byCode(glucose, 'W-IND-BAD-GLUCOSE').message, /10\.1128\/jb\.177\.14\.4121-4130\.1995/);
  assert.ok(glucose.heuristics.includes('carbon-from-medium'));

  const asked = core.evaluate({
    promoters: ['pBAD'], strain: 'MG1655', inducer: 'L-arabinose', uniform: 'yes',
  });
  assert.ok(codes(asked).includes('W-IND-BAD-MIXED'));
  assert.match(byCode(asked, 'W-IND-BAD-MIXED').message, /10\.1099\/00221287-147-12-3241/);
  assert.match(byCode(asked, 'W-IND-BAD-MIXED').message, /10\.1073\/pnas\.94\.15\.8168/);
  assert.match(byCode(asked, 'W-IND-BAD-MIXED').message, /no se calcula la fracción/i);
  assert.equal(codes(asked).includes('W-IND-LAC-GLUCOSE'), false);

  const named = core.evaluate({
    promoters: ['pBAD'], strain: 'BW27783', inducer: 'arabinose', uniform: true,
  });
  assert.equal(codes(named).includes('W-IND-BAD-MIXED'), false);
  assert.equal(codes(named).includes('I-IND-BAD-MIXED'), false);

  const alleles = core.evaluate({
    promoters: ['pBAD'], genotype: 'ΔaraBAD Pc-araE', uniform: 'sí', inducer: 'arabinosa',
  });
  assert.equal(alleles.host.homogeneousAra, true);
  assert.equal(codes(alleles).includes('W-IND-BAD-MIXED'), false);

  const partial = core.evaluate({
    promoters: ['pBAD'], genotype: 'ΔaraBAD', uniform: 'yes', inducer: 'arabinose',
  });
  assert.match(byCode(partial, 'W-IND-BAD-MIXED').message, /araE/);

  const info = core.evaluate({ promoters: ['pBAD'], inducer: 'arabinose', state: 'on' });
  assert.ok(codes(info).includes('I-IND-BAD-MIXED'));
  assert.equal(codes(info).includes('W-IND-BAD-MIXED'), false);
  assert.equal(codes(info).includes('E-IND-SIGNAL'), false);
  assert.match(byCode(info, 'I-IND-BAD-MIXED').message, /no es un fallo/);

  const sensitive = core.evaluate({
    promoters: ['pBAD'], genotype: 'araD139', inducer: 'arabinose',
  });
  assert.ok(codes(sensitive).includes('W-IND-ARAD'));
  assert.match(byCode(sensitive, 'W-IND-ARAD').message, /10\.1128\/jb\.84\.1\.137-146\.1962/);

  const dh10 = core.evaluate({
    promoters: ['pBAD'], strain: 'TOP10', inducer: 'arabinose', state: 'on',
  });
  assert.ok(codes(dh10).includes('I-IND-ALIAS'));
  assert.match(byCode(dh10, 'I-IND-ALIAS').message, /10\.1073\/pnas\.87\.12\.4645/);
  assert.match(byCode(dh10, 'I-IND-ALIAS').message, /heurístico/);
  assert.equal(codes(dh10).includes('W-IND-ARAD'), false);
  assert.ok(codes(dh10).includes('I-IND-BAD-MIXED'));

  const noAraC = core.evaluate({
    promoters: ['pBAD'], genotype: 'ΔaraC', inducer: 'arabinose',
  });
  assert.ok(codes(noAraC).includes('W-IND-ARAC'));
  const withAraC = core.evaluate({
    promoters: ['pBAD'], genotype: 'ΔaraC', genes: ['araC'], inducer: 'arabinose',
  });
  assert.equal(codes(withAraC).includes('W-IND-ARAC'), false);
});

test('LacI, lacIq, TetR, and the requested signal are not sequence geometry', () => {
  const bare = core.evaluate({ promoters: ['pLac'], strain: 'DH5-alpha' });
  assert.ok(codes(bare).includes('W-IND-LACI'));
  assert.match(byCode(bare, 'W-IND-LACI').message, /10\.1093\/nar\/17\.9\.3469/);
  assert.match(byCode(bare, 'W-IND-LACI').message, /No se afirma que la transcripción sea cero/);
  const supplied = core.evaluate({ promoters: ['pLac'], strain: 'DH5α', genes: ['lacI'] });
  assert.equal(codes(supplied).includes('W-IND-LACI'), false);

  const dh10 = core.evaluate({ promoters: ['pLac'], strain: 'DH10B' });
  assert.ok(codes(dh10).includes('W-IND-LACI'));
  assert.match(byCode(dh10, 'W-IND-LACI').message, /10\.1073\/pnas\.87\.12\.4645/);

  const jm = core.evaluate({ promoters: ['ptac'], strain: 'JM109' });
  assert.equal(codes(jm).includes('W-IND-LACIQ'), false);
  assert.equal(codes(jm).includes('W-IND-LACI'), false);

  const iq = core.evaluate({ promoters: ['pTac'], strain: 'DH5α', genes: ['lacI'] });
  assert.ok(codes(iq).includes('W-IND-LACIQ'));
  assert.equal(codes(iq).includes('W-IND-LACI'), false);
  assert.match(byCode(iq, 'W-IND-LACIQ').message, /10\.1016\/0378-1119\(83\)90222-6/);
  assert.match(byCode(iq, 'W-IND-LACIQ').message, /sin q no cuenta/);

  const tet = core.evaluate({ promoters: ['pTet'], state: 'on', inducer: 'IPTG' });
  assert.ok(codes(tet).includes('W-IND-TETR'));
  assert.ok(codes(tet).includes('E-IND-SIGNAL'));
  assert.match(byCode(tet, 'W-IND-TETR').message, /heurístico/);
  assert.match(byCode(tet, 'W-IND-TETR').message, /10\.1093\/nar\/25\.6\.1203/);
  const tetOk = core.evaluate({
    promoters: ['pTet'], genes: ['TetR'], state: 'on', inducer: 'aTc',
  });
  assert.equal(codes(tetOk).includes('W-IND-TETR'), false);
  assert.equal(codes(tetOk).includes('E-IND-SIGNAL'), false);

  const unknown = core.evaluate({
    promoters: ['pTet'], genes: ['TetR'], state: 'on', inducer: 'doxycycline',
  });
  assert.ok(codes(unknown).includes('E-IND-SIGNAL'));
  assert.ok(codes(unknown).includes('I-IND-UNKNOWN'));

  const off = core.evaluate({
    promoters: ['pLac'], genes: ['LacI'], state: 'off', inducer: 'IPTG',
  });
  assert.deepEqual(codes(off), ['W-IND-OFF']);

  const coupled = core.evaluate({
    promoters: ['pLac', 'pTac'], carbon: 'LB',
  });
  assert.ok(codes(coupled).includes('W-IND-COUPLED'));
  assert.match(byCode(coupled, 'W-IND-COUPLED').message, /no son entradas independientes/i);
  const split = core.evaluate({
    promoters: ['pLac', 'pTet'], genes: ['LacI', 'TetR'], medium: 'LB',
  });
  assert.equal(codes(split).includes('W-IND-COUPLED'), false);

  const gal = core.evaluate({
    promoters: ['pGAL1'], carbon: 'glucose', organism: 'S. cerevisiae',
  });
  assert.ok(codes(gal).includes('W-IND-GAL-GLUCOSE'));
  assert.match(byCode(gal, 'W-IND-GAL-GLUCOSE').message, /10\.1002\/j\.1460-2075\.1991\.tb04901\.x/);
  const bacterial = core.evaluate({
    promoters: ['pGAL1'], carbon: 'glucose', organism: 'E. coli',
  });
  assert.equal(codes(bacterial).includes('W-IND-GAL-GLUCOSE'), false);
  assert.equal(codes(bacterial).includes('I-IND-GAL'), false);
});

test('T7 polymerase, basal lysozyme, and rule 5 do not double-mark pT7', () => {
  const bl21 = core.evaluateSource(src([
    'strain: BL21',
    'promoter: pT7',
    'gene: gfp',
  ]));
  assert.deepEqual(codes(bl21), ['E-IND-T7']);
  assert.equal(bl21.diagnostics[0].severity, 'error');
  assert.match(bl21.diagnostics[0].message, /10\.1016\/0022-2836\(86\)90385-2/);
  assert.equal(/cero|ZERO/i.test(bl21.diagnostics[0].message), false);

  const alias = core.evaluateSource(src([
    'organism: E_coli',
    'promoter: T7',
    'gene: gfp',
  ]));
  assert.ok(codes(alias).includes('E-IND-T7'));

  const owned = core.evaluateSource(src([
    'organism: E_coli',
    'promoter: pT7',
    'gene: gfp',
  ]));
  assert.equal(codes(owned).includes('E-IND-T7'), false);

  const de3 = core.evaluate({ promoters: ['pT7'], strain: 'BL21(DE3)' });
  assert.equal(codes(de3).includes('E-IND-T7'), false);
  assert.ok(codes(de3).includes('W-IND-T7-BASAL'));
  assert.match(byCode(de3, 'W-IND-T7-BASAL').message, /10\.1016\/0076-6879\(90\)85008-C/);
  const lys = core.evaluate({ promoters: ['pT7'], strain: 'BL21(DE3)', genes: ['pLysS'] });
  assert.equal(codes(lys).includes('W-IND-T7-BASAL'), false);

  const t7lac = core.evaluate({ promoters: ['T7lac'], strain: 'BL21(DE3)' });
  assert.ok(codes(t7lac).includes('W-IND-T7-BASAL'));
  assert.ok(codes(t7lac).includes('W-IND-LACIQ'));
  assert.match(byCode(t7lac, 'W-IND-LACIQ').message, /heurístico/);
  const both = core.evaluate({
    promoters: ['pLac', 'pT7'], strain: 'BL21(DE3)', genes: ['LacI'],
  });
  assert.ok(codes(both).includes('W-IND-COUPLED'));
  assert.match(byCode(both, 'W-IND-COUPLED').message, /DE3/);

  const gene = core.evaluate({ promoters: ['pT7'], strain: 'MG1655', genes: ['T7_RNAP'] });
  assert.equal(codes(gene).includes('E-IND-T7'), false);
});

test('comments, imports, and an unread sequence do not change the audit', () => {
  const hidden = core.evaluateSource(src([
    'import { pBAD, pT7 } from "promoters"',
    '// promoter: pT7',
    '/* promoter: pBAD */',
    'organism: E_coli',
    'promoter: pLac',
  ]));
  assert.deepEqual(hidden.promoters.map((item) => item.family), ['lac']);
  assert.deepEqual(hidden.diagnostics, []);

  const withSeq = core.evaluateSource(src([
    'strain: MG1655',
    'promoter: pLac',
    'carbon: glucose',
    'sequence x = "ATGCGATCGATCGTAGC"',
  ]));
  const noSeq = core.evaluateSource(src([
    'strain: MG1655',
    'promoter: pLac',
    'carbon: glucose',
  ]));
  assert.deepEqual(withSeq.diagnostics, noSeq.diagnostics);
  assert.equal(Object.prototype.hasOwnProperty.call(withSeq, 'sequence'), false);

  [null, undefined, 3, '', '   ', '{{{', 'promoter:'].forEach((input) => {
    const result = core.evaluateSource(input);
    assert.ok(Array.isArray(result.diagnostics));
  });
  assert.deepEqual(core.evaluateSource('promoter: J23100\norganism: E_coli').diagnostics, []);
});

test('the same input is the same report', () => {
  const text = src([
    'strain: DH5α',
    'promoter: pBAD',
    'inducer: arabinose',
    'state: on',
    'uniform: yes',
  ]);
  assert.deepEqual(core.evaluateSource(text), core.evaluateSource(text));
});

test('repository examples stay quiet except the declared glucose medium and the K-12 T7 cassette', () => {
  const root = path.join(__dirname, '../..');
  const quiet = [
    'examples/gui-repressilator/repressilator-canvas.bio',
    'examples/repressilator/repressilator.bio',
    'examples/hello-biology.bio',
    'examples/crispr-biosafety/designs/egfp-guide.bio',
    'examples/crispr-biosafety/designs/egfp-guide-ccdb.bio',
    'examples/test-extension.bio',
  ];
  quiet.forEach((rel) => {
    const report = core.evaluateSource(fs.readFileSync(path.join(root, rel), 'utf8'));
    assert.deepEqual(report.diagnostics, [], rel);
  });

  const canvas = fs.readFileSync(path.join(root, 'examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const canvasReport = core.evaluateSource(canvas);
  assert.ok(canvasReport.promoters.some((item) => item.family === 'lac'));
  assert.ok(canvasReport.promoters.some((item) => item.family === 'tet'));

  const demo = core.evaluateSource(fs.readFileSync(path.join(root, 'examples/DEMO-complete-circuit.bioscript'), 'utf8'));
  assert.deepEqual(codes(demo), ['W-IND-LAC-GLUCOSE', 'W-IND-BAD-GLUCOSE']);
  demo.diagnostics.forEach((item) => assert.equal(item.severity, 'warning'));
  assert.ok(demo.heuristics.includes('carbon-from-medium'));
  assert.ok(demo.heuristics.includes('mg1655-wildtype'));

  const lsp = fs.readFileSync(path.join(root, 'examples/test-lsp-real.bio'), 'utf8');
  const lspReport = core.evaluateSource(lsp);
  assert.deepEqual(codes(lspReport), ['E-IND-T7']);
  const t7Line = lsp.split('\n').findIndex((line) => /promoter\s+pT7/.test(line)) + 1;
  assert.equal(lspReport.diagnostics[0].line, t7Line);

  const parts = fs.readFileSync(path.join(root, 'web-demo/public/webviews/parts.json'), 'utf8');
  ['InductionLogic', 'E-IND-T7', 'W-IND-LAC-GLUCOSE', 'induction-logic-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });
  function walk(dir, out) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(bio|bioscript)$/i.test(entry.name)) out.push(full);
    });
    return out;
  }
  walk(path.join(root, 'examples'), []).forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes('E-IND-T7'), false, file);
    assert.equal(text.includes('InductionLogic'), false, file);
  });
});

test('diagnostics rule 22 publishes BL21 without DE3 and stays silent on the canvas', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const bl21 = src([
    'strain: BL21',
    'promoter: pT7',
    'gene: gfp',
  ]);
  const markers = diag.runDiagnostics(bl21).filter((item) => item.source === 'InductionLogic');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'E-IND-T7');
  assert.equal(markers[0].severity, 'error');
  assert.equal(markers[0].startLine, 2);
  assert.equal(diag.runDiagnostics(bl21).some((item) => item.code === 'T7_MISSING_RNAP'), false);

  const owned = src([
    'circuit Owned {',
    '  organism: E_coli',
    '  promoter: pT7',
    '  gene: gfp',
    '}',
  ]);
  const ownedMarkers = diag.runDiagnostics(owned);
  assert.ok(ownedMarkers.some((item) => item.code === 'T7_MISSING_RNAP'));
  assert.equal(ownedMarkers.some((item) => item.code === 'E-IND-T7'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/induction-logic-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const changelog = fs.readFileSync(path.join(__dirname, '../../CHANGELOG.md'), 'utf8');
  assert.match(changelog, /induction-logic-core\.js/);
  assert.match(changelog, /SynBio-Studio-1\.1\.0-Windows-x64-Setup\.exe/);
  assert.match(changelog, /17 de noviembre de 2026/);
});
