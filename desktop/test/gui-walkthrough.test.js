const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('vm');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const canvasFile = read('examples/gui-repressilator/repressilator-canvas.bio');
const compilerFile = read('examples/repressilator/repressilator.bio');
const en = read('docs/gui-walkthrough.md');
const es = read('docs/recorrido-gui.md');
const readme = read('README.md');
const changelog = read('CHANGELOG.md');
const menu = read('desktop/main.js');
const html = read('desktop/src/index.html');
const canvasJs = read('desktop/src/panels/circuit-canvas.js');
const appJs = read('desktop/src/panels/app.js');
const outputsJs = read('desktop/src/panels/compiler-outputs-engine.js');
const exportJs = read('desktop/src/panels/tool-panels-ext.js');
const forensicsJs = read('desktop/src/panels/construct-forensics-workbench.js');
const engineJs = read('desktop/src/panels/sbol-visual-engine.js');

const docs = [en, es];

function loadVisual() {
  const context = vm.createContext({
    window: {},
    console,
    setTimeout,
    clearTimeout,
  });
  context.globalThis = context;
  vm.runInContext(engineJs, context, { filename: 'sbol-visual-engine.js' });
  return context.window.SBOLVisual;
}

function sliceBetween(source, startMark, endMark) {
  const start = source.indexOf(startMark);
  const end = source.indexOf(endMark, start + startMark.length);
  assert.ok(start >= 0, `missing ${startMark}`);
  assert.ok(end > start, `missing ${endMark} after ${startMark}`);
  return source.slice(start, end);
}

function loadExportReaders() {
  const chunk = [
    sliceBetween(exportJs, 'function getEditorSequence()', 'function fragmentScreenFromEditor()'),
    sliceBetween(exportJs, 'function mapPartRole(', 'function buildExportPayload('),
  ].join('\n');
  const context = vm.createContext({
    window: {
      _synbioState: {
        editor: { getValue: () => canvasFile },
      },
    },
  });
  vm.runInContext(`${chunk}\nthis.api = { getEditorSequence, collectExportParts, exportPartsToSbolComponents };`, context);
  return context.api;
}

function assertPySbol3(xml) {
  const file = path.join(os.tmpdir(), `synbio-canvas-export-${process.pid}.sbol.xml`);
  fs.writeFileSync(file, xml);
  const probe = spawnSync('python3', ['-c', 'import sbol3'], { encoding: 'utf8' });
  if (probe.status !== 0) {
    if (process.env.CI) assert.fail(`pySBOL3 is not importable in CI\n${probe.stderr}`);
    return;
  }
  const script = [
    'import sbol3, sys',
    'doc = sbol3.Document()',
    "doc.read(sys.argv[1], 'xml')",
    'report = doc.validate()',
    'errs = [str(err) for err in report.errors]',
    "sys.stderr.write('\\n'.join(errs))",
    'sys.exit(1 if errs else 0)',
  ].join('\n');
  const run = spawnSync('python3', ['-c', script, file], { encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
}

const visual = loadVisual();
const canvasDesign = visual.parseBioScript(canvasFile);
const compilerDesign = visual.parseBioScript(compilerFile);
const diagnostics = require('../src/panels/bio-diagnostics-engine.js');
const glyphs = require('../src/panels/sbol-visual-glyphs-core.js');
const sbol = require('../src/panels/sbol-export.js');
const forensics = require('../src/panels/construct-forensics-core.js');

test('canvas file is the Elowitz ring the desktop parser draws', () => {
  assert.ok(canvasDesign);
  assert.equal(canvasDesign.circuits.length, 1);
  const circuit = canvasDesign.circuits[0];
  assert.equal(circuit.name, 'Repressilator');
  assert.equal(circuit.parts.length, 12);
  assert.equal(JSON.stringify(circuit.parts.map((part) => `${part.type}:${part.name}`)), JSON.stringify([
    'promoter:pLambda', 'rbs:B0034', 'gene:LacI', 'terminator:B0015',
    'promoter:pLac', 'rbs:B0034', 'gene:TetR', 'terminator:B0015',
    'promoter:pTet', 'rbs:B0034', 'gene:cI', 'terminator:B0015',
  ]));
  assert.equal(JSON.stringify(circuit.connections), JSON.stringify([
    { from: 'LacI', to: 'pLac', type: 'repression' },
    { from: 'TetR', to: 'pTet', type: 'repression' },
    { from: 'cI', to: 'pLambda', type: 'repression' },
  ]));
  assert.equal(visual.COLORS.promoter, '#3fb950');
  assert.equal(visual.COLORS.rbs, '#58a6ff');
  assert.equal(visual.COLORS.cds, '#d29922');
  assert.equal(visual.COLORS.terminator, '#f85149');
  assert.equal(visual.SO_TERMS.promoter, 'SO:0000167');
  assert.equal(visual.SO_TERMS.rbs, 'SO:0000139');
  assert.equal(visual.SO_TERMS.cds, 'SO:0000316');
  assert.equal(visual.SO_TERMS.terminator, 'SO:0000141');
  assert.equal(visual.GLYPH_REGISTRY.gene.label, 'Gene');
  assert.equal(glyphs.resolve('gene'), 'cds');
  assert.equal(glyphs.geometry('gene').so, 'SO:0000316');
  assert.equal(glyphs.geometry('promoter').primitives[0].points[0].y, 0);
  assert.equal(glyphs.geometry('terminator').primitives[0].points[0].y, 0);
  const cdsTip = glyphs.geometry('cds').primitives[0].points.reduce((best, point) => (
    !best || point.x > best.x ? point : best
  ), null);
  assert.equal(cdsTip.y, 0);
  assert.ok(glyphs.geometry('rbs').primitives[0].points.every((point) => point.y >= 0));

  const glyphTable = sliceBetween(canvasJs, 'const SBOL_GLYPHS = {', 'const PRESET_CIRCUITS');
  assert.equal(/\bgene:\s*\{/.test(glyphTable), false);
  assert.match(canvasJs, /const type = SBOL_GLYPHS\[part\.type\] \? part\.type : 'cds'/);
  assert.match(canvasJs, /Importadas \$\{this\.parts\.length\} partes \(SBOL Visual 3\.0 parser\) ✓/);
  assert.match(canvasJs, /countEl\.textContent = `\$\{this\.parts\.length\} partes/);
  assert.match(canvasJs, /repression: \{ label: 'Represion', glyph: '⊣'/);
});

test('the compiler repressilator file does not become canvas parts', () => {
  assert.ok(compilerDesign);
  assert.equal(compilerDesign.circuits[0].name, 'Repressilator');
  assert.equal(compilerDesign.circuits[0].parts.length, 0);
  assert.ok(compilerDesign.circuits[0].connections.some((link) => (
    link.from === 'pLambda' && link.to === 'B0034' && link.type === 'activation'
  )));
  assert.ok(compilerDesign.circuits[0].connections.some((link) => (
    link.from === 'LacI' && link.to === 'pLac' && link.type === 'repression'
  )));
});

test('canvas diagnostics are coverage only', () => {
  const blocks = diagnostics.parseBlocks(canvasFile);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].name, 'Repressilator');
  assert.equal(blocks[0].organism, 'E_coli');
  assert.deepEqual(blocks[0].promoters.map((item) => item.name), ['pLambda', 'pLac', 'pTet']);
  assert.deepEqual(blocks[0].genes.map((item) => item.name), ['LacI', 'TetR', 'cI']);
  const coverage = require('../src/panels/diagnostic-coverage-core.js').evaluate(canvasFile);
  const markers = diagnostics.runDiagnostics(canvasFile);
  assert.deepEqual(markers.filter((item) => item.source !== 'DiagCoverage'), []);
  assert.equal(markers.some((item) => item.code === 'W-COV'), true);
  assert.equal(markers.some((item) => item.code === 'I-COV'), true);
  assert.match(appJs, /Sin problemas en las \$\{executedChecks\} comprobaciones ejecutadas; \$\{silentChecks\} calladas\./);
  assert.equal(coverage.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 38 calladas.');
});

test('Export Manager writes the canvas repressilator as twelve parts and three inhibitions', () => {
  const readers = loadExportReaders();
  const stripped = canvasFile.replace(/[^ATCGUatcgun]/gi, '').toUpperCase();
  const parts = readers.collectExportParts(canvasFile, stripped);
  assert.equal(parts.declared, true);
  assert.equal(parts.circuitName, 'Repressilator');
  assert.equal(parts.length, 12);
  assert.equal(JSON.stringify(parts.map((part) => part.sequence)), JSON.stringify(Array(12).fill('')));
  assert.equal(JSON.stringify(parts.map((part) => `${part.type}:${part.displayId}`)), JSON.stringify([
    'promoter:pLambda', 'rbs:B0034', 'gene:LacI', 'terminator:B0015',
    'promoter:pLac', 'rbs:B0034_2', 'gene:TetR', 'terminator:B0015_2',
    'promoter:pTet', 'rbs:B0034_3', 'gene:cI', 'terminator:B0015_3',
  ]));
  assert.equal(JSON.stringify(parts.interactions), JSON.stringify([
    { from: 'LacI', to: 'pLac', type: 'repression' },
    { from: 'TetR', to: 'pTet', type: 'repression' },
    { from: 'cI', to: 'pLambda', type: 'repression' },
  ]));
  const components = readers.exportPartsToSbolComponents(parts, stripped);
  const xml = sbol.generateDocument({
    namespace: 'https://synbiohub.org/user/collection/',
    name: 'Repressilator',
    version: '1.0.0',
    components,
  });
  assert.equal(sbol.validateSBOL(xml).valid, true);
  assert.equal((xml.match(/<sbol:SubComponent /g) || []).length, 12);
  assert.equal((xml.match(/<sbol:Sequence /g) || []).length, 0);
  assert.equal(xml.includes('<sbol:elements>'), false);
  assert.equal(xml.includes('EditorSequence'), false);
  assert.equal((xml.match(/SO:0000167/g) || []).length, 3);
  assert.equal((xml.match(/SO:0000139/g) || []).length, 3);
  assert.equal((xml.match(/SO:0000316/g) || []).length, 3);
  assert.equal((xml.match(/SO:0000141/g) || []).length, 3);
  assert.equal((xml.match(/SBO:0000169/g) || []).length, 3);
  assert.match(xml, /<sbol:displayId>inhibition_0<\/sbol:displayId>/);
  assert.match(xml, /<sbol:displayId>inhibition_1<\/sbol:displayId>/);
  assert.match(xml, /<sbol:displayId>inhibition_2<\/sbol:displayId>/);
  assert.match(xml, /sub_LacI/);
  assert.match(xml, /sub_pLac/);
  assertPySbol3(xml);
  assert.match(exportJs, /filename = 'synbio-export\.sbol\.xml'/);
  assert.match(exportJs, /label: '📤 Exportar'/);
  assert.match(exportJs, /title: 'Multi-Format Export Manager'/);
  assert.match(exportJs, /SBOL3 \(\.xml\)/);
  assert.match(exportJs, /Diseño actual/);
  assert.match(exportJs, /Formato de salida/);
  assert.match(exportJs, /Diseño detectado:/);
});

test('arrow chains and let declarations keep the previous export parts', () => {
  const readers = loadExportReaders();
  const chain = readers.collectExportParts('pLambda -> B0034 -> LacI -> B0015\n', 'ATCGATCGATCGAA');
  assert.equal(chain.declared, undefined);
  assert.equal(JSON.stringify(chain.map((part) => part.displayId)), JSON.stringify(['pLambda', 'B0034', 'LacI']));
  assert.equal(JSON.stringify(chain.map((part) => part.sequence)), JSON.stringify(['', '', '']));
  const chainXml = sbol.generateDocument({
    namespace: 'https://synbiohub.org/user/collection/',
    version: '1.0.0',
    components: readers.exportPartsToSbolComponents(chain, 'ATCGATCGATCGAA'),
  });
  assert.equal((chainXml.match(/<sbol:elements>ATCGATCGATCGAA<\/sbol:elements>/g) || []).length, 3);
  assert.equal((chainXml.match(/<sbol:SubComponent /g) || []).length, 0);

  const one = readers.collectExportParts('promoter -> ', 'ATCGATCGATCGAA');
  assert.equal(one.length, 1);
  assert.equal(one[0].displayId, 'promoter');
  assert.equal(one[0].sequence, 'ATCGATCGATCGAA');

  const lets = readers.collectExportParts('let promoter: Promoter = pLac;\nlet marker: Terminator = B0015;\n', 'ATCGATCGATCGAA');
  assert.equal(lets.declared, undefined);
  assert.equal(JSON.stringify(lets.map((part) => `${part.type}:${part.displayId}`)), JSON.stringify(['Promoter:promoter', 'Terminator:marker']));
  assert.equal(JSON.stringify(lets.map((part) => part.sequence)), JSON.stringify(['', '']));

  const fallback = readers.collectExportParts('// notes only\n', 'ATCGATCGATCGAA');
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].displayId, 'EditorSequence');
  assert.equal(fallback[0].sequence, 'ATCGATCGATCGAA');
});

test('the synthetic forensic batch matches the figures in the walkthrough', () => {
  const project = forensics.demo();
  const rows = forensics.run(project);
  assert.equal(project.name, 'Lote de demostración 07');
  assert.equal(project.demo, true);
  assert.deepEqual(project.references.map((item) => item.name), [
    'Diseño A · Reportero',
    'Diseño B · Reportero alternativo',
  ]);
  const byName = Object.fromEntries(rows.map((row, index) => [project.samples[index].name, row]));
  assert.equal(byName['A01 · Origen desplazado'].verdict, 'match');
  assert.deepEqual(byName['A01 · Origen desplazado'].exact, [0]);
  assert.equal(byName['A02 · Hebra inversa'].verdict, 'match');
  assert.equal(byName['A03 · Discrepancia de identidad'].verdict, 'alternate');
  assert.deepEqual(byName['A03 · Discrepancia de identidad'].exact, [1]);
  assert.equal(byName['C01 · Evidencia parcial'].verdict, 'partial');
  assert.deepEqual(byName['C01 · Evidencia parcial'].exact, []);
  const totals = rows.reduce((acc, row) => {
    acc[row.verdict] = (acc[row.verdict] || 0) + 1;
    return acc;
  }, {});
  assert.equal(rows.length, 9);
  assert.equal(project.references.length, 2);
  assert.equal(totals.match, 2);
  assert.equal(totals.alternate, 1);
  assert.equal(totals.partial, 1);
  assert.equal(rows.length - totals.match - totals.alternate, 6);
  assert.match(forensicsJs, /Investigar lote de ejemplo →/);
  assert.match(forensicsJs, /data-cf="demo"/);
  assert.match(forensicsJs, />Datos sintéticos</);
  assert.match(forensicsJs, /Matriz de identidad/);
  assert.match(forensicsJs, /MUESTRAS AUDITADAS/);
  assert.match(forensicsJs, /COINCIDEN CON EL DISEÑO/);
  assert.match(forensicsJs, /COINCIDEN CON OTRO DISEÑO/);
  assert.match(forensicsJs, /REQUIEREN REVISIÓN/);
  assert.match(forensicsJs, /Coincidencia exacta/);
  assert.match(forensicsJs, /Coincide con otra referencia/);
  assert.match(forensicsJs, /Lectura parcial/);
  assert.match(forensicsJs, /Coincidencia exacta con R/);
  assert.match(forensicsJs, /Usar archivo activo/);
});

test('both walkthroughs cite labels that still exist in the window', () => {
  for (const rel of [
    'examples/gui-repressilator/repressilator-canvas.bio',
    'examples/repressilator/repressilator.bio',
  ]) {
    assert.equal(fs.existsSync(path.join(root, rel)), true);
    for (const doc of docs) assert.equal(doc.includes(rel), true, `walkthrough missing ${rel}`);
  }

  const cited = [
    ['Archivo', menu],
    ['Abrir Archivo...', menu],
    ['Abrir Archivo...', html],
    ['Diseñador de Circuitos (Canvas)', menu],
    ['Diseñador de Circuitos (Canvas)', html],
    ['Compilar Circuito', menu],
    ['Exportar SBOL3...', menu],
    ['SBOL Visual Diagram', menu],
    ['circuitCanvasContainer', html],
    ['pane-problems', html],
    ['data-panel="canvas"', html],
    ['data-panel="construct-forensics"', html],
    ['Construct Forensics · Diseño vs. ADN observado', html],
    ['data-tab="problems"', html],
    ['data-tab="sbol-sbml"', html],
    ['SBOL/SBML', html],
    ['SBOL 3.0', html],
    ['Vista: Circuit Designer operativo', appJs],
    ['Open SBOL Visual', outputsJs],
    ['Genetic Circuit Workbench', read('desktop/src/panels/tool-panels.js')],
    ['Hoja de pedido', outputsJs],
    ['Cribado de fragmentos', outputsJs],
    ['sbol-visual-glyphs-core.js', html],
    ['SynBio-Studio-1.1.0-Windows-x64-Setup.exe', readme],
  ];

  for (const doc of docs) {
    for (const [label, source] of cited) {
      assert.equal(doc.includes(label), true, `walkthrough missing ${label}`);
      assert.equal(source.includes(label), true, `source missing ${label}`);
    }
    assert.match(doc, /12 partes/);
    assert.match(doc, /Importadas 12 partes \(SBOL Visual 3\.0 parser\) ✓/);
    assert.match(doc, /Sin problemas en las 3 comprobaciones ejecutadas; 38 calladas\./);
    assert.match(doc, /Diseño detectado: 12 componentes/);
    assert.match(doc, /synbio-export\.sbol\.xml/);
    assert.match(doc, /B0034_2/);
    assert.match(doc, /B0015_3/);
    assert.match(doc, /inhibition_0/);
    assert.match(doc, /SBO:0000169/);
    assert.match(doc, /no sbol:Sequence/);
    assert.match(doc, /Multi-Format Export Manager/);
    assert.match(doc, /Formato de salida/);
    assert.match(doc, /SBOL3 \(\.xml\)/);
    assert.match(doc, /Diseño actual/);
    assert.match(doc, /📤 Exportar/);
    assert.match(doc, /Investigar lote de ejemplo →/);
    assert.match(doc, /Lote de demostración 07/);
    assert.match(doc, /Datos sintéticos/);
    assert.match(doc, /Matriz de identidad/);
    assert.match(doc, /MUESTRAS AUDITADAS\*\* 9/);
    assert.match(doc, /COINCIDEN CON EL DISEÑO\*\* 2/);
    assert.match(doc, /COINCIDEN CON OTRO DISEÑO\*\* 1/);
    assert.match(doc, /REQUIEREN REVISIÓN\*\* 6/);
    assert.match(doc, /A01 · Origen desplazado/);
    assert.match(doc, /A03 · Discrepancia de identidad/);
    assert.match(doc, /C01 · Evidencia parcial/);
    assert.match(doc, /Coincidencia exacta/);
    assert.match(doc, /Coincide con otra referencia/);
    assert.match(doc, /Lectura parcial/);
    assert.match(doc, /Represion/);
    assert.match(doc, /data-cf="demo"/);
  }

  assert.match(readme, /docs\/gui-walkthrough\.md/);
  assert.match(readme, /docs\/recorrido-gui\.md/);
  assert.match(read('desktop/README.md'), /docs\/gui-walkthrough\.md/);
  const unreleased = changelog.slice(changelog.indexOf('## [Unreleased]'), changelog.indexOf('## [1.0.1]'));
  assert.match(unreleased, /docs\/gui-walkthrough\.md/);
  assert.match(unreleased, /examples\/gui-repressilator\/repressilator-canvas\.bio/);
});
