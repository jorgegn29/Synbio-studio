const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/plasmid-coexistence-core.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function design(blocks, hostLine) {
  return src([
    hostLine || 'organism: E_coli',
  ].concat(blocks));
}

const TWO = function (originA, markerA, originB, markerB, host) {
  return design([
    'plasmid Alpha {',
    '  origin: ' + originA,
    '  marker: ' + markerA,
    '}',
    'plasmid Beta {',
    '  origin: ' + originB,
    '  marker: ' + markerB,
    '}',
  ], host || 'organism: E_coli');
};

test('the cited measurements stay quotations and are not cutoffs', () => {
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/plasmid-coexistence-core.js'), 'utf8');
  assert.match(core.CHANG, /18/);
  assert.match(core.CHANG, /Tabla 4/);
  assert.match(core.CHANG, /no un umbral/);
  assert.match(core.CHANG, /10\.1128\/jb\.134\.3\.1141-1156\.1978/);
  assert.match(core.BIRD, /980/);
  assert.match(core.SELZER, /105/);
  assert.match(core.SELZER, /294 y 524/);
  assert.match(core.KEGGINS, /50/);
  assert.match(core.KEGGINS, /no un umbral/);
  assert.equal(/[<>]=?\s*\b(18|50)\b/.test(file), false);
  assert.equal(/\b(18|50)\b\s*[<>]=?/.test(file), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('createLock'), false);
  assert.equal(core.group('ColE1').id === core.group('p15A').id, false);
  assert.equal(core.resolveOrigin('pUC19').id, 'ColE1');
  assert.equal(core.resolveOrigin('pUC19').heuristic, null);
  assert.equal(core.resolveOrigin('p15A').id, 'p15A');
  assert.equal(core.resolveOrigin('pET28a').heuristic, 'pet-suffix');
  assert.equal(core.resolveMarker('TetR').reason, 'repressor');
  assert.equal(core.resolveMarker('tetA').classId, 'tet');
  assert.equal(core.classifyHost('Escherichia coli').species, 'ecoli');
  assert.equal(core.classifyHost('yeast').genericYeast, true);
  assert.equal(core.classifyHost('S. cerevisiae').genericYeast, false);
});

test('two ColE1 plasmids are incompatible and p15A is the cited exception', () => {
  const clash = core.evaluateSource(TWO('pUC19', 'AmpR', 'pBR322', 'KanR'));
  assert.ok(codes(clash).includes('E-COEX-INC'));
  assert.equal(codes(clash).includes('W-COEX-MARKER'), false);
  assert.match(clash.diagnostics.find((item) => item.code === 'E-COEX-INC').message, /Tomizawa/);
  assert.match(clash.diagnostics.find((item) => item.code === 'E-COEX-INC').message, /p15A/);
  assert.equal(codes(clash).includes('I-COEX-PAIR'), false);

  const sameMarker = core.evaluateSource(TWO('pUC', 'AmpR', 'pUC18', 'AmpR'));
  assert.ok(codes(sameMarker).includes('E-COEX-INC'));
  assert.ok(codes(sameMarker).includes('W-COEX-MARKER'));
  assert.match(sameMarker.diagnostics.find((item) => item.code === 'W-COEX-MARKER').message, /Sutcliffe/);

  const ok = core.evaluateSource(TWO('pUC19', 'AmpR', 'p15A', 'KanR'));
  assert.equal(codes(ok).includes('E-COEX-INC'), false);
  assert.ok(codes(ok).includes('I-COEX-PAIR'));
  const pair = ok.diagnostics.find((item) => item.code === 'I-COEX-PAIR');
  assert.match(pair.message, /18/);
  assert.match(pair.message, /Chang/);
  assert.match(pair.message, /Bird/);
  assert.match(pair.message, /Selzer/);
  assert.match(pair.message, /No es un certificado/);

  const carb = core.evaluateSource(TWO('pUC', 'AmpR', 'pACYC184', 'CarbR'));
  assert.equal(codes(carb).includes('E-COEX-INC'), false);
  assert.ok(codes(carb).includes('W-COEX-MARKER'));
  assert.ok(codes(carb).includes('I-COEX'));
  assert.ok(carb.heuristics.includes('carbenicillin-class'));

  const uncited = core.evaluateSource(TWO('pUC19', 'AmpR', 'pSC101', 'CmR'));
  assert.equal(codes(uncited).includes('E-COEX-INC'), false);
  assert.equal(codes(uncited).includes('I-COEX-PAIR'), false);
  assert.ok(codes(uncited).includes('I-COEX-UNCITED'));
  assert.match(uncited.diagnostics.find((item) => item.code === 'I-COEX-UNCITED').message, /no se certifica/);
});

test('a shuttle uses only the origin of the declared host', () => {
  const yeast = core.evaluateSource(src([
    'plasmid Shuttle {',
    '  host: S_cerevisiae',
    '  origin: pUC19',
    '  origin: 2micron',
    '  marker: URA3',
    '}',
  ]));
  assert.equal(codes(yeast).includes('E-COEX-HOST'), false);
  assert.ok(codes(yeast).includes('I-COEX-SHUTTLE'));
  assert.equal(codes(yeast).includes('W-COEX-SELECT'), false);

  const twoYeast = core.evaluateSource(src([
    'host: "S. cerevisiae"',
    'plasmid One { origin: pUC origin: 2micron marker: URA3 }',
    'plasmid Two { origin: pBR322 origin: 2micron marker: LEU2 }',
  ]));
  assert.equal(codes(twoYeast).includes('E-COEX-INC'), false);
  assert.ok(codes(twoYeast).includes('W-COEX-INC'));
  assert.match(twoYeast.diagnostics.find((item) => item.code === 'W-COEX-INC').message, /Futcher/);

  const twoColi = core.evaluateSource(src([
    'organism: E_coli',
    'plasmid One { origin: pUC origin: 2micron marker: AmpR }',
    'plasmid Two { origin: pBR322 origin: 2micron marker: KanR }',
  ]));
  assert.ok(codes(twoColi).includes('E-COEX-INC'));
  assert.equal(codes(twoColi).includes('W-COEX-INC'), false);
});

test('host range follows the paper that actually ran the replicon', () => {
  const yeastOnly = core.evaluateSource(src([
    'plasmid Bare { host: S_cerevisiae origin: ColE1 marker: AmpR }',
  ]));
  assert.ok(codes(yeastOnly).includes('E-COEX-HOST'));
  assert.match(yeastOnly.diagnostics.find((item) => item.code === 'E-COEX-HOST').message, /Beggs/);

  const subtilis = core.evaluateSource(src([
    'plasmid Bare { host: "B. subtilis" origin: pBR322 marker: AmpR }',
  ]));
  assert.ok(codes(subtilis).includes('E-COEX-HOST'));
  assert.match(subtilis.diagnostics.find((item) => item.code === 'E-COEX-HOST').message, /Ehrlich/);

  const coliTwoMicron = core.evaluateSource(src([
    'plasmid Yep { host: E_coli origin: 2micron marker: AmpR }',
  ]));
  assert.ok(codes(coliTwoMicron).includes('E-COEX-HOST'));

  const ub = core.evaluateSource(src([
    'plasmid Gram { host: "B. subtilis" origin: pUB110 marker: KanR }',
  ]));
  assert.equal(codes(ub).includes('E-COEX-HOST'), false);
  assert.equal(codes(ub).includes('W-COEX-HOST'), false);
  assert.match(core.KEGGINS, /50 copias por cromosoma/);

  const ubColi = core.evaluateSource(src([
    'plasmid Gram { host: E_coli origin: pUB110 marker: KanR }',
  ]));
  assert.ok(codes(ubColi).includes('E-COEX-HOST'));
  assert.match(ubColi.diagnostics.find((item) => item.code === 'E-COEX-HOST').message, /Keggins/);

  const putidaQ = core.evaluateSource(src([
    'plasmid Wide { host: "P. putida" origin: RSF1010 marker: KanR }',
  ]));
  assert.equal(codes(putidaQ).includes('E-COEX-HOST'), false);
  assert.equal(codes(putidaQ).includes('W-COEX-HOST'), false);

  const putidaCol = core.evaluateSource(src([
    'plasmid Narrow { host: "P. putida" origin: ColE1 marker: AmpR }',
  ]));
  assert.equal(codes(putidaCol).includes('E-COEX-HOST'), false);
  assert.ok(codes(putidaCol).includes('W-COEX-HOST'));
  assert.match(putidaCol.diagnostics.find((item) => item.code === 'W-COEX-HOST').message, /no se afirma que falle/i);
  assert.match(putidaCol.diagnostics.find((item) => item.code === 'W-COEX-HOST').message, /Bagdasarian/);

  const bbr = core.evaluateSource(src([
    'plasmid Bordetella { host: "Pseudomonas putida" origin: pBBR1 marker: KanR }',
  ]));
  assert.equal(codes(bbr).includes('W-COEX-HOST'), false);

  const bbrA = core.evaluateSource(src([
    'plasmid Other { host: "P. aeruginosa" origin: pBBR1 marker: KanR }',
  ]));
  assert.ok(codes(bbrA).includes('W-COEX-HOST'));
  assert.match(bbrA.diagnostics.find((item) => item.code === 'W-COEX-HOST').message, /Antoine/);

  const inc = core.evaluateSource(TWO('RK2', 'AmpR', 'pBBR1MCS', 'KanR', 'organism: E_coli'));
  assert.equal(codes(inc).includes('E-COEX-INC'), false);
  assert.ok(codes(inc).includes('I-COEX-PAIR'));

  const sv40 = core.evaluateSource(src([
    'plasmid Viral { host: HEK293 origin: SV40 marker: NeoR }',
  ]));
  assert.equal(codes(sv40).includes('E-COEX-HOST'), false);
  assert.ok(sv40.heuristics.includes('mammal-sv40'));
  assert.match(sv40.diagnostics.map((item) => item.message).join('\n'), /antígeno T/);
});

test('selection classes, missing markers, and TetR stay distinct', () => {
  const bare = core.evaluateSource(src([
    'organism: E_coli',
    'plasmid Alpha { origin: pUC marker: AmpR }',
    'plasmid Beta { origin: p15A }',
  ]));
  assert.ok(codes(bare).includes('W-COEX-SELECT'));
  assert.match(bare.diagnostics.find((item) => item.code === 'W-COEX-SELECT').message, /heurístico/);
  assert.ok(bare.heuristics.includes('unselected-plasmid'));

  const mls = core.evaluateSource(TWO('pUC', 'erythromycin', 'p15A', 'clindamycin'));
  assert.ok(codes(mls).includes('W-COEX-MARKER'));
  assert.match(mls.diagnostics.find((item) => item.code === 'W-COEX-MARKER').message, /Horinouchi/);

  const g418 = core.evaluateSource(TWO('pUC', 'KanR', 'p15A', 'G418'));
  assert.ok(codes(g418).includes('W-COEX-MARKER'));
  assert.match(g418.diagnostics.find((item) => item.code === 'W-COEX-MARKER').message, /Beck|Jimenez/);

  const strep = core.evaluateSource(TWO('pUC', 'SpecR', 'p15A', 'StrepR'));
  assert.ok(codes(strep).includes('W-COEX-MARKER'));
  assert.match(strep.diagnostics.find((item) => item.code === 'W-COEX-MARKER').message, /No se afirma que estos dos tokens/);

  const tet = core.evaluateSource(src([
    'organism: E_coli',
    'plasmid Alpha { origin: pUC marker: TetR }',
    'plasmid Beta { origin: p15A marker: KanR }',
  ]));
  assert.ok(codes(tet).includes('I-COEX'));
  assert.match(tet.diagnostics.map((item) => item.message).join('\n'), /TetR/);
  assert.equal(codes(tet).filter((code) => code === 'W-COEX-MARKER').length, 0);

  const yeastMarker = core.evaluateSource(src([
    'plasmid Aux { host: E_coli origin: pUC marker: URA3 }',
  ]));
  assert.ok(codes(yeastMarker).includes('W-COEX-SELECT'));
  assert.match(yeastMarker.diagnostics.find((item) => item.code === 'W-COEX-SELECT').message, /Rose/);

  const declared = core.evaluateSource(src([
    'organism: E_coli',
    'auxotroph: ura3',
    'plasmid Aux { origin: pUC marker: URA3 }',
  ]));
  assert.equal(codes(declared).includes('W-COEX-SELECT'), false);

  const cen = core.evaluateSource(src([
    'host: S_cerevisiae',
    'plasmid A { origin: CEN marker: URA3 }',
    'plasmid B { origin: YCp marker: LEU2 }',
  ]));
  assert.equal(codes(cen).includes('E-COEX-INC'), false);
  assert.equal(codes(cen).includes('W-COEX-INC'), false);
  assert.ok(codes(cen).includes('I-COEX-SAMEWEAK'));
});

test('the parser ignores comments, notes, gene names, and a single healthy plasmid', () => {
  const quiet = core.evaluateSource(src([
    'organism: E_coli',
    'plasmid Only {',
    '  origin: pUC19',
    '  marker: AmpR',
    '  note: "origin: p15A"',
    '  gene: TetR',
    '}',
  ]));
  assert.deepEqual(quiet.diagnostics, []);
  assert.equal(quiet.molecules.length, 1);
  assert.equal(quiet.molecules[0].origins.length, 1);

  const commented = core.evaluateSource(src([
    'organism: E_coli',
    '// plasmid Fake { origin: pUC marker: AmpR }',
    '/* origin: pBR322 */',
    'plasmid Real { origin: p15A marker: KanR }',
  ]));
  assert.equal(commented.molecules.length, 1);
  assert.equal(commented.molecules[0].name, 'Real');
  assert.deepEqual(commented.diagnostics, []);

  const chassis = core.evaluateSource(src([
    'chassis Lab: Host {',
    '  organism: "Escherichia coli"',
    '}',
    'plasmid Alpha { origin: pUC marker: AmpR }',
    'plasmid Beta { origin: p15A marker: CmR }',
  ]));
  assert.equal(codes(chassis).includes('E-COEX-INC'), false);
  assert.ok(codes(chassis).includes('I-COEX-PAIR'));
  assert.equal(chassis.molecules[0].host.species, 'ecoli');

  const splitHosts = core.evaluateSource(src([
    'plasmid Alpha { host: E_coli origin: pUC marker: AmpR }',
    'plasmid Beta { host: S_cerevisiae origin: pUC marker: URA3 }',
  ]));
  assert.equal(codes(splitHosts).includes('E-COEX-INC'), false);
  assert.ok(codes(splitHosts).includes('E-COEX-HOST'));
  assert.ok(codes(splitHosts).includes('I-COEX'));

  const unknown = core.evaluateSource(src([
    'organism: E_coli',
    'plasmid Mystery { origin: notARealOri marker: AmpR }',
  ]));
  assert.ok(codes(unknown).includes('I-COEX'));
  assert.equal(unknown.molecules[0].origins[0].group, null);
  assert.equal(codes(unknown).includes('E-COEX-INC'), false);

  const cellfree = core.evaluateSource(src([
    'host: TX-TL',
    'plasmid Lysate { origin: pUC marker: AmpR }',
  ]));
  assert.deepEqual(codes(cellfree), ['I-COEX']);
  assert.match(cellfree.diagnostics[0].message, /extracto/);

  const again = core.evaluateSource(TWO('pUC19', 'AmpR', 'p15A', 'KanR'));
  const once = core.evaluateSource(TWO('pUC19', 'AmpR', 'p15A', 'KanR'));
  assert.deepEqual(again, once);
  assert.deepEqual(core.evaluateSource(''), { version: 1, molecules: [], diagnostics: [], heuristics: [] });
  assert.deepEqual(core.evaluateSource(null), { version: 1, molecules: [], diagnostics: [], heuristics: [] });
});

test('the repressilator and the parts catalog stay free of this audit', () => {
  const root = path.join(__dirname, '../..');
  const canvas = fs.readFileSync(path.join(root, 'examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const hello = fs.readFileSync(path.join(root, 'examples/hello-biology.bio'), 'utf8');
  assert.deepEqual(core.evaluateSource(canvas).diagnostics, []);
  assert.deepEqual(core.evaluateSource(hello).diagnostics, []);

  function walk(dir, out) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(bio|bioscript)$/i.test(entry.name)) out.push(full);
    });
    return out;
  }
  walk(path.join(root, 'examples'), []).forEach((file) => {
    const report = core.evaluateSource(fs.readFileSync(file, 'utf8'));
    assert.equal(Array.isArray(report.diagnostics), true, file);
  });

  const parts = fs.readFileSync(path.join(root, 'web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(parts.includes('E-COEX'), false);
  assert.equal(parts.includes('PlasmidCoexistence'), false);
  assert.equal(parts.includes('SnapGene'), false);
  assert.equal(parts.includes('Benchling'), false);
});

test('diagnostics rule 20 publishes the clash and stays silent on the canvas', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(TWO('pUC19', 'AmpR', 'pET28a', 'KanR')).filter((item) => item.source === 'PlasmidCoex');
  assert.equal(markers.length > 0, true);
  assert.equal(markers[0].code, 'E-COEX-INC');
  assert.equal(markers[0].severity, 'error');
  assert.match(markers.map((item) => item.message).join('\n'), /pET/);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.deepEqual(diag.runDiagnostics(canvas).filter((item) => item.source !== 'DiagCoverage'), []);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/plasmid-coexistence-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});
