import { strict as assert } from 'assert';
import fs from 'fs';
import path from 'path';
import { translateBlock, translateLine } from '../../locale';

function repoRoot(): string {
  let dir = __dirname;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(dir, 'web-demo', 'public', 'webviews', 'locale.js'))) return dir;
    dir = path.dirname(dir);
  }
  throw new Error('repo root not found from ' + __dirname);
}

const SPANISH_WORD = new Set(
  'analisis analisis circuito circuitos secuencia secuencias plasmido linea lineas diagnostico diagnosticos huesped anotacion pocillo pocillos vacio oraculo hipotesis envoltura citoplasma nucleoide induccion tamano cuaderno experimento experimentos operones contencion configuracion archivo archivos entorno construccion marcadores variante esquematico metabolitos proteina proteinas moleculas periodo investigacion enzimatico metabolico robotico segmentacion optimizacion modulos operacion promotor promotores terminador terminadores bioseguridad protocolo protocolos observacion ensamblaje enzimas interactivo propietarios gatillo organismo organismos chasis ajustes paneles celulas celula bacterias levaduras vacuola mitocondria mitocondrias flagelos nucleo traduccion compilar localizar herramienta proyecto idioma descargar reintentar anadir siguiente recomendada recomendado objetivo flujo flujos diseno guardar abrir buscar pieza piezas nodo nodos rama ramas etiqueta resultado resultados paso pasos modos modo curados curado cientifica orientativo laboratorio aminoacidos nucleotidos glucolisis represion activacion ubicacion regulacion oscilacion clasificar fragmentos inestabilidad silenciamiento sobrecarga inserto hallazgo hallazgos especies interacciones reacciones prediccion confianza verificacion clonacion colonias ficha rutas para con del una este esta estos estas tambien aqui donde cuando sobre entre hacia desde hasta porque aunque cual cuales puede pueden debe deben estan sera clic pulsa selecciona seleccionar confirma muestra calcula escribe importa exportar elimina restaura valida advertencia aviso fallo fallos laboratorio silvestre anotacion vacio'.split(/\s+/),
);

function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function stillSpanish(value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  if (/[áéíóúñ¿¡]/i.test(text)) return true;
  const words = fold(text).match(/[a-z]+/g) || [];
  return words.some(word => SPANISH_WORD.has(word));
}

function decode(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function pushLine(lines: string[], value: string) {
  for (const line of value.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^(?:\/\/|\/\*)/.test(trimmed)) continue;
    if (/event\.data|function |=>|querySelector|class=|<\/|<[a-zA-Z]|&&|var\(--|const |let |var |\+ '|'\s*\+/.test(trimmed)) continue;
    if (/^[a-z0-9_.:/-]+$/i.test(trimmed) && !/[áéíóúñ]/i.test(trimmed)) continue;
    lines.push(trimmed);
  }
}

function htmlLines(html: string): string[] {
  const visible = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const lines: string[] = [];
  const text = />([^<]+)</g;
  let match: RegExpExecArray | null;
  while ((match = text.exec(visible))) pushLine(lines, decode(match[1]));
  const attr = /(?:placeholder|title|aria-label|alt)="([^"]+)"/g;
  while ((match = attr.exec(visible))) pushLine(lines, decode(match[1]));
  const title = /<title>([^<]*)<\/title>/i.exec(html);
  if (title) pushLine(lines, decode(title[1]));
  const scripts = html.match(/<script[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const str = /(['"])((?:\\.|(?!\1)[^\\]){3,500})\1/g;
    while ((match = str.exec(script))) {
      const raw = match[2].replace(/\\n/g, '\n').replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\t/g, '\t');
      if (raw.includes('${')) continue;
      if (raw.includes('<')) {
        for (const line of htmlLines(raw)) lines.push(line);
        continue;
      }
      pushLine(lines, raw);
    }
  }
  return lines;
}

function jsxText(source: string): string[] {
  const lines: string[] = [];
  const text = />([^<>{}\n]+)</g;
  let match: RegExpExecArray | null;
  while ((match = text.exec(source))) pushLine(lines, match[1]);
  const state = /useState\(\s*(['"])((?:\\.|(?!\1)[^\\]){2,400})\1/g;
  while ((match = state.exec(source))) {
    pushLine(lines, match[2].replace(/\\n/g, '\n').replace(/\\'/g, "'"));
  }
  return lines;
}

suite('English web preview', () => {
  const root = repoRoot();

  test('the preview phrase map and line rules are the same files the webviews load', () => {
    const pairs = [
      ['client/src/en-phrases.json', 'web-demo/public/webviews/en-phrases.json'],
      ['client/src/en-line-rules.json', 'web-demo/public/webviews/en-line-rules.json'],
    ];
    for (const [left, right] of pairs) {
      assert.deepStrictEqual(
        JSON.parse(fs.readFileSync(path.join(root, left), 'utf8')),
        JSON.parse(fs.readFileSync(path.join(root, right), 'utf8')),
      );
    }
  });

  test('the webview locale runtime matches translateLine', () => {
    const runtime = require(path.join(root, 'web-demo/public/webviews/locale.js'));
    const phrases = JSON.parse(fs.readFileSync(path.join(root, 'client/src/en-phrases.json'), 'utf8'));
    const rules = JSON.parse(fs.readFileSync(path.join(root, 'client/src/en-line-rules.json'), 'utf8'));
    const samples = [
      'Mapa',
      'Compilado inverter.bio: sin errores, 1 circuitos, 0 diagnósticos, 3 ms.',
      '7 archivos · rama local main',
      'Visible: sí',
      'Host activo · BCD2',
      'Máx 6 fragmentos',
      'codon bias (1 modos)',
      'A1: vacío',
      '  Posición en secuencia →  ',
    ];
    for (const sample of samples) {
      assert.strictEqual(
        runtime.translateLine(sample, 'en', phrases, rules),
        translateLine(sample, 'en'),
        sample,
      );
    }
  });

  test('locale en leaves no Spanish on the preview surfaces', () => {
    const found = new Map<string, string>();
    const add = (text: string, where: string) => {
      const trimmed = text.trim();
      if (!trimmed || !stillSpanish(trimmed)) return;
      if (!found.has(trimmed)) found.set(trimmed, where);
    };

    const webviews = path.join(root, 'web-demo/public/webviews');
    for (const file of fs.readdirSync(webviews)) {
      if (!file.endsWith('.html')) continue;
      const html = fs.readFileSync(path.join(webviews, file), 'utf8');
      for (const line of htmlLines(html)) add(line, file);
    }
    const trees = JSON.parse(fs.readFileSync(path.join(webviews, 'trees.json'), 'utf8'));
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const record = node as { label?: unknown; description?: unknown };
      if (typeof record.label === 'string') add(record.label, 'trees.json');
      if (typeof record.description === 'string') add(record.description, 'trees.json');
      for (const value of Object.values(node as Record<string, unknown>)) {
        if (value && typeof value === 'object') walk(value);
      }
    };
    walk(trees);
    const index = JSON.parse(fs.readFileSync(path.join(webviews, 'index.json'), 'utf8')) as Array<{ title?: string }>;
    for (const item of index) if (item.title) add(item.title, 'index.json');

    const walkDir = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkDir(full);
        else if (entry.name.endsWith('.tsx')) {
          const source = fs.readFileSync(full, 'utf8');
          for (const line of jsxText(source)) add(line, path.relative(root, full));
        }
      }
    };
    walkDir(path.join(root, 'web-demo/src'));
    const model = fs.readFileSync(path.join(root, 'web-demo/src/lib/studio-model.ts'), 'utf8');
    const quoted = /(['"])((?:\\.|(?!\1)[^\\]){2,240})\1/g;
    let match: RegExpExecArray | null;
    while ((match = quoted.exec(model))) {
      if (/^[a-z0-9_-]+$/.test(match[2])) continue;
      add(match[2], 'studio-model.ts');
    }

    const dynamic = [
      '42 líneas · GC en ANALYSIS',
      '3 unidades de transcripción',
      'inverter: 4 piezas, ATP 1.5',
      'tetR guardado en la biblioteca local.',
      'pAm no tiene equivalente en el catálogo.',
      'pAm reemplazado por pTet.',
      'Handoff «Inversor TetR» → diseñador. Score 0.50.',
      '12:00:00 Nodo detenido. Reanudar para compilar.',
      '12:00:00 Compilar diseño · ningún script activo',
      'gfp: no hay secuencia de catálogo que mutar. pAm y T7ptac están en ese caso.',
      'Mutación puntual in silico gfp',
      'traducción MST → CST',
      'Panel del cliente: synbio.partsLibrary',
      'synbio.foo: este comando del árbol no tiene panel HTML en client/ ni un motor de navegador distinto de los ya abiertos. No se simula un resultado.',
      'L. ENZIMÁTICO: no hay red de instrumentos. El simulador local sigue disponible.',
      'A1: vacío',
      'PDB 1ABC no encontrado',
      'No está python',
      'diseno',
      'programa',
      'envoltura',
      'Laboratorio',
      'Compilar inverter.bio',
      'J23101-B0034-tetR-B0015 expresa TetR de forma constitutiva.',
      'Lab configurado: BSL-1 · Select Agent: ⚠️ SÍ · Dual-Use: ✅ NO',
      '🦠 Organismos Detectados (3)',
      '... y 12 cambios más',
    ];
    for (const line of dynamic) add(line, 'dynamic');

    const leaks: string[] = [];
    for (const [text, where] of found) {
      const translated = translateBlock(text, 'en');
      if (stillSpanish(translated)) leaks.push(`${where}: ${JSON.stringify(text)} -> ${JSON.stringify(translated)}`);
    }
    assert.deepStrictEqual(leaks, []);
  });

  test('Spanish locale keeps the source string', () => {
    assert.strictEqual(translateLine('Diseño Genético', 'es'), 'Diseño Genético');
    assert.strictEqual(translateBlock('Host activo · BCD2', 'es'), 'Host activo · BCD2');
  });
});
