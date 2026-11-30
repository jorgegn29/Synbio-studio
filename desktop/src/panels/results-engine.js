/* ============================================================================
   SynBio Studio — Results Hub (results-engine.js)

   Pestaña "Resultados": import CSV/FCS, asociación experimento/constructo,
   QC automático, comparación de variantes, ranking de candidatos y next step.
   ============================================================================ */

window.ResultsHub = (() => {
  'use strict';

  const SCHEMA_VERSION = '1.0.0';
  const RESULT_TAG = 'results-hub';
  const LAB_RUN_STORAGE_KEY = 'synbio.labRunCenter.experiments.v1';

  const state = {
    initialized: false,
    sidebarContainer: null,
    launchContext: null,
    protocols: [],
    experiments: [],
    activeExperimentId: '',
    activeConstruct: '',
    activeAssay: 'fluorescence',
    activeDataset: null,
    selectedRows: [],
    mappings: {},
    qc: null,
    variants: [],
    ranking: [],
    nextStep: null,
    sidebarFilter: '',
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function uuid(prefix = 'res') {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowIso() { return new Date().toISOString(); }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function cloneLaunchContext(context) {
    if (!context || typeof context !== 'object') return null;
    try {
      return JSON.parse(JSON.stringify(context));
    } catch (_) {
      return { ...context };
    }
  }

  function log(message, cls = 'info') {
    try {
      if (window._synbioLog) window._synbioLog(message, cls);
      else console.log('[ResultsHub]', message);
    } catch (_) {}
  }

  function toast(message, kind = 'info') {
    log(message, kind === 'error' ? 'error' : kind === 'warning' ? 'warning' : 'info');
  }

  function ipcOk(name) {
    return !!(window.synbio && typeof window.synbio[name] === 'function');
  }

  function getLabRun(protocol) {
    if (!protocol) return null;
    if (protocol.lab_run_center && protocol.lab_run_center.id) return protocol.lab_run_center;
    return null;
  }

  function clone(value) {
    try { return JSON.parse(JSON.stringify(value)); }
    catch (_) { return value; }
  }

  function protocolFromLabRun(exp) {
    if (!exp || typeof exp !== 'object') return null;
    const metadata = { ...(exp.metadata || {}) };
    metadata.tags = Array.from(new Set([...(metadata.tags || []), 'lab-run-center']));
    return {
      id: exp.id,
      title: exp.title || 'Experimento sin titulo',
      version: exp.version || SCHEMA_VERSION,
      status: exp.status || 'planning',
      metadata,
      sections: [],
      notebook: { cells: [] },
      lab_run_center: clone(exp),
    };
  }

  function readLocalLabRuns() {
    const byId = new Map();
    const add = exp => {
      if (!exp || !exp.id || byId.has(exp.id)) return;
      byId.set(exp.id, clone(exp));
    };

    try {
      const apiExperiments = typeof window.LabRunCenter?.getExperiments === 'function'
        ? window.LabRunCenter.getExperiments()
        : window.LabRunCenter?._state?.experiments;
      if (Array.isArray(apiExperiments)) apiExperiments.forEach(add);
    } catch (_) {}

    try {
      const raw = window.localStorage && window.localStorage.getItem(LAB_RUN_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      const stored = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.experiments) ? parsed.experiments : [];
      stored.forEach(add);
    } catch (_) {}

    return Array.from(byId.values());
  }

  function localLabRunProtocols() {
    return readLocalLabRuns().map(protocolFromLabRun).filter(Boolean);
  }

  function mergeProtocols(primary, secondary) {
    const merged = [];
    const seen = new Set();
    [primary || [], secondary || []].forEach(list => {
      list.forEach(protocol => {
        if (!protocol || !protocol.id || seen.has(protocol.id)) return;
        seen.add(protocol.id);
        merged.push(protocol);
      });
    });
    return merged;
  }

  async function upsertLocalLabRun(exp) {
    if (!exp || !exp.id) return false;
    const copy = clone(exp);
    if (typeof window.LabRunCenter?.upsertExperiment === 'function') {
      await window.LabRunCenter.upsertExperiment(copy);
      return true;
    }
    const current = readLocalLabRuns();
    const index = current.findIndex(item => item.id === copy.id);
    if (index >= 0) current[index] = copy;
    else current.unshift(copy);
    try {
      if (window.localStorage) {
        window.localStorage.setItem(LAB_RUN_STORAGE_KEY, JSON.stringify({
          schema: 'synbio-lab-run-local/v1',
          updated_at: nowIso(),
          experiments: current.slice(0, 100),
        }));
      }
      window.dispatchEvent(new CustomEvent('synbio:lab-run-updated', { detail: { experiment: copy, experiments: current } }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function experimentFromProtocol(protocol) {
    const lab = getLabRun(protocol);
    if (lab) {
      return {
        id: lab.id || protocol.id,
        protocolId: protocol.id,
        title: lab.title || protocol.title || 'Experimento sin titulo',
        status: lab.status || protocol.status || 'planning',
        constructHints: inferConstructsFromExperiment(lab, protocol),
        protocol,
        lab,
      };
    }
    return {
      id: protocol.id,
      protocolId: protocol.id,
      title: protocol.title || 'Protocolo sin titulo',
      status: protocol.status || 'draft',
      constructHints: inferConstructsFromExperiment(null, protocol),
      protocol,
      lab: null,
    };
  }

  function inferConstructsFromExperiment(exp, protocol) {
    const values = new Set();
    const add = value => {
      const clean = String(value || '').trim();
      if (clean) values.add(clean.replace(/^['"]|['"]$/g, ''));
    };
    const sources = [];
    if (exp) {
      sources.push(exp.title, exp.hypothesis?.statement, exp.hypothesis?.success_metric, exp.results?.observations, exp.results?.conclusion);
      (exp.lineage || []).forEach(item => { add(item.from); add(item.to); });
      (exp.doe?.runs || []).forEach(run => Object.values(run || {}).forEach(add));
      Object.values(exp.plate?.wells || {}).forEach(well => { add(well.sample); add(well.condition); });
    }
    (protocol?.sections || []).forEach(section => sources.push(section.title, section.content));
    const text = sources.filter(Boolean).join('\n');
    const patterns = [
      /\b(?:construct|constructo|variant|variante|sample|muestra|clon|clone|plasmid|plasmido|circuit)\s*[:=]\s*([A-Za-z0-9_.-]+)/gi,
      /\b(p[A-Za-z0-9_.-]{2,}|C\d{2,}|V\d{2,}|clone[-_]?\d+|clon[-_]?\d+)\b/gi,
    ];
    patterns.forEach(regex => {
      let match;
      while ((match = regex.exec(text))) add(match[1]);
    });
    return Array.from(values).slice(0, 40);
  }

  async function loadProtocols() {
    let protocols = [];
    try {
      if (ipcOk('experimentalDataListProtocols')) {
        const response = await window.synbio.experimentalDataListProtocols();
        protocols = Array.isArray(response)
          ? response
          : Array.isArray(response?.protocols)
            ? response.protocols
            : Array.isArray(response?.items)
              ? response.items
              : [];
      }
      state.protocols = mergeProtocols(protocols.filter(Boolean), localLabRunProtocols());
      state.experiments = state.protocols.map(experimentFromProtocol);
      if (state.activeExperimentId && !state.experiments.some(exp => exp.id === state.activeExperimentId)) {
        state.activeExperimentId = '';
      }
      if (!state.activeExperimentId && state.experiments.length) {
        state.activeExperimentId = state.experiments[0].id;
        state.activeConstruct = state.experiments[0].constructHints[0] || '';
      }
    } catch (error) {
      state.protocols = localLabRunProtocols();
      state.experiments = state.protocols.map(experimentFromProtocol);
      toast(`No se pudieron cargar experimentos: ${error.message || error}`, 'warning');
    }
  }

  async function refreshExperiments() {
    await loadProtocols();
    renderSidebar(state.sidebarContainer);
    if ($('#resultsHubRoot')) renderOpenPanel();
  }

  function getActiveExperiment() {
    return state.experiments.find(exp => exp.id === state.activeExperimentId) || state.experiments[0] || null;
  }

  function detectDelimiter(text) {
    const sample = String(text || '').split(/\r?\n/).slice(0, 20).join('\n');
    const counts = [',', ';', '\t'].map(delimiter => ({ delimiter, count: (sample.match(new RegExp(delimiter === '\t' ? '\\t' : delimiter, 'g')) || []).length }));
    counts.sort((a, b) => b.count - a.count);
    return counts[0]?.count ? counts[0].delimiter : ',';
  }

  function parseDelimited(text) {
    const delimiter = detectDelimiter(text);
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const source = String(text || '').replace(/\r\n/g, '\n');
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (quoted) {
        if (char === '"' && source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
        continue;
      }
      if (char === '"') quoted = true;
      else if (char === delimiter) { row.push(field.trim()); field = ''; }
      else if (char === '\n') {
        row.push(field.trim());
        if (row.some(cell => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else field += char;
    }
    if (field || row.length) {
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
    }
    if (!rows.length) return { headers: [], records: [] };
    const headers = rows[0].map((header, index) => header || `col_${index + 1}`);
    const records = rows.slice(1).map((cells, rowIndex) => {
      const record = { __row: rowIndex + 2 };
      headers.forEach((header, index) => { record[header] = cells[index] ?? ''; });
      return record;
    });
    return { headers, records };
  }

  function toNumber(value) {
    if (value == null) return null;
    const clean = String(value).trim().replace(/,/g, '.');
    if (!clean || /^na|nan|null|undefined|over|under|\*+$/i.test(clean)) return null;
    const number = Number(clean);
    return Number.isFinite(number) ? number : null;
  }

  function mean(values) {
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  }

  function stdev(values) {
    if (values.length < 2) return 0;
    const m = mean(values);
    return Math.sqrt(values.reduce((sum, value) => sum + ((value - m) ** 2), 0) / (values.length - 1));
  }

  function cv(values) {
    const m = Math.abs(mean(values));
    return m > 1e-12 ? stdev(values) / m : 0;
  }

  function inferColumn(headers, candidates) {
    const normalized = headers.map(header => ({ header, key: String(header).toLowerCase().replace(/[^a-z0-9]/g, '') }));
    for (const candidate of candidates) {
      const key = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
      const exact = normalized.find(item => item.key === key);
      if (exact) return exact.header;
    }
    for (const candidate of candidates) {
      const key = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
      const partial = normalized.find(item => item.key.includes(key) || key.includes(item.key));
      if (partial) return partial.header;
    }
    return '';
  }

  function defaultMappings(headers) {
    return {
      experiment: inferColumn(headers, ['experiment', 'experimento', 'protocol', 'run', 'assay']),
      construct: inferColumn(headers, ['construct', 'constructo', 'circuit', 'plasmid', 'sample', 'muestra', 'clone', 'clon']),
      variant: inferColumn(headers, ['variant', 'variante', 'condition', 'condicion', 'design', 'candidate', 'candidato']),
      replicate: inferColumn(headers, ['replicate', 'replica', 'rep', 'n']),
      signal: inferColumn(headers, ['normalized', 'score', 'rfuod', 'rfu_od', 'fluorescence', 'rfu', 'mfi', 'mean', 'value', 'valor', 'signal']),
      od: inferColumn(headers, ['od600', 'od', 'absorbance', 'abs']),
      background: inferColumn(headers, ['background', 'blank', 'bg', 'baseline', 'control']),
      timepoint: inferColumn(headers, ['time', 'timepoint', 'tiempo', 'hour', 'hours', 'cycle']),
    };
  }

  function buildCsvDataset(fileName, text) {
    const parsed = parseDelimited(text);
    const mappings = defaultMappings(parsed.headers);
    return {
      id: uuid('csv'),
      type: 'csv',
      name: fileName,
      importedAt: nowIso(),
      headers: parsed.headers,
      rows: parsed.records,
      rawCount: parsed.records.length,
      mappings,
      fcsSummary: null,
    };
  }

  function buildFcsDataset(fileName, buffer) {
    if (!window.FlowCytometryEngine?.parseFCS) {
      throw new Error('FlowCytometryEngine no esta disponible para leer FCS.');
    }
    const fcs = window.FlowCytometryEngine.parseFCS(buffer);
    const preferredParams = fcs.parameters.map(p => p.name);
    const signalParam = preferredParams.find(name => /fitc|gfp|fluor|fl1|mfi|pe|apc/i.test(name)) || preferredParams[0] || 'signal';
    const rows = [];
    const sampleSize = Math.min(fcs.events.length, 5000);
    const stride = Math.max(1, Math.floor(fcs.events.length / Math.max(1, sampleSize)));
    for (let eventIndex = 0; eventIndex < fcs.events.length; eventIndex += stride) {
      const event = fcs.events[eventIndex];
      const row = { __row: eventIndex + 1, event_id: eventIndex + 1 };
      fcs.parameters.forEach((param, paramIndex) => { row[param.name] = event[paramIndex]; });
      rows.push(row);
      if (rows.length >= sampleSize) break;
    }
    const headers = ['event_id', ...preferredParams];
    return {
      id: uuid('fcs'),
      type: 'fcs',
      name: fileName,
      importedAt: nowIso(),
      headers,
      rows,
      rawCount: fcs.numEvents,
      mappings: {
        experiment: '',
        construct: '',
        variant: '',
        replicate: '',
        signal: signalParam,
        od: '',
        background: '',
        timepoint: '',
      },
      fcsSummary: {
        version: fcs.version,
        events: fcs.numEvents,
        parameters: fcs.parameters.map(p => ({ name: p.name, stain: p.stain || '', range: p.range })),
      },
    };
  }

  function rowValue(row, column) {
    return column ? row[column] : '';
  }

  function normalizeRecord(row, dataset, index) {
    const m = state.mappings || dataset.mappings || {};
    const fallbackExp = getActiveExperiment();
    const signal = toNumber(rowValue(row, m.signal));
    const od = toNumber(rowValue(row, m.od));
    const background = toNumber(rowValue(row, m.background)) || 0;
    const normalized = signal == null ? null : (m.od && od && od > 0 ? (signal - background) / od : signal - background);
    const construct = String(rowValue(row, m.construct) || state.activeConstruct || fallbackExp?.constructHints?.[0] || 'constructo-sin-etiqueta').trim();
    const variant = String(rowValue(row, m.variant) || rowValue(row, m.construct) || construct || `variante-${index + 1}`).trim();
    return {
      rowIndex: row.__row || index + 1,
      experiment: String(rowValue(row, m.experiment) || fallbackExp?.title || '').trim(),
      construct,
      variant,
      replicate: String(rowValue(row, m.replicate) || '').trim(),
      timepoint: String(rowValue(row, m.timepoint) || '').trim(),
      signal,
      od,
      background,
      normalized,
      raw: row,
    };
  }

  function analyzeDataset() {
    const dataset = state.activeDataset;
    if (!dataset) {
      state.selectedRows = [];
      state.qc = null;
      state.variants = [];
      state.ranking = [];
      state.nextStep = null;
      return;
    }
    state.selectedRows = dataset.rows.map((row, index) => normalizeRecord(row, dataset, index));
    state.qc = computeQc(state.selectedRows, dataset);
    state.variants = compareVariants(state.selectedRows);
    state.ranking = rankCandidates(state.variants, state.qc);
    state.nextStep = suggestNextStep(state.ranking, state.qc);
  }

  function computeQc(rows, dataset) {
    const issues = [];
    const warnings = [];
    const numericRows = rows.filter(row => row.normalized != null);
    if (!dataset.headers.length) issues.push('No se detectaron cabeceras en el archivo.');
    if (!rows.length) issues.push('El dataset no contiene filas analizables.');
    if (!state.activeExperimentId) issues.push('No hay experimento asociado.');
    if (!state.activeConstruct && !state.mappings.construct) warnings.push('Constructo inferido: conviene fijarlo antes de guardar.');
    if (!state.mappings.signal) issues.push('Falta mapear la columna de señal principal.');
    if (numericRows.length < Math.max(3, rows.length * 0.5)) warnings.push('Menos de la mitad de las filas tienen señal numérica.');
    if (dataset.type === 'fcs' && (dataset.fcsSummary?.events || 0) < 1000) warnings.push('FCS con pocos eventos: el ranking puede ser inestable.');

    const byVariant = groupBy(rows.filter(row => row.normalized != null), row => `${row.construct}::${row.variant}`);
    Object.entries(byVariant).forEach(([key, group]) => {
      if (group.length < 2) warnings.push(`${key.replace('::', ' / ')} tiene menos de 2 réplicas.`);
      const values = group.map(row => row.normalized).filter(Number.isFinite);
      if (values.length >= 3 && cv(values) > 0.35) warnings.push(`${key.replace('::', ' / ')} muestra CV alto (${(cv(values) * 100).toFixed(1)}%).`);
    });

    const missingAssociation = rows.filter(row => !row.construct || !row.variant).length;
    if (missingAssociation) warnings.push(`${missingAssociation} filas sin constructo o variante claros.`);

    const score = Math.max(0, 100 - (issues.length * 28) - (warnings.length * 8));
    const status = issues.length ? 'fail' : warnings.length ? 'review' : 'pass';
    return {
      status,
      score,
      issues,
      warnings,
      rows: rows.length,
      numericRows: numericRows.length,
      variants: Object.keys(byVariant).length,
      importedAt: dataset.importedAt,
    };
  }

  function groupBy(items, keyFn) {
    return items.reduce((acc, item) => {
      const key = keyFn(item);
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    }, {});
  }

  function compareVariants(rows) {
    const groups = groupBy(rows.filter(row => row.normalized != null), row => `${row.construct}::${row.variant}`);
    return Object.entries(groups).map(([key, group]) => {
      const [construct, variant] = key.split('::');
      const values = group.map(row => row.normalized).filter(Number.isFinite);
      const signals = group.map(row => row.signal).filter(Number.isFinite);
      const ods = group.map(row => row.od).filter(Number.isFinite);
      return {
        key,
        construct,
        variant,
        n: values.length,
        mean: mean(values),
        stdev: stdev(values),
        cv: cv(values),
        min: Math.min(...values),
        max: Math.max(...values),
        rawMean: mean(signals),
        odMean: ods.length ? mean(ods) : null,
        timepoints: Array.from(new Set(group.map(row => row.timepoint).filter(Boolean))).slice(0, 5),
      };
    }).sort((a, b) => b.mean - a.mean);
  }

  function rankCandidates(variants) {
    if (!variants.length) return [];
    const maxMean = Math.max(...variants.map(item => Math.abs(item.mean)), 1e-9);
    return variants.map(item => {
      const effect = Math.max(0, item.mean / maxMean);
      const replicateScore = Math.min(1, item.n / 3);
      const precision = Math.max(0, 1 - Math.min(1, item.cv));
      const growthPenalty = item.odMean != null && item.odMean < 0.15 ? 0.14 : 0;
      const score = Math.max(0, Math.min(100, (effect * 62) + (precision * 23) + (replicateScore * 15) - (growthPenalty * 100)));
      const rationale = [
        `señal media ${formatNumber(item.mean)}`,
        `CV ${(item.cv * 100).toFixed(1)}%`,
        `${item.n} replica${item.n === 1 ? '' : 's'}`,
      ];
      if (growthPenalty) rationale.push('posible penalización por crecimiento bajo');
      return { ...item, score, rationale };
    }).sort((a, b) => b.score - a.score);
  }

  function suggestNextStep(ranking, qc) {
    if (!qc || qc.status === 'fail') {
      return {
        label: 'Corregir mapeo/import antes de decidir',
        tone: 'danger',
        detail: 'El análisis necesita una señal principal, asociación experimental y filas numéricas suficientes.',
      };
    }
    if (!ranking.length) {
      return {
        label: 'Importar resultados medibles',
        tone: 'warning',
        detail: 'Añade CSV/FCS con señal cuantitativa para poder comparar variantes.',
      };
    }
    const top = ranking[0];
    if (top.n < 3 || top.cv > 0.30 || qc.status === 'review') {
      return {
        label: `Repetir confirmatorio para ${top.variant}`,
        tone: 'warning',
        detail: 'El mejor candidato existe, pero necesita más réplicas o menor variabilidad antes de escalar.',
      };
    }
    if (top.score >= 78) {
      return {
        label: `Promover ${top.variant} a validación`,
        tone: 'success',
        detail: 'Buen balance de efecto, consistencia y replicación. Siguiente paso: run confirmatorio o preparación de batch.',
      };
    }
    return {
      label: `Iterar diseño alrededor de ${top.variant}`,
      tone: 'info',
      detail: 'Hay señal útil, pero el margen todavía no justifica escalar sin rediseño o DOE adicional.',
    };
  }

  function formatNumber(value) {
    if (value == null || !Number.isFinite(value)) return 'n/a';
    const abs = Math.abs(value);
    if (abs >= 10000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
    return value.toFixed(abs >= 100 ? 1 : abs >= 10 ? 2 : 3);
  }

  function formatPercent(value) {
    return `${(Number(value || 0) * 100).toFixed(1)}%`;
  }

  function stableStringify(value) {
    if (value == null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }

  async function sha256Hex(value) {
    const text = typeof value === 'string' ? value : stableStringify(value);
    const cryptoApi = window.crypto || globalThis.crypto;
    if (cryptoApi?.subtle && window.TextEncoder) {
      const bytes = new TextEncoder().encode(text);
      const digest = await cryptoApi.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    let hash = 0;
    for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
    return `fallback-${Math.abs(hash).toString(16).padStart(8, '0')}`;
  }

  function getEditorSource() {
    const editor = window.monaco?.editor?.getEditors?.()[0] || window._synbioEditor || null;
    try { return editor?.getModel?.()?.getValue?.() || ''; }
    catch (_) { return ''; }
  }

  function getBiosafetySnapshot() {
    const report = window.__lastPreLabBiosafetyReport || window.BioSafetyEngine?.lastReport || window.BioSafetyEngine?.getLastReport?.() || null;
    const auditLog = window.BioSafetyEngine?.getAuditLog?.() || [];
    return {
      available: !!report,
      threatScore: report?.threatScore ?? null,
      threatLevel: report?.threatLevel || 'pendiente',
      bslRequired: report?.bslRequired ?? report?.bslLevel ?? null,
      findings: Array.isArray(report?.dircFindings) ? report.dircFindings.length : Array.isArray(report?.alerts) ? report.alerts.length : 0,
      containmentScore: report?.containment?.containmentScore ?? null,
      auditEntries: Array.isArray(auditLog) ? auditLog.length : 0,
      lastAuditHash: Array.isArray(auditLog) && auditLog.length ? auditLog[auditLog.length - 1]?.hash || '' : '',
    };
  }

  function evaluatePreLabGates(qc, ranking, biosafety, source) {
    const top = ranking[0] || null;
    const gates = [
      {
        id: 'data-qc',
        label: 'Datos cuantitativos y QC',
        status: qc?.status === 'pass' ? 'pass' : qc?.status === 'review' ? 'review' : 'fail',
        evidence: qc ? `QC ${qc.status} · ${qc.score}/100 · ${qc.numericRows}/${qc.rows} filas numéricas` : 'Sin dataset analizado',
      },
      {
        id: 'candidate-confidence',
        label: 'Candidato reproducible',
        status: top && top.n >= 3 && top.cv <= 0.30 && top.score >= 78 ? 'pass' : top ? 'review' : 'fail',
        evidence: top ? `${top.construct} / ${top.variant} · score ${top.score.toFixed(1)} · n=${top.n} · CV ${formatPercent(top.cv)}` : 'Sin ranking de candidatos',
      },
      {
        id: 'biosafety',
        label: 'Bioseguridad y contención',
        status: !biosafety.available ? 'review' : biosafety.findings > 0 || Number(biosafety.threatScore || 0) >= 35 ? 'review' : 'pass',
        evidence: biosafety.available ? `Threat ${biosafety.threatLevel} (${biosafety.threatScore ?? 'n/a'}/100) · BSL requerido ${biosafety.bslRequired ?? 'n/a'} · hallazgos ${biosafety.findings}` : 'Ejecutar Bioseguridad Workbench antes de aprobación final',
      },
      {
        id: 'traceability',
        label: 'Trazabilidad auditable',
        status: source || biosafety.auditEntries ? 'pass' : 'review',
        evidence: `${source ? 'BioScript capturado' : 'BioScript no disponible'} · auditoría bioseguridad ${biosafety.auditEntries || 0} entradas`,
      },
    ];
    const failed = gates.filter(gate => gate.status === 'fail').length;
    const review = gates.filter(gate => gate.status === 'review').length;
    const readinessScore = Math.max(0, Math.min(100,
      (qc?.score || 0) * 0.35 +
      (top ? top.score : 0) * 0.25 +
      (biosafety.available ? Math.max(0, 100 - Number(biosafety.threatScore || 0)) : 45) * 0.25 +
      ((source ? 70 : 30) + Math.min(30, (biosafety.auditEntries || 0) * 5)) * 0.15
    ));
    const decision = failed ? 'NO-GO' : review || readinessScore < 78 ? 'REVIEW' : 'READY-FOR-LAB-REVIEW';
    return { gates, readinessScore: Number(readinessScore.toFixed(1)), decision };
  }

  async function buildPreLabDossier() {
    const source = getEditorSource();
    const biosafety = getBiosafetySnapshot();
    const experiment = getActiveExperiment();
    const validation = evaluatePreLabGates(state.qc, state.ranking, biosafety, source);
    const payload = {
      schema: 'synbio-prelab-validation-dossier/v1',
      generatedAt: nowIso(),
      experiment: experiment ? { id: experiment.id, title: experiment.title, status: experiment.status } : null,
      assay: state.activeAssay,
      construct: state.activeConstruct,
      dataset: state.activeDataset ? {
        id: state.activeDataset.id,
        name: state.activeDataset.name,
        type: state.activeDataset.type,
        rows: state.activeDataset.rawCount,
        importedAt: state.activeDataset.importedAt,
      } : null,
      qc: state.qc,
      ranking: state.ranking.slice(0, 8).map(item => ({
        construct: item.construct,
        variant: item.variant,
        score: Number(item.score.toFixed(2)),
        mean: Number(item.mean.toFixed(6)),
        cv: Number(item.cv.toFixed(6)),
        n: item.n,
        rationale: item.rationale,
      })),
      nextStep: state.nextStep,
      biosafety,
      validation,
      formulas: {
        readiness: '0.35*QC + 0.25*candidate_score + 0.25*(100-threat_score) + 0.15*traceability',
        candidateScore: '62% effect + 23% precision + 15% replicate support - growth penalty',
      },
      source: {
        present: !!source,
        sha256: await sha256Hex(source || 'no-source'),
        length: source.length,
      },
    };
    payload.sha256 = await sha256Hex(payload);
    return payload;
  }

  function dossierToMarkdown(dossier) {
    const top = dossier.ranking?.[0];
    const gateLines = dossier.validation.gates.map(gate => `- ${gate.status.toUpperCase()} · ${gate.label}: ${gate.evidence}`).join('\n');
    const rankingLines = (dossier.ranking || []).map((item, index) => `- ${index + 1}. ${item.construct} / ${item.variant}: score ${item.score}, media ${formatNumber(item.mean)}, CV ${formatPercent(item.cv)}, n=${item.n}`).join('\n') || '- Sin candidatos priorizados.';
    return `# SynBio Studio · Dossier de validación pre-lab

## Decisión
${dossier.validation.decision} · readiness ${dossier.validation.readinessScore}/100

## Experimento
- Título: ${dossier.experiment?.title || 'Sin experimento asociado'}
- Constructo: ${dossier.construct || 'Pendiente'}
- Assay: ${dossier.assay || 'Pendiente'}
- Dataset: ${dossier.dataset ? `${dossier.dataset.name} (${dossier.dataset.rows} filas/eventos)` : 'Sin dataset'}

## Fórmula de validación
Readiness = 0.35*QC + 0.25*candidate_score + 0.25*(100-threat_score) + 0.15*traceability

## Gates auditables
${gateLines}

## Candidato principal
${top ? `${top.construct} / ${top.variant} · score ${top.score} · n=${top.n} · CV ${formatPercent(top.cv)}` : 'Sin candidato principal.'}

## Ranking
${rankingLines}

## Bioseguridad
- Estado: ${dossier.biosafety.available ? 'evaluada' : 'pendiente'}
- Threat: ${dossier.biosafety.threatLevel} (${dossier.biosafety.threatScore ?? 'n/a'}/100)
- BSL requerido: ${dossier.biosafety.bslRequired ?? 'n/a'}
- Hallazgos: ${dossier.biosafety.findings}
- Auditoría: ${dossier.biosafety.auditEntries} entradas
- Último hash auditoría: ${dossier.biosafety.lastAuditHash || 'n/a'}

## Integridad
- SHA-256 fuente BioScript: ${dossier.source.sha256}
- SHA-256 dossier: ${dossier.sha256}
- Generado: ${dossier.generatedAt}

## Uso recomendado
Este dossier resume evidencia in silico y de análisis de datos para revisión científica interna. No sustituye revisión IBC/IRB, SOPs del laboratorio ni aprobación institucional.
`;
  }

  function downloadDossier(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportPreLabDossier(format) {
    if (!state.activeDataset || !state.qc) {
      toast('Importa y analiza un dataset antes de generar el dossier pre-lab.', 'warning');
      return;
    }
    const dossier = await buildPreLabDossier();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'json') {
      downloadDossier(JSON.stringify(dossier, null, 2), `synbio-prelab-validation-${stamp}.json`, 'application/json;charset=utf-8');
    } else {
      downloadDossier(dossierToMarkdown(dossier), `synbio-prelab-validation-${stamp}.md`, 'text/markdown;charset=utf-8');
    }
    toast(`Dossier pre-lab exportado (${dossier.validation.decision}, ${dossier.validation.readinessScore}/100).`, 'success');
  }

  function buildResultPayload() {
    const dataset = state.activeDataset;
    const experiment = getActiveExperiment();
    const top = state.ranking[0] || null;
    const importRecord = {
      id: dataset?.id || uuid('import'),
      kind: dataset?.type || 'manual',
      source: dataset?.name || 'dataset manual',
      imported_at: dataset?.importedAt || nowIso(),
      rows: dataset?.rawCount || state.selectedRows.length,
      assay: state.activeAssay,
      construct: state.activeConstruct,
      qc: state.qc,
      mappings: state.mappings,
      host_context: dataset?.hostContext || null,
      origin: dataset?.origin || 'imported',
    };
    const metrics = state.ranking.slice(0, 8).map((candidate, index) => ({
      name: `${index + 1}. ${candidate.construct} / ${candidate.variant}`,
      value: formatNumber(candidate.mean),
      unit: state.mappings.od ? `${dataset?.hostContext?.brief.unit || 'signal'}/OD` : dataset?.hostContext?.brief.unit || 'signal',
      score: Number(candidate.score.toFixed(2)),
      cv: Number(candidate.cv.toFixed(4)),
      n: candidate.n,
    }));
    return {
      experiment,
      importRecord,
      metrics,
      conclusion: top
        ? `Top candidate: ${top.construct} / ${top.variant} con score ${top.score.toFixed(1)} y media ${formatNumber(top.mean)}.`
        : 'Sin candidato priorizado todavía.',
      nextActions: state.nextStep ? [state.nextStep.label, state.nextStep.detail] : [],
    };
  }

  async function saveIntoExperiment() {
    if (!state.activeDataset) {
      toast('Importa un CSV o FCS antes de guardar resultados.', 'warning');
      return;
    }
    const payload = buildResultPayload();
    const experiment = payload.experiment;
    const experimentHost = experiment?.protocol?.metadata?.host_context;
    if (experimentHost && state.activeDataset.hostContext && window.HostSystemContext.key(experimentHost) !== window.HostSystemContext.key(state.activeDataset.hostContext)) {
      throw new Error('El sistema del dataset difiere del experimento seleccionado. Selecciona el experimento correspondiente o revisa la asociación del dataset.');
    }
    const canPersistProtocol = ipcOk('experimentalDataUpsertProtocol');
    const saveLocalFallback = (record) => {
      const key = 'synbio.results.browserSaves';
      let saves = [];
      try { saves = JSON.parse(localStorage.getItem(key) || '[]'); } catch { saves = []; }
      saves.unshift({ ...record, savedAt: nowIso(), runtime: 'browser' });
      localStorage.setItem(key, JSON.stringify(saves.slice(0, 50)));
      window._synbioLog?.('Resultados guardados localmente en navegador', 'success');
      toast('Resultados guardados localmente en este navegador.', 'success');
    };

    if (!experiment?.protocol) {
      if (!canPersistProtocol) {
        saveLocalFallback({ payload, mode: 'unlinked-results' });
        return;
      }
      toast('Selecciona un experimento/protocolo antes de guardar.', 'warning');
      return;
    }
    const protocol = JSON.parse(JSON.stringify(experiment.protocol));
    const lab = protocol.lab_run_center;
    if (lab?.results) {
      lab.results.imports = Array.isArray(lab.results.imports) ? lab.results.imports : [];
      lab.results.metrics = Array.isArray(lab.results.metrics) ? lab.results.metrics : [];
      lab.results.next_actions = Array.isArray(lab.results.next_actions) ? lab.results.next_actions : [];
      lab.results.imports.unshift(payload.importRecord);
      lab.results.metrics = [...payload.metrics, ...lab.results.metrics].slice(0, 40);
      lab.results.conclusion = payload.conclusion;
      lab.results.decision = state.nextStep?.tone === 'success' ? 'scale' : state.nextStep?.tone === 'warning' ? 'repeat' : 'iterate';
      lab.results.next_actions = Array.from(new Set([...payload.nextActions, ...lab.results.next_actions])).slice(0, 12);
      lab.metadata = { ...(lab.metadata || {}), updated_at: nowIso() };
      protocol.metadata = { ...(protocol.metadata || {}), updated_at: nowIso() };
    } else {
      protocol.metadata = protocol.metadata || {};
      protocol.metadata.tags = Array.from(new Set([...(protocol.metadata.tags || []), RESULT_TAG]));
      protocol.metadata.updated_at = nowIso();
      protocol.sections = Array.isArray(protocol.sections) ? protocol.sections : [];
      protocol.sections.push({
        type: 'results',
        title: `Resultados importados · ${payload.importRecord.source}`,
        content: JSON.stringify({
          import: payload.importRecord,
          ranking: state.ranking.slice(0, 12),
          next_step: state.nextStep,
        }, null, 2),
      });
    }

    if (!canPersistProtocol) {
      if (protocol.lab_run_center && await upsertLocalLabRun(protocol.lab_run_center)) {
        toast('Resultados asociados al run local y sincronizados con Lab Run Center.', 'success');
        await loadProtocols();
        renderSidebar(state.sidebarContainer);
        renderOpenPanel();
        return;
      }
      saveLocalFallback({ payload, protocol, mode: 'protocol-results' });
      return;
    }
    const response = await window.synbio.experimentalDataUpsertProtocol(protocol);
    if (response?.success === false) throw new Error(response.error || 'No se pudo guardar el protocolo.');
    toast('Resultados asociados y guardados en el experimento.', 'success');
    await loadProtocols();
    renderSidebar(state.sidebarContainer);
    renderOpenPanel();
  }

  function renderSidebar(container) {
    if (!container) return;
    state.sidebarContainer = container;
    const datasets = state.activeDataset ? [state.activeDataset] : [];
    const visibleExperiments = state.experiments.filter(exp => {
      const q = state.sidebarFilter.trim().toLowerCase();
      if (!q) return true;
      return `${exp.title} ${exp.status} ${exp.constructHints.join(' ')}`.toLowerCase().includes(q);
    });
    container.innerHTML = `
      <div class="res-sidebar">
        <div class="res-side-hero">
          <div class="res-side-kicker">RESULTADOS</div>
          <div class="res-side-title">Evidencia experimental lista para decidir</div>
          <button class="res-primary" id="resOpenHubBtn">Abrir hub</button>
        </div>
        <div class="res-side-search"><input id="resSidebarSearch" value="${escapeHtml(state.sidebarFilter)}" placeholder="Filtrar experimento o constructo"></div>
        <div class="res-side-stats">
          ${sideStat('Experimentos', state.experiments.length)}
          ${sideStat('Dataset', state.activeDataset ? state.activeDataset.type.toUpperCase() : 'ninguno')}
          ${sideStat('QC', state.qc ? `${state.qc.score}/100` : 'pendiente')}
        </div>
        <div class="res-side-section-title">Experimentos vinculables</div>
        <div class="res-experiment-list">
          ${visibleExperiments.length ? visibleExperiments.map(exp => `
            <button class="res-exp-item ${exp.id === state.activeExperimentId ? 'active' : ''}" data-exp-id="${escapeHtml(exp.id)}">
              <span>${escapeHtml(exp.title)}</span>
              <small>${escapeHtml(exp.status)} · ${escapeHtml(exp.constructHints[0] || 'sin constructo')}</small>
            </button>`).join('') : '<div class="res-empty-small">No hay experimentos guardados.</div>'}
        </div>
        <div class="res-side-section-title">Última importación</div>
        ${datasets.length ? datasets.map(dataset => `
          <div class="res-dataset-mini">
            <strong>${escapeHtml(dataset.name)}</strong>
            <span>${escapeHtml(dataset.type.toUpperCase())} · ${dataset.rawCount} filas/eventos</span>
          </div>`).join('') : '<div class="res-empty-small">Importa CSV/FCS desde el hub.</div>'}
      </div>
    `;
    $('#resOpenHubBtn', container)?.addEventListener('click', openHub);
    $('#resSidebarSearch', container)?.addEventListener('input', event => {
      state.sidebarFilter = event.target.value;
      renderSidebar(container);
    });
    $$('.res-exp-item', container).forEach(button => button.addEventListener('click', () => {
      state.activeExperimentId = button.dataset.expId;
      const exp = getActiveExperiment();
      state.activeConstruct = exp?.constructHints?.[0] || state.activeConstruct;
      renderSidebar(container);
      if ($('#resultsHubRoot')) renderOpenPanel();
    }));
  }

  function sideStat(label, value) {
    return `<div class="res-side-stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  }

  function openHub() {
    const container = document.getElementById('toolPanelContainer');
    if (!container) return;
    const welcome = document.getElementById('welcomeScreen');
    const editor = document.getElementById('editorContainer');
    const canvas = document.getElementById('circuitCanvasContainer');
    if (welcome) welcome.style.display = 'none';
    if (editor) editor.style.display = 'none';
    if (canvas) canvas.style.display = 'none';
    container.style.display = 'flex';
    renderOpenPanel();
    refreshExperiments().catch(error => toast(error.message || error, 'warning'));
  }

  function closeHub() {
    const container = document.getElementById('toolPanelContainer');
    if (!container) return;
    container.style.display = 'none';
    container.innerHTML = '';
    if (!window._editorHasFile) document.getElementById('welcomeScreen')?.style.removeProperty('display');
    else {
      const editor = document.getElementById('editorContainer');
      if (editor) editor.style.display = 'block';
    }
  }

  function returnToLabRun() {
    const returnContext = state.launchContext?.labRunReturn;
    const labRun = window.LabRunCenter;
    if (!returnContext || !labRun || typeof labRun.openCenter !== 'function') return false;
    const container = document.getElementById('toolPanelContainer');
    if (container) {
      container.style.display = 'none';
      container.innerHTML = '';
    }
    const experimentId = returnContext.experimentId || labRun._state?.activeId || state.activeExperimentId || '';
    if (labRun._state) {
      labRun._state.activeTab = 'workbench';
      if (returnContext.sourceSurface) labRun._state.workbenchSurface = returnContext.sourceSurface;
      if (returnContext.sourceSection) labRun._state.workbenchSection = returnContext.sourceSection;
      if (experimentId) labRun._state.activeId = experimentId;
    }
    labRun.openCenter(experimentId || undefined);
    log('Regreso a Lab Run Center', 'info');
    return true;
  }

  function resultOperatorSummary() {
    const dataset = state.activeDataset;
    const qc = state.qc;
    const top = state.ranking && state.ranking[0];
    return [
      dataset ? `Dataset: ${dataset.name || 'dataset'} (${dataset.rows?.length || 0} filas)` : 'Dataset: sin dataset cargado',
      `Assay: ${state.activeAssay}`,
      state.activeConstruct ? `Constructo: ${state.activeConstruct}` : '',
      qc ? `QC: ${qc.status || 'pending'} · ${qc.messages?.join(' | ') || ''}` : 'QC: pendiente',
      top ? `Top candidate: ${top.variant} · score ${top.score?.toFixed ? top.score.toFixed(1) : top.score}` : '',
    ].filter(Boolean).join('\n');
  }

  function renderLabRunResultOperator(labRunReturn) {
    if (!labRunReturn) return '';
    const metricValue = state.ranking?.[0]?.score?.toFixed ? state.ranking[0].score.toFixed(1) : (state.activeDataset?.rows?.length || 'captured');
    return `
      <section class="res-card" data-results-labrun-operator="1" style="border-color:#30363d;background:#0b0f14;margin-bottom:14px;">
        <div class="res-card-title"><h3>Lab Run Operator</h3><span id="resLabRunStatus">Conectado</span></div>
        <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,.75fr);gap:12px;align-items:start;">
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;">
            <div class="res-control"><label>Métrica</label><input id="resLabMetricName" value="Results Hub score"></div>
            <div class="res-control"><label>Valor</label><input id="resLabMetricValue" value="${escapeHtml(metricValue)}"></div>
            <div class="res-control"><label>QC</label><input id="resLabCriterion" value="Dataset QC revisado"></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="res-primary" id="resLabCaptureBtn">Capturar dataset</button>
            <button class="res-secondary" id="resLabMetricBtn">Añadir métrica</button>
            <button class="res-secondary" id="resLabQcBtn">Crear QC</button>
            <button class="res-secondary" id="resLabDeviationBtn">Registrar desviación</button>
          </div>
        </div>
      </section>
    `;
  }

  function bindLabRunResultOperator(container) {
    const labRunReturn = state.launchContext?.labRunReturn || null;
    const api = window.LabRunCenter;
    if (!labRunReturn || !api || typeof api.applyToolAction !== 'function') return;
    const status = $('#resLabRunStatus', container);
    const setStatus = (text, ok = true) => {
      if (!status) return;
      status.textContent = text;
      status.style.color = ok ? '#7ee787' : '#f85149';
    };
    const apply = async (action, extra = {}) => {
      try {
        setStatus('Aplicando...');
        const result = await api.applyToolAction(action, {
          ...labRunReturn,
          toolName: 'Results Hub',
          summary: resultOperatorSummary(),
          metricName: $('#resLabMetricName', container)?.value || 'Results Hub score',
          metricValue: $('#resLabMetricValue', container)?.value || 'captured',
          criterionName: $('#resLabCriterion', container)?.value || 'Dataset QC revisado',
          threshold: state.qc?.status || 'QC revisado',
          description: resultOperatorSummary(),
          ...extra,
        });
        if (!result?.ok) throw new Error(result?.error || 'No se pudo aplicar');
        setStatus(result.message || 'Aplicado');
        return result;
      } catch (err) {
        setStatus(err?.message || 'Error', false);
        log(err?.message || err, 'error');
        return null;
      }
    };
    $('#resLabCaptureBtn', container)?.addEventListener('click', () => apply('capture-output'));
    $('#resLabMetricBtn', container)?.addEventListener('click', () => apply('metric'));
    $('#resLabQcBtn', container)?.addEventListener('click', () => apply('qc-criterion'));
    $('#resLabDeviationBtn', container)?.addEventListener('click', () => apply('deviation', { severity: state.qc?.status === 'fail' ? 'major' : 'minor' }));
  }

  function renderOpenPanel() {
    const container = document.getElementById('toolPanelContainer');
    if (!container) return;
    const experiment = getActiveExperiment();
    const constructOptions = Array.from(new Set([state.activeConstruct, ...(experiment?.constructHints || [])].filter(Boolean)));
    const labRunReturn = state.launchContext?.labRunReturn || null;
    container.innerHTML = `
      <div class="tp-header">
        <span class="tp-icon">R</span>
        <span class="tp-title">Resultados · Decision Hub</span>
        <span class="tp-badge">CSV/FCS · QC · Ranking</span>
        ${labRunReturn ? '<button id="resultsBackToLabBtn" title="Volver a Lab Run Center" style="margin-left:auto;border:1px solid rgba(248,81,73,.7);background:#f85149;color:#ffffff;border-radius:999px;padding:8px 14px;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 10px 24px rgba(248,81,73,.2);">← Volver a Lab Run Center</button>' : ''}
        <button class="tp-close" id="resultsCloseBtn" title="Cerrar">&times;</button>
      </div>
      <div class="tp-body results-hub-root" id="resultsHubRoot">
        <div class="res-topbar">
          <div class="res-control">
            <label>Experimento</label>
            <select id="resExperimentSelect">
              ${state.experiments.length ? state.experiments.map(exp => `<option value="${escapeHtml(exp.id)}" ${exp.id === state.activeExperimentId ? 'selected' : ''}>${escapeHtml(exp.title)}</option>`).join('') : '<option value="">Sin experimentos</option>'}
            </select>
          </div>
          <div class="res-control">
            <label>Constructo</label>
            <input id="resConstructInput" list="resConstructList" value="${escapeHtml(state.activeConstruct)}" placeholder="pSyn-GFP-v3, C12, clone-04">
            <datalist id="resConstructList">${constructOptions.map(item => `<option value="${escapeHtml(item)}"></option>`).join('')}</datalist>
          </div>
          <div class="res-control compact">
            <label>Assay</label>
            <select id="resAssaySelect">
              ${['fluorescence','flow-cytometry','plate-reader','qPCR','growth','screening'].map(item => `<option value="${item}" ${state.activeAssay === item ? 'selected' : ''}>${item}</option>`).join('')}
            </select>
          </div>
          <button class="res-primary" id="resSaveBtn">Guardar en experimento</button>
          <button class="res-secondary" id="resRefreshBtn">Refrescar</button>
        </div>

        ${renderLabRunResultOperator(labRunReturn)}
        <section class="res-card"><h3>Sistema del dataset</h3><p class="res-muted">${escapeHtml(state.activeDataset?.hostContext ? `${state.activeDataset.hostContext.organism.name} · ${state.activeDataset.hostContext.brief.readout || 'señal por documentar'} · ${state.activeDataset.hostContext.brief.unit || 'unidad por documentar'}` : 'Dataset sin sistema asociado. Asocia explícitamente el dossier que corresponde a estas mediciones.')} ${state.activeDataset?.origin === 'calculated' ? 'Origen: cálculo de simulación.' : ''}</p>
          <button class="res-secondary" id="resHostFromCircuit">Asociar dossier del circuito activo</button><button class="res-secondary" id="resHostFromExperiment">Asociar sistema del experimento</button><button class="res-secondary" id="resHostExport">Exportar contexto del dataset</button></section>

        <div class="res-layout">
          <section class="res-import-panel">
            <div class="res-panel-heading">
              <div><span>Importar CSV/FCS</span><strong>${escapeHtml(state.activeDataset?.name || 'Sin dataset cargado')}</strong></div>
              <input type="file" id="resFileInput" accept=".csv,.tsv,.txt,.fcs" hidden>
              <button class="res-secondary" id="resBrowseBtn">Seleccionar archivo</button>
            </div>
            <div class="res-dropzone" id="resDropzone">
              <strong>Suelta aquí CSV, TSV, TXT o FCS</strong>
              <span>El hub infiere columnas, normaliza señal, revisa QC y prepara ranking.</span>
            </div>
            ${renderMappingPanel()}
            ${renderDatasetPreview()}
          </section>

          <aside class="res-decision-panel">
            ${renderQcPanel()}
            ${renderNextStepPanel()}
          </aside>
        </div>

        <div class="res-analysis-grid">
          ${renderComparisonPanel()}
          ${renderRankingPanel()}
        </div>
      </div>
    `;
    bindPanelEvents(container);
  }

  function renderMappingPanel() {
    const dataset = state.activeDataset;
    if (!dataset) return `<div class="res-empty">Importa un archivo para configurar asociación y columnas.</div>`;
    const columns = [''].concat(dataset.headers);
    const mappingRows = [
      ['experiment', 'Experimento'], ['construct', 'Constructo'], ['variant', 'Variante'], ['replicate', 'Réplica'],
      ['signal', 'Señal'], ['od', 'OD / normalizador'], ['background', 'Background'], ['timepoint', 'Tiempo'],
    ];
    return `
      <div class="res-mapping-grid">
        ${mappingRows.map(([key, label]) => `
          <label class="res-map-field"><span>${label}</span><select data-map="${key}">
            ${columns.map(col => `<option value="${escapeHtml(col)}" ${(state.mappings[key] || '') === col ? 'selected' : ''}>${escapeHtml(col || 'No usar')}</option>`).join('')}
          </select></label>`).join('')}
      </div>
    `;
  }

  function renderDatasetPreview() {
    const dataset = state.activeDataset;
    if (!dataset) return '';
    const rows = state.selectedRows.slice(0, 8);
    return `
      <div class="res-preview">
        <div class="res-preview-head">
          <span>${escapeHtml(dataset.type.toUpperCase())}</span>
          <strong>${dataset.rawCount} ${dataset.type === 'fcs' ? 'eventos' : 'filas'}</strong>
          ${dataset.fcsSummary ? `<small>${escapeHtml(dataset.fcsSummary.version)} · ${dataset.fcsSummary.parameters.length} parámetros</small>` : ''}
        </div>
        <table>
          <thead><tr><th>Constructo</th><th>Variante</th><th>Réplica</th><th>Señal</th><th>Norm.</th></tr></thead>
          <tbody>${rows.map(row => `<tr><td>${escapeHtml(row.construct)}</td><td>${escapeHtml(row.variant)}</td><td>${escapeHtml(row.replicate || '-')}</td><td>${escapeHtml(formatNumber(row.signal))}</td><td>${escapeHtml(formatNumber(row.normalized))}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    `;
  }

  function renderQcPanel() {
    const qc = state.qc;
    if (!qc) return `<div class="res-card"><h3>QC básico automático</h3><p class="res-muted">Pendiente de importación.</p></div>`;
    const statusText = qc.status === 'pass' ? 'PASS' : qc.status === 'review' ? 'REVIEW' : 'FAIL';
    const items = [...qc.issues.map(text => ['issue', text]), ...qc.warnings.map(text => ['warning', text])];
    return `
      <div class="res-card res-qc ${qc.status}">
        <div class="res-card-title"><h3>QC básico automático</h3><span>${statusText} · ${qc.score}/100</span></div>
        <div class="res-qc-meter"><i style="width:${qc.score}%"></i></div>
        <div class="res-qc-kpis">
          ${miniKpi('Filas', qc.rows)}${miniKpi('Numéricas', qc.numericRows)}${miniKpi('Variantes', qc.variants)}
        </div>
        ${items.length ? `<ul class="res-issues">${items.slice(0, 8).map(([kind, text]) => `<li class="${kind}">${escapeHtml(text)}</li>`).join('')}</ul>` : '<p class="res-muted">Sin incidencias críticas. Datos listos para comparar.</p>'}
      </div>
    `;
  }

  function renderNextStepPanel() {
    const step = state.nextStep;
    if (!step) return `<div class="res-card"><h3>Next step sugerido</h3><p class="res-muted">Aparecerá tras el análisis.</p></div>`;
    return `
      <div class="res-card res-next ${step.tone}">
        <div class="res-card-title"><h3>Next step sugerido</h3><span>${escapeHtml(step.tone)}</span></div>
        <strong>${escapeHtml(step.label)}</strong>
        <p>${escapeHtml(step.detail)}</p>
      </div>
    `;
  }

  function miniKpi(label, value) {
    return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  }

  function renderComparisonPanel() {
    if (!state.variants.length) return `<section class="res-card"><h3>Comparar variantes</h3><p class="res-muted">Sin variantes comparables todavía.</p></section>`;
    const max = Math.max(...state.variants.map(item => Math.abs(item.mean)), 1e-9);
    return `
      <section class="res-card">
        <div class="res-card-title"><h3>Comparar variantes</h3><span>${state.variants.length} grupos</span></div>
        <div class="res-bars">
          ${state.variants.slice(0, 10).map(item => `<div class="res-bar-row">
            <div><strong>${escapeHtml(item.variant)}</strong><span>${escapeHtml(item.construct)} · n=${item.n} · CV ${formatPercent(item.cv)}</span></div>
            <div class="res-bar-track"><i style="width:${Math.max(4, Math.min(100, Math.abs(item.mean) / max * 100))}%"></i></div>
            <b>${escapeHtml(formatNumber(item.mean))}</b>
          </div>`).join('')}
        </div>
      </section>
    `;
  }

  function renderRankingPanel() {
    if (!state.ranking.length) return `<section class="res-card"><h3>Ranking de candidatos</h3><p class="res-muted">Importa datos con señal numérica para priorizar candidatos.</p></section>`;
    return `
      <section class="res-card">
        <div class="res-card-title"><h3>Ranking de candidatos</h3><span>score compuesto</span></div>
        <table class="res-ranking-table">
          <thead><tr><th>#</th><th>Candidato</th><th>Score</th><th>Media</th><th>CV</th><th>Racional</th></tr></thead>
          <tbody>${state.ranking.slice(0, 12).map((item, index) => `<tr>
            <td>${index + 1}</td>
            <td><strong>${escapeHtml(item.variant)}</strong><span>${escapeHtml(item.construct)}</span></td>
            <td><b>${item.score.toFixed(1)}</b></td>
            <td>${escapeHtml(formatNumber(item.mean))}</td>
            <td>${formatPercent(item.cv)}</td>
            <td>${escapeHtml(item.rationale.join(' · '))}</td>
          </tr>`).join('')}</tbody>
        </table>
      </section>
    `;
  }

  function bindPanelEvents(container) {
    const bindHost = (passport) => {
      if (!state.activeDataset) throw new Error('Importa un dataset antes de asociar un sistema.');
      if (!passport) throw new Error('No hay un dossier guardado en ese origen.');
      state.activeDataset.hostContext = window.HostSystemContext.normalize(passport);
      renderOpenPanel(); renderSidebar(state.sidebarContainer);
    };
    $('#resHostFromCircuit', container)?.addEventListener('click', () => {
      try { bindHost(window._synbioAPI?.getHostPassport()); } catch (error) { toast(error.message, 'error'); }
    });
    $('#resHostFromExperiment', container)?.addEventListener('click', () => {
      try { bindHost(getActiveExperiment()?.protocol?.metadata?.host_context); } catch (error) { toast(error.message, 'error'); }
    });
    $('#resHostExport', container)?.addEventListener('click', () => {
      if (!state.activeDataset) { toast('Importa un dataset primero.', 'warning'); return; }
      downloadDossier(JSON.stringify({ dataset: state.activeDataset.name, origin: state.activeDataset.origin || 'imported', hostContext: state.activeDataset.hostContext || null }, null, 2), 'dataset-host-context.json', 'application/json');
    });
    $('#resultsCloseBtn', container)?.addEventListener('click', closeHub);
    $('#resultsBackToLabBtn', container)?.addEventListener('click', () => {
      if (!returnToLabRun()) closeHub();
    });
    bindLabRunResultOperator(container);
    $('#resBrowseBtn', container)?.addEventListener('click', async () => {
      if (window.SynBioBrowserImport?.requestFiles) {
        const files = await window.SynBioBrowserImport.requestFiles('resultsHubBrowserFileInput', {
          accept: '.csv,.tsv,.txt,.fcs',
          multiple: false,
        });
        await handleFiles(files);
        return;
      }
      $('#resFileInput', container)?.click();
    });
    $('#resFileInput', container)?.addEventListener('change', event => handleFiles(event.target.files));
    $('#resExperimentSelect', container)?.addEventListener('change', event => {
      state.activeExperimentId = event.target.value;
      const exp = getActiveExperiment();
      state.activeConstruct = state.activeConstruct || exp?.constructHints?.[0] || '';
      analyzeDataset();
      renderSidebar(state.sidebarContainer);
      renderOpenPanel();
    });
    $('#resConstructInput', container)?.addEventListener('change', event => {
      state.activeConstruct = event.target.value.trim();
      analyzeDataset();
      renderSidebar(state.sidebarContainer);
      renderOpenPanel();
    });
    $('#resAssaySelect', container)?.addEventListener('change', event => { state.activeAssay = event.target.value; });
    $('#resRefreshBtn', container)?.addEventListener('click', async () => {
      await loadProtocols();
      renderSidebar(state.sidebarContainer);
      renderOpenPanel();
    });
    $('#resSaveBtn', container)?.addEventListener('click', () => saveIntoExperiment().catch(error => toast(error.message || error, 'error')));
    $$('[data-map]', container).forEach(select => select.addEventListener('change', () => {
      state.mappings[select.dataset.map] = select.value;
      if (state.activeDataset) state.activeDataset.mappings = { ...state.mappings };
      analyzeDataset();
      renderOpenPanel();
    }));
    const dropzone = $('#resDropzone', container);
    if (dropzone) {
      dropzone.addEventListener('click', () => $('#resBrowseBtn', container)?.click());
      ['dragenter', 'dragover'].forEach(name => dropzone.addEventListener(name, event => {
        event.preventDefault();
        dropzone.classList.add('dragging');
      }));
      ['dragleave', 'drop'].forEach(name => dropzone.addEventListener(name, event => {
        event.preventDefault();
        dropzone.classList.remove('dragging');
      }));
      dropzone.addEventListener('drop', event => handleFiles(event.dataTransfer?.files));
    }
  }

  async function handleFiles(fileList) {
    const file = fileList && fileList[0];
    if (!file) return;
    const extension = file.name.split('.').pop().toLowerCase();
    try {
      if (extension === 'fcs') {
        const buffer = await file.arrayBuffer();
        state.activeDataset = buildFcsDataset(file.name, buffer);
      } else {
        const text = await file.text();
        state.activeDataset = buildCsvDataset(file.name, text);
      }
      state.mappings = { ...state.activeDataset.mappings };
      analyzeDataset();
      renderSidebar(state.sidebarContainer);
      renderOpenPanel();
      const input = $('#resFileInput');
      if (input) input.value = '';
      toast(`Importado ${file.name}`, 'success');
      return state.activeDataset;
    } catch (error) {
      toast(`No se pudo importar ${file.name}: ${error.message || error}`, 'error');
      return null;
    }
  }

  function importCsvText(fileName, text, options = {}) {
    const hostContext = options.hostContext ? window.HostSystemContext.normalize(options.hostContext) : null;
    state.activeDataset = { ...buildCsvDataset(fileName || 'dataset.csv', text || ''), hostContext, origin: options.origin === 'calculated' ? 'calculated' : 'imported' };
    state.mappings = { ...state.activeDataset.mappings };
    analyzeDataset();
    renderSidebar(state.sidebarContainer);
    if ($('#resultsHubRoot')) renderOpenPanel();
    return state.activeDataset;
  }

  async function init() {
    if (state.initialized) return;
    state.initialized = true;
    injectStyles();
    await loadProtocols();
    window.addEventListener('synbio:lab-run-updated', () => {
      refreshExperiments().catch(error => toast(error.message || error, 'warning'));
    });
  }

  function injectStyles() {
    if (document.getElementById('results-hub-styles')) return;
    const style = document.createElement('style');
    style.id = 'results-hub-styles';
    style.textContent = `
      .res-sidebar{display:flex;flex-direction:column;gap:12px;padding:12px;min-height:0;overflow:auto;color:#c9d1d9}.res-side-hero{border:1px solid #30363d;border-radius:8px;padding:12px;background:linear-gradient(180deg,rgba(22,27,34,.98),rgba(13,17,23,.98));display:grid;gap:10px}.res-side-kicker{font-size:10px;font-weight:800;color:#79c0ff;letter-spacing:.08em}.res-side-title{font-size:14px;font-weight:800;color:#f0f6fc;line-height:1.25}.res-primary,.res-secondary{border-radius:8px;padding:8px 12px;font-size:12px;font-weight:800;cursor:pointer}.res-primary{border:1px solid rgba(46,160,67,.55);background:rgba(46,160,67,.18);color:#7ee787}.res-secondary{border:1px solid #30363d;background:#161b22;color:#c9d1d9}.res-side-search input,.res-control input,.res-control select,.res-map-field select{width:100%;box-sizing:border-box;border:1px solid #30363d;background:#0d1117;color:#e6edf3;border-radius:8px;padding:8px 10px;font-size:12px;outline:none}.res-side-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.res-side-stat,.res-dataset-mini{border:1px solid #21262d;border-radius:8px;background:#0d1117;padding:9px}.res-side-stat span,.res-dataset-mini span{display:block;color:#8b949e;font-size:10px}.res-side-stat strong,.res-dataset-mini strong{display:block;color:#f0f6fc;font-size:12px;margin-top:3px;overflow:hidden;text-overflow:ellipsis}.res-side-section-title{font-size:10px;font-weight:800;color:#8b949e;text-transform:uppercase}.res-experiment-list{display:grid;gap:8px}.res-exp-item{border:1px solid #21262d;background:#0d1117;color:#c9d1d9;border-radius:8px;padding:9px;text-align:left;cursor:pointer}.res-exp-item.active{border-color:#58a6ff;background:rgba(88,166,255,.12)}.res-exp-item span{display:block;font-size:12px;font-weight:800}.res-exp-item small{display:block;color:#8b949e;margin-top:3px}.res-empty-small{border:1px dashed #30363d;border-radius:8px;padding:10px;color:#8b949e;font-size:12px;text-align:center}.results-hub-root{display:flex;flex-direction:column;gap:14px;min-height:0;overflow:auto;background:#010409;padding:14px}.res-topbar{display:grid;grid-template-columns:minmax(220px,1.4fr) minmax(180px,1fr) minmax(140px,.6fr) auto auto;gap:10px;align-items:end;border:1px solid #21262d;border-radius:8px;background:#0d1117;padding:12px}.res-control label,.res-map-field span{display:block;color:#8b949e;font-size:10px;font-weight:800;text-transform:uppercase;margin-bottom:5px}.res-layout{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;align-items:start}.res-import-panel,.res-card{border:1px solid #21262d;border-radius:8px;background:#0d1117}.res-import-panel{padding:12px;display:grid;gap:12px}.res-panel-heading,.res-card-title,.res-preview-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.res-panel-heading span,.res-preview-head span{display:block;color:#8b949e;font-size:10px;font-weight:800;text-transform:uppercase}.res-panel-heading strong{display:block;color:#f0f6fc;font-size:15px;margin-top:3px}.res-dropzone{border:1px dashed #484f58;border-radius:8px;min-height:96px;display:grid;place-items:center;text-align:center;color:#8b949e;background:#010409;padding:18px}.res-dropzone strong{color:#f0f6fc}.res-dropzone.dragging{border-color:#58a6ff;background:rgba(88,166,255,.1)}.res-mapping-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.res-preview{border:1px solid #21262d;border-radius:8px;overflow:hidden}.res-preview-head{padding:10px 12px;background:#161b22}.res-preview table,.res-ranking-table{width:100%;border-collapse:collapse;font-size:12px}.res-preview th,.res-preview td,.res-ranking-table th,.res-ranking-table td{padding:8px 10px;border-top:1px solid #21262d;text-align:left;color:#c9d1d9}.res-preview th,.res-ranking-table th{color:#8b949e;background:#11151b;font-size:10px;text-transform:uppercase}.res-decision-panel{display:grid;gap:14px}.res-card{padding:12px}.res-card h3{margin:0;color:#f0f6fc;font-size:14px}.res-card-title span{color:#8b949e;font-size:11px;font-weight:800}.res-muted{color:#8b949e;font-size:12px;line-height:1.5}.res-qc-meter{height:8px;border-radius:999px;background:#21262d;overflow:hidden;margin:12px 0}.res-qc-meter i{display:block;height:100%;background:#58a6ff}.res-qc.pass .res-qc-meter i{background:#3fb950}.res-qc.review .res-qc-meter i{background:#d29922}.res-qc.fail .res-qc-meter i{background:#f85149}.res-qc-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.res-qc-kpis div{border:1px solid #21262d;border-radius:8px;padding:8px;background:#010409}.res-qc-kpis span{display:block;color:#8b949e;font-size:10px}.res-qc-kpis strong{display:block;color:#e6edf3;margin-top:3px}.res-issues{margin:12px 0 0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45}.res-issues .issue{color:#ff7b72}.res-issues .warning{color:#d29922}.res-next strong{display:block;color:#f0f6fc;font-size:18px;line-height:1.2;margin-top:10px}.res-next p{color:#c9d1d9;font-size:13px;line-height:1.5}.res-next.success{border-color:rgba(46,160,67,.5)}.res-next.warning{border-color:rgba(210,153,34,.55)}.res-next.danger{border-color:rgba(248,81,73,.5)}.res-analysis-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:14px}.res-bars{display:grid;gap:10px;margin-top:12px}.res-bar-row{display:grid;grid-template-columns:190px minmax(0,1fr) 90px;gap:10px;align-items:center}.res-bar-row strong{display:block;color:#f0f6fc;font-size:12px}.res-bar-row span{display:block;color:#8b949e;font-size:11px;margin-top:2px}.res-bar-track{height:10px;border-radius:999px;background:#21262d;overflow:hidden}.res-bar-track i{display:block;height:100%;background:linear-gradient(90deg,#58a6ff,#3fb950)}.res-bar-row b{color:#79c0ff;text-align:right}.res-ranking-table td:first-child{color:#8b949e;font-weight:800}.res-ranking-table td:nth-child(2) span{display:block;color:#8b949e;font-size:11px;margin-top:2px}.res-ranking-table td:nth-child(3) b{color:#7ee787}.res-empty{border:1px dashed #30363d;border-radius:8px;padding:14px;color:#8b949e;text-align:center;font-size:12px}@media(max-width:1100px){.res-topbar,.res-layout,.res-analysis-grid{grid-template-columns:1fr}.res-mapping-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.res-bar-row{grid-template-columns:1fr}.res-bar-row b{text-align:left}}`;
    document.head.appendChild(style);
  }

  return {
    init,
    renderSidebar,
    openHub,
    closeHub,
    refreshExperiments,
    analyzeDataset,
    handleFiles,
    importCsvText,
    getCsvSnapshot() {
      const data = state.activeDataset;
      if (data?.type !== 'csv') return null;
      const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
      return { name: data.name, hostContext: data.hostContext ? JSON.parse(JSON.stringify(data.hostContext)) : null, origin: data.origin || 'imported', text: [data.headers.map(quote).join(','),
        ...data.rows.map(row => data.headers.map(header => quote(row[header])).join(','))].join('\n') };
    },
    setLaunchContext(context) {
      state.launchContext = cloneLaunchContext(context);
      if (state.launchContext?.experimentId) state.activeExperimentId = state.launchContext.experimentId;
    },
  };
})();
