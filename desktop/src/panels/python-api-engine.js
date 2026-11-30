/**
 * python-api-engine.js — SynBio Studio Python API Client Engine
 * ==============================================================
 *
 * Provides a comprehensive UI panel for FastAPI endpoints of the
 * Python engine server (127.0.0.1:8765). Each endpoint gets its own tab
 * with form inputs, real-time results, and Chart.js visualisations.
 *
 * Endpoints:
 *   1.  /api/compile              — BioScript → LLVM IR → SBOL
 *   2.  /api/simulate/ode         — Deterministic ODE (scipy)
 *   3.  /api/simulate/ssa         — Stochastic SSA (gillespy2)
 *   4.  /api/blast/local          — Local BLAST+ search
 *   5.  /api/alignment/msa        — Multiple Sequence Alignment
 *   6.  /api/structure/rnafold    — RNA secondary structure
 *   7.  /api/structure/esmfold    — Protein structure via ESMFold
 *   8.  /api/fba                  — Flux Balance Analysis (COBRApy)
 *   9.  /api/synthesize/complexity — Synthesis complexity analysis
 *   10. /api/databases/igem/:id   — iGEM Registry proxy
 *   11. /api/ml/promoter_strength — ML promoter prediction
 *   12. /api/ml/codon_optimize   — CodonBERT codon optimisation
 *   13. /api/ml/crispr_offtarget  — CRISPR off-target CNN
 *   14. /api/ml/inverse_design    — Inverse circuit design via CSP
 *   15. /api/ai/tutor/model       — SynBio Tutor metadata
 *   16. /api/ai/tutor/ask         — SynBio Tutor expert Q&A
 *
 * Integration pattern:
 *   window.synbio.fetchUrl() → IPC → Electron net.request()
 *
 * Toggle: Ctrl+Shift+E  |  Menu: menu:python-api
 */

window.PythonAPIEngine = (function () {
  'use strict';

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §1 — CONSTANTS & STATE                                               */
  /* ═══════════════════════════════════════════════════════════════════════ */

  const API_BASE = 'http://127.0.0.1:8765';
  const PANEL_ID = 'python-api-panel';
  let _visible = false;
  let _panel = null;
  let _activeTab = 'status';
  let _serverOnline = false;
  let _promoterOrtSession = null;
  let _promoterModelInfo = null;
  let _promoterRuntimePromise = null;
  let _tutorModelInfo = null;
  let _atlasHandoff = null;

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §2 — HTTP CLIENT                                                     */
  /* ═══════════════════════════════════════════════════════════════════════ */

  async function apiCall(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const fetchOpts = {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
    };
    if (options.body) {
      fetchOpts.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    try {
      const raw = await window.synbio.fetchUrl(url, fetchOpts);
      const response = raw && typeof raw === 'object' ? raw : { success: true, status: 200, body: raw };
      let data = response.body;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); }
        catch (_) { data = { message: data }; }
      }
      if (response.success === false || Number(response.status || 0) >= 400) {
        const detail = data?.detail?.error || data?.detail || data?.message || `HTTP ${response.status || 'error'}`;
        throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
      }
      return data;
    } catch (err) {
      throw new Error(`API error (${endpoint}): ${err.message || err}`);
    }
  }

  async function checkServer() {
    try {
      const data = await apiCall('/health');
      _serverOnline = data && data.status === 'healthy';
    } catch {
      _serverOnline = false;
    }
    return _serverOnline;
  }

  async function ensureOrtRuntime() {
    if (window.ort) return window.ort;
    if (_promoterRuntimePromise) return _promoterRuntimePromise;

    _promoterRuntimePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '../node_modules/onnxruntime-web/dist/ort.min.js';
      script.onload = () => {
        if (window.ort && window.ort.env && window.ort.env.wasm) {
          window.ort.env.wasm.wasmPaths = '../node_modules/onnxruntime-web/dist/';
        }
        resolve(window.ort);
      };
      script.onerror = () => reject(new Error('Failed to load onnxruntime-web client runtime'));
      document.head.appendChild(script);
    });

    return _promoterRuntimePromise;
  }

  function decodeBase64(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function normalizePromoterSequence(sequence, seqLength) {
    const clean = String(sequence || '').toUpperCase().replace(/[^ACGT]/g, '');
    if (clean.length >= seqLength) return clean.slice(-seqLength);
    return clean + 'N'.repeat(seqLength - clean.length);
  }

  function encodePromoterSequence(sequence, seqLength) {
    const norm = normalizePromoterSequence(sequence, seqLength);
    const data = new Float32Array(4 * seqLength);
    const baseIndex = { A: 0, C: 1, G: 2, T: 3 };
    for (let pos = 0; pos < norm.length; pos++) {
      const idx = baseIndex[norm[pos]];
      if (idx !== undefined) data[idx * seqLength + pos] = 1;
    }
    return { norm, data };
  }

  function hammingDistance(a, b) {
    let dist = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) dist += 1;
    }
    return dist + Math.abs(a.length - b.length);
  }

  async function ensurePromoterModel() {
    if (_promoterOrtSession && _promoterModelInfo) return { session: _promoterOrtSession, modelInfo: _promoterModelInfo };

    const ort = await ensureOrtRuntime();
    const modelInfo = await apiCall('/api/ml/promoter_strength/model');
    const modelBytes = decodeBase64(modelInfo.model_base64);
    const session = await ort.InferenceSession.create(modelBytes, { executionProviders: ['wasm'] });

    _promoterOrtSession = session;
    _promoterModelInfo = modelInfo;
    return { session, modelInfo };
  }

  async function predictPromoterClient(sequence) {
    const ort = await ensureOrtRuntime();
    const { session, modelInfo } = await ensurePromoterModel();
    const seqLength = modelInfo.sequence_length || 35;
    const { norm, data } = encodePromoterSequence(sequence, seqLength);
    const exact = (modelInfo.entries || []).find(entry => entry.sequence === norm && entry.strength_rpu !== null);
    const ranked = (modelInfo.entries || [])
      .map(entry => ({
        part_id: entry.part_id,
        strength_rpu: entry.strength_rpu,
        hamming_distance: hammingDistance(norm, entry.sequence),
      }))
      .sort((a, b) => a.hamming_distance - b.hamming_distance)
      .slice(0, 3);

    let predictedStrength;
    let modelSource;
    let confidence;
    if (exact) {
      predictedStrength = exact.strength_rpu;
      modelSource = 'exact-measurement';
      confidence = 0.99;
    } else {
      const inputName = session.inputNames[0];
      const outputName = session.outputNames[0];
      const tensor = new ort.Tensor('float32', data, [1, 4, seqLength]);
      const outputs = await session.run({ [inputName]: tensor });
      predictedStrength = outputs[outputName].data[0];
      const minDist = ranked.length ? ranked[0].hamming_distance : seqLength;
      const rmse = ((modelInfo.crossval_metrics || {}).rmse || 0.2);
      confidence = Math.max(0.2, Math.min(0.95, 1.0 - (minDist / seqLength) * 0.7 - rmse * 0.8));
      modelSource = 'onnx-cnn';
    }

    return {
      sequence: String(sequence || '').toUpperCase().replace(/[^ACGT]/g, ''),
      normalized_sequence: norm,
      predicted_strength: Number(predictedStrength),
      confidence: Number(confidence),
      model_source: modelSource,
      dataset_name: modelInfo.dataset_name,
      model_version: modelInfo.model_version,
      exact_match: exact ? {
        part_id: exact.part_id,
        strength_rpu: exact.strength_rpu,
        hamming_distance: 0,
      } : null,
      nearest_promoters: ranked,
      interpretation: Number(predictedStrength) > 0.7
        ? 'Strong promoter predicted by the Anderson CNN.'
        : Number(predictedStrength) > 0.4
          ? 'Moderate promoter predicted by the Anderson CNN.'
          : Number(predictedStrength) > 0.15
            ? 'Weak promoter predicted by the Anderson CNN.'
            : 'Very weak promoter predicted by the Anderson CNN.',
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §3 — UI HELPERS                                                      */
  /* ═══════════════════════════════════════════════════════════════════════ */

  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'className') e.className = v;
      else e.setAttribute(k, v);
    }
    for (const c of children) {
      if (typeof c === 'string') e.appendChild(document.createTextNode(c));
      else if (c) e.appendChild(c);
    }
    return e;
  }

  function setResult(container, data, isError = false) {
    if (!container) return;
    window.ChartLifecycle?.destroyChartsIn(container);
    container.textContent = '';
    const pre = el('pre', {
      style: {
        background: '#1a1a2e', color: isError ? '#ff6b6b' : '#a9ffa9',
        padding: '12px', borderRadius: '6px', fontSize: '12px',
        maxHeight: '400px', overflow: 'auto', whiteSpace: 'pre-wrap',
        border: '1px solid ' + (isError ? '#ff6b6b33' : '#4a4a6a'),
      },
    }, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
    container.appendChild(pre);
  }

  function renderManagedChart(container, canvas, config) {
    if (!container || !canvas || !window.Chart) return null;
    const chart = new Chart(canvas.getContext('2d'), config);
    container.appendChild(canvas);
    return window.ChartLifecycle?.registerChart(canvas, chart) || chart;
  }

  function spinner() {
    return el('div', { className: 'pyapi-spinner', style: { textAlign: 'center', padding: '20px', color: '#8888cc' } }, 'Executing...');
  }

  function btn(text, onclick, variant = 'primary') {
    const colours = {
      primary: { bg: '#4a9eff', hover: '#3a8eef' },
      success: { bg: '#4caf50', hover: '#45a145' },
      danger:  { bg: '#f44336', hover: '#d63a2f' },
    };
    const c = colours[variant] || colours.primary;
    const b = el('button', {
      style: {
        background: c.bg, color: '#fff', border: 'none', padding: '8px 18px',
        borderRadius: '4px', cursor: 'pointer', fontSize: '13px', fontWeight: '600',
        transition: 'background 0.15s',
      },
      onmouseenter: () => { b.style.background = c.hover; },
      onmouseleave: () => { b.style.background = c.bg; },
      onclick,
    }, text);
    return b;
  }

  function textarea(id, placeholder, rows = 6) {
    return el('textarea', {
      id, placeholder, rows: String(rows),
      style: {
        width: '100%', background: '#161625', color: '#d4d4d4', border: '1px solid #3a3a5c',
        borderRadius: '4px', padding: '10px', fontFamily: 'Consolas, monospace',
        fontSize: '12px', resize: 'vertical', boxSizing: 'border-box',
      },
    });
  }

  function input(id, placeholder, value = '') {
    return el('input', {
      id, placeholder, value,
      style: {
        background: '#161625', color: '#d4d4d4', border: '1px solid #3a3a5c',
        borderRadius: '4px', padding: '8px 10px', fontFamily: 'Consolas, monospace',
        fontSize: '12px', width: '100%', boxSizing: 'border-box',
      },
    });
  }

  function selectField(id, options, selectedValue) {
    const select = el('select', {
      id,
      style: {
        background: '#161625', color: '#d4d4d4', border: '1px solid #3a3a5c',
        borderRadius: '4px', padding: '8px 10px', fontSize: '12px', width: '100%', boxSizing: 'border-box',
      },
    });
    for (const option of options) {
      const node = el('option', { value: option.value }, option.label);
      if (option.value === selectedValue) node.selected = true;
      select.appendChild(node);
    }
    return select;
  }

  function parseCustomCdsCorpus(text) {
    const source = String(text || '').trim();
    if (!source) return [];
    if (source.includes('>')) {
      return source
        .split(/^>/m)
        .map(block => block.split(/\r?\n/).slice(1).join('').replace(/[^ACGT]/gi, '').toUpperCase())
        .filter(seq => seq.length > 0);
    }
    return source
      .split(/\r?\n+/)
      .map(line => line.replace(/[^ACGT]/gi, '').toUpperCase())
      .filter(seq => seq.length > 0);
  }

  function label(text) {
    return el('label', { style: { color: '#aaa', fontSize: '12px', display: 'block', marginBottom: '4px', marginTop: '10px' } }, text);
  }

  function section(title, ...children) {
    return el('div', { style: { marginBottom: '16px' } },
      el('div', { style: { color: '#8888cc', fontSize: '13px', fontWeight: '600', marginBottom: '8px', borderBottom: '1px solid #2a2a4a', paddingBottom: '4px' } }, title),
      ...children
    );
  }

  function normaliseTrustConfidence(value) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(1, value));
  }

  function confidenceDescriptor(value) {
    const score = normaliseTrustConfidence(value);
    if (score >= 0.85) return { label: 'Alta', color: '#4caf50' };
    if (score >= 0.6) return { label: 'Media', color: '#ffb347' };
    return { label: 'Baja', color: '#ff6b6b' };
  }

  function trustList(title, items, accent) {
    const filtered = (items || []).filter(Boolean);
    if (!filtered.length) return null;
    return el('div', { style: { marginTop: '10px' } },
      el('div', { style: { color: accent || '#8fa3bf', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' } }, title),
      el('ul', { style: { margin: '0', paddingLeft: '18px', color: '#c7d5e3', fontSize: '12px', lineHeight: '1.45' } },
        ...filtered.map(item => el('li', { style: { marginBottom: '4px' } }, String(item)))
      )
    );
  }

  function createTrustCard(options = {}) {
    const confidence = normaliseTrustConfidence(options.confidence);
    const descriptor = confidenceDescriptor(confidence);
    const traceability = (options.traceability || []).filter(Boolean);
    const warnings = (options.warnings || []).filter(Boolean);
    const failureModes = (options.failureModes || []).filter(Boolean);

    return el('div', {
      style: {
        marginTop: '12px',
        background: '#111827',
        border: `1px solid ${descriptor.color}55`,
        borderLeft: `4px solid ${descriptor.color}`,
        borderRadius: '8px',
        padding: '12px',
      },
    },
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
        el('div', {},
          el('div', { style: { color: '#f5f7fb', fontSize: '13px', fontWeight: '700' } }, options.title || 'Capa de confianza'),
          el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginTop: '3px' } }, options.summary || 'Explica alcance, supuestos y trazabilidad del resultado.')
        ),
        el('div', { style: { textAlign: 'right' } },
          el('div', { style: { color: descriptor.color, fontSize: '22px', fontWeight: '700' } }, `${Math.round(confidence * 100)}%`),
          el('div', { style: { color: '#c7d5e3', fontSize: '11px' } }, `Confianza ${descriptor.label}`)
        )
      ),
      trustList('Supuestos', options.assumptions, '#9dc4ff'),
      trustList('Limitaciones', options.limitations, '#ffcf7d'),
      warnings.length ? trustList('Alertas del modelo', warnings, '#ff8f8f') : null,
      failureModes.length ? trustList('Dónde puede fallar', failureModes, '#f7a8a8') : null,
      traceability.length ? trustList('Trazabilidad', traceability, '#8be9a8') : null,
    );
  }

  function renderErrorTrustCard(container, options = {}) {
    if (!container) return;
    container.appendChild(createTrustCard({
      title: options.title || 'Diagnóstico de fallo',
      summary: options.summary || 'El resultado no es utilizable hasta resolver la causa raíz indicada abajo.',
      confidence: 0.1,
      assumptions: options.assumptions || ['La llamada al backend o al predictor no terminó correctamente.'],
      limitations: options.limitations || ['No se generó salida científica verificable para esta ejecución.'],
      failureModes: options.failureModes || [],
      warnings: options.warnings || [],
      traceability: options.traceability || [],
    }));
  }

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §4 — TAB BUILDERS                                                    */
  /* ═══════════════════════════════════════════════════════════════════════ */

  const TABS = [
    { id: 'status',    label: 'Status',    icon: '🟢' },
    { id: 'tutor',     label: 'Tutor AI',  icon: '🧠' },
    { id: 'compile',   label: 'Compile',   icon: '⚙️' },
    { id: 'ode',       label: 'ODE',       icon: '📈' },
    { id: 'ssa',       label: 'SSA',       icon: '🎲' },
    { id: 'blast',     label: 'BLAST',     icon: '🔍' },
    { id: 'msa',       label: 'MSA',       icon: '📐' },
    { id: 'rnafold',   label: 'RNA Fold',  icon: '🧬' },
    { id: 'protein',   label: 'ESMFold',   icon: '🧪' },
    { id: 'fba',       label: 'FBA',       icon: '🔄' },
    { id: 'synthesis', label: 'Synthesis',  icon: '🧪' },
    { id: 'igem',      label: 'iGEM',      icon: '🏛️' },
    { id: 'codon',     label: 'Codon DL',  icon: '🧠' },
    { id: 'promoter',  label: 'Promoter',  icon: '📊' },
    { id: 'crispr',    label: 'CRISPR',    icon: '✂️' },
    { id: 'inverse',   label: 'Inverse',   icon: '🧩' },
  ];

  // ── Status tab ──
  function buildStatusTab() {
    const resultDiv = el('div', { id: 'pyapi-status-result' });
    const refreshBtn = btn('Check Server', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/');
        _serverOnline = true;
        setResult(resultDiv, data);
      } catch (err) {
        _serverOnline = false;
        setResult(resultDiv, `Server offline: ${err.message}`, true);
      }
    });
    return el('div', {},
      section('Python Engine Server',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } },
          `Endpoint: ${API_BASE} — Click to verify connection and see installed dependencies.`
        ),
        refreshBtn
      ),
      resultDiv,
    );
  }

  // ── Tutor tab ──
  function buildTutorTab() {
    const summaryDiv = el('div');
    const resultDiv = el('div');
    const questionInput = textarea('pyapi-tutor-question', 'Pregunta al cerebro de SynBio Studio sobre tutoriales, arquitectura o modulos del proyecto', 5);
    const audienceInput = selectField('pyapi-tutor-audience', [
      { value: 'beginner', label: 'Beginner / onboarding' },
      { value: 'intermediate', label: 'Intermediate / implementation' },
      { value: 'all', label: 'All levels' },
    ], 'beginner');

    const askBtn = btn('Ask SynBio Tutor', async () => {
      const question = questionInput.value.trim();
      if (question.length < 4) {
        setResult(summaryDiv, 'Escribe una pregunta mas concreta para el tutor.', true);
        return;
      }

      summaryDiv.textContent = '';
      resultDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/ai/tutor/ask', {
          method: 'POST',
          body: {
            question,
            audience: audienceInput.value || 'beginner',
            max_results: 3,
          },
        });
        renderTutorSummary(data, summaryDiv);
        setResult(resultDiv, data);
      } catch (err) {
        setResult(summaryDiv, err.message || String(err), true);
      }
    }, 'success');

    const modelBtn = btn('Load Tutor Metadata', async () => {
      summaryDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/ai/tutor/model');
        _tutorModelInfo = data;
        renderTutorModelCard(data, summaryDiv);
      } catch (err) {
        setResult(summaryDiv, err.message || String(err), true);
      }
    });

    return el('div', {},
      section('SynBio Studio Tutor AI',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } }, 'Cerebro experto para dudas de SynBio Studio, tutoriales y arquitectura del proyecto. Usa un clasificador Keras local mas recuperacion de conocimiento curado desde la documentacion real del repo.'),
        label('Question'), questionInput,
        label('Audience'), audienceInput,
        el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' } }, askBtn, modelBtn),
      ),
      summaryDiv,
      resultDiv,
    );
  }

  function renderTutorModelCard(data, container) {
    container.textContent = '';
    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Mode', String(data.mode || 'unknown'), '#7aa2f7'),
      metricCard('Topics', String(data.topic_count || 0), '#4caf50'),
      metricCard('Entries', String(data.entry_count || 0), '#d6b85a'),
      metricCard('TensorFlow', data.tensorflow_available ? 'ON' : 'OFF', data.tensorflow_available ? '#4caf50' : '#ff6b6b'),
    );
    const detailBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${data.dataset_name || 'SynBio Tutor'} • ${data.model_version || 'unknown'}`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px' } }, data.tensorflow_available ? 'El clasificador Keras esta activo dentro de SynBio Studio.' : 'El tutor esta corriendo en modo de recuperacion sin TensorFlow.'),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '6px' } }, `Training examples: ${data.trained_examples || 0} • Topics: ${(data.class_names || []).join(', ') || 'n/d'}`),
      data.train_accuracy !== undefined
        ? el('div', { style: { color: '#aaa', fontSize: '11px' } }, `Train accuracy: ${Math.round(Number(data.train_accuracy) * 100)}%`) : null,
    );
    container.appendChild(metricsRow);
    container.appendChild(detailBox);
  }

  function renderTutorSummary(data, container) {
    container.textContent = '';
    const relatedRows = (data.related_questions || []).slice(0, 3).map(item =>
      el('li', { style: { marginBottom: '4px' } }, `${item.question} [${item.topic}] (${Math.round((item.score || 0) * 100)}%)`)
    );
    const sourceRows = (data.sources || []).map(item =>
      el('li', { style: { marginBottom: '4px' } }, `${item.path}:${item.line_start}-${item.line_end}`)
    );
    const topicScores = Object.entries((data.model_info || {}).top_topic_scores || {}).map(([topic, score]) => `${topic} ${Math.round(Number(score) * 100)}%`).join(' | ');

    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Mode', String(data.mode || 'unknown'), '#7aa2f7'),
      metricCard('Confidence', `${Math.round((data.confidence || 0) * 100)}%`, (data.confidence || 0) >= 0.7 ? '#4caf50' : '#ffb347'),
      metricCard('Topic', String(data.matched_topic || 'n/a'), '#8bd3dd'),
      metricCard('Intent', String(data.matched_intent || 'n/a'), '#d6b85a'),
    );

    const summaryBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${(data.model_info || {}).dataset_name || 'SynBio Tutor'} • ${(data.model_info || {}).model_version || 'unknown'}`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px', fontWeight: '600' } }, data.question || ''),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '10px', lineHeight: '1.55' } }, data.answer || ''),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '8px' } }, `Predicted topic: ${(data.model_info || {}).predicted_topic || 'n/d'} • TensorFlow: ${(data.model_info || {}).tensorflow_available ? 'ON' : 'OFF'}`),
      topicScores ? el('div', { style: { color: '#777', fontSize: '11px', marginBottom: '8px' } }, `Top topic scores: ${topicScores}`) : null,
      sourceRows.length ? el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '4px' } }, 'Grounded sources') : null,
      sourceRows.length ? el('ul', { style: { margin: '0 0 8px 18px', padding: '0', color: '#c7d5e3', fontSize: '12px' } }, ...sourceRows) : null,
      relatedRows.length ? el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '4px' } }, 'Related questions') : null,
      relatedRows.length ? el('ul', { style: { margin: '0 0 4px 18px', padding: '0', color: '#c7d5e3', fontSize: '12px' } }, ...relatedRows) : null,
    );

    container.appendChild(metricsRow);
    container.appendChild(summaryBox);
    container.appendChild(createTrustCard({
      title: 'Trust Layer: SynBio Tutor',
      summary: 'Mide cuan defendible es la respuesta a partir del clasificador local y las fuentes curadas del propio proyecto.',
      confidence: normaliseTrustConfidence(data.confidence || 0),
      assumptions: [
        'La pregunta cae dentro del dominio del proyecto SynBio-LLVM / SynBio Studio.',
        'El dataset curado contiene una respuesta suficientemente cercana a la duda real.',
        'La utilidad del tutor depende de la calidad de la documentacion fuente, no de generacion libre.',
      ],
      limitations: [
        'No reemplaza una lectura completa del modulo cuando se necesitan detalles de implementacion finos.',
        'No ejecuta razonamiento wet-lab nuevo; resume conocimiento ya verificado del repo.',
        'Puede elegir un topic correcto pero una respuesta todavia demasiado general si faltan ejemplos en el corpus.',
      ],
      failureModes: [
        (data.confidence || 0) < 0.55 ? 'Confianza baja: la pregunta necesita mas contexto o el dataset debe ampliarse.' : '',
        !(data.sources || []).length ? 'No hay trazabilidad de fuentes para esta respuesta; no usarla como referencia final.' : '',
      ],
      traceability: [
        'Endpoint: /api/ai/tutor/ask',
        `Modo: ${data.mode || 'unknown'} | Topic: ${data.matched_topic || 'n/d'}`,
        `Modelo: ${(data.model_info || {}).model_version || 'unknown'}`,
        `Fuentes usadas: ${(data.sources || []).length}`,
      ],
    }));
  }

  // ── Compile tab ──
  function buildCompileTab() {
    const resultDiv = el('div', { id: 'pyapi-compile-result' });
    const src = textarea('pyapi-compile-src', 'promoter pLac "TTTACACTTTATGCTTCC..."\ngene gfp "ATGGTGAGCAAGGGCGAG..."', 8);
    const runBtn = btn('Compile', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/compile', {
          method: 'POST',
          body: { source: src.value, target: 'all', optimisation_level: 1 },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    }, 'success');
    return el('div', {},
      section('BioScript Compiler', label('BioScript Source'), src, el('div', { style: { marginTop: '10px' } }, runBtn)),
      resultDiv,
    );
  }

  // ── ODE tab ──
  function buildODETab() {
    const resultDiv = el('div', { id: 'pyapi-ode-result' });
    const speciesInput = textarea('pyapi-ode-species', 'JSON array: [{"name":"A","initial":100},{"name":"B","initial":0}]', 3);
    const rxnInput = textarea('pyapi-ode-rxn', 'JSON array: [{"name":"r1","reactants":{"A":1},"products":{"B":1},"rate_law":"k1 * A"}]', 3);
    const paramsInput = input('pyapi-ode-params', '{"k1": 0.1, "k2": 0.05}', '{"k1": 0.1}');
    const tendInput = input('pyapi-ode-tend', 't_end', '100');

    const runBtn = btn('Simulate ODE', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/simulate/ode', {
          method: 'POST',
          body: {
            species: JSON.parse(speciesInput.value),
            reactions: JSON.parse(rxnInput.value),
            parameters: JSON.parse(paramsInput.value),
            t_end: parseFloat(tendInput.value) || 100,
            n_points: 500,
            method: 'RK45',
          },
        });
        setResult(resultDiv, data);
        if (data.success) renderODEChart(data, resultDiv);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });

    return el('div', {},
      section('ODE Simulation (scipy.integrate.solve_ivp)',
        label('Species'), speciesInput,
        label('Reactions'), rxnInput,
        label('Parameters'), paramsInput,
        label('t_end'), tendInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  function renderODEChart(data, container) {
    if (!window.Chart) return;
    const canv = el('canvas', { style: { marginTop: '12px', maxHeight: '300px' } });
    const colours = ['#4a9eff', '#ff6b6b', '#4caf50', '#ffd93d', '#a855f7', '#ff9800'];
    const datasets = Object.entries(data.trajectories).map(([name, vals], i) => ({
      label: name,
      data: vals,
      borderColor: colours[i % colours.length],
      backgroundColor: 'transparent',
      borderWidth: 2,
      pointRadius: 0,
    }));
    renderManagedChart(container, canv, {
      type: 'line',
      data: { labels: data.time.map(t => t.toFixed(1)), datasets },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#ccc' } } },
        scales: {
          x: { title: { display: true, text: 'Time', color: '#888' }, ticks: { color: '#666', maxTicksLimit: 10 } },
          y: { title: { display: true, text: 'Concentration', color: '#888' }, ticks: { color: '#666' } },
        },
      },
    });
  }

  // ── SSA tab ──
  function buildSSATab() {
    const resultDiv = el('div');
    const speciesInput = textarea('pyapi-ssa-sp', '[{"name":"mRNA","initial":0},{"name":"Protein","initial":0}]', 2);
    const rxnInput = textarea('pyapi-ssa-rxn', '[{"name":"transcription","products":{"mRNA":1},"rate":0.5},{"name":"translation","reactants":{"mRNA":1},"products":{"mRNA":1,"Protein":1},"rate":0.3}]', 3);
    const algorithmInput = input('pyapi-ssa-algorithm', 'Algorithm (SSA, TauLeaping, TauHybrid)', 'SSA');
    const tstartInput = input('pyapi-ssa-tstart', 't_start', '0');
    const tendInput = input('pyapi-ssa-tend', 't_end', '200');
    const npointsInput = input('pyapi-ssa-npoints', 'n_points', '501');
    const ntrajInput = input('pyapi-ssa-ntraj', 'n_trajectories', '20');
    const seedInput = input('pyapi-ssa-seed', 'seed (optional)', '');
    const runBtn = btn('Simulate SSA', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const seedValue = seedInput.value.trim();
        const data = await apiCall('/api/simulate/ssa', {
          method: 'POST',
          body: {
            species: JSON.parse(speciesInput.value),
            reactions: JSON.parse(rxnInput.value),
            t_start: parseFloat(tstartInput.value) || 0,
            t_end: parseFloat(tendInput.value) || 200,
            n_points: parseInt(npointsInput.value, 10) || 501,
            n_trajectories: parseInt(ntrajInput.value, 10) || 20,
            algorithm: algorithmInput.value.trim() || 'SSA',
            seed: seedValue === '' ? null : parseInt(seedValue, 10),
          },
        });
        setResult(resultDiv, data);
        if (data.success) {
          renderSSAChart(data, resultDiv);
          const warnings = Array.isArray(data.warnings) ? data.warnings : [];
          const solverUsed = data.solver_used || data.algorithm || 'unknown-solver';
          const fallbackPenalty = /numpy/i.test(solverUsed) ? 0.15 : 0;
          const warningPenalty = Math.min(0.2, warnings.length * 0.05);
          const trajectoryBonus = Math.min(0.2, ((data.n_trajectories || 1) - 1) * 0.01);
          const confidence = normaliseTrustConfidence(0.62 + trajectoryBonus - fallbackPenalty - warningPenalty);
          resultDiv.appendChild(createTrustCard({
            title: 'Trust Layer: SSA estocástico',
            summary: 'Resume fiabilidad operacional, solver real utilizado y condiciones bajo las que esta simulación deja de ser decisión-grade.',
            confidence,
            assumptions: [
              'Modelo well-mixed sin espacialidad ni gradientes intracelulares.',
              'Las tasas son estacionarias durante toda la simulación.',
              'No se representan crecimiento celular, partición en división ni ruido extrínseco.',
            ],
            limitations: [
              'No sustituye calibración con datos experimentales de single-cell o time-course.',
              'Las reacciones ausentes del modelo no pueden emerger en la predicción.',
              'Cambios de medio, burden metabólico y acoplamiento con fisiología quedan fuera salvo modelado explícito.',
            ],
            warnings,
            failureModes: [
              /numpy/i.test(solverUsed) ? 'El solver cayó a NumPySSASolver; valida reproducibilidad antes de usarlo como evidencia principal.' : '',
              (data.n_trajectories || 0) < 10 ? 'Pocas trayectorias: la media puede ocultar colas raras y transiciones poco frecuentes.' : '',
              (data.n_points || 0) < 100 ? 'Muestreo temporal escaso: pueden perderse bursts o picos rápidos.' : '',
            ],
            traceability: [
              'Endpoint: /api/simulate/ssa',
              `Algoritmo solicitado: ${data.algorithm || algorithmInput.value.trim() || 'SSA'}`,
              `Solver usado: ${solverUsed}`,
              `Trayectorias: ${data.n_trajectories || 'n/d'} | Puntos: ${data.n_points || 'n/d'}`,
              `Seed: ${seedValue === '' ? 'no fijada' : seedValue}`,
            ],
          }));
        }
      } catch (err) {
        setResult(resultDiv, err.message, true);
        renderErrorTrustCard(resultDiv, {
          title: 'Fallo en simulación SSA',
          summary: 'La simulación no produjo una trayectoria utilizable. Revisa la causa antes de tomar decisiones experimentales.',
          failureModes: [
            'JSON inválido en especies o reacciones.',
            'El backend Python/gillespy2 no está disponible o devolvió error.',
            'Algoritmo no soportado o parámetros fuera de rango.',
          ],
          traceability: [
            'Endpoint: /api/simulate/ssa',
            `Algoritmo solicitado: ${algorithmInput.value.trim() || 'SSA'}`,
            `t_end: ${tendInput.value || 'n/d'} | trayectorias: ${ntrajInput.value || 'n/d'}`,
          ],
        });
      }
    });
    return el('div', {},
      section('Stochastic Simulation (Gillespie SSA)',
        label('Species'), speciesInput,
        label('Reactions'), rxnInput,
        label('Algorithm'), algorithmInput,
        label('t_start'), tstartInput,
        label('t_end'), tendInput,
        label('n_points'), npointsInput,
        label('n_trajectories'), ntrajInput,
        label('Seed'), seedInput,
        el('p', { style: { color: '#666', fontSize: '11px' } }, 'Runs the real gillespy2 backend and returns both raw trajectories and aggregated mean/std profiles across trajectories.'),
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  function renderSSAChart(data, container) {
    if (!window.Chart || !data.aggregates || !data.aggregates.species) return;
    const time = data.trajectories && data.trajectories[0] ? data.trajectories[0].time : [];
    if (!time.length) return;

    const canv = el('canvas', { style: { marginTop: '12px', maxHeight: '320px' } });

    const colours = ['#4a9eff', '#ff6b6b', '#4caf50', '#ffd93d', '#a855f7', '#ff9800'];
    const datasets = Object.entries(data.aggregates.species).map(([name, stats], index) => ({
      label: `${name} mean`,
      data: stats.mean,
      borderColor: colours[index % colours.length],
      backgroundColor: 'transparent',
      borderWidth: 2,
      pointRadius: 0,
    }));

    renderManagedChart(container, canv, {
      type: 'line',
      data: {
        labels: time.map(t => Number(t).toFixed(1)),
        datasets,
      },
      options: {
        responsive: true,
        plugins: {
          legend: { labels: { color: '#ccc' } },
          title: { display: true, text: `${data.algorithm} mean trajectories (${data.n_trajectories} runs)`, color: '#ccc' },
        },
        scales: {
          x: { title: { display: true, text: 'Time', color: '#888' }, ticks: { color: '#666', maxTicksLimit: 10 } },
          y: { title: { display: true, text: 'Molecule count', color: '#888' }, ticks: { color: '#666' } },
        },
      },
    });
  }

  // ── BLAST tab ──
  function buildBlastTab() {
    const resultDiv = el('div');
    const seqInput = textarea('pyapi-blast-seq', 'ATGCGTACGTAGCTAGCTAGCTAGCTAGCTAGAAAATTTTCCCGGG', 4);
    const progInput = input('pyapi-blast-prog', 'Program', 'blastn');
    const dbInput = input('pyapi-blast-db', 'Database', 'nt');
    const runBtn = btn('Search BLAST', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/blast/local', {
          method: 'POST',
          body: { query: seqInput.value, program: progInput.value, database: dbInput.value },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('Local BLAST+ Search',
        label('Query Sequence'), seqInput,
        label('Program'), progInput,
        label('Database'), dbInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── MSA tab ──
  function buildMSATab() {
    const resultDiv = el('div');
    const seqInput = textarea('pyapi-msa-seqs', '{"seq1":"ATGCGTACGTAG","seq2":"ATGCGTAAGTAG","seq3":"ATGCGAACGTAG"}', 3);
    const toolInput = input('pyapi-msa-tool', 'Tool', 'muscle');
    const runBtn = btn('Align', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/alignment/msa', {
          method: 'POST',
          body: { sequences: JSON.parse(seqInput.value), tool: toolInput.value },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('Multiple Sequence Alignment',
        label('Sequences (JSON object)'), seqInput,
        label('Tool'), toolInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── RNA Fold tab ──
  function buildRNAFoldTab() {
    const resultDiv = el('div');
    const seqInput = textarea('pyapi-rna-seq', 'GGGAAACCCUUUAAAGGGCCCAAAUUU', 3);
    const runBtn = btn('Fold RNA', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/structure/rnafold', {
          method: 'POST',
          body: {
            sequence: seqInput.value.trim(),
            temperature: 37.0,
            partition_function: true,
          },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('RNA Secondary Structure (ViennaRNA / Nussinov)',
        label('RNA Sequence'), seqInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── ESMFold tab ──
  function buildProteinTab() {
    const summaryDiv = el('div');
    const resultDiv = el('div');
    const nameInput = input('pyapi-esmfold-name', 'Protein name', 'sfGFP');
    const seqInput = textarea('pyapi-esmfold-seq', 'MSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFSYGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK', 7);
    const runBtn = btn('Predict with ESMFold', async () => {
      summaryDiv.textContent = '';
      resultDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/structure/esmfold', {
          method: 'POST',
          body: {
            sequence_name: nameInput.value.trim() || undefined,
            sequence: seqInput.value.trim(),
          },
        });
        renderESMFoldSummary(data, summaryDiv);
        setResult(resultDiv, { ...data, pdb_data: `[PDB omitted in raw view: ${data.pdb_data.length} chars]` });
      } catch (err) {
        setResult(summaryDiv, err.message || String(err), true);
      }
    }, 'success');

    return el('div', {},
      section('Protein Structure Prediction (Meta ESMFold + Mol*)',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } }, 'Calls the public Meta ESMFold API, returns PDB coordinates, extracts pLDDT from B-factors, computes real protein properties, and renders the predicted structure in an embedded Mol* viewer.'),
        label('Protein Name'), nameInput,
        label('Protein Sequence (AA)'), seqInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      summaryDiv,
      resultDiv,
    );
  }

  function renderESMFoldSummary(data, container) {
    container.textContent = '';
    const molecularWeightKDa = ((data.properties?.molecular_weight || 0) / 1000).toFixed(2);
    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Avg pLDDT', `${(data.confidence?.average_plddt || 0).toFixed(1)}`, (data.confidence?.average_plddt || 0) >= 80 ? '#4caf50' : (data.confidence?.average_plddt || 0) >= 60 ? '#ffb347' : '#ff6b6b'),
      metricCard('Length', `${data.sequence_length || 0} aa`, '#7aa2f7'),
      metricCard('Helix', `${((data.secondary_structure?.helix_fraction || 0) * 100).toFixed(1)}%`, '#d6b85a'),
      metricCard('Beta Sheet', `${((data.secondary_structure?.sheet_fraction || 0) * 100).toFixed(1)}%`, '#8bd3dd'),
    );

    const buttonRow = el('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
      btn('Copy PDB', async () => {
        await navigator.clipboard.writeText(data.pdb_data || '');
      }),
      btn('Open Mol* in Browser', () => {
        window.open('https://molstar.org/viewer/', '_blank', 'noopener');
      }),
    );

    const infoBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${data.sequence_name} • ${data.model} • ${data.source}`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px' } }, data.interpretation || ''),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '6px' } }, `Molecular weight ${molecularWeightKDa} kDa • pI ${(data.properties?.isoelectric_point || 0).toFixed(2)} • GRAVY ${(data.properties?.hydropathy_index || 0).toFixed(3)}`),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '8px' } }, `Confidence bands: VH ${data.confidence?.very_high || 0} | H ${data.confidence?.high || 0} | L ${data.confidence?.low || 0} | VL ${data.confidence?.very_low || 0}`),
      createMolstarViewer(data.pdb_data || '', data.sequence_name || 'ESMFold prediction'),
      buttonRow,
      el('pre', { style: { marginTop: '12px', maxHeight: '180px', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#7ee787', fontSize: '11px', background: '#0e0e1c', border: '1px solid #232344', borderRadius: '6px', padding: '10px' } }, (data.pdb_data || '').split('\n').slice(0, 32).join('\n')),
    );

    container.appendChild(metricsRow);
    container.appendChild(infoBox);
    container.appendChild(createTrustCard({
      title: 'Trust Layer: estructura ESMFold',
      summary: 'Convierte pLDDT y contexto del modelo en una lectura operativa de qué partes del plegamiento son defendibles.',
      confidence: normaliseTrustConfidence((data.confidence?.average_plddt || 0) / 100),
      assumptions: [
        'Se predice una cadena aislada sin ligandos, membrana ni complejos multiméricos explícitos.',
        'La secuencia introducida representa la isoforma real usada en experimento.',
        'Los B-factors del PDB se interpretan como proxy de pLDDT por residuo.',
      ],
      limitations: [
        'pLDDT alto no garantiza estado oligomérico correcto ni interfaz proteína-proteína.',
        'Loops flexibles y colas desordenadas suelen ser menos fiables aunque el core sea estable.',
        'No modela directamente cofactores, PTMs ni condiciones fisicoquímicas del ensayo.',
      ],
      failureModes: [
        (data.confidence?.average_plddt || 0) < 70 ? 'La confianza global es moderada/baja: evita usar geometría fina para mutagénesis sin validación adicional.' : '',
        (data.confidence?.very_low || 0) > 0 ? `Hay ${data.confidence.very_low} residuos en muy baja confianza; trátalos como regiones inciertas.` : '',
      ],
      traceability: [
        'Endpoint: /api/structure/esmfold',
        `Modelo: ${data.model || 'ESMFold'} | Fuente: ${data.source || 'API pública'}`,
        `Secuencia: ${data.sequence_name || 'unnamed'} | Longitud: ${data.sequence_length || 0} aa`,
        `Bandas pLDDT: VH ${data.confidence?.very_high || 0}, H ${data.confidence?.high || 0}, L ${data.confidence?.low || 0}, VL ${data.confidence?.very_low || 0}`,
      ],
    }));
  }

  function createMolstarViewer(pdbData, titleText) {
    const iframe = el('iframe', {
      style: {
        width: '100%', height: '460px', border: '1px solid #2c2c4e', borderRadius: '8px',
        background: '#0b1020', marginTop: '10px',
      },
      sandbox: 'allow-scripts allow-same-origin',
    });
    const payload = JSON.stringify(String(pdbData || ''));
    const viewerTitle = JSON.stringify(String(titleText || 'ESMFold Prediction'));
    iframe.srcdoc = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="https://unpkg.com/molstar/build/viewer/molstar.css" />
  <style>
    html, body, #app { margin:0; width:100%; height:100%; background:#0b1020; overflow:hidden; }
    .fallback { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:#c9d1d9; font:13px sans-serif; }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="fallback" class="fallback">Loading Mol* viewer...</div>
  <script src="https://unpkg.com/molstar/build/viewer/molstar.js"></script>
  <script>
    (async function () {
      const pdb = ${payload};
      const title = ${viewerTitle};
      const fallback = document.getElementById('fallback');
      try {
        const viewer = new molstar.Viewer('app', {
          layoutIsExpanded: false,
          layoutShowControls: true,
          viewportShowExpand: false,
          viewportShowSelectionMode: false,
          pluginStateServer: undefined,
          collapseLeftPanel: true,
        });
        await viewer.loadStructureFromData(pdb, 'pdb', false, { dataLabel: title });
        fallback.remove();
      } catch (error) {
        fallback.textContent = 'Mol* could not render this PDB in the embedded frame.';
      }
    })();
  </script>
</body>
</html>`;
    return iframe;
  }

  // ── FBA tab ──
  function buildFBATab() {
    const resultDiv = el('div');
    const modelInput = input('pyapi-fba-model', 'Model ID (e.g. iJO1366)', 'iJO1366');
    const objectiveInput = input('pyapi-fba-objective', 'Objective reaction (blank = model default biomass)', '');
    const substrateInput = input('pyapi-fba-substrate', 'Primary substrate exchange reaction', 'EX_glc__D_e');
    const uptakeInput = input('pyapi-fba-uptake', 'Substrate uptake', '10');
    const oxygenInput = input('pyapi-fba-oxygen', 'Oxygen exchange reaction', 'EX_o2_e');
    const oxygenUptakeInput = input('pyapi-fba-oxygen-uptake', 'Oxygen uptake', '20');
    const knockoutsInput = textarea('pyapi-fba-knockouts', 'Gene/reaction knockouts, one per line or comma-separated', 3);
    const topFluxesInput = input('pyapi-fba-top-fluxes', 'Top fluxes to return', '150');
    const runBtn = btn('Run FBA', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const knockouts = knockoutsInput.value
          .split(/[\n,]+/)
          .map(value => value.trim())
          .filter(Boolean);
        const data = await apiCall('/api/fba', {
          method: 'POST',
          body: {
            model_id: modelInput.value.trim() || null,
            objective: objectiveInput.value.trim() || null,
            substrate: substrateInput.value.trim() || null,
            substrate_uptake: parseFloat(uptakeInput.value) || 10,
            oxygen_exchange: oxygenInput.value.trim() || null,
            oxygen_uptake: parseFloat(oxygenUptakeInput.value) || 20,
            knockouts,
            include_all_fluxes: false,
            top_n_fluxes: parseInt(topFluxesInput.value, 10) || 150,
            top_n_shadow_prices: 80,
          },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('Flux Balance Analysis (COBRApy)',
        label('Genome-scale Model ID'), modelInput,
        label('Objective Reaction'), objectiveInput,
        label('Primary Substrate Exchange'), substrateInput,
        label('Substrate Uptake'), uptakeInput,
        label('Oxygen Exchange'), oxygenInput,
        label('Oxygen Uptake'), oxygenUptakeInput,
        label('Knockouts'), knockoutsInput,
        label('Top Fluxes'), topFluxesInput,
        el('p', { style: { color: '#666', fontSize: '11px' } }, 'Recommended real models: iJO1366, iML1515, e_coli_core. The server caches JSON models locally and applies medium plus gene/reaction knockouts before optimization.'),
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── Synthesis tab ──
  function buildSynthesisTab() {
    const resultDiv = el('div');
    const seqInput = textarea('pyapi-synth-seq', 'ATGCGTACGTAGCTAGCTAGCTAGCTAGCTAG', 4);
    const vendorInput = input('pyapi-synth-vendor', 'Vendor', 'generic');
    const runBtn = btn('Analyse Complexity', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/synthesize/complexity', {
          method: 'POST',
          body: { sequence: seqInput.value.trim(), vendor: vendorInput.value.trim() },
        });
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('DNA Synthesis Complexity Analysis',
        label('DNA Sequence'), seqInput,
        label('Vendor'), vendorInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── iGEM tab ──
  function buildIgemTab() {
    const resultDiv = el('div');
    const partInput = input('pyapi-igem-part', 'Part ID', 'BBa_J23100');
    const runBtn = btn('Fetch Part', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const partId = partInput.value.trim();
        const data = await apiCall(`/api/databases/igem/${encodeURIComponent(partId)}`);
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('iGEM Parts Registry',
        label('Part ID'), partInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      resultDiv,
    );
  }

  // ── CodonBERT tab ──
  function buildCodonTab() {
    const summaryDiv = el('div');
    const resultDiv = el('div');
    const proteinInput = textarea('pyapi-codon-protein', 'MNNIRRVAILPQLNIRRIAERAEK', 4);
    const cdsInput = textarea('pyapi-codon-cds', 'Optional: paste an existing CDS to synonymously re-optimise', 4);
    const corpusInput = textarea('pyapi-codon-corpus', 'Optional fine-tuning corpus: one CDS per line or FASTA format', 5);
    const organismInput = selectField('pyapi-codon-organism', [
      { value: 'ecoli_mg1655', label: 'E. coli K-12 MG1655 (RefSeq pretraining base)' },
      { value: 'ecoli_bl21', label: 'E. coli BL21(DE3) (real genome fine-tuning)' },
      { value: 'bacillus_subtilis_168', label: 'B. subtilis 168 (real genome fine-tuning)' },
      { value: 'custom', label: 'Custom CDS corpus' },
    ], 'ecoli_mg1655');

    const runBtn = btn('Optimize with CodonBERT', async () => {
      const proteinSequence = proteinInput.value.trim();
      const cdsSequence = cdsInput.value.trim();
      const parsedCorpus = parseCustomCdsCorpus(corpusInput.value);
      const selectedOrganism = organismInput.value;

      if (!proteinSequence && !cdsSequence) {
        setResult(summaryDiv, 'Provide a protein sequence or a CDS to optimise.', true);
        return;
      }
      if (selectedOrganism === 'custom' && parsedCorpus.length === 0) {
        setResult(summaryDiv, 'Select a built-in organism or provide a custom CDS corpus for fine-tuning.', true);
        return;
      }

      summaryDiv.textContent = '';
      resultDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/ml/codon_optimize', {
          method: 'POST',
          body: {
            protein_sequence: proteinSequence || undefined,
            cds_sequence: cdsSequence || undefined,
            target_organism: selectedOrganism === 'custom' ? 'ecoli_mg1655' : selectedOrganism,
            custom_target_cds: parsedCorpus,
          },
        });
        renderCodonSummary(data, summaryDiv);
        setResult(resultDiv, data);
      } catch (err) {
        setResult(summaryDiv, err.message || String(err), true);
      }
    }, 'success');

    return el('div', {},
      section('CodonBERT Host Adaptation',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } }, 'Masked-codon transformer pre-trained on real RefSeq CDS from E. coli MG1655. For built-in organisms it fine-tunes on the corresponding genome; for new hosts you can paste a real CDS corpus and get a host-specific adaptation model.'),
        label('Target Organism / Fine-Tuning Target'), organismInput,
        label('Protein Sequence (optional if CDS is provided)'), proteinInput,
        label('Existing CDS (optional)'), cdsInput,
        label('Custom Target CDS Corpus (optional)'), corpusInput,
        el('p', { style: { color: '#666', fontSize: '11px' } }, 'Custom corpus format: one CDS per line or FASTA. The endpoint returns a relative expression/host-fit score, not an absolute wet-lab expression calibration.'),
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      summaryDiv,
      resultDiv,
    );
  }

  function renderCodonSummary(data, container) {
    container.textContent = '';
    const originalScore = Math.round((data.original_metrics?.expression_score || 0) * 100);
    const optimizedScore = Math.round((data.optimized_metrics?.expression_score || 0) * 100);
    const scoreGain = (data.score_gain || 0) >= 0 ? `+${(data.score_gain || 0).toFixed(3)}` : (data.score_gain || 0).toFixed(3);
    const caiGain = (data.cai_gain || 0) >= 0 ? `+${(data.cai_gain || 0).toFixed(3)}` : (data.cai_gain || 0).toFixed(3);
    const changeCount = Array.isArray(data.changes) ? data.changes.length : 0;
    const genesPreview = (data.genes_preview || [])
      .slice(0, 4)
      .map(item => `${item.gene || item.locus_tag} (${item.length_aa} aa)`)
      .join(' | ');

    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Original Host-Fit', `${originalScore}%`, '#7aa2f7'),
      metricCard('Optimized Host-Fit', `${optimizedScore}%`, '#4caf50'),
      metricCard('Δ Score', scoreGain, (data.score_gain || 0) >= 0 ? '#4caf50' : '#ff6b6b'),
      metricCard('Δ CAI', caiGain, '#d6b85a'),
    );

    const seqBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${data.target_display_name} • ${data.source} • ${data.corpus_gene_count} CDS`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px' } }, data.interpretation || ''),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '6px' } }, `Translation preserved: ${data.translation_preserved ? 'yes' : 'no'} • Changed codons: ${changeCount} • Rare codon delta: ${data.rare_codon_delta}`),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '6px' } }, `Optimized GC ${(100 * (data.optimized_metrics?.gc_content || 0)).toFixed(1)}% • Restriction hits ${(data.optimized_metrics?.restriction_hits || []).join(', ') || 'none'}`),
      el('pre', { style: { margin: '0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#9fe870', fontSize: '12px' } }, data.optimized_cds || ''),
      genesPreview ? el('div', { style: { color: '#777', fontSize: '11px', marginTop: '10px' } }, `Fine-tuning corpus preview: ${genesPreview}`) : null,
    );

    container.appendChild(metricsRow);
    container.appendChild(seqBox);
  }

  function metricCard(labelText, valueText, color) {
    return el('div', { style: { background: '#17172b', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '10px' } },
      el('div', { style: { color: '#8087a2', fontSize: '11px', marginBottom: '6px' } }, labelText),
      el('div', { style: { color, fontSize: '20px', fontWeight: '700' } }, valueText),
    );
  }

  // ── Promoter tab ──
  function buildPromoterTab() {
    const liveDiv = el('div');
    const resultDiv = el('div');
    const seqInput = textarea('pyapi-prom-seq', 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC', 3);
    let debounceHandle = null;

    const queueLivePrediction = () => {
      const sequence = seqInput.value.trim();
      clearTimeout(debounceHandle);
      if (sequence.replace(/[^ACGT]/gi, '').length < 20) {
        liveDiv.textContent = '';
        liveDiv.appendChild(el('div', { style: { marginTop: '12px', color: '#888', fontSize: '12px' } }, 'Type at least 20 nt to run instant ONNX inference on the client.'));
        return;
      }
      debounceHandle = setTimeout(async () => {
        liveDiv.textContent = '';
        liveDiv.appendChild(spinner());
        try {
          const data = await predictPromoterClient(sequence);
          renderPromoterGauge(data, liveDiv);
        } catch (err) {
          setResult(liveDiv, err.message || String(err), true);
        }
      }, 150);
    };

    seqInput.addEventListener('input', queueLivePrediction);

    const runBtn = btn('Predict Strength', async () => {
      resultDiv.textContent = '';
      resultDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/ml/promoter_strength', {
          method: 'POST',
          body: { sequence: seqInput.value.trim(), organism: 'e_coli' },
        });
        setResult(resultDiv, data);
        renderPromoterGauge(data, liveDiv);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });

    ensurePromoterModel().then(() => queueLivePrediction()).catch(err => {
      liveDiv.textContent = '';
      liveDiv.appendChild(el('div', { style: { marginTop: '12px', color: '#ff6b6b', fontSize: '12px' } }, err.message || String(err)));
    });

    return el('div', {},
      section('ML Promoter Strength Prediction',
        label('Promoter Sequence'), seqInput,
        el('p', { style: { color: '#666', fontSize: '11px' } }, 'Instant prediction runs locally in the Electron client via ONNX Runtime Web. The button below requests the Python server for the same model plus motif/context annotations.'),
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      liveDiv,
      resultDiv,
    );
  }

  function renderPromoterGauge(data, container) {
    container.textContent = '';
    const strength = data.predicted_strength || 0;
    const pct = Math.round(strength * 100);
    const hue = strength * 120; // 0=red, 120=green
    const nearest = (data.nearest_promoters || [])
      .map(item => `${item.part_id} (${item.strength_rpu ?? 'n/a'} RPU, d=${item.hamming_distance})`)
      .join(' | ');
    const gauge = el('div', { style: {
      marginTop: '12px', background: '#1a1a2e', borderRadius: '8px', padding: '16px', textAlign: 'center',
    }},
      el('div', { style: { fontSize: '32px', fontWeight: '700', color: `hsl(${hue},70%,60%)` } }, `${pct}%`),
      el('div', { style: { height: '12px', background: '#333', borderRadius: '6px', marginTop: '8px', overflow: 'hidden' }},
        el('div', { style: {
          width: `${pct}%`, height: '100%', borderRadius: '6px',
          background: `linear-gradient(90deg, #ff6b6b, #ffd93d, #4caf50)`,
          transition: 'width 0.5s',
        }})
      ),
      el('div', { style: { color: '#aaa', fontSize: '12px', marginTop: '8px' } }, data.interpretation || ''),
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginTop: '8px' } }, `Confidence ${Math.round((data.confidence || 0) * 100)}% • ${data.model_source || 'server'} • ${data.model_version || ''}`),
      data.exact_match
        ? el('div', { style: { color: '#4caf50', fontSize: '11px', marginTop: '8px' } }, `Exact calibrated match: ${data.exact_match.part_id} = ${data.exact_match.strength_rpu} RPU`)
        : null,
      nearest
        ? el('div', { style: { color: '#aaa', fontSize: '11px', marginTop: '8px' } }, `Nearest Anderson promoters: ${nearest}`)
        : null,
      createTrustCard({
        title: 'Trust Layer: promoter strength',
        summary: 'Expone cuánto depende la predicción de similitud de secuencia y del dominio experimental del modelo.',
        confidence: normaliseTrustConfidence(data.confidence || 0),
        assumptions: [
          'La secuencia pertenece al dominio bacteriano del dataset Anderson/E. coli.',
          'La fuerza se interpreta en contexto estándar y no incluye copy number ni burden del host.',
          'La ventana analizada representa el promotor funcional sin elementos regulatorios distales omitidos.',
        ],
        limitations: [
          'No modela contexto cromosomal, sigma competition ni efectos epigenéticos.',
          'Motivos fuera de la ventana o combinaciones sintéticas raras pueden degradar la calibración.',
          'La predicción es priorización de diseño, no sustituto de un assay cuantitativo.',
        ],
        failureModes: [
          data.exact_match ? '' : 'Sin match exacto calibrado: la predicción depende de generalización del modelo.',
          (data.nearest_promoters || [])[0]?.hamming_distance > 6 ? 'La secuencia está lejos del vecindario conocido; trata la puntuación como exploratoria.' : '',
        ],
        traceability: [
          `Endpoint: ${data.model_source === 'onnx-cnn' || data.model_source === 'exact-measurement' ? 'cliente ONNX /api/ml/promoter_strength/model' : '/api/ml/promoter_strength'}`,
          `Modelo: ${data.model_version || 'unknown'} | Fuente: ${data.model_source || 'server'}`,
          `Dataset: ${data.dataset_name || 'n/d'}`,
          `Secuencia normalizada: ${(data.normalized_sequence || data.sequence || '').length} nt`,
        ],
      }),
    );
    container.appendChild(gauge);
  }

  // ── CRISPR tab ──
  function buildCRISPRTab() {
    const summaryDiv = el('div');
    const resultDiv = el('div');
    const guideInput = input('pyapi-crispr-guide', '20nt guide RNA', 'ATCGATCGATCGATCGATCG');
    const pamInput = input('pyapi-crispr-pam', 'PAM', 'NGG');
    const organismInput = selectField('pyapi-crispr-organism', [
      { value: 'ecoli_mg1655', label: 'E. coli K-12 MG1655 (RefSeq genome)' },
      { value: 'ecoli_bl21', label: 'E. coli BL21(DE3) (GenBank genome)' },
      { value: 'bacillus_subtilis_168', label: 'B. subtilis 168 (RefSeq genome)' },
      { value: 'custom', label: 'Custom genome sequence' },
    ], 'ecoli_mg1655');
    const mismatchInput = input('pyapi-crispr-mm', '4', 1, 'number');
    const genomeInput = textarea('pyapi-crispr-genome', '(Optional) Custom genome sequence to scan for off-targets', 5);
    const runBtn = btn('Analyse Off-Targets', async () => {
      summaryDiv.textContent = '';
      resultDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const selectedOrganism = organismInput.value;
        const genome = genomeInput.value.trim();
        if (selectedOrganism === 'custom' && !genome) {
          setResult(summaryDiv, 'Provide a custom genome sequence or choose a built-in organism.', true);
          return;
        }
        const body = {
          guide: guideInput.value.trim(),
          pam: pamInput.value.trim() || 'NGG',
          target_organism: selectedOrganism === 'custom' ? 'ecoli_mg1655' : selectedOrganism,
          max_mismatches: Math.max(0, Math.min(6, Number(mismatchInput.value) || 4)),
          max_results: 100,
        };
        if (genome) body.target_genome = genome;
        const data = await apiCall('/api/ml/crispr_offtarget', { method: 'POST', body });
        renderCrisprSummary(data, summaryDiv);
        setResult(resultDiv, data);
      } catch (err) { setResult(resultDiv, err.message, true); }
    });
    return el('div', {},
      section('CRISPR Off-Target Analysis',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } }, 'CNN trained on Cas-OFFinder-style genome candidate pairs from real RefSeq/GenBank protospacers, ranked against the selected organism genome and calibrated with MIT/CFD priors.'),
        label('Guide RNA (20nt)'), guideInput,
        label('PAM'), pamInput,
        label('Target Organism'), organismInput,
        label('Max mismatches'), mismatchInput,
        label('Custom Genome (optional)'), genomeInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      summaryDiv,
      resultDiv,
    );
  }

  function renderCrisprSummary(data, container) {
    container.textContent = '';
    const topRisk = Array.isArray(data.off_targets) && data.off_targets.length ? data.off_targets[0] : null;
    const highRiskCount = (data.off_targets || []).filter(item => (item.cnn_probability || 0) >= 0.6).length;
    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Specificity', `${(data.specificity_score || 0).toFixed(1)}%`, (data.specificity_score || 0) >= 70 ? '#4caf50' : '#ffb347'),
      metricCard('On-Target', `${Math.round((data.on_target_score || 0) * 100)}%`, '#7aa2f7'),
      metricCard('Candidates', String(data.total_off_targets || 0), '#d6b85a'),
      metricCard('High-Risk Hits', String(highRiskCount), highRiskCount === 0 ? '#4caf50' : '#ff6b6b'),
    );

    const hitRows = (data.off_targets || []).slice(0, 8).map((item, index) =>
      el('tr', {},
        el('td', { style: { padding: '6px', color: '#8fa3bf' } }, `#${index + 1}`),
        el('td', { style: { padding: '6px', color: '#d8dee9', fontFamily: 'monospace', fontSize: '11px' } }, item.sequence || ''),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, `${Math.round((item.cnn_probability || 0) * 100)}%`),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, `${item.mismatches}`),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, `${item.position} ${item.strand}`),
        el('td', { style: { padding: '6px', color: item.risk_category === 'high' ? '#ff6b6b' : item.risk_category === 'moderate' ? '#ffb347' : '#7ee787' } }, item.risk_category || 'low'),
      )
    );

    const summaryBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${data.target_display_name} • ${data.model_version} • ${data.model_dataset}`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px' } }, topRisk
        ? `Top genomic off-target at ${topRisk.position} (${topRisk.strand}) with ${Math.round((topRisk.cnn_probability || 0) * 100)}% predicted cleavage probability and ${topRisk.mismatches} mismatches.`
        : 'No off-target candidates were found under the current mismatch and PAM constraints.'),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '8px' } }, `Genome scanned: ${(data.genome_length_scanned || 0).toLocaleString()} nt • Guide GC ${(100 * (data.guide_gc_content || 0)).toFixed(1)}%`),
      el('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px', marginTop: '8px' } },
        el('thead', {}, el('tr', {},
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Rank'),
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Sequence'),
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'CNN'),
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'MM'),
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Genome'),
          el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Risk'),
        )),
        el('tbody', {}, ...hitRows),
      ),
      el('div', { style: { color: '#777', fontSize: '11px', marginTop: '10px' } }, `Recommendations: ${(data.recommendations || []).join(' | ') || 'none'}`),
    );

    container.appendChild(metricsRow);
    container.appendChild(summaryBox);
    container.appendChild(createTrustCard({
      title: 'Trust Layer: CRISPR off-target',
      summary: 'Aclara si el ranking es apto para priorizar guías o si aún hay riesgo residual de falsos negativos genómicos.',
      confidence: normaliseTrustConfidence((data.specificity_score || 0) / 100),
      assumptions: [
        'El genoma objetivo cargado coincide con la cepa o constructo realmente usado.',
        'El PAM y el máximo de mismatches representan el sistema Cas aplicado.',
        'El scoring CNN resume riesgo relativo, no frecuencia absoluta de corte in vivo.',
      ],
      limitations: [
        'No incorpora accesibilidad cromatínica, reparación celular ni eficiencia de delivery.',
        'Inserciones, deleciones y variantes estructurales pueden escapar si no están en el genoma aportado.',
        'La ausencia de hits no equivale a riesgo cero fuera del radio de búsqueda configurado.',
      ],
      failureModes: [
        highRiskCount > 0 ? `${highRiskCount} hit(s) de alto riesgo: no usar esta guía sin rediseño o validación ortogonal.` : '',
        (data.total_off_targets || 0) === 0 ? 'La búsqueda no detectó candidatos con los filtros actuales; ampliar mismatches puede revelar riesgo oculto.' : '',
      ],
      traceability: [
        'Endpoint: /api/ml/crispr_offtarget',
        `Modelo: ${data.model_version || 'unknown'} | Dataset: ${data.model_dataset || 'n/d'}`,
        `Organismo: ${data.target_display_name || 'n/d'}`,
        `Off-targets evaluados: ${data.total_off_targets || 0}`,
      ],
    }));
  }

  // ── Inverse design tab ──
  function buildInverseDesignTab() {
    const summaryDiv = el('div');
    const resultDiv = el('div');
    const phenotypeInput = textarea('pyapi-inverse-phenotype', 'Expresar fluorescencia verde solo en presencia de azucar', 4);
    const hostInput = selectField('pyapi-inverse-host', [
      { value: 'e_coli', label: 'E. coli / Gram-negative chassis' },
      { value: 'bacillus', label: 'Bacillus chassis' },
      { value: 'yeast', label: 'Yeast / exploratory' },
    ], 'e_coli');
    const maxDesignsInput = input('pyapi-inverse-max', '3', '3');

    const runBtn = btn('Propose Genetic Circuit', async () => {
      summaryDiv.textContent = '';
      resultDiv.textContent = '';
      summaryDiv.appendChild(spinner());
      try {
        const data = await apiCall('/api/ml/inverse_design', {
          method: 'POST',
          body: {
            phenotype_text: phenotypeInput.value.trim(),
            host: hostInput.value,
            max_designs: Math.max(1, Math.min(5, parseInt(maxDesignsInput.value, 10) || 3)),
          },
        });
        renderInverseDesignSummary(data, summaryDiv);
        setResult(resultDiv, data);
      } catch (err) {
        setResult(summaryDiv, err.message || String(err), true);
      }
    }, 'success');

    return el('div', {},
      section('Inverse Circuit Design (Constraint Satisfaction)',
        el('p', { style: { color: '#aaa', fontSize: '12px', marginBottom: '10px' } }, 'Transforms a desired phenotype into ranked genetic circuit proposals using a constraint-satisfaction search over characterised sensors, reporters, and published circuit motifs rather than free-form text generation.'),
        label('Desired Phenotype'), phenotypeInput,
        label('Target Host'), hostInput,
        label('Number of Designs'), maxDesignsInput,
        el('div', { style: { marginTop: '10px' } }, runBtn),
      ),
      summaryDiv,
      resultDiv,
    );
  }

  function renderInverseDesignSummary(data, container) {
    container.textContent = '';
    const best = data.best_design || {};
    const metricsRow = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px', marginTop: '12px' } },
      metricCard('Best Score', `${Math.round((best.design_score || 0) * 100)}%`, (best.design_score || 0) >= 0.8 ? '#4caf50' : '#ffb347'),
      metricCard('Search Space', String(data.search_space_size || 0), '#7aa2f7'),
      metricCard('Sensors', String(data.candidate_sensor_count || 0), '#d6b85a'),
      metricCard('Topologies', String(data.candidate_topology_count || 0), '#8bd3dd'),
    );

    const altRows = (data.alternative_designs || []).slice(0, 3).map((item, index) =>
      el('tr', {},
        el('td', { style: { padding: '6px', color: '#8fa3bf' } }, `#${index + 2}`),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, item.topology || ''),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, item.input_signal || ''),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, item.output || ''),
        el('td', { style: { padding: '6px', color: '#d8dee9' } }, `${Math.round((item.design_score || 0) * 100)}%`),
      )
    );

    const summaryBox = el('div', { style: { marginTop: '12px', background: '#131326', border: '1px solid #2c2c4e', borderRadius: '8px', padding: '12px' } },
      el('div', { style: { color: '#8fa3bf', fontSize: '11px', marginBottom: '6px' } }, `${data.model_version} • ${data.method}`),
      el('div', { style: { color: '#d8dee9', fontSize: '12px', marginBottom: '8px' } }, data.interpretation || ''),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '6px' } }, `Best topology: ${best.topology || 'n/a'} • Input: ${best.input_signal || 'n/a'} • Output: ${best.output || 'n/a'} • Host: ${best.host || data.host || 'n/a'}`),
      el('div', { style: { color: '#aaa', fontSize: '11px', marginBottom: '10px' } }, `Constraints satisfied: ${(best.constraints_satisfied || []).join(' | ') || 'none'}`),
      el('pre', { style: { margin: '0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#9fe870', fontSize: '12px', background: '#0e0e1c', border: '1px solid #232344', borderRadius: '6px', padding: '10px' } }, best.bioscript_code || ''),
      el('div', { style: { color: '#777', fontSize: '11px', marginTop: '10px' } }, `Rationale: ${(best.rationale || []).join(' | ') || 'none'}`),
      (data.alternative_designs || []).length
        ? el('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px', marginTop: '12px' } },
            el('thead', {}, el('tr', {},
              el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Rank'),
              el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Topology'),
              el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Input'),
              el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Output'),
              el('th', { style: { textAlign: 'left', padding: '6px', color: '#8087a2' } }, 'Score'),
            )),
            el('tbody', {}, ...altRows),
          )
        : null,
    );

    container.appendChild(metricsRow);
    container.appendChild(summaryBox);
  }

  const TAB_BUILDERS = {
    status: buildStatusTab,
    tutor: buildTutorTab,
    compile: buildCompileTab,
    ode: buildODETab,
    ssa: buildSSATab,
    blast: buildBlastTab,
    msa: buildMSATab,
    rnafold: buildRNAFoldTab,
    protein: buildProteinTab,
    fba: buildFBATab,
    synthesis: buildSynthesisTab,
    igem: buildIgemTab,
    codon: buildCodonTab,
    promoter: buildPromoterTab,
    crispr: buildCRISPRTab,
    inverse: buildInverseDesignTab,
  };

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §5 — PANEL CONSTRUCTION                                              */
  /* ═══════════════════════════════════════════════════════════════════════ */

  function buildPanel() {
    if (_panel) { _panel.remove(); _panel = null; }

    _panel = el('div', {
      id: PANEL_ID,
      style: {
        position: 'fixed', top: '36px', right: '0', bottom: '0',
        width: '560px', maxWidth: '80vw',
        background: '#0d0d1a', borderLeft: '2px solid #4a9eff44',
        zIndex: '9998', display: 'flex', flexDirection: 'column',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        boxShadow: '-4px 0 20px rgba(0,0,0,0.5)',
        transition: 'transform 0.25s ease',
      },
    });

    // ── Header ──
    const header = el('div', {
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 16px', background: '#111128', borderBottom: '1px solid #2a2a4a',
        flexShrink: '0',
      },
    },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        el('span', { style: { fontSize: '16px' } }, '🐍'),
        el('span', { style: { color: '#e0e0e0', fontWeight: '700', fontSize: '14px' } }, 'Python API Engine'),
        el('span', {
          id: 'pyapi-status-dot',
          style: {
            width: '8px', height: '8px', borderRadius: '50%',
            background: _serverOnline ? '#4caf50' : '#f44336',
            display: 'inline-block', marginLeft: '4px',
          },
        }),
      ),
      el('button', {
        style: {
          background: 'none', border: 'none', color: '#888', cursor: 'pointer',
          fontSize: '18px', padding: '4px 8px',
        },
        onclick: hide,
        title: 'Close (Ctrl+Shift+E)',
      }, '\u2715'),
    );
    _panel.appendChild(header);

    // ── Tab bar ──
    const tabBar = el('div', {
      id: 'pyapi-tab-bar',
      style: {
        display: 'flex', flexWrap: 'wrap', gap: '2px', padding: '6px 10px',
        background: '#111128', borderBottom: '1px solid #2a2a4a', flexShrink: '0',
      },
    });
    for (const tab of TABS) {
      const tabBtn = el('button', {
        style: {
          background: tab.id === _activeTab ? '#2a2a5a' : 'transparent',
          color: tab.id === _activeTab ? '#fff' : '#888',
          border: '1px solid ' + (tab.id === _activeTab ? '#4a9eff55' : 'transparent'),
          borderRadius: '4px', padding: '4px 8px', cursor: 'pointer',
          fontSize: '11px', transition: 'all 0.15s', whiteSpace: 'nowrap',
        },
        onclick: () => switchTab(tab.id),
        title: tab.label,
      }, `${tab.icon} ${tab.label}`);
      tabBar.appendChild(tabBtn);
    }
    _panel.appendChild(tabBar);

    // ── Body ──
    const body = el('div', {
      id: 'pyapi-body',
      style: { flex: '1', overflow: 'auto', padding: '16px' },
    });
    _panel.appendChild(body);

    document.body.appendChild(_panel);
    switchTab(_activeTab);
  }

  function switchTab(tabId) {
    _activeTab = tabId;
    const body = document.getElementById('pyapi-body');
    if (!body) return;
    body.textContent = '';
    if (_atlasHandoff) {
      body.appendChild(el('div', {
        id: 'pyapi-atlas-handoff',
        style: {
          marginBottom: '12px', padding: '10px 12px', borderRadius: '8px',
          border: '1px solid #4a9eff55', background: '#151536', color: '#dbe7ff',
          fontSize: '12px', lineHeight: '1.45',
        },
      },
        el('strong', { style: { display: 'block', marginBottom: '4px', color: '#9ecbff' } }, 'Caso Atlas Translacional'),
        el('span', {}, `${_atlasHandoff.disease || 'indicación'} / ${_atlasHandoff.target || 'target'} · ${_atlasHandoff.verdict || ''} (${_atlasHandoff.score || 0}/99). Host ${_atlasHandoff.host || _atlasHandoff.organism || 'n/d'} · ${_atlasHandoff.bsl || ''}.`),
      ));
    }
    const builder = TAB_BUILDERS[tabId];
    if (builder) body.appendChild(builder());

    // Update tab bar styles
    const tabBar = document.getElementById('pyapi-tab-bar');
    if (tabBar) {
      Array.from(tabBar.children).forEach((btn, i) => {
        const isActive = TABS[i] && TABS[i].id === tabId;
        btn.style.background = isActive ? '#2a2a5a' : 'transparent';
        btn.style.color = isActive ? '#fff' : '#888';
        btn.style.borderColor = isActive ? '#4a9eff55' : 'transparent';
      });
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  §6 — PUBLIC API                                                      */
  /* ═══════════════════════════════════════════════════════════════════════ */

  function show() {
    if (_visible) return;
    _visible = true;
    buildPanel();
    checkServer().then(online => {
      const dot = document.getElementById('pyapi-status-dot');
      if (dot) dot.style.background = online ? '#4caf50' : '#f44336';
    });
  }

  function hide() {
    if (!_visible) return;
    _visible = false;
    if (_panel) { _panel.remove(); _panel = null; }
  }

  function toggle() {
    _visible ? hide() : show();
  }

  function openTab(tabId) {
    if (!TAB_BUILDERS[tabId]) return;
    _activeTab = tabId;
    if (!_visible) {
      show();
      return;
    }
    switchTab(tabId);
  }

  function isVisible() { return _visible; }

  function applyAtlasHandoff(context = {}, tabId = '') {
    _atlasHandoff = context && typeof context === 'object' ? context : null;
    if (tabId && TAB_BUILDERS[tabId]) _activeTab = tabId;
    if (!_visible) show();
    else switchTab(_activeTab);
    return true;
  }

  return {
    show,
    hide,
    toggle,
    openTab,
    isVisible,
    apiCall,
    checkServer,
    applyAtlasHandoff,
  };
})();
