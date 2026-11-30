/* ============================================================================
   SynBio Studio - Mapa Vivo del Programa
   Central graph workbench for hypotheses, variants, gates, decisions and Studio
   handoffs. It replaces the code-first authority with a program graph authority.
   ============================================================================ */

(function () {
  'use strict';

  const STORAGE_KEY = 'synbio.studio.programMap.v1';
  const STORAGE_SCHEMA = 2;

  const DEFAULT_WORKSPACE = {
    name: 'Programa sin definir',
    objective: 'Define el objetivo biologico, el sistema y el criterio de avance.',
    organism: '',
    chassis: '',
    biosafety: 'BSL-1 / pendiente',
    phase: 'Exploracion',
    owner: 'Program Lead',
    reviewDate: '',
  };

  const NODE_TYPES = {
    hypothesis: { label: 'Hipotesis', short: 'HIP', color: '#58a6ff', stage: 0 },
    construct:  { label: 'Constructo', short: 'CON', color: '#3fb950', stage: 1 },
    variant:    { label: 'Variante', short: 'VAR', color: '#d29922', stage: 2 },
    evidence:   { label: 'Evidencia', short: 'EVD', color: '#39c5cf', stage: 3 },
    simulation: { label: 'Simulacion', short: 'SIM', color: '#a371f7', stage: 3 },
    dataset:    { label: 'Dataset', short: 'DAT', color: '#39c5cf', stage: 3 },
    protocol:   { label: 'Protocolo', short: 'LAB', color: '#f0883e', stage: 3 },
    risk:       { label: 'Riesgo', short: 'RISK', color: '#f85149', stage: 3 },
    order:      { label: 'Pedido', short: 'ORD', color: '#db6d28', stage: 3 },
    approval:   { label: 'Aprobacion', short: 'APR', color: '#7ee787', stage: 4 },
    decision:   { label: 'Decision', short: 'DEC', color: '#ffdf5d', stage: 4 },
    milestone:  { label: 'Hito', short: 'HITO', color: '#c9d1d9', stage: 5 },
  };

  const STATUS_META = {
    draft: { label: 'Borrador', tone: 'draft' },
    active: { label: 'Activo', tone: 'live' },
    in_review: { label: 'En revision', tone: 'review' },
    blocked: { label: 'Bloqueado', tone: 'blocked' },
    done: { label: 'Completado', tone: 'done' },
    archived: { label: 'Archivado', tone: 'archived' },
  };

  const DEFAULT_GATES = {
    hypothesis: ['Pregunta verificable', 'Readout definido', 'Criterio go/no-go'],
    construct: ['Partes principales asignadas', 'Host compatible', 'Bioseguridad preliminar'],
    variant: ['Simulacion minima', 'Riesgo revisado', 'Lab Run preparado'],
    evidence: ['Fuente trazable', 'Hallazgo interpretable', 'Impacto en decision'],
    simulation: ['Parametros documentados', 'Resultado interpretable', 'Sensibilidad revisada'],
    dataset: ['QC basico', 'Replicas asociadas', 'Decision vinculada'],
    protocol: ['Controles incluidos', 'Materiales listos', 'Handoff operativo'],
    risk: ['Owner asignado', 'Mitigacion propuesta', 'Decision aplicada'],
    order: ['Proveedor seleccionado', 'Coste estimado', 'Lead time aceptado'],
    approval: ['Revisor asignado', 'Firma pendiente', 'Cadena de auditoria'],
    decision: ['Evidencia citada', 'Razon registrada', 'Siguiente rama definida'],
    milestone: ['Alcance cerrado', 'Artefactos vinculados', 'Lecciones capturadas'],
  };

  const ROUTES = [
    { id: 'canvas', label: 'Canvas', detail: 'Abrir diseno visual' },
    { id: 'simulation', label: 'Simular', detail: 'Enviar a SSA/ODE/FBA' },
    { id: 'results', label: 'Resultados', detail: 'Abrir QC y ranking' },
    { id: 'lab', label: 'Lab Run', detail: 'Preparar ejecucion' },
    { id: 'safety', label: 'Bioseguridad', detail: 'Revisar riesgos' },
    { id: 'atlas', label: 'Atlas', detail: 'Conectar hipotesis' },
    { id: 'parts', label: 'Partes', detail: 'Buscar componentes' },
    { id: 'terminal', label: 'Terminal', detail: 'Ver jobs y logs' },
  ];

  const RELATION_TYPES = [
    { id: 'define', label: 'Define alcance' },
    { id: 'derives', label: 'Deriva / rama' },
    { id: 'supports', label: 'Soporta' },
    { id: 'contradicts', label: 'Contradice' },
    { id: 'measures', label: 'Mide' },
    { id: 'blocks', label: 'Bloquea' },
    { id: 'requires', label: 'Requiere' },
    { id: 'releases', label: 'Libera' },
    { id: 'documents', label: 'Documenta' },
    { id: 'handoff', label: 'Handoff' },
  ];

  const WORK_LANES = [
    { id: 'research', label: 'Investigacion', types: ['hypothesis', 'evidence'] },
    { id: 'design', label: 'Diseno', types: ['construct', 'variant'] },
    { id: 'analysis', label: 'Analisis', types: ['simulation', 'dataset'] },
    { id: 'lab', label: 'Lab y supply', types: ['protocol', 'order'] },
    { id: 'governance', label: 'Gobernanza', types: ['risk', 'approval', 'decision', 'milestone'] },
  ];

  const MINIMAP_FRAME = { width: 220, height: 164, padding: 10 };
  const GRAPH_WORLD = { width: 4800, height: 3200, padding: 280 };

  let pointerTrackingBound = false;
  let pointerSessionActive = false;

  const state = {
    hydrated: false,
    nodes: [],
    edges: [],
    events: [],
    snapshots: [],
    workspace: { ...DEFAULT_WORKSPACE },
    selectedId: '',
    activeId: '',
    activeView: 'map',
    layoutMode: 'free',
    graphZoom: 1,
    filter: '',
    composerType: 'variant',
    researchQuery: '',
    dragging: null,
    canvasPanning: null,
    minimapDragging: null,
    placingNode: false,
    connectMode: false,
    connectingFrom: null,
    userCleared: false,
  };

  let keyboardTrackingBound = false;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function nowStamp() {
    const date = new Date();
    return date.toLocaleString('es-ES', { hour12: false });
  }

  function uuid(prefix) {
    const base = Math.random().toString(36).slice(2, 9);
    return `${prefix || 'pm'}-${Date.now().toString(36)}-${base}`;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }

  function parseList(value) {
    return String(value || '')
      .split(/[;,]/)
      .map(item => item.trim())
      .filter(Boolean)
      .slice(0, 12);
  }

  function clampNumber(value, fallback = 0, min = 0, max = 100) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, Math.round(number)));
  }

  function selectedResearchQuery() {
    const node = getSelectedNode() || getActiveNode();
    const typed = ($('#pmResearchQuery')?.value || '').trim();
    if (typed) return typed;
    const tags = (node?.tags || []).join(' ');
    return [node?.title, node?.branch, tags, 'synthetic biology'].filter(Boolean).join(' ');
  }

  function openExternalUrl(url) {
    if (!url) return false;
    try {
      if (window.synbio?.openExternal) {
        window.synbio.openExternal(url);
        return true;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    } catch (_) {
      return false;
    }
  }

  function researchUrl(source, query) {
    const encoded = encodeURIComponent(query || 'synthetic biology');
    switch (source) {
      case 'pubmed': return `https://pubmed.ncbi.nlm.nih.gov/?term=${encoded}`;
      case 'scholar': return `https://scholar.google.com/scholar?q=${encoded}`;
      case 'ncbi': return `https://www.ncbi.nlm.nih.gov/search/all/?term=${encoded}`;
      case 'uniprot': return `https://www.uniprot.org/uniprotkb?query=${encoded}`;
      case 'igem': return `https://parts.igem.org/cgi/partsdb/search.cgi?search=${encoded}`;
      default: return `https://pubmed.ncbi.nlm.nih.gov/?term=${encoded}`;
    }
  }

  function truncate(value, length) {
    const text = String(value || '');
    return text.length > length ? `${text.slice(0, Math.max(0, length - 1))}…` : text;
  }

  function splitLabel(value, max = 20) {
    const words = String(value || '').trim().split(/\s+/).filter(Boolean);
    const lines = [''];
    words.forEach(word => {
      const current = lines[lines.length - 1];
      if (!current) lines[lines.length - 1] = word;
      else if ((current + ' ' + word).length <= max) lines[lines.length - 1] = current + ' ' + word;
      else if (lines.length < 2) lines.push(word);
    });
    return lines.slice(0, 2);
  }

  function gateList(type, completed = 0) {
    return (DEFAULT_GATES[type] || DEFAULT_GATES.milestone).map((label, index) => ({
      label,
      done: index < completed,
    }));
  }

  function defaultWorkspace(overrides = {}) {
    return { ...DEFAULT_WORKSPACE, ...overrides };
  }

  function emptyState(message = 'Workspace listo para construir un grafo operativo propio.') {
    return {
      schema: STORAGE_SCHEMA,
      workspace: defaultWorkspace(),
      nodes: [],
      edges: [],
      snapshots: [],
      selectedId: '',
      activeId: '',
      activeView: 'map',
      layoutMode: 'free',
      filter: '',
      events: [{ id: uuid('evt'), time: nowStamp(), tone: 'info', text: message }],
    };
  }

  function looksLikeLegacyDemo(seed) {
    if (!seed || seed.schema >= STORAGE_SCHEMA || seed.workspace) return false;
    const nodes = Array.isArray(seed.nodes) ? seed.nodes : [];
    return nodes.some(node => /^(hypoxia|construct-hx|variant-hx|sim-hx|risk-hx|protocol-hx|decision-hx|milestone-lab-ready)/.test(String(node.id || '')))
      || nodes.some(node => /Respuesta genetica a hipoxia|Constructo HX-core|Variante A baja carga|Variante B lider/i.test(String(node.title || '')));
  }

  function seedState() {
    return emptyState();
  }

  function demoState() {
    const nodes = [
      {
        id: 'hypoxia-hypothesis', type: 'hypothesis', status: 'active', branch: 'Programa HX', owner: 'PI', priority: 'P0',
        title: 'Respuesta genetica a hipoxia',
        detail: 'Hipotesis central: activar expresion reportera y mantener carga celular aceptable bajo senal de hipoxia.',
        tags: ['hipoxia', 'biosensor', 'readout'], metrics: { evidencia: 72, readiness: 64, riesgo: 28 }, gates: gateList('hypothesis', 2),
      },
      {
        id: 'construct-hx-core', type: 'construct', status: 'active', branch: 'Programa HX', owner: 'Design', priority: 'P0',
        title: 'Constructo HX-core',
        detail: 'Arquitectura base con promotor sensible a senal, RBS calibrable, reporter y terminador doble.',
        tags: ['constructo', 'SBOL', 'E. coli'], metrics: { partes: 4, burden: 37, bsl: 1 }, gates: gateList('construct', 2),
      },
      {
        id: 'variant-hx-a', type: 'variant', status: 'in_review', branch: 'Rama A', owner: 'Design', priority: 'P1',
        title: 'Variante A baja carga',
        detail: 'RBS medio y reporter GFP para reducir burden antes de pasar a laboratorio.',
        tags: ['GFP', 'low-burden'], metrics: { score: 71, burden: 29, coste: 118 }, gates: gateList('variant', 1),
      },
      {
        id: 'variant-hx-b', type: 'variant', status: 'active', branch: 'Rama B', owner: 'Design', priority: 'P0',
        title: 'Variante B lider',
        detail: 'Balance actual entre senal, coste y riesgo. Esta rama gobierna el Studio.',
        tags: ['lider', 'ready'], metrics: { score: 84, burden: 34, coste: 126 }, gates: gateList('variant', 2),
      },
      {
        id: 'sim-hx-b', type: 'simulation', status: 'done', branch: 'Rama B', owner: 'Modeling', priority: 'P1',
        title: 'SSA + sensibilidad B',
        detail: 'Simulacion conectada a la variante lider. Senal estable con variabilidad moderada.',
        tags: ['SSA', 'sensibilidad'], metrics: { estabilidad: 81, ruido: 24, tiempo: 12 }, gates: gateList('simulation', 3),
      },
      {
        id: 'risk-hx-b', type: 'risk', status: 'in_review', branch: 'Rama B', owner: 'BSO', priority: 'P0',
        title: 'Riesgo de leak basal',
        detail: 'Leak basal pendiente de mitigacion por operador o RBS alternativo.',
        tags: ['leak', 'mitigacion'], metrics: { severidad: 48, probabilidad: 42, prioridad: 73 }, gates: gateList('risk', 1),
      },
      {
        id: 'protocol-hx-b', type: 'protocol', status: 'draft', branch: 'Rama B', owner: 'Lab', priority: 'P1',
        title: 'Run 96-well validacion B',
        detail: 'Plan de placa y controles para comparar basal, induccion y crecimiento.',
        tags: ['96-well', 'controles'], metrics: { wells: 96, controles: 4, replicas: 3 }, gates: gateList('protocol', 1),
      },
      {
        id: 'decision-hx-b', type: 'decision', status: 'active', branch: 'Rama B', owner: 'PI', priority: 'P0',
        title: 'Decision: avanzar con B',
        detail: 'B queda como rama activa hasta cerrar leak basal y QC del primer dataset.',
        tags: ['go', 'rama-activa'], metrics: { confianza: 76, bloqueos: 1, impacto: 88 }, gates: gateList('decision', 2),
      },
      {
        id: 'milestone-lab-ready', type: 'milestone', status: 'draft', branch: 'Rama B', owner: 'PM', priority: 'P1',
        title: 'Hito: listo para wet lab',
        detail: 'Se libera al completar bioseguridad, simulacion minima y protocolo con controles.',
        tags: ['gate', 'lab-ready'], metrics: { completado: 58, gates: 3, pendiente: 2 }, gates: gateList('milestone', 1),
      },
    ];

    const edges = [
      { id: 'e-h-c', from: 'hypoxia-hypothesis', to: 'construct-hx-core', label: 'define' },
      { id: 'e-c-a', from: 'construct-hx-core', to: 'variant-hx-a', label: 'ramifica' },
      { id: 'e-c-b', from: 'construct-hx-core', to: 'variant-hx-b', label: 'ramifica' },
      { id: 'e-b-sim', from: 'variant-hx-b', to: 'sim-hx-b', label: 'evalua' },
      { id: 'e-b-risk', from: 'variant-hx-b', to: 'risk-hx-b', label: 'bloquea' },
      { id: 'e-b-protocol', from: 'variant-hx-b', to: 'protocol-hx-b', label: 'ejecuta' },
      { id: 'e-sim-decision', from: 'sim-hx-b', to: 'decision-hx-b', label: 'evidencia' },
      { id: 'e-risk-decision', from: 'risk-hx-b', to: 'decision-hx-b', label: 'condiciona' },
      { id: 'e-decision-mile', from: 'decision-hx-b', to: 'milestone-lab-ready', label: 'libera' },
    ];

    return {
      nodes,
      edges,
      selectedId: 'variant-hx-b',
      activeId: 'variant-hx-b',
      events: [
        { id: uuid('evt'), time: nowStamp(), tone: 'success', text: 'Mapa Vivo inicializado con rama lider B.' },
        { id: uuid('evt'), time: nowStamp(), tone: 'info', text: 'Gates de simulacion, bioseguridad y Lab Run preparados.' },
      ],
    };
  }

  function hydrate() {
    if (state.hydrated) return;
    let next = null;
    try {
      const raw = window.localStorage && window.localStorage.getItem(STORAGE_KEY);
      if (raw) next = JSON.parse(raw);
    } catch (_) {
      next = null;
    }
    const migratedLegacy = looksLikeLegacyDemo(next);
    const seed = next && Array.isArray(next.nodes) && Array.isArray(next.edges) && !migratedLegacy ? next : seedState();
    state.workspace = defaultWorkspace(seed.workspace || {});
    state.nodes = seed.nodes || [];
    state.edges = seed.edges || [];
    state.events = seed.events || [];
    state.snapshots = Array.isArray(seed.snapshots) ? seed.snapshots.slice(0, 12) : [];
    state.selectedId = seed.selectedId || seed.activeId || state.nodes[0]?.id || '';
    state.activeId = seed.activeId || state.selectedId;
    state.activeView = seed.activeView || 'map';
    state.layoutMode = seed.layoutMode === 'auto' ? 'auto' : 'free';
    state.graphZoom = Number.isFinite(Number(seed.graphZoom)) ? Math.max(0.45, Math.min(2.4, Number(seed.graphZoom))) : 1;
    state.filter = seed.filter || '';
    state.composerType = seed.composerType || state.composerType || 'variant';
    state.researchQuery = seed.researchQuery || '';
    state.userCleared = !!seed.userCleared;
    normalizeBranchTitles();
    state.hydrated = true;
    if (migratedLegacy) {
      record('Demo antigua retirada. El Mapa Vivo queda en modo workspace profesional limpio.', 'info');
      persist();
    }
  }

  function persist() {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          schema: STORAGE_SCHEMA,
          workspace: state.workspace,
          nodes: state.nodes,
          edges: state.edges,
          events: state.events.slice(0, 80),
          snapshots: state.snapshots.slice(0, 12),
          selectedId: state.selectedId,
          activeId: state.activeId,
          activeView: state.activeView,
          layoutMode: state.layoutMode,
          graphZoom: state.graphZoom,
          filter: state.filter,
          composerType: state.composerType,
          researchQuery: state.researchQuery,
          userCleared: !!state.userCleared,
        }));
      }
    } catch (_) {}
  }

  function notify(message, tone = 'info') {
    const api = window._synbioAPI || {};
    try { api.log?.(message, tone === 'warning' ? 'warning' : tone); } catch (_) {}
    try { api.showToast?.(message, tone, 4200); } catch (_) {}
  }

  function record(text, tone = 'info') {
    state.events.unshift({ id: uuid('evt'), time: nowStamp(), tone, text });
    state.events = state.events.slice(0, 100);
  }

  function commit(text, tone = 'info') {
    record(text, tone);
    persist();
    window.dispatchEvent(new CustomEvent('synbio:program-map-updated', { detail: getAuthority() }));
    render();
  }

  function getNode(id) {
    return state.nodes.find(node => node.id === id) || null;
  }

  function getSelectedNode() {
    return getNode(state.selectedId) || getNode(state.activeId) || state.nodes[0] || null;
  }

  function getActiveNode() {
    return getNode(state.activeId) || getSelectedNode();
  }

  function requireProgramNode(actionLabel) {
    const node = getSelectedNode() || getActiveNode();
    if (node) return node;
    notify(`Selecciona o crea un nodo antes de ${actionLabel}.`, 'warning');
    return null;
  }

  function ensureStarterGraph(source = 'open') {
    if (state.nodes.length || state.userCleared) return false;
    templateGraph('dbtl');
    record(`Grafo inicial DBTL cargado (${source}).`, 'info');
    return true;
  }

  function getConnected(nodeId) {
    const incoming = state.edges.filter(edge => edge.to === nodeId).map(edge => ({ edge, node: getNode(edge.from), dir: 'from' })).filter(item => item.node);
    const outgoing = state.edges.filter(edge => edge.from === nodeId).map(edge => ({ edge, node: getNode(edge.to), dir: 'to' })).filter(item => item.node);
    return { incoming, outgoing };
  }

  function gateProgress(node) {
    const gates = Array.isArray(node?.gates) ? node.gates : [];
    const done = gates.filter(gate => gate.done).length;
    return { done, total: gates.length, pct: gates.length ? Math.round(done / gates.length * 100) : 0 };
  }

  function relationMeta(label) {
    const value = String(label || '').toLowerCase();
    const aliases = {
      ramifica: 'derives', alternativa: 'derives', evalua: 'measures', valida: 'measures', mide: 'measures',
      ejecuta: 'handoff', bloquea: 'blocks', riesgo: 'blocks', decide: 'requires', condiciona: 'requires',
      libera: 'releases', culmina: 'handoff', evidencia: 'supports', conecta: 'supports', sincroniza: 'documents', requiere: 'requires'
    };
    const normalized = aliases[value] || value;
    return RELATION_TYPES.find(item => item.id === normalized || item.label.toLowerCase() === normalized) || RELATION_TYPES.find(item => item.id === 'supports');
  }

  function workLaneForNode(node) {
    return WORK_LANES.find(lane => lane.types.includes(node.type)) || WORK_LANES[0];
  }

  function reviewIssues() {
    const issues = [];
    const active = getActiveNode();
    if (!state.nodes.length) {
      issues.push({ severity: 'critical', title: 'Sin grafo operativo', detail: 'Crea, importa o aplica una plantilla para empezar el programa.', action: 'Crear primer nodo' });
      return issues;
    }
    if (!active) issues.push({ severity: 'critical', title: 'Sin autoridad activa', detail: 'Promueve un nodo para gobernar el Studio.', action: 'Promover nodo' });
    if (active?.status === 'blocked') issues.push({ severity: 'critical', title: 'Autoridad bloqueada', detail: `${active.title} no puede liberar trabajo mientras siga bloqueado.`, nodeId: active.id, action: 'Resolver bloqueo' });

    const connectedIds = new Set();
    state.edges.forEach(edge => { connectedIds.add(edge.from); connectedIds.add(edge.to); });
    state.nodes.forEach(node => {
      if (!connectedIds.has(node.id) && state.nodes.length > 1) issues.push({ severity: 'warning', title: 'Nodo aislado', detail: `${node.title} no participa en ninguna relacion.`, nodeId: node.id, action: 'Conectar' });
      if (!String(node.owner || '').trim()) issues.push({ severity: 'warning', title: 'Owner pendiente', detail: `${node.title} necesita responsable.`, nodeId: node.id, action: 'Asignar owner' });
      if (!String(node.detail || '').trim()) issues.push({ severity: 'warning', title: 'Racional pendiente', detail: `${node.title} necesita criterio o razon biologica.`, nodeId: node.id, action: 'Completar detalle' });
      if (!Array.isArray(node.gates) || !node.gates.length) issues.push({ severity: 'warning', title: 'Sin gates', detail: `${node.title} no tiene criterios de avance.`, nodeId: node.id, action: 'Crear gates' });
    });
    if (!state.nodes.some(node => node.type === 'evidence' || node.type === 'dataset')) issues.push({ severity: 'info', title: 'Evidencia no capturada', detail: 'El programa no tiene evidencia o datasets ligados al grafo.', action: 'Capturar evidencia' });
    if (!state.nodes.some(node => node.type === 'risk')) issues.push({ severity: 'info', title: 'Riesgos sin modelar', detail: 'No hay nodo de riesgo/bioseguridad conectado al programa.', action: 'Crear riesgo' });
    if (!state.nodes.some(node => node.type === 'decision')) issues.push({ severity: 'info', title: 'Sin decisiones registradas', detail: 'Aun no hay Go/Hold/Rerun/No-go trazable.', action: 'Registrar decision' });
    state.edges.forEach(edge => {
      if (!String(edge.label || '').trim()) issues.push({ severity: 'warning', title: 'Relacion sin tipo', detail: `${edge.from} -> ${edge.to} necesita semantica.`, action: 'Editar relacion' });
      if (!String(edge.rationale || '').trim()) issues.push({ severity: 'info', title: 'Relacion sin racional', detail: `${edge.label || 'Relacion'} necesita motivo, evidencia o criterio.`, action: 'Anadir racional' });
    });
    return issues.slice(0, 24);
  }

  function readinessScore() {
    if (!state.nodes.length) return 0;
    const issues = reviewIssues();
    const gateTotals = state.nodes.reduce((acc, node) => {
      const progress = gateProgress(node);
      acc.done += progress.done;
      acc.total += progress.total;
      return acc;
    }, { done: 0, total: 0 });
    const gateScore = gateTotals.total ? Math.round(gateTotals.done / gateTotals.total * 42) : 0;
    const structureScore = Math.min(22, Math.round((state.edges.length / Math.max(1, state.nodes.length - 1)) * 18) + (getActiveNode() ? 4 : 0));
    const evidenceScore = state.nodes.some(node => node.type === 'evidence' || node.type === 'dataset') ? 14 : 0;
    const governanceScore = state.nodes.some(node => node.type === 'risk') ? 8 : 0;
    const decisionScore = state.nodes.some(node => node.type === 'decision') ? 8 : 0;
    const metadataScore = ['name', 'objective', 'owner', 'phase'].filter(key => String(state.workspace?.[key] || '').trim()).length * 2;
    const penalty = issues.filter(item => item.severity === 'critical').length * 18 + issues.filter(item => item.severity === 'warning').length * 5;
    return Math.max(0, Math.min(100, gateScore + structureScore + evidenceScore + governanceScore + decisionScore + metadataScore - penalty));
  }

  function computeStats() {
    const active = getActiveNode();
    const branches = new Set(state.nodes.map(node => node.branch).filter(Boolean));
    const blockers = state.nodes.filter(node => node.status === 'blocked' || node.type === 'risk').length;
    const decisions = state.nodes.filter(node => node.type === 'decision').length;
    const gateTotals = state.nodes.reduce((acc, node) => {
      const progress = gateProgress(node);
      acc.done += progress.done;
      acc.total += progress.total;
      return acc;
    }, { done: 0, total: 0 });
    return {
      active,
      branches: branches.size,
      blockers,
      decisions,
      gatePct: gateTotals.total ? Math.round(gateTotals.done / gateTotals.total * 100) : 0,
      readiness: readinessScore(),
      issues: reviewIssues().length,
      nodes: state.nodes.length,
      edges: state.edges.length,
    };
  }

  function normalizeBranchTitles() {
    state.nodes.forEach(node => {
      const title = String(node.title || '');
      const suffixMatches = title.match(/\s*·\s*Rama\s+[A-Z]+/gi) || [];
      if (suffixMatches.length <= 1 || node.type !== 'variant') return;
      node.title = `${baseBranchTitle(title)} · ${node.branch || suffixMatches[suffixMatches.length - 1].replace(/^[\s·]+/, '')}`;
    });
  }

  function getAuthority() {
    hydrate();
    const active = getActiveNode();
    const stats = computeStats();
    const workspaceName = state.workspace?.name || 'Programa sin definir';
    if (!active) {
      return {
        tone: 'empty',
        title: `${workspaceName}: grafo operativo pendiente`,
        detail: state.workspace?.objective || 'Define el programa, crea nodos y conecta decisiones, evidencia, riesgos y trabajo experimental.',
        statusLabel: state.workspace?.phase || 'Pendiente',
        originLabel: 'Sin grafo activo',
        fileLabel: workspaceName,
        scopeLabel: 'Workspace libre: grafo, evidencia, gates, decisiones y handoff Studio',
        stats,
      };
    }
    const progress = gateProgress(active);
    const blockers = state.nodes.filter(node => node.status === 'blocked' || (node.type === 'risk' && node.status !== 'done'));
    const statusMeta = STATUS_META[active.status] || STATUS_META.draft;
    const tone = active.status === 'blocked' ? 'warn' : blockers.length ? 'warn' : progress.pct >= 67 ? 'live' : 'pending';
    return {
      tone,
      title: `${workspaceName}: ${active.title}`,
      detail: `${state.workspace?.phase || 'Programa'} · ${active.branch || 'sin rama'} · ${state.workspace?.biosafety || 'bioseguridad pendiente'}. Sus relaciones gobiernan Canvas, simulacion, Lab Run, resultados, bioseguridad y terminal. Gates completos: ${progress.done}/${progress.total}.`,
      statusLabel: statusMeta.label,
      originLabel: 'Grafo persistente del programa',
      fileLabel: active.branch || active.title,
      scopeLabel: blockers.length ? `${blockers.length} bloqueo(s) conectados antes de liberar laboratorio` : 'Canvas, simulacion, Lab Run, resultados, bioseguridad y terminal',
      activeNode: clone(active),
      stats,
    };
  }

  function visibleNodes() {
    const filter = state.filter.trim().toLowerCase();
    if (!filter) return state.nodes;
    const terms = filter.split(/\s+/).filter(Boolean);
    return state.nodes.filter(node => {
      const metricText = Object.entries(node.metrics || {}).map(([key, value]) => `${key} ${value}`).join(' ');
      const workText = `${node.deliverable || ''} ${node.acceptance || ''} ${node.externalRef || ''} ${node.dueDate || ''}`;
      const haystack = `${node.title} ${node.detail} ${node.type} ${node.status} ${node.branch} ${node.owner} ${node.priority} ${(node.tags || []).join(' ')} ${metricText} ${workText}`.toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  }

  function positionGraph(nodes) {
    const lanes = new Map();
    nodes.forEach(node => {
      const stage = NODE_TYPES[node.type]?.stage ?? 3;
      if (!lanes.has(stage)) lanes.set(stage, []);
      lanes.get(stage).push(node);
    });
    const positions = new Map();
    const stageX = [70, 270, 470, 670, 890, 1070];
    Array.from(lanes.entries()).forEach(([stage, stageNodes]) => {
      stageNodes.forEach((node, index) => {
        const spread = Math.max(stageNodes.length - 1, 1);
        const y = stageNodes.length === 1 ? 330 : 96 + (index * Math.min(118, 570 / spread));
        positions.set(node.id, { x: stageX[stage] || 670, y });
      });
    });
    return positions;
  }

  function getGraphPositions(nodes) {
    const auto = positionGraph(nodes);
    if (state.layoutMode !== 'free') return auto;
    const positions = new Map();
    nodes.forEach(node => {
      const fallback = auto.get(node.id) || { x: 670, y: 330 };
      const x = Number.isFinite(Number(node.x)) ? Number(node.x) : fallback.x;
      const y = Number.isFinite(Number(node.y)) ? Number(node.y) : fallback.y;
      positions.set(node.id, { x: Math.max(24, x), y: Math.max(58, y) });
    });
    return positions;
  }

  function getGraphViewport(nodes, positions) {
    const host = document.querySelector('.pm-graph-canvas, .pm-graph-stage, .program-map-workbench');
    const hostWidth = Math.max(320, Math.round(host?.clientWidth || window.innerWidth * 0.55 || 720));
    const hostHeight = Math.max(240, Math.round(host?.clientHeight || window.innerHeight * 0.45 || 480));
    if (!nodes.length) {
      return {
        minX: 0,
        minY: 0,
        width: Math.max(hostWidth, GRAPH_WORLD.width),
        height: Math.max(hostHeight, GRAPH_WORLD.height),
      };
    }
    const coords = nodes.map(node => positions.get(node.id)).filter(Boolean);
    const minX = Math.max(0, Math.min(...coords.map(pos => pos.x)) - GRAPH_WORLD.padding);
    const minY = Math.max(0, Math.min(...coords.map(pos => pos.y)) - GRAPH_WORLD.padding);
    const maxX = Math.max(...coords.map(pos => pos.x + 190));
    const maxY = Math.max(...coords.map(pos => pos.y + 140));
    return {
      minX,
      minY,
      width: Math.max(hostWidth, GRAPH_WORLD.width, Math.round(maxX - minX + GRAPH_WORLD.padding)),
      height: Math.max(hostHeight, GRAPH_WORLD.height, Math.round(maxY - minY + GRAPH_WORLD.padding)),
    };
  }

  function fitViewport() {
    const host = document.querySelector('.program-map-host, .program-map-workbench');
    if (!host || host.getClientRects().length === 0) return;
    const stage = document.querySelector('.pm-graph-scroll, .pm-graph-stage');
    if (stage) {
      stage.style.minWidth = '0';
      stage.style.minHeight = '0';
    }
    try { refreshMiniMapViewport(); } catch (_) {}
  }

  function currentGraphRuntime() {
    const nodes = visibleNodes();
    const positions = getGraphPositions(nodes);
    const viewport = getGraphViewport(nodes, positions);
    return { nodes, positions, viewport };
  }

  function clampGraphZoom(value) {
    return Math.max(0.45, Math.min(2.4, Math.round(value * 100) / 100));
  }

  function clampNodeX(value) {
    return Math.max(24, Math.min(GRAPH_WORLD.width - 150, Number(value) || 670));
  }

  function clampNodeY(value) {
    return Math.max(58, Math.min(GRAPH_WORLD.height - 90, Number(value) || 330));
  }

  function minimapMetrics(viewport) {
    const width = MINIMAP_FRAME.width;
    const height = MINIMAP_FRAME.height;
    const padding = MINIMAP_FRAME.padding;
    const innerWidth = width - padding * 2;
    const innerHeight = height - padding * 2;
    const scale = Math.min(innerWidth / Math.max(1, viewport.width), innerHeight / Math.max(1, viewport.height));
    const contentWidth = viewport.width * scale;
    const contentHeight = viewport.height * scale;
    return {
      width,
      height,
      scale,
      contentWidth,
      contentHeight,
      offsetX: (width - contentWidth) / 2,
      offsetY: (height - contentHeight) / 2,
    };
  }

  function ensureFreeLayout() {
    const auto = positionGraph(state.nodes);
    state.nodes.forEach(node => {
      const pos = auto.get(node.id) || { x: 670, y: 330 };
      if (!Number.isFinite(Number(node.x))) node.x = pos.x;
      if (!Number.isFinite(Number(node.y))) node.y = pos.y;
    });
  }

  function ensureLayoutForInteraction() {
    if (state.layoutMode === 'free') return;
    state.layoutMode = 'free';
    ensureFreeLayout();
  }

  function getGraphSvg() {
    return document.querySelector('#programMapGraphCanvas .pm-graph-svg');
  }

  function canvasPointFromEvent(event) {
    const svg = getGraphSvg();
    if (svg) {
      const ctm = svg.getScreenCTM?.();
      if (ctm) {
        try {
          const point = svg.createSVGPoint();
          point.x = event.clientX;
          point.y = event.clientY;
          const svgPoint = point.matrixTransform(ctm.inverse());
          if (Number.isFinite(svgPoint.x) && Number.isFinite(svgPoint.y)) {
            return { x: svgPoint.x, y: svgPoint.y };
          }
        } catch (_) {}
      }
    }
    const canvas = document.getElementById('programMapGraphCanvas');
    if (!canvas) return null;
    const { viewport } = currentGraphRuntime();
    const rect = canvas.getBoundingClientRect();
    const zoom = state.graphZoom || 1;
    return {
      x: viewport.minX + (canvas.scrollLeft + (event.clientX - rect.left)) / zoom,
      y: viewport.minY + (canvas.scrollTop + (event.clientY - rect.top)) / zoom,
    };
  }

  function renderNodeSvg(node, pos) {
    const type = NODE_TYPES[node.type] || NODE_TYPES.milestone;
    const status = STATUS_META[node.status] || STATUS_META.draft;
    const selected = node.id === state.selectedId;
    const active = node.id === state.activeId;
    const progress = gateProgress(node);
    const labelLines = splitLabel(node.title, 19);
    const tags = (node.tags || []).slice(0, 2).join(' · ');
    const progressWidth = Math.max(5, Math.round(130 * progress.pct / 100));
    const connectSource = state.connectMode && node.id === state.connectingFrom;
    const portMarkup = state.connectMode
      ? `<circle class="pm-node-connect-port" cx="150" cy="41" r="7"></circle>`
      : '';
    return `
      <g class="pm-svg-node ${selected ? 'is-selected' : ''} ${active ? 'is-active' : ''} ${connectSource ? 'is-connect-source' : ''}" data-pm-select="${escapeAttr(node.id)}" data-pm-drag="${escapeAttr(node.id)}" transform="translate(${pos.x},${pos.y})" tabindex="0" role="button" aria-label="${escapeAttr(node.title)}">
        <rect class="pm-node-card pm-status-${escapeAttr(status.tone)}" width="150" height="82" rx="12"></rect>
        <rect x="10" y="10" width="34" height="18" rx="9" fill="${type.color}" opacity="0.95"></rect>
        <text x="27" y="23" text-anchor="middle" class="pm-node-type">${escapeHtml(type.short)}</text>
        <text x="52" y="22" class="pm-node-status">${escapeHtml(status.label)}</text>
        <text x="12" y="45" class="pm-node-title">${escapeHtml(labelLines[0] || node.title)}</text>
        <text x="12" y="61" class="pm-node-title pm-node-title-sub">${escapeHtml(labelLines[1] || tags || node.branch || '')}</text>
        <rect x="12" y="70" width="130" height="5" rx="3" class="pm-node-progress-bg"></rect>
        <rect x="12" y="70" width="${progressWidth}" height="5" rx="3" fill="${type.color}" class="pm-node-progress"></rect>
        ${portMarkup}
      </g>`;
  }

  function renderStartWorkspace() {
    const workspace = state.workspace || defaultWorkspace();
    return `
      <div class="pm-start-workspace">
        <section class="pm-start-panel">
          <div class="pm-section-kicker">Workspace limpio</div>
          <h2>${escapeHtml(workspace.name || 'Programa sin definir')}</h2>
          <p>${escapeHtml(workspace.objective || DEFAULT_WORKSPACE.objective)}</p>
          <div class="pm-start-facts">
            <span>${escapeHtml(workspace.phase || 'Fase pendiente')}</span>
            <span>${escapeHtml(workspace.biosafety || 'Bioseguridad pendiente')}</span>
            <span>${escapeHtml(workspace.owner || 'Owner pendiente')}</span>
          </div>
          <div class="pm-start-actions">
            <button type="button" class="pm-btn primary" data-pm-action="blank-map">Primer nodo</button>
            <button type="button" class="pm-btn" data-pm-action="template-dbtl">DBTL</button>
            <button type="button" class="pm-btn" data-pm-action="template-evidence">Evidencia</button>
            <button type="button" class="pm-btn" data-pm-action="template-lab">Lab release</button>
            <button type="button" class="pm-btn" data-pm-action="create-work-package">Paquete operativo</button>
          </div>
        </section>
      </div>`;
  }

  function renderMiniMap(nodes, positions, viewport, edges) {
    if (!nodes.length) return '';
    const metrics = minimapMetrics(viewport);
    const snap = value => Math.round(value * 10) / 10;
    const edgeMarkup = edges.map(edge => {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (!from || !to) return '';
      const x1 = snap(metrics.offsetX + ((from.x + 75) - viewport.minX) * metrics.scale);
      const y1 = snap(metrics.offsetY + ((from.y + 41) - viewport.minY) * metrics.scale);
      const x2 = snap(metrics.offsetX + ((to.x + 75) - viewport.minX) * metrics.scale);
      const y2 = snap(metrics.offsetY + ((to.y + 41) - viewport.minY) * metrics.scale);
      return `<line class="pm-minimap-edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>`;
    }).join('');
    const nodeMarkup = nodes.map(node => {
      const pos = positions.get(node.id);
      if (!pos) return '';
      const type = NODE_TYPES[node.type] || NODE_TYPES.milestone;
      const width = Math.max(6, 150 * metrics.scale);
      const height = Math.max(5, 82 * metrics.scale);
      const x = snap(metrics.offsetX + (pos.x - viewport.minX) * metrics.scale);
      const y = snap(metrics.offsetY + (pos.y - viewport.minY) * metrics.scale);
      const radius = snap(Math.max(2, Math.min(6, width / 5)));
      return `<rect class="pm-minimap-node ${node.id === state.selectedId ? 'is-selected' : ''} ${node.id === state.activeId ? 'is-active' : ''}" x="${x}" y="${y}" width="${snap(width)}" height="${snap(height)}" rx="${radius}" fill="${escapeAttr(type.color)}"></rect>`;
    }).join('');

    return `
      <aside class="pm-minimap-shell" id="programMapMiniMapShell">
        <div class="pm-minimap-head"><strong>Mini-mapa</strong><span>click o arrastra</span></div>
        <svg id="programMapMiniMap" class="pm-minimap-svg" data-pm-minimap="1" viewBox="0 0 ${metrics.width} ${metrics.height}" preserveAspectRatio="none" aria-label="Mini mapa del programa">
          <rect class="pm-minimap-bounds" x="${snap(metrics.offsetX)}" y="${snap(metrics.offsetY)}" width="${snap(metrics.contentWidth)}" height="${snap(metrics.contentHeight)}" rx="10"></rect>
          <g>${edgeMarkup}</g>
          <g>${nodeMarkup}</g>
          <rect id="programMapMiniViewport" class="pm-minimap-viewport" x="${snap(metrics.offsetX)}" y="${snap(metrics.offsetY)}" width="${snap(metrics.contentWidth)}" height="${snap(metrics.contentHeight)}" rx="8"></rect>
        </svg>
        <div class="pm-minimap-copy">${nodes.length} nodos · ${Math.round((state.graphZoom || 1) * 100)}%</div>
      </aside>`;
  }

  function renderGraph() {
    const nodes = visibleNodes();
    const visibleIds = new Set(nodes.map(node => node.id));
    const positions = getGraphPositions(nodes);
    const viewport = getGraphViewport(nodes, positions);
    const stageWidth = Math.round(viewport.width * state.graphZoom);
    const stageHeight = Math.round(viewport.height * state.graphZoom);
    const edges = state.edges.filter(edge => visibleIds.has(edge.from) && visibleIds.has(edge.to));
    const edgeMarkup = edges.map(edge => {
      const relation = relationMeta(edge.label);
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (!from || !to) return '';
      const x1 = from.x + 150;
      const y1 = from.y + 41;
      const x2 = to.x;
      const y2 = to.y + 41;
      const midX = x1 + Math.max(24, (x2 - x1) / 2);
      const labelX = x1 + ((x2 - x1) / 2);
      const labelY = y1 + ((y2 - y1) / 2) - 8;
      return `
        <path class="pm-edge pm-edge-${escapeAttr(edge.status || 'propuesta')}" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2 - 8} ${y2}" marker-end="url(#pmArrow)"></path>
        <text class="pm-edge-label" x="${labelX}" y="${labelY}">${escapeHtml(relation?.label || edge.label || 'conecta')}</text>`;
    }).join('');

    const nodeMarkup = nodes.map(node => renderNodeSvg(node, positions.get(node.id))).join('');
    const empty = nodes.length ? '' : (state.filter ? '<div class="pm-empty-state">No hay nodos que coincidan con el filtro activo.</div>' : renderStartWorkspace());
    const minimap = nodes.length ? renderMiniMap(nodes, positions, viewport, edges) : '';
    const connectHint = state.connectMode
      ? (state.connectingFrom
        ? `Conectando desde ${getNode(state.connectingFrom)?.title || 'nodo'} · clic destino · Esc cancela`
        : 'Modo conectar · clic origen y destino · Esc cancela')
      : `Zoom ${Math.round(state.graphZoom * 100)}% · arrastra nodos o el fondo · rueda zoom · doble clic colocar nodo`;

    return `
      <div class="pm-graph-shell">
        <div class="pm-graph-toolbar">
          <div>
            <div class="pm-section-kicker">Grafo operativo</div>
            <strong>${nodes.length} nodos visibles · ${edges.length} relaciones</strong>
            <div class="pm-graph-nav-meta">${escapeHtml(connectHint)}</div>
          </div>
          <div class="pm-graph-actions">
            <button type="button" class="pm-btn" data-pm-action="place-node-canvas">Colocar nodo</button>
            <button type="button" class="pm-btn ${state.connectMode ? 'primary' : ''}" data-pm-action="toggle-connect-mode">${state.connectMode ? 'Conectando…' : 'Conectar nodos'}</button>
            <button type="button" class="pm-btn ${state.layoutMode === 'free' ? 'primary' : ''}" data-pm-action="toggle-layout">${state.layoutMode === 'free' ? 'Layout libre' : 'Auto layout'}</button>
            <button type="button" class="pm-btn" data-pm-action="zoom-out">-</button>
            <button type="button" class="pm-btn" data-pm-action="fit-graph">Ajustar</button>
            <button type="button" class="pm-btn" data-pm-action="center-active">Centrar</button>
            <button type="button" class="pm-btn" data-pm-action="zoom-in">+</button>
            <button type="button" class="pm-btn" data-pm-action="smart-layout">Ordenar grafo</button>
            <button type="button" class="pm-btn" data-pm-action="focus-critical">Foco critico</button>
            <button type="button" class="pm-btn" data-pm-action="auto-gates">Revisar gates</button>
            <button type="button" class="pm-btn" data-pm-view="handoff">Handoff</button>
            <button type="button" class="pm-btn" data-pm-action="branch-selected">Abrir rama</button>
            <button type="button" class="pm-btn primary" data-pm-action="promote-selected">Promover activo</button>
          </div>
        </div>
        <div class="pm-graph-body">
          <div class="pm-graph-canvas" id="programMapGraphCanvas">
            ${empty || `
            <div class="pm-graph-stage" style="width:${stageWidth}px;height:${stageHeight}px">
            <svg class="pm-graph-svg" viewBox="${viewport.minX} ${viewport.minY} ${viewport.width} ${viewport.height}" preserveAspectRatio="xMinYMin meet" style="width:${stageWidth}px;height:${stageHeight}px">
              <defs>
                <marker id="pmArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#6e7681"></path>
                </marker>
              </defs>
              <rect class="pm-graph-backdrop" data-pm-canvas-surface="1" x="${viewport.minX}" y="${viewport.minY}" width="${viewport.width}" height="${viewport.height}" fill="transparent"></rect>
              <g class="pm-lanes">
                <text x="70" y="44">Hipotesis</text><text x="270" y="44">Constructo</text><text x="470" y="44">Variantes</text><text x="670" y="44">Evidencia</text><text x="890" y="44">Decisiones</text><text x="1070" y="44">Hitos</text>
              </g>
              <g>${edgeMarkup}</g>
              <g id="pmConnectPreview" class="pm-connect-preview" style="display:none"><path id="pmConnectPreviewPath" class="pm-edge pm-edge-preview" marker-end="url(#pmArrow)"></path></g>
              <g>${nodeMarkup}</g>
            </svg>
            </div>`}
          </div>
          ${minimap}
        </div>
      </div>`;
  }

  function renderRail() {
    const stats = computeStats();
    const active = stats.active;
    const types = Object.entries(NODE_TYPES).map(([id, meta]) => `<option value="${id}" ${state.composerType === id ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`).join('');
    const branchRows = Array.from(new Set(state.nodes.map(node => node.branch).filter(Boolean))).map(branch => {
      const count = state.nodes.filter(node => node.branch === branch).length;
      const isActive = active?.branch === branch;
      return `<button type="button" class="pm-branch-row ${isActive ? 'active' : ''}" data-pm-filter-branch="${escapeAttr(branch)}"><span>${escapeHtml(branch)}</span><strong>${count}</strong></button>`;
    }).join('');

    return `
      <aside class="pm-rail">
        ${renderWorkspacePanel()}

        ${renderSnapshotsPanel()}

        <div class="pm-rail-card pm-active-card">
          <div class="pm-section-kicker">Autoridad activa</div>
          <div class="pm-active-title">${escapeHtml(active?.title || 'Sin rama activa')}</div>
          <div class="pm-active-detail">${escapeHtml(active ? `${active.branch || 'Rama sin nombre'} · ${NODE_TYPES[active.type]?.label || active.type}` : 'Crea o promueve un nodo para gobernar el Studio.')}</div>
          <div class="pm-authority-actions">
            <button type="button" class="pm-btn primary" data-pm-action="promote-selected">Promover</button>
            <button type="button" class="pm-btn" data-pm-route="canvas">Canvas</button>
          </div>
        </div>

        <div class="pm-rail-card">
          <div class="pm-section-kicker">Vistas</div>
          <div class="pm-view-stack">
            ${[
              ['map', 'Mapa vivo', 'Grafo y conexiones'],
              ['branches', 'Ramas', 'Variantes y linaje'],
              ['gates', 'Gates', 'Bloqueos y liberacion'],
              ['decisions', 'Decisiones', 'Go/no-go y handoff'],
              ['work', 'Trabajo', 'Paquetes operativos'],
              ['review', 'Revision', 'Calidad del grafo'],
              ['handoff', 'Handoff', 'Dossier y salidas'],
              ['research', 'Investigacion', 'Fuentes y evidencia'],
              ['timeline', 'Linea temporal', 'Auditoria operativa'],
            ].map(([id, label, detail]) => `
              <button type="button" class="pm-view-btn ${state.activeView === id ? 'active' : ''}" data-pm-view="${id}">
                <span>${label}</span><small>${detail}</small>
              </button>`).join('')}
          </div>
        </div>

        <div class="pm-rail-card">
          <div class="pm-section-kicker">Crear nodo</div>
          <label class="pm-field"><span>Tipo</span><select id="pmComposerType">${types}</select></label>
          <label class="pm-field"><span>Titulo</span><input id="pmComposerTitle" type="text" placeholder="Nueva variante, riesgo, dataset..."></label>
          <label class="pm-field"><span>Detalle</span><textarea id="pmComposerDetail" rows="3" placeholder="Por que existe este nodo y que debe desbloquear..."></textarea></label>
          <div class="pm-compose-actions">
            <button type="button" class="pm-btn primary" data-pm-action="create-linked-node">Crear conectado</button>
            <button type="button" class="pm-btn" data-pm-action="create-node">Crear suelto</button>
          </div>
        </div>

        <div class="pm-rail-card pm-map-builder-card">
          <div class="pm-section-kicker">Construir grafo propio</div>
          <div class="pm-compose-actions">
            <button type="button" class="pm-btn danger" data-pm-action="blank-map">Mapa blanco</button>
            <button type="button" class="pm-btn" data-pm-action="template-dbtl">Plantilla DBTL</button>
            <button type="button" class="pm-btn" data-pm-action="template-evidence">Plantilla evidencia</button>
            <button type="button" class="pm-btn" data-pm-action="template-lab">Plantilla lab</button>
          </div>
          <label class="pm-field"><span>Importar JSON</span><textarea id="pmImportJson" rows="4" placeholder="Pega un mapa exportado con nodes/edges..."></textarea></label>
          <button type="button" class="pm-btn primary" data-pm-action="import-json">Importar grafo</button>
        </div>

        <div class="pm-rail-card">
          <div class="pm-section-kicker">Ramas</div>
          <div class="pm-branch-list">${branchRows}</div>
        </div>
      </aside>`;
  }

  function renderMetricPills(node) {
    const metrics = node?.metrics || {};
    const entries = Object.entries(metrics).slice(0, 6);
    if (!entries.length) return '<span class="pm-muted">Sin metricas todavia.</span>';
    return entries.map(([key, value]) => `<span class="pm-metric-pill"><strong>${escapeHtml(value)}</strong>${escapeHtml(key)}</span>`).join('');
  }

  function renderWorkspacePanel() {
    const workspace = state.workspace || defaultWorkspace();
    return `
      <div class="pm-rail-card pm-workspace-card">
        <div class="pm-section-kicker">Programa</div>
        <label class="pm-field"><span>Nombre</span><input id="pmWorkspaceName" type="text" value="${escapeAttr(workspace.name)}"></label>
        <label class="pm-field"><span>Objetivo</span><textarea id="pmWorkspaceObjective" rows="3">${escapeHtml(workspace.objective || '')}</textarea></label>
        <div class="pm-edit-grid compact-fields">
          <label class="pm-field"><span>Organismo</span><input id="pmWorkspaceOrganism" type="text" value="${escapeAttr(workspace.organism || '')}" placeholder="E. coli, levadura..."></label>
          <label class="pm-field"><span>Chassis</span><input id="pmWorkspaceChassis" type="text" value="${escapeAttr(workspace.chassis || '')}" placeholder="cepa, linea, sistema..."></label>
          <label class="pm-field"><span>Bioseguridad</span><input id="pmWorkspaceBiosafety" type="text" value="${escapeAttr(workspace.biosafety || '')}"></label>
          <label class="pm-field"><span>Fase</span><input id="pmWorkspacePhase" type="text" value="${escapeAttr(workspace.phase || '')}"></label>
          <label class="pm-field"><span>Owner</span><input id="pmWorkspaceOwner" type="text" value="${escapeAttr(workspace.owner || '')}"></label>
          <label class="pm-field"><span>Revision</span><input id="pmWorkspaceReviewDate" type="date" value="${escapeAttr(workspace.reviewDate || '')}"></label>
        </div>
        <div class="pm-compose-actions">
          <button type="button" class="pm-btn primary" data-pm-action="save-workspace">Guardar programa</button>
          <button type="button" class="pm-btn" data-pm-action="create-work-package">Paquete operativo</button>
        </div>
      </div>`;
  }

  function renderSnapshotsPanel() {
    const rows = state.snapshots.slice(0, 5).map(snapshot => `
      <button type="button" class="pm-snapshot-row" data-pm-action="restore-snapshot" data-pm-snapshot-id="${escapeAttr(snapshot.id)}">
        <strong>${escapeHtml(snapshot.name)}</strong>
        <span>${escapeHtml(snapshot.time)} · ${snapshot.nodeCount ?? snapshot.nodes?.length ?? 0} nodos · ${snapshot.edgeCount ?? snapshot.edges?.length ?? 0} relaciones</span>
      </button>`).join('');
    return `
      <div class="pm-rail-card pm-snapshot-card">
        <div class="pm-section-kicker">Versiones</div>
        <div class="pm-compose-actions">
          <button type="button" class="pm-btn primary" data-pm-action="save-snapshot">Guardar snapshot</button>
          <button type="button" class="pm-btn" data-pm-action="copy-handoff">Copiar dossier</button>
        </div>
        <div class="pm-snapshot-list">${rows || '<div class="pm-muted">Sin snapshots todavia.</div>'}</div>
      </div>`;
  }

  function renderGates(node) {
    const gates = Array.isArray(node?.gates) ? node.gates : [];
    if (!gates.length) return '<div class="pm-muted">Este nodo no tiene gates definidos.</div>';
    return gates.map((gate, index) => `
      <button type="button" class="pm-gate-row ${gate.done ? 'done' : ''}" data-pm-gate="${index}">
        <span class="pm-gate-check">${gate.done ? '✓' : '○'}</span>
        <span>${escapeHtml(gate.label)}</span>
      </button>`).join('');
  }

  function renderConnections(node) {
    if (!node) return '';
    const connected = getConnected(node.id);
    const rows = [...connected.incoming, ...connected.outgoing].slice(0, 8).map(item => `
      <button type="button" class="pm-connection-row" data-pm-select="${escapeAttr(item.node.id)}">
        <span>${item.dir === 'from' ? '←' : '→'} ${escapeHtml(item.edge.label || 'conecta')}</span>
        <strong>${escapeHtml(truncate(item.node.title, 34))}</strong>
      </button>`).join('');
    return rows || '<div class="pm-muted">Sin conexiones. Crea un nodo conectado o abre una rama.</div>';
  }

  function renderEditForm(node) {
    const typeOptions = Object.entries(NODE_TYPES).map(([id, meta]) => `<option value="${id}" ${node.type === id ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`).join('');
    const statusOptions = Object.entries(STATUS_META).map(([id, meta]) => `<option value="${id}" ${node.status === id ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`).join('');
    const metrics = node.metrics || {};
    const tags = (node.tags || []).join(', ');
    return `
      <section class="pm-inspector-card pm-edit-card">
        <div class="pm-section-title">Editar nodo cientifico</div>
        <div class="pm-edit-grid">
          <label class="pm-field wide"><span>Titulo</span><input id="pmEditTitle" type="text" value="${escapeAttr(node.title)}"></label>
          <label class="pm-field"><span>Tipo</span><select id="pmEditType">${typeOptions}</select></label>
          <label class="pm-field"><span>Estado</span><select id="pmEditStatus">${statusOptions}</select></label>
          <label class="pm-field"><span>Rama</span><input id="pmEditBranch" type="text" value="${escapeAttr(node.branch || '')}"></label>
          <label class="pm-field"><span>Owner</span><input id="pmEditOwner" type="text" value="${escapeAttr(node.owner || '')}"></label>
          <label class="pm-field"><span>Prioridad</span><select id="pmEditPriority">
            ${['P0', 'P1', 'P2', 'P3'].map(priority => `<option value="${priority}" ${node.priority === priority ? 'selected' : ''}>${priority}</option>`).join('')}
          </select></label>
          <label class="pm-field wide"><span>Tags</span><input id="pmEditTags" type="text" value="${escapeAttr(tags)}" placeholder="hipoxia, reporter, BSL-1"></label>
          <label class="pm-field wide"><span>Detalle, razon biologica o criterio experimental</span><textarea id="pmEditDetail" rows="5">${escapeHtml(node.detail || '')}</textarea></label>
          <label class="pm-field"><span>Fecha objetivo</span><input id="pmEditDueDate" type="date" value="${escapeAttr(node.dueDate || '')}"></label>
          <label class="pm-field"><span>Referencia externa</span><input id="pmEditExternalRef" type="text" value="${escapeAttr(node.externalRef || '')}" placeholder="ELN, DOI, ticket, lote..."></label>
          <label class="pm-field wide"><span>Entregable</span><input id="pmEditDeliverable" type="text" value="${escapeAttr(node.deliverable || '')}" placeholder="Salida concreta que este nodo debe producir"></label>
          <label class="pm-field wide"><span>Criterio de aceptacion</span><textarea id="pmEditAcceptance" rows="3" placeholder="Como sabremos que este nodo esta listo para avanzar">${escapeHtml(node.acceptance || '')}</textarea></label>
        </div>
        <div class="pm-edit-grid metrics">
          <label class="pm-field"><span>Evidencia</span><input id="pmMetricEvidence" type="number" min="0" max="100" value="${escapeAttr(metrics.evidencia ?? metrics.confianza ?? 0)}"></label>
          <label class="pm-field"><span>Readiness</span><input id="pmMetricReadiness" type="number" min="0" max="100" value="${escapeAttr(metrics.readiness ?? metrics.impacto ?? 0)}"></label>
          <label class="pm-field"><span>Riesgo</span><input id="pmMetricRisk" type="number" min="0" max="100" value="${escapeAttr(metrics.riesgo ?? metrics.burden ?? 0)}"></label>
          <label class="pm-field"><span>X libre</span><input id="pmEditX" type="number" min="24" max="${GRAPH_WORLD.width - 150}" value="${escapeAttr(Math.round(Number(node.x) || 670))}"></label>
          <label class="pm-field"><span>Y libre</span><input id="pmEditY" type="number" min="58" max="${GRAPH_WORLD.height - 90}" value="${escapeAttr(Math.round(Number(node.y) || 330))}"></label>
          <label class="pm-field"><span>Layout</span><select id="pmEditLayout"><option value="auto" ${state.layoutMode === 'auto' ? 'selected' : ''}>Auto</option><option value="free" ${state.layoutMode === 'free' ? 'selected' : ''}>Libre</option></select></label>
        </div>
        <div class="pm-compose-actions">
          <button type="button" class="pm-btn primary" data-pm-action="save-edits">Guardar cambios</button>
          <button type="button" class="pm-btn" data-pm-action="duplicate-node">Duplicar como rama</button>
          <button type="button" class="pm-btn danger" data-pm-action="delete-node">Eliminar nodo</button>
        </div>
      </section>`;
  }

  function renderGateEditor(node) {
    const gates = Array.isArray(node?.gates) ? node.gates : [];
    const rows = gates.map((gate, index) => `
      <div class="pm-gate-editor-row ${gate.done ? 'done' : ''}">
        <button type="button" class="pm-gate-toggle" data-pm-gate="${index}">${gate.done ? 'Completado' : 'Pendiente'}</button>
        <input type="text" data-pm-gate-label="${index}" value="${escapeAttr(gate.label)}">
        <button type="button" class="pm-mini-danger" data-pm-action="remove-gate" data-pm-gate-index="${index}">Quitar</button>
      </div>`).join('');
    return `
      <section class="pm-inspector-card">
        <div class="pm-section-title">Gates editables</div>
        <div class="pm-gate-editor">${rows || '<div class="pm-muted">Sin gates definidos.</div>'}</div>
        <div class="pm-inline-create">
          <input id="pmNewGateLabel" type="text" placeholder="Nuevo gate o criterio go/no-go">
          <button type="button" class="pm-btn" data-pm-action="add-gate">Añadir gate</button>
        </div>
        <button type="button" class="pm-btn primary" data-pm-action="save-edits">Guardar gates</button>
      </section>`;
  }

  function renderResearchPanel(node) {
    const defaultQuery = escapeAttr([node.title, node.branch, (node.tags || []).join(' ')].filter(Boolean).join(' '));
    return `
      <section class="pm-inspector-card pm-research-card">
        <div class="pm-section-title">Investigar y capturar evidencia</div>
        <label class="pm-field"><span>Pregunta o busqueda</span><input id="pmResearchQuery" type="text" value="${defaultQuery}" placeholder="promoter hypoxia E coli burden"></label>
        <div class="pm-research-actions">
          <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="pubmed">PubMed</button>
          <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="scholar">Scholar</button>
          <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="ncbi">NCBI</button>
          <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="uniprot">UniProt</button>
          <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="igem">iGEM Parts</button>
        </div>
        <label class="pm-field"><span>Hallazgo interpretable</span><textarea id="pmResearchFinding" rows="4" placeholder="Que encontraste, como afecta a la rama y que incertidumbre queda..."></textarea></label>
        <div class="pm-edit-grid">
          <label class="pm-field"><span>Fuente / DOI / URL</span><input id="pmResearchSource" type="text" placeholder="doi.org/... o PMID"></label>
          <label class="pm-field"><span>Fuerza</span><select id="pmEvidenceStrength"><option value="alta">Alta</option><option value="media" selected>Media</option><option value="baja">Baja</option><option value="contradictoria">Contradictoria</option></select></label>
        </div>
        <div class="pm-compose-actions">
          <button type="button" class="pm-btn primary" data-pm-action="capture-evidence">Guardar evidencia ligada</button>
          <button type="button" class="pm-btn" data-pm-action="create-dataset-from-evidence">Crear dataset esperado</button>
        </div>
      </section>`;
  }

  function renderScientificActions() {
    return `
      <section class="pm-inspector-card">
        <div class="pm-section-title">Hacer trabajo desde este nodo</div>
        <div class="pm-work-action-grid">
          <button type="button" class="pm-route-btn" data-pm-action="quick-work-node" data-pm-type="simulation"><strong>Diseñar simulacion</strong><span>Parametros, sensibilidad y resultado esperado</span></button>
          <button type="button" class="pm-route-btn" data-pm-action="quick-work-node" data-pm-type="protocol"><strong>Preparar protocolo</strong><span>Controles, materiales y handoff lab</span></button>
          <button type="button" class="pm-route-btn" data-pm-action="quick-work-node" data-pm-type="risk"><strong>Añadir riesgo</strong><span>Mitigacion, owner y bloqueo</span></button>
          <button type="button" class="pm-route-btn" data-pm-action="quick-work-node" data-pm-type="approval"><strong>Pedir aprobacion</strong><span>Revision, firma y auditoria</span></button>
        </div>
      </section>`;
  }

  function renderNodeWorkSummary(node) {
    const items = [
      ['Owner', node.owner || 'Pendiente'],
      ['Fecha objetivo', node.dueDate || 'Sin fecha'],
      ['Entregable', node.deliverable || 'Pendiente de definir'],
      ['Aceptacion', node.acceptance || 'Sin criterio escrito'],
      ['Referencia', node.externalRef || 'Sin referencia externa'],
    ];
    return `
      <section class="pm-inspector-card pm-node-work-card">
        <div class="pm-section-title">Trabajo y entregables</div>
        <div class="pm-work-summary-grid">
          ${items.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}
        </div>
      </section>`;
  }

  function renderRelationEditor(node) {
    const options = state.nodes.map(candidate => `<option value="${escapeAttr(candidate.id)}" ${candidate.id === node.id ? 'selected' : ''}>${escapeHtml(candidate.title)} · ${escapeHtml(candidate.branch || candidate.type)}</option>`).join('');
    const targetDefault = state.nodes.find(candidate => candidate.id !== node.id)?.id || node.id;
    const relationOptions = RELATION_TYPES.map(type => `<option value="${escapeAttr(type.id)}">${escapeHtml(type.label)}</option>`).join('');
    const edgeRows = state.edges
      .filter(edge => edge.from === node.id || edge.to === node.id)
      .map(edge => {
        const from = state.nodes.find(candidate => candidate.id === edge.from);
        const to = state.nodes.find(candidate => candidate.id === edge.to);
        const relation = relationMeta(edge.label);
        return `<div class="pm-edge-editor-row">
          <div><span>${escapeHtml(relation?.label || edge.label || 'Relacion')} · ${escapeHtml(edge.status || 'propuesta')} · ${escapeHtml(edge.confidence || 'media')}</span><strong>${escapeHtml(from?.title || edge.from)} -> ${escapeHtml(to?.title || edge.to)}</strong><small>${escapeHtml(edge.rationale || 'Sin racional registrado.')}</small></div>
          <button type="button" class="pm-mini-danger" data-pm-action="delete-edge" data-pm-edge-id="${escapeAttr(edge.id)}">Quitar</button>
        </div>`;
      }).join('');
    return `
      <section class="pm-inspector-card pm-relation-card">
        <div class="pm-section-title">Relaciones del grafo</div>
        <div class="pm-edit-grid">
          <label class="pm-field"><span>Desde</span><select id="pmEdgeFrom">${options}</select></label>
          <label class="pm-field"><span>Hacia</span><select id="pmEdgeTo">${state.nodes.map(candidate => `<option value="${escapeAttr(candidate.id)}" ${candidate.id === targetDefault ? 'selected' : ''}>${escapeHtml(candidate.title)} · ${escapeHtml(candidate.branch || candidate.type)}</option>`).join('')}</select></label>
          <label class="pm-field"><span>Tipo de relacion</span><select id="pmEdgeLabel">${relationOptions}</select></label>
          <label class="pm-field"><span>Estado</span><select id="pmEdgeStatus"><option value="propuesta">Propuesta</option><option value="validada">Validada</option><option value="bloqueante">Bloqueante</option><option value="retirada">Retirada</option></select></label>
          <label class="pm-field"><span>Confianza</span><select id="pmEdgeConfidence"><option value="alta">Alta</option><option value="media" selected>Media</option><option value="baja">Baja</option><option value="desconocida">Desconocida</option></select></label>
          <label class="pm-field wide"><span>Racional</span><textarea id="pmEdgeRationale" rows="3" placeholder="Por que existe esta relacion, que evidencia la sostiene o que desbloquea..."></textarea></label>
        </div>
        <div class="pm-compose-actions">
          <button type="button" class="pm-btn primary" data-pm-action="add-edge">Crear relacion</button>
          <button type="button" class="pm-btn" data-pm-action="connect-active">Conectar con activo</button>
        </div>
        <div class="pm-edge-editor-list">${edgeRows || '<div class="pm-muted">Sin relaciones directas para este nodo.</div>'}</div>
      </section>`;
  }

  function renderInspector() {
    const node = getSelectedNode();
    if (!node) {
      return `<aside class="pm-inspector">
        <section class="pm-inspector-card pm-node-summary-card">
          <div class="pm-section-title">Sin nodo seleccionado</div>
          <p>El workspace esta listo para crear un grafo operativo propio.</p>
          <div class="pm-node-actions">
            <button type="button" class="pm-btn primary" data-pm-action="blank-map">Crear primer nodo</button>
            <button type="button" class="pm-btn" data-pm-action="create-work-package">Paquete operativo</button>
            <button type="button" class="pm-btn" data-pm-view="review">Revision</button>
          </div>
        </section>
      </aside>`;
    }
    const type = NODE_TYPES[node.type] || NODE_TYPES.milestone;
    const status = STATUS_META[node.status] || STATUS_META.draft;
    const progress = gateProgress(node);
    const isActive = node.id === state.activeId;
    const tags = (node.tags || []).map(tag => `<span class="pm-tag">${escapeHtml(tag)}</span>`).join('');
    return `
      <aside class="pm-inspector">
        <section class="pm-inspector-card pm-node-summary-card">
          <div class="pm-inspector-head">
            <div>
              <div class="pm-type-pill" style="--pm-type-color:${type.color}">${escapeHtml(type.label)}</div>
              <h2>${escapeHtml(node.title)}</h2>
            </div>
            <span class="pm-state-pill pm-state-${escapeAttr(status.tone)}">${escapeHtml(status.label)}</span>
          </div>
          <p>${escapeHtml(node.detail || 'Sin descripcion.')}</p>
          <div class="pm-tags">${tags || '<span class="pm-tag muted">sin tags</span>'}</div>
          <div class="pm-progress-line"><span style="width:${progress.pct}%"></span></div>
          <div class="pm-progress-copy">${progress.done}/${progress.total} gates completos${isActive ? ' · autoridad activa' : ''}</div>
          <div class="pm-node-actions">
            <button type="button" class="pm-btn primary" data-pm-action="promote-selected">Promover activo</button>
            <button type="button" class="pm-btn" data-pm-action="branch-selected">Abrir rama</button>
            <button type="button" class="pm-btn danger" data-pm-action="${node.status === 'blocked' ? 'unblock-selected' : 'block-selected'}">${node.status === 'blocked' ? 'Desbloquear' : 'Bloquear'}</button>
          </div>
        </section>

        ${renderEditForm(node)}

        ${renderResearchPanel(node)}

        ${renderScientificActions()}

        ${renderNodeWorkSummary(node)}

        ${renderRelationEditor(node)}

        <section class="pm-inspector-card">
          <div class="pm-section-title">Acciones Studio</div>
          <div class="pm-route-grid">
            ${ROUTES.map(route => `<button type="button" class="pm-route-btn" data-pm-route="${escapeAttr(route.id)}"><strong>${escapeHtml(route.label)}</strong><span>${escapeHtml(route.detail)}</span></button>`).join('')}
          </div>
          <div class="pm-route-grid compact">
            <button type="button" class="pm-route-btn" data-pm-route="compile"><strong>Compilar</strong><span>Generar salidas</span></button>
            <button type="button" class="pm-route-btn" data-pm-route="diff"><strong>Diff</strong><span>Comparar ramas</span></button>
            <button type="button" class="pm-route-btn" data-pm-route="cost"><strong>Coste</strong><span>Cotizacion</span></button>
            <button type="button" class="pm-route-btn" data-pm-route="protocol"><strong>Protocolo</strong><span>Handoff</span></button>
          </div>
        </section>

        ${renderGateEditor(node)}

        <section class="pm-inspector-card">
          <div class="pm-section-title">Decidir sobre esta rama</div>
          <div class="pm-decision-grid">
            <button type="button" class="pm-decision go" data-pm-action="decision-go">Go</button>
            <button type="button" class="pm-decision hold" data-pm-action="decision-hold">Hold</button>
            <button type="button" class="pm-decision rerun" data-pm-action="decision-rerun">Rerun</button>
            <button type="button" class="pm-decision no-go" data-pm-action="decision-nogo">No-go</button>
          </div>
        </section>

        <section class="pm-inspector-card">
          <div class="pm-section-title">Metricas y contexto</div>
          <div class="pm-metric-grid">${renderMetricPills(node)}</div>
        </section>

        <section class="pm-inspector-card">
          <div class="pm-section-title">Conexiones</div>
          <div class="pm-connection-list">${renderConnections(node)}</div>
        </section>
      </aside>`;
  }

  function renderBranchesView() {
    const branches = Array.from(new Set(state.nodes.map(node => node.branch).filter(Boolean)));
    return `
      <div class="pm-board-shell">
        ${branches.map(branch => {
          const nodes = state.nodes.filter(node => node.branch === branch);
          const active = getActiveNode()?.branch === branch;
          return `<section class="pm-branch-column ${active ? 'active' : ''}">
            <header><strong>${escapeHtml(branch)}</strong><span>${nodes.length} nodos</span></header>
            ${nodes.map(node => `<button type="button" class="pm-branch-node pm-status-${escapeAttr(STATUS_META[node.status]?.tone || 'draft')}" data-pm-select="${escapeAttr(node.id)}"><span>${escapeHtml(NODE_TYPES[node.type]?.short || node.type)}</span><strong>${escapeHtml(node.title)}</strong></button>`).join('')}
          </section>`;
        }).join('')}
      </div>`;
  }

  function renderGatesView() {
    const rows = state.nodes.map(node => {
      const progress = gateProgress(node);
      return `<div class="pm-gate-board-row" data-pm-select="${escapeAttr(node.id)}">
        <div><strong>${escapeHtml(node.title)}</strong><span>${escapeHtml(NODE_TYPES[node.type]?.label || node.type)} · ${escapeHtml(node.branch || '')}</span></div>
        <div class="pm-progress-line"><span style="width:${progress.pct}%"></span></div>
        <strong>${progress.done}/${progress.total}</strong>
      </div>`;
    }).join('');
    return `<div class="pm-board-shell single"><section class="pm-wide-card"><header><strong>Gates de liberacion</strong><button type="button" class="pm-btn" data-pm-action="auto-gates">Revisar con contexto actual</button></header>${rows}</section></div>`;
  }

  function renderDecisionsView() {
    const decisions = state.nodes.filter(node => node.type === 'decision');
    const rows = decisions.map(node => `<button type="button" class="pm-decision-card" data-pm-select="${escapeAttr(node.id)}"><strong>${escapeHtml(node.title)}</strong><span>${escapeHtml(node.detail)}</span><small>${escapeHtml(node.branch || 'sin rama')}</small></button>`).join('');
    return `<div class="pm-board-shell single"><section class="pm-wide-card"><header><strong>Registro de decisiones</strong><button type="button" class="pm-btn primary" data-pm-action="decision-go">Nueva decision Go</button></header>${rows || '<div class="pm-muted">Todavia no hay decisiones.</div>'}</section></div>`;
  }

  function renderWorkView() {
    if (!state.nodes.length) return `<div class="pm-board-shell single"><section class="pm-wide-card">${renderStartWorkspace()}</section></div>`;
    return `
      <div class="pm-board-shell pm-work-board">
        ${WORK_LANES.map(lane => {
          const laneNodes = state.nodes.filter(node => workLaneForNode(node).id === lane.id);
          return `<section class="pm-branch-column pm-work-lane">
            <header><strong>${escapeHtml(lane.label)}</strong><span>${laneNodes.length}</span></header>
            ${laneNodes.map(node => {
              const progress = gateProgress(node);
              const status = STATUS_META[node.status] || STATUS_META.draft;
              return `<button type="button" class="pm-work-card pm-status-${escapeAttr(status.tone)}" data-pm-select="${escapeAttr(node.id)}">
                <span>${escapeHtml(NODE_TYPES[node.type]?.label || node.type)} · ${escapeHtml(node.priority || 'P1')}</span>
                <strong>${escapeHtml(node.title)}</strong>
                <small>${escapeHtml(node.owner || 'sin owner')} · ${node.dueDate ? escapeHtml(node.dueDate) + ' · ' : ''}${progress.done}/${progress.total} gates · ${escapeHtml(status.label)}</small>
                <em>${escapeHtml(node.deliverable || node.acceptance || 'Entregable pendiente')}</em>
              </button>`;
            }).join('') || '<div class="pm-muted">Sin trabajo en este carril.</div>'}
          </section>`;
        }).join('')}
      </div>`;
  }

  function renderReviewView() {
    const issues = reviewIssues();
    const score = readinessScore();
    const rows = issues.map(issue => `<button type="button" class="pm-review-row pm-review-${escapeAttr(issue.severity)}" ${issue.nodeId ? `data-pm-select="${escapeAttr(issue.nodeId)}"` : ''}>
      <span>${escapeHtml(issue.severity)}</span>
      <strong>${escapeHtml(issue.title)}</strong>
      <small>${escapeHtml(issue.detail)}</small>
      <em>${escapeHtml(issue.action || 'Revisar')}</em>
    </button>`).join('');
    return `
      <div class="pm-board-shell single">
        <section class="pm-wide-card pm-review-card">
          <header><strong>Revision operativa</strong><button type="button" class="pm-btn primary" data-pm-action="create-work-package">Generar paquete operativo</button></header>
          <div class="pm-readiness-panel">
            <div><strong>${score}%</strong><span>readiness del programa</span></div>
            <p>${escapeHtml(state.workspace?.objective || DEFAULT_WORKSPACE.objective)}</p>
          </div>
          <div class="pm-review-list">${rows || '<div class="pm-empty-state compact">Sin incidencias abiertas. El grafo tiene autoridad, relaciones, gates y trazabilidad minima.</div>'}</div>
        </section>
      </div>`;
  }

  function handoffSections() {
    const active = getActiveNode();
    const blockers = state.nodes.filter(node => node.status === 'blocked' || node.type === 'risk');
    const deliverables = state.nodes.filter(node => node.deliverable || node.type === 'milestone' || node.type === 'protocol' || node.type === 'dataset');
    const openGates = state.nodes.flatMap(node => (node.gates || [])
      .map((gate, index) => ({ node, gate, index }))
      .filter(item => !item.gate.done)
      .slice(0, 2));
    const decisions = state.nodes.filter(node => node.type === 'decision');
    return { active, blockers, deliverables, openGates, decisions, issues: reviewIssues() };
  }

  function handoffMarkdown() {
    const sections = handoffSections();
    const workspace = state.workspace || defaultWorkspace();
    const lines = [
      `# Mapa Vivo - ${workspace.name || 'Programa'}`,
      '',
      `Objetivo: ${workspace.objective || DEFAULT_WORKSPACE.objective}`,
      `Fase: ${workspace.phase || 'Pendiente'}`,
      `Bioseguridad: ${workspace.biosafety || 'Pendiente'}`,
      `Owner: ${workspace.owner || 'Pendiente'}`,
      `Autoridad activa: ${sections.active?.title || 'Sin nodo activo'}`,
      `Readiness: ${readinessScore()}%`,
      '',
      '## Bloqueos y riesgos',
      ...(sections.blockers.length ? sections.blockers.map(node => `- ${node.priority || 'P1'} · ${node.title} · ${node.owner || 'sin owner'} · ${node.detail || 'sin detalle'}`) : ['- Sin bloqueos registrados.']),
      '',
      '## Entregables',
      ...(sections.deliverables.length ? sections.deliverables.map(node => `- ${node.title}: ${node.deliverable || node.detail || 'entregable pendiente'}${node.dueDate ? ` · fecha ${node.dueDate}` : ''}`) : ['- Sin entregables definidos.']),
      '',
      '## Gates abiertos',
      ...(sections.openGates.length ? sections.openGates.slice(0, 12).map(item => `- ${item.node.title}: ${item.gate.label}`) : ['- Sin gates abiertos.']),
      '',
      '## Decisiones',
      ...(sections.decisions.length ? sections.decisions.map(node => `- ${node.title}: ${node.detail || 'sin racional'}`) : ['- Sin decisiones registradas.']),
      '',
      '## Incidencias de revision',
      ...(sections.issues.length ? sections.issues.slice(0, 12).map(issue => `- ${issue.severity}: ${issue.title} - ${issue.detail}`) : ['- Sin incidencias abiertas.']),
    ];
    return lines.join('\n');
  }

  function renderHandoffView() {
    const sections = handoffSections();
    const deliverableRows = sections.deliverables.map(node => `<button type="button" class="pm-handoff-row" data-pm-select="${escapeAttr(node.id)}"><span>${escapeHtml(NODE_TYPES[node.type]?.label || node.type)} · ${escapeHtml(node.owner || 'sin owner')}</span><strong>${escapeHtml(node.title)}</strong><small>${escapeHtml(node.deliverable || node.detail || 'Entregable pendiente')}${node.dueDate ? ` · ${escapeHtml(node.dueDate)}` : ''}</small></button>`).join('');
    const blockerRows = sections.blockers.map(node => `<button type="button" class="pm-handoff-row pm-review-warning" data-pm-select="${escapeAttr(node.id)}"><span>${escapeHtml(node.priority || 'P1')} · bloqueo</span><strong>${escapeHtml(node.title)}</strong><small>${escapeHtml(node.detail || 'Sin detalle')}</small></button>`).join('');
    const gateRows = sections.openGates.slice(0, 12).map(item => `<button type="button" class="pm-handoff-row" data-pm-select="${escapeAttr(item.node.id)}"><span>Gate abierto</span><strong>${escapeHtml(item.node.title)}</strong><small>${escapeHtml(item.gate.label)}</small></button>`).join('');
    return `
      <div class="pm-board-shell single">
        <section class="pm-wide-card pm-handoff-card">
          <header><strong>Dossier de handoff</strong><button type="button" class="pm-btn primary" data-pm-action="copy-handoff">Copiar dossier</button></header>
          <div class="pm-handoff-summary">
            <div><span>Autoridad</span><strong>${escapeHtml(sections.active?.title || 'Sin autoridad')}</strong></div>
            <div><span>Readiness</span><strong>${readinessScore()}%</strong></div>
            <div><span>Bloqueos</span><strong>${sections.blockers.length}</strong></div>
            <div><span>Entregables</span><strong>${sections.deliverables.length}</strong></div>
          </div>
          <div class="pm-handoff-grid">
            <section><div class="pm-section-kicker">Entregables</div>${deliverableRows || '<div class="pm-muted">Sin entregables definidos.</div>'}</section>
            <section><div class="pm-section-kicker">Bloqueos</div>${blockerRows || '<div class="pm-muted">Sin bloqueos registrados.</div>'}</section>
            <section><div class="pm-section-kicker">Siguiente trabajo</div>${gateRows || '<div class="pm-muted">Sin gates abiertos.</div>'}</section>
          </div>
        </section>
      </div>`;
  }

  function renderResearchView() {
    const evidenceNodes = state.nodes.filter(node => node.type === 'evidence' || node.type === 'dataset');
    const rows = evidenceNodes.map(node => {
      const linked = getConnected(node.id);
      const target = linked.incoming[0]?.node || linked.outgoing[0]?.node;
      return `<button type="button" class="pm-evidence-row" data-pm-select="${escapeAttr(node.id)}">
        <span>${escapeHtml(node.type === 'dataset' ? 'Dataset' : 'Evidencia')} · ${escapeHtml(node.branch || 'sin rama')}</span>
        <strong>${escapeHtml(node.title)}</strong>
        <small>${escapeHtml(target ? `Ligada a ${target.title}` : node.detail || 'Sin enlace')}</small>
      </button>`;
    }).join('');
    return `
      <div class="pm-board-shell single">
        <section class="pm-wide-card pm-research-board">
          <header>
            <strong>Investigacion y evidencia del programa</strong>
            <button type="button" class="pm-btn primary" data-pm-action="capture-evidence">Capturar evidencia del inspector</button>
          </header>
          <div class="pm-research-board-grid">
            <div>
              <div class="pm-section-kicker">Fuentes rapidas</div>
              <div class="pm-research-actions board">
                <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="pubmed">PubMed</button>
                <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="scholar">Scholar</button>
                <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="ncbi">NCBI</button>
                <button type="button" class="pm-btn" data-pm-action="open-research" data-pm-source="igem">iGEM Parts</button>
              </div>
            </div>
            <div>
              <div class="pm-section-kicker">Evidencia capturada</div>
              <div class="pm-evidence-list">${rows || '<div class="pm-muted">Todavia no hay evidencias. Selecciona un nodo, escribe un hallazgo en el inspector y guardalo.</div>'}</div>
            </div>
          </div>
        </section>
      </div>`;
  }

  function renderTimelineView() {
    const rows = state.events.map(event => `<div class="pm-event-row pm-event-${escapeAttr(event.tone)}"><span>${escapeHtml(event.time)}</span><strong>${escapeHtml(event.text)}</strong></div>`).join('');
    return `<div class="pm-board-shell single"><section class="pm-wide-card"><header><strong>Linea temporal operativa</strong><button type="button" class="pm-btn" data-pm-action="export-json">Exportar JSON</button></header>${rows || '<div class="pm-muted">Sin eventos todavia.</div>'}</section></div>`;
  }

  function renderCenter() {
    if (state.activeView === 'branches') return renderBranchesView();
    if (state.activeView === 'gates') return renderGatesView();
    if (state.activeView === 'decisions') return renderDecisionsView();
    if (state.activeView === 'work') return renderWorkView();
    if (state.activeView === 'review') return renderReviewView();
    if (state.activeView === 'handoff') return renderHandoffView();
    if (state.activeView === 'research') return renderResearchView();
    if (state.activeView === 'timeline') return renderTimelineView();
    return renderGraph();
  }

  function renderHeader() {
    const authority = getAuthority();
    const stats = authority.stats || computeStats();
    return `
      <div class="pm-header">
        <div class="pm-header-main">
          <div class="pm-header-icon">◎</div>
          <div>
            <div class="pm-kicker">Mapa Vivo del Programa</div>
            <h1>${escapeHtml(authority.title)}</h1>
            <p>${escapeHtml(authority.detail)}</p>
          </div>
        </div>
        <div class="pm-header-actions">
          <button type="button" class="pm-btn" data-pm-action="sync-editor">Capturar activo</button>
          <button type="button" class="pm-btn" data-pm-action="create-work-package">Paquete operativo</button>
          <button type="button" class="pm-btn" data-pm-view="review">Revision</button>
          <button type="button" class="pm-btn" data-pm-action="save-snapshot">Snapshot</button>
          <button type="button" class="pm-btn" data-pm-action="copy-handoff">Dossier</button>
          <button type="button" class="pm-btn" data-pm-action="export-json">Exportar</button>
          <button type="button" class="pm-btn danger" data-pm-action="new-workspace">Nuevo workspace</button>
          <button type="button" class="pm-btn primary" data-pm-action="close">Volver</button>
        </div>
        <div class="pm-stat-strip">
          <div><strong>${stats.nodes}</strong><span>nodos</span></div>
          <div><strong>${stats.edges}</strong><span>relaciones</span></div>
          <div><strong>${stats.branches}</strong><span>ramas</span></div>
          <div><strong>${stats.gatePct}%</strong><span>gates</span></div>
          <div><strong>${stats.readiness}%</strong><span>readiness</span></div>
          <div><strong>${stats.issues}</strong><span>incidencias</span></div>
          <div><strong>${stats.blockers}</strong><span>bloqueos</span></div>
          <div><strong>${stats.decisions}</strong><span>decisiones</span></div>
        </div>
      </div>`;
  }

  function renderShell() {
    return `
      <div class="program-map-workbench" id="programMapWorkbench">
        ${renderHeader()}
        <div class="pm-filter-row">
          <input id="pmGlobalFilter" class="pm-filter-input" value="${escapeAttr(state.filter)}" placeholder="Filtrar por rama, tipo, estado, owner, tag o decision...">
          <button type="button" class="pm-btn" data-pm-action="clear-filter">Limpiar</button>
          <button type="button" class="pm-btn" data-pm-action="connect-active">Conectar seleccionado a activo</button>
          <button type="button" class="pm-btn" data-pm-view="research">Investigar</button>
          <button type="button" class="pm-btn primary" data-pm-action="decision-go">Registrar decision</button>
        </div>
        <div class="pm-layout">
          ${renderRail()}
          <main class="pm-center">${renderCenter()}</main>
          ${renderInspector()}
        </div>
      </div>`;
  }

  function handlePointerMove(event) {
    if (state.minimapDragging) updateMiniMapPan(event);
    else if (state.dragging) updateNodeDrag(event);
    else if (state.canvasPanning) updateCanvasPan(event);
    else if (state.connectMode && state.connectingFrom) updateConnectPreview(event);
  }

  function handlePointerEnd() {
    endNodeDrag();
    endCanvasPan();
    endMiniMapPan();
    disarmPointerSession();
  }

  function armPointerSession() {
    if (pointerSessionActive) return;
    pointerSessionActive = true;
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointerup', handlePointerEnd, true);
    document.addEventListener('pointercancel', handlePointerEnd, true);
  }

  function disarmPointerSession() {
    if (!pointerSessionActive) return;
    if (state.dragging || state.canvasPanning || state.minimapDragging) return;
    pointerSessionActive = false;
    document.removeEventListener('pointermove', handlePointerMove, true);
    document.removeEventListener('pointerup', handlePointerEnd, true);
    document.removeEventListener('pointercancel', handlePointerEnd, true);
  }

  function ensureKeyboardTracking() {
    if (keyboardTrackingBound) return;
    keyboardTrackingBound = true;
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (state.connectMode || state.connectingFrom) {
        state.connectMode = false;
        state.connectingFrom = null;
        render();
        notify('Modo conectar cancelado.', 'info');
        return;
      }
      if (state.placingNode) {
        state.placingNode = false;
        render();
        notify('Modo colocar nodo cancelado.', 'info');
      }
    });
  }

  function ensurePointerTracking() {
    if (pointerTrackingBound) return;
    pointerTrackingBound = true;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
  }

  function bind(root) {
    ensurePointerTracking();
    ensureKeyboardTracking();
    if (root.dataset.programMapClickBound !== '1') {
      root.dataset.programMapClickBound = '1';

      root.addEventListener('click', event => {
        const canvas = event.target.closest('#programMapGraphCanvas');
        if (state.placingNode && canvas && !event.target.closest('[data-pm-drag], [data-pm-action], button, input, textarea, select, .pm-minimap-shell, .pm-start-workspace')) {
          event.preventDefault();
          event.stopPropagation();
          state.placingNode = false;
          placeNodeOnCanvas(event);
          return;
        }

        const actionBtn = event.target.closest('[data-pm-action]');
        if (actionBtn) {
          handleAction(actionBtn.dataset.pmAction || '', actionBtn);
          return;
        }

        const viewBtn = event.target.closest('[data-pm-view]');
        if (viewBtn) {
          state.activeView = viewBtn.dataset.pmView || 'map';
          persist();
          render();
          return;
        }

        const selectBtn = event.target.closest('[data-pm-select]');
        if (state.connectMode) {
          const connectNode = event.target.closest('[data-pm-drag]');
          if (connectNode) {
            handleConnectNodeClick(connectNode.dataset.pmDrag || '');
            return;
          }
        }
        if (selectBtn) {
          state.selectedId = selectBtn.dataset.pmSelect || state.selectedId;
          persist();
          render();
          return;
        }

        const routeBtn = event.target.closest('[data-pm-route]');
        if (routeBtn) {
          openRoute(routeBtn.dataset.pmRoute || '');
          return;
        }

        const gateBtn = event.target.closest('[data-pm-gate]');
        if (gateBtn) {
          toggleGate(Number(gateBtn.dataset.pmGate));
          return;
        }

        const branchFilter = event.target.closest('[data-pm-filter-branch]');
        if (branchFilter) {
          state.filter = branchFilter.dataset.pmFilterBranch || '';
          persist();
          render();
        }
      });

      root.addEventListener('pointerdown', event => {
        const dragNode = event.target.closest('[data-pm-drag]');
        if (dragNode) {
          if (state.connectMode) return;
          if (state.layoutMode !== 'free') ensureLayoutForInteraction();
          if (state.layoutMode === 'free') beginNodeDrag(event, dragNode);
          return;
        }
        const miniMap = event.target.closest('[data-pm-minimap]');
        if (miniMap) {
          beginMiniMapPan(event, miniMap);
          return;
        }
        const graphCanvas = event.target.closest('#programMapGraphCanvas');
        if (graphCanvas && !event.target.closest('.pm-minimap-shell, .pm-start-workspace')) {
          beginCanvasPan(event, graphCanvas);
        }
      });

      root.addEventListener('dblclick', event => {
        const graphCanvas = event.target.closest('#programMapGraphCanvas');
        if (!graphCanvas) return;
        if (event.target.closest('[data-pm-drag], [data-pm-action], button, input, textarea, select, .pm-start-workspace')) return;
        event.preventDefault();
        placeNodeOnCanvas(event);
      });

      root.addEventListener('input', event => {
        const filter = event.target.closest('#pmGlobalFilter');
        if (filter) {
          state.filter = filter.value || '';
          persist();
          render();
          return;
        }
        const typeSelect = event.target.closest('#pmComposerType');
        if (typeSelect) {
          state.composerType = typeSelect.value || 'variant';
          persist();
        }
      });

      root.addEventListener('scroll', event => {
        if (event.target.id === 'programMapGraphCanvas') refreshMiniMapViewport();
      }, true);

      root.addEventListener('wheel', event => {
        const canvas = event.target.closest('#programMapGraphCanvas');
        if (!canvas) return;
        handleGraphWheel.call(canvas, event);
      }, { passive: false, capture: true });
    }

    requestAnimationFrame(() => refreshMiniMapViewport());
  }

  function render() {
    hydrate();
    const panel = $('#toolPanelContainer');
    if (!panel || panel.dataset.programMapWorkbench !== '1') return;
    panel.innerHTML = renderShell();
    panel.classList.toggle('pm-placing-node', !!state.placingNode);
    panel.classList.toggle('pm-connect-mode', !!state.connectMode);
    bind(panel);
    requestAnimationFrame(() => refreshMiniMapViewport());
  }

  function open(options = {}) {
    window.SystemsFoundryWorkbench?.hide?.();
    hydrate();
    const panel = $('#toolPanelContainer');
    if (!panel) return false;
    const welcome = $('#welcomeScreen');
    const editor = $('#editorContainer');
    const canvas = $('#circuitCanvasContainer');
    if (welcome) welcome.style.display = 'none';
    if (editor) editor.style.display = 'none';
    if (canvas) canvas.style.display = 'none';
    panel.dataset.programMapWorkbench = '1';
    panel.dataset.workspacePerspective = 'program-map';
    panel.style.display = 'flex';
    panel.classList.add('program-map-host');
    if (state.placingNode) panel.classList.add('pm-placing-node');
    else panel.classList.remove('pm-placing-node');
    panel.classList.toggle('pm-connect-mode', !!state.connectMode);
    if (state.graphZoom < 0.55) state.graphZoom = 0.85;
    if (!state.nodes.length && !state.userCleared && options.seed !== false) {
      ensureStarterGraph(options.source || 'open');
    } else {
      render();
    }
    notify('Mapa Vivo del Programa abierto como autoridad central.', 'success');
    if (options.source) record(`Workbench abierto desde ${options.source}.`, 'info');
    return true;
  }

  function setView(view = 'map', options = {}) {
    hydrate();
    const allowedViews = new Set(['map', 'branches', 'gates', 'decisions', 'work', 'review', 'handoff', 'research', 'timeline']);
    state.activeView = allowedViews.has(view) ? view : 'map';
    persist();
    if (options.open === false) render();
    else open({ source: options.source || `view:${state.activeView}` });
    return state.activeView;
  }

  function hide(options = {}) {
    const panel = $('#toolPanelContainer');
    if (!panel || panel.dataset.programMapWorkbench !== '1') return false;
    panel.style.display = 'none';
    panel.innerHTML = '';
    panel.classList.remove('program-map-host');
    delete panel.dataset.programMapWorkbench;
    delete panel.dataset.workspacePerspective;
    if (options.restoreSurface && window._synbioAPI?.switchToEditorView) {
      window._synbioAPI.switchToEditorView();
    }
    return true;
  }

  function createNode(linkToSelected) {
    captureWorkspaceDraft();
    const type = $('#pmComposerType')?.value || state.composerType || 'variant';
    const title = ($('#pmComposerTitle')?.value || '').trim() || `Nuevo ${NODE_TYPES[type]?.label || type}`;
    const detail = ($('#pmComposerDetail')?.value || '').trim() || 'Nodo creado desde el Mapa Vivo para capturar trabajo real del programa.';
    const selected = getSelectedNode();
    const id = uuid(type);
    const node = {
      id,
      type,
      status: type === 'decision' ? 'in_review' : 'draft',
      branch: selected?.branch || getActiveNode()?.branch || state.workspace?.name || 'Programa nuevo',
      owner: type === 'risk' ? 'BSO' : type === 'protocol' ? 'Lab' : type === 'simulation' ? 'Modeling' : 'Program',
      priority: type === 'risk' ? 'P0' : 'P1',
      title,
      detail,
      tags: [NODE_TYPES[type]?.label || type],
      metrics: {},
      gates: gateList(type, 0),
    };
    if (state.layoutMode === 'free') {
      const selectedPos = selected && Number.isFinite(Number(selected.x)) && Number.isFinite(Number(selected.y))
        ? { x: Number(selected.x), y: Number(selected.y) }
        : { x: 620, y: 320 };
      node.x = clampNodeX(selectedPos.x + 190);
      node.y = clampNodeY(selectedPos.y + 72);
    }
    state.nodes.push(node);
    if (linkToSelected && selected) {
      state.edges.push(edgeRecord(selected.id, node.id, linkLabel(selected.type, type), { rationale: `Nodo creado conectado desde ${selected.title}.` }));
    }
    state.selectedId = id;
    commit(`Nodo creado: ${title}${linkToSelected && selected ? ` conectado a ${selected.title}` : ''}.`, 'success');
  }

  function linkLabel(fromType, toType) {
    if (toType === 'variant') return 'derives';
    if (toType === 'simulation') return 'measures';
    if (toType === 'dataset') return 'measures';
    if (toType === 'protocol') return 'handoff';
    if (toType === 'risk') return 'blocks';
    if (toType === 'decision') return 'requires';
    if (toType === 'approval') return 'releases';
    if (toType === 'milestone') return 'handoff';
    return fromType === 'hypothesis' ? 'define' : 'supports';
  }

  function edgeRecord(from, to, label, extra = {}) {
    return {
      id: uuid('edge'),
      from,
      to,
      label: relationMeta(label)?.id || label || 'supports',
      status: extra.status || 'propuesta',
      confidence: extra.confidence || 'media',
      rationale: extra.rationale || '',
    };
  }

  function branchLabel(index) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let current = Math.max(1, index);
    let label = '';
    while (current > 0) {
      current -= 1;
      label = letters[current % 26] + label;
      current = Math.floor(current / 26);
    }
    return `Rama ${label}`;
  }

  function baseBranchTitle(title) {
    return String(title || 'Nodo').replace(/(?:\s*·\s*Rama\s+[A-Z]+)+$/gi, '').trim() || 'Nodo';
  }

  function branchSelected() {
    const base = requireProgramNode('abrir una rama');
    if (!base) return;
    const nextIndex = state.nodes.filter(node => node.type === 'variant').length + 1;
    const branch = branchLabel(nextIndex);
    const cleanTitle = baseBranchTitle(base.title);
    const id = uuid('variant');
    const node = {
      id,
      type: 'variant',
      status: 'draft',
      branch,
      owner: 'Design',
      priority: 'P1',
      title: `${cleanTitle} · ${branch}`,
      detail: `Rama derivada desde ${cleanTitle}. Lista para conectar simulacion, riesgo, dataset o Lab Run.`,
      tags: ['rama', 'variante'],
      metrics: { score: Math.max(45, Math.round(60 + Math.random() * 24)), burden: Math.round(25 + Math.random() * 28) },
      gates: gateList('variant', 0),
    };
    if (state.layoutMode === 'free' || Number.isFinite(Number(base.x))) {
      node.x = clampNodeX(Number(base.x) + 190 || 620);
      node.y = clampNodeY(Number(base.y) + 90 || 360);
    } else {
      ensureLayoutForInteraction();
      node.x = clampNodeX(Number(base.x) + 190);
      node.y = clampNodeY(Number(base.y) + 90);
    }
    state.nodes.push(node);
    state.edges.push(edgeRecord(base.id, id, 'derives', { rationale: `Rama derivada desde ${cleanTitle}.` }));
    state.selectedId = id;
    state.activeView = 'map';
    commit(`Nueva rama abierta desde ${cleanTitle}: ${node.title}.`, 'success');
    try { window.SynBioDBTL?.onMapNodeBranched?.(node); } catch (_) {}
  }

  function promoteSelected() {
    const node = requireProgramNode('promover un nodo');
    if (!node) return;
    const previous = getActiveNode();
    if (previous && previous.id !== node.id && previous.status === 'active') previous.status = 'in_review';
    node.status = 'active';
    state.activeId = node.id;
    commit(`${node.title} promovido como autoridad activa del Studio.`, 'success');
    try { window.SynBioDBTL?.onMapNodePromoted?.(node); } catch (_) {}
  }

  function setSelectedStatus(status) {
    const node = requireProgramNode('cambiar el estado');
    if (!node) return;
    node.status = status;
    if (status === 'blocked' && node.id === state.activeId) {
      const fallback = state.nodes.find(candidate => candidate.id !== node.id && candidate.status !== 'blocked');
      if (fallback) state.activeId = fallback.id;
    }
    commit(`${node.title}: estado actualizado a ${STATUS_META[status]?.label || status}.`, status === 'blocked' ? 'warning' : 'info');
  }

  function toggleGate(index) {
    const node = getSelectedNode();
    if (!node || !Array.isArray(node.gates) || !node.gates[index]) return;
    node.gates[index].done = !node.gates[index].done;
    const label = node.gates[index].label;
    commit(`${node.title}: gate ${node.gates[index].done ? 'completado' : 'reabierto'} - ${label}.`, node.gates[index].done ? 'success' : 'warning');
  }

  function decision(kind) {
    const node = requireProgramNode('registrar una decision');
    if (!node) return;
    const labels = { go: 'Go', hold: 'Hold', rerun: 'Rerun', nogo: 'No-go' };
    const id = uuid('decision');
    const title = `Decision ${labels[kind] || kind}: ${truncate(node.title, 28)}`;
    const detail = kind === 'go'
      ? 'La rama queda liberada como candidata para avanzar.'
      : kind === 'nogo'
        ? 'La rama se bloquea por decision registrada.'
        : kind === 'rerun'
          ? 'Se pide nueva iteracion experimental o computacional antes de promover.'
          : 'La rama queda retenida hasta cerrar evidencia pendiente.';
    const decisionNode = {
      id,
      type: 'decision',
      status: kind === 'go' ? 'active' : kind === 'nogo' ? 'blocked' : 'in_review',
      branch: node.branch || 'Decision',
      owner: 'PI',
      priority: kind === 'nogo' ? 'P0' : 'P1',
      title,
      detail,
      tags: [labels[kind] || kind, 'decision'],
      metrics: { confianza: kind === 'go' ? 82 : kind === 'nogo' ? 34 : 58, impacto: 76 },
      gates: gateList('decision', kind === 'go' ? 2 : 1),
    };
    state.nodes.push(decisionNode);
    state.edges.push(edgeRecord(node.id, id, 'requires', { status: kind === 'nogo' ? 'bloqueante' : 'validada', confidence: kind === 'go' ? 'alta' : 'media', rationale: `Decision ${labels[kind] || kind} registrada sobre ${node.title}.` }));
    state.selectedId = id;
    if (kind === 'go') {
      state.activeId = node.id;
      node.status = 'active';
    }
    if (kind === 'nogo') node.status = 'blocked';
    if (kind === 'rerun') branchSelected();
    commit(`${title} registrada en el Mapa Vivo.`, kind === 'go' ? 'success' : kind === 'nogo' ? 'warning' : 'info');
  }

  function connectSelectedToActive() {
    const selected = getSelectedNode();
    const active = getActiveNode();
    if (!selected || !active) {
      notify('Selecciona un nodo y asegurate de tener una autoridad activa antes de conectar.', 'warning');
      return;
    }
    if (selected.id === active.id) return;
    const exists = state.edges.some(edge => edge.from === active.id && edge.to === selected.id);
    if (!exists) state.edges.push(edgeRecord(active.id, selected.id, linkLabel(active.type, selected.type), { rationale: `${selected.title} queda bajo autoridad activa ${active.title}.` }));
    commit(`${selected.title} conectado a la autoridad activa ${active.title}.`, 'success');
  }

  function autoGates() {
    const snapshot = window._synbioAPI?.getActiveWorkspaceSnapshot?.();
    const editorState = window._synbioState || {};
    const active = requireProgramNode('revisar gates');
    if (!active) return;
    const hasFile = !!editorState.activeFile;
    const noErrors = Number(snapshot?.diagnosticSummary?.errors || editorState.problemCount?.errors || 0) === 0;
    const hasCompilation = !!(editorState.lastCompilation && editorState.lastCompilation.success);
    active.gates = (active.gates || gateList(active.type, 0)).map((gate, index) => ({
      ...gate,
      done: gate.done || (index === 0 && hasFile) || (index === 1 && noErrors) || (index === 2 && hasCompilation),
    }));
    active.metrics = { ...active.metrics, errores: noErrors ? 0 : Number(snapshot?.diagnosticSummary?.errors || 1), compilado: hasCompilation ? 1 : 0 };
    commit(`${active.title}: gates revisados con el contexto actual del Studio.`, 'success');
  }

  function syncEditor() {
    const studio = window._synbioState || {};
    const file = studio.activeFile;
    const source = studio.editor?.getModel?.()?.getValue?.() || file?.model?.getValue?.() || '';
    const title = file?.name ? `Activo Studio: ${file.name}` : 'Activo Studio sin archivo';
    const existing = state.nodes.find(node => node.id === 'studio-active-construct');
    const partCount = (source.match(/\b(promoter|rbs|gene|terminator|cds|operator|reporter)\b/gi) || []).length;
    const detail = file
      ? `Captura del activo abierto en Studio. ${partCount} partes detectadas por lectura ligera; el codigo queda como representacion derivada, no como autoridad visible.`
      : 'No hay archivo abierto, pero el programa puede seguir trabajando desde grafo, ramas, gates y decisiones.';
    const node = existing || {
      id: 'studio-active-construct', type: 'construct', status: 'in_review', branch: 'Activo Studio', owner: 'Studio', priority: 'P0',
      title, detail, tags: ['captura', 'studio'], metrics: {}, gates: gateList('construct', 0),
    };
    node.title = title;
    node.detail = detail;
    node.metrics = { partes: partCount, errores: studio.problemCount?.errors || 0, warnings: studio.problemCount?.warnings || 0 };
    node.status = file ? 'in_review' : 'draft';
    if (!existing) state.nodes.push(node);
    const active = getActiveNode();
    if (active && active.id !== node.id && !state.edges.some(edge => edge.from === active.id && edge.to === node.id)) {
      state.edges.push(edgeRecord(active.id, node.id, 'documents', { rationale: 'Activo del Studio capturado como representacion derivada del programa.' }));
    }
    state.selectedId = node.id;
    commit('Activo del Studio capturado dentro del Mapa Vivo.', 'success');
  }

  function exportJson() {
    const data = JSON.stringify({
      schema: STORAGE_SCHEMA,
      workspace: state.workspace,
      layoutMode: state.layoutMode,
      nodes: state.nodes,
      edges: state.edges,
      events: state.events,
      snapshots: state.snapshots,
      activeId: state.activeId,
      selectedId: state.selectedId,
    }, null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(data).then(() => notify('Mapa Vivo copiado al portapapeles.', 'success')).catch(() => notify('No se pudo copiar el JSON.', 'warning'));
    } else {
      notify('Export JSON preparado, pero el portapapeles no esta disponible.', 'warning');
    }
    record('Export JSON del Mapa Vivo solicitado.', 'info');
    persist();
  }

  function resetDemo() {
    newWorkspace();
  }

  function saveSnapshot() {
    captureWorkspaceDraft();
    const snapshot = {
      id: uuid('snapshot'),
      name: `${state.workspace?.name || 'Programa'} · ${readinessScore()}%`,
      time: nowStamp(),
      workspace: clone(state.workspace),
      nodes: clone(state.nodes),
      edges: clone(state.edges),
      events: clone(state.events),
      selectedId: state.selectedId,
      activeId: state.activeId,
      activeView: state.activeView,
      layoutMode: state.layoutMode,
      nodeCount: state.nodes.length,
      edgeCount: state.edges.length,
      readiness: readinessScore(),
    };
    state.snapshots.unshift(snapshot);
    state.snapshots = state.snapshots.slice(0, 12);
    commit(`Snapshot guardado: ${snapshot.name}.`, 'success');
  }

  function restoreSnapshot(snapshotId) {
    const snapshot = state.snapshots.find(item => item.id === snapshotId);
    if (!snapshot) {
      notify('No se encontro el snapshot solicitado.', 'warning');
      return;
    }
    const currentSnapshots = state.snapshots;
    state.workspace = defaultWorkspace(snapshot.workspace || {});
    state.nodes = clone(snapshot.nodes || []);
    state.edges = clone(snapshot.edges || []);
    state.events = clone(snapshot.events || []);
    state.snapshots = currentSnapshots;
    state.selectedId = snapshot.selectedId || state.nodes[0]?.id || '';
    state.activeId = snapshot.activeId || state.selectedId;
    state.activeView = snapshot.activeView || 'map';
    state.layoutMode = snapshot.layoutMode === 'auto' ? 'auto' : 'free';
    state.filter = '';
    commit(`Snapshot restaurado: ${snapshot.name}.`, 'success');
  }

  function copyHandoff() {
    const data = handoffMarkdown();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(data).then(() => notify('Dossier de handoff copiado al portapapeles.', 'success')).catch(() => notify('No se pudo copiar el dossier.', 'warning'));
    } else {
      notify('Dossier generado, pero el portapapeles no esta disponible.', 'warning');
    }
    record('Dossier de handoff generado.', 'info');
    persist();
  }

  function smartLayout() {
    if (!state.nodes.length) return;
    state.layoutMode = 'free';
    const laneX = { research: 90, design: 310, analysis: 540, lab: 770, governance: 1000 };
    const grouped = new Map(WORK_LANES.map(lane => [lane.id, []]));
    state.nodes.forEach(node => grouped.get(workLaneForNode(node).id)?.push(node));
    grouped.forEach((nodes, laneId) => {
      nodes.forEach((node, index) => {
        node.x = laneX[laneId] || 540;
        node.y = Math.max(72, Math.min(675, 96 + index * 112));
      });
    });
    commit('Grafo reorganizado por carriles de trabajo.', 'success');
  }

  function focusCritical() {
    const critical = state.nodes.find(node => node.status === 'blocked' || node.priority === 'P0' || node.type === 'risk');
    if (!critical) {
      state.filter = '';
      state.activeView = 'review';
      commit('No hay nodos criticos; abierta revision operativa.', 'info');
      return;
    }
    state.selectedId = critical.id;
    state.filter = critical.priority === 'P0' ? 'p0' : critical.status === 'blocked' ? 'blocked' : 'risk';
    state.activeView = 'map';
    commit(`Foco critico activado: ${critical.title}.`, 'warning');
  }

  function clearFilter() {
    state.filter = '';
    persist();
    render();
  }

  function svgPointFromEvent(event) {
    const svg = getGraphSvg();
    if (!svg?.createSVGPoint || !svg.getScreenCTM) return canvasPointFromEvent(event);
    try {
      const ctm = svg.getScreenCTM();
      if (!ctm) return canvasPointFromEvent(event);
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const mapped = point.matrixTransform(ctm.inverse());
      if (Number.isFinite(mapped.x) && Number.isFinite(mapped.y)) return { x: mapped.x, y: mapped.y };
    } catch (_) {}
    return canvasPointFromEvent(event);
  }

  function placeNodeOnCanvas(event) {
    if (state.activeView !== 'map') {
      state.activeView = 'map';
    }
    const point = canvasPointFromEvent(event);
    if (!point) {
      notify('No se pudo calcular la posicion en el canvas. Prueba de nuevo tras ajustar el zoom.', 'warning');
      return;
    }
    ensureLayoutForInteraction();
    captureWorkspaceDraft();
    const type = $('#pmComposerType')?.value || state.composerType || 'variant';
    const title = ($('#pmComposerTitle')?.value || '').trim() || `Nuevo ${NODE_TYPES[type]?.label || type}`;
    const detail = ($('#pmComposerDetail')?.value || '').trim() || 'Nodo colocado manualmente en el canvas del Mapa Vivo.';
    const id = uuid(type);
    const node = {
      id,
      type,
      status: type === 'decision' ? 'in_review' : 'draft',
      branch: state.workspace?.name && state.workspace.name !== DEFAULT_WORKSPACE.name ? state.workspace.name : 'Programa principal',
      owner: type === 'risk' ? 'BSO' : type === 'protocol' ? 'Lab' : type === 'simulation' ? 'Modeling' : 'Program',
      priority: type === 'risk' ? 'P0' : 'P1',
      title,
      detail,
      tags: [NODE_TYPES[type]?.label || type, 'canvas'],
      metrics: {},
      gates: gateList(type, 0),
      x: clampNodeX(point.x - 75),
      y: clampNodeY(point.y - 41),
    };
    state.nodes.push(node);
    state.selectedId = id;
    state.userCleared = false;
    state.placingNode = false;
    commit(`Nodo colocado en el canvas: ${title}.`, 'success');
  }

  function beginNodeDrag(event, element) {
    const node = state.nodes.find(candidate => candidate.id === element.dataset.pmDrag);
    const point = svgPointFromEvent(event);
    if (!node || !point) return;
    state.selectedId = node.id;
    node.x = Number.isFinite(Number(node.x)) ? Number(node.x) : point.x;
    node.y = Number.isFinite(Number(node.y)) ? Number(node.y) : point.y;
    state.dragging = {
      id: node.id,
      element,
      offsetX: point.x - node.x,
      offsetY: point.y - node.y,
      moved: false,
    };
    try { element.setPointerCapture?.(event.pointerId); } catch (_) {}
    armPointerSession();
    event.preventDefault();
  }

  function updateNodeDrag(event) {
    const drag = state.dragging;
    const node = drag && state.nodes.find(candidate => candidate.id === drag.id);
    const point = svgPointFromEvent(event);
    if (!drag || !node || !point) return;
    node.x = clampNodeX(point.x - drag.offsetX);
    node.y = clampNodeY(point.y - drag.offsetY);
    drag.moved = true;
    drag.element?.setAttribute('transform', `translate(${node.x},${node.y})`);
  }

  function endNodeDrag() {
    const drag = state.dragging;
    state.dragging = null;
    if (!drag?.moved) return;
    const node = state.nodes.find(candidate => candidate.id === drag.id);
    if (node) {
      persist();
      window.dispatchEvent(new CustomEvent('synbio:program-map-updated', { detail: getAuthority() }));
      refreshMiniMapViewport();
    } else {
      persist();
    }
  }

  function beginCanvasPan(event, canvas) {
    if (typeof event.button === 'number' && event.button !== 0 && event.button !== 1) return;
    if (event.target.closest('[data-pm-drag], [data-pm-action], button, input, textarea, select, .pm-minimap-shell')) return;
    state.canvasPanning = {
      canvas,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: canvas.scrollLeft,
      scrollTop: canvas.scrollTop,
      moved: false,
    };
    canvas.classList.add('is-panning');
    try { canvas.setPointerCapture?.(event.pointerId); } catch (_) {}
    armPointerSession();
    event.preventDefault();
  }

  function updateCanvasPan(event) {
    const pan = state.canvasPanning;
    if (!pan?.canvas) return;
    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;
    pan.canvas.scrollLeft = pan.scrollLeft - dx;
    pan.canvas.scrollTop = pan.scrollTop - dy;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) pan.moved = true;
  }

  function endCanvasPan() {
    const pan = state.canvasPanning;
    state.canvasPanning = null;
    pan?.canvas?.classList.remove('is-panning');
  }

  function refreshMiniMapViewport() {
    const viewportEl = $('#programMapMiniViewport');
    const canvas = $('#programMapGraphCanvas');
    const copy = $('#programMapMiniMapShell .pm-minimap-copy');
    if (!viewportEl || !canvas) return;
    const { nodes, viewport } = currentGraphRuntime();
    if (!nodes.length) return;
    const metrics = minimapMetrics(viewport);
    const snap = value => Math.round(value * 10) / 10;
    const zoom = state.graphZoom || 1;
    const worldX = viewport.minX + canvas.scrollLeft / zoom;
    const worldY = viewport.minY + canvas.scrollTop / zoom;
    const worldWidth = Math.max(36, Math.min(viewport.width, canvas.clientWidth / zoom));
    const worldHeight = Math.max(28, Math.min(viewport.height, canvas.clientHeight / zoom));
    viewportEl.setAttribute('x', String(snap(metrics.offsetX + (worldX - viewport.minX) * metrics.scale)));
    viewportEl.setAttribute('y', String(snap(metrics.offsetY + (worldY - viewport.minY) * metrics.scale)));
    viewportEl.setAttribute('width', String(snap(Math.max(14, worldWidth * metrics.scale))));
    viewportEl.setAttribute('height', String(snap(Math.max(12, worldHeight * metrics.scale))));
    if (copy) copy.textContent = `${nodes.length} nodos · ${Math.round(zoom * 100)}%`;
  }

  function scrollGraphToCenter(worldX, worldY) {
    const canvas = $('#programMapGraphCanvas');
    if (!canvas) return;
    const { nodes, viewport } = currentGraphRuntime();
    if (!nodes.length) return;
    const zoom = state.graphZoom || 1;
    canvas.scrollLeft = Math.max(0, ((worldX - viewport.minX) * zoom) - canvas.clientWidth / 2);
    canvas.scrollTop = Math.max(0, ((worldY - viewport.minY) * zoom) - canvas.clientHeight / 2);
    refreshMiniMapViewport();
  }

  function minimapPointFromEvent(event, element) {
    const { nodes, viewport } = currentGraphRuntime();
    if (!nodes.length || !element) return null;
    const rect = element.getBoundingClientRect();
    const metrics = minimapMetrics(viewport);
    const localX = Math.max(metrics.offsetX, Math.min(metrics.offsetX + metrics.contentWidth, event.clientX - rect.left));
    const localY = Math.max(metrics.offsetY, Math.min(metrics.offsetY + metrics.contentHeight, event.clientY - rect.top));
    return {
      x: viewport.minX + ((localX - metrics.offsetX) / metrics.scale),
      y: viewport.minY + ((localY - metrics.offsetY) / metrics.scale),
    };
  }

  function navigateMiniMap(event, element) {
    const point = minimapPointFromEvent(event, element);
    if (!point) return;
    scrollGraphToCenter(point.x, point.y);
  }

  function beginMiniMapPan(event, element) {
    state.minimapDragging = { element };
    $('#programMapMiniMapShell')?.classList.add('is-dragging');
    navigateMiniMap(event, element);
    try { element.setPointerCapture?.(event.pointerId); } catch (_) {}
    armPointerSession();
    event.preventDefault();
    event.stopPropagation();
  }

  function updateMiniMapPan(event) {
    const drag = state.minimapDragging;
    if (!drag?.element) return;
    navigateMiniMap(event, drag.element);
  }

  function endMiniMapPan() {
    state.minimapDragging = null;
    $('#programMapMiniMapShell')?.classList.remove('is-dragging');
  }

  function handleGraphWheel(event) {
    if (!event.currentTarget || !currentGraphRuntime().nodes.length || event.deltaY === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.preventDefault();
    zoomGraph(event.deltaY < 0 ? 0.12 : -0.12, {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    });
  }

  function setGraphZoom(nextZoom, anchor = null) {
    const canvas = $('#programMapGraphCanvas');
    const previousZoom = state.graphZoom || 1;
    const normalizedZoom = clampGraphZoom(nextZoom);
    let anchorPoint = null;
    if (canvas) {
      const { nodes, viewport } = currentGraphRuntime();
      if (nodes.length) {
        const offsetX = Math.max(0, Math.min(canvas.clientWidth, anchor?.offsetX ?? canvas.clientWidth / 2));
        const offsetY = Math.max(0, Math.min(canvas.clientHeight, anchor?.offsetY ?? canvas.clientHeight / 2));
        anchorPoint = {
          offsetX,
          offsetY,
          worldX: viewport.minX + (canvas.scrollLeft + offsetX) / previousZoom,
          worldY: viewport.minY + (canvas.scrollTop + offsetY) / previousZoom,
        };
      }
    }
    state.graphZoom = normalizedZoom;
    persist();
    render();
    if (anchorPoint) {
      requestAnimationFrame(() => {
        const nextCanvas = $('#programMapGraphCanvas');
        if (!nextCanvas) return;
        const { nodes, viewport } = currentGraphRuntime();
        if (!nodes.length) return;
        nextCanvas.scrollLeft = Math.max(0, ((anchorPoint.worldX - viewport.minX) * normalizedZoom) - anchorPoint.offsetX);
        nextCanvas.scrollTop = Math.max(0, ((anchorPoint.worldY - viewport.minY) * normalizedZoom) - anchorPoint.offsetY);
        refreshMiniMapViewport();
      });
    }
  }

  function zoomGraph(delta, anchor = null) {
    setGraphZoom((state.graphZoom || 1) + delta, anchor);
  }

  function centerGraphOnNode(nodeId) {
    const node = getNode(nodeId);
    if (!node) return;
    const { nodes, positions, viewport } = currentGraphRuntime();
    if (!nodes.length) return;
    const pos = positions.get(node.id);
    if (!pos) return;
    scrollGraphToCenter(pos.x + 75, pos.y + 41);
  }

  function centerActiveNode() {
    requestAnimationFrame(() => centerGraphOnNode(state.selectedId || state.activeId));
  }

  function fitGraphToCanvas() {
    const canvas = $('#programMapGraphCanvas');
    if (!canvas) return;
    const { nodes, viewport } = currentGraphRuntime();
    if (!nodes.length) return;
    const zoomX = (canvas.clientWidth - 24) / viewport.width;
    const zoomY = (canvas.clientHeight - 24) / viewport.height;
    state.graphZoom = clampGraphZoom(Math.min(zoomX, zoomY, 1));
    persist();
    render();
    requestAnimationFrame(() => {
      const nextCanvas = $('#programMapGraphCanvas');
      if (!nextCanvas) return;
      nextCanvas.scrollLeft = 0;
      nextCanvas.scrollTop = 0;
      refreshMiniMapViewport();
    });
  }

  function saveSelectedEdits() {
    const node = getSelectedNode();
    if (!node) return;
    const previousTitle = node.title;
    const type = $('#pmEditType')?.value || node.type;
    const status = $('#pmEditStatus')?.value || node.status;
    node.title = ($('#pmEditTitle')?.value || node.title || '').trim() || node.title;
    node.detail = ($('#pmEditDetail')?.value || '').trim();
    node.type = NODE_TYPES[type] ? type : node.type;
    node.status = STATUS_META[status] ? status : node.status;
    node.branch = ($('#pmEditBranch')?.value || '').trim() || node.branch || 'Programa';
    node.owner = ($('#pmEditOwner')?.value || '').trim() || node.owner || 'Program';
    node.priority = ($('#pmEditPriority')?.value || node.priority || 'P1').trim();
    node.dueDate = ($('#pmEditDueDate')?.value || '').trim();
    node.externalRef = ($('#pmEditExternalRef')?.value || '').trim();
    node.deliverable = ($('#pmEditDeliverable')?.value || '').trim();
    node.acceptance = ($('#pmEditAcceptance')?.value || '').trim();
    node.tags = parseList($('#pmEditTags')?.value || '').length ? parseList($('#pmEditTags')?.value || '') : (node.tags || []);
    const gateInputs = $$('[data-pm-gate-label]');
    if (gateInputs.length) {
      node.gates = gateInputs.map(input => {
        const index = Number(input.dataset.pmGateLabel);
        return { label: (input.value || '').trim() || `Gate ${index + 1}`, done: !!node.gates?.[index]?.done };
      });
    }
    node.metrics = {
      ...(node.metrics || {}),
      evidencia: clampNumber($('#pmMetricEvidence')?.value, node.metrics?.evidencia ?? node.metrics?.confianza ?? 0),
      readiness: clampNumber($('#pmMetricReadiness')?.value, node.metrics?.readiness ?? node.metrics?.impacto ?? 0),
      riesgo: clampNumber($('#pmMetricRisk')?.value, node.metrics?.riesgo ?? node.metrics?.burden ?? 0),
    };
    const layout = $('#pmEditLayout')?.value;
    if (layout === 'free') {
      state.layoutMode = 'free';
      ensureFreeLayout();
    } else if (layout === 'auto') {
      state.layoutMode = 'auto';
    }
    node.x = clampNodeX($('#pmEditX')?.value ?? node.x);
    node.y = clampNodeY($('#pmEditY')?.value ?? node.y);
    if (node.status === 'blocked' && node.id === state.activeId) {
      const fallback = state.nodes.find(candidate => candidate.id !== node.id && candidate.status !== 'blocked');
      if (fallback) state.activeId = fallback.id;
    }
    commit(`${previousTitle} editado como ${node.title}.`, 'success');
  }

  function addGate() {
    const node = getSelectedNode();
    if (!node) return;
    const label = ($('#pmNewGateLabel')?.value || '').trim();
    if (!label) {
      notify('Escribe un criterio para el nuevo gate.', 'warning');
      return;
    }
    node.gates = Array.isArray(node.gates) ? node.gates : [];
    node.gates.push({ label, done: false });
    commit(`${node.title}: gate anadido - ${label}.`, 'success');
  }

  function removeGate(index) {
    const node = getSelectedNode();
    if (!node || !Array.isArray(node.gates) || !node.gates[index]) return;
    const [removed] = node.gates.splice(index, 1);
    commit(`${node.title}: gate eliminado - ${removed.label}.`, 'warning');
  }

  function duplicateSelectedNode() {
    const node = getSelectedNode();
    if (!node) return;
    const id = uuid(node.type || 'node');
    const copy = clone(node);
    copy.id = id;
    copy.status = 'draft';
    copy.title = `${node.title} · alternativa`;
    copy.branch = `${node.branch || 'Rama'} alternativa`;
    copy.metrics = { ...(copy.metrics || {}), evidencia: Math.max(0, (copy.metrics?.evidencia || 0) - 10) };
    state.nodes.push(copy);
    state.edges.push(edgeRecord(node.id, id, 'derives', { rationale: `Alternativa editable creada desde ${node.title}.` }));
    state.selectedId = id;
    commit(`Alternativa editable creada desde ${node.title}.`, 'success');
  }

  function deleteSelectedNode() {
    const node = getSelectedNode();
    if (!node) return;
    state.nodes = state.nodes.filter(candidate => candidate.id !== node.id);
    state.edges = state.edges.filter(edge => edge.from !== node.id && edge.to !== node.id);
    if (state.activeId === node.id) state.activeId = state.nodes.find(candidate => candidate.status !== 'blocked')?.id || state.nodes[0]?.id || '';
    state.selectedId = state.activeId || state.nodes[0]?.id || '';
    commit(`${node.title} eliminado del Mapa Vivo.`, 'warning');
  }

  function openResearch(source = 'pubmed') {
    const query = selectedResearchQuery();
    state.researchQuery = query;
    const url = researchUrl(source, query);
    const opened = openExternalUrl(url);
    record(`Investigacion abierta en ${source}: ${query}.`, opened ? 'info' : 'warning');
    persist();
    notify(opened ? `Busqueda abierta: ${source}` : 'No se pudo abrir la fuente externa.', opened ? 'success' : 'warning');
  }

  function captureEvidence(type = 'evidence') {
    const target = getSelectedNode() || getActiveNode();
    if (!target) return;
    const query = selectedResearchQuery();
    const finding = ($('#pmResearchFinding')?.value || '').trim();
    const source = ($('#pmResearchSource')?.value || '').trim();
    const strength = $('#pmEvidenceStrength')?.value || 'media';
    const isDataset = type === 'dataset';
    const id = uuid(isDataset ? 'dataset' : 'evidence');
    const confidence = strength === 'alta' ? 88 : strength === 'media' ? 64 : strength === 'baja' ? 38 : 24;
    const evidenceNode = {
      id,
      type: isDataset ? 'dataset' : 'evidence',
      status: finding ? 'in_review' : 'draft',
      branch: target.branch || 'Evidencia',
      owner: isDataset ? 'Analysis' : 'Research',
      priority: strength === 'contradictoria' ? 'P0' : 'P1',
      title: isDataset ? `Dataset esperado: ${truncate(target.title, 30)}` : `Evidencia: ${truncate(query, 34)}`,
      detail: finding || `Evidencia pendiente de interpretar para ${target.title}. Query: ${query}`,
      tags: [isDataset ? 'dataset' : 'evidencia', strength, ...(source ? ['fuente'] : [])],
      source,
      query,
      metrics: { evidencia: confidence, readiness: finding ? 55 : 20, riesgo: strength === 'contradictoria' ? 70 : 20 },
      gates: gateList(isDataset ? 'dataset' : 'evidence', source && finding ? 2 : source || finding ? 1 : 0),
    };
    state.nodes.push(evidenceNode);
    state.edges.push(edgeRecord(target.id, id, isDataset ? 'measures' : 'supports', { status: strength === 'contradictoria' ? 'bloqueante' : 'propuesta', confidence: strength === 'alta' ? 'alta' : strength === 'baja' ? 'baja' : 'media', rationale: finding || `Evidencia capturada para ${target.title}.` }));
    state.selectedId = id;
    state.activeView = 'research';
    commit(`${evidenceNode.title} capturada y ligada a ${target.title}.`, 'success');
  }

  function quickWorkNode(type) {
    const target = getSelectedNode() || getActiveNode();
    if (!target || !NODE_TYPES[type]) return;
    const templates = {
      simulation: {
        owner: 'Modeling', priority: 'P1', status: 'draft', label: 'evalua',
        title: `Simulacion para ${truncate(target.title, 34)}`,
        detail: 'Definir parametros, perturbaciones, sensibilidad y criterio cuantitativo antes de promover la rama.',
      },
      protocol: {
        owner: 'Lab', priority: 'P1', status: 'draft', label: 'ejecuta',
        title: `Protocolo para ${truncate(target.title, 34)}`,
        detail: 'Preparar controles, materiales, plate map, condiciones y handoff operacional con trazabilidad.',
      },
      risk: {
        owner: 'BSO', priority: 'P0', status: 'blocked', label: 'bloquea',
        title: `Riesgo de ${truncate(target.title, 34)}`,
        detail: 'Describir escenario de riesgo, mitigacion, responsable y condicion necesaria para liberar la rama.',
      },
      approval: {
        owner: 'PI', priority: 'P0', status: 'in_review', label: 'requiere',
        title: `Aprobacion para ${truncate(target.title, 34)}`,
        detail: 'Registrar revisor, alcance de la decision, firmas pendientes y evidencia que justifica el avance.',
      },
    };
    const tpl = templates[type];
    const id = uuid(type);
    const node = {
      id,
      type,
      status: tpl.status,
      branch: target.branch || 'Programa',
      owner: tpl.owner,
      priority: tpl.priority,
      title: tpl.title,
      detail: tpl.detail,
      tags: [NODE_TYPES[type].label, target.type],
      metrics: type === 'risk' ? { riesgo: 76, readiness: 25 } : { readiness: 35, evidencia: 20 },
      gates: gateList(type, 0),
    };
    state.nodes.push(node);
    state.edges.push(edgeRecord(target.id, id, tpl.label, { status: type === 'risk' ? 'bloqueante' : 'propuesta', rationale: `${NODE_TYPES[type].label} creado desde ${target.title}.` }));
    state.selectedId = id;
    commit(`${NODE_TYPES[type].label} creado desde ${target.title}.`, type === 'risk' ? 'warning' : 'success');
  }

  function clearConnectPreview() {
    const group = document.getElementById('pmConnectPreview');
    const path = document.getElementById('pmConnectPreviewPath');
    if (group) group.style.display = 'none';
    if (path) path.setAttribute('d', '');
  }

  function updateConnectPreview(event) {
    const path = document.getElementById('pmConnectPreviewPath');
    const group = document.getElementById('pmConnectPreview');
    const fromPos = getGraphPositions(visibleNodes()).get(state.connectingFrom);
    const point = svgPointFromEvent(event);
    if (!path || !group || !fromPos || !point) return;
    const x1 = fromPos.x + 150;
    const y1 = fromPos.y + 41;
    const x2 = point.x;
    const y2 = point.y;
    const midX = x1 + Math.max(24, (x2 - x1) / 2);
    path.setAttribute('d', `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2 - 8} ${y2}`);
    group.style.display = '';
  }

  function createEdgeBetween(fromId, toId, options = {}) {
    const from = getNode(fromId);
    const to = getNode(toId);
    if (!from || !to || from.id === to.id) return false;
    const label = (options.label || linkLabel(from.type, to.type)).trim() || 'supports';
    const exists = state.edges.some(edge => edge.from === from.id && edge.to === to.id && edge.label === label);
    if (exists) return false;
    state.edges.push(edgeRecord(from.id, to.id, label, {
      status: options.status || 'propuesta',
      confidence: options.confidence || 'media',
      rationale: options.rationale || `Relacion ${relationMeta(label)?.label || label} entre ${from.title} y ${to.title}.`,
    }));
    return true;
  }

  function handleConnectNodeClick(nodeId) {
    if (!state.connectMode || !nodeId) return;
    if (!state.connectingFrom) {
      state.connectingFrom = nodeId;
      state.selectedId = nodeId;
      notify(`Origen: ${getNode(nodeId)?.title || 'nodo'}. Haz clic en el nodo destino.`, 'info');
      render();
      return;
    }
    if (state.connectingFrom === nodeId) {
      state.connectingFrom = null;
      clearConnectPreview();
      notify('Origen deseleccionado.', 'info');
      render();
      return;
    }
    const from = getNode(state.connectingFrom);
    const to = getNode(nodeId);
    if (!from || !to) return;
    const label = linkLabel(from.type, to.type);
    if (!createEdgeBetween(from.id, to.id)) {
      notify('Esa relacion ya existe entre esos nodos.', 'warning');
      return;
    }
    state.selectedId = to.id;
    state.connectingFrom = to.id;
    clearConnectPreview();
    commit(`Conectado: ${from.title} → ${to.title} (${relationMeta(label)?.label || label}).`, 'success');
  }

  function toggleConnectMode(force) {
    const next = typeof force === 'boolean' ? force : !state.connectMode;
    state.connectMode = next;
    state.placingNode = false;
    if (!next) {
      state.connectingFrom = null;
      clearConnectPreview();
      notify('Modo conectar desactivado.', 'success');
      render();
      return;
    }
    state.connectingFrom = state.selectedId && getNode(state.selectedId) ? state.selectedId : null;
    notify(state.connectingFrom
      ? `Modo conectar: origen ${getNode(state.connectingFrom)?.title}. Clic en destino (cadena continua). Esc cancela.`
      : 'Modo conectar: clic en nodo origen, luego en destino. Esc cancela.', 'info');
    render();
  }

  function addEdgeFromForm() {
    const from = $('#pmEdgeFrom')?.value || '';
    const to = $('#pmEdgeTo')?.value || '';
    const label = ($('#pmEdgeLabel')?.value || '').trim() || 'supports';
    const status = $('#pmEdgeStatus')?.value || 'propuesta';
    const confidence = $('#pmEdgeConfidence')?.value || 'media';
    const rationale = ($('#pmEdgeRationale')?.value || '').trim();
    if (!from || !to || from === to) {
      notify('Elige dos nodos distintos para crear la relacion.', 'warning');
      return;
    }
    if (!createEdgeBetween(from, to, { label, status, confidence, rationale: rationale || undefined })) {
      notify('Esa relacion ya existe.', 'warning');
      return;
    }
    const fromNode = getNode(from);
    const toNode = getNode(to);
    commit(`Relacion creada: ${fromNode?.title || from} -> ${toNode?.title || to} (${label}).`, 'success');
  }

  function deleteEdge(edgeId) {
    const edge = state.edges.find(item => item.id === edgeId);
    if (!edge) return;
    state.edges = state.edges.filter(item => item.id !== edgeId);
    commit(`Relacion eliminada: ${edge.label || 'conecta'}.`, 'warning');
  }

  function toggleLayoutMode() {
    if (state.layoutMode === 'free') {
      state.layoutMode = 'auto';
      commit('Mapa Vivo cambiado a auto layout.', 'info');
      return;
    }
    state.layoutMode = 'free';
    ensureFreeLayout();
    commit('Mapa Vivo cambiado a layout libre. Arrastra nodos para construir tu grafo.', 'success');
  }

  function setGraph(nodes, edges, message, workspace = {}) {
    state.workspace = defaultWorkspace({ ...state.workspace, ...workspace });
    state.nodes = nodes;
    state.edges = edges;
    state.selectedId = nodes[0]?.id || '';
    state.activeId = nodes.find(node => node.status === 'active')?.id || state.selectedId;
    state.activeView = 'map';
    state.layoutMode = 'free';
    state.filter = '';
    state.events = [];
    state.userCleared = false;
    commit(message, 'success');
  }

  function blankMap() {
    captureWorkspaceDraft();
    state.nodes = [];
    state.edges = [];
    state.events = [];
    state.activeView = 'map';
    state.layoutMode = 'free';
    state.filter = '';
    state.userCleared = false;
    createRootNode();
    commit('Primer nodo creado desde el programa actual. El grafo queda libre para editar y conectar.', 'success');
  }

  function templateGraph(kind) {
    const branch = kind === 'lab' ? 'Liberacion Lab' : kind === 'evidence' ? 'Investigacion' : 'DBTL';
    const workspace = {
      name: kind === 'lab' ? 'Liberacion experimental' : kind === 'evidence' ? 'Revision de evidencia' : 'Ciclo DBTL',
      objective: kind === 'lab'
        ? 'Preparar una rama para ejecucion experimental con riesgos, protocolo, aprobacion y hito de liberacion.'
        : kind === 'evidence'
          ? 'Convertir literatura, datos y contradicciones en una decision trazable del programa.'
          : 'Orquestar diseno, build, test y learn como grafo operativo editable.',
      phase: kind === 'lab' ? 'Pre-lab' : kind === 'evidence' ? 'Investigacion' : 'DBTL',
      biosafety: kind === 'lab' ? 'Pendiente de revision BSO' : state.workspace?.biosafety || DEFAULT_WORKSPACE.biosafety,
    };
    const nodes = {
      dbtl: [
        ['hypothesis', 'Hipotesis verificable', 'Pregunta, readout y criterio go/no-go del programa.', 80, 310, 'active'],
        ['construct', 'Diseno candidato', 'Arquitectura genetica o circuito que materializa la hipotesis.', 280, 310, 'draft'],
        ['protocol', 'Build / protocolo', 'Plan de construccion, controles, materiales y handoff.', 500, 210, 'draft'],
        ['dataset', 'Test / dataset', 'Mediciones esperadas, replicas, QC y criterio de interpretacion.', 700, 310, 'draft'],
        ['decision', 'Learn / decision', 'Go, hold, rerun o no-go segun evidencia capturada.', 920, 310, 'in_review'],
      ],
      evidence: [
        ['hypothesis', 'Pregunta de investigacion', 'Define organismo, mecanismo, readout y alternativa biologica.', 80, 310, 'active'],
        ['evidence', 'Paper / fuente 1', 'Captura hallazgo, DOI, fuerza e incertidumbre.', 330, 210, 'draft'],
        ['evidence', 'Paper / fuente 2', 'Captura evidencia contradictoria o soporte independiente.', 330, 410, 'draft'],
        ['risk', 'Riesgo o sesgo', 'Sesgo experimental, bioseguridad, reproducibilidad o limitacion.', 600, 310, 'in_review'],
        ['decision', 'Decision de investigacion', 'Sintesis de evidencia y siguiente rama.', 880, 310, 'in_review'],
      ],
      lab: [
        ['variant', 'Rama candidata', 'Variante o constructo que se quiere llevar a ejecucion.', 80, 310, 'active'],
        ['risk', 'Bioseguridad', 'Riesgos, mitigacion, BSL, owner y bloqueo.', 310, 190, 'blocked'],
        ['protocol', 'Run plan', 'Controles, plate map, replicas, materiales y calendario.', 310, 430, 'draft'],
        ['approval', 'Aprobacion PI/BSO', 'Firma, evidencia requerida y alcance autorizado.', 590, 310, 'in_review'],
        ['order', 'Pedido / sintesis', 'Proveedor, coste, lead time y constraints.', 820, 210, 'draft'],
        ['milestone', 'Listo para lab', 'Hito liberado cuando riesgos, protocolo y aprobacion cierran.', 1020, 310, 'draft'],
      ],
    }[kind] || [];
    const graphNodes = nodes.map(([type, title, detail, x, y, status]) => ({
      id: uuid(type), type, status, branch, owner: type === 'risk' ? 'BSO' : type === 'protocol' ? 'Lab' : type === 'approval' ? 'PI' : 'Program', priority: type === 'risk' ? 'P0' : 'P1',
      title, detail, tags: [branch, NODE_TYPES[type]?.label || type], metrics: { evidencia: 20, readiness: status === 'active' ? 50 : 15, riesgo: type === 'risk' ? 70 : 20 }, gates: gateList(type, status === 'active' ? 1 : 0), x, y,
    }));
    const graphEdges = graphNodes.slice(1).map((node, index) => edgeRecord(graphNodes[index].id, node.id, linkLabel(graphNodes[index].type, node.type), {
      status: node.type === 'risk' ? 'bloqueante' : 'propuesta',
      confidence: 'media',
      rationale: `Relacion base de la plantilla ${branch}; editable por el equipo.`,
    }));
    setGraph(graphNodes, graphEdges, `Plantilla ${branch} cargada como grafo libre editable.`, workspace);
  }

  function normalizeImportedGraph(raw) {
    const nodes = Array.isArray(raw?.nodes) ? raw.nodes : [];
    const edges = Array.isArray(raw?.edges) ? raw.edges : [];
    const nextNodes = nodes.map((item, index) => {
      const type = NODE_TYPES[item.type] ? item.type : 'milestone';
      return {
        id: String(item.id || uuid(type)), type, status: STATUS_META[item.status] ? item.status : 'draft',
        branch: String(item.branch || 'Importado'), owner: String(item.owner || 'Program'), priority: String(item.priority || 'P1'),
        title: String(item.title || `Nodo importado ${index + 1}`), detail: String(item.detail || ''),
        tags: Array.isArray(item.tags) ? item.tags.slice(0, 12).map(String) : [], metrics: item.metrics && typeof item.metrics === 'object' ? item.metrics : {},
        gates: Array.isArray(item.gates) ? item.gates.map(gate => ({ label: String(gate.label || 'Gate'), done: !!gate.done })) : gateList(type, 0),
        x: Number.isFinite(Number(item.x)) ? Number(item.x) : 120 + index * 180,
        y: Number.isFinite(Number(item.y)) ? Number(item.y) : 220 + (index % 3) * 120,
      };
    });
    const ids = new Set(nextNodes.map(node => node.id));
    const nextEdges = edges
      .filter(edge => ids.has(String(edge.from)) && ids.has(String(edge.to)) && String(edge.from) !== String(edge.to))
      .map(edge => ({
        id: String(edge.id || uuid('edge')),
        from: String(edge.from),
        to: String(edge.to),
        label: relationMeta(edge.label || 'supports')?.id || 'supports',
        status: String(edge.status || 'propuesta'),
        confidence: String(edge.confidence || 'media'),
        rationale: String(edge.rationale || ''),
      }));
    return { nodes: nextNodes, edges: nextEdges, activeId: raw?.activeId, selectedId: raw?.selectedId, workspace: raw?.workspace, layoutMode: raw?.layoutMode, snapshots: Array.isArray(raw?.snapshots) ? raw.snapshots : [] };
  }

  function importJsonGraph() {
    const rawText = ($('#pmImportJson')?.value || '').trim();
    if (!rawText) {
      notify('Pega primero un JSON exportado del Mapa Vivo.', 'warning');
      return;
    }
    try {
      const imported = normalizeImportedGraph(JSON.parse(rawText));
      if (!imported.nodes.length) {
        notify('El JSON no contiene nodos validos.', 'warning');
        return;
      }
      state.nodes = imported.nodes;
      state.edges = imported.edges;
      state.snapshots = imported.snapshots.slice(0, 12);
      state.workspace = defaultWorkspace(imported.workspace || state.workspace || {});
      state.activeId = imported.activeId && imported.nodes.some(node => node.id === imported.activeId) ? imported.activeId : imported.nodes[0].id;
      state.selectedId = imported.selectedId && imported.nodes.some(node => node.id === imported.selectedId) ? imported.selectedId : state.activeId;
      state.layoutMode = imported.layoutMode === 'auto' ? 'auto' : 'free';
      state.activeView = 'map';
      state.events = [];
      commit('Grafo importado y listo para edicion libre.', 'success');
    } catch (err) {
      notify(`No se pudo importar JSON: ${err.message || err}`, 'warning');
    }
  }

  function readWorkspaceForm() {
    if (!$('#pmWorkspaceName')) return defaultWorkspace(state.workspace || {});
    return defaultWorkspace({
      name: ($('#pmWorkspaceName')?.value || state.workspace?.name || DEFAULT_WORKSPACE.name).trim(),
      objective: ($('#pmWorkspaceObjective')?.value || state.workspace?.objective || DEFAULT_WORKSPACE.objective).trim(),
      organism: ($('#pmWorkspaceOrganism')?.value || '').trim(),
      chassis: ($('#pmWorkspaceChassis')?.value || '').trim(),
      biosafety: ($('#pmWorkspaceBiosafety')?.value || state.workspace?.biosafety || '').trim(),
      phase: ($('#pmWorkspacePhase')?.value || state.workspace?.phase || '').trim(),
      owner: ($('#pmWorkspaceOwner')?.value || state.workspace?.owner || '').trim(),
      reviewDate: ($('#pmWorkspaceReviewDate')?.value || '').trim(),
    });
  }

  function captureWorkspaceDraft() {
    state.workspace = readWorkspaceForm();
  }

  function saveWorkspace() {
    captureWorkspaceDraft();
    commit(`Programa actualizado: ${state.workspace.name}.`, 'success');
  }

  function newWorkspace() {
    const fresh = emptyState('Nuevo workspace limpio creado.');
    state.workspace = fresh.workspace;
    state.nodes = [];
    state.edges = [];
    state.events = fresh.events;
    state.selectedId = '';
    state.activeId = '';
    state.activeView = 'map';
    state.layoutMode = 'free';
    state.filter = '';
    state.dragging = null;
    state.userCleared = true;
    commit('Workspace limpio creado sin demo ni nodos predeterminados.', 'warning');
  }

  function createRootNode() {
    const workspace = state.workspace || defaultWorkspace();
    const id = uuid('hypothesis');
    const title = workspace.name && workspace.name !== DEFAULT_WORKSPACE.name ? `Hipotesis: ${workspace.name}` : 'Hipotesis principal del programa';
    const node = {
      id,
      type: 'hypothesis',
      status: 'active',
      branch: workspace.name && workspace.name !== DEFAULT_WORKSPACE.name ? workspace.name : 'Programa principal',
      owner: workspace.owner || 'Program Lead',
      priority: 'P0',
      title,
      detail: workspace.objective || DEFAULT_WORKSPACE.objective,
      tags: ['hipotesis', 'programa'],
      metrics: { evidencia: 0, readiness: 12, riesgo: 0 },
      gates: gateList('hypothesis', 0),
      x: 110,
      y: 330,
    };
    state.nodes.push(node);
    state.selectedId = id;
    state.activeId = id;
    return node;
  }

  function createWorkPackage() {
    captureWorkspaceDraft();
    state.layoutMode = 'free';
    let target = getSelectedNode() || getActiveNode();
    if (!target) target = createRootNode();
    ensureFreeLayout();
    const baseX = Number(target.x) || 110;
    const baseY = Number(target.y) || 330;
    const connectedTypes = new Set(getConnected(target.id).outgoing.map(item => item.node.type).concat(getConnected(target.id).incoming.map(item => item.node.type)));
    const packageBranch = target.branch || state.workspace?.name || 'Programa';
    const hasPackageType = type => state.nodes.some(node => node.type === type && node.branch === packageBranch && (node.tags || []).includes('paquete-operativo'));
    const specs = [
      { type: 'evidence', status: 'draft', owner: 'Research', priority: 'P1', dx: 230, dy: -170, title: 'Evidencia primaria y supuestos', detail: 'Fuentes, DOI/PMID, supuestos biologicos y contradicciones que condicionan la hipotesis.', label: 'supports', toDecision: true },
      { type: 'simulation', status: 'draft', owner: 'Modeling', priority: 'P1', dx: 230, dy: 0, title: 'Modelo cuantitativo minimo', detail: 'Parametros, sensibilidad, rango operativo y resultado esperado antes de laboratorio.', label: 'measures', toDecision: true },
      { type: 'risk', status: 'in_review', owner: 'BSO', priority: 'P0', dx: 230, dy: 170, title: 'Riesgo y mitigacion', detail: 'Bioseguridad, contencion, criterios de bloqueo, responsable y condicion de liberacion.', label: 'blocks', toDecision: true },
      { type: 'protocol', status: 'draft', owner: 'Lab', priority: 'P1', dx: 470, dy: 80, title: 'Protocolo y controles', detail: 'Diseño experimental, controles, replicas, materiales, instrumentacion y handoff de ejecucion.', label: 'handoff', toDecision: true },
      { type: 'decision', status: 'in_review', owner: 'PI', priority: 'P0', dx: 720, dy: 0, title: 'Decision go / hold / rerun', detail: 'Sintesis de evidencia, riesgos, datos requeridos y criterio para avanzar o parar.', label: 'requires', decision: true },
      { type: 'milestone', status: 'draft', owner: 'PM', priority: 'P1', dx: 950, dy: 0, title: 'Hito de liberacion', detail: 'Salida verificable del programa: paquete listo, decision aprobada o siguiente rama definida.', label: 'releases', milestone: true },
    ];
    const created = [];
    const decisionExisting = state.nodes.find(node => node.type === 'decision' && getConnected(node.id).incoming.some(item => item.node.id === target.id));
    specs.forEach(spec => {
      if (connectedTypes.has(spec.type) || hasPackageType(spec.type)) return;
      const id = uuid(spec.type);
      const node = {
        id,
        type: spec.type,
        status: spec.status,
        branch: packageBranch,
        owner: spec.owner,
        priority: spec.priority,
        title: `${spec.title}: ${truncate(baseBranchTitle(target.title), 28)}`,
        detail: spec.detail,
        tags: ['paquete-operativo', NODE_TYPES[spec.type]?.label || spec.type],
        metrics: spec.type === 'risk' ? { riesgo: 55, readiness: 15, evidencia: 10 } : { readiness: 20, evidencia: 10, riesgo: 20 },
        gates: gateList(spec.type, 0),
        x: clampNodeX(baseX + spec.dx),
        y: clampNodeY(baseY + spec.dy),
      };
      state.nodes.push(node);
      created.push(node);
    });
    const decisionNode = created.find(node => node.type === 'decision') || decisionExisting || state.nodes.find(node => node.type === 'decision');
    const milestoneNode = created.find(node => node.type === 'milestone');
    created.forEach(node => {
      if (node.type === 'decision' || node.type === 'milestone') return;
      state.edges.push(edgeRecord(target.id, node.id, linkLabel(target.type, node.type), { status: node.type === 'risk' ? 'bloqueante' : 'propuesta', confidence: 'media', rationale: `Nodo creado como parte del paquete operativo de ${target.title}.` }));
      if (decisionNode) state.edges.push(edgeRecord(node.id, decisionNode.id, node.type === 'risk' ? 'blocks' : 'supports', { status: 'propuesta', confidence: 'media', rationale: `Aporta criterio a la decision de ${target.title}.` }));
    });
    if (decisionNode && decisionNode !== target && !state.edges.some(edge => edge.from === target.id && edge.to === decisionNode.id)) {
      state.edges.push(edgeRecord(target.id, decisionNode.id, 'requires', { status: 'propuesta', confidence: 'media', rationale: 'La autoridad activa requiere una decision trazable.' }));
    }
    if (decisionNode && milestoneNode) {
      state.edges.push(edgeRecord(decisionNode.id, milestoneNode.id, 'releases', { status: 'propuesta', confidence: 'media', rationale: 'El hito se libera solo tras decision documentada.' }));
    }
    state.selectedId = decisionNode?.id || created[0]?.id || target.id;
    state.activeView = 'work';
    commit(`Paquete operativo creado para ${target.title}.`, 'success');
  }

  function handleAction(action, sourceEl = null) {
    switch (action) {
      case 'close': hide({ restoreSurface: true }); return;
      case 'save-edits': saveSelectedEdits(); return;
      case 'add-gate': addGate(); return;
      case 'remove-gate': removeGate(Number(sourceEl?.dataset.pmGateIndex)); return;
      case 'duplicate-node': duplicateSelectedNode(); return;
      case 'delete-node': deleteSelectedNode(); return;
      case 'open-research': openResearch(sourceEl?.dataset.pmSource || 'pubmed'); return;
      case 'capture-evidence': captureEvidence('evidence'); return;
      case 'create-dataset-from-evidence': captureEvidence('dataset'); return;
      case 'quick-work-node': quickWorkNode(sourceEl?.dataset.pmType || 'simulation'); return;
      case 'add-edge': addEdgeFromForm(); return;
      case 'delete-edge': deleteEdge(sourceEl?.dataset.pmEdgeId || ''); return;
      case 'place-node-canvas':
        state.placingNode = !state.placingNode;
        if (state.placingNode) {
          state.connectMode = false;
          state.connectingFrom = null;
          clearConnectPreview();
        }
        notify(state.placingNode
          ? 'Modo colocar nodo activo: haz clic en el canvas o doble clic en un hueco libre.'
          : 'Modo colocar nodo desactivado.', state.placingNode ? 'info' : 'success');
        render();
        return;
      case 'toggle-connect-mode':
        toggleConnectMode();
        return;
      case 'toggle-layout': toggleLayoutMode(); return;
      case 'blank-map': blankMap(); return;
      case 'template-dbtl': templateGraph('dbtl'); return;
      case 'template-evidence': templateGraph('evidence'); return;
      case 'template-lab': templateGraph('lab'); return;
      case 'import-json': importJsonGraph(); return;
      case 'save-workspace': saveWorkspace(); return;
      case 'new-workspace': newWorkspace(); return;
      case 'create-work-package': createWorkPackage(); return;
      case 'save-snapshot': saveSnapshot(); return;
      case 'restore-snapshot': restoreSnapshot(sourceEl?.dataset.pmSnapshotId || ''); return;
      case 'copy-handoff': copyHandoff(); return;
      case 'zoom-in': zoomGraph(0.15); return;
      case 'zoom-out': zoomGraph(-0.15); return;
      case 'fit-graph': fitGraphToCanvas(); return;
      case 'center-active': centerActiveNode(); return;
      case 'smart-layout': smartLayout(); return;
      case 'focus-critical': focusCritical(); return;
      case 'create-node': createNode(false); return;
      case 'create-linked-node': createNode(true); return;
      case 'branch-selected': branchSelected(); return;
      case 'promote-selected': promoteSelected(); return;
      case 'block-selected': setSelectedStatus('blocked'); return;
      case 'unblock-selected': setSelectedStatus('in_review'); return;
      case 'decision-go': decision('go'); return;
      case 'decision-hold': decision('hold'); return;
      case 'decision-rerun': decision('rerun'); return;
      case 'decision-nogo': decision('nogo'); return;
      case 'connect-active': connectSelectedToActive(); return;
      case 'auto-gates': autoGates(); return;
      case 'sync-editor': syncEditor(); return;
      case 'export-json': exportJson(); return;
      case 'reset-demo': resetDemo(); return;
      case 'clear-filter': clearFilter(); return;
      default: notify(`Accion no soportada en Mapa Vivo: ${action}`, 'warning');
    }
  }

  function openPanel(panelId) {
    const api = window._synbioAPI || {};
    if (api.openSidebarPanel?.(panelId)) return true;
    const icon = document.querySelector(`.activity-icon[data-panel="${panelId}"]`);
    if (icon) {
      icon.click();
      return true;
    }
    return false;
  }

  function openRoute(route) {
    const node = getSelectedNode() || getActiveNode();
    const api = window._synbioAPI || {};
    record(`${node?.title || 'Mapa Vivo'} lanza ruta Studio: ${route}.`, 'info');
    persist();
    switch (route) {
      case 'canvas':
        api.switchToCanvasView?.();
        break;
      case 'simulation':
        openPanel('simulation');
        api.openTool?.('Gillespie SSA');
        break;
      case 'results':
        openPanel('results');
        window.ResultsHub?.renderSidebar?.(document.getElementById('resultsContent'));
        break;
      case 'lab':
        openPanel('experiments');
        window.LabRunCenter?.openCenter?.();
        break;
      case 'safety':
        openPanel('safety');
        api.openTool?.('Biosecurity Scanner');
        break;
      case 'atlas':
        api.openTranslationalAtlas?.(node?.title || '', node?.detail || '');
        break;
      case 'parts':
        api.queryPartsLibrary?.({ searchText: (node?.tags || []).join(' ') || node?.title || 'reporter promoter', biosafety: 'any' });
        break;
      case 'terminal':
        api.openBottomTab?.('terminal');
        break;
      case 'compile':
        api.simulateCompile?.();
        break;
      case 'diff':
        openPanel('diff');
        break;
      case 'cost':
        api.openBottomTab?.('cost');
        api.openTool?.('💰 Cotizar Síntesis DNA');
        break;
      case 'protocol':
        api.openBottomTab?.('protocol');
        api.openTool?.('Protocol Generator');
        break;
      default:
        notify(`Ruta no soportada: ${route}`, 'warning');
        return;
    }
    notify(`Mapa Vivo conecto ${node?.title || 'el programa'} con ${route}.`, 'success');
  }

  function renderLauncher(container) {
    hydrate();
    const authority = getAuthority();
    container.innerHTML = `
      <div class="program-map-launcher">
        <div class="pm-section-kicker">Autoridad central</div>
        <strong>Mapa Vivo del Programa</strong>
        <p>${escapeHtml(authority.detail)}</p>
        <button type="button" class="pm-btn primary" data-program-map-open="sidebar-launcher">Abrir workbench</button>
        <button type="button" class="pm-btn" data-program-map-sync>Capturar activo del Studio</button>
      </div>`;
  }

  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-program-map-open]');
    if (opener) {
      open({ source: opener.dataset.programMapOpen || 'dom' });
      return;
    }
    const sync = event.target.closest('[data-program-map-sync]');
    if (sync) syncEditor();
  });

  window.ProgramMapWorkbench = {
    open,
    hide,
    render,
    setView,
    hydrate,
    fitViewport,
    getAuthority,
    renderLauncher,
    promoteSelected,
    branchSelected,
    captureEvidence,
    recordComputation({ title, detail, payload, kind = 'simulation', source = null }) {
      hydrate();
      const target = getSelectedNode() || getActiveNode();
      const type = kind === 'evidence' ? 'evidence' : 'simulation';
      const sourceLabel = source ? String(source).slice(0, 80) : type === 'simulation' ? 'Simulation Studio' : 'Host Circuit Review';
      const id = uuid(type);
      const node = { id, type, status: 'in_review', title: String(title).slice(0, 180),
        detail: String(detail), branch: target?.branch || 'Modelado', owner: 'Modeling', priority: 'P1',
        tags: ['calculo-local', sourceLabel === 'Systems Foundry' ? 'systems-foundry' : sourceLabel === 'CellForge' ? 'cellforge' : type === 'simulation' ? 'simulation-studio' : 'host-circuit-review'], source: sourceLabel,
        computation: clone(payload), gates: gateList(type, 0), metrics: { evidencia: 0, readiness: 0, riesgo: 0 },
        x: (target?.x || 100) + 240, y: target?.y || 200 };
      state.nodes.push(node);
      if (target) state.edges.push(edgeRecord(target.id, id, 'measures', { status: 'propuesta', confidence: 'baja', rationale: 'Resultado computacional con supuestos explícitos.' }));
      state.selectedId = id;
      commit(`Resultado de ${sourceLabel} registrado.`, 'success');
      return id;
    },
    quickWorkNode,
    openResearch,
    syncEditor,
    autoGates,
    exportJson,
    placeNodeAtScreen(clientX, clientY) {
      hydrate();
      placeNodeOnCanvas({ clientX, clientY });
      return true;
    },
    getState: () => {
      hydrate();
      return clone({ workspace: state.workspace, layoutMode: state.layoutMode, graphZoom: state.graphZoom, activeView: state.activeView, placingNode: state.placingNode, nodes: state.nodes, edges: state.edges, events: state.events, snapshots: state.snapshots, activeId: state.activeId, selectedId: state.selectedId, stats: computeStats(), issues: reviewIssues() });
    },
  };
})();
