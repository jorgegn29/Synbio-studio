/* ============================================================================
   SynBio Studio — Stochastic Simulation Engine  (stochastic-engine.js)

   Coordinator layer that manages Web Worker pool for parallel Stochastic
   Simulation Algorithm (SSA) replicas. Provides:

   §1  Worker Pool          – Spawn/recycle workers, distribute replicas
   §2  Statistics Engine     – Mean trajectory, CI95, moments, distributions
   §3  SBML Model Adapter    – Convert SimAdvanced compiled model → worker payload
   §4  UI Panel              – Full panel: algo selector, replica controls,
                               time-course mean±CI, distribution histograms,
                               moments plot, export
   §5  Chart Renderers       – Canvas-based charts for time-course/distributions
   §6  CSS Injection
   §7  Public API

   References:
   - Gillespie, "Exact Stochastic Simulation of Coupled Chemical Reactions" (1977)
   - Cao, Gillespie, Petzold, "Efficient step size selection for the tau-leaping
     simulation method" J. Chem. Phys. 124, 044109 (2006)
   - Gillespie, "Approximate accelerated stochastic simulation" (2001)
   ============================================================================ */

const StochasticEngine = (() => {
  'use strict';

  const VERSION = 1;

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — WORKER POOL
  // ═══════════════════════════════════════════════════════════════════════════

  const MAX_WORKERS = Math.min((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4, 8);
  const WORKER_IDLE_TTL_MS = 60000;
  let _workers = [];
  let _workerReady = [];
  let _activeRuns = 0;
  let _idleTerminateTimer = null;

  function _clearIdleTermination() {
    if (!_idleTerminateTimer) return;
    clearTimeout(_idleTerminateTimer);
    _idleTerminateTimer = null;
  }

  function _scheduleIdleTermination() {
    _clearIdleTermination();
    if (!_workers.length || _activeRuns > 0) return;
    _idleTerminateTimer = setTimeout(() => {
      if (_activeRuns === 0) _terminatePool();
    }, WORKER_IDLE_TTL_MS);
  }

  /**
   * Get or create the Web Worker pool.
   * Workers run stochastic-worker.js (Gillespie + tau-leaping).
   */
  function _getWorkerPool() {
    _clearIdleTermination();
    if (_workers.length > 0) return _workers;
    for (let i = 0; i < MAX_WORKERS; i++) {
      try {
        const w = new Worker('panels/stochastic-worker.js');
        _workers.push(w);
        _workerReady.push(true);
      } catch (err) {
        console.warn(`[StochasticEngine] Worker ${i} falló:`, err);
      }
    }
    if (_workers.length === 0) {
      _log('No se pudieron crear Web Workers — simulación en hilo principal', 'warn');
    }
    return _workers;
  }

  function _terminatePool() {
    _clearIdleTermination();
    _workers.forEach(w => w.terminate());
    _workers = [];
    _workerReady = [];
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — PARALLEL REPLICA RUNNER
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Run N replicas of stochastic simulation, distributed across workers.
   *
   * @param {Object}  p - Simulation parameters
   * @param {string}  p.algorithm - 'gillespie' | 'tau-leaping' | 'tau-leaping-sbml'
   * @param {Object}  p.model     - Model payload (varies by algorithm)
   * @param {number}  p.tMax      - End time
   * @param {number}  p.nReplicas - Total number of replicas
   * @param {number}  [p.outputInterval] - Sampling interval
   * @param {number}  [p.epsilon]  - Tau-leaping tolerance
   * @param {number|null} [p.seed] - Fixed mulberry32 seed. Null leaves the run unseeded.
   * @param {function} [p.onProgress] - Progress callback(done, total)
   * @param {function} [p.onReplica]  - Per-replica callback(idx, trajectory)
   * @returns {Promise<{ trajectories: Object[][], stats: Object, elapsed: number }>}
   */
  function runParallelReplicas(p) {
    return new Promise((resolve, reject) => {
      _activeRuns++;
      _clearIdleTermination();

      let settled = false;
      const finishResolve = (value) => {
        if (settled) return;
        settled = true;
        _activeRuns = Math.max(0, _activeRuns - 1);
        _scheduleIdleTermination();
        resolve(value);
      };
      const finishReject = (error) => {
        if (settled) return;
        settled = true;
        _activeRuns = Math.max(0, _activeRuns - 1);
        _scheduleIdleTermination();
        reject(error);
      };

      const pool = _getWorkerPool();
      const nWorkers = pool.length;
      const startTime = performance.now();

      if (nWorkers === 0) {
        // Fallback: run everything in main thread (should not happen normally)
        finishReject(new Error('No Web Workers disponibles'));
        return;
      }

      const trajectories = new Array(p.nReplicas);
      let completedReplicas = 0;
      const replicaMeta = [];

      // Distribute replicas across workers evenly
      const replicasPerWorker = Math.ceil(p.nReplicas / nWorkers);
      let workersDone = 0;
      const activeWorkers = Math.min(nWorkers, p.nReplicas);

      for (let w = 0; w < activeWorkers; w++) {
        const offset = w * replicasPerWorker;
        const count = Math.min(replicasPerWorker, p.nReplicas - offset);
        if (count <= 0) { workersDone++; continue; }

        const payload = {
          algorithm: p.algorithm,
          model: p.model,
          tMax: p.tMax,
          maxEvents: p.maxEvents || 500000,
          nReplicas: count,
          replicaOffset: offset,
          outputInterval: p.outputInterval || (p.tMax / 500),
          epsilon: p.epsilon || 0.03,
          seed: p.seed === null || p.seed === undefined || p.seed === '' ? null : Number(p.seed),
          // SBML fields
          speciesIds: p.speciesIds,
          initialState: p.initialState,
          stoichMatrix: p.stoichMatrix,
          reactions: p.reactions,
          params: p.params,
        };

        const worker = pool[w];

        const handler = (e) => {
          const msg = e.data;
          if (!msg) return;

          switch (msg.type) {
            case 'result':
              trajectories[msg.replicaIdx] = msg.trajectory;
              replicaMeta.push({
                idx: msg.replicaIdx,
                events: msg.events,
                leaps: msg.leaps,
                ssaSteps: msg.ssaSteps,
              });
              completedReplicas++;
              if (p.onReplica) p.onReplica(msg.replicaIdx, msg.trajectory);
              break;

            case 'progress':
              if (p.onProgress) p.onProgress(completedReplicas, p.nReplicas);
              break;

            case 'error':
              _log(`Worker error: ${msg.message}`, 'error');
              break;
          }

          // Check if this worker batch is done
          const expectedForWorker = count;
          const doneForWorker = replicaMeta.filter(m =>
            m.idx >= offset && m.idx < offset + count
          ).length;

          if (doneForWorker >= expectedForWorker) {
            worker.removeEventListener('message', handler);
            workersDone++;

            if (workersDone >= activeWorkers) {
              const elapsed = performance.now() - startTime;
              const validTrajectories = trajectories.filter(Boolean);
              const stats = computeStatistics(validTrajectories, p);
              finishResolve({ trajectories: validTrajectories, stats, elapsed, meta: replicaMeta });
            }
          }
        };

        worker.addEventListener('message', handler);
        worker.postMessage({ type: 'run', payload });
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', _terminatePool);
    window.addEventListener('beforeunload', _terminatePool);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — STATISTICS ENGINE
  //
  // From N trajectories, compute:
  //   - Mean trajectory ± 95% confidence interval
  //   - Standard deviation over time
  //   - Coefficient of variation (CV) = σ/μ
  //   - Fano factor = σ²/μ (intrinsic noise measure)
  //   - Bimodality index
  //   - Final-state distribution (histogram)
  //   - Moment time-courses (mean, variance, skewness, kurtosis)
  // ═══════════════════════════════════════════════════════════════════════════

  function computeStatistics(trajectories, params) {
    if (!trajectories || trajectories.length === 0) return null;

    const N = trajectories.length;
    const T = trajectories[0].length;
    const isSimple = trajectories[0][0]?.hasOwnProperty('mRNA'); // simple 4-rxn model

    if (isSimple) {
      return _computeSimpleStats(trajectories, N, T);
    } else {
      return _computeSBMLStats(trajectories, N, T, params);
    }
  }

  function _computeSimpleStats(trajectories, N, T) {
    const stats = {
      species: ['mRNA', 'protein'],
      time: [],
      mean: { mRNA: [], protein: [] },
      std: { mRNA: [], protein: [] },
      ci95lo: { mRNA: [], protein: [] },
      ci95hi: { mRNA: [], protein: [] },
      cv: { mRNA: [], protein: [] },
      fano: { mRNA: [], protein: [] },
      moments: { mRNA: { mean: [], var: [], skew: [], kurt: [] }, protein: { mean: [], var: [], skew: [], kurt: [] } },
      finalDistribution: { mRNA: [], protein: [] },
    };

    const z95 = 1.96;

    for (let k = 0; k < T; k++) {
      const tVal = trajectories[0][k]?.t || 0;
      stats.time.push(tVal);

      for (const sp of ['mRNA', 'protein']) {
        const vals = [];
        for (let r = 0; r < N; r++) {
          const pt = trajectories[r][k];
          if (pt) vals.push(pt[sp] || 0);
        }
        const n = vals.length || 1;

        // Mean
        const mean = vals.reduce((a, b) => a + b, 0) / n;

        // Variance, std
        const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
        const std = Math.sqrt(variance);

        // CI95
        const se = std / Math.sqrt(n);
        const ci95lo = mean - z95 * se;
        const ci95hi = mean + z95 * se;

        // CV and Fano
        const cv = mean > 0 ? std / mean : 0;
        const fano = mean > 0 ? variance / mean : 0;

        stats.mean[sp].push(mean);
        stats.std[sp].push(std);
        stats.ci95lo[sp].push(ci95lo);
        stats.ci95hi[sp].push(ci95hi);
        stats.cv[sp].push(cv);
        stats.fano[sp].push(fano);

        // Moments: skewness and kurtosis
        const skew = n > 2 && std > 0
          ? (vals.reduce((a, b) => a + ((b - mean) / std) ** 3, 0) / n) : 0;
        const kurt = n > 3 && std > 0
          ? (vals.reduce((a, b) => a + ((b - mean) / std) ** 4, 0) / n) - 3 : 0;

        stats.moments[sp].mean.push(mean);
        stats.moments[sp].var.push(variance);
        stats.moments[sp].skew.push(skew);
        stats.moments[sp].kurt.push(kurt);
      }
    }

    // Final-time distributions
    const lastIdx = T - 1;
    for (const sp of ['mRNA', 'protein']) {
      for (let r = 0; r < N; r++) {
        const pt = trajectories[r][lastIdx];
        if (pt) stats.finalDistribution[sp].push(pt[sp] || 0);
      }
    }

    stats.replicas = N;
    stats.bimodalityIndex = {};
    for (const sp of ['mRNA', 'protein']) {
      stats.bimodalityIndex[sp] = _bimodalityCoeff(stats.finalDistribution[sp]);
    }

    return stats;
  }

  function _computeSBMLStats(trajectories, N, T, params) {
    const speciesIds = params?.speciesIds || Object.keys(trajectories[0][0] || {}).filter(k => k !== 't');
    const stats = {
      species: speciesIds,
      time: [],
      mean: {},
      std: {},
      ci95lo: {},
      ci95hi: {},
      cv: {},
      fano: {},
      moments: {},
      finalDistribution: {},
    };

    for (const sp of speciesIds) {
      stats.mean[sp] = [];
      stats.std[sp] = [];
      stats.ci95lo[sp] = [];
      stats.ci95hi[sp] = [];
      stats.cv[sp] = [];
      stats.fano[sp] = [];
      stats.moments[sp] = { mean: [], var: [], skew: [], kurt: [] };
      stats.finalDistribution[sp] = [];
    }

    const z95 = 1.96;

    for (let k = 0; k < T; k++) {
      stats.time.push(trajectories[0][k]?.t || 0);

      for (const sp of speciesIds) {
        const vals = [];
        for (let r = 0; r < N; r++) {
          const pt = trajectories[r]?.[k];
          if (pt) vals.push(pt[sp] || 0);
        }
        const n = vals.length || 1;
        const mean = vals.reduce((a, b) => a + b, 0) / n;
        const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
        const std = Math.sqrt(variance);
        const se = std / Math.sqrt(n);

        stats.mean[sp].push(mean);
        stats.std[sp].push(std);
        stats.ci95lo[sp].push(mean - z95 * se);
        stats.ci95hi[sp].push(mean + z95 * se);
        stats.cv[sp].push(mean > 0 ? std / mean : 0);
        stats.fano[sp].push(mean > 0 ? variance / mean : 0);

        const skew = n > 2 && std > 0 ? vals.reduce((a, b) => a + ((b - mean) / std) ** 3, 0) / n : 0;
        const kurt = n > 3 && std > 0 ? vals.reduce((a, b) => a + ((b - mean) / std) ** 4, 0) / n - 3 : 0;
        stats.moments[sp].mean.push(mean);
        stats.moments[sp].var.push(variance);
        stats.moments[sp].skew.push(skew);
        stats.moments[sp].kurt.push(kurt);
      }
    }

    // Final distributions
    const lastIdx = T - 1;
    for (const sp of speciesIds) {
      for (let r = 0; r < N; r++) {
        const pt = trajectories[r]?.[lastIdx];
        if (pt) stats.finalDistribution[sp].push(pt[sp] || 0);
      }
    }

    stats.replicas = N;
    stats.bimodalityIndex = {};
    for (const sp of speciesIds) {
      stats.bimodalityIndex[sp] = _bimodalityCoeff(stats.finalDistribution[sp]);
    }

    return stats;
  }

  /**
   * Bimodality coefficient: BC = (skewness² + 1) / (kurtosis + 3 * (n-1)²/((n-2)(n-3)))
   * BC > 0.555 suggests bimodality (SAS criterion).
   */
  function _bimodalityCoeff(values) {
    const n = values.length;
    if (n < 4) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const m2 = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
    const std = Math.sqrt(m2);
    if (std < 1e-10) return 0;
    const m3 = values.reduce((a, b) => a + ((b - mean) / std) ** 3, 0) / n;
    const m4 = values.reduce((a, b) => a + ((b - mean) / std) ** 4, 0) / n;
    const excessKurtosis = m4 - 3;
    const correction = 3 * (n - 1) ** 2 / ((n - 2) * (n - 3));
    const denom = excessKurtosis + correction;
    return denom > 0 ? (m3 * m3 + 1) / denom : 0;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — SBML MODEL ADAPTER
  //
  // Converts a SimAdvanced-compiled SBML model into a worker-compatible
  // payload. We serialize the AST so the worker can evaluate propensities.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Build a worker payload from a SimAdvanced compiled model for SBML tau-leaping.
   */
  function buildSBMLWorkerPayload(sbmlModel) {
    const SA = window.SimAdvanced;
    if (!SA) throw new Error('SimAdvanced no cargado');

    const compiled = SA.compileSBMLModel(sbmlModel);
    const { speciesIds, initialState, paramValues } = compiled;

    // Build stoichiometry matrix: reactions × species
    const stoichMatrix = [];
    const reactions = [];

    for (const rxn of sbmlModel.reactions) {
      const row = new Array(speciesIds.length).fill(0);

      for (const rct of rxn.reactants) {
        const idx = speciesIds.indexOf(rct.species);
        if (idx >= 0) row[idx] -= rct.stoichiometry;
      }
      for (const prd of rxn.products) {
        const idx = speciesIds.indexOf(prd.species);
        if (idx >= 0) row[idx] += prd.stoichiometry;
      }

      stoichMatrix.push(row);

      // Serialize the kinetic law AST (already parsed by SimAdvanced)
      const localParams = {};
      for (const lp of rxn.localParameters) localParams[lp.id] = lp.value;

      reactions.push({
        id: rxn.id,
        propensityExpr: rxn.kineticLaw || { type: 'cn', value: 0 },
        localParams,
      });
    }

    return {
      speciesIds,
      initialState: initialState.map(v => Math.round(v)),
      stoichMatrix,
      reactions,
      params: { ...paramValues },
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — UI PANEL
  // ═══════════════════════════════════════════════════════════════════════════

  let _currentStats = null;
  let _currentTrajectories = null;
  let _isRunning = false;

  function renderStochasticPanel(container) {
    if (!container) return;

    container.innerHTML = `
      <div class="sto-panel">
        <!-- ═══ Configuración ═══ -->
        <div class="sto-section">
          <div class="sto-hdr" data-sto-toggle="sto-config">
            <span class="sto-chev">▾</span> ⚙️ CONFIGURACIÓN ESTOCÁSTICA
          </div>
          <div class="sto-body" id="sto-config">
            <div class="sto-field">
              <label>Algoritmo:</label>
              <select id="stoAlgo" class="sto-input">
                <option value="gillespie">Gillespie SSA (exacto)</option>
                <option value="tau-leaping" selected>Tau-leaping (acelerado ~100x)</option>
              </select>
            </div>
            <div class="sto-field">
              <label>Fuente del modelo:</label>
              <select id="stoSource" class="sto-input">
                <option value="editor">Editor BioScript</option>
                <option value="sbml">Modelo SBML cargado</option>
              </select>
            </div>
            <div class="sto-row">
              <div class="sto-field">
                <label>Réplicas:</label>
                <input type="number" id="stoReplicas" class="sto-input" value="100" min="2" max="10000" step="10" />
              </div>
              <div class="sto-field">
                <label>Tiempo (min):</label>
                <input type="number" id="stoTMax" class="sto-input" value="360" min="1" />
              </div>
            </div>
            <div class="sto-row">
              <div class="sto-field">
                <label>ε (tau-leaping):</label>
                <input type="number" id="stoEpsilon" class="sto-input" value="0.03" min="0.001" max="0.5" step="0.005" />
              </div>
              <div class="sto-field">
                <label>Semilla:</label>
                <input type="number" id="stoSeed" class="sto-input" placeholder="vacío" step="1" />
              </div>
              <div class="sto-field">
                <label>Workers: <span id="stoWorkerCount">${MAX_WORKERS}</span></label>
                <div class="sto-dim">Hardware concurrency: ${(typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || '?'}</div>
              </div>
            </div>
            <div class="sto-row">
              <button class="sto-btn-primary sto-btn-lg" id="stoRunBtn">▶ Ejecutar réplicas</button>
              <button class="sto-btn" id="stoStopBtn" disabled>⏹ Detener</button>
            </div>
            <div class="sto-progress-container sto-hidden" id="stoProgressBox">
              <div class="sto-progress-bar"><div class="sto-progress-fill" id="stoProgressFill"></div></div>
              <div class="sto-progress-text" id="stoProgressText">0 / 0</div>
            </div>
          </div>
        </div>

        <!-- ═══ Resultados — Time Course ═══ -->
        <div class="sto-section">
          <div class="sto-hdr" data-sto-toggle="sto-timecourse">
            <span class="sto-chev">▸</span> 📈 CON MEDIA ± IC95%
          </div>
          <div class="sto-body sto-collapsed" id="sto-timecourse">
            <div class="sto-chart-controls">
              <label>Especie:</label>
              <select id="stoTcSpecies" class="sto-input sto-input-sm"></select>
              <label class="sto-check"><input type="checkbox" id="stoShowIndiv" /> Mostrar trazas</label>
            </div>
            <canvas id="stoTcChart" width="280" height="200" class="sto-chart"></canvas>
            <div class="sto-stat-row" id="stoTcStats"></div>
          </div>
        </div>

        <!-- ═══ Distribución final ═══ -->
        <div class="sto-section">
          <div class="sto-hdr" data-sto-toggle="sto-dist">
            <span class="sto-chev">▸</span> 📊 DISTRIBUCIÓN FINAL
          </div>
          <div class="sto-body sto-collapsed" id="sto-dist">
            <div class="sto-chart-controls">
              <label>Especie:</label>
              <select id="stoDistSpecies" class="sto-input sto-input-sm"></select>
            </div>
            <canvas id="stoDistChart" width="280" height="180" class="sto-chart"></canvas>
            <div class="sto-stat-row" id="stoDistStats"></div>
          </div>
        </div>

        <!-- ═══ Momentos estocásticos ═══ -->
        <div class="sto-section">
          <div class="sto-hdr" data-sto-toggle="sto-moments">
            <span class="sto-chev">▸</span> 📉 MOMENTOS ESTOCÁSTICOS
          </div>
          <div class="sto-body sto-collapsed" id="sto-moments">
            <div class="sto-chart-controls">
              <label>Especie:</label>
              <select id="stoMomSpecies" class="sto-input sto-input-sm"></select>
              <label>Momento:</label>
              <select id="stoMomType" class="sto-input sto-input-sm">
                <option value="var">Varianza σ²(t)</option>
                <option value="cv">CV(t) = σ/μ</option>
                <option value="fano">Fano factor σ²/μ</option>
                <option value="skew">Asimetría (skewness)</option>
                <option value="kurt">Kurtosis (exceso)</option>
              </select>
            </div>
            <canvas id="stoMomChart" width="280" height="180" class="sto-chart"></canvas>
          </div>
        </div>

        <!-- ═══ Resumen + Export ═══ -->
        <div class="sto-section">
          <div class="sto-hdr" data-sto-toggle="sto-summary">
            <span class="sto-chev">▸</span> 📋 RESUMEN & EXPORTAR
          </div>
          <div class="sto-body sto-collapsed" id="sto-summary">
            <div id="stoSummaryContent"></div>
            <div class="sto-row" style="margin-top:8px;">
              <button class="sto-btn" id="stoExportCSV">📋 CSV portapapeles</button>
              <button class="sto-btn" id="stoExportJSON">💾 JSON portapapeles</button>
            </div>
          </div>
        </div>
      </div>
    `;

    _wireStochasticUI(container);
  }

  function _wireStochasticUI(container) {
    // Toggle sections
    container.querySelectorAll('.sto-hdr[data-sto-toggle]').forEach(hdr => {
      hdr.addEventListener('click', () => {
        const bodyId = hdr.dataset.stoToggle;
        const body = container.querySelector(`#${bodyId}`);
        if (body) {
          body.classList.toggle('sto-collapsed');
          const chev = hdr.querySelector('.sto-chev');
          if (chev) chev.textContent = body.classList.contains('sto-collapsed') ? '▸' : '▾';
        }
      });
    });

    // algo change → show/hide epsilon
    const algoSel = container.querySelector('#stoAlgo');
    const epsField = container.querySelector('#stoEpsilon');
    if (algoSel && epsField) {
      algoSel.addEventListener('change', () => {
        epsField.closest('.sto-field').style.opacity = algoSel.value === 'gillespie' ? '0.4' : '1';
      });
    }

    // Run button
    const runBtn = container.querySelector('#stoRunBtn');
    const stopBtn = container.querySelector('#stoStopBtn');
    if (runBtn) runBtn.addEventListener('click', () => _executeRun(container));
    if (stopBtn) stopBtn.addEventListener('click', () => {
      _terminatePool();
      _isRunning = false;
      stopBtn.disabled = true;
      runBtn.disabled = false;
      _log('Simulación estocástica detenida', 'warn');
    });

    // Species selectors re-draw on change
    ['#stoTcSpecies', '#stoDistSpecies', '#stoMomSpecies'].forEach(sel => {
      const el = container.querySelector(sel);
      if (el) el.addEventListener('change', () => _redrawAllCharts(container));
    });
    const momType = container.querySelector('#stoMomType');
    if (momType) momType.addEventListener('change', () => _redrawMomentsChart(container));

    const showIndiv = container.querySelector('#stoShowIndiv');
    if (showIndiv) showIndiv.addEventListener('change', () => _redrawTimeCourseChart(container));

    // Export
    const csvBtn = container.querySelector('#stoExportCSV');
    if (csvBtn) csvBtn.addEventListener('click', () => _exportCSV());
    const jsonBtn = container.querySelector('#stoExportJSON');
    if (jsonBtn) jsonBtn.addEventListener('click', () => _exportJSON());
  }

  async function _executeRun(container) {
    const algo = container.querySelector('#stoAlgo')?.value || 'tau-leaping';
    const source = container.querySelector('#stoSource')?.value || 'editor';
    const nReplicas = parseInt(container.querySelector('#stoReplicas')?.value) || 100;
    const tMax = parseFloat(container.querySelector('#stoTMax')?.value) || 360;
    const epsilon = parseFloat(container.querySelector('#stoEpsilon')?.value) || 0.03;
    const seedText = container.querySelector('#stoSeed')?.value;
    const seed = seedText === undefined || String(seedText).trim() === '' ? null : Number(seedText);

    const runBtn = container.querySelector('#stoRunBtn');
    const stopBtn = container.querySelector('#stoStopBtn');
    const progressBox = container.querySelector('#stoProgressBox');
    const progressFill = container.querySelector('#stoProgressFill');
    const progressText = container.querySelector('#stoProgressText');

    if (_isRunning) return;
    _isRunning = true;
    if (runBtn) runBtn.disabled = true;
    if (stopBtn) stopBtn.disabled = false;
    if (progressBox) progressBox.classList.remove('sto-hidden');

    let payload;

    try {
      if (source === 'sbml') {
        // Use SBML model from SimAdvanced
        const SA = window.SimAdvanced;
        if (!SA?.currentModel) {
          _log('Carga un modelo SBML primero en el Motor Avanzado', 'warn');
          _isRunning = false;
          if (runBtn) runBtn.disabled = false;
          if (stopBtn) stopBtn.disabled = true;
          return;
        }

        const sbmlPayload = buildSBMLWorkerPayload(SA.currentModel);
        payload = {
          algorithm: 'tau-leaping-sbml',
          tMax,
          nReplicas,
          epsilon,
          outputInterval: tMax / 500,
          ...sbmlPayload,
        };
      } else {
        // Use editor BioScript model
        const SE = window.SimEngine;
        if (!SE) { _log('SimEngine no disponible', 'error'); return; }

        const editorCode = window._synbioState?.editor?.getModel()?.getValue();
        if (!editorCode) { _log('Abre un archivo .bio en el editor', 'warn'); _resetUI(container); return; }

        const circuit = SE.parseCircuit(editorCode);
        if (!circuit) { _log('No se detectaron partes genéticas', 'warn'); _resetUI(container); return; }

        const model = SE.buildModel(circuit);
        const molToNM = SE.PARAMS?.E_COLI?.cell_volume_L
          ? 1e9 / (6.022e23 * SE.PARAMS.E_COLI.cell_volume_L)
          : 1;

        payload = {
          algorithm: algo === 'gillespie' ? 'gillespie' : 'tau-leaping',
          model: {
            k_txn: model.k_txn,
            k_tln: model.k_tln,
            d_mRNA: model.d_mRNA,
            d_protein: model.d_protein,
            molToNM,
          },
          tMax,
          nReplicas,
          epsilon,
          outputInterval: tMax / 500,
        };
      }

      payload.seed = Number.isFinite(seed) ? seed : null;

      _log(`▶ Ejecutando ${nReplicas} réplicas [${payload.algorithm}] en ${MAX_WORKERS} workers…`, 'info');

      const result = await runParallelReplicas({
        ...payload,
        onProgress: (done, total) => {
          const pct = (done / total * 100).toFixed(0);
          if (progressFill) progressFill.style.width = `${pct}%`;
          if (progressText) progressText.textContent = `${done} / ${total} réplicas`;
        },
      });

      _currentStats = result.stats;
      _currentTrajectories = result.trajectories;
      _isRunning = false;

      if (runBtn) runBtn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
      if (progressFill) progressFill.style.width = '100%';
      if (progressText) progressText.textContent = `✓ ${nReplicas} réplicas completadas`;

      // Populate species selectors
      _populateSpeciesSelects(container, result.stats.species);

      // Draw all charts
      _redrawAllCharts(container);

      // Summary
      _renderSummary(container, result);

      // Open result sections
      ['sto-timecourse', 'sto-dist', 'sto-moments', 'sto-summary'].forEach(id => {
        const el = container.querySelector(`#${id}`);
        if (el) el.classList.remove('sto-collapsed');
        const hdr = container.querySelector(`[data-sto-toggle="${id}"]`);
        if (hdr) {
          const chev = hdr.querySelector('.sto-chev');
          if (chev) chev.textContent = '▾';
        }
      });

      const elapsed = (result.elapsed / 1000).toFixed(2);
      _log(`✓ ${nReplicas} réplicas completadas en ${elapsed}s (${MAX_WORKERS} workers, ${payload.algorithm})`, 'success');

    } catch (err) {
      _log(`Error estocástico: ${err.message}`, 'error');
      _resetUI(container);
    }
  }

  function _resetUI(container) {
    _isRunning = false;
    const runBtn = container.querySelector('#stoRunBtn');
    const stopBtn = container.querySelector('#stoStopBtn');
    if (runBtn) runBtn.disabled = false;
    if (stopBtn) stopBtn.disabled = true;
  }

  function _populateSpeciesSelects(container, species) {
    const opts = species.map(s => `<option value="${_esc(s)}">${_esc(s)}</option>`).join('');
    ['#stoTcSpecies', '#stoDistSpecies', '#stoMomSpecies'].forEach(sel => {
      const el = container.querySelector(sel);
      if (el) el.innerHTML = opts;
    });
  }

  function _redrawAllCharts(container) {
    _redrawTimeCourseChart(container);
    _redrawDistributionChart(container);
    _redrawMomentsChart(container);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — CHART RENDERERS (Canvas)
  // ═══════════════════════════════════════════════════════════════════════════

  function _redrawTimeCourseChart(container) {
    const canvas = container.querySelector('#stoTcChart');
    const statsDiv = container.querySelector('#stoTcStats');
    if (!canvas || !_currentStats) return;

    const sp = container.querySelector('#stoTcSpecies')?.value || _currentStats.species[0];
    const showIndiv = container.querySelector('#stoShowIndiv')?.checked || false;
    const stats = _currentStats;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 40, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const T = stats.time;
    const tMax = T[T.length - 1] || 1;
    const mean = stats.mean[sp];
    const lo = stats.ci95lo[sp];
    const hi = stats.ci95hi[sp];
    if (!mean) return;

    const yMax = Math.max(...hi) * 1.15 || 1;

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }

    // Y-axis labels
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = yMax * (1 - i / 4);
      ctx.fillText(v < 100 ? v.toFixed(1) : v.toFixed(0), pad.left - 3, pad.top + (i / 4) * pH + 3);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      ctx.fillText(((tMax * i / 4) / 60).toFixed(1) + 'h', pad.left + (i / 4) * pW, H - 3);
    }

    // Individual trajectories (faint)
    if (showIndiv && _currentTrajectories) {
      ctx.globalAlpha = Math.min(0.15, 3 / _currentTrajectories.length);
      ctx.strokeStyle = '#89b4fa';
      ctx.lineWidth = 0.5;
      const maxDraw = Math.min(_currentTrajectories.length, 200);
      for (let r = 0; r < maxDraw; r++) {
        const traj = _currentTrajectories[r];
        ctx.beginPath();
        for (let k = 0; k < traj.length; k++) {
          const x = pad.left + (traj[k].t / tMax) * pW;
          const y = pad.top + pH - ((traj[k][sp] || 0) / yMax) * pH;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // CI95 band
    ctx.fillStyle = '#89b4fa18';
    ctx.beginPath();
    for (let k = 0; k < T.length; k++) {
      const x = pad.left + (T[k] / tMax) * pW;
      const y = pad.top + pH - (hi[k] / yMax) * pH;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let k = T.length - 1; k >= 0; k--) {
      const x = pad.left + (T[k] / tMax) * pW;
      const y = pad.top + pH - (lo[k] / yMax) * pH;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    // CI95 borders
    ctx.strokeStyle = '#89b4fa40'; ctx.lineWidth = 0.8;
    for (const arr of [lo, hi]) {
      ctx.beginPath();
      for (let k = 0; k < T.length; k++) {
        const x = pad.left + (T[k] / tMax) * pW;
        const y = pad.top + pH - (arr[k] / yMax) * pH;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Mean line
    ctx.strokeStyle = '#89b4fa'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < T.length; k++) {
      const x = pad.left + (T[k] / tMax) * pW;
      const y = pad.top + pH - (mean[k] / yMax) * pH;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Legend
    ctx.fillStyle = '#cdd6f4'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`${sp} — media ± IC95%  (N=${stats.replicas})`, pad.left + 4, pad.top + 10);

    // Stats text
    if (statsDiv) {
      const lastMean = mean[mean.length - 1];
      const lastStd = stats.std[sp][stats.std[sp].length - 1];
      const lastCV = stats.cv[sp][stats.cv[sp].length - 1];
      const lastFano = stats.fano[sp][stats.fano[sp].length - 1];
      statsDiv.innerHTML = `
        <span class="sto-stat">μ = ${lastMean?.toFixed(1) || '?'}</span>
        <span class="sto-stat">σ = ${lastStd?.toFixed(1) || '?'}</span>
        <span class="sto-stat">CV = ${lastCV?.toFixed(3) || '?'}</span>
        <span class="sto-stat">Fano = ${lastFano?.toFixed(3) || '?'}</span>
      `;
    }
  }

  function _redrawDistributionChart(container) {
    const canvas = container.querySelector('#stoDistChart');
    const statsDiv = container.querySelector('#stoDistStats');
    if (!canvas || !_currentStats) return;

    const sp = container.querySelector('#stoDistSpecies')?.value || _currentStats.species[0];
    const values = _currentStats.finalDistribution[sp];
    if (!values || values.length === 0) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 8, bottom: 25, left: 35, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    // Histogram bins (Sturges' rule)
    const nBins = Math.max(10, Math.ceil(1 + 3.322 * Math.log10(values.length)));
    const vMin = Math.min(...values);
    const vMax = Math.max(...values);
    const binWidth = (vMax - vMin) / nBins || 1;

    const bins = new Array(nBins).fill(0);
    for (const v of values) {
      let idx = Math.floor((v - vMin) / binWidth);
      if (idx >= nBins) idx = nBins - 1;
      if (idx < 0) idx = 0;
      bins[idx]++;
    }

    const maxCount = Math.max(...bins) || 1;

    // Draw bars
    const barW = pW / nBins;
    for (let i = 0; i < nBins; i++) {
      const bH = (bins[i] / maxCount) * pH;
      const x = pad.left + i * barW;
      const y = pad.top + pH - bH;

      ctx.fillStyle = '#89b4fa40';
      ctx.fillRect(x, y, barW - 1, bH);
      ctx.fillStyle = '#89b4fa';
      ctx.fillRect(x, y, barW - 1, Math.min(bH, 2));
    }

    // Overlay normal curve
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
    const std = Math.sqrt(variance);
    if (std > 0) {
      ctx.strokeStyle = '#f9e2af'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      const scaleFactor = values.length * binWidth;
      for (let px = 0; px < pW; px++) {
        const v = vMin + (px / pW) * (vMax - vMin);
        const pdf = (1 / (std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((v - mean) / std) ** 2);
        const yPdf = pad.top + pH - (pdf * scaleFactor / maxCount) * pH;
        if (px === 0) ctx.moveTo(pad.left + px, yPdf); else ctx.lineTo(pad.left + px, yPdf);
      }
      ctx.stroke();
    }

    // X-axis labels
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const v = vMin + (i / 4) * (vMax - vMin);
      ctx.fillText(v.toFixed(0), pad.left + (i / 4) * pW, H - 3);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cdd6f4'; ctx.font = '9px monospace';
    ctx.fillText(`${sp} (t_final)  N=${values.length}`, pad.left + 4, pad.top + 10);

    // Stats
    if (statsDiv) {
      const bc = _currentStats.bimodalityIndex?.[sp] || 0;
      statsDiv.innerHTML = `
        <span class="sto-stat">μ = ${mean.toFixed(1)}</span>
        <span class="sto-stat">σ = ${std.toFixed(1)}</span>
        <span class="sto-stat">BC = ${bc.toFixed(3)} ${bc > 0.555 ? '⚠ bimodal' : ''}</span>
      `;
    }
  }

  function _redrawMomentsChart(container) {
    const canvas = container.querySelector('#stoMomChart');
    if (!canvas || !_currentStats) return;

    const sp = container.querySelector('#stoMomSpecies')?.value || _currentStats.species[0];
    const momType = container.querySelector('#stoMomType')?.value || 'var';
    const moments = _currentStats.moments[sp];
    if (!moments) return;

    const dataMap = {
      var: { data: moments.var, label: 'Varianza σ²(t)', color: '#f38ba8' },
      cv: { data: _currentStats.cv[sp], label: 'CV(t) = σ/μ', color: '#a6e3a1' },
      fano: { data: _currentStats.fano[sp], label: 'Fano factor σ²/μ', color: '#fab387' },
      skew: { data: moments.skew, label: 'Skewness(t)', color: '#cba6f7' },
      kurt: { data: moments.kurt, label: 'Kurtosis exceso(t)', color: '#94e2d5' },
    };

    const { data, label, color } = dataMap[momType] || dataMap.var;
    if (!data) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 45, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const T = _currentStats.time;
    const tMax = T[T.length - 1] || 1;

    let yMin = Math.min(...data);
    let yMax = Math.max(...data);
    if (yMin === yMax) { yMin -= 1; yMax += 1; }
    const yRange = yMax - yMin;
    yMin -= yRange * 0.05;
    yMax += yRange * 0.05;
    const yR = yMax - yMin || 1;

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = yMax - (i / 4) * yR;
      ctx.fillText(v.toFixed(2), pad.left - 3, pad.top + (i / 4) * pH + 3);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      ctx.fillText(((tMax * i / 4) / 60).toFixed(1) + 'h', pad.left + (i / 4) * pW, H - 3);
    }

    // Poisson reference line for Fano = 1
    if (momType === 'fano') {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#585b7040';
      ctx.lineWidth = 1;
      const refY = pad.top + pH - ((1 - yMin) / yR) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, refY); ctx.lineTo(W - pad.right, refY); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#585b70'; ctx.font = '8px monospace'; ctx.textAlign = 'left';
      ctx.fillText('Poisson', W - pad.right - 40, refY - 4);
    }

    // Zero line for skewness/kurtosis
    if (momType === 'skew' || momType === 'kurt') {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#585b7040'; ctx.lineWidth = 1;
      const zeroY = pad.top + pH - ((0 - yMin) / yR) * pH;
      ctx.beginPath(); ctx.moveTo(pad.left, zeroY); ctx.lineTo(W - pad.right, zeroY); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Data line
    ctx.strokeStyle = color; ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let k = 0; k < T.length; k++) {
      const x = pad.left + (T[k] / tMax) * pW;
      const y = pad.top + pH - ((data[k] - yMin) / yR) * pH;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Glow
    ctx.strokeStyle = color + '30'; ctx.lineWidth = 4; ctx.stroke();

    // Label
    ctx.fillStyle = '#cdd6f4'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`${sp} — ${label}`, pad.left + 4, pad.top + 10);
  }

  function _renderSummary(container, result) {
    const div = container.querySelector('#stoSummaryContent');
    if (!div || !result.stats) return;

    const s = result.stats;
    const elapsed = (result.elapsed / 1000).toFixed(2);
    const algo = result.meta?.[0]?.leaps !== undefined ? 'tau-leaping' : 'Gillespie SSA';

    let html = `
      <table class="sto-table">
        <tr><td>Algoritmo</td><td class="sto-val">${algo}</td></tr>
        <tr><td>Réplicas</td><td class="sto-val">${s.replicas}</td></tr>
        <tr><td>Workers usados</td><td class="sto-val">${MAX_WORKERS}</td></tr>
        <tr><td>Tiempo total</td><td class="sto-val">${elapsed}s</td></tr>
        <tr><td>Puntos / réplica</td><td class="sto-val">${s.time.length}</td></tr>
    `;

    if (result.meta && result.meta[0]?.leaps !== undefined) {
      const totalLeaps = result.meta.reduce((a, m) => a + (m.leaps || 0), 0);
      const totalSSA = result.meta.reduce((a, m) => a + (m.ssaSteps || 0), 0);
      html += `
        <tr><td>Total leaps</td><td class="sto-val">${totalLeaps.toLocaleString()}</td></tr>
        <tr><td>SSA fallback steps</td><td class="sto-val">${totalSSA.toLocaleString()}</td></tr>
        <tr><td>Ratio leap/SSA</td><td class="sto-val">${totalSSA > 0 ? (totalLeaps / totalSSA).toFixed(1) + 'x' : '∞'}</td></tr>
      `;
    }

    html += '</table><div class="sto-sub-header" style="margin-top:8px;">Estadísticas finales por especie:</div><table class="sto-table"><tr><th>Especie</th><th>μ</th><th>σ</th><th>CV</th><th>Fano</th><th>BC</th></tr>';
    for (const sp of s.species) {
      const lastIdx = s.mean[sp].length - 1;
      const mu = s.mean[sp][lastIdx];
      const sigma = s.std[sp][lastIdx];
      const cv = s.cv[sp][lastIdx];
      const fano = s.fano[sp][lastIdx];
      const bc = s.bimodalityIndex[sp];
      html += `<tr>
        <td class="sto-sp">${_esc(sp)}</td>
        <td>${mu?.toFixed(1)}</td><td>${sigma?.toFixed(1)}</td>
        <td>${cv?.toFixed(3)}</td><td>${fano?.toFixed(3)}</td>
        <td class="${bc > 0.555 ? 'sto-warn' : ''}">${bc?.toFixed(3)}</td>
      </tr>`;
    }
    html += '</table>';

    div.innerHTML = html;
  }

  function _exportCSV() {
    if (!_currentStats) { _log('No hay datos para exportar', 'warn'); return; }
    const s = _currentStats;
    const cols = ['time'];
    for (const sp of s.species) cols.push(`${sp}_mean`, `${sp}_std`, `${sp}_ci95lo`, `${sp}_ci95hi`);
    const rows = [cols.join(',')];
    for (let k = 0; k < s.time.length; k++) {
      const row = [s.time[k]];
      for (const sp of s.species) {
        row.push(s.mean[sp][k], s.std[sp][k], s.ci95lo[sp][k], s.ci95hi[sp][k]);
      }
      rows.push(row.join(','));
    }
    navigator.clipboard.writeText(rows.join('\n')).then(() => {
      _log(`CSV copiado: ${s.time.length} filas × ${cols.length} columnas`, 'success');
    }).catch(() => _log('Error copiando al portapapeles', 'error'));
  }

  function _exportJSON() {
    if (!_currentStats) { _log('No hay datos', 'warn'); return; }
    const payload = {
      replicas: _currentStats.replicas,
      species: _currentStats.species,
      time: _currentStats.time,
      mean: _currentStats.mean,
      std: _currentStats.std,
      ci95lo: _currentStats.ci95lo,
      ci95hi: _currentStats.ci95hi,
      cv: _currentStats.cv,
      fano: _currentStats.fano,
      moments: _currentStats.moments,
      bimodalityIndex: _currentStats.bimodalityIndex,
    };
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2)).then(() => {
      _log('JSON copiado al portapapeles', 'success');
    }).catch(() => _log('Error copiando', 'error'));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectStyles() {
    if (document.getElementById('synbio-sto-css')) return;
    const style = document.createElement('style');
    style.id = 'synbio-sto-css';
    style.textContent = `
/* ═══ Stochastic Engine Panel ═══ */
.sto-panel { font-size: 12px; }
.sto-section { border-bottom: 1px solid var(--border, #30363d); }
.sto-hdr {
  display: flex; align-items: center; gap: 6px; padding: 7px 8px;
  font-size: 11px; font-weight: 600; text-transform: uppercase;
  letter-spacing: 0.5px; color: var(--fg-muted, #a6adc8);
  cursor: pointer; user-select: none;
}
.sto-hdr:hover { background: var(--hover, #181825); }
.sto-chev { font-size: 10px; min-width: 10px; color: var(--fg-dim, #6c7086); }
.sto-body { padding: 8px; }
.sto-collapsed { display: none !important; }
.sto-hidden { display: none !important; }

.sto-field { margin-bottom: 8px; }
.sto-field label { display: block; font-size: 10px; color: var(--fg-muted, #a6adc8); margin-bottom: 2px; }
.sto-row { display: flex; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; align-items: flex-end; }
.sto-input {
  width: 100%; box-sizing: border-box; background: var(--input-bg, #181825);
  color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
  border-radius: 4px; padding: 5px 8px; font-size: 11px; font-family: inherit;
}
.sto-input:focus { border-color: var(--accent, #89b4fa); outline: none; }
.sto-input-sm { width: auto; min-width: 80px; display: inline-block; }
.sto-dim { font-size: 9px; color: var(--fg-dim, #585b70); }

.sto-btn, .sto-btn-primary {
  background: var(--btn-bg, #313244); color: var(--fg, #cdd6f4);
  border: 1px solid var(--border, #45475a); border-radius: 4px;
  padding: 5px 10px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.sto-btn:hover { background: var(--btn-hover, #45475a); }
.sto-btn-primary { background: var(--accent, #89b4fa); color: #1e1e2e; border: none; font-weight: 600; }
.sto-btn-primary:hover { background: #74c7ec; }
.sto-btn-lg { padding: 8px 14px; font-size: 12px; }

.sto-progress-container { margin-top: 8px; }
.sto-progress-bar { height: 6px; background: #181825; border-radius: 3px; overflow: hidden; }
.sto-progress-fill { height: 100%; background: linear-gradient(90deg, #89b4fa, #74c7ec); transition: width 0.15s; width: 0%; }
.sto-progress-text { font-size: 10px; color: var(--fg-muted, #a6adc8); margin-top: 3px; text-align: center; }

.sto-chart-controls { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 10px; color: var(--fg-muted, #a6adc8); flex-wrap: wrap; }
.sto-check { display: flex; align-items: center; gap: 3px; font-size: 10px; cursor: pointer; }
.sto-chart {
  width: 100%; border-radius: 6px; background: #0d1117;
  border: 1px solid var(--border, #30363d); margin-top: 4px;
}

.sto-stat-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.sto-stat { font-size: 10px; color: var(--fg-muted, #a6adc8); font-family: monospace; }

.sto-table { width: 100%; font-size: 10px; border-collapse: collapse; }
.sto-table th { text-align: left; padding: 3px 4px; color: var(--fg-dim, #6c7086); font-weight: 600; border-bottom: 1px solid var(--border,#30363d); }
.sto-table td { padding: 2px 4px; font-family: monospace; color: var(--fg, #cdd6f4); }
.sto-table tr:hover td { background: var(--hover,#1e1e2e); }
.sto-val { color: #89b4fa; }
.sto-sp { color: #a6e3a1; font-weight: 500; }
.sto-warn { color: #f9e2af !important; font-weight: 600; }
.sto-sub-header {
  font-size: 10px; font-weight: 600; color: var(--fg-dim,#6c7086);
  text-transform: uppercase; letter-spacing: 0.5px; margin: 4px 0;
}
    `;
    document.head.appendChild(style);
  }

  if (typeof document !== 'undefined') _injectStyles();

  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function _esc(s) {
    if (!s) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _log(msg, level = 'info') {
    if (typeof window.log === 'function') window.log(msg, level);
    else console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](`[Stochastic] ${msg}`);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    VERSION,
    runParallelReplicas,
    computeStatistics,
    buildSBMLWorkerPayload,
    renderStochasticPanel,

    get stats() { return _currentStats; },
    get trajectories() { return _currentTrajectories; },
    get isRunning() { return _isRunning; },
    get workerCount() { return MAX_WORKERS; },

    shutdown: _terminatePool,
    terminateWorkers: _terminatePool,
  };
})();
if (typeof window !== 'undefined') window.StochasticEngine = StochasticEngine;
if (typeof module === 'object' && module.exports) module.exports = StochasticEngine;
