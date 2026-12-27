/* Local memory of computational runs.
   Records Simulation Studio results and diagnostics snapshots: tool, project,
   input fingerprint, parameters, seed, summary metrics, output fingerprint,
   associated diagnostics, and real dependencies. Each record carries a SHA-256
   digest of its canonical payload. That digest detects accidental alteration
   and missing references. It is not a signature and it does not prove who
   produced the record. Full trajectories are not stored. Canonicalization and
   SHA-256 come from repro-lockfile-core.js. This module does not change the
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
  const RECORD_CAP = 200;
  const EVIDENCE_CAP = 400;
  const RELATIONS = ['supports', 'contradicts', 'contextualizes'];
  const TRAJECTORY_KEYS = {
    base: true, band: true, variants: true, series: true, trajectory: true,
    trajectories: true, points: true, residuals: true, ensemble: true,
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
    next.evidence = next.evidence.filter((link) => !evicted.has(link.from) && !evicted.has(link.to));
    return next;
  }

  function capRecords(store) {
    const next = cloneStore(store);
    if (next.records.length <= RECORD_CAP) return next;
    const ordered = next.records
      .slice()
      .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const evicted = new Set(ordered.slice(0, ordered.length - RECORD_CAP).map((record) => record.id));
    next.records = ordered.slice(-RECORD_CAP);
    next.evidence = next.evidence.slice(-EVIDENCE_CAP);
    return pruneEvicted(next, evicted);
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
    return { store: capRecords(next), record, duplicate: false };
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
          message: `Falta el registro de diagnósticos ${dep.ref}.`,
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
        return { ...dep, present: !!target, record: target };
      }
      return { ...dep, present: true, record: null };
    });
    const dependents = (store.records || []).filter((item) => (
      (item.dependencies || []).some((dep) => dep.kind === 'diagnostics-record' && dep.ref === record.id)
    ));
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
      lines.push({ field: 'tool', before: left.tool, after: right.tool, text: `herramienta: ${left.tool} → ${right.tool}` });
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
    diffValues(left.parameters, right.parameters, 'parámetro', lines);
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
        diffValues(other.parameters, record.parameters, 'parámetro', changed);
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
    if (next.evidence.length > EVIDENCE_CAP) next.evidence = next.evidence.slice(-EVIDENCE_CAP);
    return { store: next, link, duplicate: false };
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
      }
    }
    for (const link of store.evidence || []) {
      if (ids.has(link.from) && ids.has(link.to)) {
        edges.push({ from: link.from, to: link.to, kind: link.relation });
      }
    }
    return { nodes, edges, projects };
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

  function save(storage, store) {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, error: 'storage-unavailable' };
    }
    let next = capRecords(store);
    const attempt = (payload) => {
      storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    };
    try {
      attempt(next);
      return { ok: true, store: next, dropped: 0 };
    } catch (error) {
      if (!isQuotaError(error)) {
        return { ok: false, error: error && error.message, store: next };
      }
      let dropped = 0;
      while (next.records.length) {
        next = cloneStore(next);
        next.records.sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
        const evictedId = next.records[0] && next.records[0].id;
        next.records.shift();
        dropped += 1;
        next = pruneEvicted(next, evictedId ? [evictedId] : []);
        try {
          attempt(next);
          return { ok: true, store: next, dropped, quota: true };
        } catch (retryError) {
          if (!isQuotaError(retryError)) {
            return { ok: false, error: retryError && retryError.message, store: next, quota: true };
          }
        }
      }
      try {
        attempt(emptyStore());
        return { ok: true, store: emptyStore(), dropped, quota: true };
      } catch (finalError) {
        return { ok: false, error: finalError && finalError.message, store: emptyStore(), quota: true };
      }
    }
  }

  function persistRecord(storage, mutator) {
    try {
      const loaded = load(storage);
      const result = mutator(loaded.store);
      const saved = save(storage, result.store);
      return {
        ...result,
        saved: saved.ok,
        quota: !!saved.quota,
        dropped: saved.dropped || 0,
        corrupt: loaded.corrupt,
        error: saved.ok ? null : saved.error,
        store: saved.store || result.store,
      };
    } catch (error) {
      return {
        store: emptyStore(),
        record: null,
        duplicate: false,
        saved: false,
        error: error && error.message,
      };
    }
  }

  function persistSimulation(storage, input) {
    return persistRecord(storage, (store) => recordSimulation(store, input));
  }

  function persistDiagnostics(storage, input) {
    return persistRecord(storage, (store) => recordDiagnostics(store, input));
  }

  function persistEvidence(storage, input) {
    return persistRecord(storage, (store) => declareEvidence(store, input));
  }

  function derivesFromEditor(snapshot) {
    return !!(snapshot && snapshot.derivedFromEditor && String(snapshot.editorSourceText || '').length);
  }

  function recordFinishedSimulation(storage, snapshot, result, hooks) {
    const snap = snapshot || {};
    const output = result || {};
    try {
      let diagnosticsRecordId = null;
      let diagnosticsFingerprint = '';
      if (derivesFromEditor(snap) && hooks && typeof hooks.runDiagnostics === 'function') {
        const markers = hooks.runDiagnostics(String(snap.editorSourceText)) || [];
        const diag = persistDiagnostics(storage, {
          project: snap.project,
          sourceText: snap.editorSourceText,
          markers,
          fileName: snap.editorFileName,
          reason: 'computation',
        });
        if (diag.saved && diag.record && diag.record.id) {
          diagnosticsRecordId = diag.record.id;
          diagnosticsFingerprint = diag.record.outputFingerprint || '';
        }
      }
      return persistSimulation(storage, {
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
    } catch (error) {
      return { saved: false, error: error && error.message, record: null, duplicate: false };
    }
  }

  return {
    VERSION,
    SCHEMA,
    STORAGE_KEY,
    RECORD_CAP,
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
    simulationInput,
    diagnosticsInput,
    declareEvidence,
    provenance,
    diffRuns,
    evidenceFor,
    verifyRecord,
    verifyStore,
    graph,
    parseStore,
    load,
    save,
    persistSimulation,
    persistDiagnostics,
    persistEvidence,
    recordFinishedSimulation,
    derivesFromEditor,
    summarizeMarker,
    plain,
  };
});
