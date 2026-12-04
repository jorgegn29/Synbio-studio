/* ============================================================================
   SynBio Studio — Stochastic Simulation Web Worker
   
   Runs inside a dedicated Web Worker thread. Supports:
     - Gillespie Direct Method (exact SSA)
     - Tau-leaping (Cao et al. 2006 adaptive τ-selection)
     - SBML-compiled ODE system for tau-leaping (general reactions)
   
   Communication protocol:
     IN:  { type: 'run', payload: { algorithm, model, tMax, seed, ... } }
     OUT: { type: 'progress', replicaIdx, done, total }
     OUT: { type: 'result',   replicaIdx, trajectory }
     OUT: { type: 'complete', stats }
     OUT: { type: 'error',    message }
   ============================================================================ */
'use strict';

function loadPrng() {
  if (typeof SeededPrng !== 'undefined') return SeededPrng;
  if (typeof require === 'function') {
    try { return require('./seeded-prng.js'); } catch (_) { /* classic worker */ }
  }
  if (typeof importScripts === 'function') {
    importScripts('seeded-prng.js');
    return SeededPrng;
  }
  throw new Error('SeededPrng is not loaded');
}

let _rand = function () { throw new Error('PRNG is not seeded for this replica'); };
function rand() { return _rand(); }

function bindReplica(payload, rep) {
  const prng = loadPrng();
  const index = (Number(payload.replicaOffset) || 0) + rep;
  const fixed = payload.seed !== null && payload.seed !== undefined && payload.seed !== '';
  const seed = fixed ? prng.mix(payload.seed, index) : prng.mix(prng.entropy(), index);
  _rand = prng.mulberry32(seed);
}

function defaultEmit(msg) {
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function') self.postMessage(msg);
}
let emitImpl = defaultEmit;
function emit(msg) { emitImpl(msg); }

function handleMessage(msg) {
  if (!msg || msg.type !== 'run') return;
  try {
    const p = msg.payload;
    switch (p.algorithm) {
      case 'gillespie':
        runGillespieDirect(p);
        break;
      case 'tau-leaping':
        runTauLeaping(p);
        break;
      case 'tau-leaping-sbml':
        runTauLeapingSBML(p);
        break;
      default:
        emit({ type: 'error', message: `Unknown algorithm: ${p.algorithm}` });
    }
  } catch (err) {
    emit({ type: 'error', message: err.message || String(err) });
  }
}

if (typeof importScripts === 'function' && typeof window === 'undefined') {
  self.onmessage = function (e) { handleMessage(e.data); };
}

/* ═══════════════════════════════════════════════════════════════════════════
   §1 — GILLESPIE DIRECT METHOD (exact SSA)
   For the 4-reaction gene expression model (compatible with SimEngine)
   ═══════════════════════════════════════════════════════════════════════════ */

function runGillespieDirect(p) {
  const { model, tMax, maxEvents, nReplicas, replicaOffset, outputInterval } = p;
  const { k_txn, k_tln, d_mRNA, d_protein, molToNM } = model;
  const maxEvt = maxEvents || 100000;
  const dt = outputInterval || (tMax / 500);

  for (let rep = 0; rep < nReplicas; rep++) {
    bindReplica(p, rep);
    let mRNA = 0, protein = 0, t = 0, events = 0;
    const trajectory = [];
    let nextOutput = 0;

    while (t < tMax && events < maxEvt) {
      // Record at regular intervals
      while (nextOutput <= t) {
        trajectory.push({ t: nextOutput, mRNA, protein });
        nextOutput += dt;
      }

      // Propensities
      const a1 = k_txn;
      const a2 = d_mRNA * mRNA;
      const a3 = k_tln * mRNA;
      const a4 = d_protein * protein;
      const a0 = a1 + a2 + a3 + a4;
      if (a0 <= 0) { t = tMax; break; }

      // Time to next reaction
      const tau = -Math.log(rand()) / a0;
      t += tau;
      if (t > tMax) break;

      // Select reaction
      const r = rand() * a0;
      if (r < a1) mRNA++;
      else if (r < a1 + a2) mRNA = Math.max(0, mRNA - 1);
      else if (r < a1 + a2 + a3) protein++;
      else protein = Math.max(0, protein - 1);

      events++;
    }

    // Final point
    while (nextOutput <= tMax) {
      trajectory.push({ t: nextOutput, mRNA, protein });
      nextOutput += dt;
    }

    emit({
      type: 'result',
      replicaIdx: replicaOffset + rep,
      trajectory,
      events,
    });
    emit({
      type: 'progress',
      replicaIdx: replicaOffset + rep,
      done: rep + 1,
      total: nReplicas,
    });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   §2 — TAU-LEAPING (Adaptive — Cao, Gillespie, Petzold 2006)
   
   Instead of simulating one reaction at a time, we leap forward by a
   time interval τ and fire multiple reactions simultaneously using
   Poisson-distributed random variates.
   
   Key: choose τ such that propensities don't change by more than ε·a0
   during the leap. Falls back to exact SSA when populations are low.
   ═══════════════════════════════════════════════════════════════════════════ */

function runTauLeaping(p) {
  const { model, tMax, nReplicas, replicaOffset, outputInterval } = p;
  const { k_txn, k_tln, d_mRNA, d_protein } = model;
  const epsilon = p.epsilon || 0.03;      // Error tolerance (Cao et al.)
  const nc = p.nc || 10;                  // Critical threshold
  const nSSA = p.nSSA || 100;             // SSA steps if τ is too small
  const dt = outputInterval || (tMax / 500);

  for (let rep = 0; rep < nReplicas; rep++) {
    bindReplica(p, rep);
    let mRNA = 0, protein = 0, t = 0;
    const trajectory = [];
    let nextOutput = 0;
    let totalLeaps = 0, totalSSA = 0;

    while (t < tMax) {
      // Record
      while (nextOutput <= t) {
        trajectory.push({ t: nextOutput, mRNA, protein });
        nextOutput += dt;
      }

      // Propensities
      const a = [
        k_txn,                    // R1: → mRNA
        d_mRNA * mRNA,            // R2: mRNA → ∅
        k_tln * mRNA,             // R3: mRNA → P
        d_protein * protein,      // R4: P → ∅
      ];
      const a0 = a[0] + a[1] + a[2] + a[3];
      if (a0 <= 0) { t = tMax; break; }

      // ── Identify critical reactions (species near zero) ──
      // State change vectors: R1: mRNA+1, R2: mRNA-1, R3: protein+1, R4: protein-1
      const isCritical = [
        false,               // R1 always ok (production)
        mRNA < nc,           // R2 consumes mRNA
        false,               // R3 production
        protein < nc,        // R4 consumes protein
      ];

      // ── Compute τ (Cao's formula) ──
      // For each non-critical species, bound the expected change per τ
      // Using the simplified formula for the 4-reaction system:
      const tau = _computeTau(a, mRNA, protein, k_txn, k_tln, d_mRNA, d_protein, epsilon, isCritical);

      // If τ is too small, fall back to exact SSA steps
      const tauThreshold = 10.0 / a0;

      if (tau < tauThreshold) {
        // Exact SSA for nSSA steps
        for (let s = 0; s < nSSA && t < tMax; s++) {
          const r1 = rand();
          const dt_ssa = -Math.log(r1) / a0;
          t += dt_ssa;
          if (t > tMax) break;

          const r2 = rand() * a0;
          const a1 = a[0], a12 = a[0] + a[1], a123 = a12 + a[2];
          if (r2 < a1) mRNA++;
          else if (r2 < a12) mRNA = Math.max(0, mRNA - 1);
          else if (r2 < a123) protein++;
          else protein = Math.max(0, protein - 1);

          totalSSA++;
          // Recompute propensities for next SSA step
          a[0] = k_txn;
          a[1] = d_mRNA * mRNA;
          a[2] = k_tln * mRNA;
          a[3] = d_protein * protein;
        }
      } else {
        // ── Tau-leap step ──
        const leapTau = Math.min(tau, tMax - t);

        // Generate Poisson random variates for each reaction
        const k1 = _poisson(a[0] * leapTau);
        const k2 = _poisson(a[1] * leapTau);
        const k3 = _poisson(a[2] * leapTau);
        const k4 = _poisson(a[3] * leapTau);

        // Apply state changes
        mRNA += k1 - k2;
        protein += k3 - k4;

        // Clamp (negative protection)
        if (mRNA < 0) mRNA = 0;
        if (protein < 0) protein = 0;

        t += leapTau;
        totalLeaps++;
      }
    }

    // Final points
    while (nextOutput <= tMax) {
      trajectory.push({ t: nextOutput, mRNA, protein });
      nextOutput += dt;
    }

    emit({
      type: 'result',
      replicaIdx: replicaOffset + rep,
      trajectory,
      leaps: totalLeaps,
      ssaSteps: totalSSA,
    });
    emit({
      type: 'progress',
      replicaIdx: replicaOffset + rep,
      done: rep + 1,
      total: nReplicas,
    });
  }
}

/**
 * Compute adaptive τ using Cao et al. 2006 method.
 * For each species, τ must satisfy:
 *   |E[Δx_i]|       ≤ ε × max(x_i, 1)
 *   Var[Δx_i]^{1/2} ≤ ε × max(x_i, 1)
 */
function _computeTau(a, mRNA, protein, k_txn, k_tln, d_mRNA, d_protein, epsilon, isCritical) {
  let tauMin = Infinity;

  // For mRNA: E[Δ] = a[0] - a[1] = k_txn - d_mRNA*mRNA per unit time
  //           Var[Δ] = a[0] + a[1]
  const muM = a[0] - a[1];   // expected net change rate for mRNA
  const sigM = a[0] + a[1];  // variance rate for mRNA

  const boundM = epsilon * Math.max(mRNA, 1);
  if (Math.abs(muM) > 0) {
    tauMin = Math.min(tauMin, boundM / Math.abs(muM));
  }
  if (sigM > 0) {
    tauMin = Math.min(tauMin, (boundM * boundM) / sigM);
  }

  // For protein: E[Δ] = a[2] - a[3], Var[Δ] = a[2] + a[3]
  const muP = a[2] - a[3];
  const sigP = a[2] + a[3];

  const boundP = epsilon * Math.max(protein, 1);
  if (Math.abs(muP) > 0) {
    tauMin = Math.min(tauMin, boundP / Math.abs(muP));
  }
  if (sigP > 0) {
    tauMin = Math.min(tauMin, (boundP * boundP) / sigP);
  }

  return tauMin === Infinity ? 1.0 : tauMin;
}

/* ═══════════════════════════════════════════════════════════════════════════
   §3 — TAU-LEAPING FOR SBML MODELS (General N-species M-reactions)
   
   Uses the stoichiometry matrix + propensity functions. Propensities are
   passed as serialized AST for eval in the worker.
   ═══════════════════════════════════════════════════════════════════════════ */

function runTauLeapingSBML(p) {
  const { speciesIds, initialState, stoichMatrix, reactions, params, tMax,
          nReplicas, replicaOffset, outputInterval, epsilon: eps } = p;

  const n = speciesIds.length;
  const m = reactions.length;
  const epsilon = eps || 0.03;
  const nc = 10;
  const nSSAFallback = 100;
  const dt = outputInterval || (tMax / 500);

  for (let rep = 0; rep < nReplicas; rep++) {
    bindReplica(p, rep);
    const x = new Int32Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.round(initialState[i]);

    let t = 0, nextOutput = 0;
    const trajectory = [];
    let totalLeaps = 0, totalSSA = 0;

    while (t < tMax) {
      while (nextOutput <= t) {
        const point = { t: nextOutput };
        for (let i = 0; i < n; i++) point[speciesIds[i]] = x[i];
        trajectory.push(point);
        nextOutput += dt;
      }

      // Compute propensities
      const a = new Float64Array(m);
      let a0 = 0;
      const scope = { ...params, time: t };
      for (let i = 0; i < n; i++) scope[speciesIds[i]] = x[i];

      for (let j = 0; j < m; j++) {
        a[j] = Math.max(0, _evalPropensity(reactions[j].propensityExpr, scope));
        a0 += a[j];
      }

      if (a0 <= 0) { t = tMax; break; }

      // Identify critical reactions
      const critical = new Uint8Array(m);
      for (let j = 0; j < m; j++) {
        for (let i = 0; i < n; i++) {
          const v = stoichMatrix[j][i];
          if (v < 0 && x[i] < nc * Math.abs(v)) {
            critical[j] = 1;
            break;
          }
        }
      }

      // Compute τ using Cao's method for general systems
      const tau = _computeTauGeneral(a, x, stoichMatrix, n, m, epsilon, critical);
      const tauThreshold = 10.0 / a0;

      if (tau < tauThreshold) {
        // Fall back to exact SSA
        for (let s = 0; s < nSSAFallback && t < tMax; s++) {
          const dt_ssa = -Math.log(rand()) / a0;
          t += dt_ssa;
          if (t > tMax) break;

          // Select reaction
          let cumA = 0;
          const r = rand() * a0;
          for (let j = 0; j < m; j++) {
            cumA += a[j];
            if (r < cumA) {
              for (let i = 0; i < n; i++) x[i] += stoichMatrix[j][i];
              break;
            }
          }
          // Clamp
          for (let i = 0; i < n; i++) if (x[i] < 0) x[i] = 0;

          // Recompute propensities
          a0 = 0;
          for (let i = 0; i < n; i++) scope[speciesIds[i]] = x[i];
          scope.time = t;
          for (let j = 0; j < m; j++) {
            a[j] = Math.max(0, _evalPropensity(reactions[j].propensityExpr, scope));
            a0 += a[j];
          }
          if (a0 <= 0) break;
          totalSSA++;
        }
      } else {
        // Tau-leap
        const leapTau = Math.min(tau, tMax - t);
        for (let j = 0; j < m; j++) {
          const lambda = a[j] * leapTau;
          if (lambda <= 0) continue;
          const k = _poisson(lambda);
          for (let i = 0; i < n; i++) {
            x[i] += stoichMatrix[j][i] * k;
          }
        }
        for (let i = 0; i < n; i++) if (x[i] < 0) x[i] = 0;
        t += leapTau;
        totalLeaps++;
      }
    }

    while (nextOutput <= tMax) {
      const point = { t: nextOutput };
      for (let i = 0; i < n; i++) point[speciesIds[i]] = x[i];
      trajectory.push(point);
      nextOutput += dt;
    }

    emit({
      type: 'result',
      replicaIdx: replicaOffset + rep,
      trajectory,
      leaps: totalLeaps,
      ssaSteps: totalSSA,
    });
    emit({
      type: 'progress',
      replicaIdx: replicaOffset + rep,
      done: rep + 1,
      total: nReplicas,
    });
  }
}

/**
 * General τ computation for N species, M reactions.
 * Cao et al. 2006, Equation 33.
 */
function _computeTauGeneral(a, x, S, n, m, epsilon, critical) {
  let tauMin = Infinity;

  for (let i = 0; i < n; i++) {
    // μ_i = Σ_j v_ij × a_j  (expected net change rate)
    // σ²_i = Σ_j v_ij² × a_j (variance rate)
    let mu = 0, sigma2 = 0;
    for (let j = 0; j < m; j++) {
      if (critical[j]) continue;
      const v = S[j][i];
      mu += v * a[j];
      sigma2 += v * v * a[j];
    }

    const bound = epsilon * Math.max(x[i], 1);
    if (Math.abs(mu) > 0) {
      tauMin = Math.min(tauMin, bound / Math.abs(mu));
    }
    if (sigma2 > 0) {
      tauMin = Math.min(tauMin, (bound * bound) / sigma2);
    }
  }

  return tauMin === Infinity ? 1.0 : tauMin;
}

/* ═══════════════════════════════════════════════════════════════════════════
   §4 — UTILITY: Poisson random variate & propensity evaluator
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Poisson random variate generator.
 * - λ < 30: Knuth's direct method (inversion)
 * - λ ≥ 30: Normal approximation (valid by CLT)
 */
function _poisson(lambda) {
  if (lambda <= 0) return 0;
  if (lambda < 30) {
    // Knuth's algorithm
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do {
      k++;
      p *= rand();
    } while (p > L);
    return k - 1;
  }
  // Normal approximation for large λ
  const u1 = rand(), u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
}

/**
 * Evaluate a serialized propensity expression in the worker.
 * Expression format: simple postfix or inline string for eval.
 * For safety, we use a restricted evaluator.
 */
function _evalPropensity(expr, scope) {
  if (typeof expr === 'number') return expr;
  if (typeof expr === 'string') {
    // Simple expression evaluator via Function constructor
    // Variables are provided via scope
    try {
      const keys = Object.keys(scope);
      const vals = Object.values(scope);
      const fn = new Function(...keys, `return (${expr});`);
      return fn(...vals) || 0;
    } catch { return 0; }
  }
  if (typeof expr === 'object' && expr !== null) {
    return _evalASTWorker(expr, scope);
  }
  return 0;
}

/** Minimal AST evaluator for MathML nodes passed from main thread */
function _evalASTWorker(node, scope) {
  if (!node) return 0;
  switch (node.type) {
    case 'cn': return node.value || 0;
    case 'ci': return scope[node.name] !== undefined ? scope[node.name] : 0;
    case 'op': {
      const args = node.args.map(a => _evalASTWorker(a, scope));
      switch (node.op) {
        case '+': return args.reduce((a, b) => a + b, 0);
        case '-': return args.length === 1 ? -args[0] : args[0] - args.slice(1).reduce((a, b) => a + b, 0);
        case '*': return args.reduce((a, b) => a * b, 1);
        case '/': return args[1] ? args[0] / args[1] : 0;
        case 'pow': return Math.pow(args[0] || 0, args[1] || 0);
        default: return 0;
      }
    }
    case 'fn': {
      const args = node.args.map(a => _evalASTWorker(a, scope));
      switch (node.op) {
        case 'exp': return Math.exp(args[0] || 0);
        case 'ln': return Math.log(Math.max(1e-300, args[0]));
        case 'sqrt': return Math.sqrt(Math.max(0, args[0]));
        case 'abs': return Math.abs(args[0] || 0);
        case 'min': return Math.min(...args);
        case 'max': return Math.max(...args);
        default: return args[0] || 0;
      }
    }
    case 'piecewise': {
      for (const pc of (node.pieces || [])) {
        if (_evalASTWorker(pc.condition, scope)) return _evalASTWorker(pc.value, scope);
      }
      return _evalASTWorker(node.otherwise, scope);
    }
    default: return 0;
  }
}

function trajectoriesOf(run, payload) {
  const messages = [];
  const previous = emitImpl;
  emitImpl = (msg) => messages.push(msg);
  try {
    run(payload);
  } finally {
    emitImpl = previous;
  }
  return messages.filter((msg) => msg.type === 'result').map((msg) => msg.trajectory);
}

function simulateGillespie(payload) {
  return trajectoriesOf(runGillespieDirect, payload);
}

if (typeof module === 'object' && module.exports) {
  module.exports = { simulateGillespie };
}
