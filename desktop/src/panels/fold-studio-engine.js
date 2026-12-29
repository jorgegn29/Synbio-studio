/* ============================================================================
   SynBio Studio — Fold Studio (fold-studio-engine.js)

   Workbench de predicción y análisis de estructura de proteínas.
   Todo lo que aparece aquí es real: las coordenadas vienen de AlphaFold DB,
   ESMFold o la PDB experimental, y cada métrica se calcula sobre esas
   coordenadas con fold-studio-core.js. No hay datos de ejemplo ni rellenos.

   §1  Proveedores reales (UniProt, AlphaFold DB, ESMFold, RCSB)
   §2  Estado y persistencia
   §3  Motor de tareas (cola de trabajos con etapas y cronometraje)
   §4  Visor 3D local (3Dmol empaquetado) y coloreado por pLDDT
   §5  Render de la interfaz
   §6  Acciones, exportación y puentes con el resto del Studio
   ============================================================================ */

(function (global) {
  'use strict';

  const Core = global.SynBioFoldStudioCore;
  const Explorer = global.SynBioFoldExplorer;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const STORAGE_KEY = 'synbio.foldStudio.v1';

  /* ══ §1 — PROVEEDORES REALES ═════════════════════════════════════════════ */

  const ENDPOINTS = {
    uniprotEntry: (acc) => `https://rest.uniprot.org/uniprotkb/${encodeURIComponent(acc)}.json`,
    uniprotSearch: (q) => `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(q)}&format=json&size=8&fields=accession,id,protein_name,organism_name,length,gene_names,xref_pdb`,
    alphafold: (acc) => `https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(acc)}`,
    rcsbEntry: (id) => `https://data.rcsb.org/rest/v1/core/entry/${encodeURIComponent(id)}`,
    rcsbFile: (id) => `https://files.rcsb.org/download/${encodeURIComponent(id)}.pdb`,
    esmAtlas: 'https://api.esmatlas.com/foldSequence/v1/pdb/',
    localEsmfold: 'http://127.0.0.1:8765/api/structure/esmfold',
    localHealth: 'http://127.0.0.1:8765/api/health',
  };

  /**
   * Única puerta de red. El renderer tiene CSP restrictiva, así que todo
   * sale por el proxy IPC del proceso principal (net.request de Electron).
   */
  async function httpGet(url, options = {}) {
    if (!global.synbio?.fetchUrl) {
      const target = new URL(url);
      const allowed = ['rest.uniprot.org', 'alphafold.ebi.ac.uk', 'data.rcsb.org', 'files.rcsb.org', 'api.esmatlas.com'];
      if (target.protocol !== 'https:' || !allowed.includes(target.hostname)) throw new Error('Este servicio local requiere la aplicación de escritorio.');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeout || 45000);
      try {
        const response = await fetch(url, { method: options.method || 'GET', headers: options.headers, body: options.body, signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status} del proveedor.`);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let body = ''; let bytes = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > (options.maxBytes || 32 * 1024 * 1024)) { await reader.cancel(); throw new Error('La respuesta supera el tamaño permitido.'); }
          body += decoder.decode(chunk.value, { stream: true });
        }
        return { status: response.status, body: body + decoder.decode(), success: true };
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('El proveedor agotó el tiempo de respuesta.');
        throw error;
      } finally { clearTimeout(timer); }
    }
    const res = await global.synbio.fetchUrl(url, {
      method: options.method || 'GET',
      timeout: options.timeout || 45000,
      maxBytes: options.maxBytes || 32 * 1024 * 1024,
      headers: options.headers || {},
      body: options.body,
    });
    if (!res) throw new Error('Sin respuesta del proxy de red.');
    if (res.success === false || (res.status && res.status >= 400)) {
      throw new Error(res.error || `HTTP ${res.status} ${res.statusText || ''}`.trim());
    }
    return res;
  }

  /** Busca una entrada UniProt real y normaliza lo que de verdad necesitamos. */
  async function fetchUniProtEntry(accession) {
    const res = await httpGet(ENDPOINTS.uniprotEntry(accession));
    const data = JSON.parse(res.body);
    const pdbRefs = (data.uniProtKBCrossReferences || [])
      .filter((ref) => ref.database === 'PDB')
      .map((ref) => {
        const props = Object.fromEntries((ref.properties || []).map((p) => [p.key, p.value]));
        return { id: ref.id, method: props.Method || '', resolution: props.Resolution || '', chains: props.Chains || '' };
      });
    return {
      accession: data.primaryAccession || accession,
      entryName: data.uniProtkbId || '',
      proteinName: data.proteinDescription?.recommendedName?.fullName?.value
        || data.proteinDescription?.submissionNames?.[0]?.fullName?.value
        || '',
      organism: data.organism?.scientificName || '',
      genes: (data.genes || []).map((g) => g.geneName?.value).filter(Boolean),
      sequence: (data.sequence?.value || '').toUpperCase(),
      length: data.sequence?.length || 0,
      reviewed: data.entryType?.includes('Swiss-Prot') || false,
      pdbRefs,
      features: (data.features || []).slice(0, 60).map((f) => ({
        type: f.type,
        start: f.location?.start?.value,
        end: f.location?.end?.value,
        description: f.description || '',
      })),
    };
  }

  async function searchUniProt(query) {
    const res = await httpGet(ENDPOINTS.uniprotSearch(query));
    const data = JSON.parse(res.body);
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

  /** Predicción AlphaFold DB real (EBI). Devuelve el PDB descargado. */
  async function fetchAlphaFold(accession) {
    const meta = await httpGet(ENDPOINTS.alphafold(accession));
    let entries;
    try { entries = JSON.parse(meta.body); } catch (_) { throw new Error('Respuesta de AlphaFold DB no interpretable.'); }
    if (!Array.isArray(entries) || !entries.length) throw new Error(`AlphaFold DB no tiene modelo para ${accession}.`);
    const entry = entries[0];
    const pdbUrl = entry.pdbUrl || `https://alphafold.ebi.ac.uk/files/AF-${accession}-F1-model_v6.pdb`;
    const file = await httpGet(pdbUrl, { maxBytes: 64 * 1024 * 1024 });
    if (!/^ATOM/m.test(file.body)) throw new Error('El archivo de AlphaFold no contiene registros ATOM.');
    return {
      pdbText: file.body,
      url: pdbUrl,
      modelVersion: entry.latestVersion || entry.modelCreatedDate || '',
      globalPlddt: Number.isFinite(entry.globalMetricValue) ? entry.globalMetricValue : null,
      organism: entry.organismScientificName || '',
      description: entry.uniprotDescription || '',
      sequence: (entry.uniprotSequence || '').toUpperCase(),
      paeUrl: entry.paeDocUrl || entry.paeImageUrl || '',
    };
  }

  /** Estructura experimental real de la PDB. */
  async function fetchRcsb(pdbId) {
    const id = String(pdbId).toUpperCase();
    const file = await httpGet(ENDPOINTS.rcsbFile(id), { maxBytes: 64 * 1024 * 1024 });
    if (!/^ATOM/m.test(file.body)) throw new Error(`La PDB ${id} no devolvió coordenadas atómicas.`);
    let info = {};
    try {
      const meta = await httpGet(ENDPOINTS.rcsbEntry(id), { timeout: 20000 });
      const data = JSON.parse(meta.body);
      info = {
        title: data.struct?.title || '',
        method: (data.exptl || []).map((e) => e.method).join(', '),
        resolution: (data.rcsb_entry_info?.resolution_combined || [])[0] || null,
        releaseDate: data.rcsb_accession_info?.initial_release_date || '',
      };
    } catch (_) { /* las coordenadas ya están; los metadatos son opcionales */ }
    return { pdbText: file.body, url: ENDPOINTS.rcsbFile(id), ...info };
  }

  /** ESMFold: primero el motor Python local, si no la API pública de ESM Atlas. */
  async function fetchEsmFold(sequence, onStage) {
    const seq = String(sequence || '').toUpperCase();
    if (seq.length < 16) throw new Error('ESMFold necesita al menos 16 residuos.');
    if (seq.length > 400) throw new Error(`ESMFold vía API pública admite hasta 400 residuos (la secuencia tiene ${seq.length}). Usa una accesión de UniProt para ir a AlphaFold DB.`);

    // Motor Python local (si está levantado) — más rápido y sin límite de API
    try {
      onStage?.('Comprobando motor local en 127.0.0.1:8765');
      await httpGet(ENDPOINTS.localHealth, { timeout: 2500 });
      onStage?.('Plegando con el motor ESMFold local');
      const res = await httpGet(ENDPOINTS.localEsmfold, {
        method: 'POST',
        timeout: 180000,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sequence: seq }),
      });
      const data = JSON.parse(res.body);
      const pdbText = data.pdb_data || data.pdb || '';
      if (/^ATOM/m.test(pdbText)) {
        return { pdbText, url: ENDPOINTS.localEsmfold, engine: 'ESMFold (motor local)' };
      }
    } catch (_) {
      onStage?.('Motor local no disponible: usando la API pública de ESM Atlas');
    }

    const res = await httpGet(ENDPOINTS.esmAtlas, {
      method: 'POST',
      timeout: 180000,
      headers: { 'Content-Type': 'text/plain' },
      body: seq,
    });
    if (!/^ATOM/m.test(res.body)) throw new Error('ESM Atlas no devolvió coordenadas. Puede estar saturado; reinténtalo.');
    return { pdbText: res.body, url: ENDPOINTS.esmAtlas, engine: 'ESMFold (ESM Atlas, Meta AI)' };
  }

  /* ══ §2 — ESTADO ═════════════════════════════════════════════════════════ */

  const state = {
    input: '',
    mode: 'auto',            // auto | sequence | accession | pdb
    activeTab: 'explore',
    style: 'cartoon',
    color: 'plddt',          // plddt | chain | spectrum | ss
    showSidechains: false,
    jobs: [],
    report: null,
    source: null,
    pdbText: '',
    uniprot: null,
    candidates: [],
    busy: false,
    error: '',
    highlight: null,
    viewer: null,
    viewerHost: null,
    viewerPdb: '',
    explorer: null,
    importPlddt: false,
    focusMode: true,
    modelVersion: '',
    lastJobInput: '',
    lastJobMode: '',
  };

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        input: state.input,
        mode: state.mode,
        style: state.style,
        color: state.color,
        jobs: state.jobs.slice(0, 25),
      }));
    } catch (_) {}
  }

  function hydrate() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.input === 'string') state.input = data.input;
      if (data.mode) state.mode = data.mode;
      if (data.style) state.style = data.style;
      if (data.color) state.color = data.color;
      if (Array.isArray(data.jobs)) state.jobs = data.jobs.map((job) => job.status === 'running'
        ? { ...job, status: 'error', error: 'Trabajo interrumpido al cerrar SynBio Studio.' }
        : job);
    } catch (_) {}
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function num(value, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits) : '—';
  }

  /* ══ §3 — MOTOR DE TAREAS ════════════════════════════════════════════════ */

  const JOB_STAGES = [
    { id: 'resolve', label: 'Resolver entrada' },
    { id: 'fetch', label: 'Obtener estructura' },
    { id: 'parse', label: 'Parsear coordenadas' },
    { id: 'analyze', label: 'Calcular métricas' },
    { id: 'render', label: 'Renderizar 3D' },
  ];

  function launchProject() {
    try {
      return global.ResultMemory?.currentProject?.() || 'sin-proyecto';
    } catch (_) {
      return 'sin-proyecto';
    }
  }

  function recordFinishedMemory(job, payload) {
    try {
      if (!job || job.status !== 'done') return;
      global.ResultMemory?.recordFoldStudioRun?.({
        project: job.project,
        status: job.status,
        mode: job.mode,
        input: job.input,
        inputId: payload.meta?.id,
        provider: payload.source?.provider,
        providerLabel: payload.source?.label,
        experimental: payload.source?.experimental === true,
        sequence: payload.sequence,
        importPlddt: payload.plddt === true,
        modelVersion: payload.modelVersion,
        recordedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : undefined,
      }, {
        report: payload.report,
        pdbText: payload.pdbText,
        status: 'done',
      });
    } catch (_) { /* a memory failure must not break Fold Studio */ }
  }

  function newJob(input, mode) {
    return {
      id: `fold-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      input: String(input).slice(0, 120),
      mode,
      status: 'running',
      startedAt: Date.now(),
      finishedAt: null,
      stages: JOB_STAGES.map((s) => ({ ...s, status: 'pending', ms: null, note: '' })),
      log: [],
      result: null,
      error: '',
      project: launchProject(),
    };
  }

  function stageStart(job, id, note = '') {
    const stage = job.stages.find((s) => s.id === id);
    if (!stage) return;
    stage.status = 'running';
    stage._t0 = performance.now();
    if (note) stage.note = note;
    job.log.push({ t: Date.now(), text: note || `Inicio: ${stage.label}` });
    renderIfOpen();
  }

  function stageDone(job, id, note = '') {
    const stage = job.stages.find((s) => s.id === id);
    if (!stage) return;
    stage.status = 'done';
    stage.ms = stage._t0 ? Math.round(performance.now() - stage._t0) : null;
    if (note) stage.note = note;
    job.log.push({ t: Date.now(), text: `${stage.label} · ${stage.ms ?? '?'} ms${note ? ` · ${note}` : ''}` });
    renderIfOpen();
  }

  function stageFail(job, id, message) {
    const stage = job.stages.find((s) => s.id === id);
    if (stage) {
      stage.status = 'error';
      stage.ms = stage._t0 ? Math.round(performance.now() - stage._t0) : null;
      stage.note = message;
    }
    job.log.push({ t: Date.now(), text: `ERROR en ${stage?.label || id}: ${message}` });
  }

  /** Decide qué proveedor corresponde a la entrada del usuario. */
  function classifyInput(raw, mode) {
    const text = String(raw || '').trim();
    if (!text) return { kind: 'empty' };
    if (mode === 'pdb' || (mode === 'auto' && Core.isLikelyPdbId(text))) return { kind: 'pdb', value: text.toUpperCase() };
    if (mode === 'accession' || (mode === 'auto' && Core.isLikelyAccession(text))) return { kind: 'accession', value: text.toUpperCase() };
    if ((mode === 'auto' || mode === 'sequence') && Core.looksLikeDna(text)) {
      const tr = Core.translateDna(text);
      if (tr.protein.length < 16) return { kind: 'invalid-sequence', value: tr.protein, invalid: [{ residue: 'CDS demasiado corta tras traducir', position: tr.protein.length }] };
      return { kind: 'sequence', value: tr.protein, translated: tr };
    }
    const parsed = Core.parseSequenceInput(text);
    if (mode === 'protein' && parsed.length < 16) return { kind: 'invalid-sequence', value: parsed.sequence, invalid: [{ residue: 'Se necesitan al menos 16 aminoácidos', position: parsed.length }] };
    if (parsed.length >= 16 && parsed.valid) return { kind: 'sequence', value: parsed.sequence, header: parsed.header };
    if (parsed.length >= 16 && !parsed.valid) return { kind: 'invalid-sequence', value: parsed.sequence, invalid: parsed.invalid };
    return { kind: 'query', value: text };
  }

  function analyze(input) {
    return new Promise((resolve, reject) => {
      let worker;
      const fallback = () => {
        worker?.terminate();
        try { resolve(Core.analyzeStructure(input)); } catch (error) { reject(error); }
      };
      try {
        worker = new Worker('panels/fold-studio-worker.js');
        worker.onmessage = ({ data }) => {
          worker.terminate();
          if (data.error) reject(new Error(data.error));
          else resolve(data.report);
        };
        worker.onerror = (event) => { event.preventDefault(); fallback(); };
        worker.postMessage(input);
      } catch (_) { fallback(); }
    });
  }

  async function runJob(input, mode, execute) {
    if (state.busy) return;
    const job = newJob(input, mode);
    state.jobs.unshift(job);
    state.jobs.splice(25);
    state.busy = true;
    state.error = '';
    state.candidates = [];
    renderIfOpen();
    try {
      await execute(job);
    } catch (error) {
      const running = job.stages.find((s) => s.status === 'running');
      stageFail(job, running?.id || 'resolve', error.message);
      job.status = 'error';
      job.error = error.message;
      job.finishedAt = Date.now();
      state.error = error.message;
    } finally {
      state.busy = false;
      persist();
      renderIfOpen();
    }
  }

  async function finishStructure(job, { pdbText, source, sequence, uniprot, meta, plddt, modelVersion }) {
    stageStart(job, 'parse', 'Identificando cadenas y carbonos alfa');
    const parsed = Core.parsePdb(pdbText, { plddt: false });
    if (!parsed.residueCount) throw new Error('El PDB no contiene carbonos alfa de una proteína. Comprueba el formato y el contenido.');
    stageDone(job, 'parse', `${parsed.residueCount} residuos · ${parsed.atomCount} átomos · ${parsed.chainCount} cadenas`);
    stageStart(job, 'analyze', 'Calculando geometría, exposición y contactos Cα');
    const report = await analyze({ pdbText, sequence, meta, plddt, includeExplorer: true });
    if (!report.ok) throw new Error(report.error);
    const confidence = report.confidence.available ? ` · pLDDT ${report.confidence.mean.toFixed(1)}` : '';
    stageDone(job, 'analyze', `Rg ${report.geometry.radiusOfGyration.toFixed(1)} Å${confidence}`);

    state.report = report;
    state.pdbText = pdbText;
    state.source = source;
    state.modelVersion = modelVersion || '';
    state.lastJobInput = job.input;
    state.lastJobMode = job.mode;
    state.uniprot = uniprot || null;
    state.explorer = Explorer.create(report);
    state.highlight = null;
    state.activeTab = 'explore';
    state.comparison = null;
    state.compareOverlayPdb = '';
    state.compareTarget = '';
    state.compareBusy = false;
    stageStart(job, 'render');
    if (state.viewerPdb === pdbText) applyStyle(state.viewer);
    const viewerNote = state.viewerPdb === pdbText ? 'Visor 3D listo' : 'Informe disponible';
    stageDone(job, 'render', viewerNote);
    job.status = 'done';
    job.finishedAt = Date.now();
    job.result = {
      id: report.meta.id,
      residues: report.structure.residueCount,
      plddt: report.confidence.available ? report.confidence.mean : null,
      fold: report.foldClass.label,
      source: source.label,
    };
    recordFinishedMemory(job, {
      report,
      pdbText,
      sequence: sequence || report.structure.sequence,
      source,
      meta,
      plddt,
      modelVersion,
    });
  }

  /** Pipeline real de principio a fin. */
  function runPrediction(rawInput, options = {}) {
    if (state.busy) return;
    const input = String(rawInput ?? state.input ?? '').trim();
    if (!input) { state.error = 'Escribe una secuencia, una accesión de UniProt o un ID de la PDB.'; renderIfOpen(); return; }
    const mode = options.mode || state.mode;
    state.input = input;
    return runJob(input, mode, async (job) => {
      /* — Etapa 1: resolver qué es la entrada — */
      stageStart(job, 'resolve');
      const cls = classifyInput(input, mode);
      if (cls.kind === 'invalid-sequence') {
        throw new Error(`La secuencia tiene residuos no estándar: ${cls.invalid.map((i) => `${i.residue}@${i.position}`).join(', ')}`);
      }
      if (cls.kind === 'empty') throw new Error('Entrada vacía.');

      let accession = '';
      let sequence = '';
      let uniprot = null;
      let pdbId = '';

      if (cls.kind === 'query') {
        // Nombre libre (p. ej. "green fluorescent protein"): buscamos en UniProt
        stageStart(job, 'resolve', `Buscando "${cls.value}" en UniProt`);
        const hits = await searchUniProt(cls.value);
        if (!hits.length) throw new Error(`UniProt no encontró nada para "${cls.value}".`);
        if (hits.length > 1 && !options.pickFirst) {
          state.candidates = hits;
          job.status = 'needs-input';
          job.finishedAt = Date.now();
          stageDone(job, 'resolve', `${hits.length} candidatos: elige uno`);
          renderIfOpen();
          return;
        }
        accession = hits[0].accession;
      } else if (cls.kind === 'accession') {
        accession = cls.value;
      } else if (cls.kind === 'pdb') {
        pdbId = cls.value;
      } else {
        sequence = cls.value;
        if (cls.translated) {
          job.log.push({ t: Date.now(), text: `CDS de ${cls.translated.dnaLength} nt traducida a ${sequence.length} aa. ${cls.translated.warnings.join(' ')}`.trim() });
        }
      }

      if (accession) {
        uniprot = await fetchUniProtEntry(accession);
        sequence = uniprot.sequence;
        stageDone(job, 'resolve', `${uniprot.accession} · ${uniprot.proteinName || uniprot.entryName} · ${uniprot.length} aa`);
      } else if (pdbId) {
        stageDone(job, 'resolve', `Estructura experimental ${pdbId}`);
      } else {
        stageDone(job, 'resolve', cls.translated
          ? `CDS traducida: ${cls.translated.dnaLength} nt → ${sequence.length} aa`
          : `Secuencia de ${sequence.length} aa sin accesión conocida`);
      }

      /* — Etapa 2: obtener coordenadas reales — */
      stageStart(job, 'fetch');
      let fetched = null;
      let source = null;

      if (pdbId) {
        fetched = await fetchRcsb(pdbId);
        source = {
          provider: 'rcsb',
          label: `RCSB PDB ${pdbId}`,
          detail: [fetched.method, fetched.resolution ? `${fetched.resolution} Å` : ''].filter(Boolean).join(' · ') || 'Estructura experimental',
          url: fetched.url,
          experimental: true,
        };
      } else if (accession) {
        try {
          const af = await fetchAlphaFold(accession);
          fetched = af;
          source = {
            provider: 'alphafold',
            label: `AlphaFold DB · ${accession}`,
            detail: `Modelo ${af.modelVersion || 'v4'}${af.globalPlddt != null ? ` · pLDDT global ${af.globalPlddt.toFixed(1)}` : ''}`,
            url: af.url,
            experimental: false,
          };
          if (!sequence && af.sequence) sequence = af.sequence;
          job.modelVersion = af.modelVersion || '';
        } catch (afError) {
          job.log.push({ t: Date.now(), text: `AlphaFold DB: ${afError.message}. Probando ESMFold.` });
          if (!sequence) throw afError;
          const esm = await fetchEsmFold(sequence, (note) => stageStart(job, 'fetch', note));
          fetched = esm;
          source = { provider: 'esmfold', label: esm.engine, detail: 'Predicción de novo a partir de la secuencia', url: esm.url, experimental: false };
        }
      } else {
        const esm = await fetchEsmFold(sequence, (note) => stageStart(job, 'fetch', note));
        fetched = esm;
        source = { provider: 'esmfold', label: esm.engine, detail: 'Predicción de novo a partir de la secuencia', url: esm.url, experimental: false };
      }
      stageDone(job, 'fetch', `${(fetched.pdbText.length / 1024).toFixed(0)} KB desde ${source.label}`);

      await finishStructure(job, {
        pdbText: fetched.pdbText,
        source,
        sequence,
        uniprot,
        meta: {
          source: source.provider,
          sourceLabel: source.label,
          id: accession || pdbId || (uniprot?.accession) || options.label || 'secuencia',
          url: source.url,
          organism: uniprot?.organism || fetched.organism || '',
          description: uniprot?.proteinName || fetched.title || fetched.description || '',
        },
        modelVersion: job.modelVersion || fetched.modelVersion || '',
      });
      if (options.referencePdb) {
        state.compareTarget = '';
        state.activeTab = 'compare';
        try {
          const comparison = global.SynBioFoldStudioStructure.superposeStructures(state.pdbText, options.referencePdb, { byPosition: true });
          state.comparison = { ...comparison, referenceLabel: options.referenceLabel };
          if (comparison.ok) {
            state.compareOverlayPdb = alignReferencePdb(options.referencePdb, comparison);
            state.compareOverlayOn = true;
          }
        } catch (error) {
          state.comparison = { ok: false, error: error.message };
        }
      }
    });
  }

  function importPdb(file) {
    if (!file) return;
    const plddt = state.importPlddt;
    return runJob(file.name, 'archivo', async (job) => {
      stageStart(job, 'resolve');
      if (!/\.(pdb|ent)$/i.test(file.name)) throw new Error('Selecciona un archivo .pdb o .ent.');
      if (file.size > 16 * 1024 * 1024) throw new Error('El límite de importación es de 16 MiB por archivo.');
      stageDone(job, 'resolve', file.name);
      stageStart(job, 'fetch', 'Leyendo el PDB local');
      const pdbText = await file.text();
      stageDone(job, 'fetch', `${(file.size / 1024).toFixed(1)} KB · archivo local`);
      const id = file.name.replace(/\.(pdb|ent)$/i, '');
      const source = { provider: 'local', label: 'PDB local', detail: plddt ? 'Campo B interpretado como pLDDT' : 'Campo B interpretado como factor B' };
      await finishStructure(job, { pdbText, source, plddt, meta: { source: source.provider, sourceLabel: source.label, id } });
    });
  }

  function openExample() {
    return runJob('1BRS · Ensamblaje 1', 'ejemplo', async (job) => {
      stageStart(job, 'resolve');
      const source = { provider: 'rcsb', label: 'RCSB PDB · Ejemplo local', detail: 'Ensamblaje biológico 1 · Difracción de rayos X · 2,00 Å' };
      const meta = {
        source: source.provider,
        sourceLabel: source.label,
        id: '1BRS',
        description: 'Complejo barnasa–barstar',
        url: 'https://www.rcsb.org/structure/1BRS',
      };
      stageDone(job, 'resolve', meta.description);
      stageStart(job, 'fetch', 'Abriendo el ejemplo incluido en SynBio Studio');
      const response = await fetch('assets/fold-1brs-assembly.pdb');
      if (!response.ok) throw new Error('No se pudo abrir el archivo 1BRS incluido en la aplicación.');
      const pdbText = await response.text();
      stageDone(job, 'fetch', 'Coordenadas de Buckle, Schreiber y Fersht · RCSB PDB');
      await finishStructure(job, { pdbText, source, meta, plddt: false });
    });
  }

  /* ══ §4 — VISOR 3D LOCAL ═════════════════════════════════════════════════ */

  function plddtColor(value) {
    const v = Number.isFinite(value) && value > 0 && value <= 1 && state.report?.structure?.fractionalPlddt ? value * 100 : value;
    const band = Core.bandFor(v);
    return band ? band.color : '#8b949e';
  }

  function atomKey(atom) {
    return Explorer.key((atom.chain || '').trim(), atom.resi, (atom.icode || '').trim());
  }

  function alignReferencePdb(pdb, { rotation, centroidA, centroidB }) {
    // La superposición gira A hacia B. Dibuja B en el sistema de A con la rotación inversa.
    return pdb.split(/\r?\n/).map((line) => {
      if (!/^(ATOM  |HETATM)/.test(line)) return line;
      const point = [30, 38, 46].map((offset) => parseFloat(line.slice(offset, offset + 8)));
      if (!point.every(Number.isFinite)) return line;
      const delta = point.map((value, index) => value - centroidB[index]);
      const coordinates = centroidA.map((value, column) => (value + delta.reduce((sum, d, row) => sum + d * rotation[row][column], 0)).toFixed(3).padStart(8));
      return line.slice(0, 30) + coordinates.join('') + line.slice(54);
    }).join('\n');
  }

  function syncCompareOverlay() {
    const viewer = state.viewer;
    if (!viewer) return;
    const show = state.activeTab === 'compare' && state.compareOverlayOn && state.compareOverlayPdb;
    if (show && !state.compareOverlayModel) {
      state.compareOverlayModel = viewer.addModel(state.compareOverlayPdb, 'pdb');
      applyStyle(viewer);
    } else if (!show && state.compareOverlayModel) {
      viewer.removeModel(state.compareOverlayModel);
      state.compareOverlayModel = null;
      viewer.render();
    }
  }

  function explorerSelection() {
    const explorer = state.explorer;
    if (!explorer?.selection.length) return null;
    const keys = new Set(explorer.selection.map((i) => Explorer.keyOf(explorer.residues[i])));
    return { model: 0, predicate: (atom) => keys.has(atomKey(atom)) };
  }

  function applyStyle(viewer) {
    if (!viewer) return;
    viewer.setStyle({}, {});
    const hasPlddt = !!state.report?.structure?.hasPlddt;
    const colorBy = state.color === 'plddt' && !hasPlddt ? 'chain' : state.color;

    const domByRes = new Map();
    const chainPalette = ['#b9a6ff', '#72e9d3', '#f9a8d4', '#93c5fd', '#fdba74', '#c4ed91'];
    const chainColors = new Map([...state.explorer.chains.keys()].map((chain, index) => [chain, chainPalette[index % chainPalette.length]]));
    (state.report?.deep?.domains || []).forEach((d, idx) => {
      const palette = ['#58a6ff', '#3fb950', '#d29922', '#f778ba', '#a371f7'];
      for (let r = d.start; r <= d.end; r += 1) domByRes.set(r, palette[idx % palette.length]);
    });
    const colorSpec = () => {
      if (colorBy === 'plddt') return { colorfunc: (atom) => plddtColor(atom.b) };
      if (colorBy === 'sasa') {
        return {
          colorfunc: (atom) => {
            const rsa = state.explorer.sasa.get(atomKey(atom))?.rsa ?? 0.35;
            if (rsa < 0.2) return '#1f6feb';
            if (rsa < 0.5) return '#58a6ff';
            return '#ff7b72';
          },
        };
      }
      if (colorBy === 'hydro') {
        return {
          colorfunc: (atom) => {
            const aa = Core.THREE_TO_ONE?.[String(atom.resn || '').toUpperCase()];
            const h = Core.HYDROPATHY?.[aa] ?? 0;
            if (h >= 1.8) return '#ffa657';
            if (h <= -1.5) return '#58a6ff';
            return '#8b949e';
          },
        };
      }
      if (colorBy === 'domain') return { colorfunc: (atom) => domByRes.get(atom.resi) || '#58a6ff' };
      if (colorBy === 'chain') return { colorfunc: (atom) => chainColors.get((atom.chain || '').trim()) || '#a0afc6' };
      if (colorBy === 'ss') return { colorscheme: 'ssPyMOL' };
      return { color: 'spectrum' };
    };

    if (state.style === 'cartoon') {
      viewer.setStyle({}, { cartoon: { ...colorSpec(), thickness: 0.4, arrows: true } });
    } else if (state.style === 'stick') {
      viewer.setStyle({}, { stick: { radius: 0.14, ...colorSpec() } });
    } else if (state.style === 'sphere') {
      viewer.setStyle({}, { sphere: { scale: 0.32, ...colorSpec() } });
    } else if (state.style === 'trace') {
      viewer.setStyle({}, { cartoon: { ...colorSpec(), style: 'trace', thickness: 0.25 } });
    }

    if (state.showSidechains) {
      viewer.addStyle({ atom: ['CA', 'C', 'N', 'O'], invert: true }, { stick: { radius: 0.09, colorscheme: 'default' } });
    }

    // Resalta la región o el conjunto de residuos seleccionados
    const selected = explorerSelection();
    if (state.highlight || selected) {
      const sel = selected || (state.highlight.residues
        ? { resi: state.highlight.residues }
        : { resi: `${state.highlight.start}-${state.highlight.end}` });
      viewer.addStyle(
        sel,
        { stick: { radius: 0.22, color: '#fbbf24' }, cartoon: { color: '#fbbf24', thickness: 0.7 } },
      );
      if (selected) viewer.addStyle({ ...selected, atom: 'CA' }, { sphere: { scale: 0.55, color: '#fbbf24' } });
    }
    viewer.removeAllShapes();
    const [a, b] = (state.explorer?.selection || []).map((i) => state.explorer.residues[i]);
    if (a && b) viewer.addCylinder({ start: a, end: b, radius: 0.12, color: '#fbbf24', dashed: true });
    if (state.compareOverlayModel) viewer.setStyle({ model: state.compareOverlayModel }, { cartoon: { color: '#e5a9ff', opacity: 0.55 } });
    viewer.render();
  }

  function syncViewer() {
    const host = $('#foldStudioViewer');
    if (!host || !state.pdbText || state.viewerPdb === state.pdbText) return;
    const Mol = global.SynBioMolLibrary;
    if (!Mol?.createViewer) {
      host.innerHTML = '<div class="fold-empty">Visor molecular local no disponible (vendor/3dmol.min.js no cargó).</div>';
      return;
    }
    try {
      if (!state.viewer) {
        host.innerHTML = '';
        state.viewer = Mol.createViewer(host, { backgroundColor: '#090f1b', antialias: true });
      }
      const viewer = state.viewer;
      viewer.clear();
      state.compareOverlayModel = null;
      viewer.addModel(state.pdbText, 'pdb', { altLoc: 'A', keepH: false });
      applyStyle(viewer);
      viewer.zoomTo();
      viewer.render();
      viewer.resize();

      // Hover real sobre residuos: muestra pLDDT del átomo bajo el cursor
      viewer.setHoverable({}, true, (atom) => {
        if (!atom) return;
        const bVal = Number.isFinite(atom.b) ? (state.report?.structure?.fractionalPlddt && atom.b <= 1 ? atom.b * 100 : atom.b) : null;
        const label = `${atom.resn || ''} ${atom.resi ?? ''}${atom.chain ? ` · ${atom.chain}` : ''}${bVal != null && state.report?.structure?.hasPlddt ? ` · pLDDT ${bVal.toFixed(1)}` : ''}`;
        viewer.removeAllLabels();
        viewer.addLabel(label.trim(), { position: atom, fontSize: 11, backgroundColor: '#161b22', fontColor: '#e6edf3', borderThickness: 0 });
        viewer.render();
      }, () => { viewer.removeAllLabels(); viewer.render(); });

      const indexByAtom = new Map(state.explorer.residues.map((r) => [Explorer.keyOf(r), r.index]));
      viewer.setClickable({}, true, (atom) => {
        const index = indexByAtom.get(atomKey(atom));
        if (index !== undefined) chooseResidue(index);
      });
      state.viewerPdb = state.pdbText;
    } catch (error) {
      host.innerHTML = `<div class="fold-empty">No se pudo iniciar el visor 3D: ${esc(error.message)}</div>`;
      state.viewer = null;
    }
  }

  /* ══ §5 — RENDER ═════════════════════════════════════════════════════════ */

  function renderConfidenceProfile() {
    const conf = state.report?.confidence;
    if (!conf?.available) return '<div class="fold-empty">Esta estructura no trae pLDDT por residuo (es experimental o el archivo no lo incluye). Las métricas geométricas siguen siendo válidas.</div>';
    const profile = conf.profile;
    const width = 1000;
    const height = 150;
    const step = width / Math.max(1, profile.length - 1);
    const points = profile.map((p, i) => `${(i * step).toFixed(1)},${(height - (p.value / 100) * height).toFixed(1)}`).join(' ');
    const bands = [
      { y: height - (90 / 100) * height, color: '#0053D6', label: '90' },
      { y: height - (70 / 100) * height, color: '#65CBF3', label: '70' },
      { y: height - (50 / 100) * height, color: '#FFDB13', label: '50' },
    ];
    return `
      <div class="fold-profile">
        <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" class="fold-profile-svg">
          ${bands.map((b) => `<line x1="0" y1="${b.y.toFixed(1)}" x2="${width}" y2="${b.y.toFixed(1)}" stroke="${b.color}" stroke-width="1" stroke-dasharray="6 6" opacity="0.5"/>`).join('')}
          ${conf.lowSegments.map((seg) => {
            const i0 = profile.findIndex((p) => p.resSeq === seg.start);
            const i1 = profile.findIndex((p) => p.resSeq === seg.end);
            if (i0 < 0 || i1 < 0) return '';
            return `<rect x="${(i0 * step).toFixed(1)}" y="0" width="${((i1 - i0) * step).toFixed(1)}" height="${height}" fill="#ff7d45" opacity="0.12"/>`;
          }).join('')}
          <polyline points="${points}" fill="none" stroke="#58a6ff" stroke-width="1.6"/>
        </svg>
        <div class="fold-profile-axis">
          <span>${profile[0]?.resSeq ?? 1}</span>
          <span>pLDDT por residuo (0–100)</span>
          <span>${profile[profile.length - 1]?.resSeq ?? profile.length}</span>
        </div>
      </div>`;
  }

  function renderStructureTab() {
    const r = state.report;
    if (!r) return '';
    const g = r.geometry;
    const ss = r.secondaryStructure;
    const conf = r.confidence;
    return `
      <div class="fold-grid">
        <section class="fold-card">
          <h4>Confianza del modelo</h4>
          ${conf.available ? `
            <div class="fold-big">${conf.mean.toFixed(1)}<small>pLDDT medio</small></div>
            <div class="fold-kv"><span>Mediana</span><b>${conf.median.toFixed(1)}</b></div>
            <div class="fold-kv"><span>Rango</span><b>${conf.min.toFixed(1)} – ${conf.max.toFixed(1)}</b></div>
            <div class="fold-bands">
              ${conf.bands.map((b) => `
                <div class="fold-band" title="${esc(b.note)}">
                  <span class="fold-band-dot" style="background:${b.color}"></span>
                  <span class="fold-band-label">${esc(b.label)}</span>
                  <span class="fold-band-bar"><i style="width:${b.percent.toFixed(1)}%;background:${b.color}"></i></span>
                  <span class="fold-band-pct">${b.percent.toFixed(1)}%</span>
                </div>`).join('')}
            </div>` : '<div class="fold-empty">No hay pLDDT disponible para esta estructura.</div>'}
        </section>

        <section class="fold-card">
          <h4>Geometría medida</h4>
          <div class="fold-kv"><span>Residuos modelados</span><b>${r.structure.residueCount}</b></div>
          <div class="fold-kv"><span>Cadenas</span><b>${r.structure.chainCount} (${esc(r.structure.chains.join(', '))})</b></div>
          <div class="fold-kv"><span>Radio de giro</span><b>${num(g.radiusOfGyration)} Å</b></div>
          <div class="fold-kv"><span>Dimensión máxima</span><b>${num(g.maxSpan)} Å</b></div>
          <div class="fold-kv"><span>Contactos Cα (8 Å)</span><b>${g.contactCount}</b></div>
          <div class="fold-kv"><span>Contactos por residuo</span><b>${num(g.contactsPerResidue)}</b></div>
          <div class="fold-kv" title="Plaxco et al. 1998: correlaciona con la velocidad de plegamiento"><span>Orden de contacto rel.</span><b>${num(g.relativeContactOrder, 4)}</b></div>
          ${r.gaps.length ? `<div class="fold-warn">${r.gaps.length} hueco(s) de numeración: ${r.gaps.slice(0, 3).map((x) => `${x.from}→${x.to}`).join(', ')}</div>` : ''}
        </section>

        <section class="fold-card">
          <h4>Estructura secundaria</h4>
          <div class="fold-note">${esc(ss.method)}</div>
          <div class="fold-ss-bar">
            <i class="h" style="width:${(ss.helixFraction * 100).toFixed(1)}%" title="Hélice"></i>
            <i class="e" style="width:${(ss.sheetFraction * 100).toFixed(1)}%" title="Hebra"></i>
            <i class="c" style="width:${(ss.coilFraction * 100).toFixed(1)}%" title="Loop"></i>
          </div>
          <div class="fold-kv"><span>Hélice α</span><b>${(ss.helixFraction * 100).toFixed(1)}%</b></div>
          <div class="fold-kv"><span>Hebra β</span><b>${(ss.sheetFraction * 100).toFixed(1)}%</b></div>
          <div class="fold-kv"><span>Loop / coil</span><b>${(ss.coilFraction * 100).toFixed(1)}%</b></div>
          <div class="fold-kv"><span>Clase</span><b>${esc(r.foldClass.label)}</b></div>
          <div class="fold-kv"><span>Segmentos</span><b>${ss.segments.length}</b></div>
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Perfil de confianza por residuo</h4>
          ${renderConfidenceProfile()}
        </section>
      </div>`;
  }

  function renderConfidenceTab() {
    const r = state.report;
    const conf = r?.confidence;
    if (!conf?.available) return '<div class="fold-empty">Sin pLDDT por residuo en esta estructura.</div>';
    return `
      <div class="fold-stack">
        <section class="fold-card fold-card-wide">
          <h4>Regiones de baja confianza (pLDDT &lt; 70, ≥5 residuos)</h4>
          ${conf.lowSegments.length ? `
            <table class="fold-table">
              <thead><tr><th>Cadena</th><th>Desde</th><th>Hasta</th><th>Residuos</th><th>pLDDT medio</th><th></th></tr></thead>
              <tbody>
                ${conf.lowSegments.map((s) => `
                  <tr>
                    <td>${esc(s.chain)}</td><td>${s.start}</td><td>${s.end}</td><td>${s.length}</td>
                    <td><span class="fold-pill" style="background:${plddtColor(s.mean)}22;color:${plddtColor(s.mean)}">${s.mean.toFixed(1)}</span></td>
                    <td><button type="button" class="fold-btn tiny" data-fold-highlight="${s.start}:${s.end}">Ver en 3D</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>` : '<div class="fold-ok">No hay tramos largos de baja confianza: el modelo es consistente en toda su longitud.</div>'}
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Mapa de confianza residuo a residuo</h4>
          <div class="fold-heat">
            ${conf.profile.map((p) => `<i style="background:${plddtColor(p.value)}" title="${p.aa}${p.resSeq}: ${p.value.toFixed(1)}"></i>`).join('')}
          </div>
          <div class="fold-legend">
            ${Core.PLDDT_BANDS.map((b) => `<span><i style="background:${b.color}"></i>${esc(b.label)} (${b.min}–${b.max})</span>`).join('')}
          </div>
        </section>
      </div>`;
  }

  function renderSequenceTab() {
    const r = state.report;
    if (!r) return '';
    const p = r.properties;
    const conf = r.confidence;
    const seq = r.structure.sequence;
    const u = state.uniprot;
    return `
      <div class="fold-grid">
        <section class="fold-card">
          <h4>Propiedades fisicoquímicas</h4>
          <div class="fold-note">Calculadas sobre la secuencia real (${p.length} aa)</div>
          <div class="fold-kv"><span>Masa molecular</span><b>${(p.molecularWeight / 1000).toFixed(2)} kDa</b></div>
          <div class="fold-kv"><span>pI teórico</span><b>${num(p.isoelectricPoint)}</b></div>
          <div class="fold-kv"><span>Carga neta a pH 7</span><b>${num(p.chargeAtPh7)}</b></div>
          <div class="fold-kv" title="Kyte &amp; Doolittle 1982"><span>GRAVY</span><b>${num(p.gravy, 3)}</b></div>
          <div class="fold-kv" title="Ikai 1980"><span>Índice alifático</span><b>${num(p.aliphaticIndex, 1)}</b></div>
          <div class="fold-kv"><span>Aromaticidad</span><b>${(p.aromaticity * 100).toFixed(1)}%</b></div>
        </section>

        <section class="fold-card">
          <h4>Cuantificación y plegado</h4>
          <div class="fold-note">Gill &amp; von Hippel 1989</div>
          <div class="fold-kv"><span>ε280 reducido</span><b>${p.extinction.reduced} M⁻¹cm⁻¹</b></div>
          <div class="fold-kv"><span>ε280 con cistinas</span><b>${p.extinction.oxidized} M⁻¹cm⁻¹</b></div>
          <div class="fold-kv"><span>A280 al 0.1%</span><b>${num(p.extinction.a280Reduced, 3)}</b></div>
          <div class="fold-kv"><span>Cisteínas</span><b>${p.cysteines}${p.extinction.cystines ? ` (hasta ${p.extinction.cystines} puentes)` : ''}</b></div>
          <div class="fold-kv"><span>Prolinas</span><b>${p.prolines}</b></div>
          <div class="fold-kv"><span>Carga K+R / D+E</span><b>${p.positiveResidues} / ${p.negativeResidues}</b></div>
        </section>

        ${u ? `
        <section class="fold-card">
          <h4>Anotación UniProt real</h4>
          <div class="fold-kv"><span>Accesión</span><b>${esc(u.accession)}${u.reviewed ? ' · revisada' : ''}</b></div>
          <div class="fold-kv"><span>Proteína</span><b>${esc(u.proteinName || u.entryName)}</b></div>
          <div class="fold-kv"><span>Organismo</span><b><i>${esc(u.organism)}</i></b></div>
          ${u.genes.length ? `<div class="fold-kv"><span>Genes</span><b>${esc(u.genes.join(', '))}</b></div>` : ''}
          <div class="fold-kv"><span>Estructuras PDB</span><b>${u.pdbRefs.length}</b></div>
          ${u.pdbRefs.length ? `<div class="fold-chiprow">${u.pdbRefs.slice(0, 10).map((ref) => `<button type="button" class="fold-chip" data-fold-pdb="${esc(ref.id)}" title="${esc(ref.method)} ${esc(ref.resolution)}">${esc(ref.id)}</button>`).join('')}</div>` : ''}
        </section>` : ''}

        <section class="fold-card fold-card-wide">
          <h4>Secuencia modelada${conf.available ? ' (coloreada por pLDDT)' : ''}</h4>
          <div class="fold-seq">
            ${seq.split('').map((aa, i) => {
              const p0 = conf.available ? conf.profile[i] : null;
              const color = p0 ? plddtColor(p0.value) : '#8b949e';
              const resSeq = p0?.resSeq ?? i + 1;
              return `<span style="color:${color}" title="${aa}${resSeq}${p0 ? ` · pLDDT ${p0.value.toFixed(1)}` : ''}">${aa}</span>`;
            }).join('')}
          </div>
          ${r.sequenceMatch && !r.sequenceMatch.identical ? `<div class="fold-warn">La estructura cubre ${r.sequenceMatch.modelled} de ${r.sequenceMatch.reference} residuos (${(r.sequenceMatch.coverage * 100).toFixed(1)}% de la secuencia de referencia).</div>` : ''}
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Composición de aminoácidos</h4>
          <div class="fold-comp">
            ${p.composition.map((c) => `
              <div class="fold-comp-item" title="${esc(c.name)}">
                <span class="fold-comp-aa">${c.residue}</span>
                <span class="fold-comp-bar"><i style="height:${Math.min(100, c.percent * 8).toFixed(1)}%"></i></span>
                <span class="fold-comp-val">${c.percent.toFixed(1)}</span>
              </div>`).join('')}
          </div>
        </section>
      </div>`;
  }

  function renderSurfaceTab() {
    const r = state.report;
    const d = r?.deep;
    if (!d) return '<div class="fold-empty">Sin análisis atómico completo disponible.</div>';
    const s = d.sasa;
    const pockets = d.pockets || [];
    return `
      <div class="fold-grid">
        <section class="fold-card">
          <h4>Superficie accesible (SASA)</h4>
          <div class="fold-note">Shrake &amp; Rupley · sonda 1.4 Å (radios de Bondi)</div>
          <div class="fold-big">${(s.total / 1000).toFixed(2)}<small>×10³ Å² totales</small></div>
          <div class="fold-kv"><span>Superficie apolar</span><b>${s.apolar.toFixed(0)} Å² (${(s.apolarFraction * 100).toFixed(1)}%)</b></div>
          <div class="fold-kv"><span>Superficie polar</span><b>${s.polar.toFixed(0)} Å² (${(s.polarFraction * 100).toFixed(1)}%)</b></div>
          <div class="fold-kv"><span>Residuos enterrados (RSA &lt; 20%)</span><b>${s.buriedCount} (${(s.buriedFraction * 100).toFixed(1)}%)</b></div>
          <div class="fold-kv"><span>Residuos expuestos (RSA &gt; 50%)</span><b>${s.exposedCount}</b></div>
        </section>

        <section class="fold-card">
          <h4>Dominios compactos</h4>
          <div class="fold-note">Segmentación por mínima densidad de contactos cruzados</div>
          ${(d.domains || []).map((dom) => `
            <div class="fold-kv">
              <span><b>${esc(dom.id)}</b> · ${dom.start}–${dom.end} (${dom.length} aa)</span>
              <button type="button" class="fold-btn tiny" data-fold-highlight="${dom.start}:${dom.end}">Ver en 3D</button>
            </div>`).join('')}
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Cavidades y bolsillos detectados (${pockets.length})</h4>
          <div class="fold-note">Escaneo geométrico 3D proteína–disolvente–proteína (criterio LIGSITE, malla 2.0 Å)</div>
          ${pockets.length ? `
            <table class="fold-table">
              <thead><tr><th>ID</th><th>Volumen</th><th>Cierre</th><th>Hidropatía</th><th>pLDDT</th><th>Residuos del bolsillo</th><th></th></tr></thead>
              <tbody>
                ${pockets.map((p) => `
                  <tr>
                    <td><b>${esc(p.id)}</b></td>
                    <td>${p.volume.toFixed(0)} Å³</td>
                    <td>${(p.enclosure * 100).toFixed(0)}%</td>
                    <td>${p.hydropathy.toFixed(2)}</td>
                    <td>${p.meanPlddt != null ? p.meanPlddt.toFixed(1) : '—'}</td>
                    <td class="fold-mono">${p.liningResidues.slice(0, 10).map((x) => `${x.aa}${x.resSeq}`).join(' ')}${p.liningCount > 10 ? ` +${p.liningCount - 10}` : ''}</td>
                    <td><button type="button" class="fold-btn tiny" data-fold-residues="${p.liningResidues.map((x) => x.resSeq).join(',')}">Enfocar 3D</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>` : '<div class="fold-empty">No se detectaron cavidades internas mayores de 32 Å³.</div>'}
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Exposición relativa por residuo (RSA, escala Tien 2013)</h4>
          <div class="fold-heat">
            ${s.perResidue.map((x) => {
              const col = x.state === 'buried' ? '#1f6feb' : x.state === 'exposed' ? '#ff7b72' : '#58a6ff';
              return `<i style="background:${col}" title="${x.aa}${x.resSeq}: ${x.sasa.toFixed(0)} Å² (RSA ${(x.rsa * 100).toFixed(0)}% · ${x.state})"></i>`;
            }).join('')}
          </div>
          <div class="fold-legend">
            <span><i style="background:#1f6feb"></i>Enterrado (&lt;20%)</span>
            <span><i style="background:#58a6ff"></i>Intermedio (20–50%)</span>
            <span><i style="background:#ff7b72"></i>Expuesto (&gt;50%)</span>
          </div>
        </section>
      </div>`;
  }

  function renderEngineeringTab() {
    const r = state.report;
    const d = r?.deep;
    if (!d) return '<div class="fold-empty">Sin análisis de ingeniería disponible.</div>';
    const ss = d.disulfides;
    const sb = d.saltBridges || [];
    const eng = d.engineering || {};
    return `
      <div class="fold-grid">
        <section class="fold-card">
          <h4>Puentes disulfuro en coordenadas</h4>
          <div class="fold-kv"><span>Formados (Sγ–Sγ ≤ 2.35 Å)</span><b>${ss.formed.length}</b></div>
          <div class="fold-kv"><span>Cisteínas libres</span><b>${ss.unpaired.length}${ss.unpaired.length ? ` (${ss.unpaired.map((u) => `Cys${u.resSeq}`).join(', ')})` : ''}</b></div>
          ${ss.formed.map((f) => `
            <div class="fold-kv">
              <span>Cys${f.resA}–Cys${f.resB} (${(f.distanceSG || f.distanceCA).toFixed(2)} Å${f.chi3 != null ? `, χ3 ${f.chi3.toFixed(0)}°` : ''})</span>
              <button type="button" class="fold-btn tiny" data-fold-residues="${f.resA},${f.resB}">3D</button>
            </div>`).join('')}
        </section>

        <section class="fold-card">
          <h4>Truncado y puntos de fusión / split</h4>
          <div class="fold-kv"><span>Recorte N-terminal sugerido</span><b>${eng.nTermTrim ? `${eng.nTermTrim.from}–${eng.nTermTrim.to} (${eng.nTermTrim.length} aa)` : 'Ninguno (estructurado)'}</b></div>
          <div class="fold-kv"><span>Recorte C-terminal sugerido</span><b>${eng.cTermTrim ? `${eng.cTermTrim.from}–${eng.cTermTrim.to} (${eng.cTermTrim.length} aa)` : 'Ninguno (estructurado)'}</b></div>
          <div class="fold-note" style="margin-top:8px;">Loops expuestos aptos para insertar etiqueta o partir proteína:</div>
          <div class="fold-chiprow">
            ${(eng.splitSites || []).map((s) => `<button type="button" class="fold-chip" data-fold-residues="${s.resSeq}" title="RSA ${(s.rsa * 100).toFixed(0)}% · score ${s.score}">${s.aa}${s.resSeq} (RSA ${(s.rsa * 100).toFixed(0)}%)</button>`).join('') || '<span class="fold-note">Sin loops internos claramente expuestos.</span>'}
          </div>
        </section>

        <section class="fold-card fold-card-wide">
          <h4>Candidatos para ingeniería de disulfuros (termoestabilización de novo)</h4>
          <div class="fold-note">Criterio geométrico de Craig &amp; Dombkowski (2013): Cβ–Cβ 3.4–4.5 Å, Cα–Cα 4.4–6.5 Å, separación ≥ 8 residuos</div>
          ${ss.candidates.length ? `
            <table class="fold-table">
              <thead><tr><th>Mutación doble</th><th>Separación</th><th>Cβ–Cβ</th><th>Cα–Cα</th><th>Score</th><th></th></tr></thead>
              <tbody>
                ${ss.candidates.map((c) => `
                  <tr>
                    <td><b>${esc(c.mutation)}</b></td>
                    <td>${c.separation} aa</td>
                    <td>${c.distanceCB.toFixed(2)} Å</td>
                    <td>${c.distanceCA.toFixed(2)} Å</td>
                    <td><span class="fold-pill">${c.score}/100</span></td>
                    <td><button type="button" class="fold-btn tiny" data-fold-residues="${c.resA},${c.resB}">Ver par en 3D</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>` : '<div class="fold-empty">Ningún par cumple simultáneamente las distancias Cβ–Cβ y Cα–Cα óptimas.</div>'}
        </section>

        <section class="fold-card">
          <h4>Puentes salinos (${sb.length})</h4>
          <div class="fold-note">Pares iónicos K/R/H ↔ D/E a ≤ 4.0 Å</div>
          ${sb.slice(0, 10).map((b) => `
            <div class="fold-kv">
              <span>${b.posAA}${b.posRes} (${b.posAtom}) ↔ ${b.negAA}${b.negRes} (${b.negAtom})</span>
              <b>${b.distance.toFixed(2)} Å</b>
            </div>`).join('') || '<div class="fold-empty">Sin puentes salinos a ≤ 4.0 Å.</div>'}
        </section>

        <section class="fold-card">
          <h4>Parches hidrofóbicos de superficie (${(eng.surfacePatches || []).length})</h4>
          <div class="fold-note">Agrupaciones de residuos apolares expuestos (&le; 8.5 Å)</div>
          ${(eng.surfacePatches || []).map((p) => `
            <div class="fold-kv">
              <span>${p.residues.join(', ')} (${p.area.toFixed(0)} Å²)</span>
              <button type="button" class="fold-btn tiny" data-fold-highlight="${p.start}:${p.end}">3D</button>
            </div>`).join('') || '<div class="fold-ok">Sin parches hidrofóbicos expuestos de riesgo.</div>'}
        </section>
      </div>`;
  }

  function renderQualityTab() {
    const r = state.report;
    const d = r?.deep;
    if (!d) return '<div class="fold-empty">Sin análisis de calidad geométrica disponible.</div>';
    const rama = d.ramachandran;
    const clashes = d.clashes;
    const contacts = r.geometry.contacts || [];
    return `
      <div class="fold-grid">
        <section class="fold-card">
          <h4>Geometría de backbone (Ramachandran)</h4>
          <div class="fold-big">${(rama.favoredFraction * 100).toFixed(1)}%<small>región favorecida</small></div>
          <div class="fold-kv"><span>Permitida adicional</span><b>${(rama.allowedFraction * 100).toFixed(1)}%</b></div>
          <div class="fold-kv"><span>Fuera de región (outliers)</span><b>${rama.outliers.length} (${(rama.outlierFraction * 100).toFixed(1)}%)</b></div>
          <div class="fold-kv"><span>Enlaces peptídicos cis (&lt;30°)</span><b>${rama.cisPeptides.length}</b></div>
          <div class="fold-kv"><span>Puentes H de backbone (DSSP)</span><b>${d.dssp?.hbondCount ?? 0}</b></div>
        </section>

        <section class="fold-card">
          <h4>Empaquetamiento y choques estéricos</h4>
          <div class="fold-big">${clashes.clashScore.toFixed(1)}<small>clashscore (por 1000 átomos)</small></div>
          <div class="fold-kv"><span>Átomos pesados analizados</span><b>${d.atomCount}</b></div>
          <div class="fold-kv"><span>Solapamientos &ge; 0.45 Å</span><b>${clashes.count}</b></div>
          ${clashes.worst.slice(0, 4).map((c) => `<div class="fold-kv"><span>${esc(c.resA)}·${esc(c.atomA)} ↔ ${esc(c.resB)}·${esc(c.atomB)}</span><b>${c.distance.toFixed(2)} Å</b></div>`).join('')}
        </section>

        <section class="fold-card">
          <h4>Diagrama de Ramachandran (φ vs ψ)</h4>
          <svg viewBox="-180 -180 360 360" class="fold-square-svg">
            <rect x="-180" y="-180" width="360" height="360" fill="#0d1117"/>
            <line x1="-180" y1="0" x2="180" y2="0" stroke="#30363d" stroke-width="1"/>
            <line x1="0" y1="-180" x2="0" y2="180" stroke="#30363d" stroke-width="1"/>
            ${rama.perResidue.filter((p) => Number.isFinite(p.phi) && Number.isFinite(p.psi)).map((p) => {
              const col = p.region === 'outlier' ? '#f85149' : p.region === 'allowed' ? '#d29922' : '#58a6ff';
              return `<circle cx="${p.phi.toFixed(1)}" cy="${(-p.psi).toFixed(1)}" r="2.8" fill="${col}"><title>${p.aa}${p.resSeq}: φ=${p.phi.toFixed(1)}° ψ=${p.psi.toFixed(1)}° (${p.region})</title></circle>`;
            }).join('')}
          </svg>
          <div class="fold-profile-axis"><span>φ = -180°</span><span>Azul: favorecida · Rojo: outlier</span><span>φ = +180°</span></div>
        </section>

        <section class="fold-card">
          <h4>Contactos Cα dentro de cada cadena</h4>
          <div class="fold-big">${contacts.length}<small>Pares a 8 Å o menos</small></div>
          <button type="button" class="fold-btn tiny" data-fold-tab="explore">Abrir mapa interactivo</button>
        </section>
      </div>`;
  }

  function renderCompareTab() {
    const cmp = state.comparison;
    const pdbChips = (state.uniprot?.pdbRefs || []).slice(0, 8);
    return `
      <div class="fold-stack">
        <section class="fold-card fold-card-wide">
          <h4>Superposición estructural 3D (rotación óptima de Kabsch + TM-score)</h4>
          <div class="fold-note">Compara la estructura actual contra un homólogo experimental de la PDB o una accesión de AlphaFold DB.</div>
          ${cmp?.referenceLabel ? `<div class="fold-note">Plantilla de diseño · ${esc(cmp.referenceLabel)}</div>` : ''}
          ${state.compareOverlayPdb ? `<button type="button" class="fold-btn tiny ${state.compareOverlayOn ? 'active' : ''}" data-fold-action="toggle-overlay" aria-pressed="${state.compareOverlayOn}">Plantilla superpuesta · violeta</button>` : ''}
          <div class="fold-inputbar" style="padding:8px 0;background:transparent;border:0;">
            <input class="fold-input" id="foldCompareInput" value="${esc(state.compareTarget || '')}" placeholder="PDB ID (1EMA, 1GFL) o accesión UniProt (P42212)..." />
            <button type="button" class="fold-btn primary" id="foldCompareRunBtn" ${state.compareBusy ? 'disabled' : ''}>${state.compareBusy ? 'Alineando...' : 'Superponer y medir RMSD'}</button>
          </div>
          ${pdbChips.length ? `<div class="fold-chiprow"><span class="fold-note">Estructuras PDB de esta proteína:</span>${pdbChips.map((ref) => `<button type="button" class="fold-chip" data-fold-compare-quick="${esc(ref.id)}">${esc(ref.id)} (${esc(ref.method || 'PDB')})</button>`).join('')}</div>` : ''}
        </section>

        ${cmp?.ok ? `
          <div class="fold-grid">
            <section class="fold-card">
              <h4>Ajuste global</h4>
              <div class="fold-big">${cmp.rmsd.toFixed(2)} Å<small>RMSD sobre ${cmp.alignedLength} Cα</small></div>
              <div class="fold-kv"><span>TM-score (Zhang &amp; Skolnick)</span><b>${cmp.tmScore.toFixed(3)} ${cmp.sameFold ? '· mismo plegamiento' : '· plegamiento distinto'}</b></div>
              <div class="fold-kv"><span>GDT-TS</span><b>${cmp.gdtTs.toFixed(1)}%</b></div>
              <div class="fold-kv"><span>Identidad de secuencia</span><b>${(cmp.sequenceIdentity * 100).toFixed(1)}%</b></div>
              <div class="fold-kv"><span>Longitudes</span><b>${cmp.lengthA} vs ${cmp.lengthB} aa</b></div>
            </section>
            <section class="fold-card fold-card-wide">
              <h4>Desviación Cα–Cα tras superposición (Å por residuo alineado)</h4>
              <div class="fold-heat">
                ${cmp.perResidue.map((p) => {
                  const col = p.distance < 1.0 ? '#2ea043' : p.distance < 2.5 ? '#58a6ff' : p.distance < 4.0 ? '#d29922' : '#f85149';
                  return `<i style="background:${col}" title="${p.aaA}${p.resA} ↔ ${p.aaB}${p.resB}: ${p.distance.toFixed(2)} Å"></i>`;
                }).join('')}
              </div>
              <div class="fold-legend">
                <span><i style="background:#2ea043"></i>&lt; 1.0 Å</span>
                <span><i style="background:#58a6ff"></i>1.0–2.5 Å</span>
                <span><i style="background:#d29922"></i>2.5–4.0 Å</span>
                <span><i style="background:#f85149"></i>&gt; 4.0 Å (divergente)</span>
              </div>
            </section>
          </div>` : cmp?.error ? `<div class="fold-warn">${esc(cmp.error)}</div>` : ''}
      </div>`;
  }

  function renderTasksTab() {
    const r = state.report;
    if (!r) return '';
    const order = { warning: 0, info: 1 };
    const tasks = [...r.tasks].sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9));
    return `
      <div class="fold-stack">
        <div class="fold-note fold-note-top">
          Tareas derivadas de los números calculados sobre esta estructura. Son guía de diseño
          in silico para el siguiente paso en el Studio, no un protocolo de laboratorio.
        </div>
        ${tasks.map((t) => `
          <section class="fold-task ${t.priority === 'warning' ? 'is-warn' : ''}">
            <div class="fold-task-head">
              <span class="fold-task-icon">${t.priority === 'warning' ? '▲' : '●'}</span>
              <strong>${esc(t.title)}</strong>
            </div>
            <p>${esc(t.detail)}</p>
            <div class="fold-task-actions">
              ${t.region ? `<button type="button" class="fold-btn tiny" data-fold-highlight="${t.region.start}:${t.region.end}">Resaltar ${t.region.start}–${t.region.end} en 3D</button>` : ''}
              ${t.residues?.length ? `<button type="button" class="fold-btn tiny" data-fold-residues="${t.residues.join(',')}">Enfocar ${t.residues.length} residuo(s) en 3D</button>` : ''}
              ${t.action === 'search-pdb' && state.uniprot?.pdbRefs?.length ? `<button type="button" class="fold-btn tiny" data-fold-pdb="${esc(state.uniprot.pdbRefs[0].id)}">Cargar experimental ${esc(state.uniprot.pdbRefs[0].id)}</button>` : ''}
            </div>
          </section>`).join('')}
      </div>`;
  }

  function renderJobsTab() {
    if (!state.jobs.length) return '<div class="fold-empty">Todavía no has lanzado ninguna predicción.</div>';
    return `
      <div class="fold-stack">
        ${state.jobs.map((job) => {
          const elapsed = job.finishedAt ? job.finishedAt - job.startedAt : Date.now() - job.startedAt;
          return `
          <section class="fold-job is-${esc(job.status)}">
            <div class="fold-job-head">
              <strong>${esc(job.input)}</strong>
              <span class="fold-pill">${esc(job.status)}</span>
              <span class="fold-job-time">${(elapsed / 1000).toFixed(1)} s</span>
            </div>
            <div class="fold-job-stages">
              ${job.stages.map((s) => `
                <div class="fold-job-stage is-${esc(s.status)}" title="${esc(s.note)}">
                  <span class="fold-job-dot"></span>
                  <span class="fold-job-label">${esc(s.label)}</span>
                  <span class="fold-job-ms">${s.ms != null ? `${s.ms} ms` : ''}</span>
                </div>`).join('')}
            </div>
            ${job.result ? `<div class="fold-job-result">${job.result.residues} residuos · ${job.result.plddt != null ? `pLDDT ${job.result.plddt.toFixed(1)} · ` : ''}${esc(job.result.fold)} · ${esc(job.result.source)}</div>` : ''}
            ${job.error ? `<div class="fold-warn">${esc(job.error)}</div>` : ''}
            ${job.log.length ? `<details class="fold-job-log"><summary>Registro (${job.log.length})</summary><pre>${job.log.map((l) => `${new Date(l.t).toLocaleTimeString()}  ${esc(l.text)}`).join('\n')}</pre></details>` : ''}
          </section>`;
        }).join('')}
      </div>`;
  }

  function renderCandidates() {
    if (!state.candidates.length) return '';
    return `
      <div class="fold-candidates">
        <div class="fold-note">UniProt devolvió varias coincidencias. Elige la entrada correcta:</div>
        ${state.candidates.map((c) => `
          <button type="button" class="fold-candidate" data-fold-accession="${esc(c.accession)}">
            <strong>${esc(c.accession)}</strong>
            <span>${esc(c.proteinName || c.entryName)}</span>
            <em>${esc(c.organism)} · ${c.length} aa${c.genes ? ` · ${esc(c.genes)}` : ''}</em>
          </button>`).join('')}
      </div>`;
  }

  function renderShell() {
    const r = state.report;
    const pocketsCount = r?.deep?.pockets?.length || 0;
    const tabs = [
      { id: 'explore', label: 'Explorar' },
      { id: 'structure', label: 'Resumen' },
      { id: 'surface', label: `Superficie${pocketsCount ? ` (${pocketsCount})` : ''}` },
      { id: 'engineering', label: 'Ingeniería' },
      { id: 'quality', label: 'Calidad' },
      { id: 'compare', label: 'Comparar 3D' },
      { id: 'assembly', label: 'Interfaces atómicas' },
      { id: 'ligands', label: 'Ligandos y cofactores' },
      { id: 'local-library', label: 'Colección local' },
      { id: 'confidence', label: 'Confianza' },
      { id: 'sequence', label: 'Secuencia' },
      { id: 'tasks', label: `Tareas${r?.tasks?.length ? ` (${r.tasks.length})` : ''}` },
      { id: 'jobs', label: `Trabajos${state.jobs.length ? ` (${state.jobs.length})` : ''}` },
    ];
    const body = !r
      ? `<div class="fold-welcome">
           <div class="fold-hero">
             <div>
               <div class="fold-kicker"><i></i> LABORATORIO ESTRUCTURAL</div>
               <h2>De la secuencia<br>a la <em>estructura.</em></h2>
               <p>Abre un modelo, localiza los residuos que te interesan y mide sus contactos en 3D. Puedes partir de un archivo local, una secuencia o una entrada pública.</p>
               <div class="fold-hero-actions">
                 <button type="button" class="fold-btn primary" data-fold-action="import" ${state.busy ? 'disabled' : ''}>Importar PDB</button>
                 <button type="button" class="fold-btn" data-fold-action="demo" ${state.busy ? 'disabled' : ''}>Explorar ejemplo 1BRS</button>
               </div>
             </div>
             <svg class="fold-hero-art" viewBox="0 0 280 220" fill="none" aria-hidden="true">
               <defs><linearGradient id="foldRibbon"><stop stop-color="#a78bfa"/><stop offset="1" stop-color="#5eead4"/></linearGradient></defs>
               <circle cx="140" cy="110" r="99" stroke="#344063" stroke-dasharray="2 7"/><circle cx="140" cy="110" r="81" stroke="#344063"/><circle cx="140" cy="110" r="55" stroke="#263453"/>
               <path d="M22 110h236M140 5v210" stroke="#344063" stroke-dasharray="3 6"/>
               <path d="M55 169C86 172 76 75 108 62S169 152 192 150 214 52 236 51M53 120C74 113 77 194 106 190s44-133 74-141 28 74 56 75" stroke="url(#foldRibbon)" stroke-width="6" stroke-linecap="round"/>
               <path d="M80 147 127 97 151 116 183 69 210 105" stroke="#e9d5ff" stroke-width="1.5" stroke-dasharray="4 5"/>
               <g fill="#ddf9f5"><circle cx="80" cy="147" r="4"/><circle cx="127" cy="97" r="4"/><circle cx="151" cy="116" r="4"/><circle cx="183" cy="69" r="4"/><circle cx="210" cy="105" r="4"/></g>
             </svg>
           </div>
           <div class="fold-sources">
             <div><strong>01 · Abre una estructura</strong><span>Arrastra un .pdb o .ent a este panel. El archivo se analiza en tu equipo.</span></div>
             <div><strong>02 · Predice o consulta</strong><span>Usa UniProt, AlphaFold DB, RCSB PDB o ESMFold desde el campo superior.</span></div>
             <div><strong>03 · Inspecciona en 3D</strong><span>Salta a un residuo, filtra contactos entre cadenas y exporta los pares a CSV.</span></div>
           </div>
           <div class="fold-examples">
             <span>Entradas rápidas</span>
             ${['P42212', 'P0A7B8', '1EMA', 'MVSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFSYGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK']
               .map((ex) => `<button type="button" class="fold-chip" data-fold-example="${esc(ex)}">${esc(ex.length > 14 ? `GFP (${ex.length} aa, de novo)` : ex)}</button>`).join('')}
             <button type="button" class="fold-chip" data-fold-tab="${state.activeTab === 'jobs' ? 'explore' : 'jobs'}">${state.activeTab === 'jobs' ? 'Cerrar historial' : `Historial · ${state.jobs.length}`}</button>
           </div>
           ${state.activeTab === 'jobs' ? renderJobsTab() : ''}
         </div>`
      : `<div class="fold-split">
           <div class="fold-viewer-wrap">
             <div class="fold-viewer-bar">
               <div class="fold-seg">
                 ${[['cartoon', 'Cartoon'], ['trace', 'Traza'], ['stick', 'Varillas'], ['sphere', 'Esferas']]
                   .map(([id, label]) => `<button type="button" class="${state.style === id ? 'active' : ''}" data-fold-style="${id}">${label}</button>`).join('')}
               </div>
               <div class="fold-seg">
                 ${[['plddt', 'pLDDT'], ['sasa', 'Exposición'], ['hydro', 'Hidropatía'], ['domain', 'Dominios'], ['ss', '2ª'], ['chain', 'Cadena']]
                   .filter(([id]) => id !== 'plddt' || r.structure.hasPlddt)
                   .map(([id, label]) => `<button type="button" class="${state.color === id || (id === 'chain' && state.color === 'plddt' && !r.structure.hasPlddt) ? 'active' : ''}" data-fold-color="${id}">${label}</button>`).join('')}
               </div>
               <button type="button" class="fold-btn tiny ${state.showSidechains ? 'active' : ''}" data-fold-action="sidechains">Cadenas laterales</button>
               <button type="button" class="fold-btn tiny" data-fold-action="reset-view">Centrar</button>
               ${state.highlight || state.explorer?.selection.length ? `<button type="button" class="fold-btn tiny active" data-fold-action="clear-highlight">Quitar resalte</button>` : ''}
             </div>
             <div class="fold-viewer" id="foldStudioViewer"></div>
             <div class="fold-viewer-foot">
               <span>Arrastra para girar · rueda para acercar · pulsa un residuo</span>
               ${state.color === 'plddt' && r.structure.hasPlddt ? `<span class="fold-legend-inline">${Core.PLDDT_BANDS.map((b) => `<i style="background:${b.color}" title="${esc(b.label)}"></i>`).join('')}</span>` : ''}
             </div>
           </div>
           <div class="fold-analysis">
             <nav class="fold-tabs" aria-label="Análisis estructural">
               ${tabs.map((t) => `<button type="button" class="fold-tab ${state.activeTab === t.id ? 'active' : ''}" data-fold-tab="${t.id}" aria-pressed="${state.activeTab === t.id}">${esc(t.label)}</button>`).join('')}
             </nav>
             <div class="fold-tabbody">
               ${state.activeTab === 'explore' ? Explorer.render(state.explorer, r, esc)
                 : state.activeTab === 'structure' ? renderStructureTab()
                 : state.activeTab === 'surface' ? renderSurfaceTab()
                 : state.activeTab === 'engineering' ? renderEngineeringTab()
                 : state.activeTab === 'quality' ? renderQualityTab()
                 : state.activeTab === 'compare' ? renderCompareTab()
                 : ['assembly', 'ligands', 'local-library'].includes(state.activeTab) ? global.FoldStudioLab.render(state.pdbText, state.activeTab)
                 : state.activeTab === 'confidence' ? renderConfidenceTab()
                 : state.activeTab === 'sequence' ? renderSequenceTab()
                 : state.activeTab === 'tasks' ? renderTasksTab()
                 : renderJobsTab()}
             </div>
           </div>
         </div>`;

    const currentJob = state.busy ? state.jobs[0] : null;
    const currentStage = currentJob?.stages.find((s) => s.status === 'running');

    return `
      <div class="tp-header fold-header">
        <span class="fold-mark" aria-hidden="true">⬡</span>
        <span class="tp-title">Fold Studio <small>CORE</small></span>
        ${r ? '<button type="button" class="fold-btn tiny" data-fold-action="protein-design">Diseñar secuencias</button>' : ''}
        <button type="button" class="fold-btn tiny" data-fold-action="focus" aria-pressed="${state.focusMode}" title="Alternar el espacio reservado al panel inferior del IDE">Vista amplia</button>
        ${r ? `
          <details class="fold-export"><summary class="fold-btn">Exportar</summary><div>
            <button type="button" class="fold-btn" data-fold-action="export-pdb">Coordenadas PDB</button>
            <button type="button" class="fold-btn" data-fold-action="export-fasta">Secuencia FASTA</button>
            <button type="button" class="fold-btn" data-fold-action="export-json">Informe JSON</button>
            <button type="button" class="fold-btn" data-fold-action="export-md">Informe Markdown</button>
            <button type="button" class="fold-btn" data-fold-action="to-canvas">Enviar al Studio</button>
          </div></details>` : ''}
        <button class="tp-close" id="foldStudioCloseBtn" title="Volver al editor" aria-label="Cerrar Fold Studio">&times;</button>
      </div>
      <div class="tp-body fold-body">
        <div class="fold-inputbar">
          <select class="fold-select" id="foldModeSelect" aria-label="Tipo de entrada">
            ${[['auto', 'Detectar'], ['sequence', 'Secuencia'], ['accession', 'UniProt'], ['pdb', 'PDB ID']]
              .map(([id, label]) => `<option value="${id}" ${state.mode === id ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
          <textarea class="fold-input" id="foldInput" rows="1" spellcheck="false" aria-label="Secuencia, accesión o nombre de proteína"
            placeholder="UniProt, PDB ID, FASTA o secuencia…">${esc(state.input)}</textarea>
          <button type="button" class="fold-btn primary" id="foldRunBtn" ${state.busy ? 'disabled' : ''}>
            ${state.busy ? 'Procesando…' : 'Resolver estructura'}
          </button>
          <button type="button" class="fold-btn" data-fold-action="import" ${state.busy ? 'disabled' : ''}>Abrir PDB</button>
          <input id="foldPdbFile" type="file" accept=".pdb,.ent" hidden>
          <label class="fold-bfactor" title="Úsalo solo con archivos de predicción que guarden pLDDT en el campo B"><input id="foldImportPlddt" type="checkbox" ${state.importPlddt ? 'checked' : ''}> PDB con pLDDT</label>
        </div>
        ${currentJob ? `<div class="fold-job-status" role="status"><b>${esc(currentStage?.label || 'Preparando análisis')}</b><span>${esc(currentStage?.note || currentJob.input)}</span></div><div class="fold-progress"><i></i></div>` : ''}
        ${state.error ? `<div class="fold-warn fold-warn-top" role="alert">${esc(state.error)}</div>` : ''}
        ${state.candidates.length ? renderCandidates() : ''}
        ${r ? `<div class="fold-run-summary">
          <div><div class="fold-kicker">${esc(state.source.label)}</div><h2 title="${esc(r.meta.description || r.meta.id)}">${esc(r.meta.id)}${r.meta.description ? ` <small>· ${esc(r.meta.description)}</small>` : ''}</h2></div>
          <div class="fold-run-metrics"><span><b>${r.structure.residueCount}</b> residuos</span><span><b>${state.explorer.chains.size}</b> cadenas</span><span><b>${r.confidence.available ? num(r.confidence.mean, 1) : num(r.geometry.radiusOfGyration, 1) + ' Å'}</b> ${r.confidence.available ? 'pLDDT medio' : 'radio de giro'}</span></div>
        </div>` : ''}
        ${body}
        ${r ? `<div class="fold-disclaimer">${esc(state.source.detail)} · Análisis del primer modelo del PDB</div>` : ''}
      </div>`;
  }

  function isOpen() {
    const panel = $('#toolPanelContainer');
    return !!panel && panel.dataset.foldStudioWorkbench === '1';
  }

  function renderIfOpen() {
    if (!isOpen()) return;
    render();
  }

  function render() {
    const panel = $('#toolPanelContainer');
    if (!panel || panel.dataset.foldStudioWorkbench !== '1') return;
    const input = $('#foldInput');
    const caret = input ? input.selectionStart : null;
    const hadFocus = document.activeElement === input;
    const oldTab = $('.fold-tab.active', panel)?.dataset.foldTab;
    const oldTabScroll = $('.fold-tabs', panel)?.scrollLeft || 0;
    const oldScroll = $('.fold-tabbody', panel)?.scrollTop || 0;
    const oldBodyScroll = $('.fold-body', panel)?.scrollTop || 0;
    const template = document.createElement('template');
    template.innerHTML = renderShell();
    const host = $('#foldStudioViewer', template.content);
    const split = $('.fold-split', panel);
    if (host && split) {
      // Actualiza los controles alrededor del canvas sin sacar WebGL del DOM.
      const body = $('.fold-body', panel);
      const nextBody = $('.fold-body', template.content);
      const nextSplit = $('.fold-split', nextBody);
      $('.fold-header', panel).replaceWith($('.fold-header', template.content));
      for (const child of [...body.children]) if (child !== split) child.remove();
      for (const child of [...nextBody.children]) {
        if (child === nextSplit) continue;
        if (child.classList.contains('fold-disclaimer')) body.append(child);
        else split.before(child);
      }
      for (const selector of ['.fold-viewer-bar', '.fold-viewer-foot', '.fold-analysis']) {
        $(selector, split).replaceWith($(selector, nextSplit));
      }
    } else {
      if (host && state.viewerHost) host.replaceWith(state.viewerHost);
      else if (host) state.viewerHost = host;
      panel.replaceChildren(template.content);
    }
    panel.dataset.foldFocus = String(state.focusMode);
    bind(panel);
    $('.fold-tabs', panel)?.scrollTo(oldTabScroll, 0);
    if (oldTab === state.activeTab) $('.fold-tabbody', panel)?.scrollTo(0, oldScroll);
    $('.fold-body', panel)?.scrollTo(0, oldBodyScroll);

    if (hadFocus) {
      const next = $('#foldInput');
      if (next) {
        next.focus();
        if (caret != null) { try { next.setSelectionRange(caret, caret); } catch (_) {} }
      }
    }
    syncViewer();
    syncCompareOverlay();
  }

  /* ══ §6 — ACCIONES Y EXPORTACIÓN ═════════════════════════════════════════ */

  function download(filename, content, mime = 'text/plain') {
    try {
      const blob = new Blob([content], { type: `${mime};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch (error) {
      state.error = `No se pudo exportar: ${error.message}`;
      renderIfOpen();
      return false;
    }
  }

  function handleAction(action) {
    const r = state.report;
    switch (action) {
      case 'toggle-overlay':
        state.compareOverlayOn = !state.compareOverlayOn;
        render();
        break;
      case 'protein-design':
        global._synbioAPI?.openSidebarPanel?.('protein-design');
        void global.ProteinDesignWorkbench?.fromFold();
        break;
      case 'focus':
        state.focusMode = !state.focusMode;
        render();
        try { global._synbioAPI?.relayout?.(); } catch (_) {}
        break;
      case 'demo':
        void openExample();
        break;
      case 'import':
        if (!state.busy) $('#foldPdbFile')?.click();
        break;
      case 'sidechains':
        state.showSidechains = !state.showSidechains;
        applyStyle(state.viewer);
        render();
        break;
      case 'reset-view':
        try { state.viewer?.zoomTo(); state.viewer?.render(); } catch (_) {}
        break;
      case 'clear-highlight':
        state.highlight = null;
        if (state.explorer) state.explorer.selection = [];
        applyStyle(state.viewer);
        render();
        break;
      case 'export-pdb':
        if (state.pdbText) download(`${r?.meta?.id || 'structure'}.pdb`, state.pdbText, 'chemical/x-pdb');
        break;
      case 'export-fasta':
        if (r) download(`${r.meta.id || 'protein'}.fasta`, Core.toFasta(r.structure.sequence, `${r.meta.id} ${r.meta.description}`.trim()));
        break;
      case 'export-json':
        if (r) download(`${r.meta.id || 'protein'}-fold-report.json`, Core.reportToJson(r), 'application/json');
        break;
      case 'export-md':
        if (r) download(`${r.meta.id || 'protein'}-fold-report.md`, Core.reportToMarkdown(r), 'text/markdown');
        break;
      case 'to-canvas':
        sendToStudio();
        break;
      default:
        break;
    }
  }

  function showResidues(indices) {
    const explorer = state.explorer;
    explorer.selection = indices;
    const anchor = explorer.residues[indices.at(-1)];
    explorer.chain = Explorer.chainOf(anchor);
    explorer.page = Math.floor(explorer.chains.get(explorer.chain).indexOf(anchor) / Explorer.PAGE);
    state.activeTab = 'explore';
    state.highlight = null;
    applyStyle(state.viewer);
    state.viewer?.center(explorerSelection());
    renderIfOpen();
  }

  function chooseResidue(index) {
    const explorer = state.explorer;
    const [first] = explorer.selection;
    if (explorer.ruler && explorer.selection.length === 1 && first !== index) showResidues([first, index]);
    else showResidues([index]);
  }

  function bindExplorer(panel) {
    const explorer = state.explorer;
    if (state.activeTab !== 'explore' || !explorer) return;
    Explorer.bindMap($('#foldContactCanvas', panel), explorer, showResidues);
    $$('[data-fold-residue]', panel).forEach((button) => button.addEventListener('click', () => {
      chooseResidue(Number(button.dataset.foldResidue));
      $(`[data-fold-residue="${button.dataset.foldResidue}"]`, panel)?.focus({ preventScroll: true });
    }));
    $$('[data-fold-pair]', panel).forEach((button) => button.addEventListener('click', () => {
      showResidues(button.dataset.foldPair.split(',').map(Number));
    }));
    $$('select[data-fold-explore]', panel).forEach((select) => select.addEventListener('change', () => {
      const key = select.dataset.foldExplore;
      explorer[key] = key === 'cutoff' ? Number(select.value) : select.value;
      if (key === 'chain') explorer.page = 0;
      render();
      $(`select[data-fold-explore="${key}"]`, panel)?.focus({ preventScroll: true });
    }));
    $$('button[data-fold-explore]', panel).forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.foldExplore;
      switch (action) {
        case 'ruler':
          explorer.ruler = !explorer.ruler;
          explorer.selection = [];
          applyStyle(state.viewer);
          break;
        case 'clear':
          handleAction('clear-highlight');
          return;
        case 'next': explorer.page += 1; break;
        case 'prev': explorer.page -= 1; break;
        case 'csv':
          download(`${state.report.meta.id}-contacts-${explorer.scope}-${explorer.cutoff}A.csv`, Explorer.csv(explorer), 'text/csv');
          return;
      }
      render();
      $(`button[data-fold-explore="${action}"]`, panel)?.focus({ preventScroll: true });
    }));
    const search = $('#foldResidueSearch', panel);
    const field = search?.elements.namedItem('position');
    field?.addEventListener('input', () => field.setCustomValidity(''));
    search?.addEventListener('submit', (event) => {
      event.preventDefault();
      const query = field.value.trim().toUpperCase();
      const residue = explorer.chains.get(explorer.chain).find((r) => Explorer.position(r).toUpperCase() === query);
      if (residue) chooseResidue(residue.index);
      else {
        field.setCustomValidity('Este número PDB no está modelado en la cadena seleccionada.');
        field.reportValidity();
      }
    });
  }

  /** Puente real con el resto del Studio: deja el informe donde otros paneles lo leen. */
  function sendToStudio() {
    const r = state.report;
    if (!r) return;
    global.SynBioFoldStudio = global.SynBioFoldStudio || {};
    global.SynBioFoldStudio.lastReport = r;
    global.SynBioFoldStudio.lastPdb = state.pdbText;
    try {
      const api = global._synbioAPI || {};
      const summary = `Fold Studio · ${r.meta.id}: ${r.structure.residueCount} residuos, ${r.foldClass.label}`
        + `${r.confidence.available ? `, pLDDT medio ${r.confidence.mean.toFixed(1)}` : ''}`
        + `, Rg ${r.geometry.radiusOfGyration.toFixed(1)} Å.`;
      if (typeof api.log === 'function') api.log(summary, 'info');
      else console.info(summary);
      document.dispatchEvent(new CustomEvent('synbio:fold-report', { detail: { report: r, pdb: state.pdbText } }));
      state.error = '';
    } catch (error) {
      state.error = `No se pudo publicar el informe: ${error.message}`;
    }
    renderIfOpen();
  }

  function bind(panel) {
    $('#foldStudioCloseBtn', panel)?.addEventListener('click', () => hide({ restoreSurface: true }));
    $('#foldPdbFile', panel)?.addEventListener('change', (event) => void importPdb(event.target.files[0]));
    $('#foldImportPlddt', panel)?.addEventListener('change', (event) => { state.importPlddt = event.target.checked; });
    panel.ondragover = (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = state.busy ? 'none' : 'copy';
    };
    panel.ondrop = (event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      if (!state.busy) void importPdb(event.dataTransfer.files[0]);
    };
    bindExplorer(panel);
    if (['assembly', 'ligands', 'local-library'].includes(state.activeTab)) global.FoldStudioLab.bind(panel, {
      getPdb: () => state.pdbText,
      render: renderIfOpen,
      show: showResidues,
      ligand: (ligand) => {
        if (ligand.contacts.length) showResidues(ligand.contacts.map((hit) => hit.index));
        const selection = { chain: ligand.chain, resi: `${ligand.number}${ligand.insertion}` };
        state.viewer?.addStyle(selection, { stick: { colorscheme: 'orangeCarbon', radius: .23 }, sphere: { scale: .3 } });
        state.viewer?.zoomTo(selection); state.viewer?.render();
      },
      overlay: (comparison, pdb, name) => {
        state.comparison = { ...comparison, referenceLabel: name };
        state.compareOverlayPdb = alignReferencePdb(pdb, comparison);
        state.compareOverlayOn = true;
        state.activeTab = 'compare';
      },
    });

    const input = $('#foldInput', panel);
    if (input) {
      input.addEventListener('input', () => { state.input = input.value; });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey || !event.shiftKey)) {
          event.preventDefault();
          void runPrediction(input.value);
        }
      });
    }

    $('#foldRunBtn', panel)?.addEventListener('click', () => void runPrediction($('#foldInput', panel)?.value));
    $('#foldModeSelect', panel)?.addEventListener('change', (event) => { state.mode = event.target.value; persist(); });

    $$('[data-fold-tab]', panel).forEach((el) => el.addEventListener('click', () => {
      state.activeTab = el.dataset.foldTab;
      render();
      $(`[data-fold-tab="${state.activeTab}"]`, panel)?.focus({ preventScroll: true });
    }));

    $$('[data-fold-style]', panel).forEach((el) => el.addEventListener('click', () => {
      state.style = el.dataset.foldStyle;
      applyStyle(state.viewer);
      persist();
      render();
    }));

    $$('[data-fold-color]', panel).forEach((el) => el.addEventListener('click', () => {
      state.color = el.dataset.foldColor;
      applyStyle(state.viewer);
      persist();
      render();
    }));

    $$('[data-fold-action]', panel).forEach((el) => el.addEventListener('click', () => handleAction(el.dataset.foldAction)));

    $$('[data-fold-highlight]', panel).forEach((el) => el.addEventListener('click', () => {
      const [start, end] = el.dataset.foldHighlight.split(':').map(Number);
      state.explorer.selection = [];
      state.highlight = { start, end };
      applyStyle(state.viewer);
      try {
        state.viewer?.zoomTo({ resi: `${start}-${end}` });
        state.viewer?.render();
      } catch (_) {}
      render();
    }));

    $$('[data-fold-example]', panel).forEach((el) => el.addEventListener('click', () => {
      if (state.busy) return;
      state.mode = 'auto';
      state.input = el.dataset.foldExample;
      void runPrediction(state.input, { mode: 'auto' });
    }));

    $$('[data-fold-accession]', panel).forEach((el) => el.addEventListener('click', () => {
      state.candidates = [];
      state.mode = 'accession';
      void runPrediction(el.dataset.foldAccession, { mode: 'accession' });
    }));

    $$('[data-fold-pdb]', panel).forEach((el) => el.addEventListener('click', () => {
      state.mode = 'pdb';
      void runPrediction(el.dataset.foldPdb, { mode: 'pdb' });
    }));

    $$('[data-fold-residues]', panel).forEach((el) => el.addEventListener('click', () => {
      const list = el.dataset.foldResidues.split(',').map((x) => parseInt(x, 10)).filter(Number.isFinite);
      if (!list.length) return;
      state.explorer.selection = [];
      state.highlight = { residues: list, start: Math.min(...list), end: Math.max(...list) };
      applyStyle(state.viewer);
      try {
        state.viewer?.zoomTo({ resi: list });
        state.viewer?.render();
      } catch (_) {}
      render();
    }));

    $('#foldCompareRunBtn', panel)?.addEventListener('click', () => {
      const val = $('#foldCompareInput', panel)?.value;
      void runComparison(val);
    });
    $$('[data-fold-compare-quick]', panel).forEach((el) => el.addEventListener('click', () => {
      state.compareTarget = el.dataset.foldCompareQuick;
      void runComparison(state.compareTarget);
    }));
  }

  async function runComparison(rawTarget) {
    const target = String(rawTarget || '').trim().toUpperCase();
    if (!target || !state.pdbText || state.compareBusy) return;
    const report = state.report;
    const pdbText = state.pdbText;
    const Struct = global.SynBioFoldStudioStructure;
    if (!Struct?.superposeStructures) { state.comparison = { ok: false, error: 'Módulo de superposición no cargado.' }; render(); return; }
    state.compareTarget = target;
    state.compareOverlayPdb = '';
    state.compareBusy = true;
    render();
    try {
      let otherPdb = '';
      if (Core.isLikelyPdbId(target)) {
        const res = await fetchRcsb(target);
        otherPdb = res.pdbText;
      } else {
        const res = await fetchAlphaFold(target);
        otherPdb = res.pdbText;
      }
      if (state.report === report) {
        state.comparison = Struct.superposeStructures(pdbText, otherPdb);
        if (state.comparison.ok) {
          state.compareOverlayPdb = alignReferencePdb(otherPdb, state.comparison);
          state.compareOverlayOn = true;
        }
      }
    } catch (err) {
      if (state.report === report) state.comparison = { ok: false, error: err.message };
    } finally {
      if (state.report === report) {
        state.compareBusy = false;
        renderIfOpen();
      }
    }
  }

  /* ══ APERTURA / CIERRE ═══════════════════════════════════════════════════ */

  function open(options = {}) {
    global.ProteinDesignWorkbench?.hide?.();
    const panel = $('#toolPanelContainer');
    if (!panel) return false;
    const welcome = $('#welcomeScreen');
    const editor = $('#editorContainer');
    const canvas = $('#circuitCanvasContainer');
    if (welcome) welcome.style.display = 'none';
    if (editor) editor.style.display = 'none';
    if (canvas) canvas.style.display = 'none';

    panel.dataset.workspacePerspective = 'fold-studio';
    panel.dataset.foldStudioWorkbench = '1';
    panel.classList.add('fold-studio-host');
    panel.style.display = 'flex';
    render();
    state.viewer?.resize();

    if (options.input) {
      state.input = options.input;
      void runPrediction(options.input, options);
    }
    try { global._synbioAPI?.relayout?.(); } catch (_) {}
    return true;
  }

  function hide(options = {}) {
    const panel = $('#toolPanelContainer');
    if (!panel || panel.dataset.foldStudioWorkbench !== '1') return false;
    panel.ondragover = null;
    panel.ondrop = null;
    panel.style.display = 'none';
    panel.innerHTML = '';
    panel.classList.remove('fold-studio-host');
    delete panel.dataset.foldStudioWorkbench;
    delete panel.dataset.workspacePerspective;
    delete panel.dataset.foldFocus;
    if (options.restoreSurface) {
      const editor = $('#editorContainer');
      if (editor) editor.style.display = '';
      try { global._synbioAPI?.relayout?.(); } catch (_) {}
    }
    return true;
  }

  /** Permite que otros paneles lancen una predicción (p. ej. desde un CDS del circuito). */
  function predict(input, options = {}) {
    if (!isOpen()) open();
    return runPrediction(String(input || ''), options);
  }

  function predictVariant(sequence, options) {
    global._synbioAPI?.openSidebarPanel?.('fold-studio');
    return predict(sequence, { ...options, mode: 'protein' });
  }

  hydrate();
  global.FoldStudioWorkbench = {
    open,
    hide,
    render,
    predict,
    predictVariant,
    isOpen,
    isBusy: () => state.busy,
    getReport: () => state.report,
    getPdb: () => state.pdbText,
    getMemorySnapshot: () => ({
      available: true,
      input: state.input,
      mode: state.mode,
      importPlddt: state.importPlddt === true,
      sequence: state.report?.structure?.sequence || '',
      pdbText: state.pdbText || '',
      provider: state.source?.provider || '',
      providerLabel: state.source?.label || '',
      experimental: state.source?.experimental === true,
      modelVersion: state.modelVersion || '',
      inputId: state.report?.meta?.id || '',
      lastJobInput: state.lastJobInput || '',
      lastJobMode: state.lastJobMode || '',
    }),
    _state: state,
  };
})(typeof window !== 'undefined' ? window : globalThis);
