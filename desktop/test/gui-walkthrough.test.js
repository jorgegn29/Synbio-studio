const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('vm');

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
    sliceBetween(exportJs, 'function collectExportParts(', 'function buildExportPayload('),
  ].join('\n');
  const context = vm.createContext({
    window: {
      _synbioState: {
        editor: { getValue: () => canvasFile },
      },
    },
  });
  vm.runInContext(`${chunk}\nthis.api = { getEditorSequence, collectExportParts };`, context);
  return context.api;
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

test('biological diagnostics stay empty for the canvas file', () => {
  const blocks = diagnostics.parseBlocks(canvasFile);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].name, 'Repressilator');
  assert.equal(blocks[0].organism, 'E_coli');
  assert.deepEqual(blocks[0].promoters.map((item) => item.name), ['pLambda', 'pLac', 'pTet']);
  assert.deepEqual(blocks[0].genes.map((item) => item.name), ['LacI', 'TetR', 'cI']);
  assert.deepEqual(diagnostics.runDiagnostics(canvasFile), []);
  assert.match(appJs, /✓ No se detectan problemas en el borrador actual\. Sigue escribiendo para mantener los paneles sincronizados\./);
});

test('Export Manager writes one EditorSequence component for the canvas file', () => {
  const readers = loadExportReaders();
  const sequence = readers.getEditorSequence();
  const stripped = canvasFile.replace(/[^ATCGUatcgun]/gi, '').toUpperCase();
  assert.equal(sequence, stripped);
  assert.ok(sequence.length > 10);
  assert.match(exportJs, /ATGAAAGCGATTATTGGTCTGGGTGCTTACAATGCCGATGGCGTGTCCAAACGTGGCGCACTGAATACCTTCCTGGCCACCCTGTCCATGAAGCTGTTTGATGTC/);
  assert.notEqual(sequence, 'ATGAAAGCGATTATTGGTCTGGGTGCTTACAATGCCGATGGCGTGTCCAAACGTGGCGCACTGAATACCTTCCTGGCCACCCTGTCCATGAAGCTGTTTGATGTC');
  const named = readers.collectExportParts(canvasFile, '');
  assert.equal(JSON.stringify(named), '[]');
  const withSequence = JSON.parse(JSON.stringify(readers.collectExportParts(canvasFile, sequence)));
  assert.deepEqual(withSequence, [{ displayId: 'EditorSequence', type: 'CDS', sequence }]);
  const xml = sbol.generateDocument({
    namespace: 'https://synbiohub.org/user/collection/',
    name: 'synbio_export',
    version: '1.0.0',
    components: withSequence.map((part) => ({
      displayId: part.displayId,
      name: part.displayId,
      type: 'dna',
      role: 'cds',
      sequence: part.sequence,
    })),
  });
  const ids = [...xml.matchAll(/<sbol:displayId>([^<]+)<\/sbol:displayId>/g)].map((match) => match[1]);
  assert.deepEqual(ids, ['EditorSequence_seq', 'EditorSequence']);
  assert.match(xml, new RegExp(`<sbol:elements>${sequence}</sbol:elements>`));
  assert.equal(xml.includes('pLambda'), false);
  assert.match(exportJs, /Sin partes estructuradas — se exporta secuencia del editor/);
  assert.match(exportJs, /filename = 'synbio-export\.sbol\.xml'/);
  assert.match(exportJs, /label: '📤 Exportar'/);
  assert.match(exportJs, /title: 'Multi-Format Export Manager'/);
  assert.match(exportJs, /SBOL3 \(\.xml\)/);
  assert.match(exportJs, /Diseño actual/);
  assert.match(exportJs, /Formato de salida/);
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
    assert.match(doc, /✓ No se detectan problemas en el borrador actual\. Sigue escribiendo para mantener los paneles sincronizados\./);
    assert.match(doc, /Sin partes estructuradas — se exporta secuencia del editor/);
    assert.match(doc, /synbio-export\.sbol\.xml/);
    assert.match(doc, /EditorSequence/);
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
