/* Local memory of computational runs.
   Records Simulation Studio results, CellForge metabolic runs, finished
   Fold Studio jobs, finished Systems Foundry program runs and diagnostics
   snapshots: tool, project, input fingerprint, parameters, seed, summary
   metrics, output fingerprint, associated diagnostics, and real dependencies.
   Each record carries a SHA-256 digest of its canonical payload. That digest
   detects accidental alteration and missing references. It is not a signature
   and it does not prove who produced the record. Full trajectories, flux
   vectors and PDB coordinates are not stored. Canonicalization and SHA-256
   come from repro-lockfile-core.js. This module does not change the
   synbio.lock format. */
(function (root, factory) {
  const lock = typeof module === 'object' && module.exports
    ? require('./repro-lockfile-core.js')
    : root.ReproLockfileCore;
  const api = factory(lock);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ResultMemoryCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (lock) {
  'use strict';

  const VERSION = 1;
  const SCHEMA = 'synbio-result-memory';
  const STORAGE_KEY = 'synbio-result-memory';
  const BACKUP_KEY = `${STORAGE_KEY}.corrupt`;
  const NOTICE_KEY = `${STORAGE_KEY}.notice`;
  const NOTICE_LIMIT = 1200;
  const NOTICE_MESSAGE_CAP = 8;
  const RECORD_CAP = 200;
  const EVIDENCE_CAP = 400;
  const HISTORY_RUN_LIMIT = 12;
  const HISTORY_COMPARISON_LIMIT = 12;
  const HISTORY_DECLARED_LIMIT = 12;
  const HISTORY_DEPENDENT_LIMIT = 12;
  const RELATIONS = ['supports', 'contradicts', 'contextualizes'];
  const TRAJECTORY_KEYS = {
    base: true, band: true, variants: true, series: true, trajectory: true,
    trajectories: true, points: true, residuals: true, ensemble: true,
    fluxes: true, fva: true, frontier: true, contrast: true, enzymeUsage: true,
  };

  function lockApi() {
    if (lock && typeof lock.sha256 === 'function' && typeof lock.canonicalize === 'function') return lock;
    throw new Error('repro-lockfile-core.js no está disponible para canonicalizar y calcular SHA-256.');
  }

  function sha256(message) {
    return lockApi().sha256(message);
  }

  function canonicalize(value) {
    return lockApi().canonicalize(value);
  }

  function text(value) {
    return String(value ?? '').trim();
  }

  function finiteOrNull(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function seedOf(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : null;
  }

  function plain(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'boolean' || typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(plain);
    if (typeof value !== 'object') return null;
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (TRAJECTORY_KEYS[key]) continue;
      const item = value[key];
      if (item === undefined || typeof item === 'function') continue;
      out[key] = item && typeof item === 'object' ? plain(item) : item;
    }
    return out;
  }

  function fingerprint(value) {
    return sha256(canonicalize(value == null ? null : value));
  }

  function emptyStore() {
    return { schema: SCHEMA, schemaVersion: VERSION, records: [], evidence: [] };
  }

  function payloadOf(record) {
    return {
      id: text(record.id),
      schemaVersion: VERSION,
      tool: text(record.tool),
      project: text(record.project),
      recordedAt: text(record.recordedAt),
      inputFingerprint: text(record.inputFingerprint),
      parameters: plain(record.parameters) || {},
      seed: seedOf(record.seed),
      metrics: plain(record.metrics) || {},
      outputFingerprint: text(record.outputFingerprint),
      diagnostics: Array.isArray(record.diagnostics) ? record.diagnostics.map(summarizeMarker) : [],
      dependencies: Array.isArray(record.dependencies) ? record.dependencies.map(normalizeDependency) : [],
      model: text(record.model),
    };
  }

  function digestOf(record) {
    return sha256(canonicalize(payloadOf(record)));
  }

  function summarizeMarker(marker) {
    const row = marker || {};
    return {
      code: text(row.code).slice(0, 80),
      severity: text(row.severity).slice(0, 24),
      source: text(row.source).slice(0, 80),
      message: text(row.message).slice(0, 400),
      line: Number.isInteger(row.line) ? row.line : null,
    };
  }

  function normalizeDependency(dep) {
    const row = dep || {};
    return {
      kind: text(row.kind).slice(0, 80),
      ref: text(row.ref || row.id).slice(0, 160),
      fingerprint: text(row.fingerprint).slice(0, 80),
      label: text(row.label).slice(0, 200),
    };
  }

  function newId(parts) {
    return `rm_${sha256(canonicalize(parts)).slice(0, 20)}`;
  }

  function createRecord(input) {
    const source = input || {};
    const recordedAt = text(source.recordedAt) || new Date().toISOString();
    const tool = text(source.tool);
    const project = text(source.project) || 'sin-proyecto';
    const parameters = plain(source.parameters) || {};
    const metrics = plain(source.metrics) || {};
    const diagnostics = Array.isArray(source.diagnostics) ? source.diagnostics.map(summarizeMarker) : [];
    const dependencies = Array.isArray(source.dependencies)
      ? source.dependencies.map(normalizeDependency).filter((dep) => dep.kind && (dep.ref || dep.fingerprint))
      : [];
    const inputFingerprint = text(source.inputFingerprint) || fingerprint({
      tool,
      project,
      model: text(source.model),
      parameters,
      seed: seedOf(source.seed),
      source: source.sourceText != null ? String(source.sourceText) : undefined,
    });
    const outputFingerprint = text(source.outputFingerprint) || fingerprint({
      metrics,
      diagnostics,
    });
    const id = text(source.id) || newId({
      tool, project, recordedAt, inputFingerprint, outputFingerprint,
    });
    const record = {
      id,
      schemaVersion: VERSION,
      tool,
      project,
      recordedAt,
      inputFingerprint,
      parameters,
      seed: seedOf(source.seed),
      metrics,
      outputFingerprint,
      diagnostics,
      dependencies,
      model: text(source.model) || tool,
    };
    record.digest = digestOf(record);
    return record;
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function findDuplicate(store, record) {
    const list = store && Array.isArray(store.records) ? store.records : [];
    return list.find((item) => (
      item.tool === record.tool
      && item.project === record.project
      && item.inputFingerprint === record.inputFingerprint
      && item.outputFingerprint === record.outputFingerprint
    )) || null;
  }

  function digestWasValid(record) {
    return text(record && record.digest) === digestOf(record);
  }

  function pruneEvicted(store, evictedIds) {
    const next = store;
    const evicted = evictedIds instanceof Set ? evictedIds : new Set(evictedIds || []);
    if (!evicted.size) return next;
    next.records = next.records.map((record) => {
      const dependencies = (record.dependencies || []).filter((dep) => (
        dep.kind !== 'diagnostics-record' || !evicted.has(dep.ref)
      ));
      if (dependencies.length === (record.dependencies || []).length) return record;
      const valid = digestWasValid(record);
      const trimmed = { ...record, dependencies };
      if (valid) trimmed.digest = digestOf(trimmed);
      return trimmed;
    });
    const beforeEvidence = (next.evidence || []).length;
    next.evidence = next.evidence.filter((link) => !evicted.has(link.from) && !evicted.has(link.to));
    next.prunedEvidence = beforeEvidence - next.evidence.length;
    return next;
  }

  function asIdSet(value) {
    if (value instanceof Set) return value;
    return new Set(Array.isArray(value) ? value.filter(Boolean) : []);
  }

  function capRecords(store, protectRecordIds, protectEvidenceIds) {
    const protectRecords = asIdSet(protectRecordIds);
    const protectEvidence = asIdSet(protectEvidenceIds);
    const next = cloneStore(store);
    next.dropped = 0;
    next.evidenceDropped = 0;
    if (next.records.length > RECORD_CAP) {
      const ordered = next.records
        .slice()
        .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
      const dropCount = ordered.length - RECORD_CAP;
      const unprotected = ordered.filter((record) => !protectRecords.has(record.id));
      if (unprotected.length < dropCount) {
        next.capFailed = true;
        return next;
      }
      const evicted = new Set(unprotected.slice(0, dropCount).map((record) => record.id));
      next.records = ordered.filter((record) => !evicted.has(record.id));
      next.dropped = evicted.size;
      pruneEvicted(next, evicted);
      next.evidenceDropped = (next.evidenceDropped || 0) + (next.prunedEvidence || 0);
    }
    if (next.evidence.length > EVIDENCE_CAP) {
      const dropCount = next.evidence.length - EVIDENCE_CAP;
      const unprotected = next.evidence.filter((link) => !protectEvidence.has(link.id));
      if (unprotected.length < dropCount) {
        next.capFailed = true;
        return next;
      }
      const drop = new Set(unprotected.slice(0, dropCount).map((link) => link.id));
      next.evidence = next.evidence.filter((link) => !drop.has(link.id));
      next.evidenceDropped = (next.evidenceDropped || 0) + drop.size;
    }
    return next;
  }

  function cloneStore(store) {
    const source = store && typeof store === 'object' ? store : emptyStore();
    const records = Array.isArray(source.records)
      ? source.records.filter(isObject).map((record) => ({ ...payloadOf(record), digest: text(record.digest) }))
      : [];
    const evidence = Array.isArray(source.evidence)
      ? source.evidence.filter(isObject).map(normalizeEvidence)
      : [];
    return {
      schema: SCHEMA,
      schemaVersion: VERSION,
      records,
      evidence,
    };
  }

  function normalizeEvidence(link) {
    const row = link || {};
    const payload = {
      id: text(row.id),
      from: text(row.from),
      to: text(row.to),
      relation: text(row.relation),
      declaredAt: text(row.declaredAt),
      note: text(row.note).slice(0, 400),
    };
    return { ...payload, digest: text(row.digest) || sha256(canonicalize(payload)) };
  }

  function recordRun(store, input) {
    const next = cloneStore(store);
    const record = createRecord(input);
    if (!record.tool) throw new Error('Falta la herramienta del registro.');
    const duplicate = findDuplicate(next, record);
    if (duplicate) {
      return { store: next, record: duplicate, duplicate: true };
    }
    next.records.push(record);
    const capped = capRecords(next, [record.id]);
    return {
      store: capped,
      record,
      duplicate: false,
      dropped: capped.dropped || 0,
      evidenceDropped: capped.evidenceDropped || 0,
    };
  }

  function simulationInput(input) {
    const source = input || {};
    const model = plain(source.model) || {};
    const config = plain(source.config) || {};
    const parameters = { model, config };
    const metrics = plain({
      ...(source.metrics || {}),
      targetFraction: source.targetFraction,
      sensitivity: Array.isArray(source.sensitivity)
        ? source.sensitivity.map((row) => ({ key: text(row.key), elasticity: finiteOrNull(row.elasticity) }))
        : undefined,
    }) || {};
    const dependencies = [];
    const ref = source.cellforgeReference;
    if (ref && (ref.fingerprint || ref.model)) {
      dependencies.push({
        kind: 'cellforge-reference',
        ref: text(ref.fingerprint || ref.model),
        fingerprint: text(ref.fingerprint),
        label: text(ref.model || 'CellForge'),
      });
    }
    if (source.diagnosticsRecordId) {
      dependencies.push({
        kind: 'diagnostics-record',
        ref: text(source.diagnosticsRecordId),
        fingerprint: text(source.diagnosticsFingerprint),
        label: 'Diagnósticos del circuito del que procede la simulación',
      });
    }
    return {
      tool: 'simulation-studio',
      project: source.project,
      model: text(source.source) || 'simulation-studio',
      parameters,
      seed: config.seed != null ? config.seed : source.seed,
      metrics,
      diagnostics: source.diagnostics,
      dependencies,
      recordedAt: source.recordedAt,
      inputFingerprint: fingerprint({
        tool: 'simulation-studio',
        model,
        config,
        source: text(source.source),
        cellforge: ref && ref.fingerprint ? text(ref.fingerprint) : null,
      }),
      outputFingerprint: fingerprint({ metrics }),
    };
  }

  function cellforgeFingerprintOf(record) {
    return text(record && record.parameters && record.parameters.cellforgeFingerprint);
  }

  function cellforgeConfigOf(config) {
    const source = config && typeof config === 'object' ? config : {};
    return plain({
      objective: source.objective,
      pool: source.pool,
      proteinCost: source.proteinCost,
      atpDemand: source.atpDemand,
      capacityScale: source.capacityScale,
      activities: source.activities,
      bounds: source.bounds,
      genesOff: source.genesOff,
      uncertainty: source.uncertainty,
    }) || {};
  }

  function cellforgeUnit(snapshot, objective) {
    const model = snapshot && snapshot.model;
    const id = text(objective);
    if (model && model.reactionUnits && model.reactionUnits[id]) return text(model.reactionUnits[id]);
    return 'mmol/gDW/h';
  }

  function cellforgeInput(input) {
    const source = input || {};
    const snapshot = source.snapshot && typeof source.snapshot === 'object' ? source.snapshot : source;
    const model = snapshot.model && typeof snapshot.model === 'object' ? snapshot.model : {};
    const config = snapshot.config && typeof snapshot.config === 'object' ? snapshot.config : {};
    const result = source.result && typeof source.result === 'object' ? source.result : {};
    const base = result.base && typeof result.base === 'object' ? result.base : {};
    const modelId = text(model.id || source.modelId);
    const modelName = text(model.name || source.model || modelId) || 'CellForge';
    const objective = text(config.objective || source.objective);
    const cellforgeFingerprint = text(source.fingerprint || source.cellforgeFingerprint);
    const solveConfig = cellforgeConfigOf(config);
    const data = Array.isArray(snapshot.data) ? snapshot.data : [];
    const parameters = {
      modelId,
      modelName,
      objective,
      config: solveConfig,
      cellforgeFingerprint,
      observationCount: data.length,
    };
    const status = text(base.status || result.status);
    const metrics = plain({
      status,
      objective: finiteOrNull(base.objective),
      unit: text(source.unit) || cellforgeUnit(snapshot, objective),
      reactions: Array.isArray(model.reactions) ? model.reactions.length : finiteOrNull(source.reactions),
      metabolites: Array.isArray(model.metabolites) ? model.metabolites.length : finiteOrNull(source.metabolites),
      enzymes: Array.isArray(model.enzymes) ? model.enzymes.length : finiteOrNull(source.enzymes),
      observations: data.length,
      bandFeasible: result.band && Number.isFinite(Number(result.band.feasible)) ? Number(result.band.feasible) : undefined,
      bandTotal: result.band && Number.isFinite(Number(result.band.total)) ? Number(result.band.total) : undefined,
    }) || {};
    const fluxes = base.fluxes && typeof base.fluxes === 'object' ? base.fluxes : null;
    return {
      tool: 'cellforge',
      project: source.project,
      model: modelName,
      parameters,
      seed: config.seed != null ? config.seed : source.seed,
      metrics,
      recordedAt: source.recordedAt,
      inputFingerprint: fingerprint({
        tool: 'cellforge',
        model,
        config,
        data,
      }),
      outputFingerprint: fingerprint({ metrics, fluxes }),
    };
  }

  function storedCellforgeFingerprint(store, input) {
    const source = input || {};
    const built = cellforgeInput(source);
    const project = text(source.project) || 'sin-proyecto';
    const match = (store && Array.isArray(store.records) ? store.records : []).find((record) => (
      record
      && record.tool === 'cellforge'
      && text(record.project) === project
      && record.inputFingerprint === built.inputFingerprint
      && record.outputFingerprint === built.outputFingerprint
    ));
    if (match) return cellforgeFingerprintOf(match) || built.parameters.cellforgeFingerprint;
    return built.parameters.cellforgeFingerprint;
  }

  function parametersForDiff(record) {
    const params = { ...((record && record.parameters) || {}) };
    if (record && record.tool === 'cellforge') delete params.cellforgeFingerprint;
    return params;
  }

  function diagnosticsInput(input) {
    const source = input || {};
    const sourceText = String(source.sourceText ?? source.source ?? '');
    const markers = Array.isArray(source.markers) ? source.markers.map(summarizeMarker) : [];
    const metrics = {
      total: markers.length,
      errors: markers.filter((item) => item.severity === 'error').length,
      warnings: markers.filter((item) => item.severity === 'warning').length,
      infos: markers.filter((item) => item.severity === 'info' || item.severity === 'information').length,
    };
    return {
      tool: 'diagnostics',
      project: source.project,
      model: 'bio-diagnostics',
      parameters: {
        fileName: text(source.fileName),
        sourceLength: sourceText.length,
        reason: text(source.reason) || 'user',
      },
      seed: null,
      metrics,
      diagnostics: markers,
      recordedAt: source.recordedAt,
      sourceText,
      inputFingerprint: fingerprint({ tool: 'diagnostics', sourceText }),
      outputFingerprint: fingerprint({ markers, metrics }),
    };
  }

  function recordSimulation(store, input) {
    return recordRun(store, simulationInput(input));
  }

  function recordDiagnostics(store, input) {
    return recordRun(store, diagnosticsInput(input));
  }

  function recordCellForge(store, input) {
    return recordRun(store, cellforgeInput(input));
  }

  function foldStudioSequenceOf(source, report) {
    const given = source && source.sequence != null ? String(source.sequence) : '';
    if (given.trim()) return given.replace(/\s+/g, '').toUpperCase();
    const modelled = report && report.structure && report.structure.sequence;
    return modelled ? String(modelled).replace(/\s+/g, '').toUpperCase() : '';
  }

  function foldNormalizedSequence(value) {
    return String(value || '').replace(/\s+/g, '').toUpperCase();
  }

  function foldLooksLikeSequence(value) {
    const sequence = foldNormalizedSequence(value);
    return sequence.length >= 16 && /^[ACDEFGHIKLMNPQRSTVWY]+$/.test(sequence);
  }

  function foldStructureIsInput(provider, experimental) {
    return provider === 'local' || provider === 'rcsb' || experimental === true;
  }

  function foldCanRebuildFingerprint(slot) {
    const source = slot && typeof slot === 'object' ? slot : {};
    const provider = text(source.provider);
    const sequence = foldNormalizedSequence(source.sequence);
    const inputId = text(source.inputId);
    if (!provider || !sequence || !inputId) return false;
    if (foldLooksLikeSequence(inputId) && inputId === sequence && text(source.lastJobInput) === '') return false;
    if (foldStructureIsInput(provider, source.experimental === true)
      && !text(source.pdbText)
      && !text(source.structureFingerprint)) {
      return false;
    }
    return true;
  }

  function foldStudioInput(input) {
    const source = input || {};
    const report = source.report && typeof source.report === 'object' ? source.report : {};
    const meta = report.meta && typeof report.meta === 'object' ? report.meta : {};
    const structure = report.structure && typeof report.structure === 'object' ? report.structure : {};
    const geometry = report.geometry && typeof report.geometry === 'object' ? report.geometry : {};
    const secondary = report.secondaryStructure && typeof report.secondaryStructure === 'object' ? report.secondaryStructure : {};
    const confidence = report.confidence && typeof report.confidence === 'object' ? report.confidence : {};
    const fold = report.foldClass && typeof report.foldClass === 'object' ? report.foldClass : {};
    const match = report.sequenceMatch && typeof report.sequenceMatch === 'object' ? report.sequenceMatch : null;
    const provider = text(source.provider || meta.source);
    const providerLabel = text(source.providerLabel || meta.sourceLabel);
    const mode = text(source.mode);
    const inputId = text(source.inputId || meta.id || source.input);
    const sequence = foldStudioSequenceOf(source, report);
    const sequenceFingerprint = sequence ? sha256(sequence) : '';
    const pdbText = source.pdbText != null ? String(source.pdbText) : '';
    const structureFingerprint = pdbText ? sha256(pdbText) : text(source.structureFingerprint);
    const importPlddt = source.importPlddt === true || source.plddt === true;
    const modelVersion = text(source.modelVersion);
    const experimental = source.experimental === true;
    const parameters = {
      provider,
      providerLabel,
      mode,
      inputId,
      sequenceLength: sequence.length,
      sequenceFingerprint,
      structureFingerprint,
      importPlddt,
      modelVersion,
      experimental,
    };
    const metrics = plain({
      residues: finiteOrNull(structure.residueCount != null ? structure.residueCount : source.residues),
      chains: finiteOrNull(structure.chainCount),
      atoms: finiteOrNull(structure.atomCount),
      plddtMean: confidence.available ? finiteOrNull(confidence.mean) : null,
      plddtMedian: confidence.available ? finiteOrNull(confidence.median) : null,
      foldClass: text(fold.id),
      foldLabel: text(fold.label),
      radiusOfGyration: finiteOrNull(geometry.radiusOfGyration),
      maxSpan: finiteOrNull(geometry.maxSpan),
      contactCount: finiteOrNull(geometry.contactCount),
      helixFraction: finiteOrNull(secondary.helixFraction),
      sheetFraction: finiteOrNull(secondary.sheetFraction),
      coilFraction: finiteOrNull(secondary.coilFraction),
      sequenceCoverage: match ? finiteOrNull(match.coverage) : undefined,
    }) || {};
    const structureIsInput = provider === 'local' || provider === 'rcsb' || experimental;
    return {
      tool: 'fold-studio',
      project: source.project,
      model: provider || 'fold-studio',
      parameters,
      seed: null,
      metrics,
      recordedAt: source.recordedAt,
      inputFingerprint: fingerprint({
        tool: 'fold-studio',
        provider,
        mode,
        inputId,
        sequence,
        importPlddt,
        modelVersion,
        structure: structureIsInput ? structureFingerprint : null,
      }),
      outputFingerprint: fingerprint({
        metrics,
        structureFingerprint,
      }),
    };
  }

  function recordFoldStudio(store, input) {
    return recordRun(store, foldStudioInput(input));
  }

  const FOUNDRY_SCALAR_CAP = 12;
  const FOUNDRY_REQUIREMENT_CAP = 12;

  function isNonEmptyObject(value) {
    return isObject(value) && Object.keys(value).length > 0;
  }

  function foundryProgramOf(snapshot, result) {
    if (snapshot && isObject(snapshot.program)) return snapshot.program;
    if (result && isObject(result.program)) return result.program;
    return null;
  }

  function foundryPolicyOf(snapshot, result) {
    const source = (result && isObject(result.policy) && result.policy)
      || (snapshot && isObject(snapshot.policy) && snapshot.policy)
      || {};
    return plain({
      concurrency: source.concurrency,
      budgetBytes: source.budgetBytes,
      retries: source.retries,
      faults: source.faults,
    }) || {};
  }

  function foundrySeed(program) {
    const nodes = Array.isArray(program && program.nodes) ? program.nodes : [];
    for (const node of nodes) {
      const seed = node && node.params && node.params.config ? node.params.config.seed : undefined;
      if (seedOf(seed) != null) return seed;
    }
    return null;
  }

  function foundryRequirementSummary(requirements) {
    const rows = Array.isArray(requirements) ? requirements : [];
    if (!rows.length) {
      return { status: 'none', pass: 0, fail: 0, unavailable: 0, items: [], omitted: 0 };
    }
    const items = rows.slice(0, FOUNDRY_REQUIREMENT_CAP).map((row) => ({
      id: text(row && row.id).slice(0, 80),
      status: text(row && row.status) || 'unavailable',
      value: finiteOrNull(row && row.value),
      unit: text(row && row.unit).slice(0, 40),
    }));
    const pass = rows.filter((row) => row && row.status === 'pass').length;
    const fail = rows.filter((row) => row && row.status === 'fail').length;
    const unavailable = rows.filter((row) => !row || row.status === 'unavailable' || !row.status).length;
    let status = 'pass';
    if (unavailable) status = 'unavailable';
    else if (fail) status = 'fail';
    return {
      status,
      pass,
      fail,
      unavailable,
      items,
      omitted: Math.max(0, rows.length - items.length),
    };
  }

  function foundryScalars(run, program) {
    const artifacts = run && isObject(run.artifacts) ? run.artifacts : {};
    const nodes = Array.isArray(program && program.nodes) ? program.nodes : [];
    const preferred = [];
    const rest = [];
    const seen = new Set();
    const requirements = Array.isArray(program && program.requirements) ? program.requirements : [];
    for (const req of requirements) {
      const nodeId = text(req && req.node);
      const portName = text(req && req.port);
      const key = `${nodeId}.${portName}`;
      if (!nodeId || !portName || seen.has(key)) continue;
      const port = artifacts[nodeId] && artifacts[nodeId][portName];
      if (port && port.type === 'quantity' && Number.isFinite(Number(port.value))) {
        preferred.push({
          node: nodeId,
          port: portName,
          value: Number(port.value),
          unit: text(port.unit || req.unit).slice(0, 40),
        });
        seen.add(key);
      }
    }
    for (const node of nodes) {
      const ports = artifacts[node && node.id];
      if (!isObject(ports)) continue;
      for (const portName of Object.keys(ports).sort()) {
        const key = `${node.id}.${portName}`;
        if (seen.has(key)) continue;
        const port = ports[portName];
        if (port && port.type === 'quantity' && Number.isFinite(Number(port.value))) {
          rest.push({
            node: text(node.id),
            port: text(portName),
            value: Number(port.value),
            unit: text(port.unit).slice(0, 40),
          });
          seen.add(key);
        }
      }
    }
    const all = preferred.concat(rest);
    return {
      values: all.slice(0, FOUNDRY_SCALAR_CAP),
      omitted: Math.max(0, all.length - FOUNDRY_SCALAR_CAP),
      all,
    };
  }

  function foundryRequirementRows(requirements) {
    const rows = Array.isArray(requirements) ? requirements : [];
    return rows.map((row) => ({
      id: text(row && row.id).slice(0, 80),
      status: text(row && row.status) || 'unavailable',
      value: finiteOrNull(row && row.value),
      unit: text(row && row.unit).slice(0, 40),
    }));
  }

  function systemsFoundryInput(input) {
    const source = input || {};
    const run = source.run && typeof source.run === 'object' ? source.run : source;
    const program = foundryProgramOf(source, run) || {};
    const programName = text(program.name) || 'Systems Foundry';
    const nodes = Array.isArray(program.nodes) ? program.nodes.length : finiteOrNull(source.nodes);
    const engine = text(source.engine || run.engine) || 'systems-foundry';
    const policy = foundryPolicyOf(source, run);
    const requirements = foundryRequirementSummary(run.requirements || source.requirements);
    const scalars = foundryScalars(run, program);
    const programFingerprint = fingerprint(program);
    const parameters = {
      programName,
      nodes,
      requirementCount: Array.isArray(program.requirements) ? program.requirements.length : requirements.items.length,
      engine,
      kind: text(source.kind) || 'run',
      policy,
      programFingerprint,
    };
    const metrics = plain({
      status: text(run.status || source.status),
      nodes,
      requirements: requirements.status,
      requirementsPass: requirements.pass,
      requirementsFail: requirements.fail,
      requirementsUnavailable: requirements.unavailable,
      requirementItems: requirements.items,
      requirementsOmitted: requirements.omitted || undefined,
      values: scalars.values,
      valuesOmitted: scalars.omitted || undefined,
    }) || {};
    const outputPayload = { metrics };
    if (scalars.omitted || requirements.omitted) {
      outputPayload.allValues = scalars.all;
      outputPayload.allRequirements = foundryRequirementRows(run.requirements || source.requirements);
    }
    return {
      tool: 'systems-foundry',
      project: source.project,
      model: programName,
      parameters,
      seed: foundrySeed(program),
      metrics,
      recordedAt: source.recordedAt || run.at,
      inputFingerprint: fingerprint({
        tool: 'systems-foundry',
        engine,
        program,
        policy,
      }),
      outputFingerprint: fingerprint(outputPayload),
    };
  }

  function recordSystemsFoundry(store, input) {
    return recordRun(store, systemsFoundryInput(input));
  }

  function defaultCompareRecord(records, selected) {
    if (!selected) return null;
    const others = (Array.isArray(records) ? records : []).filter((item) => item && item.id !== selected.id);
    return others.find((item) => item.tool === selected.tool && item.model === selected.model && item.project === selected.project)
      || others.find((item) => item.tool === selected.tool && item.model === selected.model)
      || others[0]
      || null;
  }

  function cellforgeMatches(store, fingerprint, project) {
    const wanted = text(fingerprint);
    const wantedProject = text(project);
    if (!wanted) return [];
    return (store && Array.isArray(store.records) ? store.records : []).filter((record) => (
      record
      && record.tool === 'cellforge'
      && text(record.project) === wantedProject
      && cellforgeFingerprintOf(record) === wanted
    ));
  }

  function resolveCellforgeReference(store, dep, project) {
    const fingerprint = text(dep && (dep.fingerprint || dep.ref));
    const sameProject = cellforgeMatches(store, fingerprint, project);
    if (sameProject.length === 1) {
      return {
        match: 'unique',
        stored: true,
        present: true,
        external: false,
        ambiguous: false,
        record: sameProject[0],
      };
    }
    if (sameProject.length > 1) {
      return {
        match: 'ambiguous',
        stored: false,
        present: true,
        external: true,
        ambiguous: true,
        record: null,
      };
    }
    return {
      match: 'none',
      stored: false,
      present: true,
      external: true,
      ambiguous: false,
      record: null,
    };
  }

  function uniqueCellforgeDependents(store, record) {
    if (!record || record.tool !== 'cellforge') return [];
    const fingerprint = cellforgeFingerprintOf(record);
    if (!fingerprint) return [];
    return (store.records || []).filter((item) => {
      if (!item || item.id === record.id) return false;
      return (item.dependencies || []).some((dep) => {
        if (dep.kind !== 'cellforge-reference') return false;
        const resolved = resolveCellforgeReference(store, dep, item.project);
        return resolved.match === 'unique' && resolved.record && resolved.record.id === record.id;
      });
    });
  }

  function byId(store, id) {
    const list = store && Array.isArray(store.records) ? store.records : [];
    return list.find((record) => record.id === id) || null;
  }

  function verifyRecord(record, store) {
    const issues = [];
    if (!record || typeof record !== 'object') {
      return { ok: false, issues: [{ code: 'missing-record', message: 'El registro no existe.' }] };
    }
    const expected = digestOf(record);
    if (text(record.digest) !== expected) {
      issues.push({
        code: 'digest-mismatch',
        message: 'El SHA-256 del registro no coincide con su contenido. Detecta un cambio accidental; no es una firma.',
      });
    }
    const deps = Array.isArray(record.dependencies) ? record.dependencies : [];
    for (const dep of deps) {
      if (dep.kind === 'diagnostics-record' && dep.ref && store && !byId(store, dep.ref)) {
        issues.push({
          code: 'missing-reference',
          message: 'Falta el registro de diagnósticos referenciado.',
          ref: dep.ref,
        });
      }
    }
    return { ok: issues.length === 0, issues, digest: expected };
  }

  function verifyStore(store) {
    const next = cloneStore(store);
    const records = next.records.map((record) => ({ id: record.id, ...verifyRecord(record, next) }));
    const evidence = next.evidence.map((link) => {
      const payload = { id: link.id, from: link.from, to: link.to, relation: link.relation, declaredAt: link.declaredAt, note: link.note };
      const expected = sha256(canonicalize(payload));
      const issues = [];
      if (link.digest !== expected) {
        issues.push({ code: 'digest-mismatch', message: 'El SHA-256 del enlace de evidencia no coincide. Detecta un cambio accidental; no es una firma.' });
      }
      if (!byId(next, link.from) || !byId(next, link.to)) {
        issues.push({ code: 'missing-reference', message: 'El enlace de evidencia apunta a un registro ausente.' });
      }
      if (!RELATIONS.includes(link.relation)) {
        issues.push({ code: 'invalid-relation', message: 'La relación de evidencia no es supports, contradicts ni contextualizes.' });
      }
      return { id: link.id, ok: issues.length === 0, issues };
    });
    return {
      ok: records.every((row) => row.ok) && evidence.every((row) => row.ok),
      records,
      evidence,
    };
  }

  function provenance(store, id) {
    const record = byId(store, id);
    if (!record) {
      return { record: null, missing: true, dependencies: [], dependents: [], integrity: verifyRecord(null, store) };
    }
    const dependencies = (record.dependencies || []).map((dep) => {
      if (dep.kind === 'diagnostics-record') {
        const target = byId(store, dep.ref);
        return { ...dep, present: !!target, record: target, stored: !!target, match: target ? 'unique' : 'none' };
      }
      if (dep.kind === 'cellforge-reference') {
        const resolved = resolveCellforgeReference(store, dep, record.project);
        return {
          ...dep,
          present: resolved.present,
          record: resolved.record,
          stored: resolved.stored,
          external: resolved.external,
          ambiguous: resolved.ambiguous,
          match: resolved.match,
        };
      }
      return { ...dep, present: true, record: null };
    });
    const dependents = (store.records || []).filter((item) => (
      (item.dependencies || []).some((dep) => dep.kind === 'diagnostics-record' && dep.ref === record.id)
    )).concat(uniqueCellforgeDependents(store, record));
    return {
      record,
      missing: false,
      dependencies,
      dependents,
      integrity: verifyRecord(record, store),
    };
  }

  function diffValues(before, after, prefix, lines) {
    const left = before && typeof before === 'object' ? before : {};
    const right = after && typeof after === 'object' ? after : {};
    const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
    for (const key of keys) {
      const a = left[key];
      const b = right[key];
      const path = prefix ? `${prefix}.${key}` : key;
      if (a && typeof a === 'object' && b && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
        diffValues(a, b, path, lines);
        continue;
      }
      if (canonicalize(a === undefined ? null : a) !== canonicalize(b === undefined ? null : b)) {
        lines.push({
          field: path,
          before: a === undefined ? null : a,
          after: b === undefined ? null : b,
          text: `${path}: ${formatValue(a)} → ${formatValue(b)}`,
        });
      }
    }
  }

  function formatValue(value) {
    if (value === undefined || value === null || value === '') return 'ninguno';
    if (typeof value === 'object') return canonicalize(value);
    return String(value);
  }

  function diffRuns(store, idA, idB) {
    const left = byId(store, idA);
    const right = byId(store, idB);
    if (!left || !right) {
      return { ok: false, missing: true, lines: [], text: 'Falta uno de los dos registros.' };
    }
    const lines = [];
    if (left.tool !== right.tool) {
      lines.push({
        field: 'tool',
        before: left.tool,
        after: right.tool,
        text: `herramienta: ${historyToolLabel(left.tool)} → ${historyToolLabel(right.tool)}`,
      });
    }
    if (left.project !== right.project) {
      lines.push({ field: 'project', before: left.project, after: right.project, text: `proyecto: ${left.project} → ${right.project}` });
    }
    if (left.model !== right.model) {
      lines.push({ field: 'model', before: left.model, after: right.model, text: `modelo: ${left.model} → ${right.model}` });
    }
    if (left.seed !== right.seed) {
      lines.push({ field: 'seed', before: left.seed, after: right.seed, text: `semilla: ${formatValue(left.seed)} → ${formatValue(right.seed)}` });
    }
    if (left.inputFingerprint !== right.inputFingerprint) {
      lines.push({ field: 'inputFingerprint', before: left.inputFingerprint, after: right.inputFingerprint, text: 'La huella de entrada cambió.' });
    }
    if (left.outputFingerprint !== right.outputFingerprint) {
      lines.push({ field: 'outputFingerprint', before: left.outputFingerprint, after: right.outputFingerprint, text: 'La huella de salida cambió.' });
    }
    const parameterStart = lines.length;
    diffValues(parametersForDiff(left), parametersForDiff(right), 'parámetro', lines);
    const parameterChanged = lines.length > parameterStart || left.seed !== right.seed || left.model !== right.model;
    if (left.inputFingerprint !== right.inputFingerprint && !parameterChanged) {
      lines.push({
        field: 'unexplained-input',
        before: left.inputFingerprint,
        after: right.inputFingerprint,
        text: left.tool === 'fold-studio' && right.tool === 'fold-studio'
          ? 'La secuencia o las coordenadas de entrada cambiaron.'
          : left.tool === 'systems-foundry' && right.tool === 'systems-foundry'
            ? 'El programa o la política de ejecución cambiaron.'
            : left.tool === 'cellforge' && right.tool === 'cellforge'
              ? 'El contenido del modelo o las observaciones cambiaron.'
              : left.tool !== right.tool
                ? 'Las huellas de entrada no se pueden interpretar como un cambio de la misma herramienta.'
                : 'El contenido de entrada cambió.',
      });
    }
    diffValues(left.metrics, right.metrics, 'métrica', lines);
    return {
      ok: true,
      missing: false,
      sameTool: left.tool === right.tool,
      sameModel: left.tool === right.tool && left.model === right.model,
      lines,
      text: lines.map((line) => line.text).join('\n'),
    };
  }

  function sameModel(a, b) {
    return a && b && a.tool === b.tool && a.model === b.model && a.project === b.project;
  }

  function deterministicEvidence(store, id) {
    const record = byId(store, id);
    if (!record) return [];
    const rows = [];
    for (const other of store.records || []) {
      if (other.id === record.id || !sameModel(record, other)) continue;
      if (record.inputFingerprint === other.inputFingerprint && record.outputFingerprint !== other.outputFingerprint) {
        rows.push({
          kind: 'deterministic',
          relation: 'contradicts',
          from: other.id,
          to: record.id,
          basis: 'identical-inputs-different-output',
          text: 'Misma huella de entrada y distinta huella de salida en el mismo modelo.',
        });
      } else if (record.inputFingerprint === other.inputFingerprint && record.outputFingerprint === other.outputFingerprint) {
        rows.push({
          kind: 'deterministic',
          relation: 'supports',
          from: other.id,
          to: record.id,
          basis: 'identical-inputs-identical-output',
          text: 'Misma huella de entrada y misma huella de salida en el mismo modelo.',
        });
      } else if (record.inputFingerprint !== other.inputFingerprint) {
        const changed = [];
        diffValues(parametersForDiff(other), parametersForDiff(record), 'parámetro', changed);
        if (other.seed !== record.seed) {
          changed.push({ field: 'seed', text: `semilla: ${formatValue(other.seed)} → ${formatValue(record.seed)}` });
        }
        if (changed.length) {
          rows.push({
            kind: 'deterministic',
            relation: 'contextualizes',
            from: other.id,
            to: record.id,
            basis: 'changed-parameter',
            text: `Parámetro cambiado en el mismo modelo: ${changed.map((line) => line.text).join('; ')}`,
          });
        } else if (record.tool === 'cellforge' && other.tool === 'cellforge') {
          rows.push({
            kind: 'deterministic',
            relation: 'contextualizes',
            from: other.id,
            to: record.id,
            basis: 'changed-parameter',
            text: 'El contenido del modelo o las observaciones cambiaron.',
          });
        } else if (record.tool === 'fold-studio' && other.tool === 'fold-studio') {
          rows.push({
            kind: 'deterministic',
            relation: 'contextualizes',
            from: other.id,
            to: record.id,
            basis: 'changed-parameter',
            text: 'La secuencia o las coordenadas de entrada cambiaron.',
          });
        } else if (record.tool === 'systems-foundry' && other.tool === 'systems-foundry') {
          rows.push({
            kind: 'deterministic',
            relation: 'contextualizes',
            from: other.id,
            to: record.id,
            basis: 'changed-parameter',
            text: 'El programa o la política de ejecución cambiaron.',
          });
        }
      }
    }
    return rows;
  }

  function declareEvidence(store, input) {
    const next = cloneStore(store);
    const source = input || {};
    const relation = text(source.relation);
    if (!RELATIONS.includes(relation)) {
      throw new Error('La evidencia declarada debe ser supports, contradicts o contextualizes.');
    }
    const from = text(source.from);
    const to = text(source.to);
    if (!from || !to) throw new Error('La evidencia declarada necesita dos registros.');
    if (!byId(next, from) || !byId(next, to)) throw new Error('La evidencia declarada apunta a un registro ausente.');
    const declaredAt = text(source.declaredAt) || new Date().toISOString();
    const payload = {
      id: text(source.id) || newId({ from, to, relation, declaredAt }),
      from,
      to,
      relation,
      declaredAt,
      note: text(source.note).slice(0, 400),
    };
    const link = { ...payload, digest: sha256(canonicalize(payload)) };
    const exists = next.evidence.find((item) => item.from === from && item.to === to && item.relation === relation);
    if (exists) return { store: next, link: exists, duplicate: true };
    next.evidence.push(link);
    const capped = capRecords(next, [], [link.id]);
    return {
      store: capped,
      link,
      duplicate: false,
      evidenceDropped: capped.evidenceDropped || 0,
    };
  }

  function evidenceFor(store, id) {
    const declared = (store.evidence || []).filter((link) => link.from === id || link.to === id).map((link) => ({
      kind: 'declared',
      relation: link.relation,
      from: link.from,
      to: link.to,
      note: link.note,
      declaredAt: link.declaredAt,
      text: `Declarada por el usuario: ${link.relation}.`,
    }));
    return {
      declared,
      deterministic: deterministicEvidence(store, id),
    };
  }

  function graph(store, options) {
    const until = options && options.until ? String(options.until) : '';
    const records = (store.records || [])
      .filter((record) => !until || String(record.recordedAt) <= until)
      .slice()
      .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const ids = new Set(records.map((record) => record.id));
    const projects = [...new Set(records.map((record) => record.project))];
    const nodes = records.map((record, index) => ({
      id: record.id,
      project: record.project,
      tool: record.tool,
      recordedAt: record.recordedAt,
      index,
    }));
    const edges = [];
    for (const record of records) {
      for (const dep of record.dependencies || []) {
        if (dep.kind === 'diagnostics-record' && ids.has(dep.ref)) {
          edges.push({ from: dep.ref, to: record.id, kind: 'dependency' });
        }
        if (dep.kind === 'cellforge-reference') {
          const resolved = resolveCellforgeReference({ records }, dep, record.project);
          if (resolved.match === 'unique' && resolved.record && ids.has(resolved.record.id)) {
            edges.push({ from: resolved.record.id, to: record.id, kind: 'dependency' });
          }
        }
      }
    }
    for (const link of store.evidence || []) {
      if (ids.has(link.from) && ids.has(link.to)) {
        edges.push({ from: link.from, to: link.to, kind: link.relation });
      }
    }
    return { nodes, edges, projects };
  }

  function compareStable(leftDate, leftId, rightDate, rightId) {
    const byDate = String(leftDate || '').localeCompare(String(rightDate || ''));
    if (byDate) return byDate;
    return String(leftId || '').localeCompare(String(rightId || ''));
  }

  function diagnosticsFileName(record) {
    return text(record && record.parameters && record.parameters.fileName);
  }

  function isDiagnosticsRecord(record) {
    return !!(record && (record.model === 'bio-diagnostics' || record.tool === 'diagnostics'));
  }

  function sameHistoryGroup(left, right) {
    if (!left || !right) return false;
    if (left.tool !== right.tool || left.model !== right.model || left.project !== right.project) return false;
    if (isDiagnosticsRecord(left) || isDiagnosticsRecord(right)) {
      return diagnosticsFileName(left) === diagnosticsFileName(right);
    }
    return true;
  }

  function windowAround(items, selectedId, limit) {
    const list = Array.isArray(items) ? items : [];
    if (list.length <= limit) return { shown: list.slice(), omitted: 0 };
    const index = Math.max(0, list.findIndex((item) => item && item.id === selectedId));
    let start = Math.max(0, index - Math.floor((limit - 1) / 2));
    let end = start + limit;
    if (end > list.length) {
      end = list.length;
      start = Math.max(0, end - limit);
    }
    return { shown: list.slice(start, end), omitted: list.length - (end - start) };
  }

  function historyWarnings(record) {
    const warnings = [];
    if (text(record && record.project) === 'sin-proyecto') {
      warnings.push('El proyecto es «sin-proyecto»: pueden mezclarse trabajos no relacionados.');
    }
    if (isDiagnosticsRecord(record) && !diagnosticsFileName(record)) {
      warnings.push('El nombre de archivo de estos diagnósticos está vacío: pueden mezclarse archivos no relacionados.');
    }
    return warnings;
  }

  function fingerprintChange(before, after) {
    return {
      inputChanged: text(before && before.inputFingerprint) !== text(after && after.inputFingerprint),
      outputChanged: text(before && before.outputFingerprint) !== text(after && after.outputFingerprint),
    };
  }

  function copyRecord(record) {
    if (!record || typeof record !== 'object') return null;
    return { ...payloadOf(record), digest: text(record.digest) };
  }

  function historyToolLabel(tool) {
    if (tool === 'simulation-studio') return 'Simulation Studio';
    if (tool === 'diagnostics') return 'Diagnósticos';
    if (tool === 'cellforge') return 'CellForge';
    if (tool === 'fold-studio') return 'Fold Studio';
    if (tool === 'systems-foundry') return 'Systems Foundry';
    return tool || 'herramienta';
  }

  function formatHistoryDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value || '');
    return date.toLocaleString('es');
  }

  function shortenFingerprint(value) {
    const raw = text(value);
    if (!raw) return '';
    return raw.length > 12 ? `${raw.slice(0, 12)}…` : raw;
  }

  function historyRecordLabel(record) {
    if (!record) return 'registro ausente';
    const parts = [historyToolLabel(record.tool)];
    const fileName = isDiagnosticsRecord(record) ? diagnosticsFileName(record) : '';
    if (fileName) parts.push(fileName);
    const date = formatHistoryDate(record.recordedAt);
    if (date) parts.push(date);
    return parts.join(' · ');
  }

  function omittedText(count, singular, plural) {
    if (!count) return '';
    if (count === 1) return `Se omitió 1 ${singular} para mantener la vista legible.`;
    return `Se omitieron ${count} ${plural} para mantener la vista legible.`;
  }

  function comparisonLabel(basis) {
    if (basis === 'identical-inputs-identical-output') return 'misma salida';
    if (basis === 'identical-inputs-different-output') return 'distinta salida';
    if (basis === 'changed-parameter') return 'parámetro cambiado';
    return 'comparación automática';
  }

  function identicalInputComparison(row) {
    return row && (row.basis === 'identical-inputs-identical-output' || row.basis === 'identical-inputs-different-output');
  }

  function timeDistance(left, right) {
    const a = Date.parse(left);
    const b = Date.parse(right);
    if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
    return Math.abs(a - b);
  }

  function historySummaryLines(history) {
    if (!history || history.missing) {
      return [
        'No hay un registro seleccionado.',
        'Esta historia solo incluye registros que siguen guardados. El tope o la cuota pueden haber retirado otros.',
        'Esta es la historia de resultados guardados, no de revisiones de diseño ni del historial del editor.',
      ];
    }
    const record = history.record;
    const lines = [
      `${historyRecordLabel(record)}. Proyecto ${record.project}.`,
      'Esta historia solo incluye registros que siguen guardados. El tope o la cuota pueden haber retirado otros.',
      'Esta es la historia de resultados guardados, no de revisiones de diseño ni del historial del editor.',
    ];
    const diagnostics = history.provenance.diagnostics;
    const dependents = history.provenance.dependents;
    const external = history.provenance.external;
    const storedSources = history.provenance.storedSources || [];
    const ambiguous = history.provenance.ambiguous || [];
    if (!diagnostics.length && !dependents.total && !external.length && !storedSources.length && !ambiguous.length) {
      if (record.tool === 'cellforge') {
        lines.push('Procedencia: esta ejecución CellForge no declara una fuente guardada.');
      } else if (record.tool === 'fold-studio') {
        lines.push('Procedencia: este trabajo de Fold Studio no declara una fuente guardada.');
      } else if (record.tool === 'systems-foundry') {
        lines.push('Procedencia: esta ejecución de Systems Foundry no declara una fuente guardada.');
      } else {
        lines.push('Procedencia: este registro no declara diagnósticos guardados ni una dependencia externa.');
      }
    } else {
      if (diagnostics.length) {
        lines.push(`Procedencia: depende de ${diagnostics.length} ${diagnostics.length === 1 ? 'registro' : 'registros'} de diagnósticos.`);
      }
      if (storedSources.length) {
        lines.push(`Procedencia: depende de ${storedSources.length} ${storedSources.length === 1 ? 'registro CellForge guardado' : 'registros CellForge guardados'}.`);
      }
      if (dependents.total) {
        lines.push(`Procedencia: ${dependents.total} ${dependents.total === 1 ? 'simulación guardada depende' : 'simulaciones guardadas dependen'} de este registro.`);
        const omittedDependents = omittedText(dependents.omitted, 'simulación dependiente', 'simulaciones dependientes');
        if (omittedDependents) lines.push(omittedDependents);
      }
      if (ambiguous.length) {
        lines.push('Procedencia: la coincidencia con un registro CellForge es ambigua. No se elige uno.');
      }
      if (external.length) {
        lines.push('Procedencia: hay una dependencia externa CellForge. No está entre los registros guardados.');
      }
    }
    const runCount = history.runs.total;
    if (runCount <= 1) {
      lines.push('No hay otras ejecuciones guardadas del mismo proyecto, herramienta y modelo.');
    } else {
      lines.push(`Hay ${runCount} ejecuciones guardadas del mismo proyecto, herramienta y modelo, en orden de fecha. Se muestran ${history.runs.shown.length}.`);
      const omittedRuns = omittedText(history.runs.omitted, 'ejecución', 'ejecuciones');
      if (omittedRuns) lines.push(omittedRuns);
      const changed = history.runs.steps.filter((step) => (
        step.inputChanged || step.outputChanged || (step.diff && step.diff.lines && step.diff.lines.length)
      ));
      if (!changed.length) {
        lines.push('Ningún par consecutivo mostrado cambió parámetros, semilla, métricas o huellas.');
      } else if (changed.length === 1) {
        lines.push('1 par consecutivo mostrado cambió parámetros, semilla, métricas o huellas.');
      } else {
        lines.push(`${changed.length} pares consecutivos mostrados cambiaron parámetros, semilla, métricas o huellas.`);
      }
    }
    if (history.evidence.declared.total) {
      lines.push(`Evidencia declarada por el usuario: ${history.evidence.declared.total} ${history.evidence.declared.total === 1 ? 'enlace' : 'enlaces'}, ordenados por fecha de declaración.`);
      const omittedDeclared = omittedText(history.evidence.declared.omitted, 'enlace de evidencia declarada', 'enlaces de evidencia declarada');
      if (omittedDeclared) lines.push(omittedDeclared);
    } else {
      lines.push('No hay evidencia declarada por el usuario sobre este resultado.');
    }
    if (history.evidence.automatic.total) {
      lines.push(`Comparaciones automáticas deterministas: ${history.evidence.automatic.total}. No son apoyo científico ni evidencia declarada.`);
      const omittedComparisons = omittedText(history.evidence.automatic.omitted, 'comparación automática', 'comparaciones automáticas');
      if (omittedComparisons) lines.push(omittedComparisons);
    } else {
      lines.push('No hay una comparación automática determinista con otro registro del mismo grupo.');
    }
    if (history.integrity.ok) {
      lines.push('Integridad: el digest coincide con el contenido y no faltan referencias.');
    } else {
      lines.push(`Integridad: ${history.integrity.issues.map((item) => item.message).join(' ')}`);
    }
    return lines;
  }

  function resultHistory(store, id) {
    const snapshot = store && typeof store === 'object' ? store : emptyStore();
    const records = Array.isArray(snapshot.records) ? snapshot.records : [];
    const evidenceLinks = Array.isArray(snapshot.evidence) ? snapshot.evidence : [];
    const record = records.find((item) => item && item.id === id) || null;
    if (!record) {
      const missing = {
        missing: true,
        readOnly: true,
        record: null,
        warnings: [],
        provenance: {
          diagnostics: [],
          dependents: { total: 0, shown: [], omitted: 0 },
          external: [],
          storedSources: [],
          ambiguous: [],
        },
        runs: { total: 0, shown: [], omitted: 0, steps: [] },
        evidence: {
          declared: { total: 0, shown: [], omitted: 0 },
          automatic: { total: 0, shown: [], omitted: 0 },
        },
        integrity: verifyRecord(null, snapshot),
        limits: {
          runs: HISTORY_RUN_LIMIT,
          comparisons: HISTORY_COMPARISON_LIMIT,
          declared: HISTORY_DECLARED_LIMIT,
          dependents: HISTORY_DEPENDENT_LIMIT,
        },
      };
      missing.summaryLines = historySummaryLines(missing);
      missing.summary = missing.summaryLines.join(' ');
      return missing;
    }

    const provenanceInfo = provenance({ records, evidence: evidenceLinks }, record.id);
    const diagnostics = (provenanceInfo.dependencies || [])
      .filter((dep) => dep.kind === 'diagnostics-record')
      .map((dep) => ({
        kind: dep.kind,
        ref: dep.ref,
        label: historyRecordLabel(dep.record) || dep.label,
        fingerprint: dep.fingerprint,
        present: !!dep.present,
        recordedAt: dep.record ? dep.record.recordedAt : '',
        fileName: dep.record ? diagnosticsFileName(dep.record) : '',
        tool: dep.record ? dep.record.tool : 'diagnostics',
        stored: true,
      }))
      .sort((a, b) => compareStable(a.recordedAt, a.ref, b.recordedAt, b.ref));
    const storedSources = (provenanceInfo.dependencies || [])
      .filter((dep) => dep.kind === 'cellforge-reference' && dep.match === 'unique' && dep.record)
      .map((dep) => ({
        kind: dep.kind,
        ref: dep.record.id,
        label: historyRecordLabel(dep.record),
        fingerprint: dep.fingerprint,
        fingerprintShort: shortenFingerprint(dep.fingerprint),
        present: true,
        stored: true,
        external: false,
        recordedAt: dep.record.recordedAt,
        tool: dep.record.tool,
        model: dep.record.model,
      }))
      .sort((a, b) => compareStable(a.recordedAt, a.ref, b.recordedAt, b.ref));
    const ambiguous = (provenanceInfo.dependencies || [])
      .filter((dep) => dep.kind === 'cellforge-reference' && dep.match === 'ambiguous')
      .map((dep) => ({
        kind: dep.kind,
        ref: dep.ref,
        label: 'CellForge',
        fingerprint: dep.fingerprint,
        fingerprintShort: shortenFingerprint(dep.fingerprint),
        present: true,
        stored: false,
        external: true,
        ambiguous: true,
        recordedAt: '',
      }));
    const external = (provenanceInfo.dependencies || [])
      .filter((dep) => dep.kind !== 'diagnostics-record' && !(dep.kind === 'cellforge-reference' && (dep.match === 'unique' || dep.match === 'ambiguous')))
      .map((dep) => ({
        kind: dep.kind,
        ref: dep.ref,
        label: dep.kind === 'cellforge-reference' ? 'CellForge' : (dep.label || dep.kind),
        fingerprint: dep.fingerprint,
        fingerprintShort: shortenFingerprint(dep.fingerprint),
        present: true,
        external: true,
        stored: false,
        recordedAt: '',
        missingStored: dep.kind === 'cellforge-reference',
      }));
    const dependentsAll = (provenanceInfo.dependents || [])
      .slice()
      .sort((a, b) => compareStable(a.recordedAt, a.id, b.recordedAt, b.id))
      .map((item) => ({
        id: item.id,
        tool: item.tool,
        recordedAt: item.recordedAt,
        project: item.project,
        model: item.model,
        fileName: isDiagnosticsRecord(item) ? diagnosticsFileName(item) : '',
        label: historyRecordLabel(item),
      }));
    const dependentsShown = dependentsAll.slice(0, HISTORY_DEPENDENT_LIMIT);
    const dependents = {
      total: dependentsAll.length,
      shown: dependentsShown,
      omitted: Math.max(0, dependentsAll.length - dependentsShown.length),
    };

    const grouped = records
      .filter((item) => item && sameHistoryGroup(record, item))
      .slice()
      .sort((a, b) => compareStable(a.recordedAt, a.id, b.recordedAt, b.id));
    const runWindow = windowAround(grouped, record.id, HISTORY_RUN_LIMIT);
    const steps = [];
    for (let i = 1; i < runWindow.shown.length; i++) {
      const before = runWindow.shown[i - 1];
      const after = runWindow.shown[i];
      const beforeIndex = grouped.findIndex((item) => item.id === before.id);
      const afterIndex = grouped.findIndex((item) => item.id === after.id);
      if (afterIndex !== beforeIndex + 1) continue;
      const diff = diffRuns({ records, evidence: evidenceLinks }, before.id, after.id);
      const prints = fingerprintChange(before, after);
      steps.push({
        from: before.id,
        to: after.id,
        fromRecordedAt: before.recordedAt,
        toRecordedAt: after.recordedAt,
        diff,
        inputChanged: prints.inputChanged,
        outputChanged: prints.outputChanged,
      });
    }

    const declared = evidenceLinks
      .filter((link) => link && (link.from === record.id || link.to === record.id))
      .slice()
      .sort((a, b) => compareStable(a.declaredAt, a.id, b.declaredAt, b.id))
      .map((link) => {
        const otherId = link.from === record.id ? link.to : link.from;
        const other = records.find((item) => item && item.id === otherId) || null;
        return {
          kind: 'declared',
          id: link.id,
          relation: link.relation,
          from: link.from,
          to: link.to,
          note: link.note,
          declaredAt: link.declaredAt,
          otherLabel: historyRecordLabel(other),
          text: `Declarada por el usuario: ${link.relation}.`,
        };
      });
    const declaredShown = declared.slice(0, HISTORY_DECLARED_LIMIT);

    const automatic = deterministicEvidence({ records, evidence: evidenceLinks }, record.id)
      .filter((row) => {
        const other = records.find((item) => item && item.id === row.from);
        return other && sameHistoryGroup(record, other);
      })
      .slice()
      .sort((a, b) => {
        const left = records.find((item) => item && item.id === a.from) || {};
        const right = records.find((item) => item && item.id === b.from) || {};
        const identical = Number(identicalInputComparison(b)) - Number(identicalInputComparison(a));
        if (identical) return identical;
        const byDistance = timeDistance(left.recordedAt, record.recordedAt) - timeDistance(right.recordedAt, record.recordedAt);
        if (byDistance) return byDistance;
        return compareStable(left.recordedAt, a.from, right.recordedAt, b.from);
      })
      .map((row) => {
        const other = records.find((item) => item && item.id === row.from) || null;
        return {
          ...row,
          scientificSupport: false,
          comparisonLabel: comparisonLabel(row.basis),
          otherLabel: historyRecordLabel(other),
          text: `${row.text} Comparación automática; no es apoyo científico.`,
        };
      });
    const automaticShown = automatic.slice(0, HISTORY_COMPARISON_LIMIT);

    const history = {
      missing: false,
      readOnly: true,
      record: copyRecord(record),
      warnings: historyWarnings(record),
      provenance: { diagnostics, dependents, external, storedSources, ambiguous },
      runs: {
        total: grouped.length,
        shown: runWindow.shown.map((item) => ({
          id: item.id,
          tool: item.tool,
          project: item.project,
          model: item.model,
          recordedAt: item.recordedAt,
          seed: item.seed,
          selected: item.id === record.id,
          fileName: isDiagnosticsRecord(item) ? diagnosticsFileName(item) : '',
        })),
        omitted: runWindow.omitted,
        steps,
      },
      evidence: {
        declared: {
          total: declared.length,
          shown: declaredShown,
          omitted: Math.max(0, declared.length - declaredShown.length),
        },
        automatic: {
          total: automatic.length,
          shown: automaticShown,
          omitted: Math.max(0, automatic.length - automaticShown.length),
        },
      },
      integrity: provenanceInfo.integrity,
      limits: {
        runs: HISTORY_RUN_LIMIT,
        comparisons: HISTORY_COMPARISON_LIMIT,
        declared: HISTORY_DECLARED_LIMIT,
        dependents: HISTORY_DEPENDENT_LIMIT,
      },
    };
    history.summaryLines = historySummaryLines(history);
    history.summary = history.summaryLines.join(' ');
    return history;
  }

  function parseStore(raw) {
    if (raw == null || raw === '') return { store: emptyStore(), corrupt: false, empty: true };
    let parsed;
    try {
      parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (_) {
      return { store: emptyStore(), corrupt: true, empty: true };
    }
    if (!parsed || typeof parsed !== 'object' || parsed.schema !== SCHEMA) {
      return { store: emptyStore(), corrupt: true, empty: true };
    }
    if (parsed.schemaVersion !== VERSION) {
      return { store: emptyStore(), corrupt: true, empty: true, unsupportedVersion: parsed.schemaVersion };
    }
    if (!Array.isArray(parsed.records) || !Array.isArray(parsed.evidence)) {
      return { store: emptyStore(), corrupt: true, empty: true };
    }
    if (parsed.records.some((record) => !isObject(record)) || parsed.evidence.some((link) => !isObject(link))) {
      return { store: emptyStore(), corrupt: true, empty: true };
    }
    return { store: cloneStore(parsed), corrupt: false, empty: parsed.records.length === 0 };
  }

  function load(storage) {
    if (!storage || typeof storage.getItem !== 'function') {
      return { store: emptyStore(), corrupt: false, empty: true, error: 'storage-unavailable' };
    }
    try {
      return parseStore(storage.getItem(STORAGE_KEY));
    } catch (error) {
      return { store: emptyStore(), corrupt: true, empty: true, error: error && error.message };
    }
  }

  function isQuotaError(error) {
    const name = error && error.name;
    const message = String(error && error.message || error || '');
    return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(message);
  }

  function discardText(count) {
    if (!count) return '';
    if (count === 1) return 'Se descartó 1 registro anterior para hacer sitio.';
    return `Se descartaron ${count} registros anteriores para hacer sitio.`;
  }

  function evidenceDiscardText(count) {
    if (!count) return '';
    if (count === 1) return 'Se descartó 1 enlace de evidencia anterior para hacer sitio.';
    return `Se descartaron ${count} enlaces de evidencia anteriores para hacer sitio.`;
  }

  function joinNotice(parts) {
    const seen = new Set();
    const out = [];
    for (const part of parts || []) {
      const value = String(part || '').trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      out.push(value);
    }
    return out.join(' ');
  }

  function buildNotice({ backedUp, dropped, error, includeDiscard }) {
    return joinNotice([
      backedUp ? 'La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.' : '',
      includeDiscard ? discardText(dropped) : '',
      error || '',
    ]);
  }

  function emptyNoticeState() {
    return { dropped: 0, evidenceDropped: 0, messages: [] };
  }

  function parseNoticeState(raw) {
    if (!raw) return emptyNoticeState();
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const dropped = Number(parsed.dropped);
        const evidenceDropped = Number(parsed.evidenceDropped);
        return {
          dropped: Number.isFinite(dropped) && dropped > 0 ? Math.floor(dropped) : 0,
          evidenceDropped: Number.isFinite(evidenceDropped) && evidenceDropped > 0 ? Math.floor(evidenceDropped) : 0,
          messages: Array.isArray(parsed.messages)
            ? parsed.messages.map((item) => String(item || '').trim()).filter(Boolean)
            : [],
        };
      }
    } catch (_) { /* legacy plain-text notice */ }
    return { dropped: 0, messages: [String(raw)] };
  }

  function formatNoticeState(state) {
    const textValue = joinNotice([
      discardText(state && state.dropped),
      evidenceDiscardText(state && state.evidenceDropped),
      ...((state && state.messages) || []),
    ]);
    return textValue.length > NOTICE_LIMIT ? textValue.slice(0, NOTICE_LIMIT) : textValue;
  }

  function readNoticeState(storage) {
    if (!storage || typeof storage.getItem !== 'function') return emptyNoticeState();
    try { return parseNoticeState(storage.getItem(NOTICE_KEY)); } catch (_) { return emptyNoticeState(); }
  }

  function writeNoticeState(storage, state) {
    if (!storage || typeof storage.setItem !== 'function') return formatNoticeState(state);
    const next = {
      dropped: state.dropped || 0,
      evidenceDropped: state.evidenceDropped || 0,
      messages: (state.messages || []).slice(-NOTICE_MESSAGE_CAP),
    };
    try { storage.setItem(NOTICE_KEY, JSON.stringify(next)); } catch (_) { /* notice is best-effort */ }
    return formatNoticeState(next);
  }

  function accumulateNotice(storage, update) {
    const state = readNoticeState(storage);
    const dropped = Number(update && update.dropped);
    if (Number.isFinite(dropped) && dropped > 0) state.dropped += Math.floor(dropped);
    const evidenceDropped = Number(update && update.evidenceDropped);
    if (Number.isFinite(evidenceDropped) && evidenceDropped > 0) {
      state.evidenceDropped = (state.evidenceDropped || 0) + Math.floor(evidenceDropped);
    }
    for (const message of (update && update.messages) || []) {
      const value = String(message || '').trim();
      if (!value || state.messages.includes(value)) continue;
      state.messages.push(value);
    }
    if (!state.dropped && !state.evidenceDropped && !state.messages.length) return '';
    return writeNoticeState(storage, state);
  }

  function rememberNotice(storage, message) {
    return accumulateNotice(storage, { messages: message ? [message] : [] });
  }

  function readNotice(storage) {
    return formatNoticeState(readNoticeState(storage));
  }

  function clearNotice(storage) {
    if (!storage) return;
    try {
      if (typeof storage.removeItem === 'function') storage.removeItem(NOTICE_KEY);
      else if (typeof storage.setItem === 'function') storage.setItem(NOTICE_KEY, '');
    } catch (_) { /* notice is best-effort */ }
  }

  function persistableStore(store) {
    return cloneStore(store);
  }

  function backupCorrupt(storage, raw) {
    let existing = null;
    try { existing = storage.getItem(BACKUP_KEY); } catch (error) {
      return { ok: false, error: 'No se pudo leer la copia de la memoria corrupta. No se sobrescribió.' };
    }
    if (existing != null && existing !== '' && existing !== raw) {
      return { ok: false, error: 'Ya existe una copia de seguridad distinta de la memoria corrupta. No se sobrescribió.' };
    }
    try {
      storage.setItem(BACKUP_KEY, String(raw));
      return { ok: true };
    } catch (_) {
      return { ok: false, error: 'No se pudo guardar la copia de la memoria corrupta. No se sobrescribió.' };
    }
  }

  function prepareWrite(storage) {
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'storage-unavailable', store: emptyStore() };
    }
    let raw;
    try { raw = storage.getItem(STORAGE_KEY); } catch (error) {
      return { ok: false, error: error && error.message, store: emptyStore() };
    }
    if (raw == null || raw === '') return { ok: true, store: emptyStore(), raw, corrupt: false };
    const loaded = parseStore(raw);
    if (loaded.unsupportedVersion != null) {
      return {
        ok: false,
        error: 'La memoria local usa una versión de esquema no admitida. No se sobrescribió.',
        store: emptyStore(),
        unsupportedVersion: loaded.unsupportedVersion,
      };
    }
    if (loaded.corrupt) {
      const backup = backupCorrupt(storage, raw);
      if (!backup.ok) return { ...backup, store: emptyStore(), corrupt: true };
      return {
        ok: true,
        store: emptyStore(),
        raw,
        corrupt: true,
        backedUp: true,
        notice: 'La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.',
      };
    }
    return { ok: true, store: loaded.store, raw, corrupt: false };
  }

  function protectedPresent(store, protect) {
    const records = new Set((store.records || []).map((record) => record.id));
    const evidence = new Set((store.evidence || []).map((link) => link.id));
    for (const id of protect.recordIds) if (!records.has(id)) return false;
    for (const id of protect.evidenceIds) if (!evidence.has(id)) return false;
    return true;
  }

  function save(storage, store, options) {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'No se pudo guardar la memoria local.', dropped: 0 };
    }
    const protect = {
      recordIds: asIdSet(options && options.protectRecordIds),
      evidenceIds: asIdSet(options && options.protectEvidenceIds),
    };
    let next = capRecords(store, protect.recordIds, protect.evidenceIds);
    if (next.capFailed || !protectedPresent(next, protect)) {
      return { ok: false, error: 'No se pudo guardar: el elemento protegido no cabe en el límite de la memoria.', dropped: 0, evidenceDropped: 0 };
    }
    let dropped = next.dropped || 0;
    let evidenceDropped = next.evidenceDropped || 0;
    const attempt = (payload) => {
      storage.setItem(STORAGE_KEY, JSON.stringify(persistableStore(payload)));
    };
    try {
      attempt(next);
      return { ok: true, store: next, dropped, evidenceDropped };
    } catch (error) {
      if (!isQuotaError(error)) {
        return { ok: false, error: error && error.message, store: next, dropped: 0, evidenceDropped: 0 };
      }
      while (true) {
        const candidates = next.records
          .filter((record) => !protect.recordIds.has(record.id))
          .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
        if (!candidates.length) {
          return {
            ok: false,
            error: 'No se pudo guardar: no cabe ni siquiera conservando el elemento protegido. La memoria anterior se dejó intacta.',
            dropped: 0,
            evidenceDropped: 0,
            quota: true,
          };
        }
        next = cloneStore(next);
        const evictedId = candidates[0].id;
        next.records = next.records.filter((record) => record.id !== evictedId);
        dropped += 1;
        next = pruneEvicted(next, [evictedId]);
        evidenceDropped += next.prunedEvidence || 0;
        if (!next.records.length) {
          return {
            ok: false,
            error: 'No se pudo guardar: no cabe ni siquiera conservando el elemento protegido. La memoria anterior se dejó intacta.',
            dropped: 0,
            evidenceDropped: 0,
            quota: true,
          };
        }
        try {
          attempt(next);
          return { ok: true, store: next, dropped, evidenceDropped, quota: true };
        } catch (retryError) {
          if (!isQuotaError(retryError)) {
            return { ok: false, error: retryError && retryError.message, store: next, dropped: 0, evidenceDropped: 0, quota: true };
          }
        }
      }
    }
  }

  function persistRecord(storage, mutator, locate) {
    try {
      const prepared = prepareWrite(storage);
      if (!prepared.ok) {
        const notice = accumulateNotice(storage, { messages: [prepared.error] });
        return {
          store: prepared.store || emptyStore(),
          record: null,
          link: null,
          duplicate: false,
          saved: false,
          dropped: 0,
          evidenceDropped: 0,
          corrupt: !!prepared.corrupt,
          unsupportedVersion: prepared.unsupportedVersion,
          error: prepared.error,
          notice,
        };
      }
      const result = mutator(prepared.store);
      const located = locate(prepared.store, result);
      if (result.duplicate) {
        if (!located) {
          return { ...result, saved: false, dropped: 0, evidenceDropped: 0, error: 'El elemento duplicado no está en la memoria guardada.' };
        }
        const notice = prepared.backedUp
          ? accumulateNotice(storage, { messages: ['La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.'] })
          : readNotice(storage);
        return {
          ...result,
          record: result.record || located,
          link: result.link || (located && located.from ? located : result.link),
          saved: true,
          dropped: 0,
          evidenceDropped: 0,
          corrupt: !!prepared.corrupt,
          backedUp: !!prepared.backedUp,
          error: null,
          store: prepared.store,
          notice,
        };
      }
      const protect = {
        protectRecordIds: [],
        protectEvidenceIds: [],
      };
      if (result.record && result.record.id) protect.protectRecordIds.push(result.record.id);
      if (result.link) {
        protect.protectEvidenceIds.push(result.link.id);
        protect.protectRecordIds.push(result.link.from, result.link.to);
      }
      const saved = save(storage, result.store, protect);
      if (!saved.ok) {
        const notice = accumulateNotice(storage, {
          messages: [
            prepared.backedUp ? 'La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.' : '',
            saved.error,
          ],
        });
        return {
          ...result,
          saved: false,
          dropped: 0,
          evidenceDropped: 0,
          quota: !!saved.quota,
          corrupt: !!prepared.corrupt,
          backedUp: !!prepared.backedUp,
          error: saved.error,
          store: prepared.store,
          notice,
        };
      }
      const stored = locate(saved.store, result);
      if (!stored) {
        const notice = accumulateNotice(storage, {
          messages: [
            prepared.backedUp ? 'La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.' : '',
            'El elemento no quedó en la memoria guardada.',
          ],
        });
        return {
          ...result,
          saved: false,
          dropped: 0,
          evidenceDropped: 0,
          error: 'El elemento no quedó en la memoria guardada.',
          store: saved.store,
          notice,
        };
      }
      const dropped = (result.dropped || 0) + (saved.dropped || 0);
      const evidenceDropped = (result.evidenceDropped || 0) + (saved.evidenceDropped || 0);
      const notice = accumulateNotice(storage, {
        dropped,
        evidenceDropped,
        messages: prepared.backedUp
          ? ['La memoria local estaba corrupta. Se guardó una copia de seguridad y se empezó una memoria nueva.']
          : [],
      });
      return {
        ...result,
        record: result.record ? stored : result.record,
        link: result.link ? stored : result.link,
        saved: true,
        quota: !!saved.quota,
        dropped,
        evidenceDropped,
        corrupt: !!prepared.corrupt,
        backedUp: !!prepared.backedUp,
        error: null,
        store: saved.store,
        notice,
      };
    } catch (error) {
      return {
        store: emptyStore(),
        record: null,
        link: null,
        duplicate: false,
        saved: false,
        dropped: 0,
        evidenceDropped: 0,
        error: error && error.message,
      };
    }
  }

  function persistSimulation(storage, input) {
    return persistRecord(storage, (store) => recordSimulation(store, input), (store, result) => (
      result.record && byId(store, result.record.id)
    ));
  }

  function persistDiagnostics(storage, input) {
    return persistRecord(storage, (store) => recordDiagnostics(store, input), (store, result) => (
      result.record && byId(store, result.record.id)
    ));
  }

  function persistCellForge(storage, input) {
    return persistRecord(storage, (store) => recordCellForge(store, input), (store, result) => (
      result.record && byId(store, result.record.id)
    ));
  }

  function persistFoldStudio(storage, input) {
    return persistRecord(storage, (store) => recordFoldStudio(store, input), (store, result) => (
      result.record && byId(store, result.record.id)
    ));
  }

  function persistSystemsFoundry(storage, input) {
    return persistRecord(storage, (store) => recordSystemsFoundry(store, input), (store, result) => (
      result.record && byId(store, result.record.id)
    ));
  }

  function persistEvidence(storage, input) {
    return persistRecord(storage, (store) => declareEvidence(store, input), (store, result) => (
      result.link && (store.evidence || []).find((link) => link.id === result.link.id)
    ));
  }

  function derivesFromEditor(snapshot) {
    return !!(snapshot && snapshot.derivedFromEditor && String(snapshot.editorSourceText || '').length);
  }

  function visibleRecordLabel(count) {
    const n = Number(count) || 0;
    if (n === 1) return '1 registro visible';
    return `${n} registros visibles`;
  }

  function historyTimes(records) {
    return (Array.isArray(records) ? records : [])
      .map((record) => text(record && record.recordedAt))
      .filter(Boolean)
      .slice()
      .sort();
  }

  function resolveHistoryUntil(records, previous) {
    const times = historyTimes(records);
    const last = times.length ? times[times.length - 1] : '';
    const state = previous && typeof previous === 'object' ? previous : {};
    const followEnd = state.followEnd !== false;
    const previousUntil = text(state.until);
    if (!times.length) {
      return {
        until: '',
        followEnd: true,
        index: 0,
        max: 0,
        warning: '',
        times,
      };
    }
    if (followEnd || !previousUntil) {
      return {
        until: last,
        followEnd: true,
        index: times.length - 1,
        max: times.length - 1,
        warning: '',
        times,
      };
    }
    const exact = times.indexOf(previousUntil);
    if (exact >= 0) {
      return {
        until: previousUntil,
        followEnd: exact === times.length - 1,
        index: exact,
        max: times.length - 1,
        warning: '',
        times,
      };
    }
    let index = 0;
    for (let i = 0; i < times.length; i++) {
      if (times[i] <= previousUntil) index = i;
    }
    return {
      until: times[index],
      followEnd: false,
      index,
      max: times.length - 1,
      warning: 'El momento elegido en «Historia hasta» ya no está entre los registros guardados. Se conservó el momento anterior más cercano que sigue visible.',
      times,
    };
  }

  function currentCheckToken(current) {
    const source = current && typeof current === 'object' ? current : {};
    return fingerprint({
      project: text(source.project) || 'sin-proyecto',
      tools: plain(source.tools) || {},
    });
  }

  function toolSlot(current, tool) {
    const tools = current && current.tools && typeof current.tools === 'object' ? current.tools : {};
    const slot = tools[tool];
    return slot && typeof slot === 'object' ? slot : null;
  }

  function parameterChanges(before, after) {
    const lines = [];
    diffValues(before, after, 'parámetro', lines);
    return lines;
  }

  function ownCheck(record, current) {
    const tool = text(record && record.tool);
    const slot = toolSlot(current, tool);
    if (!slot || slot.available !== true) {
      return {
        status: 'unchecked',
        reason: (slot && text(slot.reason)) || `No se pudo reconstruir la entrada actual de ${historyToolLabel(tool)}.`,
        changes: [],
        currentFingerprint: '',
      };
    }
    try {
      if (tool === 'simulation-studio') {
        const built = simulationInput({
          project: record.project,
          source: slot.source,
          model: slot.model,
          config: slot.config,
          cellforgeReference: slot.cellforgeReference || null,
        });
        const changes = parameterChanges(record.parameters, built.parameters);
        if (text(record.model) !== text(built.model)) {
          changes.unshift({
            field: 'modelo',
            text: `modelo: ${formatValue(record.model)} → ${formatValue(built.model)}`,
          });
        }
        if (record.seed !== built.seed && seedOf(built.seed) !== record.seed) {
          changes.push({
            field: 'seed',
            text: `semilla: ${formatValue(record.seed)} → ${formatValue(seedOf(built.seed))}`,
          });
        }
        const storedRef = (record.dependencies || []).find((dep) => dep.kind === 'cellforge-reference');
        const currentRef = slot.cellforgeReference && (slot.cellforgeReference.fingerprint || slot.cellforgeReference.model);
        if (text(storedRef && storedRef.fingerprint) !== text(slot.cellforgeReference && slot.cellforgeReference.fingerprint)) {
          changes.push({
            field: 'cellforge-reference',
            text: `referencia CellForge: ${formatValue(storedRef && storedRef.fingerprint)} → ${formatValue(slot.cellforgeReference && slot.cellforgeReference.fingerprint)}`,
          });
        } else if (!storedRef && currentRef) {
          changes.push({
            field: 'cellforge-reference',
            text: 'referencia CellForge: ninguna → presente',
          });
        }
        const match = built.inputFingerprint === record.inputFingerprint;
        return {
          status: match ? 'match' : 'changed',
          reason: match
            ? 'La huella de entrada de Simulation Studio coincide con el modelo y la configuración abiertos ahora.'
            : 'La huella de entrada de Simulation Studio no coincide con el modelo o la configuración abiertos ahora.',
          changes: match ? [] : changes,
          currentFingerprint: built.inputFingerprint,
        };
      }
      if (tool === 'diagnostics') {
        const sourceText = String(slot.sourceText ?? '');
        const built = diagnosticsInput({
          project: record.project,
          sourceText,
          fileName: slot.fileName,
          markers: [],
        });
        const changes = [];
        if (Number(record.parameters && record.parameters.sourceLength) !== sourceText.length) {
          changes.push({
            field: 'sourceLength',
            text: `longitud del texto: ${formatValue(record.parameters && record.parameters.sourceLength)} → ${formatValue(sourceText.length)}`,
          });
        }
        if (text(record.parameters && record.parameters.fileName) !== text(slot.fileName)) {
          changes.push({
            field: 'fileName',
            text: `archivo: ${formatValue(record.parameters && record.parameters.fileName)} → ${formatValue(slot.fileName)}`,
          });
        }
        const match = built.inputFingerprint === record.inputFingerprint;
        return {
          status: match ? 'match' : 'changed',
          reason: match
            ? 'La huella de entrada de diagnósticos coincide con el texto abierto ahora en el editor.'
            : 'La huella de entrada de diagnósticos no coincide con el texto abierto ahora en el editor.',
          changes: match ? [] : (changes.length ? changes : [{ field: 'sourceText', text: 'El texto del editor cambió.' }]),
          currentFingerprint: built.inputFingerprint,
        };
      }
      if (tool === 'cellforge') {
        const snapshot = slot.snapshot && typeof slot.snapshot === 'object' ? slot.snapshot : slot;
        if (!isObject(snapshot.model) || !isObject(snapshot.config)) {
          return {
            status: 'unchecked',
            reason: 'CellForge no expone ahora el modelo y la configuración necesarios para reconstruir la huella.',
            changes: [],
            currentFingerprint: '',
          };
        }
        const built = cellforgeInput({
          project: record.project,
          snapshot,
          fingerprint: slot.fingerprint,
        });
        const changes = parameterChanges(parametersForDiff(record), parametersForDiff({ ...record, parameters: built.parameters }));
        const match = built.inputFingerprint === record.inputFingerprint;
        if (!match && !changes.length) {
          changes.push({
            field: 'unexplained-input',
            text: 'El contenido del modelo o las observaciones cambiaron.',
          });
        }
        return {
          status: match ? 'match' : 'changed',
          reason: match
            ? 'La huella de entrada de CellForge coincide con el modelo, la configuración y las observaciones abiertos ahora.'
            : 'La huella de entrada de CellForge no coincide con el modelo, la configuración o las observaciones abiertos ahora.',
          changes: match ? [] : changes,
          currentFingerprint: built.inputFingerprint,
        };
      }
      if (tool === 'fold-studio') {
        const storedSequence = text(record.parameters && record.parameters.sequenceFingerprint);
        const openSequence = foldNormalizedSequence(slot.sequence);
        const openSequenceFingerprint = openSequence ? sha256(openSequence) : '';
        if (openSequenceFingerprint && storedSequence && openSequenceFingerprint !== storedSequence) {
          return {
            status: 'changed',
            reason: 'La secuencia abierta ahora en Fold Studio no coincide con la del registro.',
            changes: [{
              field: 'sequenceFingerprint',
              text: `secuencia: ${formatValue(storedSequence)} → ${formatValue(openSequenceFingerprint)}`,
            }],
            currentFingerprint: '',
          };
        }
        if (!foldCanRebuildFingerprint(slot)) {
          const storedInputId = text(record.parameters && record.parameters.inputId);
          const storedMode = text(record.parameters && record.parameters.mode);
          const currentInput = text(slot.input);
          const currentMode = text(slot.mode);
          const openInputIsSequence = foldLooksLikeSequence(currentInput) || !!openSequence;
          const changes = [];
          if (!openInputIsSequence && storedInputId && currentInput && storedInputId !== currentInput && currentInput !== text(slot.lastJobInput)) {
            changes.push({
              field: 'inputId',
              text: `identificador de entrada: ${formatValue(storedInputId)} → ${formatValue(currentInput)}`,
            });
          }
          if (!openInputIsSequence && storedMode && currentMode && storedMode !== currentMode) {
            changes.push({
              field: 'mode',
              text: `modo: ${formatValue(storedMode)} → ${formatValue(currentMode)}`,
            });
          }
          if (changes.length) {
            return {
              status: 'changed',
              reason: 'La entrada o el modo abiertos ahora en Fold Studio no coinciden con los del registro. No se descargó nada ni se volvió a ejecutar el trabajo.',
              changes,
              currentFingerprint: '',
            };
          }
          return {
            status: 'unchecked',
            reason: text(slot.reason) || 'La secuencia abierta coincide o no se puede contrastar del todo, pero el proveedor o las coordenadas actuales no se pueden reconstruir de forma fiable. No se marca como cambiado solo por faltar lastJobInput, el proveedor o la huella de estructura.',
            changes: [],
            currentFingerprint: '',
          };
        }
        const built = foldStudioInput({
          project: record.project,
          provider: slot.provider,
          providerLabel: slot.providerLabel,
          mode: slot.mode,
          input: slot.input,
          inputId: slot.inputId || slot.input,
          sequence: slot.sequence,
          importPlddt: slot.importPlddt === true,
          modelVersion: slot.modelVersion,
          experimental: slot.experimental === true,
          pdbText: slot.pdbText,
          structureFingerprint: slot.structureFingerprint,
        });
        const changes = parameterChanges(record.parameters, built.parameters);
        const match = built.inputFingerprint === record.inputFingerprint;
        if (!match && !changes.length) {
          changes.push({
            field: 'unexplained-input',
            text: 'La secuencia o las coordenadas de entrada cambiaron.',
          });
        }
        return {
          status: match ? 'match' : 'changed',
          reason: match
            ? 'La huella de entrada de Fold Studio coincide con la secuencia, el modo y las coordenadas locales abiertos ahora.'
            : 'La huella de entrada de Fold Studio no coincide con la secuencia, el modo o las coordenadas locales abiertos ahora.',
          changes: match ? [] : changes,
          currentFingerprint: built.inputFingerprint,
        };
      }
      if (tool === 'systems-foundry') {
        let program = slot.program;
        if (!program && slot.draft) {
          try { program = JSON.parse(String(slot.draft)); } catch (_) { program = null; }
        }
        if (!isObject(program) || !Array.isArray(program.nodes) || !program.nodes.length) {
          return {
            status: 'unchecked',
            reason: 'Systems Foundry no tiene ahora un programa válido con el que reconstruir la huella.',
            changes: [],
            currentFingerprint: '',
          };
        }
        const built = systemsFoundryInput({
          project: record.project,
          program,
          policy: slot.policy,
          engine: slot.engine,
          kind: 'run',
          run: { status: 'completed', program, policy: slot.policy, engine: slot.engine },
        });
        const changes = parameterChanges(record.parameters, built.parameters);
        const match = built.inputFingerprint === record.inputFingerprint;
        if (!match && !changes.length) {
          changes.push({
            field: 'unexplained-input',
            text: 'El programa o la política de ejecución cambiaron.',
          });
        }
        return {
          status: match ? 'match' : 'changed',
          reason: match
            ? 'La huella de entrada de Systems Foundry coincide con el programa y la política abiertos ahora.'
            : 'La huella de entrada de Systems Foundry no coincide con el programa o la política abiertos ahora.',
          changes: match ? [] : changes,
          currentFingerprint: built.inputFingerprint,
        };
      }
      return {
        status: 'unchecked',
        reason: `La herramienta ${historyToolLabel(tool)} no tiene una definición de huella comprobable en esta memoria.`,
        changes: [],
        currentFingerprint: '',
      };
    } catch (error) {
      return {
        status: 'unchecked',
        reason: `No se pudo reconstruir la entrada actual: ${error && error.message ? error.message : 'error'}.`,
        changes: [],
        currentFingerprint: '',
      };
    }
  }

  function statusLabel(status) {
    if (status === 'match') return 'coincidente';
    if (status === 'changed') return 'cambiado';
    return 'no comprobable';
  }

  function checkAgainstCurrent(store, current, options) {
    const snapshot = store && typeof store === 'object' ? store : emptyStore();
    const records = Array.isArray(snapshot.records) ? snapshot.records : [];
    const currentProject = text(current && current.project) || 'sin-proyecto';
    const checkedAt = text(options && options.checkedAt) || new Date().toISOString();
    const token = currentCheckToken(current);
    const warnings = [];
    if (currentProject === 'sin-proyecto') {
      warnings.push('El proyecto abierto es «sin-proyecto»: pueden mezclarse trabajos no relacionados.');
    }
    const own = new Map();
    for (const record of records) {
      own.set(record.id, ownCheck(record, current));
    }
    const rows = records.map((record) => {
      const ownResult = own.get(record.id) || {
        status: 'unchecked',
        reason: 'No se pudo clasificar este registro.',
        changes: [],
        currentFingerprint: '',
      };
      const rowWarnings = [];
      if (text(record.project) === 'sin-proyecto') {
        rowWarnings.push('El proyecto de este registro es «sin-proyecto»: pueden mezclarse trabajos no relacionados.');
      }
      if (text(record.project) !== currentProject) {
        rowWarnings.push(`Este registro pertenece al proyecto «${record.project}» y ahora está abierto «${currentProject}». La comparación de herramienta no cruza proyectos en silencio.`);
      }
      const integrity = verifyRecord(record, snapshot);
      if (!integrity.ok) {
        rowWarnings.push(`Integridad: ${integrity.issues.map((item) => item.message).join(' ')}`);
      }
      const inherited = [];
      const dependencyWarnings = [];
      const provenanceInfo = provenance(snapshot, record.id);
      for (const dep of provenanceInfo.dependencies || []) {
        if (dep.kind === 'diagnostics-record') {
          if (!dep.present || !dep.record) {
            dependencyWarnings.push('La referencia a un registro de diagnósticos está ausente.');
            continue;
          }
          const depIntegrity = verifyRecord(dep.record, snapshot);
          if (!depIntegrity.ok) {
            dependencyWarnings.push(`La referencia de diagnósticos ${historyRecordLabel(dep.record)} tiene la integridad incorrecta.`);
          }
          const depOwn = own.get(dep.record.id);
          if (depOwn && depOwn.status === 'changed') {
            inherited.push({
              id: dep.record.id,
              status: depOwn.status,
              chain: `${historyToolLabel(record.tool)} → ${historyRecordLabel(dep.record)}`,
              reason: depOwn.reason,
            });
          } else if (depOwn && depOwn.status === 'unchecked') {
            dependencyWarnings.push(`No se pudo comprobar la dependencia de diagnósticos ${historyRecordLabel(dep.record)}: ${depOwn.reason}`);
          }
        } else if (dep.kind === 'cellforge-reference') {
          if (dep.match === 'ambiguous') {
            dependencyWarnings.push('La referencia CellForge es ambigua: hay más de un registro del mismo proyecto con esa huella. No se elige uno.');
            continue;
          }
          if (dep.match !== 'unique' || !dep.record) {
            dependencyWarnings.push('La referencia CellForge no está entre los registros guardados de este proyecto.');
            continue;
          }
          const depIntegrity = verifyRecord(dep.record, snapshot);
          if (!depIntegrity.ok) {
            dependencyWarnings.push(`La referencia CellForge ${historyRecordLabel(dep.record)} tiene la integridad incorrecta.`);
          }
          const depOwn = own.get(dep.record.id);
          if (depOwn && depOwn.status === 'changed') {
            inherited.push({
              id: dep.record.id,
              status: depOwn.status,
              chain: `${historyToolLabel(record.tool)} → ${historyRecordLabel(dep.record)}`,
              reason: depOwn.reason,
            });
          } else if (depOwn && depOwn.status === 'unchecked') {
            dependencyWarnings.push(`No se pudo comprobar la dependencia CellForge ${historyRecordLabel(dep.record)}: ${depOwn.reason}`);
          }
        }
      }
      let status = ownResult.status;
      let changeKind = ownResult.status === 'changed' ? 'own' : '';
      let reason = ownResult.reason;
      if (inherited.length && status === 'match') {
        status = 'changed';
        changeKind = 'inherited';
        reason = `El resultado propio coincide, pero una dependencia declarada cambió: ${inherited.map((item) => item.chain).join('; ')}.`;
      } else if (inherited.length && status === 'changed') {
        changeKind = 'own-and-inherited';
        reason = `${reason} Además, una dependencia declarada cambió: ${inherited.map((item) => item.chain).join('; ')}.`;
      } else if (inherited.length && status === 'unchecked') {
        reason = `${reason} Una dependencia declarada cambió: ${inherited.map((item) => item.chain).join('; ')}.`;
      }
      return {
        id: record.id,
        tool: record.tool,
        project: record.project,
        model: record.model,
        recordedAt: record.recordedAt,
        status,
        statusLabel: statusLabel(status),
        changeKind,
        reason,
        changes: ownResult.changes || [],
        inherited,
        warnings: rowWarnings.concat(dependencyWarnings),
        currentFingerprint: ownResult.currentFingerprint,
        storedFingerprint: record.inputFingerprint,
      };
    });
    const counts = {
      match: rows.filter((row) => row.status === 'match').length,
      changed: rows.filter((row) => row.status === 'changed').length,
      unchecked: rows.filter((row) => row.status === 'unchecked').length,
    };
    return {
      readOnly: true,
      checkedAt,
      token,
      currentProject,
      warnings,
      records: rows,
      counts,
      summary: `${counts.match} coincidente${counts.match === 1 ? '' : 's'}, ${counts.changed} cambiado${counts.changed === 1 ? '' : 's'}, ${counts.unchecked} no comprobable${counts.unchecked === 1 ? '' : 's'}.`,
    };
  }

  function checkIsStale(previous, current) {
    if (!previous || !previous.token) return false;
    return previous.token !== currentCheckToken(current);
  }

  function corruptRecovery(storage) {
    if (!storage || typeof storage.getItem !== 'function') {
      return { needed: false, blocked: false };
    }
    let raw = null;
    let backup = null;
    try { raw = storage.getItem(STORAGE_KEY); } catch (_) {
      return { needed: false, blocked: false };
    }
    if (raw == null || raw === '') return { needed: false, blocked: false };
    const loaded = parseStore(raw);
    if (loaded.unsupportedVersion != null) {
      return {
        needed: false,
        blocked: false,
        future: true,
        message: 'La memoria local usa una versión de esquema no admitida. No se sobrescribe.',
      };
    }
    if (!loaded.corrupt) return { needed: false, blocked: false };
    let backupReadable = true;
    try { backup = storage.getItem(BACKUP_KEY); } catch (_) { backupReadable = false; }
    const differentBackup = backupReadable && backup != null && backup !== '' && backup !== raw;
    const noBackup = backupReadable && (backup == null || backup === '');
    // Recovery stays reachable from storage alone. Render must not write.
    // Saving is blocked only when the backup cannot be read or a different backup exists.
    const blocked = !backupReadable || differentBackup;
    let message;
    if (blocked) {
      message = 'La memoria local está corrupta y no se puede guardar porque la copia de seguridad no se puede leer o ya existe otra distinta. Descarga los valores y, si lo decides, reinicia la memoria. Esta comprobación no escribe en el almacenamiento.';
    } else if (noBackup) {
      message = 'La memoria local está corrupta. La próxima escritura intentará guardar una copia de seguridad. Si el guardado falla, puedes descargar el valor corrupto y, si lo decides, reiniciar la memoria. Esta comprobación no escribe en el almacenamiento.';
    } else {
      message = 'La memoria local está corrupta. La copia de seguridad ya coincide con el valor actual, así que la próxima escritura puede continuar. Puedes descargar el valor y, si lo decides, reiniciar la memoria. Esta comprobación no escribe en el almacenamiento.';
    }
    return {
      needed: true,
      blocked,
      future: false,
      current: String(raw),
      backup: backupReadable && backup != null && backup !== '' ? String(backup) : null,
      message,
    };
  }

  function corruptExport(storage) {
    const recovery = corruptRecovery(storage);
    return {
      current: {
        name: 'synbio-result-memory.corrupt-current.txt',
        content: recovery.current || '',
      },
      backup: recovery.backup != null
        ? { name: 'synbio-result-memory.corrupt-backup.txt', content: recovery.backup }
        : null,
    };
  }

  function resetCorruptMemory(storage, options) {
    if (!options || options.confirmed !== true) {
      return { ok: false, error: 'El reinicio de la memoria requiere una confirmación explícita.' };
    }
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'No se pudo reiniciar la memoria local.' };
    }
    let raw;
    try { raw = storage.getItem(STORAGE_KEY); } catch (error) {
      return { ok: false, error: error && error.message };
    }
    const loaded = parseStore(raw);
    if (loaded.unsupportedVersion != null) {
      return { ok: false, error: 'Una versión de esquema futura no se reinicia desde aquí.' };
    }
    if (!loaded.corrupt) {
      return { ok: false, error: 'La memoria no está corrupta.' };
    }
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(emptyStore()));
      return { ok: true, store: emptyStore() };
    } catch (error) {
      return { ok: false, error: error && error.message };
    }
  }

  function cellforgeInputsReady(snapshot, result) {
    if (!isNonEmptyObject(snapshot) || !isNonEmptyObject(result)) return false;
    const snap = isObject(snapshot.snapshot) ? snapshot.snapshot : snapshot;
    if (!isObject(snap.model) || !isObject(snap.config) || !isObject(result.base)) return false;
    const model = snap.model;
    if (!text(model.id) && !text(model.name) && !Array.isArray(model.reactions)) return false;
    if (!text(result.base.status) && finiteOrNull(result.base.objective) == null) return false;
    return true;
  }

  function foldStudioInputsReady(snapshot, result) {
    if (!isNonEmptyObject(snapshot) || !isNonEmptyObject(result)) return false;
    const report = isObject(result.report) ? result.report : result;
    return isObject(report) && report.ok === true && isObject(report.structure);
  }

  function systemsFoundryInputsReady(snapshot, result) {
    if (!isNonEmptyObject(snapshot) || !isNonEmptyObject(result)) return false;
    const program = foundryProgramOf(snapshot, result);
    if (!isObject(program) || !Array.isArray(program.nodes) || !program.nodes.length) return false;
    const hasArtifacts = isObject(result.artifacts) && Object.keys(result.artifacts).length > 0;
    const hasRequirements = Array.isArray(result.requirements);
    return hasArtifacts || hasRequirements;
  }

  function recordFinishedCellForge(storage, snapshot, result) {
    if (snapshot == null || result == null) {
      return {
        saved: false,
        error: 'Faltan las entradas de la ejecución CellForge.',
        record: null,
        duplicate: false,
      };
    }
    if (!cellforgeInputsReady(snapshot, result)) {
      return {
        saved: false,
        error: 'Las entradas de la ejecución CellForge están vacías o incompletas.',
        record: null,
        duplicate: false,
      };
    }
    const snap = snapshot;
    try {
      return persistCellForge(storage, {
        project: snap.project,
        snapshot: snap.snapshot || snap,
        fingerprint: snap.fingerprint || snap.cellforgeFingerprint,
        result,
        recordedAt: snap.recordedAt,
        unit: snap.unit,
      });
    } catch (error) {
      return { saved: false, error: error && error.message, record: null, duplicate: false };
    }
  }

  function recordFinishedFoldStudio(storage, snapshot, result) {
    if (snapshot == null || result == null) {
      return {
        saved: false,
        error: 'Faltan las entradas del trabajo de Fold Studio.',
        record: null,
        duplicate: false,
      };
    }
    const snap = snapshot;
    const output = result;
    const status = text(snap.status || output.status);
    if (snap.hydrated === true || snap.fromHydration === true) {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    if (status && status !== 'done') {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    if (!foldStudioInputsReady(snapshot, result)) {
      return {
        saved: false,
        error: 'Las entradas del trabajo de Fold Studio están vacías o incompletas.',
        record: null,
        duplicate: false,
      };
    }
    const report = output.report && typeof output.report === 'object' ? output.report : output;
    if (!report || report.ok === false) {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    try {
      return persistFoldStudio(storage, {
        project: snap.project,
        provider: snap.provider,
        providerLabel: snap.providerLabel,
        mode: snap.mode,
        input: snap.input,
        inputId: snap.inputId,
        sequence: snap.sequence,
        importPlddt: snap.importPlddt === true || snap.plddt === true,
        modelVersion: snap.modelVersion,
        experimental: snap.experimental === true,
        recordedAt: snap.recordedAt,
        report,
        pdbText: output.pdbText != null ? output.pdbText : snap.pdbText,
        structureFingerprint: snap.structureFingerprint,
      });
    } catch (error) {
      return { saved: false, error: error && error.message, record: null, duplicate: false };
    }
  }

  function recordFinishedSystemsFoundry(storage, snapshot, result) {
    if (snapshot == null || result == null) {
      return {
        saved: false,
        error: 'Faltan las entradas de la ejecución de Systems Foundry.',
        record: null,
        duplicate: false,
      };
    }
    if (!systemsFoundryInputsReady(snapshot, result)) {
      return {
        saved: false,
        error: 'Las entradas de la ejecución de Systems Foundry están vacías o incompletas.',
        record: null,
        duplicate: false,
      };
    }
    const snap = snapshot;
    const run = result;
    const kind = text(snap.kind || run.kind) || 'run';
    const snapStatus = text(snap.status);
    const runStatus = text(run.status);
    if (snapStatus && runStatus && snapStatus !== runStatus) {
      return {
        saved: false,
        skipped: true,
        error: 'El estado de la instantánea y el de la ejecución no coinciden.',
        record: null,
        duplicate: false,
      };
    }
    const status = snapStatus || runStatus;
    if (snap.hydrated === true || snap.fromHydration === true) {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    if (kind !== 'run') {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    if (status !== 'completed') {
      return { saved: false, skipped: true, error: null, record: null, duplicate: false };
    }
    try {
      return persistSystemsFoundry(storage, {
        project: snap.project,
        program: foundryProgramOf(snap, run),
        policy: snap.policy || run.policy,
        engine: snap.engine || run.engine,
        kind,
        recordedAt: snap.recordedAt || run.at,
        run,
      });
    } catch (error) {
      return { saved: false, error: error && error.message, record: null, duplicate: false };
    }
  }

  function recordFinishedSimulation(storage, snapshot, result, hooks) {
    const snap = snapshot || {};
    const output = result || {};
    try {
      let diagnosticsRecordId = null;
      let diagnosticsFingerprint = '';
      let diagnosticsDropped = 0;
      let backedUp = false;
      let diagnosticsError = '';
      if (derivesFromEditor(snap) && hooks && typeof hooks.runDiagnostics === 'function') {
        const markers = hooks.runDiagnostics(String(snap.editorSourceText)) || [];
        const diag = persistDiagnostics(storage, {
          project: snap.project,
          sourceText: snap.editorSourceText,
          markers,
          fileName: snap.editorFileName,
          reason: 'computation',
        });
        backedUp = !!diag.backedUp;
        if (diag.saved) diagnosticsDropped = diag.dropped || 0;
        else diagnosticsError = diag.error || '';
        if (diag.saved && diag.record && diag.record.id && byId(diag.store, diag.record.id)) {
          diagnosticsRecordId = diag.record.id;
          diagnosticsFingerprint = diag.record.outputFingerprint || '';
        }
      }
      const saved = persistSimulation(storage, {
        project: snap.project,
        source: snap.source,
        model: snap.model,
        config: snap.config,
        metrics: output.metrics,
        targetFraction: output.targetFraction,
        sensitivity: output.sensitivity,
        cellforgeReference: snap.cellforgeReference || null,
        diagnosticsRecordId,
        diagnosticsFingerprint,
        recordedAt: snap.recordedAt,
      });
      if (saved.saved && diagnosticsRecordId && saved.record && !byId(saved.store, diagnosticsRecordId)) {
        saved.record = byId(saved.store, saved.record.id) || saved.record;
      }
      const dropped = (saved.saved ? (saved.dropped || 0) : 0) + diagnosticsDropped;
      saved.dropped = dropped;
      saved.diagnosticsDropped = diagnosticsDropped;
      saved.backedUp = backedUp || !!saved.backedUp;
      saved.notice = readNotice(storage);
      return saved;
    } catch (error) {
      return { saved: false, error: error && error.message, record: null, duplicate: false };
    }
  }

  return {
    VERSION,
    SCHEMA,
    STORAGE_KEY,
    BACKUP_KEY,
    NOTICE_KEY,
    RECORD_CAP,
    EVIDENCE_CAP,
    HISTORY_RUN_LIMIT,
    HISTORY_COMPARISON_LIMIT,
    HISTORY_DEPENDENT_LIMIT,
    readNotice,
    rememberNotice,
    clearNotice,
    accumulateNotice,
    corruptRecovery,
    corruptExport,
    resetCorruptMemory,
    RELATIONS,
    sha256,
    canonicalize,
    fingerprint,
    emptyStore,
    createRecord,
    digestOf,
    recordRun,
    recordSimulation,
    recordDiagnostics,
    recordCellForge,
    recordFoldStudio,
    recordSystemsFoundry,
    simulationInput,
    diagnosticsInput,
    cellforgeInput,
    foldStudioInput,
    systemsFoundryInput,
    defaultCompareRecord,
    storedCellforgeFingerprint,
    resolveCellforgeReference,
    declareEvidence,
    provenance,
    diffRuns,
    evidenceFor,
    resultHistory,
    verifyRecord,
    verifyStore,
    graph,
    parseStore,
    load,
    save,
    persistSimulation,
    persistDiagnostics,
    persistCellForge,
    persistFoldStudio,
    persistSystemsFoundry,
    persistEvidence,
    recordFinishedSimulation,
    recordFinishedCellForge,
    recordFinishedFoldStudio,
    recordFinishedSystemsFoundry,
    derivesFromEditor,
    summarizeMarker,
    plain,
    visibleRecordLabel,
    historyTimes,
    resolveHistoryUntil,
    currentCheckToken,
    checkAgainstCurrent,
    checkIsStale,
  };
});
