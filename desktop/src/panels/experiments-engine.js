/* ============================================================================
   SynBio Studio — Lab Run Center (experiments-engine.js)

   Pestaña "Experimentos" que convierte el diseño biológico en trabajo
   ejecutable del día. Persiste como protocolos (metadata.tags incluye
   'lab-run-center') reutilizando experimentalDataUpsertProtocol y la
   capa LIMS existente, sin abrir nuevas IPC.

   Tabs:
     1. Día de laboratorio
     2. Hipótesis & Objetivo
     3. Diseño DOE (factores, niveles, réplicas, controles)
     4. Mapa de placas (96 / 384)
    5. Manifiesto de muestras
    6. Reagentes & Stock (live LIMS)
    7. Protocolo & Equipo (Opentrons/Hamilton)
    8. Calendario de runs
    9. Trazabilidad de muestra (constructo → clon → cultivo → medición)
      10. Resultados & decisión
      11. Checklist de bioseguridad

   Expone: window.LabRunCenter
   ============================================================================ */

(function () {
  'use strict';

  const TAG = 'lab-run-center';
  const SCHEMA_VERSION = '1.0.0';
  const WORKBENCH_LAYOUT_KEY = 'synbio.labRunCenter.workbenchLayout.v2';
  const LOCAL_EXPERIMENTS_KEY = 'synbio.labRunCenter.experiments.v1';
  const DEFAULT_WORKBENCH_LAYOUT = Object.freeze({
    railWidth: 272,
    inspectorWidth: 336,
    consoleHeight: 220,
  });
  const WORKBENCH_SURFACES = [
    { id: 'overview', label: 'Mission Control', desc: 'Briefing operativo, gates y foco del run.' },
    { id: 'hypothesis', label: 'Hipótesis', desc: 'Objetivo, métrica de éxito y deliverable científico.' },
    { id: 'doe', label: 'Diseño DOE', desc: 'Factores, corridas y estructura experimental.' },
    { id: 'plate', label: 'Mapa de placas', desc: 'Distribución de wells y layout físico.' },
    { id: 'samples', label: 'Muestras', desc: 'Manifiesto, barcodes, condiciones y ubicaciones.' },
    { id: 'reagents', label: 'Reagentes', desc: 'Stock, lotes y reservas operativas.' },
    { id: 'protocol', label: 'Protocolo', desc: 'Pasos ejecutables, checks y equipos.' },
    { id: 'calendar', label: 'Calendario', desc: 'Agenda del run, bookings e incubaciones.' },
    { id: 'day', label: 'Día de laboratorio', desc: 'Desk diario, cola y handoff del turno.' },
    { id: 'lineage', label: 'Trazabilidad', desc: 'Cadena constructo-clon-cultivo-medición.' },
    { id: 'results', label: 'Resultados', desc: 'QC, métricas, desviaciones y decisión.' },
    { id: 'biosafety', label: 'Bioseguridad', desc: 'BSL, firmas, QA y compliance.' },
  ];
  const WORKBENCH_SURFACE_SECTIONS = {
    overview: 'command',
    hypothesis: 'command',
    doe: 'command',
    plate: 'materials',
    samples: 'materials',
    reagents: 'materials',
    protocol: 'protocol',
    calendar: 'schedule',
    day: 'schedule',
    lineage: 'materials',
    results: 'data',
    biosafety: 'compliance',
  };

  const state = {
    initialized: false,
    experiments: [],
    activeId: null,
    inventory: [],
    inventoryDashboard: null,
    activeTab: 'workbench',
    workbenchSection: 'command',
    workbenchSurface: 'overview',
    workbenchCommandFilter: '',
    workbenchLayout: null,
    workbenchConsoleOutput: '',
    activeWorkbenchTool: '',
    selectedPlateWell: '',
    sidebarContainer: null,
    centerOpen: false,
    sidebarFilter: '',
    fullscreenRestore: null,
  };

  const $  = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'lrc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function nowIso() { return new Date().toISOString(); }
  function clampNumber(value, min, max, fallback) {
    const numeric = typeof value === 'number' ? value : parseFloat(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(Math.max(numeric, min), max);
  }
  function loadWorkbenchLayout() {
    const fallback = Object.assign({}, DEFAULT_WORKBENCH_LAYOUT);
    try {
      const raw = window.localStorage && window.localStorage.getItem(WORKBENCH_LAYOUT_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        railWidth: clampNumber(parsed.railWidth, 220, 420, fallback.railWidth),
        inspectorWidth: clampNumber(parsed.inspectorWidth, 280, 460, fallback.inspectorWidth),
        consoleHeight: clampNumber(parsed.consoleHeight, 160, 360, fallback.consoleHeight),
      };
    } catch (_) {
      return fallback;
    }
  }
  function ensureWorkbenchLayout() {
    if (!state.workbenchLayout) state.workbenchLayout = loadWorkbenchLayout();
    return state.workbenchLayout;
  }
  function persistWorkbenchLayout() {
    try {
      if (window.localStorage) window.localStorage.setItem(WORKBENCH_LAYOUT_KEY, JSON.stringify(ensureWorkbenchLayout()));
    } catch (_) {}
  }
  function resolveWorkbenchSurface(surfaceId) {
    return WORKBENCH_SURFACES.some(surface => surface.id === surfaceId) ? surfaceId : 'overview';
  }
  function getWorkbenchSurfaceMeta(surfaceId) {
    const resolved = resolveWorkbenchSurface(surfaceId);
    return WORKBENCH_SURFACES.find(surface => surface.id === resolved) || WORKBENCH_SURFACES[0];
  }
  function syncWorkbenchSection(surfaceId) {
    const mapped = WORKBENCH_SURFACE_SECTIONS[resolveWorkbenchSurface(surfaceId)];
    if (mapped) state.workbenchSection = mapped;
  }
  function localUser() {
    try {
      return (window._synbioState && window._synbioState.user) ||
             (window.synbio && window.synbio.user) ||
             'lab-user';
    } catch (_) { return 'lab-user'; }
  }
  function escapeHtml(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }
  function log(msg, cls) {
    try {
      if (window.SynBioLog && window.SynBioLog.write) window.SynBioLog.write(msg, cls);
      else if (window._synbioLog) window._synbioLog(msg, cls);
      else if (cls === 'error' || cls === 'warning') console.warn('[LabRunCenter]', msg);
      else console.log('[LabRunCenter]', msg);
    } catch (_) {}
  }
  function toast(msg, kind) {
    try {
      if (window.SynBioToast && window.SynBioToast.show) {
        window.SynBioToast.show(msg, kind || 'info'); return;
      }
    } catch (_) {}
    log(msg, kind === 'error' ? 'error' : (kind === 'success' ? 'success' : 'info'));
  }
  function track(event, payload) {
    try {
      if (window.synbio && typeof window.synbio.trackTelemetryEvent === 'function') {
        window.synbio.trackTelemetryEvent(event, payload || {});
      }
    } catch (_) {}
  }
  function ipcOk(name) {
    return !!(window.synbio && typeof window.synbio[name] === 'function');
  }
  function assertIpcSuccess(response, fallbackMessage) {
    if (response && response.success === false) throw new Error(response.error || fallbackMessage || 'La operación IPC falló.');
    return response;
  }
  function ipcList(response, key) {
    if (Array.isArray(response)) return response;
    if (!response || typeof response !== 'object') return [];
    if (key && Array.isArray(response[key])) return response[key];
    if (Array.isArray(response.items)) return response.items;
    if (Array.isArray(response.results)) return response.results;
    return [];
  }
  function ipcObject(response, key, fallback) {
    if (!response || typeof response !== 'object') return fallback || null;
    if (key && response[key] && typeof response[key] === 'object') return response[key];
    return response;
  }

  function blankExperiment(seed) {
    const id = (seed && seed.id) || uuid();
    const now = nowIso();
    const hostContext = seed?.host_context ? window.HostSystemContext.normalize(seed.host_context) : null;
    return {
      id,
      title: (seed && seed.title) || 'Nuevo experimento',
      version: SCHEMA_VERSION,
      status: 'planning',
      metadata: {
        tags: [TAG],
        organism: (seed && seed.organism) || '',
        ...(hostContext ? { host_context: hostContext, source_bioscript: String(seed.source || '') } : {}),
        chassis: (seed && seed.chassis) || '',
        biosafety_level: (seed && seed.biosafety_level) || 'BSL-1',
        project_code: (seed && seed.project_code) || '',
        owner: localUser(),
        created_at: now,
        updated_at: now,
        scheduled_for: (seed && seed.scheduled_for) || '',
      },
      control: {
        template_id: (seed && seed.template_id) || 'blank',
        priority: 'P1',
        phase: 'briefing',
        today_focus: '',
        run_owner: localUser(),
        notes: '',
      },
      hypothesis: { statement: hostContext?.brief.objective || '', success_metric: hostContext ? `${hostContext.brief.readout} (${hostContext.brief.unit})` : '', deliverable: hostContext?.brief.criterion || '', rationale: hostContext?.brief.evidence || '' },
      doe: { factors: [], replicates: 3, randomization_seed: 42, controls: { positive: '', negative: '', blank: '' }, runs: [] },
      plate: { format: 96, wells: {} },
      samples: [],
      reagents: [],
      protocol_link: { protocol_id: '', protocol_title: '', equipment: [], equipment_checks: [], steps: [], opentrons_stub: '' },
      calendar: [],
      lineage: [],
      biosafety: { bsl: seed?.biosafety_level || 'BSL-1', dual_use_check: false, risk_assessment_signed: false, ppe: [], waste_plan: '', approver: '', approved_at: '', audit_hash: '' },
      results: { observations: '', conclusion: '', decision: 'pending', metrics: [], imports: [], acceptance_criteria: hostContext?.brief.criterion ? [{ name: hostContext.brief.readout, threshold: hostContext.brief.criterion, status: 'pending' }] : [], deviations: [], next_actions: [] },
    };
  }

  function toProtocolPayload(exp) {
    const e = JSON.parse(JSON.stringify(exp));
    e.metadata = Object.assign({}, e.metadata || {}, { updated_at: nowIso() });
    e.metadata.tags = Array.from(new Set([...(e.metadata.tags || []), TAG]));
    const sections = [
      { type: 'objective', title: 'Mission control', content: JSON.stringify(e.control, null, 2) },
      { type: 'objective', title: 'Hipótesis y objetivo', content: JSON.stringify(e.hypothesis, null, 2) },
      { type: 'procedure', title: 'Diseño DOE', content: JSON.stringify(e.doe, null, 2) },
      { type: 'procedure', title: 'Mapa de placas', content: JSON.stringify(e.plate, null, 2) },
      { type: 'materials', title: 'Manifiesto de muestras', content: JSON.stringify(e.samples || [], null, 2) },
      { type: 'materials', title: 'Reagentes', content: JSON.stringify(e.reagents || [], null, 2) },
      { type: 'procedure', title: 'Protocolo & equipo', content: JSON.stringify(e.protocol_link, null, 2) },
      { type: 'observations', title: 'Calendario de runs', content: JSON.stringify(e.calendar || [], null, 2) },
      { type: 'observations', title: 'Trazabilidad', content: JSON.stringify(e.lineage || [], null, 2) },
      { type: 'safety', title: 'Checklist bioseguridad', content: JSON.stringify(e.biosafety, null, 2) },
      { type: 'observations', title: 'Resultados & decisión', content: JSON.stringify(e.results, null, 2) },
    ];
    return { id: e.id, title: e.title, version: e.version || SCHEMA_VERSION, status: e.status || 'planning', metadata: e.metadata, sections, notebook: { cells: [] }, lab_run_center: e };
  }

  function normalizeExperiment(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const base = blankExperiment({ id: raw.id, title: raw.title });
    const exp = Object.assign(base, raw);
    exp.id = raw.id || base.id;
    exp.title = raw.title || base.title;
    exp.metadata = Object.assign(base.metadata, raw.metadata || {});
    exp.metadata.tags = Array.from(new Set([...(exp.metadata.tags || []), TAG]));
    exp.control = Object.assign(base.control, raw.control || {});
    exp.hypothesis = Object.assign(base.hypothesis, raw.hypothesis || {});
    exp.doe = Object.assign(base.doe, raw.doe || {});
    exp.plate = Object.assign(base.plate, raw.plate || {});
    exp.protocol_link = Object.assign(base.protocol_link, raw.protocol_link || {});
    exp.biosafety = Object.assign(base.biosafety, raw.biosafety || {});
    exp.results = Object.assign(base.results, raw.results || {});
    exp.samples = Array.isArray(raw.samples) ? raw.samples : [];
    exp.reagents = Array.isArray(raw.reagents) ? raw.reagents : [];
    exp.calendar = Array.isArray(raw.calendar) ? raw.calendar : [];
    exp.lineage = Array.isArray(raw.lineage) ? raw.lineage : [];
    return exp;
  }

  function readLocalExperiments() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(LOCAL_EXPERIMENTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.experiments) ? parsed.experiments : [];
      return items.map(normalizeExperiment).filter(Boolean);
    } catch (err) {
      log('No se pudieron leer experimentos locales: ' + (err && err.message || err), 'warning');
      return [];
    }
  }

  function writeLocalExperiments() {
    try {
      if (!window.localStorage) return;
      window.localStorage.setItem(LOCAL_EXPERIMENTS_KEY, JSON.stringify({
        schema: 'synbio-lab-run-local/v1',
        updated_at: nowIso(),
        experiments: state.experiments.slice(0, 100),
      }));
    } catch (err) {
      log('No se pudieron guardar experimentos locales: ' + (err && err.message || err), 'warning');
    }
  }

  function mergeExperiments(primary, secondary) {
    const merged = [];
    const seen = new Set();
    [primary || [], secondary || []].forEach(list => {
      list.forEach(item => {
        const exp = normalizeExperiment(item);
        if (!exp || seen.has(exp.id)) return;
        seen.add(exp.id);
        merged.push(exp);
      });
    });
    return merged;
  }

  function notifyExperimentsChanged(exp) {
    try {
      window.dispatchEvent(new CustomEvent('synbio:lab-run-updated', {
        detail: {
          experiment: exp ? JSON.parse(JSON.stringify(exp)) : null,
          experiments: state.experiments.map(item => JSON.parse(JSON.stringify(item))),
        },
      }));
    } catch (_) {}
  }

  function fromProtocol(protocol) {
    if (!protocol) return null;
    const raw = protocol.lab_run_center && protocol.lab_run_center.id ? protocol.lab_run_center : null;
    if (!raw && !(protocol.metadata && (protocol.metadata.tags || []).includes(TAG))) return null;
    const exp = blankExperiment({ id: protocol.id || (raw && raw.id), title: protocol.title || (raw && raw.title) });
    if (raw) Object.assign(exp, raw);
    exp.id = protocol.id || exp.id;
    exp.title = protocol.title || exp.title;
    exp.metadata = Object.assign(blankExperiment({ id: exp.id }).metadata, exp.metadata || {}, protocol.metadata || {});
    exp.metadata.tags = Array.from(new Set([...(exp.metadata.tags || []), TAG]));
    exp.control = Object.assign(blankExperiment().control, exp.control || {});
    exp.hypothesis = Object.assign(blankExperiment().hypothesis, exp.hypothesis || {});
    exp.doe = Object.assign(blankExperiment().doe, exp.doe || {});
    exp.plate = Object.assign(blankExperiment().plate, exp.plate || {});
    exp.protocol_link = Object.assign(blankExperiment().protocol_link, exp.protocol_link || {});
    exp.biosafety = Object.assign(blankExperiment().biosafety, exp.biosafety || {});
    exp.results = Object.assign(blankExperiment().results, exp.results || {});
    exp.samples = Array.isArray(exp.samples) ? exp.samples : [];
    exp.reagents = Array.isArray(exp.reagents) ? exp.reagents : [];
    exp.calendar = Array.isArray(exp.calendar) ? exp.calendar : [];
    exp.lineage = Array.isArray(exp.lineage) ? exp.lineage : [];
    return exp;
  }

  async function loadExperiments() {
    const localExperiments = readLocalExperiments();
    if (!ipcOk('experimentalDataListProtocols')) {
      state.experiments = mergeExperiments(localExperiments, state.experiments);
      return state.experiments;
    }
    try {
      const response = assertIpcSuccess(await window.synbio.experimentalDataListProtocols(), 'Error cargando protocolos.');
      const remoteExperiments = ipcList(response, 'protocols').map(fromProtocol).filter(Boolean);
      state.experiments = mergeExperiments(remoteExperiments, localExperiments);
    } catch (err) {
      log('No se pudieron cargar experimentos: ' + (err && err.message || err), 'warning');
      state.experiments = mergeExperiments(state.experiments, localExperiments);
    }
    return state.experiments;
  }

  async function loadInventory() {
    try {
      if (ipcOk('experimentalDataListInventory')) {
        const response = assertIpcSuccess(await window.synbio.experimentalDataListInventory({ includeArchived: false }), 'Error cargando inventario.');
        state.inventory = ipcList(response, 'inventory');
      }
      if (ipcOk('experimentalDataInventoryDashboard')) {
        const response = assertIpcSuccess(await window.synbio.experimentalDataInventoryDashboard(30), 'Error cargando dashboard de inventario.');
        state.inventoryDashboard = ipcObject(response, 'dashboard', null);
      }
    } catch (err) {
      log('Inventario LIMS no disponible: ' + (err && err.message || err), 'warning');
    }
  }

  async function persistExperiment(exp) {
    exp.metadata = exp.metadata || {};
    exp.metadata.updated_at = nowIso();
    exp.metadata.tags = Array.from(new Set([...(exp.metadata.tags || []), TAG]));
    const index = state.experiments.findIndex(item => item.id === exp.id);
    if (index >= 0) state.experiments[index] = exp;
    else state.experiments.unshift(exp);
    writeLocalExperiments();
    notifyExperimentsChanged(exp);
    if (ipcOk('experimentalDataUpsertProtocol')) {
      const response = assertIpcSuccess(await window.synbio.experimentalDataUpsertProtocol(toProtocolPayload(exp)), 'Error guardando experimento.');
      return { ok: true, protocol: response.protocol || response };
    }
    return { ok: true, localOnly: true };
  }

  async function deleteExperiment(id) {
    state.experiments = state.experiments.filter(item => item.id !== id);
    writeLocalExperiments();
    notifyExperimentsChanged(null);
    if (ipcOk('experimentalDataDeleteProtocol')) {
      await window.synbio.experimentalDataDeleteProtocol(id);
    }
  }

  function cloneExperiment(exp) {
    const cloned = JSON.parse(JSON.stringify(exp));
    cloned.id = uuid();
    cloned.title = `${exp.title || 'Experimento'} · copia`;
    cloned.status = 'planning';
    cloned.metadata.created_at = nowIso();
    cloned.metadata.updated_at = nowIso();
    return cloned;
  }

  function computeReadiness(exp) {
    const totalReagents = (exp.reagents || []).length;
    const reservedCount = (exp.reagents || []).filter(item => item.reserved).length;
    const equipmentChecks = exp.protocol_link && exp.protocol_link.equipment_checks || [];
    const equipmentReady = equipmentChecks.length > 0 && equipmentChecks.every(item => ['ready', 'ok', 'done'].includes(item.status));
    const checks = [
      { label: 'Hipótesis definida', ok: !!(exp.hypothesis && exp.hypothesis.statement && exp.hypothesis.success_metric), detail: 'Define hipótesis y métrica de éxito.' },
      { label: 'DOE / diseño', ok: !!((exp.doe && exp.doe.runs && exp.doe.runs.length) || (exp.doe && exp.doe.factors && exp.doe.factors.length)), detail: 'Añade factores, controles o runs DOE.' },
      { label: 'Mapa de placa', ok: !!(exp.plate && exp.plate.wells && Object.keys(exp.plate.wells).length), detail: 'Asigna wells o genera plate map.' },
      { label: 'Muestras', ok: !!(exp.samples && exp.samples.length), detail: 'Carga manifiesto de muestras.' },
      { label: 'Reagentes', ok: totalReagents > 0, detail: 'Asigna reactivos y lotes.' },
      { label: 'Stock reservado', ok: totalReagents > 0 && reservedCount === totalReagents, detail: 'Reserva todo el stock necesario.' },
      { label: 'Equipo preflight', ok: equipmentReady, detail: 'Completa checks de equipo.' },
      { label: 'Protocolo', ok: !!(exp.protocol_link && exp.protocol_link.steps && exp.protocol_link.steps.length), detail: 'Añade protocolo ejecutable.' },
      { label: 'Agenda', ok: !!(exp.calendar && exp.calendar.length), detail: 'Programa agenda o siembra calendario.' },
      { label: 'Trazabilidad', ok: !!(exp.lineage && exp.lineage.length), detail: 'Liga constructo, clon, cultivo y medición.' },
      { label: 'Bioseguridad', ok: !!(exp.biosafety && (exp.biosafety.risk_assessment_signed || exp.biosafety.approved_at)), detail: 'Firma risk assessment o aprobación BSL.' },
    ];
    const okCount = checks.filter(item => item.ok).length;
    const blockers = checks.filter(item => !item.ok).map(item => item.detail);
    const score = Math.round((okCount / checks.length) * 100);
    const nextAction = blockers[0] || 'Listo para ejecutar o cerrar decisión QC.';
    return { score, checks, blockers, nextAction, totalReagents, reservedCount, equipmentReady };
  }

  function sampleDisplayName(sample) {
    return sample.sample_id || sample.barcode || sample.name || sample.id || 'muestra';
  }
  function plateWellIds(format) {
    const fmt = Number(format) === 384 ? 384 : 96;
    const cols = fmt === 384 ? 24 : 12;
    const rows = 'ABCDEFGHIJKLMNOP'.slice(0, fmt === 384 ? 16 : 8).split('');
    return rows.flatMap(row => Array.from({ length: cols }, (_, index) => `${row}${index + 1}`));
  }
  function ensurePlateModel(exp) {
    exp.plate = exp.plate || { format: 96, wells: {} };
    exp.plate.format = Number(exp.plate.format) === 384 ? 384 : 96;
    exp.plate.wells = exp.plate.wells || {};
    return exp.plate;
  }
  function sampleByWellMap(exp) {
    return new Map((exp.samples || []).filter(sample => sample.well).map(sample => [sample.well, sample]));
  }
  function findNextPlateWell(exp) {
    const plate = ensurePlateModel(exp);
    const samplesByWell = sampleByWellMap(exp);
    return plateWellIds(plate.format).find(well => !plate.wells[well] && !samplesByWell.has(well)) || '';
  }
  function selectedPlateWell(exp) {
    const plate = ensurePlateModel(exp);
    const wells = plateWellIds(plate.format);
    if (!wells.includes(state.selectedPlateWell)) state.selectedPlateWell = findNextPlateWell(exp) || wells[0] || '';
    return state.selectedPlateWell;
  }
  function wellSnapshot(exp, well) {
    const plate = ensurePlateModel(exp);
    const sample = sampleByWellMap(exp).get(well) || null;
    const entry = plate.wells[well] || null;
    const occupied = Boolean(sample || entry);
    return {
      well,
      sample,
      entry,
      occupied,
      label: occupied ? sampleDisplayName(sample || entry || {}) : 'libre',
      condition: (sample && (sample.condition || sample.type)) || (entry && entry.condition) || '',
      status: (sample && sample.status) || (entry && entry.status) || (occupied ? 'assigned' : 'free'),
    };
  }
  function estimateProtocolMinutes(exp) {
    return (exp.protocol_link && exp.protocol_link.steps || []).reduce((sum, step) => sum + (parseFloat(step.duration_min) || 0), 0);
  }
  function protocolTitleLabel(exp) {
    const explicitTitle = String(exp?.protocol_link?.protocol_title || '').trim();
    if (explicitTitle) return explicitTitle;
    const steps = Array.isArray(exp?.protocol_link?.steps) ? exp.protocol_link.steps : [];
    const firstStep = String(steps[0]?.step || '').trim();
    if (firstStep) return firstStep.length > 56 ? `${firstStep.slice(0, 56)}…` : firstStep;
    if (steps.length) return `${steps.length} paso${steps.length === 1 ? '' : 's'} cargado${steps.length === 1 ? '' : 's'}`;
    return 'sin título';
  }
  function safeDateTimeLocal(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }
  async function copyText(text, message) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
      }
      if (message) toast(message, 'success');
    } catch (err) {
      toast('No se pudo copiar al portapapeles', 'warning');
      log(err && err.message || err, 'warning');
    }
  }

  async function applyToolAction(action, payload) {
    const data = payload && typeof payload === 'object' ? payload : {};
    const exp = state.experiments.find(item => item.id === (data.experimentId || state.activeId)) || state.experiments[0];
    if (!exp) return { ok: false, error: 'No hay run activo.' };
    const toolName = String(data.toolName || 'Herramienta').trim() || 'Herramienta';
    const stamp = nowIso();
    const summary = String(data.summary || '').trim().slice(0, 5000);
    const shortSummary = summary.replace(/\s+/g, ' ').slice(0, 420);
    let surface = 'overview';
    let message = 'Acción aplicada al run';

    exp.results = Object.assign(blankExperiment().results, exp.results || {});
    exp.protocol_link = Object.assign(blankExperiment().protocol_link, exp.protocol_link || {});
    exp.calendar = Array.isArray(exp.calendar) ? exp.calendar : [];
    exp.reagents = Array.isArray(exp.reagents) ? exp.reagents : [];

    if (action === 'capture-output') {
      exp.results.imports = exp.results.imports || [];
      exp.results.imports.unshift({
        kind: 'tool-output',
        name: toolName,
        source: 'tool-panel',
        summary: shortSummary || 'Salida capturada desde panel operativo.',
        imported_at: stamp,
      });
      if (shortSummary) {
        exp.results.observations = [exp.results.observations, `[${toolName}] ${shortSummary}`].filter(Boolean).join('\n');
      }
      prependNextAction(exp, `Revisar salida capturada de ${toolName} en Results.`);
      surface = 'results';
      message = 'Salida capturada en Results';
    } else if (action === 'metric') {
      exp.results.metrics = exp.results.metrics || [];
      exp.results.metrics.push({
        name: String(data.metricName || `${toolName} metric`).trim(),
        value: String(data.metricValue || '').trim() || 'captured',
        unit: String(data.metricUnit || '').trim(),
        source_tool: toolName,
        captured_at: stamp,
        note: shortSummary,
      });
      prependNextAction(exp, `Validar métrica capturada desde ${toolName}.`);
      surface = 'results';
      message = 'Métrica añadida al run';
    } else if (action === 'protocol-step') {
      const instrument = String(data.instrument || 'manual').trim() || 'manual';
      const duration = Math.max(1, Math.min(1440, parseFloat(data.durationMin) || 10));
      exp.protocol_link.steps = exp.protocol_link.steps || [];
      exp.protocol_link.steps.push({
        step: String(data.stepText || `Ejecutar salida de ${toolName}`).trim(),
        duration_min: duration,
        instrument,
        status: 'todo',
        source_tool: toolName,
        created_at: stamp,
      });
      exp.protocol_link.equipment = Array.isArray(exp.protocol_link.equipment) ? exp.protocol_link.equipment : [];
      if (instrument !== 'manual' && !exp.protocol_link.equipment.includes(instrument)) exp.protocol_link.equipment.push(instrument);
      prependNextAction(exp, `Ejecutar nuevo paso operativo creado desde ${toolName}.`);
      surface = 'protocol';
      message = 'Paso añadido al protocolo';
    } else if (action === 'qc-criterion') {
      exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
      exp.results.acceptance_criteria.push({
        name: String(data.criterionName || `${toolName} QC`).trim(),
        threshold: String(data.threshold || 'definir umbral').trim(),
        status: String(data.status || 'pending').trim(),
        source_tool: toolName,
        created_at: stamp,
      });
      prependNextAction(exp, `Cerrar criterio QC creado desde ${toolName}.`);
      surface = 'results';
      message = 'Criterio QC añadido';
    } else if (action === 'deviation') {
      exp.results.deviations = exp.results.deviations || [];
      exp.results.deviations.push({
        severity: String(data.severity || 'minor').trim(),
        kind: String(data.kind || 'tool-finding').trim(),
        description: String(data.description || shortSummary || `Hallazgo generado desde ${toolName}`).trim(),
        source_tool: toolName,
        created_at: stamp,
      });
      exp.results.decision = exp.results.decision === 'pending' ? 'review-required' : exp.results.decision;
      prependNextAction(exp, `Revisar desviación registrada desde ${toolName}.`);
      surface = 'results';
      message = 'Desviación registrada';
    } else if (action === 'calendar-item') {
      const minutes = Math.max(5, Math.min(1440, parseFloat(data.durationMin) || 30));
      const start = data.when ? new Date(data.when) : new Date(Date.now() + 30 * 60000);
      const end = new Date(start.getTime() + minutes * 60000);
      exp.calendar.push({
        title: String(data.title || `${toolName}: tarea operativa`).trim(),
        when: Number.isNaN(start.getTime()) ? stamp : start.toISOString(),
        end_at: Number.isNaN(end.getTime()) ? '' : end.toISOString(),
        status: 'todo',
        owner: data.owner || localUser(),
        source_tool: toolName,
      });
      prependNextAction(exp, `Completar agenda creada desde ${toolName}.`);
      surface = 'calendar';
      message = 'Agenda creada';
    } else if (action === 'reserve-stock') {
      exp.reagents.forEach(reagent => { reagent.reserved = true; });
      prependNextAction(exp, `Confirmar reservas tras acción de ${toolName}.`);
      surface = 'reagents';
      message = 'Stock reservado';
    } else {
      return { ok: false, error: `Acción no soportada: ${action}` };
    }

    state.activeId = exp.id;
    state.workbenchSurface = resolveWorkbenchSurface(surface);
    syncWorkbenchSection(surface);
    setWorkbenchConsoleOutput(`${toolName} · ${message}`, summary || message);
    await persistExperiment(exp);
    if (data.returnToLab && state.centerOpen) openWorkbenchSurface(surface, exp.id);
    return { ok: true, experimentId: exp.id, surface, message };
  }

  function syncToolbarDraft(container, exp) {
    const titleInput = container && container.querySelector('#lrcTitle');
    const statusSelect = container && container.querySelector('#lrcStatus');
    if (titleInput) exp.title = titleInput.value.trim() || exp.title || 'Sin título';
    if (statusSelect) exp.status = statusSelect.value || exp.status || 'planning';
  }

  function openTool(toolName, context) {
    if (!toolName) return;
    const launchContext = Object.assign({}, context || {});
    const returnExperimentId = launchContext.experimentId || state.activeId || '';
    if (!launchContext.labRunReturn && (state.centerOpen || returnExperimentId)) {
      launchContext.labRunReturn = {
        experimentId: returnExperimentId,
        sourceSurface: resolveWorkbenchSurface(state.workbenchSurface),
        sourceSection: state.workbenchSection || 'overview',
      };
    }
    try {
      if (toolName === 'Results Hub' && window.ResultsHub) {
        if (typeof window.ResultsHub.setLaunchContext === 'function') window.ResultsHub.setLaunchContext(launchContext);
        if (typeof window.ResultsHub.init === 'function') window.ResultsHub.init();
        if (typeof window.ResultsHub.openHub === 'function') window.ResultsHub.openHub();
        const container = document.getElementById('toolPanelContainer');
        if (container) enterLabRunFullscreen(container);
        return;
      }
      if (window.ToolPanels && typeof window.ToolPanels.open === 'function') {
        if (typeof window.ToolPanels.setLaunchContext === 'function') window.ToolPanels.setLaunchContext(toolName, launchContext);
        window.ToolPanels.open(toolName, { context: launchContext });
        const container = document.getElementById('toolPanelContainer');
        if (container) setTimeout(() => enterLabRunFullscreen(container), 0);
        return;
      }
      toast(`Panel no disponible: ${toolName}`, 'warning');
    } catch (err) {
      toast(`No se pudo abrir ${toolName}`, 'error');
      log(err && err.message || err, 'error');
    }
  }

  const EXPERIMENT_TEMPLATES = {
    blank: {
      label: 'En blanco',
      title: 'Nuevo experimento',
      priority: 'P1',
      phase: 'briefing',
      today_focus: '',
      hypothesis: {},
      doe: { factors: [], controls: {}, replicates: 3 },
      protocol_link: { equipment: [], steps: [] },
      calendar: [],
      lineage: [],
      biosafety: { ppe: [] },
      results: { next_actions: [] },
    },
    induction: {
      label: 'Induction screening',
      title: 'Screening de inducción',
      priority: 'P1',
      phase: 'doe',
      today_focus: 'Cerrar diseño DOE, layout de placa y reservas antes de ejecutar.',
      hypothesis: {
        statement: 'La dosis de inductor, temperatura y tiempo modulan la señal sin penalizar crecimiento.',
        success_metric: 'Mayor señal normalizada por OD con controles negativos estables.',
        deliverable: 'Condición ganadora para validación secundaria.',
        rationale: 'Optimizar expresión y robustez antes de escalar el circuito.',
      },
      /* Bloque corrupto generado durante el parche anterior: se deja encapsulado para recuperar una cabecera válida.
      const readiness = computeReadiness(exp);
      const todayIso = new Date().toISOString().slice(0, 10);
      const allDayItems = collectDayItems(todayIso);
      const dayItems = allDayItems.filter(item => item.experiment.id === exp.id);
      const activeRuns = state.experiments
        .filter(item => ['ready', 'running', 'planning'].includes(item.status))
        .sort((a, b) => (b.metadata.updated_at || '').localeCompare(a.metadata.updated_at || ''))
        .slice(0, 8);
      const layout = ensureWorkbenchLayout();
      const scoreTone = readiness.score >= 80 ? '#7ee787' : readiness.score >= 50 ? '#d29922' : '#f85149';
      const surfaceToneMap = {
        overview: '#58a6ff',
        hypothesis: '#79c0ff',
        doe: '#bc8cff',
        plate: '#bc8cff',
        samples: '#79c0ff',
        reagents: '#7ee787',
        protocol: '#d29922',
        calendar: '#ffa657',
        day: '#58a6ff',
        lineage: '#79c0ff',
        results: '#7ee787',
        biosafety: '#f85149',
      };
      const sectionDefs = [
        { id: 'command', label: 'Command', desc: 'Cola, prioridades, bloqueos y decisión operativa' },
        { id: 'protocol', label: 'Protocol', desc: 'Checklist ejecutable, instrumentación y preflight' },
        { id: 'materials', label: 'Materials', desc: 'Muestras, stock, lotes y trazabilidad ligada al run' },
        { id: 'schedule', label: 'Schedule', desc: 'Agenda del día, bookings y run queue del laboratorio' },
        { id: 'data', label: 'Data Capture', desc: 'Resultados, QC, desviaciones y criterio de aceptación' },
        { id: 'compliance', label: 'Compliance', desc: 'Bioseguridad, auditoría, firma y reporting reproducible' },
      ];
      if (!sectionDefs.some(section => section.id === state.workbenchSection)) state.workbenchSection = 'command';
      const activeSection = sectionDefs.find(section => section.id === state.workbenchSection) || sectionDefs[0];
      const activeSurfaceId = resolveWorkbenchSurface(state.workbenchSurface);
      const activeSurface = getWorkbenchSurfaceMeta(activeSurfaceId);

      const chip = (label, tone) => `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid ${tone || '#30363d'};background:#0d1117;color:${tone || '#c9d1d9'};border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800;letter-spacing:0.35px;text-transform:uppercase;white-space:nowrap;">${escapeHtml(label)}</span>`;
      const compactStat = (label, value, tone) => `<div style="border:1px solid #21262d;background:#010409;border-radius:8px;padding:8px 10px;display:grid;gap:4px;min-width:0;">
        <div style="font-size:10px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
        <div style="font-size:14px;font-weight:800;color:${tone || '#e6edf3'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(String(value))}</div>
      </div>`;
      const kvRow = (label, value, tone) => `<div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:10px;align-items:start;">
        <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
        <div style="font-size:12px;color:${tone || '#c9d1d9'};line-height:1.45;word-break:break-word;">${escapeHtml(value || '—')}</div>
      </div>`;
      const rawRow = (label, html) => `<div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:10px;align-items:start;">
        <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
        <div style="font-size:12px;color:#c9d1d9;line-height:1.45;word-break:break-word;">${html}</div>
      </div>`;
      const blockPanel = (title, innerHtml, footerHtml) => `<section style="border:1px solid #21262d;border-radius:10px;background:#0b0f14;overflow:hidden;min-width:0;">
        <div style="padding:10px 12px;border-bottom:1px solid #21262d;background:#0f141b;font-size:11px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.55px;">${escapeHtml(title)}</div>
        <div style="padding:12px;display:grid;gap:10px;">${innerHtml}</div>
        ${footerHtml ? `<div style="padding:10px 12px;border-top:1px solid #21262d;background:#0a0e13;">${footerHtml}</div>` : ''}
      </section>`;
      const denseTable = (headers, rows, emptyMessage) => `<div style="border:1px solid #21262d;border-radius:8px;overflow:hidden;background:#010409;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed;">
          <thead>
            <tr>
              ${headers.map(header => `<th style="text-align:left;padding:8px 10px;background:#111720;color:#8b949e;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.45px;border-bottom:1px solid #21262d;">${escapeHtml(header)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map(row => `<tr>${row.map(cell => `<td style="padding:8px 10px;border-top:1px solid #161b22;color:#c9d1d9;vertical-align:top;line-height:1.4;overflow-wrap:anywhere;">${cell}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" style="padding:12px;color:#8b949e;">${escapeHtml(emptyMessage)}</td></tr>`}
          </tbody>
        </table>
      </div>`;
      const statusButtonStyle = tone => `border:1px solid ${tone};background:#0d1117;color:${tone};border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800;cursor:pointer;text-transform:uppercase;letter-spacing:0.35px;white-space:nowrap;`;
      const railButton = section => {
        const active = state.workbenchSection === section.id;
        return `<button data-ow-section="${escapeHtml(section.id)}" style="border:1px solid ${active ? '#2f81f7' : '#21262d'};background:${active ? '#0d1c2d' : '#0b0f14'};color:${active ? '#f0f6fc' : '#c9d1d9'};border-radius:10px;padding:10px 12px;text-align:left;cursor:pointer;display:grid;gap:4px;">
          <span style="font-size:12px;font-weight:800;">${escapeHtml(section.label)}</span>
          <span style="font-size:11px;color:${active ? '#9ecbff' : '#6e7681'};line-height:1.35;">${escapeHtml(section.desc)}</span>
        </button>`;
      };
      const quickButton = (id, label, primary) => `<button id="${id}" style="${primary ? btnPrimary() : btnGhost()}width:100%;text-align:left;">${escapeHtml(label)}</button>`;
      const actionCommandButton = (command, label, primary) => `<button data-ow-command="${escapeHtml(command)}" style="${primary ? btnPrimary() : btnGhost()}width:100%;text-align:left;">${escapeHtml(label)}</button>`;
      const toolbeltHtml = workbenchToolbelt().map(item => `<button ${item.tool ? `data-lrc-tool-launch="${escapeHtml(item.tool)}"` : `data-lrc-tab-jump="${escapeHtml(item.tab)}"`} style="border:1px solid #21262d;background:#0a0e13;color:#e6edf3;border-left:3px solid ${item.tone || '#30363d'};border-radius:8px;padding:8px 9px;text-align:left;cursor:pointer;display:grid;gap:3px;min-height:48px;">
        <span style="font-size:10px;color:${item.tone || '#8b949e'};font-weight:900;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(item.group)}</span>
        <span style="font-size:12px;font-weight:800;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.label)}</span>
      </button>`).join('');
      const macroDefs = [
        { id: 'macro-freeze-design', label: 'Freeze design', desc: 'Congela diseño, eleva el run y deja briefing cerrado.', tone: '#58a6ff' },
        { id: 'macro-reserve-all', label: 'Reserve all', desc: 'Reserva todos los reactivos y deja pick-list lista.', tone: '#7ee787' },
        { id: 'macro-generate-plate-pack', label: 'Generate plate pack', desc: 'Compila layout, manifest y plan de material en un paquete.', tone: '#bc8cff' },
        { id: 'macro-prepare-handoff', label: 'Prepare handoff', desc: 'Prepara relevo operativo del run con agenda y riesgos.', tone: '#79c0ff' },
        { id: 'macro-qc-closeout', label: 'QC closeout', desc: 'Genera paquete de cierre QC y posiciona la revisión final.', tone: '#d29922' },
        { id: 'macro-compliance-dossier', label: 'Compliance dossier', desc: 'Compila expediente regulatorio, QA y audit trail.', tone: '#f85149' },
      ];
      const workbenchCommands = [
        { id: 'save', group: 'Run', label: 'Guardar experimento', desc: 'Persistir el estado actual del run.' },
        { id: 'duplicate', group: 'Run', label: 'Duplicar run', desc: 'Clonar el experimento para iterar condiciones.' },
        { id: 'mark-ready', group: 'Run', label: 'Promover a ready', desc: 'Congelar diseño y pasar a ready.' },
        { id: 'start-run', group: 'Run', label: 'Iniciar ejecución', desc: 'Cambiar a estado running y abrir ejecución.' },
        { id: 'reserve-all', group: 'LIMS', label: 'Reservar stock', desc: 'Reservar todos los reactivos del run.' },
        { id: 'release-all', group: 'LIMS', label: 'Liberar stock', desc: 'Desmarcar reservas para reprocesar el plan.' },
        { id: 'seed-calendar', group: 'Schedule', label: 'Sembrar calendario', desc: 'Generar agenda desde el protocolo.' },
        { id: 'create-qc', group: 'QC', label: 'Crear QC base', desc: 'Sembrar criterios de aceptación iniciales.' },
        { id: 'copy-brief', group: 'Reports', label: 'Copiar brief', desc: 'Preparar un resumen operativo del run.' },
        { id: 'copy-run-sheet', group: 'Reports', label: 'Run sheet', desc: 'Emitir hoja de ejecución en Markdown.' },
        { id: 'copy-handoff', group: 'Reports', label: 'Handoff', desc: 'Preparar relevo operativo del run.' },
        { id: 'copy-json', group: 'Reports', label: 'Export JSON', desc: 'Copiar el experimento serializado.' },
        ...macroDefs.map(macro => ({ id: macro.id, group: 'Macro', label: macro.label, desc: macro.desc })),
        { tool: 'ELN Manager', group: 'ELN', label: 'Abrir ELN', desc: 'Entrar al cuaderno electrónico asociado.' },
        { tool: 'Experiment Logger', group: 'ELN', label: 'Experiment Logger', desc: 'Registrar actividad y notas rápidas.' },
        { tool: 'Scientific Copilot', group: 'AI', label: 'Scientific Copilot', desc: 'Pedir soporte científico contextual.' },
        { tool: 'Results Hub', group: 'Data', label: 'Results Hub', desc: 'Importar, revisar QC y decidir.' },
        { tab: 'protocol', group: 'Surface', label: 'Abrir protocolo', desc: 'Editar pasos, checks y equipo.' },
        { tab: 'samples', group: 'Surface', label: 'Abrir muestras', desc: 'Gestionar el manifiesto y wells.' },
        { tab: 'reagents', group: 'Surface', label: 'Abrir stock', desc: 'Revisar lotes, batches y uso.' },
        { tab: 'calendar', group: 'Surface', label: 'Abrir calendario', desc: 'Planificar día, incubaciones y mediciones.' },
        { tab: 'results', group: 'Surface', label: 'Abrir resultados', desc: 'Cerrar QC, desviaciones y conclusión.' },
        { tab: 'biosafety', group: 'Surface', label: 'Abrir bioseguridad', desc: 'Firmas, riesgo y dossier QA.' },
      ];
      const commandFilter = (state.workbenchCommandFilter || '').trim().toLowerCase();
      const filteredCommands = workbenchCommands.filter(command => {
        if (!commandFilter) return true;
        return [command.group, command.label, command.desc].join(' ').toLowerCase().includes(commandFilter);
      });
      const groupTone = { Run: '#58a6ff', LIMS: '#7ee787', Schedule: '#ffa657', QC: '#7ee787', Reports: '#d2a8ff', Macro: '#f0883e', ELN: '#79c0ff', AI: '#58a6ff', Data: '#bc8cff', Surface: '#d29922' };
      const commandCardsHtml = filteredCommands.map(command => {
        const tone = groupTone[command.group] || '#30363d';
        const attr = command.id ? `data-ow-command="${escapeHtml(command.id)}"` : command.tool ? `data-lrc-tool-launch="${escapeHtml(command.tool)}"` : `data-lrc-tab-jump="${escapeHtml(command.tab)}"`;
        return `<button ${attr} style="border:1px solid #21262d;background:#0a0e13;border-radius:10px;padding:10px 11px;display:grid;gap:4px;text-align:left;cursor:pointer;border-left:3px solid ${tone};">
          <span style="font-size:10px;font-weight:900;color:${tone};text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(command.group)}</span>
          <span style="font-size:12px;font-weight:800;color:#f0f6fc;line-height:1.25;">${escapeHtml(command.label)}</span>
          <span style="font-size:11px;color:#8b949e;line-height:1.4;">${escapeHtml(command.desc)}</span>
        </button>`;
      }).join('');
      const stageCards = [
        {
          title: 'Design freeze',
          tone: '#58a6ff',
          items: [
            `${readiness.checks.find(check => check.label === 'Hipótesis definida')?.ok ? 'OK' : 'OPEN'} · hipótesis y métrica`,
            `${(exp.doe.runs || []).length} DOE runs generados`,
            `${Object.keys(exp.plate.wells || {}).length} wells asignados`,
          ],
        },
        {
          title: 'Prep / LIMS',
          tone: '#7ee787',
          items: [
            `${(exp.samples || []).length} muestras trazables`,
            `${readiness.reservedCount}/${readiness.totalReagents} reactivos reservados`,
            `${(exp.protocol_link.equipment_checks || []).length} checks de equipo`,
          ],
        },
        {
          title: 'Execution',
          tone: '#ffa657',
          items: [
            `${(exp.protocol_link.steps || []).filter(step => step.status === 'done').length}/${(exp.protocol_link.steps || []).length} pasos cerrados`,
            `${dayItems.length} items de agenda hoy`,
            `estado actual: ${exp.status || 'planning'}`,
          ],
        },
        {
          title: 'Decision',
          tone: '#d2a8ff',
          items: [
            `${(exp.results.acceptance_criteria || []).length} criterios QC`,
            `${(exp.results.deviations || []).length} desviaciones`,
            `decisión: ${exp.results.decision || 'pending'}`,
          ],
        },
      ].map(stage => `<div style="border:1px solid #21262d;background:#0a0e13;border-radius:10px;padding:10px 11px;display:grid;gap:7px;border-top:3px solid ${stage.tone};">
        <div style="font-size:11px;font-weight:900;color:${stage.tone};text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(stage.title)}</div>
        <div style="display:grid;gap:6px;">${stage.items.map(item => `<div style="font-size:12px;color:#c9d1d9;line-height:1.4;">${escapeHtml(item)}</div>`).join('')}</div>
      </div>`).join('');
      const operationalFeedHtml = [
        { label: 'Readiness', text: `${readiness.score}% · ${readiness.nextAction}` },
        { label: 'Protocol', text: `${(exp.protocol_link.steps || []).length} pasos · ${estimateProtocolMinutes(exp)} min estimados · ${(exp.protocol_link.equipment || []).length} equipos` },
        { label: 'Inventory', text: `${(exp.reagents || []).length} reactivos planificados · ${readiness.reservedCount} reservados` },
        { label: 'Data', text: `${(exp.results.imports || []).length} imports · ${(exp.results.metrics || []).length} métricas · ${(exp.results.acceptance_criteria || []).length} checks QC` },
        { label: 'Compliance', text: `${exp.biosafety.approved_at ? 'firma registrada' : 'firma pendiente'} · ${exp.biosafety.risk_assessment_signed ? 'risk assessment firmado' : 'risk assessment abierto'}` },
        { label: 'Surface', text: `${activeSurface.label} · ${activeSurface.desc}` },
        { label: 'Updated', text: `${dayLabel(exp.metadata.updated_at)} · owner ${exp.control.run_owner || localUser()}` },
      ].map(item => `<div style="display:grid;grid-template-columns:88px minmax(0,1fr);gap:10px;align-items:start;padding:8px 0;border-top:1px solid #161b22;">
        <div style="font-size:10px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(item.label)}</div>
        <div style="font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(item.text)}</div>
      </div>`).join('');
      const cycleValue = (value, order) => {
        const index = order.indexOf(value);
        return order[(index + 1 + order.length) % order.length] || order[0];
      };

      const stepRows = (exp.protocol_link.steps || []).map((step, index) => {
        const status = step.status || 'todo';
        const tone = status === 'done' ? '#7ee787' : status === 'in_progress' ? '#79c0ff' : '#8b949e';
        return [
          `<button data-ow-step-toggle="${index}" style="${statusButtonStyle(tone)}">${escapeHtml(status.replace('_', ' '))}</button>`,
          `<div style="font-weight:700;color:#e6edf3;">${escapeHtml(step.step || `Paso ${index + 1}`)}</div>`,
          escapeHtml(step.instrument || 'manual'),
          escapeHtml(`${parseFloat(step.duration_min) || 0} min`),
        ];
      });
      const equipmentRows = (exp.protocol_link.equipment_checks || []).map((check, index) => {
        const status = check.status || 'pending';
        const tone = status === 'ready' || status === 'ok' ? '#7ee787' : '#d29922';
        return [
          `<button data-ow-equipment-toggle="${index}" style="${statusButtonStyle(tone)}">${escapeHtml(status)}</button>`,
          escapeHtml(check.equipment || 'equipo'),
          escapeHtml(check.check || 'check'),
          escapeHtml(dayLabel(check.due_at)),
        ];
      });
      const sampleRows = (exp.samples || []).map(sample => [
        escapeHtml(sampleDisplayName(sample)),
        escapeHtml(sample.condition || sample.type || 'sample'),
        escapeHtml(sample.well || '—'),
        escapeHtml(sample.location || 'sin ubicación'),
        escapeHtml(sample.status || 'planned'),
      ]);
      const reagentRows = (exp.reagents || []).map((reagent, index) => [
        `<button data-ow-reagent-toggle="${index}" style="${statusButtonStyle(reagent.reserved ? '#7ee787' : '#d29922')}">${reagent.reserved ? 'reservado' : 'pendiente'}</button>`,
        escapeHtml(reagent.name || 'reagente'),
        escapeHtml(`${reagent.qty_needed || 0} ${reagent.unit || ''}`.trim() || '0'),
        escapeHtml(reagent.batch_id || reagent.sku || 'sin lote'),
      ]);
      const lineageRows = (exp.lineage || []).map(item => [
        escapeHtml(item.from || 'origen'),
        escapeHtml(item.to || 'destino'),
        escapeHtml(item.kind || 'link'),
        escapeHtml(dayLabel(item.when)),
        escapeHtml(item.note || '—'),
      ]);
      const agendaRows = dayItems.map(item => [
        escapeHtml(dayLabel(item.when)),
        chip(item.status || 'todo', statusColor(item.status)),
        escapeHtml(item.title || 'tarea'),
        escapeHtml(item.owner || localUser()),
      ]);
      const queueRows = activeRuns.map(run => {
        const score = computeReadiness(run).score;
        const tone = score >= 80 ? '#7ee787' : score >= 50 ? '#d29922' : '#f85149';
        return [
          `<button data-ow-open="${escapeHtml(run.id)}" style="border:0;background:transparent;color:#79c0ff;padding:0;cursor:pointer;font:inherit;text-align:left;">${escapeHtml(run.title)}</button>`,
          chip(run.status || 'planning', statusColor(run.status)),
          escapeHtml(run.control.phase || 'briefing'),
          `<span style="color:${tone};font-weight:800;">${score}%</span>`,
        ];
      });
      const acceptanceRows = (exp.results.acceptance_criteria || []).map(item => {
        const tone = item.status === 'pass' ? '#7ee787' : item.status === 'fail' ? '#f85149' : '#d29922';
        return [
          chip(item.status || 'pending', tone),
          escapeHtml(item.name || 'criterio'),
          escapeHtml(item.threshold || 'sin umbral'),
        ];
      });
      const deviationRows = (exp.results.deviations || []).map(item => [
        chip(item.severity || 'minor', item.severity === 'major' || item.severity === 'critical' ? '#f85149' : '#d29922'),
        escapeHtml(item.kind || 'other'),
        escapeHtml(item.description || 'sin descripción'),
      ]);
      const metricRows = (exp.results.metrics || []).map((item, index) => [
        escapeHtml(item.name || item.metric || `metric_${index + 1}`),
        escapeHtml(item.value != null ? String(item.value) : '—'),
        escapeHtml(item.unit || item.kind || '—'),
      ]);
      const importRows = (exp.results.imports || []).map((item, index) => [
        escapeHtml(item.kind || item.type || `import_${index + 1}`),
        escapeHtml(item.name || item.file || item.path || 'archivo'),
        escapeHtml(dayLabel(item.when || item.imported_at || '')),
      ]);
      const blockersHtml = readiness.blockers.length
        ? `<div style="display:grid;gap:8px;">${readiness.blockers.map(blocker => `<div style="border:1px solid #30363d;border-radius:8px;padding:9px 10px;background:#010409;font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(blocker)}</div>`).join('')}</div>`
        : `<div style="border:1px solid rgba(46,160,67,0.35);border-radius:8px;padding:10px;background:rgba(46,160,67,0.08);font-size:12px;color:#7ee787;line-height:1.45;">Sin bloqueos operativos. El run puede avanzar con la siguiente acción definida.</div>`;
      const nextActionsHtml = (exp.results.next_actions || []).length
        ? `<div style="display:grid;gap:8px;">${exp.results.next_actions.map((item, index) => `<div style="display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;align-items:start;"><div style="font-size:11px;color:#6e7681;">${index + 1}</div><div style="font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(item)}</div></div>`).join('')}</div>`
        : `<div style="font-size:12px;color:#8b949e;line-height:1.5;">Define los siguientes pasos tras resultados, QA o revisión del PI.</div>`;
      const macroButtonsHtml = macroDefs.map(macro => `<button data-ow-command="${escapeHtml(macro.id)}" style="border:1px solid ${macro.tone};background:rgba(255,255,255,0.02);border-radius:10px;padding:10px 11px;text-align:left;display:grid;gap:5px;cursor:pointer;">
        <span style="font-size:10px;font-weight:900;color:${macro.tone};text-transform:uppercase;letter-spacing:0.45px;">Macro</span>
        <span style="font-size:12px;font-weight:800;color:#f0f6fc;line-height:1.25;">${escapeHtml(macro.label)}</span>
        <span style="font-size:11px;color:#8b949e;line-height:1.35;">${escapeHtml(macro.desc)}</span>
      </button>`).join('');
      const consoleActivityHtml = [
        `Superficie activa: ${activeSurface.label}`,
        `Sección operativa: ${activeSection.label}`,
        `Siguiente acción: ${readiness.nextAction}`,
        `Bloqueos: ${readiness.blockers.length || 0}`,
        `Última actualización: ${dayLabel(exp.metadata.updated_at)}`,
        `Agenda hoy: ${dayItems.length}`,
      ].map(item => `<div style="border-top:1px solid #161b22;padding-top:8px;font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(item)}</div>`).join('');
      const consolePreview = state.workbenchConsoleOutput || operationsBriefMarkdown(exp);
      const integratedSurfaceButtons = WORKBENCH_SURFACES.map(surface => moduleButton(surface.label, surface.id, surfaceToneMap[surface.id] || '#30363d')).join('');

      let sectionContent = '';
      switch (state.workbenchSection) {
        case 'protocol':
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Execution checklist', `
                ${denseTable(['Estado', 'Paso', 'Instrumento', 'Duración'], stepRows, 'Añade pasos al protocolo para ejecutar el run desde aquí.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Abrir protocolo', 'protocol', '#d29922')}${toolLaunchButton('Opentrons Control', 'Opentrons Control', '#ffa657')}${toolLaunchButton('Protocol Generator', 'Protocol Generator', '#d29922')}</div>`)}
              ${blockPanel('Equipment / scheduler', `
                ${denseTable(['Estado', 'Equipo', 'Check', 'Due'], equipmentRows, 'No hay checks de instrumentación definidos.')}
                ${rawRow('Inventario equipo', (exp.protocol_link.equipment || []).length ? (exp.protocol_link.equipment || []).map(item => chip(item, '#79c0ff')).join(' ') : '<span style="color:#8b949e;">Sin equipos asignados</span>')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Calendario', 'calendar', '#ffa657')}${moduleButton('Día de lab', 'day', '#58a6ff')}</div>`)}
            </div>
            <div style="margin-top:14px;">
              ${blockPanel('Protocol provenance', `
                ${kvRow('Título protocolo', protocolTitleLabel(exp))}
                ${kvRow('Template', exp.control.template_id || 'blank')}
                ${kvRow('Última actualización', dayLabel(exp.metadata.updated_at))}
                ${kvRow('Tiempo estimado', `${estimateProtocolMinutes(exp)} min`, '#e6edf3')}
                ${kvRow('Reproducibilidad', 'El protocolo debe quedar versionado, ejecutable y con trazabilidad de equipo, lotes y resultados.')}
              `)}
            </div>`;
          break;
        case 'materials':
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Samples manifest', `
                ${denseTable(['Sample', 'Condición', 'Well', 'Ubicación', 'Estado'], sampleRows, 'No hay muestras registradas todavía.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Abrir muestras', 'samples', '#79c0ff')}${moduleButton('Placa', 'plate', '#bc8cff')}</div>`)}
              ${blockPanel('Stock / linked resources', `
                ${denseTable(['Reserva', 'Reagente', 'Necesidad', 'Lote'], reagentRows, 'No hay reactivos asignados al run.')}
                ${kvRow('Stock reservado', `${readiness.reservedCount}/${readiness.totalReagents}`)}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Stock LIMS', 'reagents', '#7ee787')}${toolLaunchButton('Parts Inventory', 'Parts Inventory', '#7ee787')}</div>`)}
            </div>
            <div style="margin-top:14px;">
              ${blockPanel('Traceability chain', `
                ${denseTable(['Desde', 'Hasta', 'Tipo', 'Fecha', 'Nota'], lineageRows, 'No hay enlaces de trazabilidad capturados.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Trazabilidad', 'lineage', '#79c0ff')}${moduleButton('DOE', 'doe', '#bc8cff')}</div>`)}
            </div>`;
          break;
        case 'schedule':
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Agenda del run', `
                ${denseTable(['Cuándo', 'Estado', 'Trabajo', 'Owner'], agendaRows, 'No hay agenda del día ligada a este experimento.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-seed-calendar', 'Sembrar calendario', false)}${moduleButton('Abrir calendario', 'calendar', '#ffa657')}</div>`)}
              ${blockPanel('Run queue del laboratorio', `
                ${denseTable(['Run', 'Estado', 'Fase', 'Readiness'], queueRows, 'No hay otros runs activos en la cola.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Día de lab', 'day', '#58a6ff')}${toolLaunchButton('ELN Manager', 'ELN Manager', '#79c0ff')}</div>`)}
            </div>
            <div style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start;">
              ${blockPanel('Booking / maintenance readiness', `
                ${denseTable(['Equipo', 'Estado', 'Próximo control'], (exp.protocol_link.equipment || []).map(name => {
                  const related = (exp.protocol_link.equipment_checks || []).find(check => (check.equipment || '') === name);
                  return [
                    escapeHtml(name),
                    chip(related && (related.status || 'pending') || 'sin check', related && (related.status === 'ready' || related.status === 'ok') ? '#7ee787' : '#d29922'),
                    escapeHtml(dayLabel(related && related.due_at || '')),
                  ];
                }), 'No hay equipos con booking o control definidos.')}
              `)}
              ${blockPanel('Workload', `
                ${kvRow('Agenda hoy', String(dayItems.length), '#e6edf3')}
                ${kvRow('Incubaciones / medir', String(dayItems.filter(item => item.status === 'incubando' || item.status === 'medir').length), '#e6edf3')}
                ${kvRow('Runs activos', String(activeRuns.length), '#e6edf3')}
                ${kvRow('Capacidad', 'Diseñado para colas, equipos compartidos y handoff entre turnos.')}
              `)}
            </div>`;
          break;
        case 'data':
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Acceptance / QC', `
                ${denseTable(['Estado', 'Criterio', 'Umbral'], acceptanceRows, 'No hay criterios de aceptación cargados.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-create-qc', 'Crear QC base', false)}${moduleButton('Abrir resultados', 'results', '#7ee787')}</div>`)}
              ${blockPanel('Result imports & metrics', `
                ${denseTable(['Tipo', 'Archivo / fuente', 'Fecha'], importRows, 'No hay imports ligados a este experimento.')}
                <div style="height:8px;"></div>
                ${denseTable(['Métrica', 'Valor', 'Unidad'], metricRows, 'No hay métricas cargadas todavía.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${toolLaunchButton('Results Hub', 'Results Hub', '#7ee787')}${toolLaunchButton('Scientific Copilot', 'Scientific Copilot', '#58a6ff')}</div>`)}
            </div>
            <div style="margin-top:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Observations / conclusion', `
                ${kvRow('Observaciones', exp.results.observations || 'Sin observaciones aún.')}
                ${kvRow('Conclusión', exp.results.conclusion || 'Pendiente de concluir el run.')}
                ${kvRow('Decisión', exp.results.decision || 'pending', '#e6edf3')}
              `)}
              ${blockPanel('Deviations', `
                ${denseTable(['Severidad', 'Tipo', 'Descripción'], deviationRows, 'No hay desviaciones registradas.')}
              `)}
            </div>`;
          break;
        case 'compliance':
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Biosecurity / QA dossier', `
                ${kvRow('BSL', exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL', '#e6edf3')}
                ${kvRow('Dual-use review', exp.biosafety.dual_use_check ? 'sí' : 'no')}
                ${kvRow('Risk assessment', exp.biosafety.risk_assessment_signed ? 'firmado' : 'pendiente')}
                ${kvRow('PPE', (exp.biosafety.ppe || []).join(', ') || 'pendiente')}
                ${kvRow('Aprobador', exp.biosafety.approver || 'pendiente')}
                ${kvRow('Firma', dayLabel(exp.biosafety.approved_at))}
                ${kvRow('Audit hash', exp.biosafety.audit_hash || 'pendiente')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Checklist', 'biosafety', '#f85149')}${toolLaunchButton('Biosecurity Scanner', 'Biosecurity Scanner', '#f85149')}${toolLaunchButton('BSL Classifier', 'BSL Classifier', '#f85149')}</div>`)}
              ${blockPanel('Reporting / reproducibility', `
                ${kvRow('Protocol versioning', 'El run debe poder reconstruirse con protocolo, lotes, agenda, resultados y firma.')}
                ${kvRow('Notebook linkage', 'Mantén cuaderno, protocolo y datos instrumentales dentro del mismo flujo operativo.')}
                ${kvRow('Handoff', 'Genera paquetes de relevo, revisión PI y QA sin salir del workbench.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-copy-handoff', 'Handoff día', false)}${quickButton('ow-copy-json', 'JSON', false)}${quickButton('ow-copy-brief-2', 'Brief', false)}${toolLaunchButton('ELN Manager', 'ELN Manager', '#79c0ff')}</div>`)}
            </div>`;
          break;
        case 'command':
        default:
          sectionContent = `
            <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Operational inbox', `
                ${blockersHtml}
                <div style="height:4px;"></div>
                ${denseTable(['Estado', 'Control', 'Detalle'], readiness.checks.map(check => [
                  chip(check.ok ? 'ok' : 'open', check.ok ? '#7ee787' : '#d29922'),
                  escapeHtml(check.label),
                  escapeHtml(check.ok ? 'Validado para avanzar.' : check.detail),
                ]), 'No hay gates definidos.')}
              `)}
              ${blockPanel('Run dossier', `
                ${kvRow('Foco de hoy', exp.control.today_focus || readiness.nextAction, '#e6edf3')}
                ${kvRow('Proyecto', exp.metadata.project_code || 'sin proyecto')}
                ${kvRow('Organismo', exp.metadata.organism || 'sin organismo')}
                ${kvRow('Chasis', exp.metadata.chassis || 'sin chasis')}
                ${kvRow('Programado', dayLabel(exp.metadata.scheduled_for))}
                ${kvRow('Owner', exp.control.run_owner || localUser())}
                ${kvRow('Decisión', exp.results.decision || 'pending')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('DOE', 'doe', '#bc8cff')}${moduleButton('Hipótesis', 'hypothesis', '#79c0ff')}${moduleButton('Placa', 'plate', '#bc8cff')}</div>`)}
            </div>
            <div style="margin-top:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
              ${blockPanel('Agenda de hoy', `
                ${denseTable(['Cuándo', 'Estado', 'Trabajo', 'Owner'], agendaRows, 'No hay trabajo del día programado para este experimento.')}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Día de lab', 'day', '#58a6ff')}${quickButton('ow-seed-calendar', 'Sembrar calendario', false)}</div>`)}
              ${blockPanel('Siguientes acciones', `
                ${nextActionsHtml}
              `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-copy-brief', 'Copiar brief', false)}${quickButton('ow-copy-run-sheet', 'Run sheet', false)}</div>`)}
            </div>`;
          break;
      }

      body.innerHTML = `
        <div id="ow-shell" style="display:grid;grid-template-columns:${layout.railWidth}px 8px minmax(0,1fr) 8px ${layout.inspectorWidth}px;min-height:860px;border:1px solid #21262d;border-radius:12px;overflow:hidden;background:#0d1117;max-width:none;">
          <aside style="display:grid;grid-template-rows:auto auto 1fr auto;background:#0a0e13;border-right:1px solid #21262d;min-width:0;">
            <div style="padding:14px 14px 12px;border-bottom:1px solid #21262d;display:grid;gap:6px;">
              <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Lab Run Center</div>
              <div style="font-size:16px;font-weight:900;color:#f0f6fc;line-height:1.25;word-break:break-word;">${escapeHtml(exp.title)}</div>
              <div style="font-size:11px;color:#8b949e;line-height:1.45;">${escapeHtml(exp.metadata.project_code || 'sin proyecto')} · ${escapeHtml(exp.metadata.organism || 'sin organismo')} · ${escapeHtml(exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL')}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">${chip(exp.control.priority || 'P2', '#79c0ff')}${chip(exp.status || 'planning', statusColor(exp.status))}${chip(`${readiness.score}% readiness`, scoreTone)}</div>
            </div>
            <div style="padding:12px 14px;border-bottom:1px solid #21262d;display:grid;gap:8px;">
              ${quickButton('ow-exit-workbench', 'Volver a SynBio Studio', false)}
              ${actionCommandButton('macro-freeze-design', 'Freeze design', true)}
              ${actionCommandButton('start-run', 'Iniciar run', true)}
              ${actionCommandButton('macro-reserve-all', 'Reserve all', false)}
              ${quickButton('ow-copy-run-sheet', 'Copiar run sheet', false)}
            </div>
            <div style="padding:10px;display:grid;gap:8px;align-content:start;overflow:auto;">
              ${sectionDefs.map(railButton).join('')}
            </div>
            <div style="padding:12px 14px;border-top:1px solid #21262d;display:grid;gap:8px;">
              <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Connected systems</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                ${toolLaunchButton('ELN', 'ELN Manager', '#79c0ff')}
                ${toolLaunchButton('Inventory', 'Parts Inventory', '#7ee787')}
                ${toolLaunchButton('Protocols', 'Protocol Generator', '#d29922')}
                ${toolLaunchButton('Results', 'Results Hub', '#7ee787')}
              </div>
            </div>
          </aside>

          <div data-ow-resize="rail" style="cursor:col-resize;background:linear-gradient(180deg,#05080c,#101721);border-right:1px solid #1a2330;border-left:1px solid #05080c;"></div>

          <main id="ow-main-grid" style="display:grid;grid-template-rows:auto minmax(0,1fr) 8px ${layout.consoleHeight}px;min-width:0;background:#0d1117;">
            <div style="padding:16px 18px;border-bottom:1px solid #21262d;display:grid;gap:12px;min-width:0;">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;">
                <div style="min-width:0;display:grid;gap:5px;">
                  <div style="font-size:18px;font-weight:900;color:#f0f6fc;line-height:1.25;">${escapeHtml(activeSection.label)}</div>
                  <div style="font-size:12px;color:#8b949e;line-height:1.45;max-width:920px;">${escapeHtml(activeSection.desc)}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">${chip(exp.control.phase || 'briefing', '#58a6ff')}${chip(exp.results.decision || 'pending', '#7ee787')}${chip(activeSurface.label, surfaceToneMap[activeSurfaceId] || '#30363d')}${chip(dayItems.length ? `${dayItems.length} tareas hoy` : 'sin agenda', dayItems.length ? '#79c0ff' : '#8b949e')}</div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;">
                ${compactStat('Readiness', `${readiness.score}%`, scoreTone)}
                ${compactStat('Bloqueos', readiness.blockers.length, readiness.blockers.length ? '#f85149' : '#7ee787')}
                ${compactStat('Pasos', (exp.protocol_link.steps || []).length, '#79c0ff')}
                ${compactStat('Muestras', (exp.samples || []).length, '#79c0ff')}
                ${compactStat('Stock', `${readiness.reservedCount}/${readiness.totalReagents}`, readiness.reservedCount === readiness.totalReagents ? '#7ee787' : '#d29922')}
                ${compactStat('Agenda', dayItems.length, '#bc8cff')}
              </div>
              <div style="border:1px solid #21262d;border-radius:10px;background:#010409;padding:10px;display:grid;gap:9px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;font-weight:900;">Workbench toolbelt · ${workbenchToolbelt().length} herramientas</div>
                  <div style="font-size:11px;color:#6e7681;">ELN · LIMS · SOP · instrumentos · QC · compliance · datos</div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(6,minmax(128px,1fr));gap:8px;">${toolbeltHtml}</div>
              </div>
              <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,0.85fr);gap:12px;align-items:start;">
                ${blockPanel('Command center', `
                  <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;">
                    <input id="ow-command-filter" type="text" value="${escapeHtml(state.workbenchCommandFilter)}" placeholder="Filtra comandos: macro, qc, stock, protocolo, handoff, ELN..." style="${ip()}">
                    <div style="font-size:11px;color:#6e7681;white-space:nowrap;">${filteredCommands.length}/${workbenchCommands.length} comandos</div>
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">${commandCardsHtml || '<div style="font-size:12px;color:#8b949e;">No hay comandos para el filtro actual.</div>'}</div>
                `)}
                <div style="display:grid;gap:12px;align-items:start;">
                  ${blockPanel('Execution board', `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">${stageCards}</div>`)}
                  ${blockPanel('Operational feed', `<div style="display:grid;">${operationalFeedHtml}</div>`)}
                </div>
              </div>
            </div>
            <div style="padding:18px;overflow:hidden;min-width:0;min-height:0;">
              <div style="display:grid;grid-template-columns:minmax(0,1.08fr) minmax(360px,0.92fr);gap:14px;height:100%;min-height:0;align-items:start;">
                <div style="overflow:auto;min-width:0;min-height:0;padding-right:4px;">${sectionContent}</div>
                <section style="border:1px solid #21262d;border-radius:12px;background:#0b0f14;display:grid;grid-template-rows:auto 1fr;min-height:0;overflow:hidden;">
                  <div style="padding:12px 14px;border-bottom:1px solid #21262d;background:#0f141b;display:grid;gap:6px;">
                    <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Integrated lab surface</div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                      <div style="font-size:16px;font-weight:900;color:#f0f6fc;line-height:1.25;">${escapeHtml(activeSurface.label)}</div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">${chip(activeSection.label, '#8b949e')}${chip(activeSurface.label, surfaceToneMap[activeSurfaceId] || '#30363d')}</div>
                    </div>
                    <div style="font-size:12px;color:#8b949e;line-height:1.45;">${escapeHtml(activeSurface.desc)}</div>
                  </div>
                  <div id="ow-surface-host" style="overflow:auto;min-height:0;background:#05080c;"></div>
                </section>
              </div>
            </div>
            <div data-ow-resize="console" style="cursor:row-resize;background:linear-gradient(90deg,#05080c,#101721);border-top:1px solid #1a2330;border-bottom:1px solid #05080c;"></div>
            <div id="ow-console" style="display:grid;grid-template-columns:minmax(280px,0.95fr) minmax(320px,1.15fr) minmax(260px,0.9fr);min-height:0;background:#06090f;">
              <section style="border-right:1px solid #21262d;padding:12px;display:grid;gap:10px;align-content:start;overflow:auto;min-height:0;">
                <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Macros de laboratorio</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">${macroButtonsHtml}</div>
              </section>
              <section style="border-right:1px solid #21262d;padding:12px;display:grid;grid-template-rows:auto 1fr;gap:10px;min-height:0;overflow:hidden;">
                <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Consola operativa</div>
                <pre style="margin:0;min-height:0;overflow:auto;background:#010409;border:1px solid #21262d;border-radius:10px;padding:12px;color:#c9d1d9;font-size:12px;line-height:1.5;white-space:pre-wrap;">${escapeHtml(consolePreview)}</pre>
              </section>
              <section style="padding:12px;display:grid;grid-template-rows:auto auto 1fr;gap:10px;min-height:0;overflow:auto;">
                <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Pulso del run</div>
                <div style="display:grid;gap:8px;">${consoleActivityHtml}</div>
                <div style="display:grid;gap:8px;align-content:start;">
                  <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Siguientes acciones</div>
                  ${nextActionsHtml}
                </div>
              </section>
            </div>
          </main>

          <div data-ow-resize="inspector" style="cursor:col-resize;background:linear-gradient(180deg,#05080c,#101721);border-right:1px solid #05080c;border-left:1px solid #1a2330;"></div>

          <aside style="display:grid;grid-template-rows:auto auto 1fr auto;background:#0a0e13;border-left:1px solid #21262d;min-width:0;">
            <div style="padding:14px;border-bottom:1px solid #21262d;display:grid;gap:10px;">
              <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Run dossier</div>
              ${kvRow('Owner', exp.control.run_owner || localUser())}
              ${kvRow('Programado', dayLabel(exp.metadata.scheduled_for))}
              ${kvRow('Template', exp.control.template_id || 'blank')}
              ${kvRow('Protocolo', protocolTitleLabel(exp))}
              ${rawRow('Herramientas', `${chip('ELN', '#79c0ff')} ${chip('LIMS', '#7ee787')} ${chip('SOP', '#d29922')}`)}
            </div>
            <div style="padding:14px;border-bottom:1px solid #21262d;display:grid;gap:10px;">
              <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Operational inbox</div>
              <div style="font-size:12px;color:#c9d1d9;line-height:1.5;">${escapeHtml(readiness.nextAction)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">${readiness.blockers.length ? readiness.blockers.slice(0, 3).map(item => chip(item.length > 22 ? item.slice(0, 22) + '…' : item, '#d29922')).join('') : chip('sin bloqueos', '#7ee787')}</div>
            </div>
            <div style="padding:14px;display:grid;gap:14px;overflow:auto;align-content:start;">
              ${blockPanel('Run queue', `${denseTable(['Run', 'Estado', 'Fase', 'Readiness'], queueRows, 'No hay runs activos.')}`)}
              ${blockPanel('Paneles internos del workspace', `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">${integratedSurfaceButtons}</div>
              `)}
            </div>
            <div style="padding:14px;border-top:1px solid #21262d;display:grid;gap:8px;">
              <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Reporting</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                ${quickButton('ow-copy-brief', 'Brief', false)}
                ${quickButton('ow-copy-handoff', 'Handoff', false)}
                ${quickButton('ow-copy-json', 'JSON', false)}
                ${toolLaunchButton('Scientific Copilot', 'Scientific Copilot', '#58a6ff')}
              </div>
            </div>
          </aside>
        </div>
      `;

      const rerenderWorkbench = () => {
        renderOperationsWorkbench(body, exp);
        renderChrome(exp);
        if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      };
      const bindIfPresent = (selector, handler) => {
        const node = body.querySelector(selector);
        if (node) node.addEventListener('click', handler);
      };
      const commitAndRerender = async (message, kind) => {
        await persistExperiment(exp);
        if (message) toast(message, kind || 'success');
        rerenderWorkbench();
      };

      bindTabAndToolLaunchers(body, exp);
      renderWorkbenchSurface(activeSurfaceId, body.querySelector('#ow-surface-host'), exp);
      bindWorkbenchLayoutDividers(body);
      $$('[data-ow-open]', body).forEach(btn => btn.addEventListener('click', () => openCenter(btn.dataset.owOpen)));
      $$('[data-ow-section]', body).forEach(btn => btn.addEventListener('click', () => {
        state.workbenchSection = btn.dataset.owSection;
        renderOperationsWorkbench(body, exp);
      }));
      body.querySelector('#ow-command-filter')?.addEventListener('input', event => {
        state.workbenchCommandFilter = event.target.value || '';
        renderOperationsWorkbench(body, exp);
      });
      const ensurePlateModel = () => {
        exp.plate = exp.plate || { format: 96, wells: {} };
        exp.plate.format = exp.plate.format || 96;
        exp.plate.wells = exp.plate.wells || {};
        return exp.plate;
      };
      const findNextWell = () => {
        const plate = ensurePlateModel();
        return wellIds.find(well => !plate.wells[well] && !(exp.samples || []).some(sample => sample.well === well)) || '';
      };
      const readLabOpsInput = () => ({
        barcode: (body.querySelector('#ow-barcode-input')?.value || '').trim(),
        location: (body.querySelector('#ow-location-input')?.value || '').trim(),
        quantity: Math.max(0, parseFloat(body.querySelector('#ow-quantity-input')?.value || '1') || 1),
      });
      const commitLabOps = async (surface, title, content, message) => {
        state.workbenchSurface = resolveWorkbenchSurface(surface);
        syncWorkbenchSection(surface);
        setWorkbenchConsoleOutput(title, content);
        await persistExperiment(exp);
        if (message) toast(message, 'success');
        rerenderWorkbench();
      };
      bindIfPresent('#ow-scan-sample', async () => {
        const input = readLabOpsInput();
        if (!input.barcode) { toast('Escanea o escribe un barcode de muestra', 'warning'); return; }
        const plate = ensurePlateModel();
        const well = findNextWell();
        exp.samples = exp.samples || [];
        const sample = {
          id: uuid(),
          sample_id: input.barcode,
          barcode: input.barcode,
          condition: 'intake',
          status: 'ready',
          location: input.location || (well ? `Plate A · ${well}` : 'Bench intake'),
          well,
          created_at: nowIso(),
        };
        exp.samples.unshift(sample);
        if (well) plate.wells[well] = { sample: input.barcode, condition: 'intake', status: 'assigned', source: 'barcode-intake' };
        exp.lineage = exp.lineage || [];
        exp.lineage.unshift({ from: input.barcode, to: well ? `plate:${well}` : sample.location, kind: 'barcode-intake', when: nowIso(), note: 'Sample registered from LabOps console' });
        prependNextAction(exp, `Verificar muestra ${input.barcode}${well ? ` en ${well}` : ''}.`);
        await commitLabOps('samples', 'Barcode intake', JSON.stringify(sample, null, 2), 'Muestra registrada');
      });
      bindIfPresent('#ow-scan-reagent', async () => {
        const input = readLabOpsInput();
        if (!input.barcode) { toast('Escanea o escribe un lote/reactivo', 'warning'); return; }
        exp.reagents = exp.reagents || [];
        const reagent = {
          id: uuid(),
          name: input.barcode,
          sku: input.barcode,
          batch_id: input.barcode,
          qty_needed: input.quantity,
          unit: 'unit',
          location: input.location || 'stockroom intake',
          reserved: false,
          created_at: nowIso(),
        };
        exp.reagents.unshift(reagent);
        prependNextAction(exp, `Confirmar disponibilidad y cantidad del lote ${input.barcode}.`);
        await commitLabOps('reagents', 'Inventory intake', JSON.stringify(reagent, null, 2), 'Lote registrado');
      });
      bindIfPresent('#ow-labops-autoplate', async () => {
        const plate = ensurePlateModel();
        let assigned = 0;
        (exp.samples || []).forEach(sample => {
          if (!sample.well) sample.well = findNextWell();
          if (sample.well && !plate.wells[sample.well]) {
            plate.wells[sample.well] = { sample: sampleDisplayName(sample), condition: sample.condition || 'sample', status: 'assigned', source: 'autoplate' };
            assigned += 1;
          }
        });
        if (!assigned) { toast('No hay muestras pendientes para asignar a placa', 'warning'); return; }
        prependNextAction(exp, 'Revisar mapa de placa auto-asignado antes de ejecutar.' );
        await commitLabOps('plate', '96-well auto assignment', platePackMarkdown(exp), `${assigned} wells asignados`);
      });
      bindIfPresent('#ow-labops-picklist', async () => {
        if (!(exp.reagents || []).length) { toast('Registra reactivos o lotes antes de cerrar picklist', 'warning'); return; }
        (exp.reagents || []).forEach(reagent => { reagent.reserved = true; });
        prependNextAction(exp, 'Confirmar picklist físico antes de iniciar ejecución.' );
        const picklist = (exp.reagents || []).map(item => `- ${item.name || item.sku}: ${item.qty_needed || 0} ${item.unit || ''} · ${item.batch_id || 'sin lote'} · ${item.location || 'sin ubicación'}`).join('\n');
        await commitLabOps('reagents', 'Picklist cerrada', picklist, 'Picklist cerrada');
      });
      bindIfPresent('#ow-labops-preflight', async () => {
        exp.protocol_link = exp.protocol_link || { equipment: [], equipment_checks: [], steps: [] };
        exp.protocol_link.equipment = exp.protocol_link.equipment && exp.protocol_link.equipment.length ? exp.protocol_link.equipment : ['Manual bench', 'Data capture station'];
        exp.protocol_link.equipment_checks = exp.protocol_link.equipment_checks || [];
        exp.protocol_link.equipment.forEach(name => {
          let check = exp.protocol_link.equipment_checks.find(item => item.equipment === name);
          if (!check) {
            check = { equipment: name, check: 'preflight', status: 'pending', due_at: nowIso() };
            exp.protocol_link.equipment_checks.push(check);
          }
          check.status = 'ready';
          check.checked_at = nowIso();
          check.owner = localUser();
        });
        prependNextAction(exp, 'Mantener evidencia de calibración/preflight antes del run.' );
        await commitLabOps('protocol', 'Instrument preflight', JSON.stringify(exp.protocol_link.equipment_checks, null, 2), 'Preflight completado');
      });
      $$('[data-ow-preflight-one]', body).forEach(btn => btn.addEventListener('click', async () => {
        const name = btn.dataset.owPreflightOne;
        exp.protocol_link = exp.protocol_link || { equipment: [], equipment_checks: [], steps: [] };
        exp.protocol_link.equipment = exp.protocol_link.equipment || [];
        if (!exp.protocol_link.equipment.includes(name)) exp.protocol_link.equipment.push(name);
        exp.protocol_link.equipment_checks = exp.protocol_link.equipment_checks || [];
        let check = exp.protocol_link.equipment_checks.find(item => item.equipment === name);
        if (!check) {
          check = { equipment: name, check: 'preflight', status: 'pending', due_at: nowIso() };
          exp.protocol_link.equipment_checks.push(check);
        }
        check.status = 'ready';
        check.checked_at = nowIso();
        check.owner = localUser();
        await commitLabOps('protocol', 'Instrument preflight', `${name}: ready`, `${name} listo`);
      }));
      bindIfPresent('#ow-labops-capture-data', async () => {
        exp.results.imports = exp.results.imports || [];
        const slotName = `instrument-data-${new Date().toISOString().slice(0, 10)}.csv`;
        exp.results.imports.unshift({ kind: 'instrument-slot', name: slotName, status: 'awaiting-file', imported_at: nowIso(), source: 'LabOps console' });
        prependNextAction(exp, 'Adjuntar CSV/FCS real al slot de datos creado.' );
        await commitLabOps('results', 'Data capture slot', slotName, 'Slot de datos creado');
      });
      bindIfPresent('#ow-labops-qc', async () => {
        const added = ensureQcCriteria(exp);
        prependNextAction(exp, 'Cerrar criterios QC con evidencia de datos.' );
        await commitLabOps('results', 'QC gates', JSON.stringify(exp.results.acceptance_criteria, null, 2), added ? `${added} criterios QC creados` : 'QC ya estaba creado');
      });
      bindIfPresent('#ow-labops-deviation', async () => {
        exp.results.deviations = exp.results.deviations || [];
        exp.results.deviations.unshift({ severity: 'minor', kind: 'manual-review', description: 'Desviación pendiente de clasificar desde LabOps console', created_at: nowIso(), owner: localUser() });
        exp.results.decision = exp.results.decision === 'pending' ? 'review-required' : exp.results.decision;
        prependNextAction(exp, 'Clasificar desviación y cerrar CAPA si aplica.' );
        await commitLabOps('results', 'Deviation log', JSON.stringify(exp.results.deviations[0], null, 2), 'Desviación registrada');
      });
      bindIfPresent('#ow-labops-sign', async () => {
        exp.biosafety.risk_assessment_signed = true;
        exp.biosafety.approver = exp.biosafety.approver || localUser();
        exp.biosafety.approved_at = exp.biosafety.approved_at || nowIso();
        exp.biosafety.audit_hash = buildAuditHash(exp);
        prependNextAction(exp, 'Archivar evidencia QA y audit hash con el paquete del run.' );
        await commitLabOps('biosafety', 'QA signature', complianceDossierMarkdown(exp), 'Firma QA aplicada');
      });
      bindIfPresent('#ow-labops-ebr', async () => {
        exp.control.batch_record_id = exp.control.batch_record_id || `eBR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(exp.id || '').slice(-4)}`;
        exp.lineage = exp.lineage || [];
        exp.lineage.unshift({ from: exp.id, to: exp.control.batch_record_id, kind: 'electronic-batch-record', when: nowIso(), note: 'eBR opened from LabOps console' });
        prependNextAction(exp, `Mantener eBR ${exp.control.batch_record_id} sincronizado con protocolo, stock y resultados.` );
        await commitLabOps('lineage', 'Electronic batch record', exp.control.batch_record_id, 'eBR creado');
      });
      $$('[data-ow-well]', body).forEach(btn => btn.addEventListener('click', () => openWorkbenchSurface('plate', exp.id)));
      $$('[data-ow-command]', body).forEach(btn => btn.addEventListener('click', async () => {
        const action = btn.dataset.owCommand;
        if (action === 'save') {
          const res = await persistExperiment(exp);
          if (res && res.ok !== false) toast('Experimento guardado', 'success');
          rerenderWorkbench();
          return;
        }
        if (action === 'duplicate') {
          const cloned = cloneExperiment(exp);
          await persistExperiment(cloned);
          if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
          openCenter(cloned.id);
          toast('Experimento duplicado', 'success');
          return;
        }
        if (action === 'mark-ready' || action === 'macro-freeze-design') {
          exp.status = 'ready';
          exp.control.phase = 'design-freeze';
          prependNextAction(exp, 'Validar design freeze con PI y liberar preparación de bancada.');
          state.workbenchSurface = 'overview';
          setWorkbenchConsoleOutput('Freeze design', operationsBriefMarkdown(exp));
          await commitAndRerender(action === 'macro-freeze-design' ? 'Freeze design completado' : 'Run promovido a ready');
          return;
        }
        if (action === 'start-run') {
          exp.status = 'running';
          exp.control.phase = 'execution';
          prependNextAction(exp, 'Ejecutar protocolo, registrar desviaciones y capturar datos primarios.');
          await commitAndRerender('Run iniciado');
          return;
        }
        if (action === 'reserve-all' || action === 'macro-reserve-all') {
          (exp.reagents || []).forEach(reagent => { reagent.reserved = true; });
          state.workbenchSurface = 'reagents';
          prependNextAction(exp, 'Confirmar pick-list y disponibilidad física del stock reservado.');
          setWorkbenchConsoleOutput('Reserve all', operationsBriefMarkdown(exp));
          await commitAndRerender(action === 'macro-reserve-all' ? 'Reserve all completado' : 'Stock reservado');
          return;
        }
        if (action === 'release-all') {
          (exp.reagents || []).forEach(reagent => { reagent.reserved = false; });
          await commitAndRerender('Reservas liberadas', 'warning');
          return;
        }
        if (action === 'seed-calendar') {
          const created = seedCalendarFromProtocol(exp);
          if (created) {
            prependNextAction(exp, 'Revisar agenda sembrada y confirmar ventanas de equipo.');
            await persistExperiment(exp);
          }
          toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar calendario', created ? 'success' : 'warning');
          rerenderWorkbench();
          return;
        }
        if (action === 'create-qc') {
          ensureQcCriteria(exp);
          state.workbenchSurface = 'results';
          syncWorkbenchSection('results');
          prependNextAction(exp, 'Completar criterios QC y revisar desviaciones antes de cerrar.');
          await persistExperiment(exp);
          rerenderWorkbench();
          return;
        }
        if (action === 'copy-brief') {
          const brief = operationsBriefMarkdown(exp);
          setWorkbenchConsoleOutput('Brief operativo', brief);
          await copyText(brief, 'Brief operativo copiado');
          rerenderWorkbench();
          return;
        }
        if (action === 'copy-run-sheet') {
          const runSheet = runSheetMarkdown(exp);
          setWorkbenchConsoleOutput('Run sheet', runSheet);
          await copyText(runSheet, 'Run sheet copiado en Markdown');
          rerenderWorkbench();
          return;
        }
        if (action === 'copy-handoff' || action === 'macro-prepare-handoff') {
          const handoff = experimentHandoffMarkdown(exp);
          state.workbenchSurface = 'day';
          syncWorkbenchSection('day');
          prependNextAction(exp, 'Entregar handoff al siguiente turno y confirmar pendientes críticos.');
          setWorkbenchConsoleOutput('Prepare handoff', handoff);
          await persistExperiment(exp);
          await copyText(handoff, action === 'macro-prepare-handoff' ? 'Handoff operativo preparado' : 'Handoff operativo copiado');
          rerenderWorkbench();
          return;
        }
        if (action === 'copy-json') {
          const payload = JSON.stringify(exp, null, 2);
          setWorkbenchConsoleOutput('Export JSON', payload);
          await copyText(payload, 'Experimento copiado como JSON');
          rerenderWorkbench();
          return;
        }
        if (action === 'macro-generate-plate-pack') {
          const platePack = platePackMarkdown(exp);
          state.workbenchSurface = 'plate';
          syncWorkbenchSection('plate');
          prependNextAction(exp, 'Revisar plate pack y confirmar layout con laboratorio.');
          setWorkbenchConsoleOutput('Generate plate pack', platePack);
          await persistExperiment(exp);
          await copyText(platePack, 'Plate pack copiado');
          rerenderWorkbench();
          return;
        }
        if (action === 'macro-qc-closeout') {
          ensureQcCriteria(exp);
          const hasEvidence = Boolean((exp.results.metrics || []).length || (exp.results.imports || []).length);
          const hasBlockingDeviation = (exp.results.deviations || []).some(item => ['major', 'critical'].includes(item.severity));
          const unresolvedCriteria = (exp.results.acceptance_criteria || []).some(item => !['pass', 'fail'].includes(item.status));
          exp.control.phase = 'review';
          exp.results.decision = hasEvidence && !hasBlockingDeviation && !unresolvedCriteria ? (exp.results.decision === 'pending' ? 'accepted' : exp.results.decision) : (hasBlockingDeviation ? 'hold' : 'review-required');
          if (exp.results.decision === 'accepted') exp.status = 'done';
          if (!exp.results.conclusion) {
            exp.results.conclusion = exp.results.decision === 'accepted'
              ? 'QC closeout preparado sin desviaciones críticas.'
              : 'QC closeout preparado; requiere revisión final.';
          }
          state.workbenchSurface = 'results';
          syncWorkbenchSection('results');
          prependNextAction(exp, exp.results.decision === 'accepted' ? 'Emitir informe final del run.' : 'Completar revisión PI/QA del paquete QC.');
          const qcSummary = qcCloseoutMarkdown(exp);
          setWorkbenchConsoleOutput('QC closeout', qcSummary);
          await persistExperiment(exp);
          await copyText(qcSummary, 'QC closeout copiado');
          rerenderWorkbench();
          return;
        }
        if (action === 'macro-compliance-dossier') {
          if (!exp.biosafety.audit_hash) exp.biosafety.audit_hash = buildAuditHash(exp);
          if (!exp.biosafety.approved_at && exp.biosafety.approver && exp.biosafety.risk_assessment_signed) {
            exp.biosafety.approved_at = nowIso();
          }
          state.workbenchSurface = 'biosafety';
          syncWorkbenchSection('biosafety');
          prependNextAction(exp, 'Archivar dossier de compliance con ELN, run sheet y resultados.');
          const dossier = complianceDossierMarkdown(exp);
          setWorkbenchConsoleOutput('Compliance dossier', dossier);
          await persistExperiment(exp);
          await copyText(dossier, 'Compliance dossier copiado');
          rerenderWorkbench();
        }
      }));
      $$('[data-ow-step-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
        const index = parseInt(btn.dataset.owStepToggle, 10);
        const step = exp.protocol_link.steps[index];
        if (!step) return;
        step.status = cycleValue(step.status || 'todo', ['todo', 'in_progress', 'done']);
        await persistExperiment(exp);
        rerenderWorkbench();
      }));
      $$('[data-ow-equipment-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
        const index = parseInt(btn.dataset.owEquipmentToggle, 10);
        const check = exp.protocol_link.equipment_checks[index];
        if (!check) return;
        check.status = cycleValue(check.status || 'pending', ['pending', 'ready']);
        await persistExperiment(exp);
        rerenderWorkbench();
      }));
      $$('[data-ow-reagent-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
        const index = parseInt(btn.dataset.owReagentToggle, 10);
        const reagent = exp.reagents[index];
        if (!reagent) return;
        reagent.reserved = !reagent.reserved;
        await persistExperiment(exp);
        rerenderWorkbench();
      }));

      bindIfPresent('#ow-seed-calendar', async () => {
        const created = seedCalendarFromProtocol(exp);
        if (created) await persistExperiment(exp);
        toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar calendario', created ? 'success' : 'warning');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-copy-brief', async () => {
        const brief = operationsBriefMarkdown(exp);
        setWorkbenchConsoleOutput('Brief operativo', brief);
        await copyText(brief, 'Brief operativo copiado');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-copy-brief-2', async () => {
        const brief = operationsBriefMarkdown(exp);
        setWorkbenchConsoleOutput('Brief operativo', brief);
        await copyText(brief, 'Brief operativo copiado');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-copy-run-sheet', async () => {
        const runSheet = runSheetMarkdown(exp);
        setWorkbenchConsoleOutput('Run sheet', runSheet);
        await copyText(runSheet, 'Run sheet copiado en Markdown');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-copy-handoff', async () => {
        const handoff = experimentHandoffMarkdown(exp);
        setWorkbenchConsoleOutput('Prepare handoff', handoff);
        await copyText(handoff, 'Handoff operativo copiado');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-copy-json', async () => {
        const payload = JSON.stringify(exp, null, 2);
        setWorkbenchConsoleOutput('Export JSON', payload);
        await copyText(payload, 'Experimento copiado como JSON');
        rerenderWorkbench();
      });
      bindIfPresent('#ow-exit-workbench', closeCenter);
      bindIfPresent('#ow-create-qc', async () => {
        ensureQcCriteria(exp);
        state.workbenchSurface = 'results';
        syncWorkbenchSection('results');
        await persistExperiment(exp);
        rerenderWorkbench();
      });
      },
      */
      doe: {
        factors: [
          { name: 'IPTG_mM', type: 'numeric', levels: ['0', '0.05', '0.1', '0.5', '1.0'] },
          { name: 'Temperatura_C', type: 'numeric', levels: ['30', '37'] },
          { name: 'Tiempo_h', type: 'numeric', levels: ['2', '4', '6'] },
        ],
        controls: { positive: 'Inducible conocida', negative: 'Sin inductor', blank: 'Medio + antibiótico' },
        replicates: 3,
      },
      protocol_link: {
        equipment: ['Opentrons OT-2', 'Plate Reader'],
        steps: [
          { step: 'Preparar overnight de los clones seleccionados.', duration_min: 15, instrument: 'Shaker incubator' },
          { step: 'Diluir a OD inicial homogénea y distribuir en placa.', duration_min: 20, instrument: 'Opentrons OT-2' },
          { step: 'Añadir inductor según DOE.', duration_min: 15, instrument: 'Opentrons OT-2' },
          { step: 'Incubar y registrar tiempos de lectura.', duration_min: 240, instrument: 'Incubator' },
          { step: 'Leer fluorescencia y OD.', duration_min: 25, instrument: 'Plate Reader' },
        ],
      },
      calendar: [
        { when: '', title: 'Preparar overnight', status: 'todo' },
        { when: '', title: 'Inducir condiciones DOE', status: 'todo' },
        { when: '', title: 'Medir señal y OD', status: 'medir' },
      ],
      lineage: [
        { from: 'constructo', to: 'clon', kind: 'colonia', note: 'Seleccionar top 3 clones', when: '' },
        { from: 'clon', to: 'cultivo', kind: 'precultivo', note: 'Overnight previo al screening', when: '' },
      ],
      biosafety: { ppe: ['bata', 'guantes nitrilo', 'gafas'] },
      results: { next_actions: ['Elegir condición ganadora', 'Confirmar en segundo run', 'Promover a batch validation'] },
    },
    transformation: {
      label: 'Transformation QC',
      title: 'QC de transformación',
      priority: 'P1',
      phase: 'execution',
      today_focus: 'Maximizar eficiencia de transformación y recuperación.',
      hypothesis: {
        statement: 'La combinación de cantidad de DNA y recuperación optimiza el número de colonias válidas.',
        success_metric: 'Colonias transformantes por ng de DNA y tasa de secuenciación correcta.',
        deliverable: 'Condición estándar de transformación para el pipeline.',
        rationale: 'Eliminar cuellos de botella en montaje y transformación.',
      },
      doe: {
        factors: [
          { name: 'DNA_ng', type: 'numeric', levels: ['5', '20', '50'] },
          { name: 'HeatShock_s', type: 'numeric', levels: ['30', '45', '60'] },
          { name: 'Recovery_min', type: 'numeric', levels: ['30', '60'] },
        ],
        controls: { positive: 'Plásmido control comercial', negative: 'Sin DNA', blank: 'Sin células' },
        replicates: 2,
      },
      protocol_link: {
        equipment: ['Thermocycler', 'Shaker', 'Colony counter'],
        steps: [
          { step: 'Preparar alícuotas de células competentes.', duration_min: 10, instrument: 'Ice bucket' },
          { step: 'Añadir DNA según DOE.', duration_min: 15, instrument: 'Pipettes' },
          { step: 'Aplicar heat shock.', duration_min: 10, instrument: 'Thermocycler' },
          { step: 'Recuperación en SOC.', duration_min: 60, instrument: 'Shaker incubator' },
          { step: 'Placar y contar colonias.', duration_min: 30, instrument: 'Bench' },
        ],
      },
      biosafety: { ppe: ['bata', 'guantes nitrilo'] },
      results: { next_actions: ['Seleccionar clones', 'Enviar a colony PCR', 'Pasar a secuenciación'] },
    },
    crispr: {
      label: 'CRISPR Editing',
      title: 'Run de edición CRISPR',
      priority: 'P0',
      phase: 'design-freeze',
      today_focus: 'Cerrar diseño y validación inicial de edición.',
      hypothesis: {
        statement: 'La combinación de gRNA y ventana temporal maximiza edición on-target con mínimo burden.',
        success_metric: 'Edición confirmada por amplicon QC y fenotipo esperado en >50% de clones.',
        deliverable: 'Ranking de gRNAs y protocolo de edición repetible.',
        rationale: 'Reducir iteraciones en screening de edición.',
      },
      doe: {
        factors: [
          { name: 'gRNA', type: 'categorical', levels: ['g1', 'g2', 'g3'] },
          { name: 'Induction_h', type: 'numeric', levels: ['6', '12', '18'] },
          { name: 'Donor_ng', type: 'numeric', levels: ['0', '25', '50'] },
        ],
        controls: { positive: 'gRNA benchmark', negative: 'Non-targeting gRNA', blank: 'Media only' },
        replicates: 2,
      },
      protocol_link: {
        equipment: ['Opentrons OT-2', 'Thermocycler', 'qPCR'],
        steps: [
          { step: 'Preparar mezcla de edición y distribuir en placa.', duration_min: 25, instrument: 'Opentrons OT-2' },
          { step: 'Inducir sistema CRISPR.', duration_min: 10, instrument: 'Bench' },
          { step: 'Incubar y tomar muestras.', duration_min: 720, instrument: 'Incubator' },
          { step: 'Preparar amplicones de validación.', duration_min: 40, instrument: 'Thermocycler' },
        ],
      },
      biosafety: { ppe: ['bata', 'guantes nitrilo', 'BSC clase II'] },
      results: { next_actions: ['Revisar edición', 'Priorizar gRNA', 'Escalar a validación funcional'] },
    },
    fermentation: {
      label: 'Fermentation Run',
      title: 'Fermentación piloto',
      priority: 'P0',
      phase: 'execution',
      today_focus: 'Alinear alimentación, DO y toma de muestras para el run piloto.',
      hypothesis: {
        statement: 'El control de alimentación y oxígeno disuelto aumenta productividad sin desplomar viabilidad.',
        success_metric: 'Titer final, productividad específica y estabilidad del cultivo.',
        deliverable: 'Perfil operativo recomendado para el siguiente batch.',
        rationale: 'Escalado operativo previo a transferencia a bioproceso.',
      },
      doe: {
        factors: [
          { name: 'Feed_mL_h', type: 'numeric', levels: ['0.2', '0.4', '0.8'] },
          { name: 'DO_pct', type: 'numeric', levels: ['20', '40', '60'] },
          { name: 'pH', type: 'numeric', levels: ['6.8', '7.0', '7.2'] },
        ],
        controls: { positive: 'Run histórico ganador', negative: 'Sin feed', blank: 'Muestra media' },
        replicates: 2,
      },
      protocol_link: {
        equipment: ['Bioreactor', 'Plate Reader', 'HPLC'],
        steps: [
          { step: 'Preparar inoculo y set-up del bioreactor.', duration_min: 45, instrument: 'Bioreactor' },
          { step: 'Iniciar alimentación y log de DO/pH.', duration_min: 20, instrument: 'Bioreactor' },
          { step: 'Tomar muestras seriadas.', duration_min: 15, instrument: 'Bench' },
          { step: 'Correr cuantificación analítica.', duration_min: 40, instrument: 'HPLC' },
        ],
      },
      biosafety: { ppe: ['bata', 'guantes nitrilo', 'pantalla facial'] },
      results: { next_actions: ['Comparar titer', 'Elegir feed profile', 'Planificar batch confirmatorio'] },
    },
  };

  function applyTemplate(exp, templateId) {
    const tpl = EXPERIMENT_TEMPLATES[templateId] || EXPERIMENT_TEMPLATES.blank;
    const scheduledBase = exp.metadata.scheduled_for || nowIso();
    const scheduledDate = new Date(scheduledBase);
    const cloneItems = items => (items || []).map(item => JSON.parse(JSON.stringify(item)));
    if ((!exp.title || exp.title === 'Nuevo experimento') && tpl.title) exp.title = tpl.title;
    exp.control = Object.assign(exp.control, {
      template_id: templateId,
      priority: tpl.priority || exp.control.priority,
      phase: tpl.phase || exp.control.phase,
      today_focus: tpl.today_focus || exp.control.today_focus,
    });
    exp.hypothesis = Object.assign(exp.hypothesis, tpl.hypothesis || {});
    exp.doe.replicates = tpl.doe && tpl.doe.replicates ? tpl.doe.replicates : exp.doe.replicates;
    exp.doe.factors = cloneItems(tpl.doe && tpl.doe.factors);
    exp.doe.controls = Object.assign(exp.doe.controls, (tpl.doe && tpl.doe.controls) || {});
    exp.protocol_link.equipment = cloneItems(tpl.protocol_link && tpl.protocol_link.equipment);
    exp.protocol_link.steps = cloneItems(tpl.protocol_link && tpl.protocol_link.steps);
    exp.calendar = cloneItems(tpl.calendar).map((item, idx) => {
      const dt = new Date(scheduledDate.getTime() + idx * 6 * 60 * 60 * 1000);
      return Object.assign({ owner: localUser() }, item, { when: item.when || dt.toISOString() });
    });
    exp.lineage = cloneItems(tpl.lineage).map(item => Object.assign({}, item, { when: item.when || nowIso() }));
    exp.biosafety.ppe = cloneItems(tpl.biosafety && tpl.biosafety.ppe);
    exp.results.next_actions = cloneItems(tpl.results && tpl.results.next_actions);
    exp.doe.runs = [];
    exp.plate.wells = {};
    exp.protocol_link.opentrons_stub = '';
    track('lab_run_center_template_applied', { experiment_id: exp.id, template: templateId });
  }

  function summaryStripHtml(exp) {
    const readiness = computeReadiness(exp);
    const metrics = [
      ['Readiness', `${readiness.score}%`, readiness.score >= 80 ? '#7ee787' : readiness.score >= 50 ? '#d29922' : '#f85149'],
      ['Bloqueos', String(readiness.blockers.length), readiness.blockers.length ? '#f85149' : '#7ee787'],
      ['DOE runs', String((exp.doe.runs || []).length || 0), '#79c0ff'],
      ['Wells', String(Object.keys(exp.plate.wells || {}).length), '#bc8cff'],
      ['Muestras', String((exp.samples || []).length), '#79c0ff'],
      ['Stock', `${readiness.reservedCount}/${readiness.totalReagents}`, readiness.reservedCount === readiness.totalReagents ? '#7ee787' : '#d29922'],
      ['Equipo', readiness.equipmentReady ? 'OK' : 'Pendiente', readiness.equipmentReady ? '#7ee787' : '#d29922'],
      ['Agenda', String((exp.calendar || []).length), '#ffa657'],
      ['Decision', exp.results.decision || 'pending', '#7ee787'],
    ];
    return `
      <div style="display:grid;grid-template-columns:repeat(9,minmax(92px,1fr));gap:8px;flex:1;min-width:780px;">
        ${metrics.map(([label, value, color]) => `<div style="border:1px solid #21262d;border-radius:8px;padding:8px;background:#010409;min-height:48px;">
          <div style="font-size:18px;font-weight:800;color:${color};line-height:1;">${escapeHtml(value)}</div>
          <div style="font-size:10px;color:#8b949e;text-transform:uppercase;letter-spacing:0.5px;margin-top:4px;">${escapeHtml(label)}</div>
        </div>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(128px,1fr));gap:6px;align-items:stretch;min-width:280px;">
        ${moduleButton('Command workbench', 'workbench', '#58a6ff')}
        ${moduleButton('Día de laboratorio', 'day', '#79c0ff')}
        ${moduleButton('DOE y placas', 'doe', '#bc8cff')}
        ${moduleButton('Resultados/QC', 'results', '#7ee787')}
        ${toolLaunchButton('Protocol generator', 'Protocol Generator')}
        ${toolLaunchButton('Scientific copilot', 'Scientific Copilot')}
      </div>
    `;
  }

  function bindSummaryToolButtons(scope, exp) {
    $$('[data-lrc-tool]', scope).forEach(btn => btn.addEventListener('click', () => {
      openTool(btn.dataset.lrcTool, {
        title: exp.title,
        experimentId: exp.id,
        organism: exp.metadata.organism,
        projectCode: exp.metadata.project_code,
        readiness: computeReadiness(exp).score,
      });
    }));
    bindTabAndToolLaunchers(scope, exp);
  }

  function renderChrome(exp) {
    const titleInput = document.getElementById('lrcTitle');
    const titleNode = document.querySelector('#toolPanelContainer .tp-title');
    const statusSelect = document.getElementById('lrcStatus');
    const toolbar = document.getElementById('lrcToolbar');
    const strip = document.getElementById('lrcSummaryStrip');
    const tabs = document.getElementById('lrcTabs');
    const tabBody = document.getElementById('lrcTabBody');
    const header = document.querySelector('#toolPanelContainer .tp-header');
    const badge = document.querySelector('#toolPanelContainer .tp-badge');
    const workbenchMode = state.activeTab === 'workbench';
    if (titleInput && titleInput.value !== exp.title) titleInput.value = exp.title;
    if (titleNode) titleNode.textContent = 'Lab Run Center · ' + exp.title;
    if (statusSelect) statusSelect.value = exp.status;
    if (toolbar) toolbar.style.display = workbenchMode ? 'none' : 'flex';
    if (strip) {
      strip.style.display = workbenchMode ? 'none' : 'flex';
      strip.innerHTML = summaryStripHtml(exp);
      bindSummaryToolButtons(strip, exp);
    }
    if (tabs) tabs.style.display = workbenchMode ? 'none' : 'flex';
    if (tabBody) {
      tabBody.style.padding = workbenchMode ? '0' : '16px';
      tabBody.style.background = workbenchMode ? '#05080c' : '#010409';
    }
    if (header) {
      header.style.background = workbenchMode ? '#05080c' : '';
      header.style.borderBottom = workbenchMode ? '1px solid #1b2430' : '';
    }
    if (badge) {
      badge.textContent = workbenchMode ? 'Entorno central' : 'SynBio Studio';
      badge.style.background = workbenchMode ? '#79c0ff' : '';
      badge.style.color = workbenchMode ? '#04111f' : '';
      badge.style.opacity = workbenchMode ? '1' : '0.7';
    }
  }

  function seedCalendarFromProtocol(exp) {
    const steps = exp.protocol_link.steps || [];
    if (!steps.length) return 0;
    let cursor = exp.metadata.scheduled_for ? new Date(exp.metadata.scheduled_for).getTime() : Date.now();
    exp.calendar = steps.map((step, index) => {
      const when = new Date(cursor).toISOString();
      const durationMs = Math.max(15, parseFloat(step.duration_min) || 30) * 60 * 1000;
      cursor += durationMs;
      return {
        when,
        title: step.step || `Paso ${index + 1}`,
        status: index === steps.length - 1 ? 'medir' : (index === 0 ? 'todo' : 'incubando'),
        owner: exp.control.run_owner || localUser(),
      };
    });
    track('lab_run_center_calendar_seeded', { experiment_id: exp.id, steps: steps.length });
    return exp.calendar.length;
  }

  function sameIsoDay(value, isoDate) {
    return !!value && String(value).slice(0, 10) === isoDate;
  }

  function dayLabel(value) {
    if (!value) return 'sin fecha';
    return String(value).replace('T', ' ').slice(0, 16);
  }

  function runSheetMarkdown(exp) {
    const readiness = computeReadiness(exp);
    const lines = [
      `# Run sheet · ${exp.title}`,
      '',
      `- ID: ${exp.id}`,
      `- Estado: ${exp.status}`,
      `- Readiness: ${readiness.score}%`,
      `- Proyecto: ${exp.metadata.project_code || 'sin proyecto'}`,
      `- Organismo/chasis: ${exp.metadata.organism || 'sin organismo'} / ${exp.metadata.chassis || 'sin chasis'}`,
      `- BSL: ${exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL'}`,
      `- Run owner: ${exp.control.run_owner || localUser()}`,
      `- Foco de hoy: ${exp.control.today_focus || 'sin foco operativo'}`,
      '',
      '## Hipótesis',
      exp.hypothesis.statement || 'Pendiente.',
      '',
      '## Métrica de éxito',
      exp.hypothesis.success_metric || 'Pendiente.',
      '',
      '## DOE',
      `- Réplicas: ${exp.doe.replicates || 1}`,
      `- Runs: ${(exp.doe.runs || []).length}`,
      `- Controles: positivo=${exp.doe.controls.positive || 'NA'}; negativo=${exp.doe.controls.negative || 'NA'}; blank=${exp.doe.controls.blank || 'NA'}`,
      '',
      '## Muestras',
      ...((exp.samples || []).length ? exp.samples.map(sample => `- ${sampleDisplayName(sample)} · ${sample.type || 'sample'} · ${sample.condition || 'sin condición'} · well=${sample.well || 'NA'} · ${sample.volume || ''} ${sample.unit || ''} · ${sample.location || 'sin ubicación'} · ${sample.status || 'planned'}`) : ['- Pendiente.']),
      '',
      '## Reagentes',
      ...((exp.reagents || []).length ? exp.reagents.map(r => `- ${r.name || 'reagente'}: ${r.qty_needed || 0} ${r.unit || ''}${r.reserved ? ' · reservado' : ''}${r.batch_id ? ` · batch ${r.batch_id}` : ''}`) : ['- Pendiente.']),
      '',
      '## Protocolo',
      ...((exp.protocol_link.steps || []).length ? exp.protocol_link.steps.map((s, i) => `${i + 1}. ${s.step || 'Paso'} (${s.duration_min || 0} min${s.instrument ? ` · ${s.instrument}` : ''})`) : ['1. Pendiente.']),
      '',
      '## Equipo / preflight',
      ...((exp.protocol_link.equipment_checks || []).length ? exp.protocol_link.equipment_checks.map(check => `- [${check.status || 'pending'}] ${check.equipment || 'equipo'} · ${check.check || 'check'} · ${dayLabel(check.due_at)}`) : ['- Pendiente.']),
      '',
      '## Agenda',
      ...((exp.calendar || []).length ? exp.calendar.map(item => `- [${item.status || 'todo'}] ${dayLabel(item.when)} · ${item.title || 'tarea'} · ${item.owner || localUser()}`) : ['- Pendiente.']),
      '',
      '## QC / aceptación',
      ...((exp.results.acceptance_criteria || []).length ? exp.results.acceptance_criteria.map(item => `- [${item.status || 'pending'}] ${item.name || 'criterio'} · ${item.threshold || 'sin umbral'}`) : ['- Pendiente.']),
      '',
      '## Desviaciones',
      ...((exp.results.deviations || []).length ? exp.results.deviations.map(item => `- [${item.severity || 'minor'}] ${item.kind || 'other'} · ${item.description || ''}`) : ['- Ninguna registrada.']),
      '',
      '## Bioseguridad',
      `- Dual-use review: ${exp.biosafety.dual_use_check ? 'sí' : 'no'}`,
      `- Risk assessment: ${exp.biosafety.risk_assessment_signed ? 'sí' : 'no'}`,
      `- PPE: ${(exp.biosafety.ppe || []).join(', ') || 'pendiente'}`,
      `- Firma: ${exp.biosafety.approved_at || 'pendiente'}`,
    ];
    return lines.join('\n');
  }

  function dayHandoffMarkdown(isoDate) {
    const items = collectDayItems(isoDate);
    const lines = [`# Handoff del día · ${isoDate}`, ''];
    if (!items.length) lines.push('Sin eventos programados.');
    for (const item of items) {
      lines.push(`- [${item.status}] ${dayLabel(item.when)} · ${item.experiment.title} · ${item.title}`);
    }
    return lines.join('\n');
  }

  function collectDayItems(isoDate) {
    const items = [];
    for (const exp of state.experiments) {
      (exp.calendar || []).forEach((item, index) => {
        if (sameIsoDay(item.when, isoDate)) items.push({ experiment: exp, index, title: item.title || 'tarea', status: item.status || 'todo', when: item.when || '', owner: item.owner || localUser() });
      });
      if (sameIsoDay(exp.metadata.scheduled_for, isoDate) && !(exp.calendar || []).some(item => sameIsoDay(item.when, isoDate))) {
        items.push({ experiment: exp, index: -1, title: exp.control.today_focus || 'Run programado', status: exp.status || 'planning', when: exp.metadata.scheduled_for, owner: exp.control.run_owner || localUser() });
      }
    }
    return items.sort((a, b) => (a.when || '').localeCompare(b.when || ''));
  }

  function inventoryLowStockCount(dashboard) {
    const dash = dashboard || {};
    if (typeof dash.low_stock_count === 'number') return dash.low_stock_count;
    if (dash.summary && typeof dash.summary.depleted === 'number') return dash.summary.depleted;
    if (Array.isArray(dash.alerts)) return dash.alerts.filter(item => item.alert && (item.alert.severity === 'warning' || item.alert.severity === 'critical')).length;
    return 0;
  }

  function inventoryExpiredCount(dashboard) {
    const dash = dashboard || {};
    if (typeof dash.expired_count === 'number') return dash.expired_count;
    if (dash.summary && typeof dash.summary.expired === 'number') return dash.summary.expired;
    if (Array.isArray(dash.alerts)) return dash.alerts.filter(item => item.alert && item.alert.severity === 'expired').length;
    return 0;
  }

  function statusColor(status) {
    return ({
      planning: '#8b949e',
      ready: '#d29922',
      running: '#7ee787',
      done: '#79c0ff',
      aborted: '#f85149',
      blocked: '#f85149',
      medir: '#79c0ff',
      incubando: '#d29922',
      todo: '#8b949e',
    })[status] || '#8b949e';
  }

  function shellCard(title, bodyHtml, accent, footerHtml) {
    return `<section style="border:1px solid #21262d;border-radius:10px;background:#0d1117;overflow:hidden;min-width:0;">
      <div style="border-bottom:1px solid #21262d;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:10px;background:#111720;">
        <div style="font-size:11px;font-weight:800;color:${accent || '#e6edf3'};text-transform:uppercase;letter-spacing:0.6px;">${escapeHtml(title)}</div>
        <span style="width:8px;height:8px;border-radius:50%;background:${accent || '#30363d'};"></span>
      </div>
      <div style="padding:12px;display:grid;gap:10px;">${bodyHtml}</div>
      ${footerHtml ? `<div style="border-top:1px solid #21262d;padding:10px 12px;background:#010409;">${footerHtml}</div>` : ''}
    </section>`;
  }

  function smallPill(label, color) {
    return `<span style="display:inline-flex;align-items:center;gap:5px;border:1px solid ${color || '#30363d'};border-radius:999px;padding:3px 8px;color:${color || '#c9d1d9'};background:rgba(255,255,255,0.03);font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;white-space:nowrap;">${escapeHtml(label)}</span>`;
  }

  function moduleButton(label, tabId, tone) {
    const active = resolveWorkbenchSurface(state.workbenchSurface) === resolveWorkbenchSurface(tabId);
    return `<button data-lrc-tab-jump="${escapeHtml(tabId)}" style="border:1px solid ${tone || '#30363d'};background:${active ? 'rgba(31,111,235,0.16)' : '#010409'};color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;min-height:34px;box-shadow:${active ? `inset 0 0 0 1px ${tone || '#58a6ff'}` : 'none'};">${escapeHtml(label)}</button>`;
  }

  function toolLaunchButton(label, toolName, tone) {
    return `<button data-lrc-tool-launch="${escapeHtml(toolName)}" style="border:1px solid ${tone || '#30363d'};background:#161b22;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;min-height:34px;">${escapeHtml(label)}</button>`;
  }

  function workbenchToolbelt() {
    return [
      { label: 'Protocol Builder', tool: 'Protocol Generator', group: 'SOP', tone: '#d29922' },
      { label: 'Protocol Library', tool: 'Protocol Generator', group: 'SOP', tone: '#d29922' },
      { label: 'Plate Designer', tool: 'Plate Designer', group: 'DOE', tone: '#bc8cff' },
      { label: 'DOE Table', tab: 'doe', group: 'DOE', tone: '#bc8cff' },
      { label: 'Sample Manifest', tab: 'samples', group: 'Samples', tone: '#79c0ff' },
      { label: 'Plate Map', tab: 'plate', group: 'Samples', tone: '#bc8cff' },
      { label: 'Parts Inventory', tool: 'Parts Inventory', group: 'LIMS', tone: '#7ee787' },
      { label: 'Stock Reservation', tab: 'reagents', group: 'LIMS', tone: '#7ee787' },
      { label: 'Equipment Tracker', tool: 'Equipment Tracker', group: 'Instruments', tone: '#ffa657' },
      { label: 'Opentrons Control', tool: 'Opentrons Control', group: 'Instruments', tone: '#ffa657' },
      { label: 'Hamilton STAR', tool: 'Hamilton STAR', group: 'Instruments', tone: '#ffa657' },
      { label: 'Run Calendar', tab: 'calendar', group: 'Schedule', tone: '#ffa657' },
      { label: 'ELN Manager', tool: 'ELN Manager', group: 'ELN', tone: '#79c0ff' },
      { label: 'Experiment Logger', tool: 'Experiment Logger', group: 'ELN', tone: '#79c0ff' },
      { label: 'Import Wizard', tool: 'Import Wizard', group: 'Data', tone: '#58a6ff' },
      { label: 'Results Hub', tool: 'Results Hub', group: 'Data', tone: '#7ee787' },
      { label: 'Statistics Dashboard', tool: 'Statistics Dashboard', group: 'Data', tone: '#58a6ff' },
      { label: 'Anomaly Detector', tool: 'Anomaly Detector', group: 'Data', tone: '#f85149' },
      { label: 'Biosecurity Scanner', tool: 'Biosecurity Scanner', group: 'Safety', tone: '#f85149' },
      { label: 'BSL Classifier', tool: 'BSL Classifier', group: 'Safety', tone: '#f85149' },
      { label: 'Export Compliance', tool: 'Export Compliance', group: 'Safety', tone: '#f85149' },
      { label: 'Traceability Chain', tab: 'lineage', group: 'QA', tone: '#79c0ff' },
      { label: 'QC Decision', tab: 'results', group: 'QA', tone: '#7ee787' },
      { label: 'Export Manager', tool: 'Export Manager', group: 'Reports', tone: '#d2a8ff' },
      { label: 'Benchling Sync', tool: 'Benchling Sync', group: 'Sync', tone: '#79c0ff' },
      { label: 'Addgene Browser', tool: 'Addgene Browser', group: 'Knowledge', tone: '#79c0ff' },
      { label: 'SynBioHub', tool: 'SynBioHub', group: 'Knowledge', tone: '#79c0ff' },
      { label: 'NCBI GenBank', tool: 'NCBI GenBank', group: 'Knowledge', tone: '#79c0ff' },
      { label: 'UniProt Search', tool: 'UniProt Search', group: 'Knowledge', tone: '#79c0ff' },
      { label: 'Scientific Copilot', tool: 'Scientific Copilot', group: 'AI', tone: '#58a6ff' },
    ];
  }

  function operationsBriefMarkdown(exp) {
    const readiness = computeReadiness(exp);
    const blockers = readiness.blockers.length ? readiness.blockers.map(item => `- ${item}`).join('\n') : '- Sin bloqueos operativos';
    const nextActions = (exp.results.next_actions || []).length ? exp.results.next_actions.map(item => `- ${item}`).join('\n') : '- Pendiente de definir tras resultados';
    const equipment = (exp.protocol_link.equipment || []).length ? exp.protocol_link.equipment.join(', ') : 'sin equipo asignado';
    const reagents = (exp.reagents || []).length ? exp.reagents.map(item => `- ${item.name || 'reagente'}: ${item.qty_needed || 0} ${item.unit || ''}${item.reserved ? ' (reservado)' : ''}`).join('\n') : '- Sin plan de reagentes';
    return [
      `# Lab Run Center brief · ${exp.title}`,
      '',
      `ID: ${exp.id}`,
      `Estado: ${exp.status}`,
      `Readiness: ${readiness.score}%`,
      `Prioridad: ${exp.control.priority || 'P2'}`,
      `Fase: ${exp.control.phase || 'briefing'}`,
      `Owner: ${exp.control.run_owner || localUser()}`,
      `Programado: ${exp.metadata.scheduled_for || 'sin fecha'}`,
      `Organismo/chasis: ${exp.metadata.organism || 'sin organismo'} / ${exp.metadata.chassis || 'sin chasis'}`,
      `BSL: ${exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL'}`,
      `Equipo: ${equipment}`,
      '',
      '## Foco de hoy',
      exp.control.today_focus || readiness.nextAction,
      '',
      '## Bloqueos',
      blockers,
      '',
      '## Reagentes',
      reagents,
      '',
      '## Siguientes acciones',
      nextActions,
    ].join('\n');
  }

  function setWorkbenchConsoleOutput(title, content) {
    state.workbenchConsoleOutput = [title, content].filter(Boolean).join('\n\n');
  }

  function ensureQcCriteria(exp) {
    exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
    const existing = new Set(exp.results.acceptance_criteria.map(item => item.name));
    const baseline = [
      { name: 'Replicados completos', threshold: 'todas las réplicas presentes', status: 'pending' },
      { name: 'Control negativo estable', threshold: 'sin señal fuera de rango', status: 'pending' },
      { name: 'Métrica de éxito evaluada', threshold: exp.hypothesis.success_metric || 'definir métrica', status: 'pending' },
    ];
    let added = 0;
    baseline.forEach(item => {
      if (existing.has(item.name)) return;
      exp.results.acceptance_criteria.push(item);
      added += 1;
    });
    return added;
  }

  function prependNextAction(exp, actionText) {
    if (!actionText) return;
    exp.results.next_actions = exp.results.next_actions || [];
    exp.results.next_actions = [actionText].concat(exp.results.next_actions.filter(item => item !== actionText)).slice(0, 8);
  }

  function buildAuditHash(exp) {
    const source = [
      exp.id,
      exp.metadata.updated_at || '',
      (exp.protocol_link.steps || []).length,
      (exp.reagents || []).length,
      (exp.results.metrics || []).length,
      (exp.results.acceptance_criteria || []).length,
    ].join('|');
    let hash = 0;
    for (let index = 0; index < source.length; index += 1) {
      hash = ((hash << 5) - hash + source.charCodeAt(index)) | 0;
    }
    return 'LRC-' + Math.abs(hash).toString(36).toUpperCase().padStart(6, '0');
  }

  function platePackMarkdown(exp) {
    const occupiedWells = Object.entries(exp.plate.wells || {}).sort((a, b) => a[0].localeCompare(b[0]));
    return [
      `# Plate pack · ${exp.title}`,
      '',
      `- Plate format: ${exp.plate.format || 96}`,
      `- Wells ocupados: ${occupiedWells.length}`,
      `- Samples: ${(exp.samples || []).length}`,
      `- DOE runs: ${(exp.doe.runs || []).length}`,
      '',
      '## Layout de placa',
      ...(occupiedWells.length ? occupiedWells.map(([well, cell]) => `- ${well}: ${(cell && (cell.sample || cell.name)) || 'sample'}${cell && cell.condition ? ` · ${cell.condition}` : ''}`) : ['- Sin wells asignados.']),
      '',
      '## Sample manifest',
      ...((exp.samples || []).length ? exp.samples.map(sample => `- ${sampleDisplayName(sample)} · ${sample.condition || sample.type || 'sample'} · well=${sample.well || 'NA'} · ${sample.location || 'sin ubicación'}`) : ['- Sin muestras.']),
      '',
      '## Reactivos vinculados',
      ...((exp.reagents || []).length ? exp.reagents.map(reagent => `- ${reagent.name || 'reagente'} · ${reagent.qty_needed || 0} ${reagent.unit || ''}${reagent.batch_id ? ` · lote ${reagent.batch_id}` : ''}${reagent.reserved ? ' · reservado' : ''}`) : ['- Sin reactivos.']),
      '',
      '## Notas operativas',
      exp.control.today_focus || computeReadiness(exp).nextAction,
    ].join('\n');
  }

  function experimentHandoffMarkdown(exp) {
    const readiness = computeReadiness(exp);
    const upcoming = (exp.calendar || []).slice().sort((a, b) => (a.when || '').localeCompare(b.when || '')).slice(0, 6);
    return [
      `# Handoff operativo · ${exp.title}`,
      '',
      `- Estado: ${exp.status}`,
      `- Fase: ${exp.control.phase || 'briefing'}`,
      `- Owner: ${exp.control.run_owner || localUser()}`,
      `- Readiness: ${readiness.score}%`,
      `- Siguiente acción: ${readiness.nextAction}`,
      '',
      '## Riesgos y bloqueos',
      ...(readiness.blockers.length ? readiness.blockers.map(item => `- ${item}`) : ['- Sin bloqueos críticos.']),
      '',
      '## Agenda inmediata',
      ...(upcoming.length ? upcoming.map(item => `- [${item.status || 'todo'}] ${dayLabel(item.when)} · ${item.title || 'tarea'}`) : ['- Sin agenda inmediata.']),
      '',
      '## Acciones abiertas',
      ...((exp.results.next_actions || []).length ? exp.results.next_actions.map(item => `- ${item}`) : ['- Sin acciones registradas.']),
    ].join('\n');
  }

  function qcCloseoutMarkdown(exp) {
    return [
      `# QC closeout · ${exp.title}`,
      '',
      `- Decisión: ${exp.results.decision || 'pending'}`,
      `- Fase: ${exp.control.phase || 'review'}`,
      `- Observaciones: ${exp.results.observations || 'sin observaciones'}`,
      '',
      '## Criterios',
      ...((exp.results.acceptance_criteria || []).length ? exp.results.acceptance_criteria.map(item => `- [${item.status || 'pending'}] ${item.name || 'criterio'} · ${item.threshold || 'sin umbral'}`) : ['- Sin criterios.']),
      '',
      '## Desviaciones',
      ...((exp.results.deviations || []).length ? exp.results.deviations.map(item => `- [${item.severity || 'minor'}] ${item.kind || 'other'} · ${item.description || ''}`) : ['- Sin desviaciones registradas.']),
    ].join('\n');
  }

  function complianceDossierMarkdown(exp) {
    return [
      `# Compliance dossier · ${exp.title}`,
      '',
      `- Audit ref: ${exp.biosafety.audit_hash || 'pendiente'}`,
      `- BSL: ${exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL'}`,
      `- Risk assessment: ${exp.biosafety.risk_assessment_signed ? 'firmado' : 'pendiente'}`,
      `- Dual-use review: ${exp.biosafety.dual_use_check ? 'sí' : 'no'}`,
      `- Aprobador: ${exp.biosafety.approver || 'pendiente'}`,
      `- Firma: ${exp.biosafety.approved_at || 'pendiente'}`,
      '',
      '## Protocolo y ejecución',
      `- Protocolo: ${protocolTitleLabel(exp)}`,
      `- Pasos: ${(exp.protocol_link.steps || []).length}`,
      `- Equipos: ${(exp.protocol_link.equipment || []).join(', ') || 'sin equipos'}`,
      '',
      '## Materiales y trazabilidad',
      `- Muestras: ${(exp.samples || []).length}`,
      `- Reactivos: ${(exp.reagents || []).length}`,
      `- Trazas: ${(exp.lineage || []).length}`,
      '',
      '## Resultados y QC',
      `- Imports: ${(exp.results.imports || []).length}`,
      `- Métricas: ${(exp.results.metrics || []).length}`,
      `- Criterios QC: ${(exp.results.acceptance_criteria || []).length}`,
      `- Desviaciones: ${(exp.results.deviations || []).length}`,
      `- Decisión: ${exp.results.decision || 'pending'}`,
      '',
      '## Acciones pendientes',
      ...((exp.results.next_actions || []).length ? exp.results.next_actions.map(item => `- ${item}`) : ['- Sin acciones pendientes.']),
    ].join('\n');
  }

  function openWorkbenchSurface(surfaceId, experimentId) {
    state.workbenchSurface = resolveWorkbenchSurface(surfaceId);
    syncWorkbenchSection(state.workbenchSurface);
    state.activeTab = 'workbench';
    openCenter(experimentId || state.activeId || (state.experiments[0] && state.experiments[0].id));
  }

  function bindWorkbenchLayoutDividers(scope) {
    const shell = scope.querySelector('#ow-shell');
    const mainGrid = scope.querySelector('#ow-main-grid');
    if (!shell || !mainGrid) return;
    const applyLayout = () => {
      const layout = ensureWorkbenchLayout();
      shell.style.gridTemplateColumns = `${layout.railWidth}px 8px minmax(0,1fr) 8px ${layout.inspectorWidth}px`;
      mainGrid.style.gridTemplateRows = `auto minmax(0,1fr) 8px ${layout.consoleHeight}px`;
    };
    applyLayout();
    $$('[data-ow-resize]', scope).forEach(handle => handle.addEventListener('mousedown', event => {
      event.preventDefault();
      const layout = ensureWorkbenchLayout();
      const startX = event.clientX;
      const startY = event.clientY;
      const startLayout = {
        railWidth: layout.railWidth,
        inspectorWidth: layout.inspectorWidth,
        consoleHeight: layout.consoleHeight,
      };
      const shellRect = shell.getBoundingClientRect();
      const mainRect = mainGrid.getBoundingClientRect();
      const kind = handle.dataset.owResize;
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = kind === 'console' ? 'row-resize' : 'col-resize';
      document.body.style.userSelect = 'none';
      const onMove = moveEvent => {
        if (kind === 'rail') {
          const next = clampNumber(startLayout.railWidth + (moveEvent.clientX - startX), 220, Math.max(220, shellRect.width - startLayout.inspectorWidth - 520), startLayout.railWidth);
          layout.railWidth = next;
        }
        if (kind === 'inspector') {
          const next = clampNumber(startLayout.inspectorWidth + (startX - moveEvent.clientX), 280, Math.max(280, shellRect.width - startLayout.railWidth - 520), startLayout.inspectorWidth);
          layout.inspectorWidth = next;
        }
        if (kind === 'console') {
          const next = clampNumber(startLayout.consoleHeight + (startY - moveEvent.clientY), 160, Math.max(160, mainRect.height - 260), startLayout.consoleHeight);
          layout.consoleHeight = next;
        }
        applyLayout();
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        persistWorkbenchLayout();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    }));
  }

  function renderWorkbenchSurface(surfaceId, body, exp) {
    switch (resolveWorkbenchSurface(surfaceId)) {
      case 'day': renderDayPlan(body, exp); break;
      case 'overview': renderOverview(body, exp); break;
      case 'hypothesis': renderHypothesis(body, exp); break;
      case 'doe': renderDoe(body, exp); break;
      case 'plate': renderPlate(body, exp); break;
      case 'samples': renderSamples(body, exp); break;
      case 'reagents': renderReagents(body, exp); break;
      case 'protocol': renderProtocol(body, exp); break;
      case 'calendar': renderCalendar(body, exp); break;
      case 'lineage': renderLineage(body, exp); break;
      case 'results': renderResults(body, exp); break;
      case 'biosafety': renderBiosafety(body, exp); break;
      default: renderOverview(body, exp); break;
    }
  }

  function bindTabAndToolLaunchers(scope, exp) {
    $$('[data-lrc-tab-jump]', scope).forEach(btn => btn.addEventListener('click', () => {
      const surfaceId = resolveWorkbenchSurface(btn.dataset.lrcTabJump);
      const surface = getWorkbenchSurfaceMeta(surfaceId);
      setWorkbenchConsoleOutput(`Superficie abierta · ${surface.label}`, `${surface.desc}\nExperimento: ${exp && exp.title || 'sin experimento'}\nOrigen: Workbench toolbelt`);
      toast(`Workbench: ${surface.label}`, 'success');
      openWorkbenchSurface(surfaceId, (exp && exp.id) || state.activeId);
    }));
    $$('[data-lrc-tool-launch]', scope).forEach(btn => btn.addEventListener('click', () => {
      const toolName = btn.dataset.lrcToolLaunch;
      const activeExp = exp || state.experiments.find(item => item.id === state.activeId) || state.experiments[0] || blankExperiment();
      state.activeWorkbenchTool = toolName;
      setWorkbenchConsoleOutput(`Toolbelt · ${toolName}`, `Conectado al experimento: ${activeExp.title}\nID: ${activeExp.id}\nReadiness: ${computeReadiness(activeExp).score}%\nPuedes aplicar salidas desde el panel de la herramienta y volver al Lab Run Center.`);
      toast(`${toolName} conectado al run`, 'success');
      openTool(toolName, {
        title: activeExp.title,
        experimentId: activeExp.id,
        readiness: computeReadiness(activeExp).score,
        projectCode: activeExp.metadata.project_code,
        organism: activeExp.metadata.organism,
      });
    }));
  }

  /* ─── sidebar render ──────────────────────────────────────────────────── */
  function renderSidebar(container) {
    if (!container) return;
    state.sidebarContainer = container;
    const filter = (state.sidebarFilter || '').trim().toLowerCase();
    const todayIso = new Date().toISOString().slice(0, 10);
    const total = state.experiments.length;
    const running = state.experiments.filter(e => e.status === 'running').length;
    const today = state.experiments.filter(e => {
      const sf = e.metadata.scheduled_for;
      return sf && sf.startsWith(todayIso);
    }).length;
    const ready = state.experiments.filter(e => e.status === 'ready').length;
    const blocked = state.experiments.filter(e => e.status === 'aborted').length;
    const lowStock = inventoryLowStockCount(state.inventoryDashboard);
    const expired = inventoryExpiredCount(state.inventoryDashboard);
    const avgReadiness = total ? Math.round(state.experiments.reduce((sum, item) => sum + computeReadiness(item).score, 0) / total) : 0;
    const filteredExperiments = state.experiments
      .slice()
      .sort((a, b) => (b.metadata.updated_at || '').localeCompare(a.metadata.updated_at || ''))
      .filter(e => {
        if (!filter) return true;
        const haystack = [
          e.title,
          e.metadata.organism,
          e.metadata.project_code,
          e.metadata.biosafety_level,
          e.control && e.control.phase,
          e.control && e.control.template_id,
        ].join(' ').toLowerCase();
        return haystack.includes(filter);
      });

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:11px;padding:12px;overflow-y:auto;min-height:0;background:#010409;">
        <div style="border:1px solid #21262d;background:#0d1117;border-radius:10px;padding:10px;display:grid;gap:8px;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
            <div>
              <div style="font-size:13px;font-weight:900;color:#f0f6fc;letter-spacing:0.2px;">Lab Run Center</div>
              <div style="font-size:11px;color:#8b949e;margin-top:3px;line-height:1.35;">Cola operativa, LIMS, DOE, protocolo, agenda, resultados y compliance.</div>
            </div>
            ${smallPill(`${avgReadiness}% avg`, avgReadiness >= 80 ? '#7ee787' : avgReadiness >= 50 ? '#d29922' : '#f85149')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <button id="lrcNewBtn" style="border:1px solid rgba(46,160,67,0.5);background:rgba(46,160,67,0.18);color:#7ee787;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;">Nuevo experimento</button>
            <button id="lrcWorkbenchBtn" style="border:1px solid rgba(88,166,255,0.45);background:rgba(31,111,235,0.12);color:#79c0ff;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;">Workbench</button>
            <button id="lrcDayBtn" title="Abrir plan de día" style="border:1px solid #30363d;background:#161b22;color:#c9d1d9;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;">Día</button>
            <button id="lrcRefreshBtn" title="Sincronizar con protocolos e inventario" style="border:1px solid #30363d;background:#161b22;color:#c9d1d9;border-radius:8px;padding:8px 10px;font-size:11px;font-weight:800;cursor:pointer;text-align:left;">Sincronizar</button>
          </div>
        </div>
        <input id="lrcFilterInput" type="text" value="${escapeHtml(state.sidebarFilter)}" placeholder="Filtrar por título, organismo, proyecto, BSL, fase..." style="${ip()}">
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
          ${kpiCard('Total', total)}
          ${kpiCard('Hoy', today, '#79c0ff')}
          ${kpiCard('Readiness', `${avgReadiness}%`, avgReadiness >= 80 ? '#7ee787' : avgReadiness >= 50 ? '#d29922' : '#f85149')}
          ${kpiCard('En curso', running, '#7ee787')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
          ${kpiCard('Listos', ready, '#d29922')}
          ${kpiCard('Bloqueados', blocked, '#f85149')}
          ${kpiCard('Stock bajo', lowStock, lowStock ? '#d29922' : '#7ee787')}
          ${kpiCard('Caducados', expired, expired ? '#f85149' : '#7ee787')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
          ${kpiCard('Filtro', filteredExperiments.length, '#bc8cff')}
          ${kpiCard('LIMS', (state.inventory || []).length, '#79c0ff')}
        </div>
        <div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.6px;">Plantillas de run</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${['induction', 'transformation', 'crispr', 'fermentation'].map(id => `<button class="lrc-template-btn" data-template="${id}" style="${btnGhost()}">${escapeHtml(EXPERIMENT_TEMPLATES[id].label)}</button>`).join('')}
        </div>
        <div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.6px;">Módulos rápidos</div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
          ${moduleButton('DOE', 'doe', '#bc8cff')}
          ${moduleButton('Placa', 'plate', '#bc8cff')}
          ${moduleButton('Stock', 'reagents', '#7ee787')}
          ${moduleButton('Resultados', 'results', '#7ee787')}
        </div>
        <div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.6px;margin-top:4px;">Cola de experimentos</div>
        <div id="lrcExpList" style="display:flex;flex-direction:column;gap:6px;"></div>
        <div style="font-size:11px;color:#6e7681;line-height:1.5;border-top:1px solid #21262d;padding-top:10px;">
          Pipeline: hipótesis → DOE → placa → LIMS → protocolo → ejecución → evidencia → decisión.
        </div>
      </div>
    `;
    const list = container.querySelector('#lrcExpList');
    if (filteredExperiments.length === 0) {
      list.innerHTML = `<div style="border:1px dashed #30363d;border-radius:10px;padding:14px;color:#8b949e;font-size:12px;text-align:center;">${state.experiments.length === 0 ? 'Sin experimentos. Crea el primero arriba.' : 'No hay resultados para el filtro actual.'}</div>`;
    } else {
      list.innerHTML = filteredExperiments.map(e => {
        const readiness = computeReadiness(e);
        const statusColor = ({
          planning:'#8b949e', ready:'#d29922', running:'#7ee787', done:'#79c0ff', aborted:'#f85149'
        })[e.status] || '#8b949e';
        return `
          <div class="lrc-item" data-id="${escapeHtml(e.id)}" style="border:1px solid #21262d;background:#0d1117;border-radius:10px;padding:9px 10px;cursor:pointer;display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="width:8px;height:8px;border-radius:50%;background:${statusColor};"></span>
              <span style="font-size:12px;font-weight:700;color:#e6edf3;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(e.title)}</span>
              <span style="font-size:10px;font-weight:800;color:${readiness.score >= 80 ? '#7ee787' : readiness.score >= 50 ? '#d29922' : '#f85149'};background:rgba(255,255,255,0.04);padding:2px 6px;border-radius:999px;">${readiness.score}%</span>
            </div>
            <div style="font-size:10px;color:#8b949e;display:flex;gap:8px;flex-wrap:wrap;">
              <span>${escapeHtml(e.metadata.organism || '—')}</span>
              <span>· ${escapeHtml(e.metadata.biosafety_level)}</span>
              <span>· ${escapeHtml(e.status)}</span>
              <span>· ${escapeHtml(e.control && e.control.phase || 'briefing')}</span>
            </div>
            <div style="font-size:10px;color:#6e7681;display:flex;justify-content:space-between;gap:8px;">
              <span>${escapeHtml(EXPERIMENT_TEMPLATES[e.control && e.control.template_id] ? EXPERIMENT_TEMPLATES[e.control.template_id].label : 'Custom')}</span>
              <span>${escapeHtml((e.metadata.scheduled_for || '').slice(0, 10) || 'sin fecha')}</span>
            </div>
          </div>`;
      }).join('');
      $$('.lrc-item', list).forEach(el => {
        el.addEventListener('click', () => openCenter(el.dataset.id));
      });
    }
    container.querySelector('#lrcFilterInput').addEventListener('input', e => {
      state.sidebarFilter = e.target.value || '';
      renderSidebar(container);
    });
    container.querySelector('#lrcNewBtn').addEventListener('click', async () => {
      const exp = blankExperiment();
      await persistExperiment(exp);
      renderSidebar(container);
      openCenter(exp.id);
    });
    container.querySelector('#lrcRefreshBtn').addEventListener('click', async () => {
      await refresh();
      toast('Lab Run Center sincronizado', 'success');
    });
    container.querySelector('#lrcDayBtn').addEventListener('click', () => {
      openWorkbenchSurface('day', state.activeId || (state.experiments[0] && state.experiments[0].id));
    });
    container.querySelector('#lrcWorkbenchBtn').addEventListener('click', () => {
      openWorkbenchSurface(resolveWorkbenchSurface(state.workbenchSurface), state.activeId || (state.experiments[0] && state.experiments[0].id));
    });
    bindTabAndToolLaunchers(container, state.experiments.find(e => e.id === state.activeId) || state.experiments[0] || blankExperiment());
    $$('.lrc-template-btn', container).forEach(btn => btn.addEventListener('click', async () => {
      const templateId = btn.dataset.template;
      const exp = blankExperiment({ template_id: templateId, title: EXPERIMENT_TEMPLATES[templateId].title });
      applyTemplate(exp, templateId);
      await persistExperiment(exp);
      renderSidebar(container);
      openCenter(exp.id);
      toast(`Plantilla aplicada: ${EXPERIMENT_TEMPLATES[templateId].label}`, 'success');
    }));
  }

  function kpiCard(label, value, color) {
    return `<div style="border:1px solid #21262d;background:#0d1117;border-radius:10px;padding:8px;">
      <div style="font-size:18px;font-weight:800;color:${color || '#e6edf3'};line-height:1.1;">${value}</div>
      <div style="font-size:10px;color:#8b949e;text-transform:uppercase;letter-spacing:0.5px;">${label}</div>
    </div>`;
  }

  function enterLabRunFullscreen(container) {
    if (!container || state.fullscreenRestore) return;
    const styleKeys = ['position', 'inset', 'zIndex', 'width', 'height', 'maxWidth', 'maxHeight', 'borderRadius', 'boxShadow'];
    state.fullscreenRestore = {
      style: styleKeys.reduce((acc, key) => {
        acc[key] = container.style[key] || '';
        return acc;
      }, {}),
    };
    container.dataset.labRunFullscreen = '1';
    container.style.position = 'fixed';
    container.style.inset = '0';
    container.style.zIndex = '9999';
    container.style.width = '100vw';
    container.style.height = '100vh';
    container.style.maxWidth = 'none';
    container.style.maxHeight = 'none';
    container.style.borderRadius = '0';
    container.style.boxShadow = '0 0 0 1px #21262d';
  }

  function exitLabRunFullscreen(container) {
    if (!container || !state.fullscreenRestore) return;
    Object.entries(state.fullscreenRestore.style || {}).forEach(([key, value]) => {
      container.style[key] = value;
    });
    delete container.dataset.labRunFullscreen;
    state.fullscreenRestore = null;
  }

  /* ─── center (full panel) ─────────────────────────────────────────────── */
  function openCenter(experimentId) {
    const container = document.getElementById('toolPanelContainer');
    if (!container) { log('toolPanelContainer no encontrado', 'error'); return; }
    const previousActiveId = state.activeId;

    let exp = experimentId ? state.experiments.find(e => e.id === experimentId) : null;
    if (!exp && state.experiments.length) exp = state.experiments[0];
    if (!exp) {
      exp = blankExperiment();
      state.experiments.push(exp);
    }
    state.activeId = exp.id;
    state.centerOpen = true;
    state.activeTab = 'workbench';
    state.workbenchSurface = resolveWorkbenchSurface(state.workbenchSurface);
    if (previousActiveId && previousActiveId !== exp.id) state.workbenchConsoleOutput = '';

    // hide welcome / editor like ToolPanels.openPanel does
    const ws = document.getElementById('welcomeScreen'); if (ws) ws.style.display = 'none';
    const ed = document.getElementById('editorContainer'); if (ed) ed.style.display = 'none';
    container.style.display = 'flex';
    enterLabRunFullscreen(container);

    container.innerHTML = `
      <div class="tp-header">
        <span class="tp-icon">🧫</span>
        <span class="tp-title">Lab Run Center · ${escapeHtml(exp.title)}</span>
        <span class="tp-badge">SynBio Studio</span>
        <div style="margin-left:auto;display:flex;align-items:center;gap:8px;">
          <button id="lrcBackBtn" title="Volver a SynBio Studio" style="border:1px solid rgba(248,81,73,0.8);background:#f85149;color:#ffffff;border-radius:10px;padding:9px 16px;font-size:13px;font-weight:900;cursor:pointer;box-shadow:0 0 0 2px rgba(248,81,73,0.16);">← Volver a SynBio Studio</button>
          <button class="tp-close" id="lrcCloseBtn" title="Cerrar">&times;</button>
        </div>
      </div>
      <div class="tp-body" style="display:flex;flex-direction:column;min-height:0;overflow:hidden;">
        <div id="lrcToolbar" style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #21262d;background:#0d1117;flex-wrap:wrap;">
          <input id="lrcTitle" type="text" value="${escapeHtml(exp.title)}" style="flex:1;min-width:240px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:13px;font-weight:600;">
          <select id="lrcStatus" style="border:1px solid #30363d;background:#0d1117;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:12px;">
            ${['planning','ready','running','done','aborted'].map(s => `<option value="${s}" ${exp.status===s?'selected':''}>${s}</option>`).join('')}
          </select>
          <button id="lrcSaveBtn" style="border:1px solid rgba(46,160,67,0.5);background:rgba(46,160,67,0.18);color:#7ee787;border-radius:8px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;">Guardar</button>
          <button id="lrcDuplicateBtn" style="${btnGhost()}">Duplicar</button>
          <button id="lrcExportBtn" style="${btnGhost()}">Export JSON</button>
          <button id="lrcRunSheetBtn" style="${btnGhost()}">Run sheet</button>
          <button id="lrcNotebookBtn" style="${btnGhost()}">Abrir ELN</button>
          <button id="lrcCopilotBtn" style="${btnGhost()}">Copilot</button>
          <button id="lrcDeleteBtn" style="border:1px solid rgba(248,81,73,0.45);background:rgba(248,81,73,0.12);color:#f85149;border-radius:8px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;">Eliminar</button>
        </div>
        <div id="lrcSummaryStrip" style="display:flex;gap:10px;align-items:stretch;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #21262d;background:linear-gradient(180deg, rgba(17,24,39,0.95), rgba(1,4,9,0.95));flex-wrap:wrap;"></div>
        ${exp.metadata.host_context ? `<div class="lrc-host-context" style="padding:10px 16px;border-bottom:1px solid #36566b;background:#122a3b;color:#dbf5f0;"><strong>${escapeHtml(exp.metadata.host_context.organism.name)}</strong> · ${escapeHtml(exp.metadata.host_context.organism.desc)}<br><span>${escapeHtml(exp.metadata.host_context.brief.readout)} · ${escapeHtml(exp.metadata.host_context.brief.unit)} · ${escapeHtml(exp.metadata.host_context.settings.template.toUpperCase())} · ${escapeHtml(exp.metadata.host_context.settings.compartment)}</span></div>` : ''}
        <div id="lrcTabBody" style="flex:1;overflow:auto;padding:16px;background:#010409;"></div>
      </div>
    `;
    const titleInput = container.querySelector('#lrcTitle');
    const statusSelect = container.querySelector('#lrcStatus');
    titleInput.addEventListener('input', e => {
      exp.title = e.target.value.trim() || 'Sin título';
      const titleNode = container.querySelector('.tp-title');
      if (titleNode) titleNode.textContent = 'Lab Run Center · ' + exp.title;
    });
    statusSelect.addEventListener('change', e => {
      exp.status = e.target.value;
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
    container.querySelector('#lrcBackBtn').addEventListener('click', closeCenter);
    container.querySelector('#lrcCloseBtn').addEventListener('click', closeCenter);
    container.querySelector('#lrcSaveBtn').addEventListener('click', async () => {
      syncToolbarDraft(container, exp);
      const res = await persistExperiment(exp);
      if (res && res.ok !== false) toast('Experimento guardado', 'success');
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      renderChrome(exp);
    });
    container.querySelector('#lrcDuplicateBtn').addEventListener('click', async () => {
      syncToolbarDraft(container, exp);
      const cloned = cloneExperiment(exp);
      await persistExperiment(cloned);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      openCenter(cloned.id);
      toast('Experimento duplicado', 'success');
    });
    container.querySelector('#lrcExportBtn').addEventListener('click', async () => {
      syncToolbarDraft(container, exp);
      await copyText(JSON.stringify(exp, null, 2), 'Experimento copiado como JSON');
      track('lab_run_center_export_json', { experiment_id: exp.id });
    });
    container.querySelector('#lrcRunSheetBtn').addEventListener('click', async () => {
      syncToolbarDraft(container, exp);
      await copyText(runSheetMarkdown(exp), 'Run sheet copiado en Markdown');
      track('lab_run_center_export_run_sheet', { experiment_id: exp.id });
    });
    container.querySelector('#lrcNotebookBtn').addEventListener('click', () => {
      syncToolbarDraft(container, exp);
      openTool('ELN Manager', {
        title: exp.title,
        experimentId: exp.id,
        hypothesis: exp.hypothesis.statement,
        projectCode: exp.metadata.project_code,
      });
    });
    container.querySelector('#lrcCopilotBtn').addEventListener('click', () => {
      syncToolbarDraft(container, exp);
      openTool('Scientific Copilot', {
        title: exp.title,
        experimentId: exp.id,
        hypothesis: exp.hypothesis.statement,
        successMetric: exp.hypothesis.success_metric,
        nextAction: computeReadiness(exp).nextAction,
      });
    });
    container.querySelector('#lrcDeleteBtn').addEventListener('click', async () => {
      if (!confirm('¿Eliminar este experimento? Esta acción no se puede deshacer.')) return;
      await deleteExperiment(exp.id);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      closeCenter();
    });
    renderChrome(exp);
    renderActiveTab(exp);

    track('lab_run_center_opened', { id: exp.id });
  }

  function closeCenter() {
    const container = document.getElementById('toolPanelContainer');
    if (!container) return;
    exitLabRunFullscreen(container);
    container.style.display = 'none';
    container.innerHTML = '';
    state.centerOpen = false;
    const appState = window._synbioState || {};
    const workspaceMode = appState.workspaceMode;
    if ((workspaceMode === 'build' || workspaceMode === 'analysis') && typeof window.showWorkspacePerspective === 'function') {
      window.showWorkspacePerspective(workspaceMode); return;
    }
    if (appState.mainView === 'canvas' && typeof window._synbioAPI?.switchToCanvasView === 'function') {
      window._synbioAPI.switchToCanvasView(); return;
    }
    if (typeof window._synbioAPI?.switchToEditorView === 'function') {
      window._synbioAPI.switchToEditorView(); return;
    }
    const ws = document.getElementById('welcomeScreen');
    const ed = document.getElementById('editorContainer');
    const canvas = document.getElementById('circuitCanvasContainer');
    if (canvas) canvas.style.display = 'none';
    if (ed) ed.style.display = window._editorHasFile ? 'block' : 'none';
    if (ws) ws.style.display = window._editorHasFile ? 'none' : '';
  }

  function renderActiveTab(exp) {
    const body = document.getElementById('lrcTabBody');
    if (!body) return;
    renderOperationsWorkbench(body, exp);
    renderChrome(exp);
  }

  /* ─── tab: operations workbench ──────────────────────────────────────── */
  function renderOperationsWorkbench(body, exp) {
    const readiness = computeReadiness(exp);
    const todayIso = new Date().toISOString().slice(0, 10);
    const allDayItems = collectDayItems(todayIso);
    const dayItems = allDayItems.filter(item => item.experiment.id === exp.id);
    const activeRuns = state.experiments
      .filter(item => ['ready', 'running', 'planning'].includes(item.status))
      .sort((a, b) => (b.metadata.updated_at || '').localeCompare(a.metadata.updated_at || ''))
      .slice(0, 8);
    const scoreTone = readiness.score >= 80 ? '#7ee787' : readiness.score >= 50 ? '#d29922' : '#f85149';
    const sectionDefs = [
      { id: 'command', label: 'Command', desc: 'Cola, prioridades, bloqueos y decisión operativa' },
      { id: 'protocol', label: 'Protocol', desc: 'Checklist ejecutable, instrumentación y preflight' },
      { id: 'materials', label: 'Materials', desc: 'Muestras, stock, lotes y trazabilidad ligada al run' },
      { id: 'schedule', label: 'Schedule', desc: 'Agenda del día, bookings y run queue del laboratorio' },
      { id: 'data', label: 'Data Capture', desc: 'Resultados, QC, desviaciones y criterio de aceptación' },
      { id: 'compliance', label: 'Compliance', desc: 'Bioseguridad, auditoría, firma y reporting reproducible' },
    ];
    if (!sectionDefs.some(section => section.id === state.workbenchSection)) state.workbenchSection = 'command';
    const activeSection = sectionDefs.find(section => section.id === state.workbenchSection) || sectionDefs[0];
    const activeSurfaceId = resolveWorkbenchSurface(state.workbenchSurface);
    const activeSurface = getWorkbenchSurfaceMeta(activeSurfaceId);
    const surfaceToneMap = {
      overview: '#58a6ff',
      hypothesis: '#79c0ff',
      doe: '#bc8cff',
      plate: '#bc8cff',
      samples: '#79c0ff',
      reagents: '#7ee787',
      protocol: '#d29922',
      calendar: '#ffa657',
      day: '#58a6ff',
      lineage: '#79c0ff',
      results: '#7ee787',
      biosafety: '#f85149',
    };
    const consolePreview = state.workbenchConsoleOutput || operationsBriefMarkdown(exp);

    const chip = (label, tone) => `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid ${tone || '#30363d'};background:#0d1117;color:${tone || '#c9d1d9'};border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800;letter-spacing:0.35px;text-transform:uppercase;white-space:nowrap;">${escapeHtml(label)}</span>`;
    const compactStat = (label, value, tone) => `<div style="border:1px solid #21262d;background:#010409;border-radius:8px;padding:8px 10px;display:grid;gap:4px;min-width:0;">
      <div style="font-size:10px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
      <div style="font-size:14px;font-weight:800;color:${tone || '#e6edf3'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(String(value))}</div>
    </div>`;
    const kvRow = (label, value, tone) => `<div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:10px;align-items:start;">
      <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
      <div style="font-size:12px;color:${tone || '#c9d1d9'};line-height:1.45;word-break:break-word;">${escapeHtml(value || '—')}</div>
    </div>`;
    const rawRow = (label, html) => `<div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:10px;align-items:start;">
      <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(label)}</div>
      <div style="font-size:12px;color:#c9d1d9;line-height:1.45;word-break:break-word;">${html}</div>
    </div>`;
    const blockPanel = (title, innerHtml, footerHtml) => `<section style="border:1px solid #21262d;border-radius:10px;background:#0b0f14;overflow:hidden;min-width:0;">
      <div style="padding:10px 12px;border-bottom:1px solid #21262d;background:#0f141b;font-size:11px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.55px;">${escapeHtml(title)}</div>
      <div style="padding:12px;display:grid;gap:10px;">${innerHtml}</div>
      ${footerHtml ? `<div style="padding:10px 12px;border-top:1px solid #21262d;background:#0a0e13;">${footerHtml}</div>` : ''}
    </section>`;
    const denseTable = (headers, rows, emptyMessage) => `<div style="border:1px solid #21262d;border-radius:8px;overflow:hidden;background:#010409;">
      <table style="width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed;">
        <thead>
          <tr>
            ${headers.map(header => `<th style="text-align:left;padding:8px 10px;background:#111720;color:#8b949e;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.45px;border-bottom:1px solid #21262d;">${escapeHtml(header)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.length ? rows.map(row => `<tr>${row.map(cell => `<td style="padding:8px 10px;border-top:1px solid #161b22;color:#c9d1d9;vertical-align:top;line-height:1.4;overflow-wrap:anywhere;">${cell}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" style="padding:12px;color:#8b949e;">${escapeHtml(emptyMessage)}</td></tr>`}
        </tbody>
      </table>
    </div>`;
    const statusButtonStyle = (tone) => `border:1px solid ${tone};background:#0d1117;color:${tone};border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800;cursor:pointer;text-transform:uppercase;letter-spacing:0.35px;white-space:nowrap;`;
    const railButton = section => {
      const active = state.workbenchSection === section.id;
      return `<button data-ow-section="${escapeHtml(section.id)}" style="border:1px solid ${active ? '#2f81f7' : '#21262d'};background:${active ? '#0d1c2d' : '#0b0f14'};color:${active ? '#f0f6fc' : '#c9d1d9'};border-radius:10px;padding:10px 12px;text-align:left;cursor:pointer;display:grid;gap:4px;">
        <span style="font-size:12px;font-weight:800;">${escapeHtml(section.label)}</span>
        <span style="font-size:11px;color:${active ? '#9ecbff' : '#6e7681'};line-height:1.35;">${escapeHtml(section.desc)}</span>
      </button>`;
    };
    const quickButton = (id, label, primary) => `<button id="${id}" style="${primary ? btnPrimary() : btnGhost()}width:100%;text-align:left;">${escapeHtml(label)}</button>`;
    const toolbeltHtml = workbenchToolbelt().map(item => `<button ${item.tool ? `data-lrc-tool-launch="${escapeHtml(item.tool)}"` : `data-lrc-tab-jump="${escapeHtml(item.tab)}"`} style="border:1px solid #21262d;background:#0a0e13;color:#e6edf3;border-left:3px solid ${item.tone || '#30363d'};border-radius:8px;padding:8px 9px;text-align:left;cursor:pointer;display:grid;gap:3px;min-height:48px;">
      <span style="font-size:10px;color:${item.tone || '#8b949e'};font-weight:900;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(item.group)}</span>
      <span style="font-size:12px;font-weight:800;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.label)}</span>
    </button>`).join('');
    const workbenchCommands = [
      { id: 'save', group: 'Run', label: 'Guardar experimento', desc: 'Persistir el estado actual del run.' },
      { id: 'duplicate', group: 'Run', label: 'Duplicar run', desc: 'Clonar el experimento para iterar condiciones.' },
      { id: 'mark-ready', group: 'Run', label: 'Promover a ready', desc: 'Congelar diseño y pasar a ready.' },
      { id: 'start-run', group: 'Run', label: 'Iniciar ejecución', desc: 'Cambiar a estado running y abrir ejecución.' },
      { id: 'reserve-all', group: 'LIMS', label: 'Reservar stock', desc: 'Reservar todos los reactivos del run.' },
      { id: 'release-all', group: 'LIMS', label: 'Liberar stock', desc: 'Desmarcar reservas para reprocesar el plan.' },
      { id: 'seed-calendar', group: 'Schedule', label: 'Sembrar calendario', desc: 'Generar agenda desde el protocolo.' },
      { id: 'create-qc', group: 'QC', label: 'Crear QC base', desc: 'Sembrar criterios de aceptación iniciales.' },
      { id: 'copy-brief', group: 'Reports', label: 'Copiar brief', desc: 'Preparar un resumen operativo del run.' },
      { id: 'copy-run-sheet', group: 'Reports', label: 'Run sheet', desc: 'Emitir hoja de ejecución en Markdown.' },
      { id: 'copy-handoff', group: 'Reports', label: 'Handoff', desc: 'Preparar relevo de turno del día.' },
      { id: 'copy-json', group: 'Reports', label: 'Export JSON', desc: 'Copiar el experimento serializado.' },
      { tool: 'ELN Manager', group: 'ELN', label: 'Abrir ELN', desc: 'Entrar al cuaderno electrónico asociado.' },
      { tool: 'Experiment Logger', group: 'ELN', label: 'Experiment Logger', desc: 'Registrar actividad y notas rápidas.' },
      { tool: 'Scientific Copilot', group: 'AI', label: 'Scientific Copilot', desc: 'Pedir soporte científico contextual.' },
      { tool: 'Results Hub', group: 'Data', label: 'Results Hub', desc: 'Importar, revisar QC y decidir.' },
      { tab: 'protocol', group: 'Surface', label: 'Abrir protocolo', desc: 'Editar pasos, checks y equipo.' },
      { tab: 'samples', group: 'Surface', label: 'Abrir muestras', desc: 'Gestionar el manifiesto y wells.' },
      { tab: 'reagents', group: 'Surface', label: 'Abrir stock', desc: 'Revisar lotes, batches y uso.' },
      { tab: 'calendar', group: 'Surface', label: 'Abrir calendario', desc: 'Planificar día, incubaciones y mediciones.' },
      { tab: 'results', group: 'Surface', label: 'Abrir resultados', desc: 'Cerrar QC, desviaciones y conclusión.' },
      { tab: 'biosafety', group: 'Surface', label: 'Abrir bioseguridad', desc: 'Firmas, riesgo y dossier QA.' },
    ];
    const commandFilter = (state.workbenchCommandFilter || '').trim().toLowerCase();
    const filteredCommands = workbenchCommands.filter(command => {
      if (!commandFilter) return true;
      return [command.group, command.label, command.desc].join(' ').toLowerCase().includes(commandFilter);
    });
    const commandCardsHtml = filteredCommands.map(command => {
      const tone = ({ Run: '#58a6ff', LIMS: '#7ee787', Schedule: '#ffa657', QC: '#7ee787', Reports: '#d2a8ff', ELN: '#79c0ff', AI: '#58a6ff', Data: '#bc8cff', Surface: '#d29922' })[command.group] || '#30363d';
      const attr = command.id ? `data-ow-command="${escapeHtml(command.id)}"` : command.tool ? `data-lrc-tool-launch="${escapeHtml(command.tool)}"` : `data-lrc-tab-jump="${escapeHtml(command.tab)}"`;
      return `<button ${attr} style="border:1px solid #21262d;background:#0a0e13;border-radius:10px;padding:10px 11px;display:grid;gap:4px;text-align:left;cursor:pointer;border-left:3px solid ${tone};">
        <span style="font-size:10px;font-weight:900;color:${tone};text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(command.group)}</span>
        <span style="font-size:12px;font-weight:800;color:#f0f6fc;line-height:1.25;">${escapeHtml(command.label)}</span>
        <span style="font-size:11px;color:#8b949e;line-height:1.4;">${escapeHtml(command.desc)}</span>
      </button>`;
    }).join('');
    const stageCards = [
      {
        title: 'Design freeze',
        tone: '#58a6ff',
        items: [
          `${readiness.checks.find(check => check.label === 'Hipótesis definida')?.ok ? 'OK' : 'OPEN'} · hipótesis y métrica`,
          `${(exp.doe.runs || []).length} DOE runs generados`,
          `${Object.keys(exp.plate.wells || {}).length} wells asignados`,
        ],
      },
      {
        title: 'Prep / LIMS',
        tone: '#7ee787',
        items: [
          `${(exp.samples || []).length} muestras trazables`,
          `${readiness.reservedCount}/${readiness.totalReagents} reactivos reservados`,
          `${(exp.protocol_link.equipment_checks || []).length} checks de equipo`,
        ],
      },
      {
        title: 'Execution',
        tone: '#ffa657',
        items: [
          `${(exp.protocol_link.steps || []).filter(step => step.status === 'done').length}/${(exp.protocol_link.steps || []).length} pasos cerrados`,
          `${dayItems.length} items de agenda hoy`,
          `estado actual: ${exp.status || 'planning'}`,
        ],
      },
      {
        title: 'Decision',
        tone: '#d2a8ff',
        items: [
          `${(exp.results.acceptance_criteria || []).length} criterios QC`,
          `${(exp.results.deviations || []).length} desviaciones`,
          `decisión: ${exp.results.decision || 'pending'}`,
        ],
      },
    ].map(stage => `<div style="border:1px solid #21262d;background:#0a0e13;border-radius:10px;padding:10px 11px;display:grid;gap:7px;border-top:3px solid ${stage.tone};">
      <div style="font-size:11px;font-weight:900;color:${stage.tone};text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(stage.title)}</div>
      <div style="display:grid;gap:6px;">${stage.items.map(item => `<div style="font-size:12px;color:#c9d1d9;line-height:1.4;">${escapeHtml(item)}</div>`).join('')}</div>
    </div>`).join('');
    const operationalFeedHtml = [
      { label: 'Readiness', text: `${readiness.score}% · ${readiness.nextAction}` },
      { label: 'Protocol', text: `${(exp.protocol_link.steps || []).length} pasos · ${estimateProtocolMinutes(exp)} min estimados · ${(exp.protocol_link.equipment || []).length} equipos` },
      { label: 'Inventory', text: `${(exp.reagents || []).length} reactivos planificados · ${readiness.reservedCount} reservados` },
      { label: 'Data', text: `${(exp.results.imports || []).length} imports · ${(exp.results.metrics || []).length} métricas · ${(exp.results.acceptance_criteria || []).length} checks QC` },
      { label: 'Compliance', text: `${exp.biosafety.approved_at ? 'firma registrada' : 'firma pendiente'} · ${exp.biosafety.risk_assessment_signed ? 'risk assessment firmado' : 'risk assessment abierto'}` },
      { label: 'Updated', text: `${dayLabel(exp.metadata.updated_at)} · owner ${exp.control.run_owner || localUser()}` },
    ].map(item => `<div style="display:grid;grid-template-columns:88px minmax(0,1fr);gap:10px;align-items:start;padding:8px 0;border-top:1px solid #161b22;">
      <div style="font-size:10px;color:#6e7681;text-transform:uppercase;letter-spacing:0.45px;">${escapeHtml(item.label)}</div>
      <div style="font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(item.text)}</div>
    </div>`).join('');
    const cycleValue = (value, order) => {
      const index = order.indexOf(value);
      return order[(index + 1 + order.length) % order.length] || order[0];
    };

    const stepRows = (exp.protocol_link.steps || []).map((step, index) => {
      const status = step.status || 'todo';
      const tone = status === 'done' ? '#7ee787' : status === 'in_progress' ? '#79c0ff' : '#8b949e';
      return [
        `<button data-ow-step-toggle="${index}" style="${statusButtonStyle(tone)}">${escapeHtml(status.replace('_', ' '))}</button>`,
        `<div style="font-weight:700;color:#e6edf3;">${escapeHtml(step.step || `Paso ${index + 1}`)}</div>`,
        escapeHtml(step.instrument || 'manual'),
        escapeHtml(`${parseFloat(step.duration_min) || 0} min`),
      ];
    });
    const equipmentRows = (exp.protocol_link.equipment_checks || []).map((check, index) => {
      const status = check.status || 'pending';
      const tone = status === 'ready' || status === 'ok' ? '#7ee787' : '#d29922';
      return [
        `<button data-ow-equipment-toggle="${index}" style="${statusButtonStyle(tone)}">${escapeHtml(status)}</button>`,
        escapeHtml(check.equipment || 'equipo'),
        escapeHtml(check.check || 'check'),
        escapeHtml(dayLabel(check.due_at)),
      ];
    });
    const sampleRows = (exp.samples || []).map(sample => [
      escapeHtml(sampleDisplayName(sample)),
      escapeHtml(sample.condition || sample.type || 'sample'),
      escapeHtml(sample.well || '—'),
      escapeHtml(sample.location || 'sin ubicación'),
      escapeHtml(sample.status || 'planned'),
    ]);
    const reagentRows = (exp.reagents || []).map((reagent, index) => [
      `<button data-ow-reagent-toggle="${index}" style="${statusButtonStyle(reagent.reserved ? '#7ee787' : '#d29922')}">${reagent.reserved ? 'reservado' : 'pendiente'}</button>`,
      escapeHtml(reagent.name || 'reagente'),
      escapeHtml(`${reagent.qty_needed || 0} ${reagent.unit || ''}`.trim() || '0'),
      escapeHtml(reagent.batch_id || reagent.sku || 'sin lote'),
    ]);
    const lineageRows = (exp.lineage || []).map(item => [
      escapeHtml(item.from || 'origen'),
      escapeHtml(item.to || 'destino'),
      escapeHtml(item.kind || 'link'),
      escapeHtml(dayLabel(item.when)),
      escapeHtml(item.note || '—'),
    ]);
    const agendaRows = dayItems.map(item => [
      escapeHtml(dayLabel(item.when)),
      chip(item.status || 'todo', statusColor(item.status)),
      escapeHtml(item.title || 'tarea'),
      escapeHtml(item.owner || localUser()),
    ]);
    const queueRows = activeRuns.map(run => {
      const score = computeReadiness(run).score;
      const tone = score >= 80 ? '#7ee787' : score >= 50 ? '#d29922' : '#f85149';
      return [
        `<button data-ow-open="${escapeHtml(run.id)}" style="border:0;background:transparent;color:#79c0ff;padding:0;cursor:pointer;font:inherit;text-align:left;">${escapeHtml(run.title)}</button>`,
        chip(run.status || 'planning', statusColor(run.status)),
        escapeHtml(run.control.phase || 'briefing'),
        `<span style="color:${tone};font-weight:800;">${score}%</span>`,
      ];
    });
    const acceptanceRows = (exp.results.acceptance_criteria || []).map(item => {
      const tone = item.status === 'pass' ? '#7ee787' : item.status === 'fail' ? '#f85149' : '#d29922';
      return [
        chip(item.status || 'pending', tone),
        escapeHtml(item.name || 'criterio'),
        escapeHtml(item.threshold || 'sin umbral'),
      ];
    });
    const deviationRows = (exp.results.deviations || []).map(item => [
      chip(item.severity || 'minor', item.severity === 'major' || item.severity === 'critical' ? '#f85149' : '#d29922'),
      escapeHtml(item.kind || 'other'),
      escapeHtml(item.description || 'sin descripción'),
    ]);
    const metricRows = (exp.results.metrics || []).map((item, index) => [
      escapeHtml(item.name || item.metric || `metric_${index + 1}`),
      escapeHtml(item.value != null ? String(item.value) : '—'),
      escapeHtml(item.unit || item.kind || '—'),
    ]);
    const importRows = (exp.results.imports || []).map((item, index) => [
      escapeHtml(item.kind || item.type || `import_${index + 1}`),
      escapeHtml(item.name || item.file || item.path || 'archivo'),
      escapeHtml(dayLabel(item.when || item.imported_at || '')),
    ]);
    const blockersHtml = readiness.blockers.length
      ? `<div style="display:grid;gap:8px;">${readiness.blockers.map(blocker => `<div style="border:1px solid #30363d;border-radius:8px;padding:9px 10px;background:#010409;font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(blocker)}</div>`).join('')}</div>`
      : `<div style="border:1px solid rgba(46,160,67,0.35);border-radius:8px;padding:10px;background:rgba(46,160,67,0.08);font-size:12px;color:#7ee787;line-height:1.45;">Sin bloqueos operativos. El run puede avanzar con la siguiente acción definida.</div>`;
    const nextActionsHtml = (exp.results.next_actions || []).length
      ? `<div style="display:grid;gap:8px;">${exp.results.next_actions.map((item, index) => `<div style="display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;align-items:start;"><div style="font-size:11px;color:#6e7681;">${index + 1}</div><div style="font-size:12px;color:#c9d1d9;line-height:1.45;">${escapeHtml(item)}</div></div>`).join('')}</div>`
      : `<div style="font-size:12px;color:#8b949e;line-height:1.5;">Define los siguientes pasos tras resultados, QA o revisión del PI.</div>`;

    const plate = ensurePlateModel(exp);
    const plateWells = plate.wells;
    const wellIds = plateWellIds(plate.format);
    const sampleByWell = sampleByWellMap(exp);
    const activeWell = selectedPlateWell(exp);
    const activeWellSnapshot = wellSnapshot(exp, activeWell);
    const nextFreeWell = wellIds.find(well => !plateWells[well] && !sampleByWell.has(well)) || '';
    const wellsAssigned = wellIds.filter(well => plateWells[well] || sampleByWell.has(well)).length;
    const barcodeSamples = (exp.samples || []).filter(sample => sample.barcode || sample.sample_id).length;
    const equipmentReadyCount = (exp.protocol_link.equipment_checks || []).filter(item => ['ready', 'ok', 'done'].includes(item.status)).length;
    const equipmentTotal = (exp.protocol_link.equipment || []).length || (exp.protocol_link.equipment_checks || []).length;
    const stockReadyCount = (exp.reagents || []).filter(item => item.reserved).length;
    const qcClosedCount = (exp.results.acceptance_criteria || []).filter(item => ['pass', 'fail'].includes(item.status)).length;
    const labOpsStats = [
      compactStat('Barcode coverage', `${barcodeSamples}/${(exp.samples || []).length}`, barcodeSamples === (exp.samples || []).length && barcodeSamples ? '#7ee787' : '#d29922'),
      compactStat('Plate occupancy', `${wellsAssigned}/96`, wellsAssigned ? '#79c0ff' : '#8b949e'),
      compactStat('Stock picklist', `${stockReadyCount}/${(exp.reagents || []).length}`, stockReadyCount === (exp.reagents || []).length && stockReadyCount ? '#7ee787' : '#d29922'),
      compactStat('Instrument preflight', `${equipmentReadyCount}/${equipmentTotal}`, equipmentReadyCount === equipmentTotal && equipmentTotal ? '#7ee787' : '#d29922'),
      compactStat('QC gates', `${qcClosedCount}/${(exp.results.acceptance_criteria || []).length}`, qcClosedCount ? '#7ee787' : '#d29922'),
      compactStat('Audit status', exp.biosafety.audit_hash ? 'signed' : 'open', exp.biosafety.audit_hash ? '#7ee787' : '#f85149'),
    ].join('');
    const wellGridHtml = wellIds.map(well => {
      const sample = sampleByWell.get(well);
      const plateEntry = plateWells[well];
      const occupied = !!(sample || plateEntry);
      const selected = well === activeWell;
      const label = sampleDisplayName(sample || plateEntry || {});
      return `<button data-ow-well="${escapeHtml(well)}" aria-pressed="${selected ? 'true' : 'false'}" title="${escapeHtml(occupied ? `${well} · ${label}` : `${well} libre`)}" style="border:1px solid ${selected ? '#7ee787' : occupied ? '#2f81f7' : '#21262d'};background:${selected ? 'rgba(46,160,67,0.18)' : occupied ? '#0d1c2d' : '#010409'};color:${selected ? '#7ee787' : occupied ? '#9ecbff' : '#6e7681'};border-radius:4px;aspect-ratio:1/1;font-size:9px;font-weight:800;cursor:pointer;padding:0;box-shadow:${selected ? '0 0 0 2px rgba(46,160,67,0.18)' : 'none'};">${escapeHtml(well)}</button>`;
    }).join('');
    const activeWellLines = [
      `Well: ${activeWell || 'sin selección'}`,
      `Estado: ${activeWellSnapshot.status}`,
      `Muestra: ${activeWellSnapshot.label}`,
      activeWellSnapshot.condition ? `Condición: ${activeWellSnapshot.condition}` : '',
    ].filter(Boolean).join('\n');
    const wellInspectorHtml = `
      <div id="ow-selected-well" data-ow-selected-well="${escapeHtml(activeWell || '')}" style="border:1px solid ${activeWellSnapshot.occupied ? '#2f81f7' : '#30363d'};background:${activeWellSnapshot.occupied ? 'rgba(31,111,235,0.10)' : '#0d1117'};border-radius:10px;padding:10px;display:grid;gap:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div>
            <div style="font-size:10px;color:#8b949e;text-transform:uppercase;letter-spacing:.55px;font-weight:900;">Well seleccionado</div>
            <div style="font-size:18px;font-weight:900;color:${activeWellSnapshot.occupied ? '#9ecbff' : '#7ee787'};line-height:1.15;">${escapeHtml(activeWell || '—')}</div>
          </div>
          ${chip(activeWellSnapshot.status, activeWellSnapshot.occupied ? '#79c0ff' : '#8b949e')}
        </div>
        <pre style="margin:0;white-space:pre-wrap;background:#010409;border:1px solid #21262d;border-radius:8px;padding:8px;color:#c9d1d9;font-size:11px;line-height:1.4;min-height:64px;">${escapeHtml(activeWellLines)}</pre>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;">
          <button id="ow-assign-selected-well" style="${btnPrimary()}padding:7px 8px;font-size:10px;">Asignar ID</button>
          <button id="ow-cycle-selected-well" style="${btnGhost()}padding:7px 8px;font-size:10px;">Ciclo estado</button>
          <button id="ow-clear-selected-well" style="${btnGhost()}padding:7px 8px;font-size:10px;border-color:rgba(248,81,73,.45);color:#f85149;">Limpiar</button>
        </div>
      </div>`;
    const equipmentMiniHtml = ((exp.protocol_link.equipment || []).length ? exp.protocol_link.equipment : ['Manual bench']).slice(0, 6).map(name => {
      const check = (exp.protocol_link.equipment_checks || []).find(item => item.equipment === name);
      const ready = check && ['ready', 'ok', 'done'].includes(check.status);
      return `<button data-ow-preflight-one="${escapeHtml(name)}" style="border:1px solid ${ready ? 'rgba(46,160,67,.55)' : '#30363d'};background:${ready ? 'rgba(46,160,67,.09)' : '#010409'};color:${ready ? '#7ee787' : '#c9d1d9'};border-radius:8px;padding:8px 9px;text-align:left;font-size:11px;font-weight:800;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</button>`;
    }).join('');
    const professionalOpsHtml = blockPanel('Professional LabOps console', `
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,.62fr);gap:12px;align-items:start;">
        <div style="display:grid;gap:10px;">
          <div style="display:grid;grid-template-columns:1.2fr .9fr .45fr auto auto;gap:8px;align-items:end;">
            ${labeledField('Barcode / ID', `<input id="ow-barcode-input" value="" placeholder="Escanea muestra, lote o tubo" style="${ip()}">`)}
            ${labeledField('Ubicación', `<input id="ow-location-input" value="${escapeHtml(activeWell ? `Plate A · ${activeWell}` : nextFreeWell ? `Plate A · ${nextFreeWell}` : 'Bench intake')}" style="${ip()}">`)}
            ${labeledField('Qty', `<input id="ow-quantity-input" type="number" value="1" min="0" step="0.1" style="${ip()}">`)}
            <button id="ow-scan-sample" style="${btnPrimary()}height:34px;">Registrar muestra</button>
            <button id="ow-scan-reagent" style="${btnGhost()}height:34px;">Registrar lote</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;">${labOpsStats}</div>
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;">
            <button id="ow-labops-autoplate" style="${btnGhost()}">Auto-asignar placa</button>
            <button id="ow-labops-picklist" style="${btnGhost()}">Cerrar picklist</button>
            <button id="ow-labops-preflight" style="${btnGhost()}">Preflight instrumentos</button>
            <button id="ow-labops-capture-data" style="${btnGhost()}">Crear slot datos</button>
            <button id="ow-labops-qc" style="${btnGhost()}">Gates QC</button>
            <button id="ow-labops-deviation" style="${btnGhost()}">Desviación</button>
            <button id="ow-labops-sign" style="${btnPrimary()}">Firma QA</button>
            <button id="ow-labops-ebr" style="${btnPrimary()}">eBR batch record</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;">${equipmentMiniHtml}</div>
        </div>
        <div style="border:1px solid #21262d;background:#010409;border-radius:10px;padding:10px;display:grid;gap:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:.55px;font-weight:900;">96-well live map</div><div style="font-size:11px;color:#6e7681;">${nextFreeWell ? `siguiente ${escapeHtml(nextFreeWell)}` : 'placa llena'}</div></div>
          <div style="display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:3px;">${wellGridHtml}</div>
          ${wellInspectorHtml}
        </div>
      </div>
    `);

    let sectionContent = '';
    switch (state.workbenchSection) {
      case 'protocol':
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Execution checklist', `
              ${denseTable(['Estado', 'Paso', 'Instrumento', 'Duración'], stepRows, 'Añade pasos al protocolo para ejecutar el run desde aquí.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Abrir protocolo', 'protocol', '#d29922')}${toolLaunchButton('Opentrons Control', 'Opentrons Control', '#ffa657')}${toolLaunchButton('Protocol Generator', 'Protocol Generator', '#d29922')}</div>`)}
            ${blockPanel('Equipment / scheduler', `
              ${denseTable(['Estado', 'Equipo', 'Check', 'Due'], equipmentRows, 'No hay checks de instrumentación definidos.')}
              ${rawRow('Inventario equipo', (exp.protocol_link.equipment || []).length ? (exp.protocol_link.equipment || []).map(item => chip(item, '#79c0ff')).join(' ') : '<span style="color:#8b949e;">Sin equipos asignados</span>')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Calendario', 'calendar', '#ffa657')}${moduleButton('Día de lab', 'day', '#58a6ff')}</div>`)}
          </div>
          <div style="margin-top:14px;">
            ${blockPanel('Protocol provenance', `
              ${kvRow('Título protocolo', protocolTitleLabel(exp))}
              ${kvRow('Template', exp.control.template_id || 'blank')}
              ${kvRow('Última actualización', dayLabel(exp.metadata.updated_at))}
              ${kvRow('Tiempo estimado', `${estimateProtocolMinutes(exp)} min`, '#e6edf3')}
              ${kvRow('Reproducibilidad', 'El protocolo debe quedar versionado, ejecutable y con trazabilidad de equipo, lotes y resultados.')}
            `)}
          </div>`;
        break;
      case 'materials':
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Samples manifest', `
              ${denseTable(['Sample', 'Condición', 'Well', 'Ubicación', 'Estado'], sampleRows, 'No hay muestras registradas todavía.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Abrir muestras', 'samples', '#79c0ff')}${moduleButton('Placa', 'plate', '#bc8cff')}</div>`)}
            ${blockPanel('Stock / linked resources', `
              ${denseTable(['Reserva', 'Reagente', 'Necesidad', 'Lote'], reagentRows, 'No hay reactivos asignados al run.')}
              ${kvRow('Stock reservado', `${readiness.reservedCount}/${readiness.totalReagents}`)}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Stock LIMS', 'reagents', '#7ee787')}${toolLaunchButton('Parts Inventory', 'Parts Inventory', '#7ee787')}</div>`)}
          </div>
          <div style="margin-top:14px;">
            ${blockPanel('Traceability chain', `
              ${denseTable(['Desde', 'Hasta', 'Tipo', 'Fecha', 'Nota'], lineageRows, 'No hay enlaces de trazabilidad capturados.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Trazabilidad', 'lineage', '#79c0ff')}${moduleButton('DOE', 'doe', '#bc8cff')}</div>`)}
          </div>`;
        break;
      case 'schedule':
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Agenda del run', `
              ${denseTable(['Cuándo', 'Estado', 'Trabajo', 'Owner'], agendaRows, 'No hay agenda del día ligada a este experimento.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-seed-calendar', 'Sembrar calendario', false)}${moduleButton('Abrir calendario', 'calendar', '#ffa657')}</div>`)}
            ${blockPanel('Run queue del laboratorio', `
              ${denseTable(['Run', 'Estado', 'Fase', 'Readiness'], queueRows, 'No hay otros runs activos en la cola.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Día de lab', 'day', '#58a6ff')}${toolLaunchButton('ELN Manager', 'ELN Manager', '#79c0ff')}</div>`)}
          </div>
          <div style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start;">
            ${blockPanel('Booking / maintenance readiness', `
              ${denseTable(['Equipo', 'Estado', 'Próximo control'], (exp.protocol_link.equipment || []).map(name => {
                const related = (exp.protocol_link.equipment_checks || []).find(check => (check.equipment || '') === name);
                return [
                  escapeHtml(name),
                  chip(related && (related.status || 'pending') || 'sin check', related && (related.status === 'ready' || related.status === 'ok') ? '#7ee787' : '#d29922'),
                  escapeHtml(dayLabel(related && related.due_at || '')),
                ];
              }), 'No hay equipos con booking o control definidos.')}
            `)}
            ${blockPanel('Workload', `
              ${kvRow('Agenda hoy', String(dayItems.length), '#e6edf3')}
              ${kvRow('Incubaciones / medir', String(dayItems.filter(item => item.status === 'incubando' || item.status === 'medir').length), '#e6edf3')}
              ${kvRow('Runs activos', String(activeRuns.length), '#e6edf3')}
              ${kvRow('Capacidad', 'Diseñado para colas, equipos compartidos y handoff entre turnos.')}
            `)}
          </div>`;
        break;
      case 'data':
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Acceptance / QC', `
              ${denseTable(['Estado', 'Criterio', 'Umbral'], acceptanceRows, 'No hay criterios de aceptación cargados.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-create-qc', 'Crear QC base', false)}${moduleButton('Abrir resultados', 'results', '#7ee787')}</div>`)}
            ${blockPanel('Result imports & metrics', `
              ${denseTable(['Tipo', 'Archivo / fuente', 'Fecha'], importRows, 'No hay imports ligados a este experimento.')}
              <div style="height:8px;"></div>
              ${denseTable(['Métrica', 'Valor', 'Unidad'], metricRows, 'No hay métricas cargadas todavía.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${toolLaunchButton('Results Hub', 'Results Hub', '#7ee787')}${toolLaunchButton('Scientific Copilot', 'Scientific Copilot', '#58a6ff')}</div>`)}
          </div>
          <div style="margin-top:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Observations / conclusion', `
              ${kvRow('Observaciones', exp.results.observations || 'Sin observaciones aún.')}
              ${kvRow('Conclusión', exp.results.conclusion || 'Pendiente de concluir el run.')}
              ${kvRow('Decisión', exp.results.decision || 'pending', '#e6edf3')}
            `)}
            ${blockPanel('Deviations', `
              ${denseTable(['Severidad', 'Tipo', 'Descripción'], deviationRows, 'No hay desviaciones registradas.')}
            `)}
          </div>`;
        break;
      case 'compliance':
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Biosecurity / QA dossier', `
              ${kvRow('BSL', exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL', '#e6edf3')}
              ${kvRow('Dual-use review', exp.biosafety.dual_use_check ? 'sí' : 'no')}
              ${kvRow('Risk assessment', exp.biosafety.risk_assessment_signed ? 'firmado' : 'pendiente')}
              ${kvRow('PPE', (exp.biosafety.ppe || []).join(', ') || 'pendiente')}
              ${kvRow('Aprobador', exp.biosafety.approver || 'pendiente')}
              ${kvRow('Firma', dayLabel(exp.biosafety.approved_at))}
              ${kvRow('Audit hash', exp.biosafety.audit_hash || 'pendiente')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Checklist', 'biosafety', '#f85149')}${toolLaunchButton('Biosecurity Scanner', 'Biosecurity Scanner', '#f85149')}${toolLaunchButton('BSL Classifier', 'BSL Classifier', '#f85149')}</div>`)}
            ${blockPanel('Reporting / reproducibility', `
              ${kvRow('Protocol versioning', 'El run debe poder reconstruirse con protocolo, lotes, agenda, resultados y firma.')}
              ${kvRow('Notebook linkage', 'Mantén cuaderno, protocolo y datos instrumentales dentro del mismo flujo operativo.')}
              ${kvRow('Handoff', 'Genera paquetes de relevo, revisión PI y QA sin salir del workbench.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-copy-handoff', 'Handoff día', false)}${quickButton('ow-copy-json', 'JSON', false)}${quickButton('ow-copy-brief-2', 'Brief', false)}${toolLaunchButton('ELN Manager', 'ELN Manager', '#79c0ff')}</div>`)}
          </div>`;
        break;
      case 'command':
      default:
        sectionContent = `
          <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Operational inbox', `
              ${blockersHtml}
              <div style="height:4px;"></div>
              ${denseTable(['Estado', 'Control', 'Detalle'], readiness.checks.map(check => [
                chip(check.ok ? 'ok' : 'open', check.ok ? '#7ee787' : '#d29922'),
                escapeHtml(check.label),
                escapeHtml(check.ok ? 'Validado para avanzar.' : check.detail),
              ]), 'No hay gates definidos.')}
            `)}
            ${blockPanel('Run dossier', `
              ${kvRow('Foco de hoy', exp.control.today_focus || readiness.nextAction, '#e6edf3')}
              ${kvRow('Proyecto', exp.metadata.project_code || 'sin proyecto')}
              ${kvRow('Organismo', exp.metadata.organism || 'sin organismo')}
              ${kvRow('Chasis', exp.metadata.chassis || 'sin chasis')}
              ${kvRow('Programado', dayLabel(exp.metadata.scheduled_for))}
              ${kvRow('Owner', exp.control.run_owner || localUser())}
              ${kvRow('Decisión', exp.results.decision || 'pending')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('DOE', 'doe', '#bc8cff')}${moduleButton('Hipótesis', 'hypothesis', '#79c0ff')}${moduleButton('Placa', 'plate', '#bc8cff')}</div>`)}
          </div>
          <div style="margin-top:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;">
            ${blockPanel('Agenda de hoy', `
              ${denseTable(['Cuándo', 'Estado', 'Trabajo', 'Owner'], agendaRows, 'No hay trabajo del día programado para este experimento.')}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${moduleButton('Día de lab', 'day', '#58a6ff')}${quickButton('ow-seed-calendar', 'Sembrar calendario', false)}</div>`)}
            ${blockPanel('Siguientes acciones', `
              ${nextActionsHtml}
            `, `<div style="display:flex;gap:8px;flex-wrap:wrap;">${quickButton('ow-copy-brief', 'Copiar brief', false)}${quickButton('ow-copy-run-sheet', 'Run sheet', false)}</div>`)}
          </div>`;
        break;
    }

    body.innerHTML = `
      <div style="display:grid;grid-template-columns:260px minmax(0,1fr) 330px;min-height:840px;border:1px solid #21262d;border-radius:12px;overflow:hidden;background:#0d1117;max-width:none;">
        <aside style="display:grid;grid-template-rows:auto auto 1fr auto;background:#0a0e13;border-right:1px solid #21262d;min-width:0;">
          <div style="padding:14px 14px 12px;border-bottom:1px solid #21262d;display:grid;gap:6px;">
            <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Lab Run Center</div>
            <div style="font-size:16px;font-weight:900;color:#f0f6fc;line-height:1.25;word-break:break-word;">${escapeHtml(exp.title)}</div>
            <div style="font-size:11px;color:#8b949e;line-height:1.45;">${escapeHtml(exp.metadata.project_code || 'sin proyecto')} · ${escapeHtml(exp.metadata.organism || 'sin organismo')} · ${escapeHtml(exp.metadata.biosafety_level || exp.biosafety.bsl || 'sin BSL')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">${chip(exp.control.priority || 'P2', '#79c0ff')}${chip(exp.status || 'planning', statusColor(exp.status))}${chip(`${readiness.score}% readiness`, scoreTone)}</div>
          </div>
          <div style="padding:12px 14px;border-bottom:1px solid #21262d;display:grid;gap:8px;">
            <button id="ow-exit-workbench" title="Volver a SynBio Studio" style="border:1px solid rgba(248,81,73,0.85);background:#f85149;color:#ffffff;border-radius:10px;padding:12px 14px;font-size:13px;font-weight:900;cursor:pointer;text-align:left;box-shadow:0 0 0 2px rgba(248,81,73,0.16);">← Volver a SynBio Studio</button>
            ${quickButton('ow-mark-ready', 'Promover a ready', true)}
            ${quickButton('ow-start-run', 'Iniciar run', true)}
            ${quickButton('ow-copy-run-sheet', 'Copiar run sheet', false)}
          </div>
          <div style="padding:10px;display:grid;gap:8px;align-content:start;overflow:auto;">
            ${sectionDefs.map(railButton).join('')}
          </div>
          <div style="padding:12px 14px;border-top:1px solid #21262d;display:grid;gap:8px;">
            <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Connected systems</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              ${toolLaunchButton('ELN', 'ELN Manager', '#79c0ff')}
              ${toolLaunchButton('Inventory', 'Parts Inventory', '#7ee787')}
              ${toolLaunchButton('Protocols', 'Protocol Generator', '#d29922')}
              ${toolLaunchButton('Results', 'Results Hub', '#7ee787')}
            </div>
          </div>
        </aside>

        <main style="display:grid;grid-template-rows:auto 1fr;min-width:0;background:#0d1117;">
          <div style="padding:16px 18px;border-bottom:1px solid #21262d;display:grid;gap:12px;">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;">
              <div style="min-width:0;display:grid;gap:5px;">
                <div style="font-size:18px;font-weight:900;color:#f0f6fc;line-height:1.25;">${escapeHtml(activeSection.label)}</div>
                <div style="font-size:12px;color:#8b949e;line-height:1.45;max-width:920px;">${escapeHtml(activeSection.desc)}</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">${chip(exp.control.phase || 'briefing', '#58a6ff')}${chip(exp.results.decision || 'pending', '#7ee787')}${chip(activeSurface.label, surfaceToneMap[activeSurfaceId] || '#30363d')}${chip(dayItems.length ? `${dayItems.length} tareas hoy` : 'sin agenda', dayItems.length ? '#79c0ff' : '#8b949e')}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;">
              ${compactStat('Readiness', `${readiness.score}%`, scoreTone)}
              ${compactStat('Bloqueos', readiness.blockers.length, readiness.blockers.length ? '#f85149' : '#7ee787')}
              ${compactStat('Pasos', (exp.protocol_link.steps || []).length, '#79c0ff')}
              ${compactStat('Muestras', (exp.samples || []).length, '#79c0ff')}
              ${compactStat('Stock', `${readiness.reservedCount}/${readiness.totalReagents}`, readiness.reservedCount === readiness.totalReagents ? '#7ee787' : '#d29922')}
              ${compactStat('Agenda', dayItems.length, '#bc8cff')}
            </div>
            <div style="border:1px solid #21262d;border-radius:10px;background:#010409;padding:10px;display:grid;gap:9px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;font-weight:900;">Workbench toolbelt · ${workbenchToolbelt().length} herramientas</div>
                <div style="font-size:11px;color:#6e7681;">ELN · LIMS · SOP · instrumentos · QC · compliance · datos</div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(6,minmax(128px,1fr));gap:8px;">${toolbeltHtml}</div>
            </div>
            ${professionalOpsHtml}
            <div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,0.85fr);gap:12px;align-items:start;">
              ${blockPanel('Command center', `
                <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;">
                  <input id="ow-command-filter" type="text" value="${escapeHtml(state.workbenchCommandFilter)}" placeholder="Filtra comandos: qc, stock, protocolo, handoff, ELN..." style="${ip()}">
                  <div style="font-size:11px;color:#6e7681;white-space:nowrap;">${filteredCommands.length}/${workbenchCommands.length} comandos</div>
                </div>
                <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">${commandCardsHtml || '<div style="font-size:12px;color:#8b949e;">No hay comandos para el filtro actual.</div>'}</div>
              `)}
              <div style="display:grid;gap:12px;align-items:start;">
                ${blockPanel('Execution board', `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">${stageCards}</div>`)}
                ${blockPanel('Operational feed', `<div style="display:grid;">${operationalFeedHtml}</div>`)}
              </div>
            </div>
          </div>
          <div style="padding:18px;overflow:auto;min-width:0;">
            <section style="border:1px solid #21262d;border-radius:10px;background:#090d13;padding:12px;display:grid;gap:10px;margin-bottom:14px;">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
                <div>
                  <div style="font-size:11px;color:${surfaceToneMap[activeSurfaceId] || '#8b949e'};text-transform:uppercase;letter-spacing:0.55px;font-weight:900;">Superficie activa</div>
                  <div style="font-size:16px;font-weight:900;color:#f0f6fc;line-height:1.25;margin-top:3px;">${escapeHtml(activeSurface.label)}</div>
                  <div style="font-size:12px;color:#8b949e;line-height:1.45;margin-top:3px;">${escapeHtml(activeSurface.desc)}</div>
                </div>
                ${state.activeWorkbenchTool ? chip(`tool ${state.activeWorkbenchTool}`, '#79c0ff') : chip(activeSection.label, '#8b949e')}
              </div>
              <div id="ow-surface-host" style="min-width:0;display:grid;gap:12px;"></div>
            </section>
            ${sectionContent}
          </div>
        </main>

        <aside style="display:grid;grid-template-rows:auto auto 1fr auto;background:#0a0e13;border-left:1px solid #21262d;min-width:0;">
          <div style="padding:14px;border-bottom:1px solid #21262d;display:grid;gap:10px;">
            <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Run dossier</div>
            ${kvRow('Owner', exp.control.run_owner || localUser())}
            ${kvRow('Programado', dayLabel(exp.metadata.scheduled_for))}
            ${kvRow('Template', exp.control.template_id || 'blank')}
            ${kvRow('Protocolo', protocolTitleLabel(exp))}
            ${rawRow('Herramientas', `${chip('ELN', '#79c0ff')} ${chip('LIMS', '#7ee787')} ${chip('SOP', '#d29922')}`)}
          </div>
          <div style="padding:14px;border-bottom:1px solid #21262d;display:grid;gap:10px;">
            <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;">Operational inbox</div>
            <div style="font-size:12px;color:#c9d1d9;line-height:1.5;">${escapeHtml(readiness.nextAction)}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">${readiness.blockers.length ? readiness.blockers.slice(0, 3).map(item => chip(item.length > 22 ? item.slice(0, 22) + '…' : item, '#d29922')).join('') : chip('sin bloqueos', '#7ee787')}</div>
            <div style="font-size:11px;font-weight:800;color:#8b949e;text-transform:uppercase;letter-spacing:0.55px;margin-top:4px;">Consola operativa</div>
            <pre style="margin:0;max-height:170px;overflow:auto;background:#010409;border:1px solid #21262d;border-radius:8px;padding:10px;color:#c9d1d9;font-size:11px;line-height:1.45;white-space:pre-wrap;">${escapeHtml(consolePreview)}</pre>
          </div>
          <div style="padding:14px;display:grid;gap:14px;overflow:auto;align-content:start;">
            ${blockPanel('Run queue', `${denseTable(['Run', 'Estado', 'Fase', 'Readiness'], queueRows, 'No hay runs activos.')}`)}
            ${blockPanel('Módulos del experimento', `
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                ${moduleButton('Mission Control', 'overview', '#58a6ff')}
                ${moduleButton('Hipótesis', 'hypothesis', '#79c0ff')}
                ${moduleButton('DOE', 'doe', '#bc8cff')}
                ${moduleButton('Placa', 'plate', '#bc8cff')}
                ${moduleButton('Muestras', 'samples', '#79c0ff')}
                ${moduleButton('Stock', 'reagents', '#7ee787')}
                ${moduleButton('Protocolo', 'protocol', '#d29922')}
                ${moduleButton('Resultados', 'results', '#7ee787')}
              </div>
            `)}
          </div>
          <div style="padding:14px;border-top:1px solid #21262d;display:grid;gap:8px;">
            <div style="font-size:11px;color:#6e7681;text-transform:uppercase;letter-spacing:0.55px;">Reporting</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              ${quickButton('ow-copy-brief', 'Brief', false)}
              ${quickButton('ow-copy-handoff', 'Handoff', false)}
              ${quickButton('ow-copy-json', 'JSON', false)}
              ${toolLaunchButton('Scientific Copilot', 'Scientific Copilot', '#58a6ff')}
            </div>
          </div>
        </aside>
      </div>
    `;

    const rerenderWorkbench = () => {
      renderOperationsWorkbench(body, exp);
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    };
    const bindIfPresent = (selector, handler) => {
      const node = body.querySelector(selector);
      if (node) node.addEventListener('click', handler);
    };

    renderWorkbenchSurface(activeSurfaceId, body.querySelector('#ow-surface-host'), exp);
    bindTabAndToolLaunchers(body, exp);
    bindIfPresent('#ow-exit-workbench', closeCenter);
    $$('[data-ow-open]', body).forEach(btn => btn.addEventListener('click', () => openCenter(btn.dataset.owOpen)));
    $$('[data-ow-section]', body).forEach(btn => btn.addEventListener('click', () => {
      state.workbenchSection = btn.dataset.owSection;
      renderOperationsWorkbench(body, exp);
    }));
    body.querySelector('#ow-command-filter')?.addEventListener('input', event => {
      state.workbenchCommandFilter = event.target.value || '';
      renderOperationsWorkbench(body, exp);
    });

    const findNextWell = () => findNextPlateWell(exp);
    const selectWorkbenchWell = (well) => {
      if (!well) return;
      state.selectedPlateWell = well;
      state.workbenchSurface = 'plate';
      syncWorkbenchSection('plate');
      const snap = wellSnapshot(exp, well);
      setWorkbenchConsoleOutput(`96-well live map · ${well}`, [
        `Estado: ${snap.status}`,
        `Muestra: ${snap.label}`,
        snap.condition ? `Condicion: ${snap.condition}` : '',
        snap.occupied ? 'Acciones disponibles: ciclo estado o limpiar.' : 'Well libre. Escribe un Barcode/ID y pulsa Asignar ID o Registrar muestra.',
      ].filter(Boolean).join('\n'));
      rerenderWorkbench();
    };
    const assignSelectedWell = async () => {
      const well = selectedPlateWell(exp);
      if (!well) { toast('No hay well seleccionado', 'warning'); return; }
      const codeInput = body.querySelector('#ow-barcode-input')?.value.trim();
      const code = codeInput || `sample-${well}-${String((exp.samples || []).length + 1).padStart(2, '0')}`;
      exp.samples = exp.samples || [];
      const plateModel = ensurePlateModel(exp);
      let sample = exp.samples.find(item => [item.sample_id, item.barcode, item.name, item.id].filter(Boolean).includes(code));
      if (!sample) {
        sample = { id: uuid(), sample_id: code, barcode: code, condition: 'manual-map', status: 'ready', created_at: nowIso() };
        exp.samples.push(sample);
      }
      const previousWell = sample.well;
      if (previousWell && previousWell !== well && plateModel.wells[previousWell] && plateModel.wells[previousWell].sample === sampleDisplayName(sample)) delete plateModel.wells[previousWell];
      sample.well = well;
      sample.location = `Plate A · ${well}`;
      sample.status = sample.status === 'planned' ? 'ready' : (sample.status || 'ready');
      plateModel.wells[well] = { sample: sampleDisplayName(sample), condition: sample.condition || 'manual-map', status: 'assigned', source: 'well-inspector' };
      exp.lineage = exp.lineage || [];
      exp.lineage.push({ from: sampleDisplayName(sample), to: `plate:${well}`, kind: 'well-assignment', when: nowIso(), note: 'Assigned from 96-well live map' });
      state.workbenchSurface = 'plate';
      syncWorkbenchSection('plate');
      setWorkbenchConsoleOutput(`Well ${well} asignado`, `Muestra: ${sampleDisplayName(sample)}\nUbicacion: Plate A · ${well}\nOrigen: 96-well live map`);
      await persistExperiment(exp);
      toast(`${well} asignado a ${sampleDisplayName(sample)}`, 'success');
      rerenderWorkbench();
    };
    const cycleSelectedWell = async () => {
      const well = selectedPlateWell(exp);
      if (!well) { toast('No hay well seleccionado', 'warning'); return; }
      const plateModel = ensurePlateModel(exp);
      const order = ['assigned', 'queued', 'running', 'measured', 'flagged'];
      const snap = wellSnapshot(exp, well);
      if (!snap.occupied) {
        plateModel.wells[well] = { sample: `slot-${well}`, condition: 'reserved-slot', status: 'assigned', source: 'well-status-cycle' };
      } else {
        const current = snap.status === 'free' ? 'assigned' : snap.status;
        const next = order[(Math.max(0, order.indexOf(current)) + 1) % order.length];
        if (snap.entry) snap.entry.status = next;
        else plateModel.wells[well] = { sample: snap.label, condition: snap.condition || 'sample', status: next, source: 'sample-status-cycle' };
        if (snap.sample) snap.sample.status = next;
      }
      state.workbenchSurface = 'plate';
      syncWorkbenchSection('plate');
      setWorkbenchConsoleOutput(`Well ${well} actualizado`, `Estado: ${wellSnapshot(exp, well).status}\nMuestra: ${wellSnapshot(exp, well).label}`);
      await persistExperiment(exp);
      toast(`${well} actualizado`, 'success');
      rerenderWorkbench();
    };
    const clearSelectedWell = async () => {
      const well = selectedPlateWell(exp);
      if (!well) return;
      const plateModel = ensurePlateModel(exp);
      delete plateModel.wells[well];
      (exp.samples || []).forEach(sample => {
        if (sample.well !== well) return;
        sample.well = '';
        sample.location = sample.location && sample.location.includes(well) ? 'Bench intake' : sample.location;
        sample.status = sample.status === 'measured' ? sample.status : 'ready';
      });
      exp.lineage = exp.lineage || [];
      exp.lineage.push({ from: `plate:${well}`, to: 'unassigned', kind: 'well-cleared', when: nowIso(), note: 'Cleared from 96-well live map' });
      state.workbenchSurface = 'plate';
      syncWorkbenchSection('plate');
      setWorkbenchConsoleOutput(`Well ${well} limpiado`, 'Asignacion retirada del mapa y muestras desvinculadas de ese well.');
      await persistExperiment(exp);
      toast(`${well} limpiado`, 'warning');
      rerenderWorkbench();
    };
    const registerBarcode = async (kind) => {
      const code = body.querySelector('#ow-barcode-input')?.value.trim();
      const location = body.querySelector('#ow-location-input')?.value.trim() || 'Bench intake';
      const quantity = parseFloat(body.querySelector('#ow-quantity-input')?.value || '1') || 1;
      if (!code) { toast('Escanea o escribe un ID primero', 'warning'); return; }
      if (kind === 'sample') {
        exp.samples = exp.samples || [];
        const plateModel = ensurePlateModel(exp);
        const selected = state.selectedPlateWell ? wellSnapshot(exp, state.selectedPlateWell) : null;
        const well = selected && !selected.occupied ? selected.well : findNextWell();
        const sample = {
          id: uuid(),
          sample_id: code,
          barcode: code,
          condition: 'intake',
          well,
          location,
          status: 'ready',
          created_at: nowIso(),
        };
        exp.samples.push(sample);
        if (well) {
          state.selectedPlateWell = well;
          plateModel.wells[well] = { sample: code, condition: 'intake', status: 'assigned', source: 'barcode-intake' };
        }
        exp.lineage = exp.lineage || [];
        exp.lineage.push({ from: code, to: well ? `plate:${well}` : location, kind: 'barcode-intake', when: nowIso(), note: location });
        prependNextAction(exp, `Verificar muestra ${code} en ${well || location}.`);
        state.workbenchSurface = 'samples';
        syncWorkbenchSection('samples');
        setWorkbenchConsoleOutput('Barcode intake', `Muestra ${code}\nUbicacion: ${location}\nWell: ${well || 'sin well libre'}`);
      } else {
        exp.reagents = exp.reagents || [];
        exp.reagents.push({
          name: code,
          sku: code,
          batch_id: code,
          qty_needed: quantity,
          unit: 'unit',
          reserved: true,
          location,
          created_at: nowIso(),
        });
        prependNextAction(exp, `Confirmar lote ${code} antes de ejecutar.`);
        state.workbenchSurface = 'reagents';
        syncWorkbenchSection('reagents');
        setWorkbenchConsoleOutput('Stock intake', `Lote ${code}\nCantidad: ${quantity}\nUbicacion: ${location}`);
      }
      await persistExperiment(exp);
      toast(kind === 'sample' ? 'Muestra registrada' : 'Lote registrado y reservado', 'success');
      rerenderWorkbench();
    };
    bindIfPresent('#ow-scan-sample', () => registerBarcode('sample'));
    bindIfPresent('#ow-scan-reagent', () => registerBarcode('reagent'));
    bindIfPresent('#ow-labops-autoplate', async () => {
      exp.plate = exp.plate || { format: 96, wells: {} };
      exp.plate.wells = exp.plate.wells || {};
      let assigned = 0;
      (exp.samples || []).forEach(sample => {
        if (sample.well) return;
        const well = findNextWell();
        if (!well) return;
        sample.well = well;
        sample.status = sample.status || 'ready';
        exp.plate.wells[well] = { sample: sampleDisplayName(sample), condition: sample.condition || 'sample', status: 'assigned' };
        assigned += 1;
      });
      state.workbenchSurface = 'plate';
      syncWorkbenchSection('plate');
      setWorkbenchConsoleOutput('Auto plate assignment', assigned ? `${assigned} muestras asignadas a wells libres.` : 'No habia muestras sin well o la placa esta completa.');
      if (assigned) await persistExperiment(exp);
      toast(assigned ? `Placa actualizada: ${assigned} asignaciones` : 'No hay muestras pendientes de asignar', assigned ? 'success' : 'warning');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-picklist', async () => {
      if (!(exp.reagents || []).length) { toast('Escanea o carga reactivos antes de cerrar picklist', 'warning'); return; }
      (exp.reagents || []).forEach(reagent => { reagent.reserved = true; });
      state.workbenchSurface = 'reagents';
      syncWorkbenchSection('reagents');
      setWorkbenchConsoleOutput('Picklist cerrada', (exp.reagents || []).map(item => `- ${item.name || item.sku}: ${item.qty_needed || 0} ${item.unit || ''} · ${item.batch_id || 'sin lote'}`).join('\n'));
      prependNextAction(exp, 'Verificar picklist fisica contra lotes reservados.');
      await persistExperiment(exp);
      toast('Picklist cerrada y stock reservado', 'success');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-preflight', async () => {
      const equipment = (exp.protocol_link.equipment || []).length ? exp.protocol_link.equipment : ['Manual bench'];
      exp.protocol_link.equipment = Array.from(new Set([...(exp.protocol_link.equipment || []), ...equipment]));
      exp.protocol_link.equipment_checks = equipment.map(name => ({ equipment: name, check: 'preflight operativo', status: 'ready', due_at: nowIso(), owner: localUser() }));
      state.workbenchSurface = 'protocol';
      syncWorkbenchSection('protocol');
      setWorkbenchConsoleOutput('Instrument preflight', equipment.map(name => `READY · ${name}`).join('\n'));
      prependNextAction(exp, 'Ejecutar protocolo con preflight de instrumentos cerrado.');
      await persistExperiment(exp);
      toast('Preflight cerrado', 'success');
      rerenderWorkbench();
    });
    $$('[data-ow-preflight-one]', body).forEach(btn => btn.addEventListener('click', async () => {
      const equipmentName = btn.dataset.owPreflightOne;
      exp.protocol_link.equipment = Array.from(new Set([...(exp.protocol_link.equipment || []), equipmentName]));
      exp.protocol_link.equipment_checks = exp.protocol_link.equipment_checks || [];
      const existing = exp.protocol_link.equipment_checks.find(item => item.equipment === equipmentName);
      if (existing) existing.status = 'ready';
      else exp.protocol_link.equipment_checks.push({ equipment: equipmentName, check: 'preflight operativo', status: 'ready', due_at: nowIso(), owner: localUser() });
      await persistExperiment(exp);
      toast(`${equipmentName} listo`, 'success');
      rerenderWorkbench();
    }));
    bindIfPresent('#ow-labops-capture-data', async () => {
      exp.results.imports = exp.results.imports || [];
      exp.results.imports.unshift({ kind: 'instrument-slot', name: `${exp.title || 'run'} data capture`, imported_at: nowIso(), source: 'LabOps console', assay: exp.results.decision || 'pending' });
      exp.results.metrics = exp.results.metrics || [];
      exp.results.metrics.push({ name: 'raw_data_slot', value: exp.results.imports.length, unit: 'slot', captured_at: nowIso(), source_tool: 'LabOps console' });
      state.workbenchSurface = 'results';
      syncWorkbenchSection('results');
      setWorkbenchConsoleOutput('Data capture slot', 'Slot de datos creado para importar CSV/FCS/plate reader sin inventar valores.');
      prependNextAction(exp, 'Importar archivo instrumental real en Results Hub.');
      await persistExperiment(exp);
      toast('Slot de datos creado', 'success');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-qc', async () => {
      ensureQcCriteria(exp);
      state.workbenchSurface = 'results';
      syncWorkbenchSection('results');
      setWorkbenchConsoleOutput('QC gates', (exp.results.acceptance_criteria || []).map(item => `- ${item.name}: ${item.threshold} · ${item.status}`).join('\n'));
      await persistExperiment(exp);
      toast('Gates QC creados', 'success');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-deviation', async () => {
      exp.results.deviations = exp.results.deviations || [];
      exp.results.deviations.push({ severity: 'minor', kind: 'ops-review', description: 'Desviacion operativa pendiente de documentar.', created_at: nowIso(), owner: localUser() });
      exp.results.decision = exp.results.decision === 'pending' ? 'review-required' : exp.results.decision;
      state.workbenchSurface = 'results';
      syncWorkbenchSection('results');
      prependNextAction(exp, 'Documentar causa raiz y accion correctiva de la desviacion.');
      await persistExperiment(exp);
      toast('Desviacion abierta', 'warning');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-sign', async () => {
      exp.biosafety.risk_assessment_signed = true;
      exp.biosafety.approver = exp.biosafety.approver || localUser();
      exp.biosafety.approved_at = nowIso();
      exp.biosafety.audit_hash = buildAuditHash(exp);
      state.workbenchSurface = 'biosafety';
      syncWorkbenchSection('biosafety');
      setWorkbenchConsoleOutput('QA signature', `Aprobador: ${exp.biosafety.approver}\nAudit hash: ${exp.biosafety.audit_hash}`);
      prependNextAction(exp, 'Archivar firma QA junto al run sheet y resultados.');
      await persistExperiment(exp);
      toast('Gate QA firmado', 'success');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-labops-ebr', async () => {
      exp.control.batch_record_id = exp.control.batch_record_id || `eBR-${Date.now().toString(36).toUpperCase()}`;
      exp.control.phase = exp.control.phase || 'execution';
      exp.results.imports = exp.results.imports || [];
      exp.results.imports.unshift({ kind: 'electronic-batch-record', name: exp.control.batch_record_id, imported_at: nowIso(), source: 'LabOps console' });
      setWorkbenchConsoleOutput('Electronic batch record', `Batch record: ${exp.control.batch_record_id}\nEstado: activo\nVinculado a protocolo, lotes, placa, datos y firma.`);
      prependNextAction(exp, `Mantener eBR ${exp.control.batch_record_id} actualizado durante la ejecucion.`);
      await persistExperiment(exp);
      toast('eBR creado y vinculado', 'success');
      rerenderWorkbench();
    });
    $$('[data-ow-well]', body).forEach(btn => btn.addEventListener('click', () => selectWorkbenchWell(btn.dataset.owWell)));
    bindIfPresent('#ow-assign-selected-well', assignSelectedWell);
    bindIfPresent('#ow-cycle-selected-well', cycleSelectedWell);
    bindIfPresent('#ow-clear-selected-well', clearSelectedWell);
    $$('[data-ow-command]', body).forEach(btn => btn.addEventListener('click', async () => {
      const action = btn.dataset.owCommand;
      if (action === 'save') {
        const res = await persistExperiment(exp);
        if (res && res.ok !== false) toast('Experimento guardado', 'success');
        rerenderWorkbench();
        return;
      }
      if (action === 'duplicate') {
        const cloned = cloneExperiment(exp);
        await persistExperiment(cloned);
        if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
        openCenter(cloned.id);
        toast('Experimento duplicado', 'success');
        return;
      }
      if (action === 'mark-ready') {
        exp.status = 'ready';
        exp.control.phase = 'design-freeze';
        await persistExperiment(exp);
        rerenderWorkbench();
        return;
      }
      if (action === 'start-run') {
        exp.status = 'running';
        exp.control.phase = 'execution';
        await persistExperiment(exp);
        rerenderWorkbench();
        return;
      }
      if (action === 'reserve-all') {
        (exp.reagents || []).forEach(reagent => { reagent.reserved = true; });
        await persistExperiment(exp);
        rerenderWorkbench();
        return;
      }
      if (action === 'release-all') {
        (exp.reagents || []).forEach(reagent => { reagent.reserved = false; });
        await persistExperiment(exp);
        rerenderWorkbench();
        return;
      }
      if (action === 'seed-calendar') {
        const created = seedCalendarFromProtocol(exp);
        if (created) await persistExperiment(exp);
        toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar calendario', created ? 'success' : 'warning');
        rerenderWorkbench();
        return;
      }
      if (action === 'create-qc') {
        exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
        const existing = new Set(exp.results.acceptance_criteria.map(item => item.name));
        [
          { name: 'Replicados completos', threshold: 'todas las réplicas presentes', status: 'pending' },
          { name: 'Control negativo estable', threshold: 'sin señal fuera de rango', status: 'pending' },
          { name: 'Métrica de éxito evaluada', threshold: exp.hypothesis.success_metric || 'definir métrica', status: 'pending' },
        ].forEach(item => { if (!existing.has(item.name)) exp.results.acceptance_criteria.push(item); });
        openWorkbenchSurface('results', exp.id);
        return;
      }
      if (action === 'copy-brief') { await copyText(operationsBriefMarkdown(exp), 'Brief operativo copiado'); return; }
      if (action === 'copy-run-sheet') { await copyText(runSheetMarkdown(exp), 'Run sheet copiado en Markdown'); return; }
      if (action === 'copy-handoff') { await copyText(dayHandoffMarkdown(todayIso), 'Handoff del día copiado'); return; }
      if (action === 'copy-json') { await copyText(JSON.stringify(exp, null, 2), 'Experimento copiado como JSON'); }
    }));
    $$('[data-ow-step-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
      const index = parseInt(btn.dataset.owStepToggle, 10);
      const step = exp.protocol_link.steps[index];
      if (!step) return;
      step.status = cycleValue(step.status || 'todo', ['todo', 'in_progress', 'done']);
      await persistExperiment(exp);
      rerenderWorkbench();
    }));
    $$('[data-ow-equipment-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
      const index = parseInt(btn.dataset.owEquipmentToggle, 10);
      const check = exp.protocol_link.equipment_checks[index];
      if (!check) return;
      check.status = cycleValue(check.status || 'pending', ['pending', 'ready']);
      await persistExperiment(exp);
      rerenderWorkbench();
    }));
    $$('[data-ow-reagent-toggle]', body).forEach(btn => btn.addEventListener('click', async () => {
      const index = parseInt(btn.dataset.owReagentToggle, 10);
      const reagent = exp.reagents[index];
      if (!reagent) return;
      reagent.reserved = !reagent.reserved;
      await persistExperiment(exp);
      rerenderWorkbench();
    }));

    bindIfPresent('#ow-mark-ready', async () => {
      exp.status = 'ready';
      exp.control.phase = 'design-freeze';
      await persistExperiment(exp);
      rerenderWorkbench();
    });
    bindIfPresent('#ow-start-run', async () => {
      exp.status = 'running';
      exp.control.phase = 'execution';
      await persistExperiment(exp);
      rerenderWorkbench();
    });
    bindIfPresent('#ow-seed-calendar', async () => {
      const created = seedCalendarFromProtocol(exp);
      if (created) await persistExperiment(exp);
      toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar calendario', created ? 'success' : 'warning');
      rerenderWorkbench();
    });
    bindIfPresent('#ow-copy-brief', async () => copyText(operationsBriefMarkdown(exp), 'Brief operativo copiado'));
    bindIfPresent('#ow-copy-brief-2', async () => copyText(operationsBriefMarkdown(exp), 'Brief operativo copiado'));
    bindIfPresent('#ow-copy-run-sheet', async () => copyText(runSheetMarkdown(exp), 'Run sheet copiado en Markdown'));
    bindIfPresent('#ow-copy-handoff', async () => copyText(dayHandoffMarkdown(todayIso), 'Handoff del día copiado'));
    bindIfPresent('#ow-copy-json', async () => copyText(JSON.stringify(exp, null, 2), 'Experimento copiado como JSON'));
    bindIfPresent('#ow-create-qc', () => {
      exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
      const existing = new Set(exp.results.acceptance_criteria.map(item => item.name));
      [
        { name: 'Replicados completos', threshold: 'todas las réplicas presentes', status: 'pending' },
        { name: 'Control negativo estable', threshold: 'sin señal fuera de rango', status: 'pending' },
        { name: 'Métrica de éxito evaluada', threshold: exp.hypothesis.success_metric || 'definir métrica', status: 'pending' },
      ].forEach(item => { if (!existing.has(item.name)) exp.results.acceptance_criteria.push(item); });
      openWorkbenchSurface('results', exp.id);
    });
  }

  /* ─── tab 0: day plan / bench queue ──────────────────────────────────── */
  function renderDayPlan(body, exp) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const items = collectDayItems(todayIso);
    const experiments = state.experiments.length ? state.experiments : [exp].filter(Boolean);
    const activeReadiness = computeReadiness(exp);
    const overdue = [];
    const measurements = [];
    const incubating = [];
    const blocked = [];
    for (const run of experiments) {
      const runItems = run.calendar || [];
      runItems.forEach((item, index) => {
        const status = item.status || 'todo';
        const when = item.when || '';
        const snapshot = { experiment: run, index, title: item.title || 'tarea', status, when, owner: item.owner || localUser() };
        if (when && when.slice(0, 10) < todayIso && status !== 'done') overdue.push(snapshot);
        if (status === 'medir') measurements.push(snapshot);
        if (status === 'incubando') incubating.push(snapshot);
        if (status === 'blocked' || run.status === 'aborted') blocked.push(snapshot);
      });
    }
    const readyWithoutCalendar = experiments.filter(run => (run.status === 'ready' || run.status === 'running') && !(run.calendar || []).length);
    const cards = [
      ['Agenda hoy', items.length, '#79c0ff'],
      ['Medir', measurements.length, '#bc8cff'],
      ['Incubando', incubating.length, '#d29922'],
      ['Atrasado/bloqueado', overdue.length + blocked.length, overdue.length + blocked.length ? '#f85149' : '#7ee787'],
    ];
    body.innerHTML = `
      <div style="display:grid;gap:16px;max-width:1320px;">
        ${sectionTitle('Día de laboratorio · execution desk, mediciones, handoff y control de trabajo')}
        <div style="display:grid;grid-template-columns:minmax(360px,1.35fr) minmax(360px,1fr);gap:14px;align-items:stretch;">
          ${shellCard('Run activo', `
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;">
              <div style="min-width:0;">
                <div style="font-size:17px;font-weight:900;color:#f0f6fc;line-height:1.25;">${escapeHtml(exp.title)}</div>
                <div style="font-size:12px;color:#8b949e;line-height:1.45;margin-top:5px;">${escapeHtml(exp.control.today_focus || activeReadiness.nextAction)}</div>
              </div>
              <div style="display:grid;gap:5px;justify-items:end;">
                ${smallPill(exp.status || 'planning', statusColor(exp.status))}
                ${smallPill(`${activeReadiness.score}% ready`, activeReadiness.score >= 80 ? '#7ee787' : activeReadiness.score >= 50 ? '#d29922' : '#f85149')}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;">
              ${kpiCard('Tiempo', `${estimateProtocolMinutes(exp)} min`, '#79c0ff')}
              ${kpiCard('Wells', Object.keys(exp.plate.wells || {}).length, '#bc8cff')}
              ${kpiCard('Muestras', (exp.samples || []).length, '#79c0ff')}
              ${kpiCard('Stock', `${activeReadiness.reservedCount}/${activeReadiness.totalReagents}`, '#7ee787')}
              ${kpiCard('Eventos', (exp.calendar || []).length, '#ffa657')}
            </div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;">
              <button id="day-open-workbench" style="${btnPrimary()}">Operations Workbench</button>
              <button id="day-copy-brief" style="${btnGhost()}">Brief</button>
              ${moduleButton('Protocolo', 'protocol', '#d29922')}
              ${moduleButton('Resultados', 'results', '#7ee787')}
              ${moduleButton('Bioseguridad', 'biosafety', '#f85149')}
            </div>
          `, activeReadiness.score >= 80 ? '#7ee787' : '#79c0ff')}

          ${shellCard('Workcell tools', `
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;">
              ${toolLaunchButton('Protocol Generator', 'Protocol Generator', '#d29922')}
              ${toolLaunchButton('Plate Designer', 'Plate Designer', '#bc8cff')}
              ${toolLaunchButton('Parts Inventory', 'Parts Inventory', '#7ee787')}
              ${toolLaunchButton('ELN Manager', 'ELN Manager', '#79c0ff')}
              ${toolLaunchButton('Opentrons', 'Opentrons Control', '#ffa657')}
              ${toolLaunchButton('Copilot', 'Scientific Copilot', '#58a6ff')}
            </div>
            <div style="font-size:11px;color:#8b949e;line-height:1.45;">Herramientas abiertas con contexto del experimento activo: ID, readiness, proyecto, organismo y objetivo.</div>
          `, '#58a6ff')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;">
          ${cards.map(([label, value, color]) => kpiCard(label, value, color)).join('')}
        </div>
        <div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(320px,1fr);gap:16px;align-items:start;">
          <div style="display:grid;gap:12px;">
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;overflow:hidden;">
              <div style="padding:10px 12px;border-bottom:1px solid #21262d;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div>
                  <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Agenda de hoy</div>
                  <div style="font-size:11px;color:#8b949e;margin-top:2px;">${escapeHtml(todayIso)} · todos los experimentos Lab Run Center</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button id="day-copy-handoff" style="${btnGhost()}">Copiar handoff</button>
                  <button id="day-refresh" style="${btnGhost()}">↻ Sincronizar</button>
                </div>
              </div>
              <div style="max-height:460px;overflow:auto;">
                ${items.length ? `
                  <table style="width:100%;border-collapse:collapse;font-size:12px;">
                    <thead style="background:#161b22;position:sticky;top:0;z-index:1;"><tr>
                      <th style="${th()}">Hora</th><th style="${th()}">Experimento</th><th style="${th()}">Tarea</th><th style="${th()}">Estado</th><th style="${th()}">Owner</th><th style="${th()}"></th>
                    </tr></thead>
                    <tbody>
                      ${items.map(item => `<tr style="border-top:1px solid #21262d;">
                        <td style="${td()};color:#8b949e;white-space:nowrap;">${escapeHtml(dayLabel(item.when).slice(11) || '—')}</td>
                        <td style="${td()};font-weight:700;color:#e6edf3;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.experiment.title)}</td>
                        <td style="${td()};color:#c9d1d9;">${escapeHtml(item.title)}</td>
                        <td style="${td()};"><span style="border:1px solid #30363d;border-radius:999px;padding:2px 7px;color:${item.status === 'done' ? '#7ee787' : item.status === 'blocked' ? '#f85149' : item.status === 'medir' ? '#79c0ff' : item.status === 'incubando' ? '#d29922' : '#c9d1d9'};">${escapeHtml(item.status)}</span></td>
                        <td style="${td()};color:#8b949e;">${escapeHtml(item.owner || '')}</td>
                        <td style="${td()};white-space:nowrap;">
                          <button data-day-open="${escapeHtml(item.experiment.id)}" style="${btnGhost()}">Abrir</button>
                          ${item.index >= 0 && item.status !== 'done' ? `<button data-day-done="${escapeHtml(item.experiment.id)}" data-day-index="${item.index}" style="${btnPrimary()}">Done</button>` : ''}
                        </td>
                      </tr>`).join('')}
                    </tbody>
                  </table>` : `<div style="padding:18px;color:#8b949e;font-size:12px;text-align:center;">Sin agenda para hoy. Puedes añadir eventos al experimento activo o sembrar calendario desde el protocolo.</div>`}
              </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;">
              ${dayMiniList('Mediciones pendientes', measurements.slice(0, 6), '#79c0ff')}
              ${dayMiniList('Incubaciones activas', incubating.slice(0, 6), '#d29922')}
              ${dayMiniList('Riesgos del día', overdue.concat(blocked).slice(0, 6), '#f85149')}
            </div>
          </div>
          <div style="display:grid;gap:12px;">
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:10px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Experimento activo</div>
              <div style="font-size:15px;font-weight:800;color:#f0f6fc;line-height:1.3;">${escapeHtml(exp.title)}</div>
              <div style="font-size:12px;color:#8b949e;line-height:1.5;">${escapeHtml(exp.control.today_focus || activeReadiness.nextAction)}</div>
              <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
                ${kpiCard('Readiness', `${activeReadiness.score}%`, activeReadiness.score >= 80 ? '#7ee787' : activeReadiness.score >= 50 ? '#d29922' : '#f85149')}
                ${kpiCard('Tiempo', `${estimateProtocolMinutes(exp)} min`, '#79c0ff')}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button id="day-start-active" style="${btnPrimary()}">Iniciar run</button>
                <button id="day-ready-active" style="${btnGhost()}">Marcar ready</button>
                <button id="day-seed-calendar" style="${btnGhost()}">Sembrar calendario</button>
                <button id="day-run-sheet" style="${btnGhost()}">Run sheet</button>
                <button id="day-open-results" style="${btnGhost()}">Resultados</button>
              </div>
            </div>
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:10px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Añadir tarea al día</div>
              ${labeledField('Cuándo', `<input id="day-when" type="datetime-local" value="${escapeHtml(safeDateTimeLocal(nowIso()))}" style="${ip()}">`)}
              ${labeledField('Tarea', `<input id="day-title" type="text" placeholder="Tomar T6, leer placa, cambiar medio..." style="${ip()}">`)}
              ${labeledField('Estado', `<select id="day-status" style="${ip()}">${['todo','incubando','medir','done','blocked'].map(s=>`<option value="${s}">${s}</option>`).join('')}</select>`)}
              <button id="day-add-event" style="${btnPrimary()}">＋ Añadir a ${escapeHtml(exp.title)}</button>
            </div>
            ${readyWithoutCalendar.length ? `<div style="border:1px solid #30363d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:8px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Runs listos sin agenda</div>
              ${readyWithoutCalendar.map(run => `<button data-day-open="${escapeHtml(run.id)}" style="${btnGhost()};text-align:left;">${escapeHtml(run.title)} · ${escapeHtml(run.status)}</button>`).join('')}
            </div>` : ''}
          </div>
        </div>
      </div>
    `;

    body.querySelector('#day-copy-handoff').addEventListener('click', async () => {
      await copyText(dayHandoffMarkdown(todayIso), 'Handoff del día copiado en Markdown');
      track('lab_run_center_day_handoff', { date: todayIso, items: items.length });
    });
    bindTabAndToolLaunchers(body, exp);
    body.querySelector('#day-open-workbench').addEventListener('click', () => {
      openWorkbenchSurface('overview', exp.id);
    });
    body.querySelector('#day-copy-brief').addEventListener('click', async () => {
      await copyText(operationsBriefMarkdown(exp), 'Brief operativo copiado');
    });
    body.querySelector('#day-refresh').addEventListener('click', async () => {
      await refresh();
      toast('Día de laboratorio sincronizado', 'success');
    });
    $$('[data-day-open]', body).forEach(btn => btn.addEventListener('click', () => openCenter(btn.dataset.dayOpen)));
    $$('[data-day-done]', body).forEach(btn => btn.addEventListener('click', async () => {
      const target = state.experiments.find(run => run.id === btn.dataset.dayDone);
      const index = parseInt(btn.dataset.dayIndex, 10);
      if (!target || !target.calendar || !target.calendar[index]) return;
      target.calendar[index].status = 'done';
      await persistExperiment(target);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      renderDayPlan(body, exp);
    }));
    body.querySelector('#day-start-active').addEventListener('click', async () => {
      exp.status = 'running';
      exp.control.phase = 'execution';
      await persistExperiment(exp);
      renderDayPlan(body, exp);
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
    body.querySelector('#day-ready-active').addEventListener('click', async () => {
      exp.status = 'ready';
      await persistExperiment(exp);
      renderDayPlan(body, exp);
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
    body.querySelector('#day-seed-calendar').addEventListener('click', async () => {
      const created = seedCalendarFromProtocol(exp);
      if (created) await persistExperiment(exp);
      toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar calendario', created ? 'success' : 'warning');
      renderDayPlan(body, exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
    body.querySelector('#day-run-sheet').addEventListener('click', async () => {
      await copyText(runSheetMarkdown(exp), 'Run sheet copiado en Markdown');
    });
    body.querySelector('#day-open-results').addEventListener('click', () => {
      openWorkbenchSurface('results', exp.id);
    });
    body.querySelector('#day-add-event').addEventListener('click', async () => {
      const title = body.querySelector('#day-title').value.trim();
      if (!title) { toast('Escribe una tarea para el día', 'warning'); return; }
      const when = body.querySelector('#day-when').value;
      exp.calendar.push({
        when: when ? new Date(when).toISOString() : nowIso(),
        title,
        status: body.querySelector('#day-status').value,
        owner: exp.control.run_owner || localUser(),
      });
      await persistExperiment(exp);
      renderDayPlan(body, exp);
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
  }

  function dayMiniList(title, items, color) {
    return `<div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:8px;min-height:150px;">
      <div style="font-size:12px;font-weight:800;color:${color};text-transform:uppercase;letter-spacing:0.5px;">${escapeHtml(title)}</div>
      ${items.length ? items.map(item => `<div style="border:1px solid #21262d;border-radius:9px;background:#010409;padding:8px;">
        <div style="font-size:12px;color:#e6edf3;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.title)}</div>
        <div style="font-size:11px;color:#8b949e;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(dayLabel(item.when))} · ${escapeHtml(item.experiment.title)}</div>
      </div>`).join('') : `<div style="font-size:12px;color:#8b949e;line-height:1.5;">Sin elementos.</div>`}
    </div>`;
  }

  /* ─── tab 1: mission control / overview ──────────────────────────────── */
  function renderOverview(body, exp) {
    const readiness = computeReadiness(exp);
    const upcoming = (exp.calendar || []).slice().sort((a, b) => (a.when || '').localeCompare(b.when || '')).slice(0, 4);
    body.innerHTML = `
      <div style="display:grid;gap:16px;max-width:1280px;">
        ${sectionTitle('Mission control · ejecutar sin salir de SynBio Studio')}
        <div style="display:grid;grid-template-columns:2.1fr 1fr;gap:16px;align-items:start;">
          <div style="display:grid;gap:14px;">
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;">
              ${kpiCard('Readiness', `${readiness.score}%`, readiness.score >= 80 ? '#7ee787' : readiness.score >= 50 ? '#d29922' : '#f85149')}
              ${kpiCard('Bloqueos', readiness.blockers.length, readiness.blockers.length ? '#f85149' : '#7ee787')}
              ${kpiCard('Tiempo protocolo', `${estimateProtocolMinutes(exp)} min`, '#79c0ff')}
              ${kpiCard('Resultados', (exp.results.metrics || []).length, '#bc8cff')}
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;">
              ${labeledField('Plantilla', `<select id="ov-template" style="${ip()}">${Object.entries(EXPERIMENT_TEMPLATES).map(([id, tpl]) => `<option value="${id}" ${((exp.control && exp.control.template_id) || 'blank') === id ? 'selected' : ''}>${escapeHtml(tpl.label)}</option>`).join('')}</select>`)}
              ${labeledField('Prioridad', `<select id="ov-priority" style="${ip()}">${['P0','P1','P2','P3'].map(value => `<option value="${value}" ${exp.control.priority===value?'selected':''}>${value}</option>`).join('')}</select>`)}
              ${labeledField('Fase', `<select id="ov-phase" style="${ip()}">${['briefing','design-freeze','doe','execution','incubating','measurement','review','archive'].map(value => `<option value="${value}" ${exp.control.phase===value?'selected':''}>${value}</option>`).join('')}</select>`)}
              ${labeledField('Run owner', `<input id="ov-owner" type="text" value="${escapeHtml(exp.control.run_owner || '')}" style="${ip()}">`)}
            </div>
            <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:10px;align-items:end;">
              ${labeledField('Foco de hoy', `<input id="ov-focus" type="text" value="${escapeHtml(exp.control.today_focus || '')}" placeholder="Qué debe ocurrir hoy para que el run avance" style="${ip()}">`)}
              ${labeledField('Programado para', `<input id="ov-scheduled" type="datetime-local" value="${escapeHtml(safeDateTimeLocal(exp.metadata.scheduled_for))}" style="${ip()}">`)}
            </div>
            ${labeledField('Notas operativas', `<textarea id="ov-notes" rows="4" style="${tx()}" placeholder="Riesgos, dependencias, acuerdos con el equipo, links internos...">${escapeHtml(exp.control.notes || '')}</textarea>`)}
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Checklist operacional</div>
                <button id="ov-apply-template" style="${btnPrimary()}">Aplicar plantilla</button>
              </div>
              <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;">
                ${readiness.checks.map(item => `<div style="border:1px solid ${item.ok ? 'rgba(46,160,67,0.35)' : '#30363d'};border-radius:10px;padding:8px 10px;background:${item.ok ? 'rgba(46,160,67,0.08)' : '#010409'};">
                  <div style="font-size:12px;font-weight:700;color:${item.ok ? '#7ee787' : '#e6edf3'};">${item.ok ? '✓' : '•'} ${escapeHtml(item.label)}</div>
                  <div style="font-size:11px;color:#8b949e;margin-top:4px;">${escapeHtml(item.ok ? 'Listo' : item.detail)}</div>
                </div>`).join('')}
              </div>
            </div>
          </div>
          <div style="display:grid;gap:12px;">
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:10px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Siguiente jugada</div>
              <div style="font-size:13px;color:#f0f6fc;line-height:1.55;">${escapeHtml(readiness.nextAction)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button data-overview-tool="Protocol Generator" style="${btnGhost()}">Protocol</button>
                <button data-overview-tool="Plate Designer" style="${btnGhost()}">Plate</button>
                <button data-overview-tool="Parts Inventory" style="${btnGhost()}">Inventory</button>
                <button data-overview-tool="ELN Manager" style="${btnGhost()}">ELN</button>
                <button data-overview-tool="Opentrons Control" style="${btnGhost()}">Opentrons</button>
                <button data-overview-tool="Scientific Copilot" style="${btnGhost()}">Copilot</button>
              </div>
            </div>
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:10px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Agenda inmediata</div>
              ${upcoming.length ? upcoming.map(item => `<div style="border:1px solid #21262d;border-radius:10px;padding:8px 10px;background:#010409;">
                <div style="font-size:12px;font-weight:700;color:#e6edf3;">${escapeHtml(item.title)}</div>
                <div style="font-size:11px;color:#8b949e;">${escapeHtml((item.when || '').replace('T', ' ').slice(0, 16))} · ${escapeHtml(item.status || 'todo')}</div>
              </div>`).join('') : '<div style="font-size:12px;color:#8b949e;">Sin agenda. Puedes sembrarla desde Protocolo & Equipo.</div>'}
            </div>
            <div style="border:1px solid #21262d;border-radius:12px;background:#0d1117;padding:12px;display:grid;gap:8px;">
              <div style="font-size:12px;font-weight:800;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Blockers</div>
              ${readiness.blockers.length ? readiness.blockers.map(text => `<div style="font-size:12px;color:#ffa657;line-height:1.5;">• ${escapeHtml(text)}</div>`).join('') : '<div style="font-size:12px;color:#7ee787;">Sin bloqueos operativos. El experimento está listo para ejecutar.</div>'}
            </div>
          </div>
        </div>
      </div>
    `;
    body.querySelector('#ov-template').addEventListener('change', e => { exp.control.template_id = e.target.value; });
    body.querySelector('#ov-priority').addEventListener('change', e => { exp.control.priority = e.target.value; renderChrome(exp); if (state.sidebarContainer) renderSidebar(state.sidebarContainer); });
    body.querySelector('#ov-phase').addEventListener('change', e => { exp.control.phase = e.target.value; renderChrome(exp); if (state.sidebarContainer) renderSidebar(state.sidebarContainer); });
    body.querySelector('#ov-owner').addEventListener('change', e => { exp.control.run_owner = e.target.value; });
    body.querySelector('#ov-focus').addEventListener('change', e => { exp.control.today_focus = e.target.value; });
    body.querySelector('#ov-scheduled').addEventListener('change', e => {
      exp.metadata.scheduled_for = e.target.value ? new Date(e.target.value).toISOString() : '';
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    });
    body.querySelector('#ov-notes').addEventListener('change', e => { exp.control.notes = e.target.value; });
    body.querySelector('#ov-apply-template').addEventListener('click', () => {
      applyTemplate(exp, body.querySelector('#ov-template').value);
      renderOverview(body, exp);
      renderChrome(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      toast('Plantilla aplicada al experimento actual', 'success');
    });
    $$('[data-overview-tool]', body).forEach(btn => btn.addEventListener('click', () => openTool(btn.dataset.overviewTool, {
      title: exp.title,
      experimentId: exp.id,
      readiness: readiness.score,
      hypothesis: exp.hypothesis.statement,
      scheduled_for: exp.metadata.scheduled_for,
    })));
  }

  /* ─── tab 1: hypothesis ───────────────────────────────────────────────── */
  function renderHypothesis(body, exp) {
    body.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:1100px;">
        <div style="grid-column:1/-1;">${sectionTitle('Hipótesis y objetivo del experimento')}</div>
        ${labeledField('Hipótesis', `<textarea id="hyp-statement" rows="4" style="${tx()}">${escapeHtml(exp.hypothesis.statement)}</textarea>`)}
        ${labeledField('Métrica de éxito', `<textarea id="hyp-metric" rows="4" style="${tx()}" placeholder="Ej: GFP mean fluorescence ≥ 3× control negativo a las 6 h">${escapeHtml(exp.hypothesis.success_metric)}</textarea>`)}
        ${labeledField('Deliverable', `<textarea id="hyp-deliv" rows="3" style="${tx()}" placeholder="Ej: figura 2 del paper, dataset CSV en /experiments/exp-042/">${escapeHtml(exp.hypothesis.deliverable)}</textarea>`)}
        ${labeledField('Racional / referencias', `<textarea id="hyp-rationale" rows="3" style="${tx()}" placeholder="Papers, datos previos, motivación">${escapeHtml(exp.hypothesis.rationale)}</textarea>`)}
        <div style="grid-column:1/-1;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
          ${labeledField('Organismo', `<input id="meta-organism" type="text" value="${escapeHtml(exp.metadata.organism)}" style="${ip()}">`)}
          ${labeledField('Chasis', `<input id="meta-chassis" type="text" value="${escapeHtml(exp.metadata.chassis)}" style="${ip()}">`)}
          ${labeledField('Proyecto', `<input id="meta-project" type="text" value="${escapeHtml(exp.metadata.project_code)}" style="${ip()}">`)}
          ${labeledField('Programado para', `<input id="meta-sched" type="datetime-local" value="${escapeHtml(safeDateTimeLocal(exp.metadata.scheduled_for))}" style="${ip()}">`)}
        </div>
      </div>
    `;
    const bind = (id, fn) => { const el = body.querySelector(id); if (el) el.addEventListener('change', e => fn(e.target.value)); };
    bind('#hyp-statement', v => exp.hypothesis.statement = v);
    bind('#hyp-metric',    v => exp.hypothesis.success_metric = v);
    bind('#hyp-deliv',     v => exp.hypothesis.deliverable = v);
    bind('#hyp-rationale', v => exp.hypothesis.rationale = v);
    bind('#meta-organism', v => exp.metadata.organism = v);
    bind('#meta-chassis',  v => exp.metadata.chassis = v);
    bind('#meta-project',  v => exp.metadata.project_code = v);
    bind('#meta-sched',    v => exp.metadata.scheduled_for = v ? new Date(v).toISOString() : '');
  }

  function plateAuditApi() {
    if (typeof PlateDOEAuditCore !== 'undefined') return PlateDOEAuditCore;
    if (typeof globalThis !== 'undefined' && globalThis.PlateDOEAuditCore) return globalThis.PlateDOEAuditCore;
    return null;
  }

  function plateAuditInput(exp) {
    const equipment = (exp.protocol_link && exp.protocol_link.equipment) || [];
    const table = (typeof OpentronsEngine !== 'undefined' && OpentronsEngine.PIPETTES)
      || (typeof window !== 'undefined' && window.OpentronsEngine && window.OpentronsEngine.PIPETTES)
      || null;
    const pipette = equipment.find((id) => table && table[id]) || (exp.doe && exp.doe.pipette) || '';
    let noise = null;
    if (exp.calibration && typeof exp.calibration === 'object') noise = { fit: exp.calibration };
    else if (exp.plate && exp.plate.noise) noise = exp.plate.noise;
    else if (exp.doe && exp.doe.noise) noise = exp.doe.noise;
    const reader = typeof PlateReaderEngine !== 'undefined'
      ? PlateReaderEngine
      : (typeof window !== 'undefined' ? window.PlateReaderEngine : null);
    if (!noise && reader && reader.calibrations) {
      const fit = reader.calibrations.fluorescence || reader.calibrations.absorbance;
      if (fit) noise = { fit };
    }
    return {
      doe: exp.doe,
      plate: exp.plate,
      hypothesis: exp.hypothesis,
      samples: exp.samples,
      pipette,
      noise,
      manifest: exp.metadata && (exp.metadata.bench || exp.metadata.manifest) || null,
    };
  }

  function plateAuditMarkup(report) {
    if (!report) return '';
    const axes = [
      ['row', 'Fila'],
      ['column', 'Columna'],
      ['ring', 'Anillo'],
      ['quadrant', 'Cuadrante'],
      ['order', 'Orden'],
      ['plate', 'Placa'],
    ];
    const factors = [];
    (report.aliases || []).forEach((row) => {
      if (!factors.includes(row.factor)) factors.push(row.factor);
    });
    const header = axes.map((axis) => `<th style="${th()}">${axis[1]}</th>`).join('');
    const bodyRows = factors.map((factor) => {
      const cells = axes.map((axis) => {
        const row = report.aliases.find((item) => item.factor === factor && item.axis === axis[0]);
        const value = row ? row.percent : 0;
        const color = value === 100 ? '#f85149' : '#c9d1d9';
        return `<td style="${td()};color:${color};font-weight:${value === 100 ? 800 : 500};">${value}%</td>`;
      }).join('');
      return `<tr style="border-top:1px solid #21262d;"><td style="${td()}">${escapeHtml(factor)}</td>${cells}</tr>`;
    }).join('');
    const table = factors.length
      ? `<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr><th style="${th()}">Factor</th>${header}</tr></thead><tbody>${bodyRows}</tbody></table>`
      : '';
    const lines = (report.diagnostics || []).map((item) => {
      const color = item.severity === 'error' ? '#f85149' : item.severity === 'warning' ? '#d29922' : '#8b949e';
      return `<div style="color:${color};font-size:12px;line-height:1.45;">${escapeHtml(item.message)}</div>`;
    }).join('');
    const swaps = report.swaps && report.swaps.length
      ? `<div style="font-size:12px;color:#79c0ff;">Reparación mínima: ${escapeHtml(report.swaps.map((swap) => swap.label).join(', '))}</div>`
      : '';
    return `<div style="display:grid;gap:8px;">
      <div style="font-size:12px;font-weight:700;color:#e6edf3;">Auditoría de confusión espacial y potencia</div>
      ${table}
      ${lines || '<div style="font-size:12px;color:#8b949e;">Sin diagnósticos para la placa actual.</div>'}
      ${swaps}
      <div style="font-size:11px;color:#6e7681;">${escapeHtml(report.versionToken || '')} · semilla ${escapeHtml(String(report.seed))}. Auto-asignar aplica este diff.</div>
    </div>`;
  }

  /* Full factorial in factor order, replicates nested. The randomization
     seed is not applied here. Auto-asignar runs DOE uses it to choose the
     well swaps that break spatial aliases. */
  function generateDoeRuns(doe) {
    const factors = (doe.factors || []).filter((factor) => factor && String(factor.name || '').trim() && Array.isArray(factor.levels) && factor.levels.length);
    const replicates = Math.max(1, parseInt(doe.replicates, 10) || 1);
    let combos = [{}];
    factors.forEach((factor) => {
      const name = String(factor.name).trim();
      const next = [];
      combos.forEach((combo) => {
        factor.levels.forEach((level) => {
          next.push(Object.assign({}, combo, { [name]: level }));
        });
      });
      combos = next;
    });
    const runs = [];
    combos.forEach((conditions) => {
      for (let replicate = 1; replicate <= replicates; replicate += 1) {
        const order = runs.length + 1;
        runs.push({
          order,
          run_id: `R${String(order).padStart(2, '0')}`,
          replicate,
          conditions: Object.assign({}, conditions),
        });
      }
    });
    return runs;
  }

  /* ─── tab 2: DOE ──────────────────────────────────────────────────────── */
  function renderDoe(body, exp) {
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1100px;">
        ${sectionTitle('Diseño de experimento (DOE)')}
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
          ${labeledField('Réplicas', `<input id="doe-reps" type="number" min="1" value="${exp.doe.replicates}" style="${ip()}">`)}
          ${labeledField('Seed randomización', `<input id="doe-seed" type="number" value="${exp.doe.randomization_seed}" style="${ip()}">`)}
          ${labeledField('Total runs estimados', `<div id="doe-total" style="${ip()};display:flex;align-items:center;background:#0d1117;color:#79c0ff;font-weight:700;">${(exp.doe.runs||[]).length || '—'}</div>`)}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
          ${labeledField('Control positivo', `<input id="ctrl-pos" type="text" value="${escapeHtml(exp.doe.controls.positive)}" style="${ip()}">`)}
          ${labeledField('Control negativo', `<input id="ctrl-neg" type="text" value="${escapeHtml(exp.doe.controls.negative)}" style="${ip()}">`)}
          ${labeledField('Blank', `<input id="ctrl-blk" type="text" value="${escapeHtml(exp.doe.controls.blank)}" style="${ip()}">`)}
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <div style="font-size:12px;font-weight:700;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Factores</div>
            <button id="doe-add-factor" style="${btnPrimary()}">＋ Añadir factor</button>
          </div>
          <div id="doe-factors" style="display:flex;flex-direction:column;gap:8px;"></div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <button id="doe-generate" style="${btnPrimary()}">⚙️ Generar tabla de runs</button>
          <span style="font-size:11px;color:#8b949e;">Full factorial. La semilla se usa al auto-asignar la placa.</span>
        </div>
        <div id="doe-runs"></div>
      </div>
    `;
    const factorsRoot = body.querySelector('#doe-factors');
    function renderFactors() {
      factorsRoot.innerHTML = (exp.doe.factors || []).map((f, i) => `
        <div style="display:grid;grid-template-columns:2fr 1fr 4fr auto;gap:8px;align-items:center;border:1px solid #21262d;border-radius:10px;padding:8px;background:#0d1117;">
          <input data-i="${i}" data-k="name" type="text" placeholder="Nombre (ej: IPTG)" value="${escapeHtml(f.name)}" style="${ip()}">
          <select data-i="${i}" data-k="type" style="${ip()}">
            <option value="categorical" ${f.type==='categorical'?'selected':''}>categorical</option>
            <option value="numeric" ${f.type==='numeric'?'selected':''}>numeric</option>
          </select>
          <input data-i="${i}" data-k="levels" type="text" placeholder="Niveles separados por coma (ej: 0, 0.1, 1.0)" value="${escapeHtml((f.levels||[]).join(', '))}" style="${ip()}">
          <button data-i="${i}" data-k="del" style="${btnDanger()}">×</button>
        </div>
      `).join('') || `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin factores. Añade el primero.</div>`;
      $$('input,select,button', factorsRoot).forEach(el => {
        el.addEventListener('change', onFactorChange);
        if (el.tagName === 'BUTTON') el.addEventListener('click', onFactorChange);
      });
    }
    function onFactorChange(e) {
      const i = parseInt(e.target.dataset.i, 10);
      const k = e.target.dataset.k;
      if (k === 'del') { exp.doe.factors.splice(i, 1); renderFactors(); return; }
      const f = exp.doe.factors[i]; if (!f) return;
      if (k === 'levels') f.levels = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
      else f[k] = e.target.value;
    }
    renderFactors();
    body.querySelector('#doe-add-factor').addEventListener('click', () => {
      exp.doe.factors.push({ name: '', type: 'categorical', levels: [] });
      renderFactors();
    });
    body.querySelector('#doe-reps').addEventListener('change', e => exp.doe.replicates = parseInt(e.target.value,10) || 1);
    body.querySelector('#doe-seed').addEventListener('change', e => exp.doe.randomization_seed = parseInt(e.target.value,10) || 1);
    body.querySelector('#ctrl-pos').addEventListener('change', e => exp.doe.controls.positive = e.target.value);
    body.querySelector('#ctrl-neg').addEventListener('change', e => exp.doe.controls.negative = e.target.value);
    body.querySelector('#ctrl-blk').addEventListener('change', e => exp.doe.controls.blank = e.target.value);
    body.querySelector('#doe-generate').addEventListener('click', () => {
      exp.doe.runs = generateDoeRuns(exp.doe);
      body.querySelector('#doe-total').textContent = exp.doe.runs.length;
      renderRunsTable();
      track('lab_run_center_doe_generated', { runs: exp.doe.runs.length, factors: exp.doe.factors.length });
    });
    function renderRunsTable() {
      const root = body.querySelector('#doe-runs');
      if (!exp.doe.runs.length) { root.innerHTML = ''; return; }
      const factorNames = (exp.doe.factors || []).map(f => f.name).filter(Boolean);
      root.innerHTML = `
        <div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
          <div style="padding:8px 12px;border-bottom:1px solid #21262d;font-size:12px;font-weight:700;color:#e6edf3;display:flex;justify-content:space-between;align-items:center;">
            <span>Tabla de runs (${exp.doe.runs.length})</span>
            <button id="doe-export" style="${btnGhost()}">Copiar CSV</button>
          </div>
          <div style="max-height:340px;overflow:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <thead style="position:sticky;top:0;background:#161b22;">
                <tr><th style="${th()}">#</th><th style="${th()}">run_id</th><th style="${th()}">replica</th>${factorNames.map(n=>`<th style="${th()}">${escapeHtml(n)}</th>`).join('')}</tr>
              </thead>
              <tbody>
                ${exp.doe.runs.map(r => `<tr style="border-top:1px solid #21262d;">
                  <td style="${td()}">${r.order}</td>
                  <td style="${td()};font-family:monospace;color:#79c0ff;">${escapeHtml(r.run_id)}</td>
                  <td style="${td()}">${r.replicate}</td>
                  ${factorNames.map(n => `<td style="${td()}">${escapeHtml(String(r.conditions[n] ?? ''))}</td>`).join('')}
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      root.querySelector('#doe-export').addEventListener('click', async () => {
        const header = ['order','run_id','replicate', ...factorNames].join(',');
        const lines = exp.doe.runs.map(r => [r.order, r.run_id, r.replicate, ...factorNames.map(n => JSON.stringify(r.conditions[n] ?? ''))].join(','));
        const csv = [header, ...lines].join('\n');
        await copyText(csv, 'CSV copiado al portapapeles');
      });
    }
    renderRunsTable();
  }

  /* ─── tab 3: plate map ────────────────────────────────────────────────── */
  function renderPlate(body, exp) {
    const plate = ensurePlateModel(exp);
    const fmt = plate.format === 384 ? 384 : 96;
    const cols = fmt === 384 ? 24 : 12;
    const rowsCount = fmt === 384 ? 16 : 8;
    const rowLetters = 'ABCDEFGHIJKLMNOP'.slice(0, rowsCount).split('');
    selectedPlateWell(exp);

    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1200px;">
        ${sectionTitle('Mapa de placas y muestras')}
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <label style="font-size:12px;color:#8b949e;">Formato:</label>
          <select id="plate-fmt" style="${ip()};max-width:120px;">
            <option value="96"  ${fmt===96?'selected':''}>96 wells</option>
            <option value="384" ${fmt===384?'selected':''}>384 wells</option>
          </select>
          <label style="font-size:12px;color:#8b949e;">Sample/condición:</label>
          <input id="plate-sample" type="text" placeholder="ej: pTac-GFP+IPTG-1mM" style="${ip()};flex:1;min-width:200px;">
          <input id="plate-color" type="color" value="#58a6ff" style="width:40px;height:34px;border:1px solid #30363d;background:#0d1117;border-radius:8px;cursor:pointer;">
          <button id="plate-clear" style="${btnGhost()}">Limpiar placa</button>
          <button id="plate-auto" style="${btnPrimary()}">Auto-asignar runs DOE</button>
        </div>
        <div style="overflow:auto;border:1px solid #21262d;border-radius:10px;padding:12px;background:#0d1117;">
          <div id="plate-grid" style="display:grid;grid-template-columns:auto repeat(${cols},minmax(28px,1fr));gap:3px;min-width:${cols*30+30}px;"></div>
        </div>
        <div id="plate-selection" style="border:1px solid #21262d;background:#0d1117;border-radius:10px;padding:10px;display:grid;gap:6px;font-size:12px;color:#c9d1d9;"></div>
        <div id="plate-audit" style="border:1px solid #21262d;background:#0d1117;border-radius:10px;padding:10px;display:grid;gap:6px;"></div>
      </div>
    `;
    const grid = body.querySelector('#plate-grid');
    const selection = body.querySelector('#plate-selection');
    function renderSelection() {
      const snap = wellSnapshot(exp, state.selectedPlateWell);
      selection.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div><strong style="color:#f0f6fc;">${escapeHtml(snap.well || '—')}</strong> · ${escapeHtml(snap.status)} · ${escapeHtml(snap.label)}</div>
          <div style="color:#8b949e;">Click asigna el sample/color actual; click derecho limpia el well.</div>
        </div>
        ${snap.condition ? `<div style="color:#8b949e;">Condición: ${escapeHtml(snap.condition)}</div>` : ''}
      `;
    }
    function renderGrid() {
      grid.innerHTML = '';
      // header
      grid.appendChild(cell('', 'header'));
      for (let c = 1; c <= cols; c++) grid.appendChild(cell(String(c), 'header'));
      for (const r of rowLetters) {
        grid.appendChild(cell(r, 'header'));
        for (let c = 1; c <= cols; c++) {
          const id = `${r}${c}`;
          const w = exp.plate.wells[id];
          const el = cell('', 'well', id, w);
          grid.appendChild(el);
        }
      }
      renderSelection();
      renderPlateAudit();
    }
    function renderPlateAudit() {
      const slot = body.querySelector('#plate-audit');
      if (!slot) return;
      const api = plateAuditApi();
      if (!api) {
        slot.innerHTML = '';
        return;
      }
      try {
        slot.innerHTML = plateAuditMarkup(api.audit(plateAuditInput(exp)));
      } catch (error) {
        slot.innerHTML = `<div style="color:#f85149;font-size:12px;">E-DOE: ${escapeHtml(error.message)}</div>`;
      }
    }
    function cell(text, kind, id, w) {
      const el = document.createElement('div');
      if (kind === 'header') {
        el.textContent = text;
        el.style.cssText = 'font-size:10px;color:#8b949e;text-align:center;padding:4px;font-weight:700;';
      } else {
        const selected = state.selectedPlateWell === id;
        el.dataset.id = id;
        el.title = id + (w ? ' · ' + (w.sample || '') : '');
        el.style.cssText = `border:1px solid ${selected ? '#7ee787' : '#30363d'};border-radius:50%;height:28px;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:9px;color:#fff;background:${selected ? 'rgba(46,160,67,0.28)' : (w && w.color || '#161b22')};box-shadow:${selected ? '0 0 0 2px rgba(46,160,67,0.18)' : 'none'};`;
        if (w && w.sample) el.textContent = '●';
        el.addEventListener('click', async () => {
          state.selectedPlateWell = id;
          const sample = body.querySelector('#plate-sample').value.trim();
          const color = body.querySelector('#plate-color').value;
          if (!sample) {
            setWorkbenchConsoleOutput(`Well ${id} seleccionado`, wellSnapshot(exp, id).occupied ? JSON.stringify(wellSnapshot(exp, id), null, 2) : 'Well libre. Escribe un sample/condición para asignarlo.');
            renderGrid();
            return;
          }
          exp.plate.wells[id] = { sample, color, condition: sample, status: 'assigned', source: 'plate-map' };
          setWorkbenchConsoleOutput(`Well ${id} asignado`, `Sample/condición: ${sample}`);
          await persistExperiment(exp);
          toast(`${id} asignado`, 'success');
          renderGrid();
        });
        el.addEventListener('contextmenu', async e => {
          e.preventDefault();
          state.selectedPlateWell = id;
          delete exp.plate.wells[id];
          (exp.samples || []).forEach(sample => { if (sample.well === id) sample.well = ''; });
          setWorkbenchConsoleOutput(`Well ${id} limpiado`, 'Asignación retirada del mapa de placa.');
          await persistExperiment(exp);
          renderGrid();
        });
      }
      return el;
    }
    renderGrid();
    body.querySelector('#plate-fmt').addEventListener('change', e => {
      exp.plate.format = parseInt(e.target.value, 10);
      exp.plate.wells = {};
      state.selectedPlateWell = '';
      renderPlate(body, exp);
    });
    body.querySelector('#plate-clear').addEventListener('click', async () => {
      exp.plate.wells = {};
      (exp.samples || []).forEach(sample => { sample.well = ''; });
      setWorkbenchConsoleOutput('Placa limpiada', 'Todos los wells quedaron libres.');
      await persistExperiment(exp);
      renderGrid();
    });
    body.querySelector('#plate-auto').addEventListener('click', async () => {
      const runs = exp.doe.runs || [];
      if (!runs.length) { toast('Genera primero la tabla de runs en la pestaña DOE', 'warning'); return; }
      const blockedIds = new Set();
      Object.entries(exp.plate.wells || {}).forEach(([id, well]) => {
        if (well && (well.blocked === true || well.status === 'blocked')) blockedIds.add(id);
      });
      (exp.samples || []).forEach((sample) => {
        if (sample && sample.status === 'blocked' && sample.well) blockedIds.add(sample.well);
      });
      const preserved = {};
      blockedIds.forEach((id) => {
        preserved[id] = Object.assign({}, exp.plate.wells[id] || {}, { blocked: true, status: 'blocked' });
      });
      exp.plate.wells = preserved;
      const palette = ['#58a6ff','#7ee787','#d29922','#f85149','#bc8cff','#ff7b72','#39d353','#79c0ff'];
      let idx = 0;
      let placed = 0;
      for (const r of runs) {
        while (idx < rowLetters.length * cols) {
          const row = rowLetters[Math.floor(idx / cols)];
          const col = (idx % cols) + 1;
          if (!blockedIds.has(`${row}${col}`)) break;
          idx += 1;
        }
        if (idx >= rowLetters.length * cols) break;
        const row = rowLetters[Math.floor(idx / cols)];
        const col = (idx % cols) + 1;
        const condStr = Object.entries(r.conditions || {}).map(([k, v]) => `${k}=${v}`).join('|');
        exp.plate.wells[`${row}${col}`] = {
          sample: `${r.run_id} r${r.replicate}`,
          condition: condStr,
          conditions: Object.assign({}, r.conditions || {}),
          run_id: r.run_id,
          replicate: r.replicate,
          color: palette[Object.keys(r.conditions || {}).length ? (Object.values(r.conditions).join('').length % palette.length) : (idx % palette.length)],
        };
        idx += 1;
        placed += 1;
      }
      let swapNote = '';
      const api = plateAuditApi();
      if (api) {
        try {
          const before = api.audit(plateAuditInput(exp));
          if (before.swaps.length) {
            exp.plate.wells = api.applySwaps(exp.plate.wells, before.swaps);
            exp.plate.auditSwaps = before.swaps.map((swap) => swap.label);
            swapNote = ` Reparación (${before.swaps.length}): ${before.swaps.map((swap) => swap.label).join(', ')}.`;
          } else {
            exp.plate.auditSwaps = [];
          }
          const notes = before.diagnostics.map((item) => item.message).join('\n');
          setWorkbenchConsoleOutput('Auto-asignar runs DOE', `${placed} runs asignados a la placa.${swapNote}${notes ? `\n${notes}` : ''}`);
        } catch (error) {
          setWorkbenchConsoleOutput('Auto-asignar runs DOE', `${placed} runs asignados a la placa. La auditoría no pudo calcular el diff: ${error.message}`);
        }
      } else {
        setWorkbenchConsoleOutput('Auto-asignar runs DOE', `${placed} runs asignados a la placa.`);
      }
      state.selectedPlateWell = Object.keys(exp.plate.wells)[0] || '';
      await persistExperiment(exp);
      renderGrid();
      toast(`${placed} runs asignados a la placa${swapNote ? ' · diff aplicado' : ''}`, 'success');
    });
  }

  /* ─── tab 4: sample manifest ─────────────────────────────────────────── */
  function renderSamples(body, exp) {
    exp.samples = exp.samples || [];
    const wellsCount = Object.keys(exp.plate.wells || {}).length;
    const readyCount = exp.samples.filter(sample => sample.status === 'ready' || sample.status === 'measured').length;
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1250px;">
        ${sectionTitle('Manifiesto de muestras · IDs, barcodes, wells, ubicación y estado')}
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
          ${kpiCard('Muestras', exp.samples.length, '#79c0ff')}
          ${kpiCard('Listas/medidas', readyCount, '#7ee787')}
          ${kpiCard('Wells asignados', wellsCount, '#bc8cff')}
          ${kpiCard('Sin ubicación', exp.samples.filter(sample => !(sample.location || '').trim()).length, '#d29922')}
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 0.8fr 0.7fr 0.8fr 1fr 0.9fr auto;gap:8px;align-items:end;">
          ${labeledField('Sample ID', `<input id="sm-id" type="text" placeholder="EXP042-A01" style="${ip()}">`)}
          ${labeledField('Barcode', `<input id="sm-barcode" type="text" placeholder="BC-0001" style="${ip()}">`)}
          ${labeledField('Condición', `<input id="sm-condition" type="text" placeholder="IPTG=0.1|37C" style="${ip()}">`)}
          ${labeledField('Well', `<input id="sm-well" type="text" placeholder="A1" style="${ip()}">`)}
          ${labeledField('Volumen', `<input id="sm-volume" type="number" placeholder="50" style="${ip()}">`)}
          ${labeledField('Unidad', `<input id="sm-unit" type="text" value="uL" style="${ip()}">`)}
          ${labeledField('Ubicación', `<input id="sm-location" type="text" placeholder="Fridge 2 / Box A" style="${ip()}">`)}
          ${labeledField('Estado', `<select id="sm-status" style="${ip()}">${['planned','prepared','ready','incubating','measured','discarded','blocked'].map(s=>`<option value="${s}">${s}</option>`).join('')}</select>`)}
          <button id="sm-add" style="${btnPrimary()}">＋ Añadir</button>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button id="sm-from-plate" style="${btnGhost()}">Importar desde placa</button>
          <button id="sm-from-doe" style="${btnGhost()}">Importar desde DOE</button>
          <button id="sm-copy-csv" style="${btnGhost()}">Copiar CSV</button>
          <button id="sm-open-eln" style="${btnGhost()}">Abrir ELN</button>
        </div>
        <div id="sm-list"></div>
      </div>
    `;

    function renderList() {
      const root = body.querySelector('#sm-list');
      if (!exp.samples.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin muestras. Puedes importarlas desde placa/DOE o añadirlas manualmente.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;position:sticky;top:0;"><tr>
            <th style="${th()}">Sample</th><th style="${th()}">Barcode</th><th style="${th()}">Condición</th><th style="${th()}">Well</th><th style="${th()}">Volumen</th><th style="${th()}">Ubicación</th><th style="${th()}">Estado</th><th style="${th()}"></th>
          </tr></thead>
          <tbody>${exp.samples.map((sample, index) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()};font-family:monospace;color:#79c0ff;">${escapeHtml(sample.sample_id || '')}</td>
            <td style="${td()};font-family:monospace;color:#c9d1d9;">${escapeHtml(sample.barcode || '')}</td>
            <td style="${td()};max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(sample.condition || '')}</td>
            <td style="${td()};font-weight:800;color:#bc8cff;">${escapeHtml(sample.well || '')}</td>
            <td style="${td()};white-space:nowrap;">${escapeHtml(String(sample.volume || ''))} ${escapeHtml(sample.unit || '')}</td>
            <td style="${td()};color:#8b949e;">${escapeHtml(sample.location || '')}</td>
            <td style="${td()};"><select data-sm-status="${index}" style="${ip()};max-width:135px;">${['planned','prepared','ready','incubating','measured','discarded','blocked'].map(s=>`<option value="${s}" ${sample.status===s?'selected':''}>${s}</option>`).join('')}</select></td>
            <td style="${td()};white-space:nowrap;"><button data-sm-lineage="${index}" style="${btnGhost()}">Linaje</button><button data-sm-del="${index}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('[data-sm-status]', root).forEach(sel => sel.addEventListener('change', () => {
        const sample = exp.samples[parseInt(sel.dataset.smStatus, 10)];
        if (sample) sample.status = sel.value;
      }));
      $$('[data-sm-del]', root).forEach(btn => btn.addEventListener('click', () => {
        exp.samples.splice(parseInt(btn.dataset.smDel, 10), 1);
        renderSamples(body, exp);
        renderChrome(exp);
      }));
      $$('[data-sm-lineage]', root).forEach(btn => btn.addEventListener('click', () => {
        const sample = exp.samples[parseInt(btn.dataset.smLineage, 10)];
        if (!sample) return;
        exp.lineage.push({
          from: sample.source || sample.condition || 'sample input',
          to: sample.sample_id || sample.barcode || sample.well || 'sample',
          kind: sample.type || 'muestra',
          note: `well=${sample.well || 'NA'}; location=${sample.location || 'NA'}`,
          when: nowIso(),
        });
        toast('Enlace de linaje añadido', 'success');
      }));
    }

    function addSample(sample) {
      exp.samples.push(Object.assign({
        type: 'sample',
        source: exp.title,
        status: 'planned',
        unit: 'uL',
        created_at: nowIso(),
      }, sample));
    }

    renderList();
    body.querySelector('#sm-add').addEventListener('click', () => {
      const sampleId = body.querySelector('#sm-id').value.trim();
      const condition = body.querySelector('#sm-condition').value.trim();
      if (!sampleId && !condition) { toast('Introduce sample ID o condición', 'warning'); return; }
      addSample({
        sample_id: sampleId || `${exp.id.slice(0, 8)}-S${String(exp.samples.length + 1).padStart(2, '0')}`,
        barcode: body.querySelector('#sm-barcode').value.trim(),
        condition,
        well: body.querySelector('#sm-well').value.trim().toUpperCase(),
        volume: body.querySelector('#sm-volume').value.trim(),
        unit: body.querySelector('#sm-unit').value.trim() || 'uL',
        location: body.querySelector('#sm-location').value.trim(),
        status: body.querySelector('#sm-status').value,
      });
      renderSamples(body, exp);
      renderChrome(exp);
    });
    body.querySelector('#sm-from-plate').addEventListener('click', () => {
      const existing = new Set(exp.samples.map(sample => sample.well).filter(Boolean));
      let added = 0;
      Object.entries(exp.plate.wells || {}).forEach(([well, data]) => {
        if (existing.has(well)) return;
        addSample({
          sample_id: `${exp.id.slice(0, 8)}-${well}`,
          barcode: '',
          condition: data.condition || data.sample || '',
          well,
          volume: '',
          unit: 'uL',
          location: 'plate',
          status: 'planned',
        });
        added++;
      });
      renderSamples(body, exp);
      renderChrome(exp);
      toast(added ? `${added} muestras importadas desde placa` : 'No hay wells nuevos que importar', added ? 'success' : 'info');
    });
    body.querySelector('#sm-from-doe').addEventListener('click', () => {
      const existing = new Set(exp.samples.map(sample => sample.sample_id).filter(Boolean));
      let added = 0;
      (exp.doe.runs || []).forEach(run => {
        const sampleId = `${exp.id.slice(0, 8)}-${run.run_id}`;
        if (existing.has(sampleId)) return;
        addSample({
          sample_id: sampleId,
          barcode: '',
          condition: Object.entries(run.conditions || {}).map(([k, v]) => `${k}=${v}`).join('|'),
          well: '',
          volume: '',
          unit: 'uL',
          location: 'pending plate assignment',
          status: 'planned',
        });
        added++;
      });
      renderSamples(body, exp);
      renderChrome(exp);
      toast(added ? `${added} muestras importadas desde DOE` : 'Genera DOE o evita duplicados antes de importar', added ? 'success' : 'warning');
    });
    body.querySelector('#sm-copy-csv').addEventListener('click', async () => {
      const header = ['sample_id','barcode','type','condition','source','well','volume','unit','location','status'].join(',');
      const lines = exp.samples.map(sample => ['sample_id','barcode','type','condition','source','well','volume','unit','location','status'].map(key => JSON.stringify(sample[key] || '')).join(','));
      await copyText([header, ...lines].join('\n'), 'Manifiesto de muestras copiado como CSV');
      track('lab_run_center_samples_csv', { experiment_id: exp.id, samples: exp.samples.length });
    });
    body.querySelector('#sm-open-eln').addEventListener('click', () => openTool('ELN Manager', {
      title: exp.title,
      experimentId: exp.id,
      samples: exp.samples,
    }));
  }

  /* ─── tab 5: reagents & stock ─────────────────────────────────────────── */
  function renderReagents(body, exp) {
    const dash = state.inventoryDashboard || {};
    const inv = state.inventory || [];
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1200px;">
        ${sectionTitle('Reagentes necesarios y stock disponible (LIMS)')}
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
          ${kpiCard('Batches en stock', inv.length || 0)}
          ${kpiCard('Bajos / críticos', inventoryLowStockCount(dash), '#d29922')}
          ${kpiCard('Caducados', inventoryExpiredCount(dash), '#f85149')}
          ${kpiCard('Reservados', (exp.reagents || []).filter(r => r.reserved).length, '#7ee787')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="rg-name" type="text" placeholder="Reagente (LB, IPTG, kanamicina...)" style="${ip()};flex:1;min-width:180px;">
          <input id="rg-qty"  type="number" placeholder="Cantidad" style="${ip()};max-width:120px;">
          <input id="rg-unit" type="text" placeholder="unidad (uL, mg)" style="${ip()};max-width:140px;">
          <button id="rg-add" style="${btnPrimary()}">＋ Añadir</button>
          <button id="rg-refresh" style="${btnGhost()}">↻ Refrescar LIMS</button>
        </div>
        <div id="rg-list"></div>
        <div>
          <div style="font-size:12px;font-weight:700;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;">Inventario disponible (LIMS)</div>
          <div id="rg-inv" style="border:1px solid #21262d;border-radius:10px;background:#0d1117;max-height:280px;overflow:auto;"></div>
        </div>
      </div>
    `;
    function renderList() {
      const root = body.querySelector('#rg-list');
      if (!exp.reagents.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin reagentes definidos.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr>
            <th style="${th()}">Reagente</th><th style="${th()}">Cantidad</th><th style="${th()}">Unidad</th><th style="${th()}">Stock</th><th style="${th()}">Reservado</th><th style="${th()}"></th>
          </tr></thead>
          <tbody>
            ${exp.reagents.map((r,i) => {
              const match = inv.find(b => (b.name||'').toLowerCase() === (r.name||'').toLowerCase() || (b.sku||'') === r.sku);
              const stock = match ? `${match.quantity ?? '?'} ${match.unit || ''}` : '<span style="color:#f85149;">no disponible</span>';
              return `<tr style="border-top:1px solid #21262d;">
                <td style="${td()}">${escapeHtml(r.name)}</td>
                <td style="${td()}">${escapeHtml(String(r.qty_needed||''))}</td>
                <td style="${td()}">${escapeHtml(r.unit||'')}</td>
                <td style="${td()}">${stock}</td>
                <td style="${td()}">${r.reserved ? '✓' : '—'}</td>
                <td style="${td()};white-space:nowrap;">
                  <button data-i="${i}" data-act="reserve" style="${btnGhost()}" ${match?'':'disabled'}>Reservar</button>
                  <button data-i="${i}" data-act="del" style="${btnDanger()}">×</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
      $$('button[data-act]', root).forEach(b => b.addEventListener('click', async () => {
        const i = parseInt(b.dataset.i, 10);
        const r = exp.reagents[i]; if (!r) return;
        if (b.dataset.act === 'del') { exp.reagents.splice(i,1); renderList(); return; }
        if (b.dataset.act === 'reserve') {
          const match = inv.find(x => (x.name||'').toLowerCase() === (r.name||'').toLowerCase());
          if (!match) { toast('Sin batch disponible para este reagente', 'warning'); return; }
          if (ipcOk('experimentalDataRecordInventoryUsage')) {
            try {
              assertIpcSuccess(await window.synbio.experimentalDataRecordInventoryUsage({
                batch_id: match.id || match.batch_id,
                quantity: parseFloat(r.qty_needed) || 0,
                unit: r.unit || match.unit,
                purpose: `Lab Run Center · ${exp.title} (${exp.id})`,
                experiment_id: exp.id,
                user: localUser(),
                ts: nowIso(),
              }), 'Error registrando consumo de inventario.');
              r.reserved = true;
              r.batch_id = match.id || match.batch_id;
              toast('Reagente reservado en LIMS', 'success');
              track('lab_run_center_reagent_reserved', { name: r.name, qty: r.qty_needed });
              await loadInventory();
              renderReagents(body, exp);
            } catch (err) { toast('No se pudo reservar: ' + (err && err.message || err), 'error'); }
          } else {
            r.reserved = true;
            renderList();
          }
        }
      }));
    }
    renderList();
    function renderInv() {
      const root = body.querySelector('#rg-inv');
      if (!inv.length) { root.innerHTML = `<div style="padding:14px;color:#8b949e;font-size:12px;text-align:center;">Inventario LIMS vacío o no disponible.</div>`; return; }
      root.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead style="background:#161b22;position:sticky;top:0;"><tr>
          <th style="${th()}">Nombre</th><th style="${th()}">SKU</th><th style="${th()}">Cantidad</th><th style="${th()}">Unidad</th><th style="${th()}">Vence</th><th style="${th()}"></th>
        </tr></thead>
        <tbody>${inv.slice(0, 200).map((b,i) => `<tr style="border-top:1px solid #21262d;">
          <td style="${td()}">${escapeHtml(b.name||'—')}</td>
          <td style="${td()};font-family:monospace;color:#8b949e;">${escapeHtml(b.sku||'')}</td>
          <td style="${td()}">${escapeHtml(String(b.quantity ?? ''))}</td>
          <td style="${td()}">${escapeHtml(b.unit||'')}</td>
          <td style="${td()}">${escapeHtml((b.expiry_date||b.expires_at||'').slice(0,10))}</td>
          <td style="${td()}"><button data-i="${i}" class="rg-pull" style="${btnGhost()}">＋ a reagentes</button></td>
        </tr>`).join('')}</tbody></table>`;
      $$('.rg-pull', root).forEach(btn => btn.addEventListener('click', () => {
        const i = parseInt(btn.dataset.i, 10);
        const b = inv[i]; if (!b) return;
        exp.reagents.push({ name: b.name, sku: b.sku, qty_needed: 0, unit: b.unit || '', reserved: false, batch_id: b.id || b.batch_id });
        renderList();
      }));
    }
    renderInv();
    body.querySelector('#rg-add').addEventListener('click', () => {
      const name = body.querySelector('#rg-name').value.trim();
      if (!name) return;
      exp.reagents.push({
        name,
        qty_needed: parseFloat(body.querySelector('#rg-qty').value) || 0,
        unit: body.querySelector('#rg-unit').value.trim(),
        reserved: false,
      });
      body.querySelector('#rg-name').value = '';
      body.querySelector('#rg-qty').value = '';
      body.querySelector('#rg-unit').value = '';
      renderList();
    });
    body.querySelector('#rg-refresh').addEventListener('click', async () => {
      await loadInventory();
      renderReagents(body, exp);
      toast('Inventario LIMS actualizado', 'success');
    });
  }

  /* ─── tab 5: protocol & equipment ─────────────────────────────────────── */
  function renderProtocol(body, exp) {
    exp.protocol_link.equipment_checks = exp.protocol_link.equipment_checks || [];
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1200px;">
        ${sectionTitle('Protocolo paso a paso & equipo')}
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;">
          ${kpiCard('Pasos', (exp.protocol_link.steps || []).length, '#79c0ff')}
          ${kpiCard('Duración', `${estimateProtocolMinutes(exp)} min`, '#7ee787')}
          ${kpiCard('Equipos', (exp.protocol_link.equipment || []).length, '#d2a8ff')}
          ${kpiCard('Preflight ok', exp.protocol_link.equipment_checks.filter(check => check.status === 'ready' || check.status === 'ok').length + '/' + exp.protocol_link.equipment_checks.length, '#7ee787')}
          ${kpiCard('Calendario', (exp.calendar || []).length, '#ffa657')}
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px;">
          ${labeledField('Protocolo enlazado (título)', `<input id="prot-title" type="text" value="${escapeHtml(exp.protocol_link.protocol_title)}" style="${ip()}">`)}
          ${labeledField('Equipos (separados por coma)', `<input id="prot-equip" type="text" value="${escapeHtml((exp.protocol_link.equipment||[]).join(', '))}" placeholder="Opentrons OT-2, Tecan Spark, Bioneer T-100" style="${ip()}">`)}
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
            <div style="font-size:12px;font-weight:700;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Preflight de equipo</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button id="prot-seed-checks" style="${btnGhost()}">Generar checks desde equipos</button>
              <button id="prot-add-check" style="${btnPrimary()}">＋ Check</button>
            </div>
          </div>
          <div id="prot-checks" style="display:flex;flex-direction:column;gap:6px;"></div>
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <div style="font-size:12px;font-weight:700;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Pasos</div>
            <div style="display:flex;gap:6px;">
              <button id="prot-add-step" style="${btnPrimary()}">＋ Paso</button>
              <button id="prot-from-tp" style="${btnGhost()}">Abrir Protocol Generator</button>
              <button id="prot-seed-cal" style="${btnGhost()}">Sembrar calendario</button>
            </div>
          </div>
          <div id="prot-steps" style="display:flex;flex-direction:column;gap:6px;"></div>
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <div style="font-size:12px;font-weight:700;color:#e6edf3;text-transform:uppercase;letter-spacing:0.5px;">Stub Opentrons (Python)</div>
            <div style="display:flex;gap:6px;">
              <button id="prot-gen-stub" style="${btnPrimary()}">⚙️ Generar stub</button>
              <button id="prot-copy-stub" style="${btnGhost()}">Copiar</button>
              <button id="prot-open-ot" style="${btnGhost()}">Abrir Opentrons Control</button>
            </div>
          </div>
          <textarea id="prot-stub" rows="14" style="${tx()};font-family:monospace;font-size:11px;">${escapeHtml(exp.protocol_link.opentrons_stub||'')}</textarea>
        </div>
      </div>
    `;
    function renderSteps() {
      const root = body.querySelector('#prot-steps');
      if (!exp.protocol_link.steps.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin pasos.</div>`;
        return;
      }
      root.innerHTML = exp.protocol_link.steps.map((s, i) => `
        <div style="display:grid;grid-template-columns:auto 4fr 1fr 1.4fr auto;gap:8px;align-items:center;border:1px solid #21262d;border-radius:10px;padding:8px;background:#0d1117;">
          <div style="color:#79c0ff;font-weight:700;font-size:12px;width:28px;text-align:center;">${i+1}</div>
          <input data-i="${i}" data-k="step" type="text" value="${escapeHtml(s.step||'')}" style="${ip()}">
          <input data-i="${i}" data-k="duration_min" type="number" placeholder="min" value="${s.duration_min||''}" style="${ip()}">
          <input data-i="${i}" data-k="instrument" type="text" placeholder="instrumento" value="${escapeHtml(s.instrument||'')}" style="${ip()}">
          <button data-i="${i}" data-k="del" style="${btnDanger()}">×</button>
        </div>
      `).join('');
      $$('input,button', root).forEach(el => {
        el.addEventListener('change', e => {
          const i = parseInt(e.target.dataset.i,10), k = e.target.dataset.k;
          if (k === 'del') return;
          const s = exp.protocol_link.steps[i]; if (!s) return;
          s[k] = (k === 'duration_min') ? (parseFloat(e.target.value)||0) : e.target.value;
        });
        if (el.tagName === 'BUTTON') el.addEventListener('click', e => {
          const i = parseInt(e.target.dataset.i,10);
          exp.protocol_link.steps.splice(i,1); renderSteps();
        });
      });
    }
    function renderChecks() {
      const root = body.querySelector('#prot-checks');
      if (!exp.protocol_link.equipment_checks.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin checks de equipo. Genera checks desde equipos o añade uno manual.</div>`;
        return;
      }
      root.innerHTML = exp.protocol_link.equipment_checks.map((check, i) => `
        <div style="display:grid;grid-template-columns:1.4fr 2fr 1.2fr 1fr 1fr auto;gap:8px;align-items:center;border:1px solid #21262d;border-radius:10px;padding:8px;background:#0d1117;">
          <input data-check-i="${i}" data-check-k="equipment" type="text" value="${escapeHtml(check.equipment || '')}" placeholder="equipo" style="${ip()}">
          <input data-check-i="${i}" data-check-k="check" type="text" value="${escapeHtml(check.check || '')}" placeholder="calibración / limpieza / deck setup" style="${ip()}">
          <input data-check-i="${i}" data-check-k="due_at" type="datetime-local" value="${escapeHtml(safeDateTimeLocal(check.due_at || exp.metadata.scheduled_for || nowIso()))}" style="${ip()}">
          <select data-check-i="${i}" data-check-k="status" style="${ip()}">${['pending','ready','ok','blocked','needs-service'].map(s => `<option value="${s}" ${check.status===s?'selected':''}>${s}</option>`).join('')}</select>
          <input data-check-i="${i}" data-check-k="owner" type="text" value="${escapeHtml(check.owner || localUser())}" placeholder="owner" style="${ip()}">
          <button data-check-i="${i}" data-check-k="del" style="${btnDanger()}">×</button>
        </div>`).join('');
      $$('[data-check-i]', root).forEach(el => {
        const handler = e => {
          const i = parseInt(e.target.dataset.checkI, 10);
          const k = e.target.dataset.checkK;
          if (k === 'del') { exp.protocol_link.equipment_checks.splice(i, 1); renderChecks(); renderChrome(exp); return; }
          const check = exp.protocol_link.equipment_checks[i];
          if (!check) return;
          check[k] = k === 'due_at' && e.target.value ? new Date(e.target.value).toISOString() : e.target.value;
          renderChrome(exp);
        };
        el.addEventListener(el.tagName === 'BUTTON' ? 'click' : 'change', handler);
      });
    }
    renderSteps();
    renderChecks();
    body.querySelector('#prot-add-step').addEventListener('click', () => {
      exp.protocol_link.steps.push({ step: '', duration_min: 0, instrument: '' });
      renderSteps();
    });
    body.querySelector('#prot-add-check').addEventListener('click', () => {
      exp.protocol_link.equipment_checks.push({ equipment: '', check: '', due_at: exp.metadata.scheduled_for || nowIso(), status: 'pending', owner: localUser() });
      renderChecks();
      renderChrome(exp);
    });
    body.querySelector('#prot-seed-checks').addEventListener('click', () => {
      const existing = new Set(exp.protocol_link.equipment_checks.map(check => `${check.equipment}|${check.check}`));
      const equipment = exp.protocol_link.equipment || [];
      let added = 0;
      equipment.forEach(name => {
        ['Disponibilidad reservada', 'Limpieza/descontaminación', 'Calibración vigente'].forEach(checkName => {
          const key = `${name}|${checkName}`;
          if (existing.has(key)) return;
          exp.protocol_link.equipment_checks.push({ equipment: name, check: checkName, due_at: exp.metadata.scheduled_for || nowIso(), status: 'pending', owner: exp.control.run_owner || localUser() });
          added++;
        });
      });
      renderChecks();
      renderChrome(exp);
      toast(added ? `${added} checks de equipo generados` : 'Añade equipos o evita duplicados antes de generar checks', added ? 'success' : 'warning');
    });
    body.querySelector('#prot-from-tp').addEventListener('click', () => {
      openTool('Protocol Generator', {
        title: exp.title,
        experimentId: exp.id,
        steps: exp.protocol_link.steps,
        reagents: exp.reagents,
      });
    });
    body.querySelector('#prot-seed-cal').addEventListener('click', () => {
      const created = seedCalendarFromProtocol(exp);
      toast(created ? `Calendario generado con ${created} entradas` : 'Añade pasos antes de sembrar el calendario', created ? 'success' : 'warning');
      renderChrome(exp);
    });
    body.querySelector('#prot-title').addEventListener('change', e => exp.protocol_link.protocol_title = e.target.value);
    body.querySelector('#prot-equip').addEventListener('change', e => exp.protocol_link.equipment = e.target.value.split(',').map(s=>s.trim()).filter(Boolean));
    body.querySelector('#prot-gen-stub').addEventListener('click', () => {
      exp.protocol_link.opentrons_stub = buildOpentronsStub(exp);
      body.querySelector('#prot-stub').value = exp.protocol_link.opentrons_stub;
      toast('Stub Opentrons generado', 'success');
      track('lab_run_center_opentrons_stub', { wells: Object.keys(exp.plate.wells||{}).length });
    });
    body.querySelector('#prot-copy-stub').addEventListener('click', async () => {
      await copyText(body.querySelector('#prot-stub').value, 'Stub copiado');
    });
    body.querySelector('#prot-open-ot').addEventListener('click', () => {
      openTool('Opentrons Control', {
        title: exp.title,
        experimentId: exp.id,
        opentrons_stub: exp.protocol_link.opentrons_stub,
      });
    });
    body.querySelector('#prot-stub').addEventListener('change', e => exp.protocol_link.opentrons_stub = e.target.value);
  }

  /* ─── tab 6: calendar ─────────────────────────────────────────────────── */
  function renderCalendar(body, exp) {
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1100px;">
        ${sectionTitle('Calendario de runs · qué hago hoy, qué incuba, qué mido mañana')}
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;align-items:end;">
          ${labeledField('Cuándo', `<input id="cal-when" type="datetime-local" style="${ip()}">`)}
          ${labeledField('Título', `<input id="cal-title" type="text" placeholder="Inocular preculturas" style="${ip()}">`)}
          ${labeledField('Estado', `<select id="cal-status" style="${ip()}">${['todo','incubando','medir','done','blocked'].map(s=>`<option value="${s}">${s}</option>`).join('')}</select>`)}
          <button id="cal-add" style="${btnPrimary()}">＋ Añadir</button>
        </div>
        <div id="cal-list" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>
    `;
    function renderList() {
      const root = body.querySelector('#cal-list');
      const items = (exp.calendar || []).map((item, index) => ({ item, index })).sort((a,b) => (a.item.when||'').localeCompare(b.item.when||''));
      if (!items.length) { root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin tareas.</div>`; return; }
      const today = new Date().toISOString().slice(0,10);
      root.innerHTML = items.map(({ item: it, index }) => {
        const day = (it.when||'').slice(0,10);
        const isToday = day === today;
        const color = ({ todo:'#8b949e', incubando:'#d29922', medir:'#79c0ff', done:'#7ee787', blocked:'#f85149' })[it.status] || '#8b949e';
        return `<div style="border:1px solid ${isToday?'#1f6feb':'#21262d'};background:${isToday?'rgba(31,111,235,0.08)':'#0d1117'};border-radius:10px;padding:8px 10px;display:grid;grid-template-columns:auto 1fr auto auto;gap:10px;align-items:center;">
          <span style="width:8px;height:8px;border-radius:50%;background:${color};"></span>
          <div>
            <div style="font-size:13px;color:#e6edf3;font-weight:600;">${escapeHtml(it.title)}</div>
            <div style="font-size:11px;color:#8b949e;">${escapeHtml((it.when||'').replace('T',' ').slice(0,16))} · ${escapeHtml(it.owner||localUser())}</div>
          </div>
          <select data-i="${index}" data-k="status" style="${ip()};max-width:130px;">${['todo','incubando','medir','done','blocked'].map(s=>`<option value="${s}" ${it.status===s?'selected':''}>${s}</option>`).join('')}</select>
          <button data-i="${index}" data-k="del" style="${btnDanger()}">×</button>
        </div>`;
      }).join('');
      $$('select,button', root).forEach(el => el.addEventListener('change', onChange));
      $$('button', root).forEach(el => el.addEventListener('click', onChange));
      function onChange(e) {
        const i = parseInt(e.target.dataset.i,10), k = e.target.dataset.k;
        if (k === 'del') { exp.calendar.splice(i,1); renderList(); return; }
        if (k === 'status') exp.calendar[i].status = e.target.value;
      }
    }
    renderList();
    body.querySelector('#cal-add').addEventListener('click', () => {
      const when = body.querySelector('#cal-when').value;
      const title = body.querySelector('#cal-title').value.trim();
      const status = body.querySelector('#cal-status').value;
      if (!title) { toast('Pon un título', 'warning'); return; }
      exp.calendar.push({ when: when ? new Date(when).toISOString() : nowIso(), title, status, owner: localUser() });
      body.querySelector('#cal-title').value = '';
      renderList();
    });
  }

  /* ─── tab 7: lineage / traceability ───────────────────────────────────── */
  function renderLineage(body, exp) {
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1100px;">
        ${sectionTitle('Trazabilidad: constructo → clon → cultivo → medición')}
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;align-items:end;">
          ${labeledField('De', `<input id="lin-from" type="text" placeholder="constructo: pTac-GFP" style="${ip()}">`)}
          ${labeledField('A', `<input id="lin-to" type="text" placeholder="clon: clon-3 · cultivo: T0 · medición: M-12h" style="${ip()}">`)}
          ${labeledField('Tipo', `<select id="lin-kind" style="${ip()}">${['transformación','colonia','precultivo','cultivo','medición','derivado'].map(s=>`<option value="${s}">${s}</option>`).join('')}</select>`)}
          ${labeledField('Nota', `<input id="lin-note" type="text" placeholder="opcional" style="${ip()}">`)}
          <button id="lin-add" style="${btnPrimary()}">＋ Enlazar</button>
        </div>
        <div id="lin-list"></div>
      </div>
    `;
    function renderList() {
      const root = body.querySelector('#lin-list');
      if (!exp.lineage.length) { root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin enlaces de trazabilidad.</div>`; return; }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr><th style="${th()}">De</th><th style="${th()}">→</th><th style="${th()}">A</th><th style="${th()}">Tipo</th><th style="${th()}">Cuándo</th><th style="${th()}">Nota</th><th style="${th()}"></th></tr></thead>
          <tbody>${exp.lineage.map((l,i) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()};font-family:monospace;color:#79c0ff;">${escapeHtml(l.from||'')}</td>
            <td style="${td()};color:#8b949e;">→</td>
            <td style="${td()};font-family:monospace;color:#7ee787;">${escapeHtml(l.to||'')}</td>
            <td style="${td()}">${escapeHtml(l.kind||'')}</td>
            <td style="${td()};color:#8b949e;">${escapeHtml((l.when||'').replace('T',' ').slice(0,16))}</td>
            <td style="${td()}">${escapeHtml(l.note||'')}</td>
            <td style="${td()}"><button data-i="${i}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('button[data-i]', root).forEach(b => b.addEventListener('click', () => {
        exp.lineage.splice(parseInt(b.dataset.i,10), 1); renderList();
      }));
    }
    renderList();
    body.querySelector('#lin-add').addEventListener('click', () => {
      const from = body.querySelector('#lin-from').value.trim();
      const to = body.querySelector('#lin-to').value.trim();
      if (!from || !to) { toast('Indica origen y destino', 'warning'); return; }
      exp.lineage.push({
        from, to,
        kind: body.querySelector('#lin-kind').value,
        note: body.querySelector('#lin-note').value.trim(),
        when: nowIso(),
      });
      body.querySelector('#lin-from').value = '';
      body.querySelector('#lin-to').value = '';
      body.querySelector('#lin-note').value = '';
      renderList();
    });
  }

  /* ─── tab 8: results / decision hub ──────────────────────────────────── */
  function renderResults(body, exp) {
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1200px;">
        ${sectionTitle('Resultados, evidencia y siguiente decisión')}
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;">
          ${kpiCard('Métricas', (exp.results.metrics || []).length, '#79c0ff')}
          ${kpiCard('Imports', (exp.results.imports || []).length, '#bc8cff')}
          ${kpiCard('QC fail', (exp.results.acceptance_criteria || []).filter(item => item.status === 'fail').length, '#f85149')}
          ${kpiCard('Desviaciones', (exp.results.deviations || []).length, (exp.results.deviations || []).length ? '#d29922' : '#7ee787')}
          ${kpiCard('Decisión', escapeHtml(exp.results.decision || 'pending'), '#7ee787')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;align-items:end;">
          ${labeledField('Métrica', `<input id="res-m-name" type="text" placeholder="Fluorescencia normalizada" style="${ip()}">`)}
          ${labeledField('Valor', `<input id="res-m-value" type="text" placeholder="3.8" style="${ip()}">`)}
          ${labeledField('Unidad', `<input id="res-m-unit" type="text" placeholder="AU/OD" style="${ip()}">`)}
          <button id="res-add-metric" style="${btnPrimary()}">＋ Métrica</button>
        </div>
        <div id="res-metrics"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;">
          ${labeledField('Fuente importada', `<input id="res-import-source" type="text" placeholder="plate-reader-run-2026-04-24.csv / FCS batch / ngs lane" style="${ip()}">`)}
          ${labeledField('Tipo', `<select id="res-import-kind" style="${ip()}">${['manual','plate-reader','flow-cytometry','ngs','microscopy','qPCR'].map(v => `<option value="${v}">${v}</option>`).join('')}</select>`)}
          <button id="res-add-import" style="${btnPrimary()}">＋ Import</button>
        </div>
        <div id="res-imports"></div>
        <div style="display:grid;grid-template-columns:1.4fr 1fr 0.9fr auto;gap:8px;align-items:end;">
          ${labeledField('Criterio QC / aceptación', `<input id="res-qc-name" type="text" placeholder="CV replicados, señal/ruido, colonias válidas..." style="${ip()}">`)}
          ${labeledField('Umbral', `<input id="res-qc-threshold" type="text" placeholder="CV < 20%, S/B > 3..." style="${ip()}">`)}
          ${labeledField('Estado', `<select id="res-qc-status" style="${ip()}">${['pending','pass','warn','fail'].map(v => `<option value="${v}">${v}</option>`).join('')}</select>`)}
          <button id="res-add-qc" style="${btnPrimary()}">＋ QC</button>
        </div>
        <div id="res-qc"></div>
        <div style="display:grid;grid-template-columns:0.9fr 0.9fr 2fr auto;gap:8px;align-items:end;">
          ${labeledField('Tipo desviación', `<select id="res-dev-kind" style="${ip()}">${['instrument','sample','protocol','reagent','analysis','safety','other'].map(v => `<option value="${v}">${v}</option>`).join('')}</select>`)}
          ${labeledField('Severidad', `<select id="res-dev-sev" style="${ip()}">${['minor','major','critical'].map(v => `<option value="${v}">${v}</option>`).join('')}</select>`)}
          ${labeledField('Descripción / CAPA', `<input id="res-dev-desc" type="text" placeholder="Qué pasó y cómo queda mitigado" style="${ip()}">`)}
          <button id="res-add-dev" style="${btnPrimary()}">＋ Desviación</button>
        </div>
        <div id="res-deviations"></div>
        ${labeledField('Observaciones', `<textarea id="res-obs" rows="5" style="${tx()}" placeholder="Qué ocurrió en el run, anomalías, cambios de SOP, incidencias instrumentales...">${escapeHtml(exp.results.observations || '')}</textarea>`)}
        ${labeledField('Conclusión', `<textarea id="res-conc" rows="4" style="${tx()}" placeholder="Qué aprendemos y qué no se puede concluir todavía">${escapeHtml(exp.results.conclusion || '')}</textarea>`)}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start;">
          ${labeledField('Decisión', `<select id="res-decision" style="${ip()}">${['pending','iterate','repeat','scale','ship-to-analysis','stop'].map(v => `<option value="${v}" ${exp.results.decision===v?'selected':''}>${v}</option>`).join('')}</select>`)}
          ${labeledField('Siguientes pasos (uno por línea)', `<textarea id="res-next" rows="4" style="${tx()}" placeholder="Confirmar condición top\nCorrer run confirmatorio\nAbrir análisis estadístico">${escapeHtml((exp.results.next_actions || []).join('\n'))}</textarea>`)}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button id="res-mark-done" style="${btnPrimary()}">✓ Marcar como done</button>
          <button id="res-open-copilot" style="${btnGhost()}">Scientific Copilot</button>
          <button id="res-open-eln" style="${btnGhost()}">Abrir ELN</button>
        </div>
      </div>
    `;
    function renderMetricTable() {
      const root = body.querySelector('#res-metrics');
      if (!(exp.results.metrics || []).length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin métricas todavía.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr><th style="${th()}">Métrica</th><th style="${th()}">Valor</th><th style="${th()}">Unidad</th><th style="${th()}"></th></tr></thead>
          <tbody>${exp.results.metrics.map((metric, index) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()}">${escapeHtml(metric.name || '')}</td>
            <td style="${td()};font-weight:700;color:#79c0ff;">${escapeHtml(metric.value || '')}</td>
            <td style="${td()}">${escapeHtml(metric.unit || '')}</td>
            <td style="${td()}"><button data-metric-del="${index}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('[data-metric-del]', root).forEach(btn => btn.addEventListener('click', () => {
        exp.results.metrics.splice(parseInt(btn.dataset.metricDel, 10), 1);
        renderMetricTable();
        renderChrome(exp);
      }));
    }
    function renderImportTable() {
      const root = body.querySelector('#res-imports');
      if (!(exp.results.imports || []).length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin evidencias importadas todavía.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr><th style="${th()}">Tipo</th><th style="${th()}">Fuente</th><th style="${th()}">Importado</th><th style="${th()}"></th></tr></thead>
          <tbody>${exp.results.imports.map((item, index) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()}">${escapeHtml(item.kind || '')}</td>
            <td style="${td()};font-family:monospace;color:#c9d1d9;">${escapeHtml(item.source || '')}</td>
            <td style="${td()};color:#8b949e;">${escapeHtml((item.imported_at || '').replace('T', ' ').slice(0, 16))}</td>
            <td style="${td()}"><button data-import-del="${index}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('[data-import-del]', root).forEach(btn => btn.addEventListener('click', () => {
        exp.results.imports.splice(parseInt(btn.dataset.importDel, 10), 1);
        renderImportTable();
        renderChrome(exp);
      }));
    }
    function renderQcTable() {
      const root = body.querySelector('#res-qc');
      exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
      if (!exp.results.acceptance_criteria.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin criterios QC. Define criterios antes de cerrar el run.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr><th style="${th()}">Criterio</th><th style="${th()}">Umbral</th><th style="${th()}">Estado</th><th style="${th()}"></th></tr></thead>
          <tbody>${exp.results.acceptance_criteria.map((item, index) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()}">${escapeHtml(item.name || '')}</td>
            <td style="${td()};color:#8b949e;">${escapeHtml(item.threshold || '')}</td>
            <td style="${td()};font-weight:800;color:${item.status === 'pass' ? '#7ee787' : item.status === 'fail' ? '#f85149' : item.status === 'warn' ? '#d29922' : '#8b949e'};">${escapeHtml(item.status || 'pending')}</td>
            <td style="${td()}"><button data-qc-del="${index}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('[data-qc-del]', root).forEach(btn => btn.addEventListener('click', () => {
        exp.results.acceptance_criteria.splice(parseInt(btn.dataset.qcDel, 10), 1);
        renderQcTable();
        renderChrome(exp);
      }));
    }
    function renderDeviationTable() {
      const root = body.querySelector('#res-deviations');
      exp.results.deviations = exp.results.deviations || [];
      if (!exp.results.deviations.length) {
        root.innerHTML = `<div style="color:#8b949e;font-size:12px;border:1px dashed #30363d;border-radius:10px;padding:14px;text-align:center;">Sin desviaciones registradas.</div>`;
        return;
      }
      root.innerHTML = `<div style="border:1px solid #21262d;border-radius:10px;overflow:hidden;background:#0d1117;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#161b22;"><tr><th style="${th()}">Severidad</th><th style="${th()}">Tipo</th><th style="${th()}">Descripción / CAPA</th><th style="${th()}">Cuándo</th><th style="${th()}"></th></tr></thead>
          <tbody>${exp.results.deviations.map((item, index) => `<tr style="border-top:1px solid #21262d;">
            <td style="${td()};font-weight:800;color:${item.severity === 'critical' ? '#f85149' : item.severity === 'major' ? '#d29922' : '#79c0ff'};">${escapeHtml(item.severity || '')}</td>
            <td style="${td()}">${escapeHtml(item.kind || '')}</td>
            <td style="${td()};color:#c9d1d9;">${escapeHtml(item.description || '')}</td>
            <td style="${td()};color:#8b949e;white-space:nowrap;">${escapeHtml(dayLabel(item.created_at))}</td>
            <td style="${td()}"><button data-dev-del="${index}" style="${btnDanger()}">×</button></td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
      $$('[data-dev-del]', root).forEach(btn => btn.addEventListener('click', () => {
        exp.results.deviations.splice(parseInt(btn.dataset.devDel, 10), 1);
        renderDeviationTable();
        renderChrome(exp);
      }));
    }
    renderMetricTable();
    renderImportTable();
    renderQcTable();
    renderDeviationTable();
    body.querySelector('#res-add-metric').addEventListener('click', () => {
      const name = body.querySelector('#res-m-name').value.trim();
      const value = body.querySelector('#res-m-value').value.trim();
      const unit = body.querySelector('#res-m-unit').value.trim();
      if (!name || !value) { toast('Introduce nombre y valor de la métrica', 'warning'); return; }
      exp.results.metrics.push({ name, value, unit });
      body.querySelector('#res-m-name').value = '';
      body.querySelector('#res-m-value').value = '';
      body.querySelector('#res-m-unit').value = '';
      renderMetricTable();
      renderChrome(exp);
    });
    body.querySelector('#res-add-import').addEventListener('click', () => {
      const source = body.querySelector('#res-import-source').value.trim();
      const kind = body.querySelector('#res-import-kind').value;
      if (!source) { toast('Escribe la fuente del import', 'warning'); return; }
      exp.results.imports.push({ kind, source, imported_at: nowIso() });
      body.querySelector('#res-import-source').value = '';
      renderImportTable();
      renderChrome(exp);
      track('lab_run_center_result_import_added', { experiment_id: exp.id, kind });
    });
    body.querySelector('#res-add-qc').addEventListener('click', () => {
      const name = body.querySelector('#res-qc-name').value.trim();
      const threshold = body.querySelector('#res-qc-threshold').value.trim();
      const status = body.querySelector('#res-qc-status').value;
      if (!name || !threshold) { toast('Introduce criterio QC y umbral', 'warning'); return; }
      exp.results.acceptance_criteria = exp.results.acceptance_criteria || [];
      exp.results.acceptance_criteria.push({ name, threshold, status });
      body.querySelector('#res-qc-name').value = '';
      body.querySelector('#res-qc-threshold').value = '';
      renderQcTable();
      renderChrome(exp);
    });
    body.querySelector('#res-add-dev').addEventListener('click', () => {
      const description = body.querySelector('#res-dev-desc').value.trim();
      if (!description) { toast('Describe la desviación o CAPA', 'warning'); return; }
      exp.results.deviations = exp.results.deviations || [];
      exp.results.deviations.push({
        kind: body.querySelector('#res-dev-kind').value,
        severity: body.querySelector('#res-dev-sev').value,
        description,
        created_at: nowIso(),
        owner: localUser(),
      });
      body.querySelector('#res-dev-desc').value = '';
      renderDeviationTable();
      renderChrome(exp);
    });
    body.querySelector('#res-obs').addEventListener('change', e => exp.results.observations = e.target.value);
    body.querySelector('#res-conc').addEventListener('change', e => exp.results.conclusion = e.target.value);
    body.querySelector('#res-decision').addEventListener('change', e => { exp.results.decision = e.target.value; renderChrome(exp); });
    body.querySelector('#res-next').addEventListener('change', e => exp.results.next_actions = e.target.value.split('\n').map(line => line.trim()).filter(Boolean));
    body.querySelector('#res-mark-done').addEventListener('click', () => {
      exp.status = 'done';
      if (!exp.results.decision || exp.results.decision === 'pending') exp.results.decision = 'ship-to-analysis';
      renderResults(body, exp);
      renderChrome(exp);
      toast('Experimento marcado como done', 'success');
    });
    body.querySelector('#res-open-copilot').addEventListener('click', () => openTool('Scientific Copilot', {
      title: exp.title,
      experimentId: exp.id,
      observations: exp.results.observations,
      conclusion: exp.results.conclusion,
      decision: exp.results.decision,
    }));
    body.querySelector('#res-open-eln').addEventListener('click', () => openTool('ELN Manager', {
      title: exp.title,
      experimentId: exp.id,
      results: exp.results,
    }));
  }

  /* ─── tab 9: biosafety checklist ──────────────────────────────────────── */
  function renderBiosafety(body, exp) {
    const b = exp.biosafety;
    body.innerHTML = `
      <div style="display:grid;gap:14px;max-width:1100px;">
        ${sectionTitle('Checklist de bioseguridad y compliance previo al run')}
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
          ${labeledField('Nivel BSL', `<select id="bs-bsl" style="${ip()}">${['BSL-1','BSL-2','BSL-3','BSL-4'].map(s=>`<option value="${s}" ${b.bsl===s?'selected':''}>${s}</option>`).join('')}</select>`)}
          ${labeledField('Aprobador', `<input id="bs-app" type="text" value="${escapeHtml(b.approver||'')}" style="${ip()}">`)}
          ${labeledField('Plan de residuos', `<input id="bs-waste" type="text" value="${escapeHtml(b.waste_plan||'')}" placeholder="autoclave 121°C 30min, disposal hazwaste" style="${ip()}">`)}
        </div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;">
          <label style="display:flex;align-items:center;gap:8px;border:1px solid #21262d;border-radius:10px;padding:10px;background:#0d1117;cursor:pointer;">
            <input id="bs-dual" type="checkbox" ${b.dual_use_check?'checked':''}>
            <span style="font-size:12px;color:#e6edf3;">Dual-use review pasado · sin secuencias problemáticas</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;border:1px solid #21262d;border-radius:10px;padding:10px;background:#0d1117;cursor:pointer;">
            <input id="bs-risk" type="checkbox" ${b.risk_assessment_signed?'checked':''}>
            <span style="font-size:12px;color:#e6edf3;">Risk assessment firmado por PI</span>
          </label>
        </div>
        ${labeledField('PPE requerido (separado por coma)', `<input id="bs-ppe" type="text" value="${escapeHtml((b.ppe||[]).join(', '))}" placeholder="bata, guantes nitrilo, gafas, BSC clase II" style="${ip()}">`)}
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button id="bs-screen" style="${btnPrimary()}">🔒 Lanzar Biosecurity Scanner</button>
          <button id="bs-classifier" style="${btnGhost()}">BSL Classifier</button>
          <button id="bs-approve" style="${btnPrimary()}">✓ Firmar y sellar</button>
          <button id="bs-block" style="${btnDanger()}" title="Bloquea el experimento (status=aborted)">⛔ Bloquear run</button>
        </div>
        <div id="bs-status" style="font-size:12px;color:#8b949e;border:1px solid #21262d;border-radius:10px;padding:10px;background:#0d1117;">
          ${b.approved_at ? `Firmado por <b>${escapeHtml(b.approver)}</b> el ${escapeHtml(b.approved_at)}<br>Audit hash: <code style="color:#7ee787;">${escapeHtml(b.audit_hash||'—')}</code>` : 'Sin firma. Completa el checklist y pulsa Firmar y sellar.'}
        </div>
      </div>
    `;
    body.querySelector('#bs-bsl').addEventListener('change', e => { b.bsl = e.target.value; exp.metadata.biosafety_level = e.target.value; });
    body.querySelector('#bs-app').addEventListener('change', e => b.approver = e.target.value);
    body.querySelector('#bs-waste').addEventListener('change', e => b.waste_plan = e.target.value);
    body.querySelector('#bs-dual').addEventListener('change', e => b.dual_use_check = e.target.checked);
    body.querySelector('#bs-risk').addEventListener('change', e => b.risk_assessment_signed = e.target.checked);
    body.querySelector('#bs-ppe').addEventListener('change', e => b.ppe = e.target.value.split(',').map(s=>s.trim()).filter(Boolean));
    body.querySelector('#bs-screen').addEventListener('click', () => {
      openTool('Biosecurity Scanner', { title: exp.title, experimentId: exp.id, bsl: b.bsl });
    });
    body.querySelector('#bs-classifier').addEventListener('click', () => openTool('BSL Classifier', { title: exp.title, experimentId: exp.id, organism: exp.metadata.organism }));
    body.querySelector('#bs-approve').addEventListener('click', async () => {
      if (!b.dual_use_check || !b.risk_assessment_signed) { toast('Marca dual-use y risk assessment antes de firmar', 'warning'); return; }
      if (!b.approver) { toast('Indica un aprobador', 'warning'); return; }
      b.approved_at = nowIso();
      b.audit_hash = await computeBiosafetyHash(exp);
      track('lab_run_center_biosafety_signed', { id: exp.id, bsl: b.bsl });
      toast('Checklist firmado y sellado', 'success');
      renderBiosafety(body, exp);
    });
    body.querySelector('#bs-block').addEventListener('click', () => {
      exp.status = 'aborted';
      const sel = document.getElementById('lrcStatus'); if (sel) sel.value = 'aborted';
      renderChrome(exp);
      toast('Run bloqueado · marcado como aborted', 'error');
    });
  }

  /* ─── small style helpers ─────────────────────────────────────────────── */
  function sectionTitle(t) { return `<div style="font-size:14px;font-weight:800;color:#e6edf3;border-left:3px solid #1f6feb;padding-left:10px;">${escapeHtml(t)}</div>`; }
  function labeledField(label, html) { return `<label style="display:flex;flex-direction:column;gap:4px;font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.4px;font-weight:700;">${escapeHtml(label)}${html}</label>`; }
  function ip() { return 'border:1px solid #30363d;background:#0d1117;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:12px;outline:none;width:100%;box-sizing:border-box;text-transform:none;letter-spacing:0;'; }
  function tx() { return ip() + 'resize:vertical;font-family:inherit;'; }
  function btnPrimary() { return 'border:1px solid rgba(31,111,235,0.5);background:rgba(31,111,235,0.18);color:#79c0ff;border-radius:8px;padding:7px 12px;font-size:11px;font-weight:700;cursor:pointer;'; }
  function btnGhost()   { return 'border:1px solid #30363d;background:#161b22;color:#c9d1d9;border-radius:8px;padding:7px 12px;font-size:11px;font-weight:700;cursor:pointer;'; }
  function btnDanger()  { return 'border:1px solid rgba(248,81,73,0.45);background:rgba(248,81,73,0.12);color:#f85149;border-radius:8px;padding:6px 10px;font-size:11px;font-weight:700;cursor:pointer;'; }
  function th() { return 'text-align:left;padding:8px 10px;font-size:11px;color:#8b949e;text-transform:uppercase;letter-spacing:0.4px;border-bottom:1px solid #21262d;'; }
  function td() { return 'padding:8px 10px;color:#e6edf3;'; }

  /* ─── lifecycle ───────────────────────────────────────────────────────── */
  async function init() {
    if (state.initialized) return;
    state.initialized = true;
    await Promise.all([loadExperiments(), loadInventory()]);
    if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    log('Lab Run Center listo · ' + state.experiments.length + ' experimentos', 'success');
  }

  async function refresh() {
    await Promise.all([loadExperiments(), loadInventory()]);
    if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
    if (state.centerOpen) openCenter(state.activeId);
  }

  window.LabRunCenter = {
    init,
    refresh,
    renderSidebar,
    openCenter,
    closeCenter,
    createExperiment: async (seed) => {
      const exp = blankExperiment(seed);
      await persistExperiment(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      return exp;
    },
    deleteExperiment,
    getState: () => ({ count: state.experiments.length, activeId: state.activeId, centerOpen: state.centerOpen }),
    getActiveExperiment: () => {
      const exp = state.experiments.find(item => item.id === state.activeId) || state.experiments[0] || null;
      return exp ? JSON.parse(JSON.stringify(exp)) : null;
    },
    getExperiments: () => state.experiments.map(item => JSON.parse(JSON.stringify(item))),
    upsertExperiment: async (raw) => {
      const exp = normalizeExperiment(raw);
      if (!exp) return null;
      await persistExperiment(exp);
      if (state.sidebarContainer) renderSidebar(state.sidebarContainer);
      if (state.centerOpen && state.activeId === exp.id) openCenter(exp.id);
      return JSON.parse(JSON.stringify(exp));
    },
    applyToolAction,
    _state: state, // dev introspection
  };
})();
