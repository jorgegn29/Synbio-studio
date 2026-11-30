/* ============================================================================
   SynBio Studio — Fold Service (fold-service.js)

   Un único proceso que expone el motor de Fold Studio por dos transportes:

     --stdio   Servidor MCP (Model Context Protocol) sobre JSON-RPC 2.0.
               Lo pueden consumir Cursor, Claude Desktop o cualquier
               cliente MCP para predecir y analizar estructuras.

     --http    Servidor REST local en 127.0.0.1:8766, que es lo que consume
               SynBio Studio desde el renderer a través de fetchUrl.

   Ambos modos comparten exactamente el mismo motor (fold-studio-core.js),
   así que los números que da el MCP y los que ves en la interfaz son los
   mismos, calculados sobre las mismas coordenadas reales.

   Fuentes de datos reales: AlphaFold DB (EBI), UniProt, RCSB PDB, ESM Atlas.

   Uso:
     node mcp-server/fold-service.js --stdio
     node mcp-server/fold-service.js --http [--port 8766]
     node mcp-server/fold-service.js --both
   ============================================================================ */

'use strict';

const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline');

const Core = require(path.join(__dirname, '..', 'src', 'panels', 'fold-studio-core.js'));

const SERVER_NAME = 'synbio-fold-studio';
const SERVER_VERSION = '1.0.0';
const DEFAULT_PROTOCOL = '2025-06-18';
const SUPPORTED_PROTOCOLS = new Set(['2024-11-05', '2025-03-26', '2025-06-18']);
const DEFAULT_PORT = 8766;

// AlphaFold DB rechaza con 403 si no hay User-Agent propio.
const UA = `SynBioStudio-FoldService/${SERVER_VERSION} (+https://alphafold.ebi.ac.uk)`;

/* ══ §1 — ACCESO A DATOS REALES ══════════════════════════════════════════ */

const ENDPOINTS = {
  uniprotEntry: (acc) => `https://rest.uniprot.org/uniprotkb/${encodeURIComponent(acc)}.json`,
  uniprotSearch: (q, size) => `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(q)}`
    + `&format=json&size=${size}&fields=accession,id,protein_name,organism_name,length,gene_names,xref_pdb`,
  alphafold: (acc) => `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(acc)}`,
  alphafoldFile: (acc, v) => `https://alphafold.ebi.ac.uk/files/AF-${acc}-F1-model_v${v}.pdb`,
  rcsbEntry: (id) => `https://data.rcsb.org/rest/v1/core/entry/${encodeURIComponent(id)}`,
  rcsbFile: (id) => `https://files.rcsb.org/download/${encodeURIComponent(id)}.pdb`,
  esmAtlas: 'https://api.esmatlas.com/foldSequence/v1/pdb/',
};

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 120000);
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: { 'User-Agent': UA, Accept: '*/*', ...(options.headers || {}) },
      body: options.body,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}: ${text.slice(0, 180)}`);
    return text;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`Tiempo agotado consultando ${url}`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function uniprotEntry(accession) {
  const data = JSON.parse(await request(ENDPOINTS.uniprotEntry(accession)));
  return {
    accession: data.primaryAccession || accession,
    entryName: data.uniProtkbId || '',
    proteinName: data.proteinDescription?.recommendedName?.fullName?.value
      || data.proteinDescription?.submissionNames?.[0]?.fullName?.value || '',
    organism: data.organism?.scientificName || '',
    genes: (data.genes || []).map((g) => g.geneName?.value).filter(Boolean),
    sequence: (data.sequence?.value || '').toUpperCase(),
    length: data.sequence?.length || 0,
    reviewed: String(data.entryType || '').includes('Swiss-Prot'),
    pdbRefs: (data.uniProtKBCrossReferences || [])
      .filter((ref) => ref.database === 'PDB')
      .map((ref) => {
        const props = Object.fromEntries((ref.properties || []).map((p) => [p.key, p.value]));
        return { id: ref.id, method: props.Method || '', resolution: props.Resolution || '', chains: props.Chains || '' };
      }),
  };
}

async function uniprotSearch(query, size = 8) {
  const data = JSON.parse(await request(ENDPOINTS.uniprotSearch(query, size)));
  return (data.results || []).map((entry) => ({
    accession: entry.primaryAccession,
    entryName: entry.uniProtkbId || '',
    proteinName: entry.proteinDescription?.recommendedName?.fullName?.value
      || entry.proteinDescription?.submissionNames?.[0]?.fullName?.value || '',
    organism: entry.organism?.scientificName || '',
    length: entry.sequence?.length || 0,
    genes: (entry.genes || []).map((g) => g.geneName?.value).filter(Boolean).join(', '),
  }));
}

/** AlphaFold DB: la API da la URL del modelo vigente; si falla, probamos versiones. */
async function alphafoldStructure(accession) {
  const acc = String(accession).toUpperCase();
  let entry = null;
  try {
    const list = JSON.parse(await request(ENDPOINTS.alphafold(acc)));
    if (Array.isArray(list) && list.length) entry = list[0];
  } catch (_) { /* seguimos con las URLs directas */ }

  const candidates = [];
  if (entry?.pdbUrl) candidates.push(entry.pdbUrl);
  for (const v of [6, 5, 4]) candidates.push(ENDPOINTS.alphafoldFile(acc, v));

  for (const url of candidates) {
    try {
      const pdbText = await request(url);
      if (/^ATOM/m.test(pdbText)) {
        return {
          pdbText,
          url,
          source: 'alphafold',
          sourceLabel: `AlphaFold DB · ${acc}`,
          modelVersion: entry?.latestVersion || '',
          globalPlddt: Number.isFinite(entry?.globalMetricValue) ? entry.globalMetricValue : null,
          organism: entry?.organismScientificName || '',
          description: entry?.uniprotDescription || '',
          sequence: (entry?.uniprotSequence || '').toUpperCase(),
        };
      }
    } catch (_) { /* probamos la siguiente */ }
  }
  throw new Error(`AlphaFold DB no tiene un modelo descargable para ${acc}.`);
}

async function rcsbStructure(pdbId) {
  const id = String(pdbId).toUpperCase();
  const pdbText = await request(ENDPOINTS.rcsbFile(id));
  if (!/^ATOM/m.test(pdbText)) throw new Error(`La PDB ${id} no devolvió coordenadas atómicas.`);
  let info = {};
  try {
    const data = JSON.parse(await request(ENDPOINTS.rcsbEntry(id), { timeout: 20000 }));
    info = {
      description: data.struct?.title || '',
      method: (data.exptl || []).map((e) => e.method).join(', '),
      resolution: (data.rcsb_entry_info?.resolution_combined || [])[0] || null,
    };
  } catch (_) { /* las coordenadas bastan */ }
  return { pdbText, url: ENDPOINTS.rcsbFile(id), source: 'rcsb', sourceLabel: `RCSB PDB ${id}`, ...info };
}

async function esmfoldStructure(sequence) {
  const seq = String(sequence || '').toUpperCase();
  if (seq.length < 16) throw new Error('ESMFold necesita al menos 16 residuos.');
  if (seq.length > 400) throw new Error(`ESM Atlas admite hasta 400 residuos (recibidos ${seq.length}). Usa una accesión UniProt para ir a AlphaFold DB.`);
  const pdbText = await request(ENDPOINTS.esmAtlas, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: seq,
    timeout: 180000,
  });
  if (!/^ATOM/m.test(pdbText)) throw new Error('ESM Atlas no devolvió coordenadas; puede estar saturado.');
  return { pdbText, url: ENDPOINTS.esmAtlas, source: 'esmfold', sourceLabel: 'ESMFold (ESM Atlas, Meta AI)' };
}

/* ══ §2 — OPERACIONES DE ALTO NIVEL (compartidas por MCP y REST) ═════════ */

function classify(input, mode = 'auto') {
  const text = String(input || '').trim();
  if (!text) throw new Error('Entrada vacía.');
  if (mode === 'pdb' || (mode === 'auto' && Core.isLikelyPdbId(text))) return { kind: 'pdb', value: text.toUpperCase() };
  if (mode === 'accession' || (mode === 'auto' && Core.isLikelyAccession(text))) return { kind: 'accession', value: text.toUpperCase() };
  if ((mode === 'auto' || mode === 'sequence') && Core.looksLikeDna(text)) {
    const tr = Core.translateDna(text);
    if (tr.protein.length < 16) throw new Error('La CDS traducida tiene menos de 16 aminoácidos.');
    return { kind: 'sequence', value: tr.protein, translated: tr };
  }
  const parsed = Core.parseSequenceInput(text);
  if (parsed.length >= 16) {
    if (!parsed.valid) throw new Error(`Secuencia con residuos no estándar: ${parsed.invalid.map((i) => `${i.residue}@${i.position}`).join(', ')}`);
    return { kind: 'sequence', value: parsed.sequence };
  }
  return { kind: 'query', value: text };
}

/** Pipeline completo: resolver → descargar → analizar. */
async function foldPredict({ input, mode = 'auto', includePdb = false }) {
  const started = Date.now();
  const cls = classify(input, mode);
  let sequence = '';
  let uniprot = null;
  let fetched = null;

  if (cls.kind === 'query') {
    const hits = await uniprotSearch(cls.value, 5);
    if (!hits.length) throw new Error(`UniProt no encontró nada para "${cls.value}".`);
    uniprot = await uniprotEntry(hits[0].accession);
    sequence = uniprot.sequence;
    fetched = await alphafoldStructure(uniprot.accession);
  } else if (cls.kind === 'accession') {
    uniprot = await uniprotEntry(cls.value);
    sequence = uniprot.sequence;
    fetched = await alphafoldStructure(cls.value);
  } else if (cls.kind === 'pdb') {
    fetched = await rcsbStructure(cls.value);
  } else {
    sequence = cls.value;
    fetched = await esmfoldStructure(sequence);
  }

  const report = Core.analyzeStructure({
    pdbText: fetched.pdbText,
    sequence: sequence || fetched.sequence || '',
    meta: {
      source: fetched.source,
      sourceLabel: fetched.sourceLabel,
      id: uniprot?.accession || (cls.kind === 'pdb' ? cls.value : 'secuencia'),
      url: fetched.url,
      organism: uniprot?.organism || fetched.organism || '',
      description: uniprot?.proteinName || fetched.description || '',
    },
  });
  if (!report.ok) throw new Error(report.error);

  report.timing = { totalMs: Date.now() - started };
  report.uniprot = uniprot;
  if (includePdb) report.pdbText = fetched.pdbText;
  return report;
}

/** Analiza un PDB que ya tienes, sin tocar la red. */
function foldAnalyze({ pdb, sequence = '', label = 'PDB aportado' }) {
  if (!pdb || !/^ATOM/m.test(pdb)) throw new Error('Se esperaba texto PDB con registros ATOM.');
  const report = Core.analyzeStructure({
    pdbText: pdb,
    sequence,
    meta: { source: 'local', sourceLabel: label, id: label },
  });
  if (!report.ok) throw new Error(report.error);
  return report;
}

function proteinProperties({ sequence }) {
  const parsed = Core.parseSequenceInput(sequence);
  if (!parsed.length) throw new Error('Secuencia vacía.');
  if (!parsed.valid) throw new Error(`Residuos no estándar: ${parsed.invalid.map((i) => `${i.residue}@${i.position}`).join(', ')}`);
  return { sequence: parsed.sequence, ...Core.sequenceProperties(parsed.sequence) };
}

/** Versión compacta del informe, pensada para que la lea un modelo. */
function summarize(report) {
  const c = report.confidence;
  const ss = report.secondaryStructure;
  const g = report.geometry;
  const p = report.properties;
  return {
    id: report.meta.id,
    source: report.meta.sourceLabel,
    url: report.meta.url,
    organism: report.meta.organism || null,
    description: report.meta.description || null,
    residues: report.structure.residueCount,
    chains: report.structure.chains,
    foldClass: report.foldClass.label,
    confidence: c.available
      ? {
        meanPlddt: +c.mean.toFixed(2),
        medianPlddt: +c.median.toFixed(2),
        range: [+c.min.toFixed(1), +c.max.toFixed(1)],
        bands: c.bands.map((b) => ({ band: b.label, residues: b.count, percent: +b.percent.toFixed(1) })),
        lowConfidenceRegions: c.lowSegments.map((s) => ({ chain: s.chain, start: s.start, end: s.end, length: s.length, meanPlddt: +s.mean.toFixed(1) })),
      }
      : { available: false, note: 'Estructura sin pLDDT por residuo (experimental).' },
    secondaryStructure: {
      method: ss.method,
      helixPercent: +(ss.helixFraction * 100).toFixed(1),
      sheetPercent: +(ss.sheetFraction * 100).toFixed(1),
      coilPercent: +(ss.coilFraction * 100).toFixed(1),
    },
    geometry: {
      radiusOfGyrationAngstrom: +g.radiusOfGyration.toFixed(2),
      maxSpanAngstrom: +g.maxSpan.toFixed(2),
      caContacts8A: g.contactCount,
      relativeContactOrder: +g.relativeContactOrder.toFixed(4),
    },
    properties: {
      lengthAa: p.length,
      molecularWeightKda: +(p.molecularWeight / 1000).toFixed(2),
      theoreticalPi: +p.isoelectricPoint.toFixed(2),
      netChargeAtPh7: +p.chargeAtPh7.toFixed(2),
      gravy: +p.gravy.toFixed(3),
      aliphaticIndex: +p.aliphaticIndex.toFixed(1),
      extinctionCoefficientReduced: p.extinction.reduced,
      cysteines: p.cysteines,
    },
    tasks: report.tasks.map((t) => ({ priority: t.priority, title: t.title, detail: t.detail })),
    timing: report.timing || null,
    disclaimer: 'Predicción computacional sobre datos públicos. No sustituye estructura experimental ni validación de laboratorio.',
  };
}

/* ══ §3 — CATÁLOGO DE HERRAMIENTAS MCP ═══════════════════════════════════ */

const TOOLS = [
  {
    name: 'fold_predict',
    title: 'Predecir estructura de proteína',
    description: 'Predice y analiza la estructura 3D de una proteína a partir de una secuencia de aminoácidos, '
      + 'una accesión de UniProt, un ID de la PDB o el nombre de una proteína. Descarga coordenadas reales de '
      + 'AlphaFold DB, ESMFold (ESM Atlas) o RCSB PDB y devuelve pLDDT, estructura secundaria, geometría, '
      + 'propiedades fisicoquímicas y tareas de diseño derivadas de esos números.',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Secuencia de aminoácidos o FASTA, CDS de ADN (se traduce), accesión UniProt (P42212), ID de la PDB (1EMA) o nombre de proteína.' },
        mode: { type: 'string', enum: ['auto', 'sequence', 'accession', 'pdb'], description: 'Cómo interpretar la entrada. Por defecto auto.' },
        includePdb: { type: 'boolean', description: 'Incluir el texto PDB completo en la respuesta. Por defecto false.' },
      },
      required: ['input'],
    },
    handler: async (args) => summarize(await foldPredict(args)),
  },
  {
    name: 'fold_analyze_pdb',
    title: 'Analizar un PDB existente',
    description: 'Analiza texto PDB que ya tienes (sin usar la red) y devuelve las mismas métricas que fold_predict: '
      + 'pLDDT si el archivo lo trae, estructura secundaria por geometría Cα, radio de giro, mapa de contactos y propiedades.',
    inputSchema: {
      type: 'object',
      properties: {
        pdb: { type: 'string', description: 'Contenido del archivo PDB con registros ATOM.' },
        sequence: { type: 'string', description: 'Secuencia de referencia opcional para calcular cobertura.' },
        label: { type: 'string', description: 'Nombre para identificar la estructura en el informe.' },
      },
      required: ['pdb'],
    },
    handler: async (args) => summarize(foldAnalyze(args)),
  },
  {
    name: 'protein_properties',
    title: 'Propiedades de una secuencia proteica',
    description: 'Calcula masa molecular, punto isoeléctrico teórico, carga neta a pH 7, GRAVY (Kyte-Doolittle), '
      + 'índice alifático (Ikai), coeficiente de extinción a 280 nm (Gill & von Hippel) y composición de aminoácidos. '
      + 'No usa la red: es cálculo puro sobre la secuencia.',
    inputSchema: {
      type: 'object',
      properties: { sequence: { type: 'string', description: 'Secuencia de aminoácidos o FASTA.' } },
      required: ['sequence'],
    },
    handler: async (args) => {
      const p = proteinProperties(args);
      return {
        lengthAa: p.length,
        molecularWeightDa: +p.molecularWeight.toFixed(2),
        molecularWeightKda: +(p.molecularWeight / 1000).toFixed(3),
        theoreticalPi: +p.isoelectricPoint.toFixed(2),
        netChargeAtPh7: +p.chargeAtPh7.toFixed(2),
        gravy: +p.gravy.toFixed(3),
        aliphaticIndex: +p.aliphaticIndex.toFixed(1),
        aromaticityPercent: +(p.aromaticity * 100).toFixed(1),
        extinction: p.extinction,
        cysteines: p.cysteines,
        positiveResidues: p.positiveResidues,
        negativeResidues: p.negativeResidues,
        composition: p.composition.filter((c) => c.count > 0).map((c) => ({ aa: c.residue, count: c.count, percent: +c.percent.toFixed(2) })),
      };
    },
  },
  {
    name: 'uniprot_lookup',
    title: 'Buscar en UniProt',
    description: 'Busca proteínas en UniProt por nombre, gen u organismo, o recupera una entrada concreta por accesión. '
      + 'Devuelve secuencia canónica, organismo, genes y estructuras experimentales cruzadas en la PDB.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Término de búsqueda o accesión UniProt.' },
        limit: { type: 'number', description: 'Número máximo de resultados en una búsqueda. Por defecto 8.' },
      },
      required: ['query'],
    },
    handler: async (args) => {
      const q = String(args.query || '').trim();
      if (Core.isLikelyAccession(q)) return { kind: 'entry', entry: await uniprotEntry(q.toUpperCase()) };
      return { kind: 'search', query: q, results: await uniprotSearch(q, Math.min(25, Number(args.limit) || 8)) };
    },
  },
  {
    name: 'fetch_structure',
    title: 'Descargar coordenadas de una estructura',
    description: 'Descarga el archivo PDB crudo de AlphaFold DB (por accesión UniProt), de RCSB PDB (por ID) '
      + 'o de ESMFold/ESM Atlas (por secuencia), sin analizarlo.',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: ['alphafold', 'rcsb', 'esmfold'], description: 'Proveedor de la estructura.' },
        id: { type: 'string', description: 'Accesión UniProt, ID de la PDB o secuencia de aminoácidos según la fuente.' },
      },
      required: ['source', 'id'],
    },
    handler: async (args) => {
      const map = { alphafold: alphafoldStructure, rcsb: rcsbStructure, esmfold: esmfoldStructure };
      const fn = map[args.source];
      if (!fn) throw new Error(`Fuente desconocida: ${args.source}`);
      const result = await fn(args.id);
      const parsed = Core.parsePdb(result.pdbText);
      return {
        source: result.sourceLabel,
        url: result.url,
        residues: parsed.residueCount,
        chains: parsed.chains,
        sequence: parsed.sequence,
        pdb: result.pdbText,
      };
    },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/* ══ §4 — TRANSPORTE MCP (JSON-RPC 2.0 sobre stdio) ══════════════════════ */

function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  let negotiatedProtocol = DEFAULT_PROTOCOL;

  const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  rl.on('line', async (line) => {
    const raw = line.trim();
    if (!raw) return;
    let msg;
    try { msg = JSON.parse(raw); } catch (_) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } });
      return;
    }
    const { id, method, params } = msg;
    const isNotification = id === undefined || id === null;

    try {
      switch (method) {
        case 'initialize': {
          const asked = params?.protocolVersion;
          negotiatedProtocol = SUPPORTED_PROTOCOLS.has(asked) ? asked : DEFAULT_PROTOCOL;
          reply(id, {
            protocolVersion: negotiatedProtocol,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            instructions: 'Predicción y análisis de estructura de proteínas con AlphaFold DB, ESMFold y RCSB PDB. '
              + 'Usa fold_predict para una secuencia, accesión o ID de la PDB; protein_properties para cálculo sin red.',
          });
          break;
        }
        case 'notifications/initialized':
        case 'initialized':
          break;
        case 'ping':
          if (!isNotification) reply(id, {});
          break;
        case 'tools/list':
          reply(id, {
            tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
          });
          break;
        case 'tools/call': {
          const tool = TOOLS_BY_NAME.get(params?.name);
          if (!tool) { fail(id, -32602, `Herramienta desconocida: ${params?.name}`); break; }
          try {
            const result = await tool.handler(params.arguments || {});
            const text = JSON.stringify(result, null, 2);
            reply(id, { content: [{ type: 'text', text }], structuredContent: result, isError: false });
          } catch (error) {
            // Los errores de ejecución van como resultado, no como error de protocolo.
            reply(id, { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true });
          }
          break;
        }
        case 'resources/list':
          reply(id, { resources: [] });
          break;
        case 'prompts/list':
          reply(id, { prompts: [] });
          break;
        default:
          if (!isNotification) fail(id, -32601, `Método no soportado: ${method}`);
      }
    } catch (error) {
      if (!isNotification) fail(id, -32603, error.message);
    }
  });

  rl.on('close', () => process.exit(0));
  process.stderr.write(`[${SERVER_NAME}] MCP stdio listo con ${TOOLS.length} herramientas\n`);
}

/* ══ §5 — TRANSPORTE REST LOCAL ══════════════════════════════════════════ */

function startHttpServer(port = DEFAULT_PORT) {
  const json = (res, status, payload) => {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      // El renderer de Electron se presenta como origen file:// o localhost.
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end(body);
  };

  const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 32 * 1024 * 1024) { reject(new Error('Cuerpo demasiado grande')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf-8');
      if (!text) { resolve({}); return; }
      try { resolve(JSON.parse(text)); } catch (_) { reject(new Error('JSON inválido en el cuerpo')); }
    });
    req.on('error', reject);
  });

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') { json(res, 204, {}); return; }
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const route = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (route === '/' || route === '/api/health') {
        json(res, 200, {
          status: 'healthy',
          service: SERVER_NAME,
          version: SERVER_VERSION,
          transports: ['http', 'mcp-stdio'],
          tools: TOOLS.map((t) => t.name),
          uptimeSeconds: Math.round(process.uptime()),
        });
        return;
      }

      if (route === '/api/tools') {
        json(res, 200, { tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })) });
        return;
      }

      if (req.method === 'POST' && route.startsWith('/api/tools/')) {
        const name = route.slice('/api/tools/'.length);
        const tool = TOOLS_BY_NAME.get(name);
        if (!tool) { json(res, 404, { error: `Herramienta desconocida: ${name}` }); return; }
        const args = await readBody(req);
        json(res, 200, { ok: true, tool: name, result: await tool.handler(args) });
        return;
      }

      if (req.method === 'POST' && route === '/api/fold/predict') {
        const args = await readBody(req);
        const report = await foldPredict(args);
        json(res, 200, { ok: true, summary: summarize(report), report });
        return;
      }

      if (req.method === 'POST' && route === '/api/fold/analyze') {
        const args = await readBody(req);
        const report = foldAnalyze(args);
        json(res, 200, { ok: true, summary: summarize(report), report });
        return;
      }

      if (req.method === 'POST' && route === '/api/fold/properties') {
        json(res, 200, { ok: true, result: proteinProperties(await readBody(req)) });
        return;
      }

      json(res, 404, { error: `Ruta no encontrada: ${route}` });
    } catch (error) {
      json(res, 400, { ok: false, error: error.message });
    }
  });

  server.listen(port, '127.0.0.1', () => {
    process.stderr.write(`[${SERVER_NAME}] REST escuchando en http://127.0.0.1:${port}\n`);
  });
  return server;
}

/* ══ §6 — ARRANQUE ═══════════════════════════════════════════════════════ */

if (require.main === module) {
  const argv = process.argv.slice(2);
  const portArg = argv.indexOf('--port');
  const port = portArg >= 0 ? Number(argv[portArg + 1]) || DEFAULT_PORT : DEFAULT_PORT;
  const wantsHttp = argv.includes('--http') || argv.includes('--both');
  const wantsStdio = argv.includes('--stdio') || argv.includes('--both') || (!wantsHttp && argv.length === 0);

  if (wantsHttp) startHttpServer(port);
  if (wantsStdio) startStdioServer();
}

module.exports = {
  TOOLS,
  foldPredict,
  foldAnalyze,
  proteinProperties,
  summarize,
  uniprotEntry,
  uniprotSearch,
  alphafoldStructure,
  rcsbStructure,
  esmfoldStructure,
  startHttpServer,
  startStdioServer,
  DEFAULT_PORT,
};
