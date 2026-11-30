/* ============================================================================
   SynBio Studio — Multiscale Simulation Engine  (multiscale-engine.js)

   Four-level biological simulation hierarchy with scale coupling:

   §1  Molecular Scale   – RNA secondary structure (Nussinov/MFE), RBS folding
   §2  Cellular Scale     – ODE/SSA gene expression (bridge to SimEngine/SimAdvanced)
   §3  Population Scale   – Monod growth, chemostat, quorum sensing
   §4  Bioreactor Scale   – Fed-batch, CSTR, dissolved O₂, pH, temperature
   §5  Scale Coupling     – Upward/downward parameter passing between levels
   §6  UI Panels
   §7  CSS Injection
   §8  Public API

   References:
   - Nussinov et al. (1978) RNA folding algorithm
   - Turner (2004) Nearest-neighbor thermodynamic parameters for RNA
   - Monod (1949) Growth kinetics of bacterial cultures
   - Bailey & Ollis (1986) Biochemical Engineering Fundamentals
   - Garcia-Ochoa & Gomez (2009) Bioreactor scale-up: kLa
   ============================================================================ */

window.MultiscaleEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — MOLECULAR SCALE: RNA Secondary Structure
  //
  // Implements:
  //  1a) Nussinov algorithm – Maximum base-pair counting
  //  1b) Minimum Free Energy (MFE) via DP – Nearest-neighbor model (simplified)
  //  1c) RBS folding energy → Translation initiation rate
  //  1d) Dot-bracket notation
  // ═══════════════════════════════════════════════════════════════════════════

  const RNA = (() => {
    // Canonical base pairs: AU, UA, GC, CG, GU, UG
    const CAN_PAIR = new Set(['AU', 'UA', 'GC', 'CG', 'GU', 'UG']);

    // Simplified stacking energies (kcal/mol) from Turner 2004 (subset)
    // Key: XY/WZ where 5'→3' is X..Y paired with 3'←5' W..Z
    const STACK_ENERGY = {
      'CG/CG': -3.30, 'CG/GC': -2.40, 'CG/GU': -2.10, 'CG/UG': -1.40,
      'CG/AU': -2.10, 'CG/UA': -2.10,
      'GC/CG': -3.40, 'GC/GC': -3.30, 'GC/GU': -1.40, 'GC/UG': -2.10,
      'GC/AU': -2.40, 'GC/UA': -2.10,
      'GU/CG': -2.50, 'GU/GC': -1.50, 'GU/GU': -0.50, 'GU/UG': -0.50,
      'GU/AU': -1.30, 'GU/UA': -1.00,
      'UG/CG': -1.50, 'UG/GC': -2.50, 'UG/GU': -0.50, 'UG/UG': -0.50,
      'UG/AU': -1.00, 'UG/UA': -1.30,
      'AU/CG': -2.10, 'AU/GC': -2.40, 'AU/GU': -0.60, 'AU/UG': -1.30,
      'AU/AU': -0.90, 'AU/UA': -1.10,
      'UA/CG': -2.10, 'UA/GC': -2.10, 'UA/GU': -1.00, 'UA/UG': -0.60,
      'UA/AU': -1.10, 'UA/UA': -0.90,
    };

    const LOOP_INIT = 4.09;     // kcal/mol loop initiation (average)
    const HAIRPIN_MIN = 3;      // Minimum hairpin loop size

    function canPair(a, b) { return CAN_PAIR.has(a + b); }

    /**
     * 1a) Nussinov algorithm – Maximum base-pair count.
     * @param {string} seq - RNA sequence (AUGC)
     * @returns {{ maxBP: number, pairs: number[][], dotBracket: string }}
     */
    function nussinov(seq) {
      seq = seq.toUpperCase().replace(/T/g, 'U');
      const n = seq.length;
      const dp = Array.from({ length: n }, () => new Array(n).fill(0));

      // Fill DP table
      for (let len = HAIRPIN_MIN + 1; len < n; len++) {
        for (let i = 0; i + len < n; i++) {
          const j = i + len;
          // Case 1: j unpaired
          dp[i][j] = dp[i][j - 1];
          // Case 2: i unpaired
          dp[i][j] = Math.max(dp[i][j], dp[i + 1][j]);
          // Case 3: i pairs with j
          if (canPair(seq[i], seq[j]) && j - i > HAIRPIN_MIN) {
            dp[i][j] = Math.max(dp[i][j], dp[i + 1][j - 1] + 1);
          }
          // Case 4: bifurcation
          for (let k = i + 1; k < j; k++) {
            dp[i][j] = Math.max(dp[i][j], dp[i][k] + dp[k + 1][j]);
          }
        }
      }

      // Traceback
      const pairs = [];
      const structure = new Array(n).fill('.');
      _tracebackNussinov(dp, seq, 0, n - 1, pairs, structure);

      return {
        maxBP: dp[0][n - 1],
        pairs,
        dotBracket: structure.join(''),
      };
    }

    function _tracebackNussinov(dp, seq, i, j, pairs, structure) {
      if (i >= j) return;
      if (dp[i][j] === dp[i][j - 1]) {
        _tracebackNussinov(dp, seq, i, j - 1, pairs, structure);
      } else if (dp[i][j] === dp[i + 1][j]) {
        _tracebackNussinov(dp, seq, i + 1, j, pairs, structure);
      } else if (canPair(seq[i], seq[j]) && j - i > HAIRPIN_MIN &&
                 dp[i][j] === dp[i + 1][j - 1] + 1) {
        pairs.push([i, j]);
        structure[i] = '(';
        structure[j] = ')';
        _tracebackNussinov(dp, seq, i + 1, j - 1, pairs, structure);
      } else {
        for (let k = i + 1; k < j; k++) {
          if (dp[i][j] === dp[i][k] + dp[k + 1][j]) {
            _tracebackNussinov(dp, seq, i, k, pairs, structure);
            _tracebackNussinov(dp, seq, k + 1, j, pairs, structure);
            return;
          }
        }
      }
    }

    /**
     * 1b) Minimum Free Energy (MFE) via DP with stacking energies.
     * Simplified model: stacking + hairpin loop penalty.
     * @param {string} seq - RNA sequence
     * @returns {{ mfe: number, pairs: number[][], dotBracket: string }}
     */
    function mfe(seq) {
      seq = seq.toUpperCase().replace(/T/g, 'U');
      const n = seq.length;
      const INF = 1e6;

      // DP tables
      const W = Array.from({ length: n }, () => new Array(n).fill(0));     // W[i][j]: MFE of subsequence i..j
      const V = Array.from({ length: n }, () => new Array(n).fill(INF));   // V[i][j]: MFE when i,j are paired

      // Fill bottom-up
      for (let len = HAIRPIN_MIN + 1; len < n; len++) {
        for (let i = 0; i + len < n; i++) {
          const j = i + len;

          // V[i][j]: i pairs with j
          if (canPair(seq[i], seq[j])) {
            // Hairpin loop
            V[i][j] = _hairpinEnergy(j - i - 1);

            // Stacking: extend from (i+1, j-1)
            if (i + 1 < j - 1 && V[i + 1][j - 1] < INF) {
              const key = `${seq[i]}${seq[j]}/${seq[i + 1]}${seq[j - 1]}`;
              const stackE = STACK_ENERGY[key] || -0.5;
              V[i][j] = Math.min(V[i][j], V[i + 1][j - 1] + stackE);
            }

            // Internal loop / bulge (simplified — just a penalty)
            for (let p = i + 1; p < j - 1; p++) {
              for (let q = p + HAIRPIN_MIN + 1; q < j; q++) {
                if (V[p][q] < INF) {
                  const loopSize = (p - i - 1) + (j - q - 1);
                  if (loopSize <= 6 && loopSize > 0) {
                    const loopE = LOOP_INIT * Math.log(loopSize + 1) / Math.log(6);
                    V[i][j] = Math.min(V[i][j], V[p][q] + loopE);
                  }
                }
              }
            }

            // Multi-loop: bifurcation inside paired region
            for (let k = i + 2; k < j - 1; k++) {
              if (W[i + 1][k] + W[k + 1][j - 1] < V[i][j] - 1.0) {
                V[i][j] = Math.min(V[i][j], W[i + 1][k] + W[k + 1][j - 1] + 1.0);
              }
            }
          }

          // W[i][j]: MFE of subsequence (no constraint on ends)
          W[i][j] = W[i][j - 1]; // j unpaired
          W[i][j] = Math.min(W[i][j], W[i + 1][j]); // i unpaired
          if (V[i][j] < W[i][j]) W[i][j] = V[i][j];
          for (let k = i; k < j; k++) {
            const candidate = W[i][k] + W[k + 1][j];
            if (candidate < W[i][j]) W[i][j] = candidate;
          }
        }
      }

      // Traceback
      const pairs = [];
      const structure = new Array(n).fill('.');
      _tracebackMFE(W, V, seq, 0, n - 1, pairs, structure);

      return {
        mfe: W[0][n - 1],
        pairs,
        dotBracket: structure.join(''),
      };
    }

    function _hairpinEnergy(loopSize) {
      if (loopSize < HAIRPIN_MIN) return 1e6;
      // Simplified Turner hairpin loop energy
      return LOOP_INIT + 1.75 * Math.log(loopSize / 6.0);
    }

    function _tracebackMFE(W, V, seq, i, j, pairs, structure) {
      if (i >= j) return;

      const EPS = 1e-6;

      if (Math.abs(W[i][j] - W[i][j - 1]) < EPS) {
        _tracebackMFE(W, V, seq, i, j - 1, pairs, structure);
        return;
      }
      if (Math.abs(W[i][j] - W[i + 1][j]) < EPS) {
        _tracebackMFE(W, V, seq, i + 1, j, pairs, structure);
        return;
      }
      if (Math.abs(W[i][j] - V[i][j]) < EPS && V[i][j] < 1e5) {
        pairs.push([i, j]);
        structure[i] = '(';
        structure[j] = ')';
        _tracebackV(V, W, seq, i, j, pairs, structure);
        return;
      }
      for (let k = i; k < j; k++) {
        if (Math.abs(W[i][j] - (W[i][k] + W[k + 1][j])) < EPS) {
          _tracebackMFE(W, V, seq, i, k, pairs, structure);
          _tracebackMFE(W, V, seq, k + 1, j, pairs, structure);
          return;
        }
      }
    }

    function _tracebackV(V, W, seq, i, j, pairs, structure) {
      const EPS = 1e-6;
      // Check stacking
      if (i + 1 < j - 1 && canPair(seq[i + 1], seq[j - 1])) {
        const key = `${seq[i]}${seq[j]}/${seq[i + 1]}${seq[j - 1]}`;
        const stackE = STACK_ENERGY[key] || -0.5;
        if (Math.abs(V[i][j] - (V[i + 1][j - 1] + stackE)) < EPS && V[i + 1][j - 1] < 1e5) {
          pairs.push([i + 1, j - 1]);
          structure[i + 1] = '(';
          structure[j - 1] = ')';
          _tracebackV(V, W, seq, i + 1, j - 1, pairs, structure);
          return;
        }
      }
      // If hairpin, nothing more to trace
    }

    /**
     * 1c) RBS folding energy → Translation initiation rate.
     *
     * Estimates the folding energy around the RBS (Shine–Dalgarno)
     * and computes the translation initiation rate using the
     * thermodynamic model: rate ∝ exp(-ΔG_fold / RT)
     *
     * @param {string} mRNAseq     - Full mRNA 5' UTR + CDS start
     * @param {number} [rbsStart]  - Position of RBS in sequence (0-indexed)
     * @param {number} [rbsLen]    - Length of RBS region (default 30nt window)
     * @param {number} [temperature] - Kelvin (default 310.15 = 37 °C)
     * @returns {{ deltaG: number, rate: number, dotBracket: string }}
     */
    function rbsFoldingEnergy(mRNAseq, rbsStart = 0, rbsLen = 30, temperature = 310.15) {
      const R = 0.001987; // kcal/(mol·K)
      const window = mRNAseq.substring(rbsStart, rbsStart + rbsLen);
      const result = mfe(window);
      const deltaG = result.mfe;
      const rate = Math.exp(-deltaG / (R * temperature));

      return {
        deltaG,
        rate,
        dotBracket: result.dotBracket,
        pairs: result.pairs,
        sequence: window,
      };
    }

    return { nussinov, mfe, rbsFoldingEnergy, canPair };
  })();

  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — CELLULAR SCALE: ODE/SSA Bridge
  //
  // Thin wrapper that delegates to existing engines:
  //   - window.SimEngine (RK4 ODE, Gillespie SSA)
  //   - window.SimAdvanced (Dormand-Prince RK45, SBML events)
  //   - window.StochasticEngine (parallel tau-leaping replicas)
  // ═══════════════════════════════════════════════════════════════════════════

  const CellularScale = {
    /**
     * Run ODE simulation using the advanced engine (Dormand-Prince).
     * @param {Object} model  - { species, params, reactions, events }
     * @param {number} tMax   - End time (seconds)
     * @param {number} dt     - Output interval
     * @returns {Object[]} - Trajectory array [{ t, species_id_1, ... }]
     */
    runODE(model, tMax = 3600, dt = 1) {
      const SA = window.SimAdvanced;
      if (SA && SA.solveDormandPrince) {
        return SA.solveDormandPrince(model, tMax, dt);
      }
      // Fallback: simple RK4
      const SE = window.SimEngine;
      if (SE) return SE.runODE(model, tMax, dt);
      throw new Error('No hay motor ODE disponible');
    },

    /**
     * Run stochastic ensemble.
     */
    async runSSA(params) {
      const STO = window.StochasticEngine;
      if (STO) return STO.runParallelReplicas(params);
      throw new Error('StochasticEngine no disponible');
    },

    /**
     * Gene expression model from BioScript circuit.
     */
    buildGeneModel(circuit) {
      const SE = window.SimEngine;
      if (SE) return SE.buildModel(circuit);
      return null;
    },
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — POPULATION SCALE
  //
  //  3a) Monod growth kinetics
  //  3b) Logistic growth
  //  3c) Chemostat steady-state
  //  3d) Quorum sensing (AHL-mediated)
  // ═══════════════════════════════════════════════════════════════════════════

  const Population = {
    /**
     * 3a) Monod growth kinetics.
     *
     * dX/dt = μ(S) · X - kd · X
     * dS/dt = -μ(S) · X / Yxs + Sin (if chemostat)
     * μ(S) = μmax · S / (Ks + S)
     *
     * @param {Object} p - Parameters
     * @param {number} p.muMax    - Maximum specific growth rate (1/h)
     * @param {number} p.Ks       - Monod saturation constant (g/L)
     * @param {number} p.Yxs      - Biomass yield coefficient (gX/gS)
     * @param {number} p.kd       - Death/maintenance rate (1/h)
     * @param {number} p.X0       - Initial biomass (g/L)
     * @param {number} p.S0       - Initial substrate (g/L)
     * @param {number} p.tMax     - End time (hours)
     * @param {number} [p.D]      - Dilution rate (1/h) for chemostat, 0 = batch
     * @param {number} [p.Sin]    - Feed substrate concentration (g/L)
     * @param {number} [p.dt]     - Output interval (hours)
     * @returns {{ time: number[], X: number[], S: number[], mu: number[] }}
     */
    monod(p) {
      const muMax = p.muMax || 0.8;
      const Ks = p.Ks || 0.5;
      const Yxs = p.Yxs || 0.5;
      const kd = p.kd || 0.02;
      const D = p.D || 0;
      const Sin = p.Sin || p.S0 || 10;
      const tMax = p.tMax || 24;
      const dt = p.dt || 0.01;

      let X = p.X0 || 0.1;
      let S = p.S0 || 10;
      let t = 0;

      const result = { time: [], X: [], S: [], mu: [] };
      const outputDt = p.outputDt || 0.1;
      let nextOutput = 0;

      while (t <= tMax + 1e-10) {
        if (t >= nextOutput - 1e-10) {
          const mu = muMax * S / (Ks + S);
          result.time.push(t);
          result.X.push(X);
          result.S.push(S);
          result.mu.push(mu);
          nextOutput += outputDt;
        }

        const mu = muMax * Math.max(S, 0) / (Ks + Math.max(S, 0));
        const dXdt = mu * X - kd * X - D * X;
        const dSdt = -(mu / Yxs) * X + D * (Sin - S);

        // RK4 step
        const k1x = dXdt;
        const k1s = dSdt;

        const X2 = X + 0.5 * dt * k1x;
        const S2 = Math.max(S + 0.5 * dt * k1s, 0);
        const mu2 = muMax * S2 / (Ks + S2);
        const k2x = mu2 * X2 - kd * X2 - D * X2;
        const k2s = -(mu2 / Yxs) * X2 + D * (Sin - S2);

        const X3 = X + 0.5 * dt * k2x;
        const S3 = Math.max(S + 0.5 * dt * k2s, 0);
        const mu3 = muMax * S3 / (Ks + S3);
        const k3x = mu3 * X3 - kd * X3 - D * X3;
        const k3s = -(mu3 / Yxs) * X3 + D * (Sin - S3);

        const X4 = X + dt * k3x;
        const S4 = Math.max(S + dt * k3s, 0);
        const mu4 = muMax * S4 / (Ks + S4);
        const k4x = mu4 * X4 - kd * X4 - D * X4;
        const k4s = -(mu4 / Yxs) * X4 + D * (Sin - S4);

        X = Math.max(X + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x), 0);
        S = Math.max(S + (dt / 6) * (k1s + 2 * k2s + 2 * k3s + k4s), 0);
        t += dt;
      }

      return result;
    },

    /**
     * 3b) Logistic growth: dX/dt = r · X · (1 - X/K)
     */
    logistic(p) {
      const r = p.r || 0.5;
      const K = p.K || 10;
      let X = p.X0 || 0.1;
      const tMax = p.tMax || 48;
      const dt = p.dt || 0.01;
      const outputDt = p.outputDt || 0.1;

      const result = { time: [], X: [] };
      let t = 0, nextOutput = 0;

      while (t <= tMax + 1e-10) {
        if (t >= nextOutput - 1e-10) {
          result.time.push(t);
          result.X.push(X);
          nextOutput += outputDt;
        }
        const dXdt = r * X * (1 - X / K);
        X = Math.max(X + dt * dXdt, 0);
        t += dt;
      }
      return result;
    },

    /**
     * 3c) Chemostat steady-state analysis.
     * Returns: { Xss, Sss, washout, Dcrit }
     */
    chemostatSteadyState(p) {
      const muMax = p.muMax || 0.8;
      const Ks = p.Ks || 0.5;
      const Yxs = p.Yxs || 0.5;
      const Sin = p.Sin || 10;
      const D = p.D || 0.2;
      const kd = p.kd || 0;

      const Dcrit = muMax * Sin / (Ks + Sin) - kd;
      const washout = D >= Dcrit;

      let Sss, Xss;
      if (washout) {
        Sss = Sin;
        Xss = 0;
      } else {
        Sss = (D + kd) * Ks / (muMax - D - kd);
        Xss = Yxs * (Sin - Sss);
      }

      return { Xss, Sss, washout, Dcrit, D };
    },

    /**
     * 3d) Quorum sensing dynamics (simplified LuxI/LuxR AHL model).
     *
     * dAHL/dt = k_syn · X - k_deg · AHL - D · AHL
     * Activation: θ(AHL) = AHL^n / (K_AHL^n + AHL^n) (Hill function)
     *
     * Coupled with Monod growth to produce population-level QS switching.
     */
    quorumSensing(p) {
      const muMax = p.muMax || 0.6;
      const Ks = p.Ks || 0.5;
      const Yxs = p.Yxs || 0.5;
      const kd = p.kd || 0.01;
      const kSynAHL = p.kSynAHL || 0.1;    // AHL synthesis rate per cell
      const kDegAHL = p.kDegAHL || 0.05;   // AHL degradation rate
      const K_AHL = p.K_AHL || 5;          // Half-activation concentration
      const hillN = p.hillN || 2;          // Hill coefficient
      const D = p.D || 0;
      const Sin = p.Sin || p.S0 || 10;

      let X = p.X0 || 0.05;
      let S = p.S0 || 10;
      let AHL = p.AHL0 || 0;
      const tMax = p.tMax || 24;
      const dt = p.dt || 0.005;
      const outputDt = p.outputDt || 0.1;

      const result = { time: [], X: [], S: [], AHL: [], activation: [] };
      let t = 0, nextOutput = 0;

      while (t <= tMax + 1e-10) {
        const activation = Math.pow(AHL, hillN) / (Math.pow(K_AHL, hillN) + Math.pow(AHL, hillN));

        if (t >= nextOutput - 1e-10) {
          result.time.push(t);
          result.X.push(X);
          result.S.push(S);
          result.AHL.push(AHL);
          result.activation.push(activation);
          nextOutput += outputDt;
        }

        const mu = muMax * Math.max(S, 0) / (Ks + Math.max(S, 0));
        const dXdt = mu * X - kd * X - D * X;
        const dSdt = -(mu / Yxs) * X + D * (Sin - S);
        const dAHLdt = kSynAHL * X - kDegAHL * AHL - D * AHL;

        X = Math.max(X + dt * dXdt, 0);
        S = Math.max(S + dt * dSdt, 0);
        AHL = Math.max(AHL + dt * dAHLdt, 0);
        t += dt;
      }

      return result;
    },
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — BIOREACTOR SCALE
  //
  //  4a) Fed-batch model (volume changes, feed strategy)
  //  4b) CSTR (continuous stirred-tank reactor)
  //  4c) Dissolved oxygen model (kLa mass transfer, OUR)
  //  4d) pH buffering model
  //  4e) Temperature effects (Arrhenius)
  //  4f) Spatial gradients (1D discretization)
  // ═══════════════════════════════════════════════════════════════════════════

  const Bioreactor = {
    /**
     * 4a) Fed-batch with exponential or constant feeding.
     *
     * dV/dt   = F(t)
     * dX/dt   = μ(S) · X - kd · X
     * d(VS)/dt = F · Sf - μ/Yxs · X · V
     * d(VP)/dt = qp · X · V (product)
     *
     * @returns {{ time[], V[], X[], S[], P[], mu[], F[] }}
     */
    fedBatch(p) {
      const muMax = p.muMax || 0.5;
      const Ks = p.Ks || 0.5;
      const Yxs = p.Yxs || 0.5;
      const kd = p.kd || 0.01;
      const qp = p.qp || 0.02;          // Specific product formation rate (g/(g·h))
      const Sf = p.Sf || 500;            // Feed substrate concentration (g/L)
      const V0 = p.V0 || 1.0;           // Initial volume (L)
      const Vmax = p.Vmax || 5.0;       // Max volume (L)
      const feedMode = p.feedMode || 'exponential'; // 'constant' | 'exponential' | 'pulse'
      const F0 = p.F0 || 0.01;          // Initial feed rate (L/h)
      const muSet = p.muSet || 0.2;     // Set-point μ for exponential feed

      let V = V0;
      let X = p.X0 || 0.5;
      let S = p.S0 || 20;
      let P = p.P0 || 0;
      const tMax = p.tMax || 48;
      const dt = p.dt || 0.005;
      const outputDt = p.outputDt || 0.2;

      const result = { time: [], V: [], X: [], S: [], P: [], mu: [], F: [] };
      let t = 0, nextOutput = 0;

      while (t <= tMax + 1e-10) {
        const mu = muMax * Math.max(S, 0) / (Ks + Math.max(S, 0));

        // Feed rate F(t)
        let F;
        if (V >= Vmax) {
          F = 0; // Tank full
        } else if (feedMode === 'constant') {
          F = F0;
        } else if (feedMode === 'exponential') {
          // Exponential feed: F = (muSet / Yxs) * (X*V) / Sf
          F = (muSet / Yxs) * (X * V) / Sf;
        } else if (feedMode === 'pulse') {
          // Pulse feeding every 4 hours
          F = (Math.floor(t) % 4 < 0.5) ? F0 * 5 : 0;
        } else {
          F = F0;
        }
        F = Math.max(F, 0);

        if (t >= nextOutput - 1e-10) {
          result.time.push(t);
          result.V.push(V);
          result.X.push(X);
          result.S.push(S);
          result.P.push(P);
          result.mu.push(mu);
          result.F.push(F);
          nextOutput += outputDt;
        }

        const dVdt = F;
        const conc_dilution = F / V;  // dilution effect
        const dXdt = mu * X - kd * X - conc_dilution * X;
        const dSdt = -mu * X / Yxs + F * Sf / V - conc_dilution * S;
        const dPdt = qp * X - conc_dilution * P;

        V = Math.min(V + dt * dVdt, Vmax);
        X = Math.max(X + dt * dXdt, 0);
        S = Math.max(S + dt * dSdt, 0);
        P = Math.max(P + dt * dPdt, 0);
        t += dt;
      }

      return result;
    },

    /**
     * 4b) Continuous Stirred-Tank Reactor (CSTR / chemostat).
     * Uses Monod kinetics. Same as Population.monod with D > 0 but
     * includes product formation and cleaner reactor notation.
     */
    cstr(p) {
      const result = Population.monod({
        ...p,
        D: p.D || 0.2,
        Sin: p.Sin || 10,
      });
      return result;
    },

    /**
     * 4c) Dissolved oxygen model.
     *
     * dDO/dt = kLa · (DO* - DO) - OUR · X
     * OUR = qO2 · μ(S) · X (oxygen uptake rate)
     *
     * @param {Object} p
     * @param {number} p.kLa     - Volumetric mass transfer coefficient (1/h)
     * @param {number} p.DOstar  - Saturated D.O. (mg/L), ~7 at 37°C
     * @param {number} p.qO2     - Specific O₂ consumption (mg O₂ / g biomass)
     * @param {number} p.X       - Biomass trajectory (array) or constant
     * @param {number} p.mu      - Growth rate trajectory (array) or constant
     * @param {number} p.tMax
     * @returns {{ time[], DO[] }}
     */
    dissolvedOxygen(p) {
      const kLa = p.kLa || 200;      // 1/h (typical range: 100-400 for STR)
      const DOstar = p.DOstar || 7.0; // mg/L saturation at 37°C
      const qO2 = p.qO2 || 15;       // mg O₂ / ( g biomass · h )
      const tMax = p.tMax || 24;
      const dt = p.dt || 0.001;
      const outputDt = p.outputDt || 0.1;

      // Biomass and mu can be arrays (from Monod simulation) or constants
      const XArr = Array.isArray(p.X) ? p.X : null;
      const muArr = Array.isArray(p.mu) ? p.mu : null;
      const Xconst = typeof p.X === 'number' ? p.X : 1;
      const muConst = typeof p.mu === 'number' ? p.mu : 0.4;

      let DO = p.DO0 !== undefined ? p.DO0 : DOstar;
      let t = 0, nextOutput = 0;
      const result = { time: [], DO: [], OUR: [] };
      let step = 0;

      while (t <= tMax + 1e-10) {
        const Xval = XArr ? (XArr[Math.min(step, XArr.length - 1)] || Xconst) : Xconst;
        const muVal = muArr ? (muArr[Math.min(step, muArr.length - 1)] || muConst) : muConst;
        const OUR = qO2 * muVal * Xval;

        if (t >= nextOutput - 1e-10) {
          result.time.push(t);
          result.DO.push(DO);
          result.OUR.push(OUR);
          nextOutput += outputDt;
        }

        const dDOdt = kLa * (DOstar - DO) - OUR;
        DO = Math.max(DO + dt * dDOdt, 0);
        t += dt;
        step++;
      }

      return result;
    },

    /**
     * 4d) pH model (simplified Henderson-Hasselbalch buffer + acid/base production).
     *
     * pH = pKa + log₁₀([A⁻] / [HA])
     * d[HA]/dt = qAcid · μ · X (acid production by metabolism)
     * Buffer capacity: β = d[B]/dpH
     */
    phModel(p) {
      const pKa = p.pKa || 4.76;       // Acetic acid
      const bufferConc = p.bufferConc || 50;  // mM total buffer
      const qAcid = p.qAcid || 0.5;    // mmol acid / (g biomass · h)
      const tMax = p.tMax || 24;
      const dt = p.dt || 0.01;
      const outputDt = p.outputDt || 0.1;

      const XArr = Array.isArray(p.X) ? p.X : null;
      const muArr = Array.isArray(p.mu) ? p.mu : null;
      const Xconst = typeof p.X === 'number' ? p.X : 1;
      const muConst = typeof p.mu === 'number' ? p.mu : 0.4;

      let HA = p.HA0 || bufferConc * 0.01; // Initial undissociated acid (mM)
      let pH0 = p.pH0 || 7.0;

      const result = { time: [], pH: [], HA: [] };
      let t = 0, nextOutput = 0, step = 0;

      while (t <= tMax + 1e-10) {
        // Henderson-Hasselbalch
        const Aminus = Math.max(bufferConc - HA, 0.001);
        const pH = pKa + Math.log10(Math.max(Aminus, 0.001) / Math.max(HA, 0.001));

        if (t >= nextOutput - 1e-10) {
          result.time.push(t);
          result.pH.push(pH);
          result.HA.push(HA);
          nextOutput += outputDt;
        }

        const Xval = XArr ? (XArr[Math.min(step, XArr.length - 1)] || Xconst) : Xconst;
        const muVal = muArr ? (muArr[Math.min(step, muArr.length - 1)] || muConst) : muConst;

        const dHA = qAcid * muVal * Xval;
        HA = Math.max(HA + dt * dHA, 0);
        t += dt;
        step++;
      }

      return result;
    },

    /**
     * 4e) Temperature effect on growth rate (Arrhenius).
     *
     * μ(T) = A · exp(-Ea / (R · T)) for T < T_opt
     * Above T_opt: thermal denaturation penalty
     *
     * @returns {{ T[], mu[], relativeActivity[] }}
     */
    temperatureEffect(p) {
      const Ea = p.Ea || 50;           // kJ/mol activation energy
      const Topt = p.Topt || 310.15;   // Optimal temperature (K) ≈ 37°C
      const EaDenat = p.EaDenat || 200; // Denaturation energy kJ/mol
      const R = 8.314e-3;               // kJ/(mol·K)

      const Tmin = p.Tmin || 278;   // 5°C
      const TMax = p.Tmax || 323;   // 50°C
      const dT = p.dT || 0.5;

      const A = Math.exp(Ea / (R * Topt)); // Normalize so μ ≈ 1 at Topt

      const result = { T: [], mu: [], relativeActivity: [] };

      for (let T = Tmin; T <= TMax; T += dT) {
        const growth = Math.exp(-Ea / (R * T));
        const denat = T > Topt ? Math.exp(-EaDenat * (T - Topt) / (R * T * Topt)) : 1;
        const mu = (growth / Math.exp(-Ea / (R * Topt))) * denat;

        result.T.push(T);
        result.mu.push(mu * (p.muMax || 0.5));
        result.relativeActivity.push(mu);
      }

      return result;
    },

    /**
     * 4f) Spatial oxygen gradients (1D discretization).
     *
     * Divides reactor height into N cells. Oxygen enters from top (sparger)
     * and is consumed by biomass. Axial diffusion + convection.
     *
     * ∂DO/∂t = Deff · ∂²DO/∂z² - v · ∂DO/∂z + kLa(z) · (DO* - DO) - OUR(z)
     */
    spatialO2Gradient(p) {
      const nCells = p.nCells || 20;
      const height = p.height || 2.0;     // m
      const Deff = p.Deff || 2.1e-5;      // m²/s → convert to m²/h: 0.0756
      const DeffH = Deff * 3600;
      const vz = p.vz || 0.01;            // m/s superficial gas velocity → m/h
      const vzH = vz * 3600;
      const kLaBase = p.kLa || 200;
      const DOstar = p.DOstar || 7.0;
      const qO2 = p.qO2 || 15;
      const Xprofile = p.X || 2;           // Uniform or array
      const muVal = p.mu || 0.3;
      const tMax = p.tMax || 1;            // hours
      const dt = p.dt || 0.0001;

      const dz = height / nCells;
      const DO = new Array(nCells).fill(DOstar * 0.8);
      if (p.DO_boundary !== undefined) DO[nCells - 1] = p.DO_boundary || DOstar;

      const snapshots = [];
      let t = 0;
      const outputDt = p.outputDt || 0.05;
      let nextOutput = 0;

      while (t <= tMax + 1e-10) {
        if (t >= nextOutput - 1e-10) {
          snapshots.push({
            t,
            z: Array.from({ length: nCells }, (_, i) => (i + 0.5) * dz),
            DO: [...DO],
          });
          nextOutput += outputDt;
        }

        const newDO = [...DO];
        for (let i = 0; i < nCells; i++) {
          const Xval = Array.isArray(Xprofile) ? (Xprofile[i] || 0) : Xprofile;

          // kLa varies with height (lower at bottom due to bubble coalescence)
          const zFrac = (i + 0.5) / nCells;
          const kLa_z = kLaBase * (0.6 + 0.4 * zFrac); // Higher at top

          // Diffusion: central difference
          const DOleft = i > 0 ? DO[i - 1] : DO[i];
          const DOright = i < nCells - 1 ? DO[i + 1] : DOstar;
          const diffusion = DeffH * (DOleft - 2 * DO[i] + DOright) / (dz * dz);

          // Convection: upwind (gas flows upward)
          const convDown = i > 0 ? DO[i - 1] : DO[i];
          const convection = -vzH * (DO[i] - convDown) / dz;

          // Mass transfer + consumption
          const OTR = kLa_z * (DOstar - DO[i]);
          const OUR = qO2 * muVal * Xval;

          newDO[i] = Math.max(DO[i] + dt * (diffusion + convection + OTR - OUR), 0);
        }

        for (let i = 0; i < nCells; i++) DO[i] = newDO[i];
        t += dt;
      }

      return { snapshots, nCells, height };
    },
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SCALE COUPLING
  //
  // Connects outputs of one scale as inputs to the next.
  //
  //  Molecular → Cellular: RBS folding ΔG → k_tln scaling
  //  Cellular → Population: Growth phenotype → μ_max, Yxs
  //  Population → Bioreactor: Biomass X(t) → O₂ demand, pH shift
  // ═══════════════════════════════════════════════════════════════════════════

  const Coupling = {
    /**
     * Molecular → Cellular coupling.
     * RBS folding energy determines translation rate.
     *
     * k_tln_effective = k_tln_basal · exp(-ΔG_fold / RT)
     * (More negative ΔG → more structure → slower translation)
     */
    molecularToCellular(rbsResult, basalKtln = 0.05) {
      const R = 0.001987; // kcal/(mol·K)
      const T = 310.15;   // 37°C
      const deltaG = rbsResult.deltaG || 0;
      // Negative ΔG means more stable folding → less accessible RBS
      const scaleFactor = Math.exp(deltaG / (R * T));
      return {
        k_tln: basalKtln * Math.min(scaleFactor, 10), // Cap at 10× increase
        foldingPenalty: scaleFactor,
        deltaG,
      };
    },

    /**
     * Cellular → Population coupling.
     * Gene expression level determines growth parameters.
     * High expression of metabolic burden gene → reduced μ_max
     */
    cellularToPopulation(proteinLevel, params = {}) {
      const basalMu = params.basalMu || 0.8;
      const burdenCoeff = params.burdenCoeff || 0.001; // μ reduction per protein molecule
      const muEffective = basalMu * Math.exp(-burdenCoeff * proteinLevel);

      return {
        muMax: Math.max(muEffective, 0.01),
        metabolicBurden: 1 - muEffective / basalMu,
      };
    },

    /**
     * Population → Bioreactor coupling.
     * Biomass trajectory drives O₂ demand and pH changes.
     */
    populationToBioreactor(popResult) {
      return {
        X: popResult.X,
        mu: popResult.mu,
        time: popResult.time,
      };
    },

    /**
     * Run full cascade simulation across all 4 scales.
     */
    async runCascade(config) {
      const results = {};

      // 1. Molecular scale
      if (config.rnaSequence) {
        results.molecular = RNA.rbsFoldingEnergy(
          config.rnaSequence,
          config.rbsStart || 0,
          config.rbsLen || 30,
        );
      }

      // 2. Cellular scale (get protein expression level)
      let proteinLevel = config.proteinLevel || 500;
      if (results.molecular) {
        const coupled = Coupling.molecularToCellular(results.molecular, config.k_tln || 0.05);
        results.cellularParams = coupled;
      }

      // 3. Population scale
      const popParams = { ...(config.populationParams || {}) };
      if (config.proteinLevel) {
        const popCoupled = Coupling.cellularToPopulation(proteinLevel, config.couplingParams);
        popParams.muMax = popCoupled.muMax;
        results.metabolicBurden = popCoupled.metabolicBurden;
      }
      results.population = Population.monod(popParams);

      // 4. Bioreactor scale
      const bioreactorInput = Coupling.populationToBioreactor(results.population);

      if (config.bioreactorMode === 'fed-batch') {
        results.bioreactor = Bioreactor.fedBatch({
          ...config.bioreactorParams,
          X0: bioreactorInput.X[0],
          S0: config.bioreactorParams?.S0 || 20,
        });
      }

      // Dissolved oxygen
      results.dissolvedO2 = Bioreactor.dissolvedOxygen({
        ...config.o2Params,
        X: bioreactorInput.X,
        mu: bioreactorInput.mu,
        tMax: results.population.time[results.population.time.length - 1],
      });

      // pH
      results.pH = Bioreactor.phModel({
        ...config.phParams,
        X: bioreactorInput.X,
        mu: bioreactorInput.mu,
        tMax: results.population.time[results.population.time.length - 1],
      });

      return results;
    },
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — UI PANEL
  // ═══════════════════════════════════════════════════════════════════════════

  let _panelContainer = null;

  function renderPanel(container) {
    if (!container) return;
    _panelContainer = container;

    container.innerHTML = `
      <div class="ms-panel">
        <!-- ═══ Tab Navigation ═══ -->
        <div class="ms-tabs">
          <button class="ms-tab ms-tab-active" data-ms-tab="molecular">🧬 Molecular</button>
          <button class="ms-tab" data-ms-tab="population">🦠 Población</button>
          <button class="ms-tab" data-ms-tab="bioreactor">🏭 Biorreactor</button>
          <button class="ms-tab" data-ms-tab="cascade">🔗 Cascada</button>
        </div>

        <!-- ═══ Molecular Tab ═══ -->
        <div class="ms-tab-body ms-tab-active" id="ms-molecular">
          <div class="ms-field">
            <label>Secuencia RNA (5'→3'):</label>
            <textarea id="msRnaSeq" class="ms-input ms-textarea" rows="2" placeholder="AUGCUAGCUAGCUAGCUAGCUAGCUAG...">GGGCCCAUAGCUCAGUCGGUAGAGCAGAGGAUUGAAAAUCUUUAGUUCCUUGUCCCGAAUUCGGAACCC</textarea>
          </div>
          <div class="ms-row">
            <div class="ms-field"><label>Algoritmo:</label>
              <select id="msRnaAlgo" class="ms-input">
                <option value="mfe" selected>MFE (energía mínima)</option>
                <option value="nussinov">Nussinov (max pares)</option>
              </select>
            </div>
            <button class="ms-btn-primary" id="msRnaFold">▶ Plegar RNA</button>
          </div>
          <div class="ms-result-box" id="msRnaResult"></div>

          <div class="ms-sub-header" style="margin-top:10px;">Energía de plegamiento RBS</div>
          <div class="ms-row">
            <div class="ms-field">
              <label>Inicio RBS (nt):</label>
              <input type="number" id="msRbsStart" class="ms-input" value="0" min="0" />
            </div>
            <div class="ms-field">
              <label>Ventana (nt):</label>
              <input type="number" id="msRbsLen" class="ms-input" value="30" min="10" max="100" />
            </div>
            <button class="ms-btn" id="msRbsFold">🔬 Calcular ΔG_RBS</button>
          </div>
          <div class="ms-result-box" id="msRbsResult"></div>
        </div>

        <!-- ═══ Population Tab ═══ -->
        <div class="ms-tab-body" id="ms-population">
          <div class="ms-field"><label>Modelo:</label>
            <select id="msPopModel" class="ms-input">
              <option value="monod">Monod (batch)</option>
              <option value="chemostat">Quimiostato (continuo)</option>
              <option value="logistic">Crecimiento logístico</option>
              <option value="quorum">Quorum sensing (AHL)</option>
            </select>
          </div>
          <div class="ms-row">
            <div class="ms-field"><label>μ_max (1/h):</label><input type="number" id="msPopMuMax" class="ms-input" value="0.6" step="0.05" /></div>
            <div class="ms-field"><label>K_s (g/L):</label><input type="number" id="msPopKs" class="ms-input" value="0.5" step="0.1" /></div>
            <div class="ms-field"><label>Y_xs:</label><input type="number" id="msPopYxs" class="ms-input" value="0.5" step="0.05" /></div>
          </div>
          <div class="ms-row">
            <div class="ms-field"><label>X₀ (g/L):</label><input type="number" id="msPopX0" class="ms-input" value="0.1" step="0.05" /></div>
            <div class="ms-field"><label>S₀ (g/L):</label><input type="number" id="msPopS0" class="ms-input" value="10" step="1" /></div>
            <div class="ms-field"><label>t_max (h):</label><input type="number" id="msPopTmax" class="ms-input" value="24" step="1" /></div>
          </div>
          <div class="ms-row" id="msPopChemoRow">
            <div class="ms-field"><label>D (1/h):</label><input type="number" id="msPopD" class="ms-input" value="0.2" step="0.05" /></div>
            <div class="ms-field"><label>S_in (g/L):</label><input type="number" id="msPopSin" class="ms-input" value="10" step="1" /></div>
          </div>
          <button class="ms-btn-primary" id="msPopRun">▶ Simular población</button>
          <canvas id="msPopChart" width="280" height="180" class="ms-chart"></canvas>
          <div class="ms-result-box" id="msPopResult"></div>
        </div>

        <!-- ═══ Bioreactor Tab ═══ -->
        <div class="ms-tab-body" id="ms-bioreactor">
          <div class="ms-field"><label>Modo:</label>
            <select id="msBrMode" class="ms-input">
              <option value="fed-batch">Fed-batch</option>
              <option value="cstr">CSTR continuo</option>
              <option value="do">Oxígeno disuelto</option>
              <option value="ph">Modelo de pH</option>
              <option value="temp">Efecto temperatura</option>
              <option value="spatial">Gradiente O₂ (1D)</option>
            </select>
          </div>

          <!-- Fed-batch params -->
          <div id="msBrFedBatchParams">
            <div class="ms-row">
              <div class="ms-field"><label>Feed mode:</label>
                <select id="msBrFeedMode" class="ms-input">
                  <option value="exponential">Exponencial</option>
                  <option value="constant">Constante</option>
                  <option value="pulse">Pulsos</option>
                </select>
              </div>
              <div class="ms-field"><label>S_feed (g/L):</label><input type="number" id="msBrSf" class="ms-input" value="500" /></div>
            </div>
            <div class="ms-row">
              <div class="ms-field"><label>V₀ (L):</label><input type="number" id="msBrV0" class="ms-input" value="1" /></div>
              <div class="ms-field"><label>V_max (L):</label><input type="number" id="msBrVmax" class="ms-input" value="5" /></div>
              <div class="ms-field"><label>F₀ (L/h):</label><input type="number" id="msBrF0" class="ms-input" value="0.01" step="0.005" /></div>
            </div>
          </div>

          <!-- Spatial O2 params -->
          <div id="msBrSpatialParams" style="display:none;">
            <div class="ms-row">
              <div class="ms-field"><label>Celdas (N):</label><input type="number" id="msBrNCells" class="ms-input" value="20" /></div>
              <div class="ms-field"><label>Altura (m):</label><input type="number" id="msBrHeight" class="ms-input" value="2" /></div>
              <div class="ms-field"><label>kLa (1/h):</label><input type="number" id="msBrKla" class="ms-input" value="200" /></div>
            </div>
          </div>

          <div class="ms-row">
            <div class="ms-field"><label>t_max (h):</label><input type="number" id="msBrTmax" class="ms-input" value="48" /></div>
            <button class="ms-btn-primary" id="msBrRun">▶ Simular biorreactor</button>
          </div>
          <canvas id="msBrChart" width="280" height="180" class="ms-chart"></canvas>
          <div class="ms-result-box" id="msBrResult"></div>
        </div>

        <!-- ═══ Cascade Tab ═══ -->
        <div class="ms-tab-body" id="ms-cascade">
          <div class="ms-info">
            <strong>Simulación en cascada</strong> conecta las 4 escalas:<br/>
            🧬 Molecular (ΔG_RBS) → 🔬 Celular (k_tln) → 🦠 Población (μ_max) → 🏭 Biorreactor (O₂, pH)
          </div>
          <div class="ms-field">
            <label>RNA 5'UTR (opcional):</label>
            <input type="text" id="msCascadeRNA" class="ms-input" placeholder="AUGCUAGC..." />
          </div>
          <div class="ms-row">
            <div class="ms-field"><label>Proteína (molec):</label><input type="number" id="msCascadeProt" class="ms-input" value="500" /></div>
            <div class="ms-field"><label>t_max (h):</label><input type="number" id="msCascadeTmax" class="ms-input" value="24" /></div>
          </div>
          <button class="ms-btn-primary ms-btn-lg" id="msCascadeRun">🔗 Ejecutar cascada multi-escala</button>
          <div id="msCascadeResults"></div>
        </div>
      </div>
    `;

    _wireMultiscaleUI(container);
  }

  function _wireMultiscaleUI(container) {
    // Tab switching
    container.querySelectorAll('.ms-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        container.querySelectorAll('.ms-tab').forEach(t => t.classList.remove('ms-tab-active'));
        container.querySelectorAll('.ms-tab-body').forEach(b => b.classList.remove('ms-tab-active'));
        tab.classList.add('ms-tab-active');
        const bodyId = `ms-${tab.dataset.msTab}`;
        const body = container.querySelector(`#${bodyId}`);
        if (body) body.classList.add('ms-tab-active');
      });
    });

    // RNA fold
    const foldBtn = container.querySelector('#msRnaFold');
    if (foldBtn) foldBtn.addEventListener('click', () => _runRNAFold(container));

    // RBS fold
    const rbsBtn = container.querySelector('#msRbsFold');
    if (rbsBtn) rbsBtn.addEventListener('click', () => _runRBSFold(container));

    // Population sim
    const popBtn = container.querySelector('#msPopRun');
    if (popBtn) popBtn.addEventListener('click', () => _runPopulation(container));

    // Population model change → show/hide chemostat fields
    const popModel = container.querySelector('#msPopModel');
    if (popModel) {
      popModel.addEventListener('change', () => {
        const row = container.querySelector('#msPopChemoRow');
        if (row) row.style.display = popModel.value === 'chemostat' || popModel.value === 'quorum' ? '' : 'none';
      });
    }

    // Bioreactor mode change
    const brMode = container.querySelector('#msBrMode');
    if (brMode) {
      brMode.addEventListener('change', () => {
        const fbP = container.querySelector('#msBrFedBatchParams');
        const spP = container.querySelector('#msBrSpatialParams');
        if (fbP) fbP.style.display = brMode.value === 'fed-batch' ? '' : 'none';
        if (spP) spP.style.display = brMode.value === 'spatial' ? '' : 'none';
      });
    }

    // Bioreactor run
    const brBtn = container.querySelector('#msBrRun');
    if (brBtn) brBtn.addEventListener('click', () => _runBioreactor(container));

    // Cascade
    const cascBtn = container.querySelector('#msCascadeRun');
    if (cascBtn) cascBtn.addEventListener('click', () => _runCascade(container));
  }

  // ── Molecular Tab Handlers ──

  function _runRNAFold(container) {
    const seq = container.querySelector('#msRnaSeq')?.value?.trim();
    const algo = container.querySelector('#msRnaAlgo')?.value || 'mfe';
    const resDiv = container.querySelector('#msRnaResult');
    if (!seq || !resDiv) return;

    const t0 = performance.now();
    let result;
    if (algo === 'nussinov') {
      result = RNA.nussinov(seq);
      const elapsed = (performance.now() - t0).toFixed(1);
      resDiv.innerHTML = `
        <div class="ms-mono">Secuencia: ${_esc(seq.substring(0, 60))}${seq.length > 60 ? '…' : ''}</div>
        <div class="ms-mono ms-highlight">${_esc(result.dotBracket)}</div>
        <div class="ms-stat">Pares base: <strong>${result.maxBP}</strong> | Nucleótidos: ${seq.length} | ${elapsed}ms</div>
      `;
    } else {
      result = RNA.mfe(seq);
      const elapsed = (performance.now() - t0).toFixed(1);
      resDiv.innerHTML = `
        <div class="ms-mono">Secuencia: ${_esc(seq.substring(0, 60))}${seq.length > 60 ? '…' : ''}</div>
        <div class="ms-mono ms-highlight">${_esc(result.dotBracket)}</div>
        <div class="ms-stat">ΔG = <strong>${result.mfe.toFixed(2)} kcal/mol</strong> | Pares: ${result.pairs.length} | ${elapsed}ms</div>
      `;
    }
    _log(`RNA plegamiento (${algo}): ${result.pairs?.length || 0} pares, ${seq.length}nt`, 'success');
  }

  function _runRBSFold(container) {
    const seq = container.querySelector('#msRnaSeq')?.value?.trim();
    const rbsStart = parseInt(container.querySelector('#msRbsStart')?.value) || 0;
    const rbsLen = parseInt(container.querySelector('#msRbsLen')?.value) || 30;
    const resDiv = container.querySelector('#msRbsResult');
    if (!seq || !resDiv) return;

    const result = RNA.rbsFoldingEnergy(seq, rbsStart, rbsLen);
    resDiv.innerHTML = `
      <div class="ms-mono">${_esc(result.sequence)}</div>
      <div class="ms-mono ms-highlight">${_esc(result.dotBracket)}</div>
      <div class="ms-stat">
        ΔG_fold = <strong>${result.deltaG.toFixed(2)} kcal/mol</strong> |
        Tasa relativa = <strong>${result.rate.toFixed(3)}</strong>
        ${result.deltaG < -5 ? ' ⚠ Alta estructura → RBS poco accesible' : ''}
        ${result.deltaG > -2 ? ' ✓ RBS accesible' : ''}
      </div>
    `;
  }

  // ── Population Tab Handler ──

  function _runPopulation(container) {
    const model = container.querySelector('#msPopModel')?.value || 'monod';
    const p = {
      muMax: parseFloat(container.querySelector('#msPopMuMax')?.value) || 0.6,
      Ks: parseFloat(container.querySelector('#msPopKs')?.value) || 0.5,
      Yxs: parseFloat(container.querySelector('#msPopYxs')?.value) || 0.5,
      X0: parseFloat(container.querySelector('#msPopX0')?.value) || 0.1,
      S0: parseFloat(container.querySelector('#msPopS0')?.value) || 10,
      tMax: parseFloat(container.querySelector('#msPopTmax')?.value) || 24,
      D: parseFloat(container.querySelector('#msPopD')?.value) || 0.2,
      Sin: parseFloat(container.querySelector('#msPopSin')?.value) || 10,
      r: 0.5, K: 10, // Logistic defaults
    };

    let result;
    switch (model) {
      case 'monod': result = Population.monod(p); break;
      case 'chemostat': result = Population.monod({ ...p, D: p.D, Sin: p.Sin }); break;
      case 'logistic': result = Population.logistic(p); break;
      case 'quorum': result = Population.quorumSensing(p); break;
    }

    if (!result) return;

    _drawPopulationChart(container, result, model);

    // Stats
    const resDiv = container.querySelector('#msPopResult');
    if (resDiv) {
      const final = {
        X: result.X[result.X.length - 1],
        S: result.S?.[result.S.length - 1],
        mu: result.mu?.[result.mu.length - 1],
      };
      let html = `<div class="ms-stat">X_final = <strong>${final.X?.toFixed(3)} g/L</strong>`;
      if (final.S !== undefined) html += ` | S_final = ${final.S?.toFixed(3)} g/L`;
      if (final.mu !== undefined) html += ` | μ_final = ${final.mu?.toFixed(4)} 1/h`;
      html += '</div>';

      if (model === 'chemostat') {
        const ss = Population.chemostatSteadyState(p);
        html += `<div class="ms-stat">SS: X* = ${ss.Xss.toFixed(3)} | S* = ${ss.Sss.toFixed(3)} | D_crit = ${ss.Dcrit.toFixed(3)} ${ss.washout ? '⚠ WASHOUT' : '✓'}</div>`;
      }
      if (model === 'quorum' && result.activation) {
        const finalAct = result.activation[result.activation.length - 1];
        html += `<div class="ms-stat">AHL = ${result.AHL[result.AHL.length - 1]?.toFixed(3)} | Activación QS = <strong>${(finalAct * 100).toFixed(1)}%</strong></div>`;
      }
      resDiv.innerHTML = html;
    }
  }

  function _drawPopulationChart(container, result, model) {
    const canvas = container.querySelector('#msPopChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 35, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH_ = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const T = result.time;
    const tMax = T[T.length - 1] || 1;

    // Determine series to plot
    const series = [];
    if (result.X) series.push({ data: result.X, label: 'Biomasa X', color: '#a6e3a1' });
    if (result.S) series.push({ data: result.S, label: 'Sustrato S', color: '#89b4fa' });
    if (result.AHL) series.push({ data: result.AHL, label: 'AHL', color: '#f9e2af' });
    if (result.activation) series.push({ data: result.activation.map(a => a * 10), label: 'Activación (×10)', color: '#f38ba8' });

    let yMax = 0;
    for (const s of series) yMax = Math.max(yMax, Math.max(...s.data));
    yMax *= 1.15;
    if (yMax === 0) yMax = 1;

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH_;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = yMax * (1 - i / 4);
      ctx.fillText(v.toFixed(1), pad.left - 3, pad.top + (i / 4) * pH_ + 3);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) ctx.fillText((tMax * i / 4).toFixed(1) + 'h', pad.left + (i / 4) * pW, H - 3);

    // Data lines
    for (const s of series) {
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k < T.length; k++) {
        const x = pad.left + (T[k] / tMax) * pW;
        const y = pad.top + pH_ - (s.data[k] / yMax) * pH_;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Legend
    let lx = pad.left + 4;
    ctx.font = '8px monospace';
    for (const s of series) {
      ctx.fillStyle = s.color;
      ctx.fillRect(lx, pad.top + 2, 8, 4);
      ctx.fillStyle = '#cdd6f4';
      ctx.textAlign = 'left';
      ctx.fillText(s.label, lx + 10, pad.top + 7);
      lx += 75;
    }
  }

  // ── Bioreactor Tab Handler ──

  function _runBioreactor(container) {
    const mode = container.querySelector('#msBrMode')?.value || 'fed-batch';
    const tMax = parseFloat(container.querySelector('#msBrTmax')?.value) || 48;
    const resDiv = container.querySelector('#msBrResult');

    let result;
    switch (mode) {
      case 'fed-batch':
        result = Bioreactor.fedBatch({
          muMax: 0.5, Ks: 0.5, Yxs: 0.5, kd: 0.01, qp: 0.02,
          Sf: parseFloat(container.querySelector('#msBrSf')?.value) || 500,
          V0: parseFloat(container.querySelector('#msBrV0')?.value) || 1,
          Vmax: parseFloat(container.querySelector('#msBrVmax')?.value) || 5,
          F0: parseFloat(container.querySelector('#msBrF0')?.value) || 0.01,
          feedMode: container.querySelector('#msBrFeedMode')?.value || 'exponential',
          X0: 0.5, S0: 20, tMax,
        });
        _drawBioreactorChart(container, result, mode);
        if (resDiv) {
          const finalX = result.X[result.X.length - 1];
          const finalP = result.P[result.P.length - 1];
          const finalV = result.V[result.V.length - 1];
          resDiv.innerHTML = `<div class="ms-stat">X = ${finalX.toFixed(2)} g/L | Producto = ${finalP.toFixed(3)} g/L | V = ${finalV.toFixed(2)} L</div>`;
        }
        break;

      case 'cstr':
        result = Bioreactor.cstr({ muMax: 0.6, Ks: 0.5, Yxs: 0.5, D: 0.2, Sin: 10, X0: 0.1, S0: 10, tMax });
        _drawPopulationChart(container, result, 'chemostat');
        break;

      case 'do':
        result = Bioreactor.dissolvedOxygen({ kLa: 200, DOstar: 7, qO2: 15, X: 2, mu: 0.4, tMax });
        _drawSingleSeriesChart(container, result.time, result.DO, 'Oxígeno disuelto (mg/L)', '#74c7ec');
        if (resDiv) resDiv.innerHTML = `<div class="ms-stat">DO_final = ${result.DO[result.DO.length - 1].toFixed(2)} mg/L</div>`;
        break;

      case 'ph':
        result = Bioreactor.phModel({ X: 2, mu: 0.4, tMax });
        _drawSingleSeriesChart(container, result.time, result.pH, 'pH', '#f9e2af');
        if (resDiv) resDiv.innerHTML = `<div class="ms-stat">pH_final = ${result.pH[result.pH.length - 1].toFixed(2)}</div>`;
        break;

      case 'temp':
        result = Bioreactor.temperatureEffect({ muMax: 0.5, Topt: 310.15 });
        _drawSingleSeriesChart(container, result.T.map(t => t - 273.15), result.mu, 'μ(T) vs Temperatura (°C)', '#f38ba8');
        if (resDiv) {
          const maxMu = Math.max(...result.mu);
          const optIdx = result.mu.indexOf(maxMu);
          resDiv.innerHTML = `<div class="ms-stat">μ_max = ${maxMu.toFixed(3)} 1/h a ${(result.T[optIdx] - 273.15).toFixed(1)}°C</div>`;
        }
        break;

      case 'spatial': {
        const nCells = parseInt(container.querySelector('#msBrNCells')?.value) || 20;
        const height = parseFloat(container.querySelector('#msBrHeight')?.value) || 2;
        const kLa = parseFloat(container.querySelector('#msBrKla')?.value) || 200;
        result = Bioreactor.spatialO2Gradient({ nCells, height, kLa, X: 2, mu: 0.3, tMax: 1 });
        _drawSpatialChart(container, result);
        if (resDiv) {
          const last = result.snapshots[result.snapshots.length - 1];
          const bottomDO = last.DO[0];
          const topDO = last.DO[last.DO.length - 1];
          resDiv.innerHTML = `<div class="ms-stat">DO_bottom = ${bottomDO.toFixed(2)} mg/L | DO_top = ${topDO.toFixed(2)} mg/L | ΔDO = ${(topDO - bottomDO).toFixed(2)}</div>`;
        }
        break;
      }
    }
  }

  function _drawBioreactorChart(container, result, mode) {
    const canvas = container.querySelector('#msBrChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 35, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH_ = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const T = result.time;
    const tMax = T[T.length - 1] || 1;

    const series = [];
    if (result.X) series.push({ data: result.X, label: 'X (g/L)', color: '#a6e3a1' });
    if (result.S) series.push({ data: result.S, label: 'S (g/L)', color: '#89b4fa' });
    if (result.P) series.push({ data: result.P, label: 'P (g/L)', color: '#f38ba8' });
    if (result.V) series.push({ data: result.V, label: 'V (L)', color: '#f9e2af' });

    let yMax = 0;
    for (const s of series) yMax = Math.max(yMax, Math.max(...s.data));
    yMax *= 1.15 || 1;

    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH_;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) ctx.fillText((yMax * (1 - i / 4)).toFixed(1), pad.left - 3, pad.top + (i / 4) * pH_ + 3);
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) ctx.fillText((tMax * i / 4).toFixed(1) + 'h', pad.left + (i / 4) * pW, H - 3);

    for (const s of series) {
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k < T.length; k++) {
        const x = pad.left + (T[k] / tMax) * pW;
        const y = pad.top + pH_ - (s.data[k] / yMax) * pH_;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    let lx = pad.left + 4;
    ctx.font = '8px monospace';
    for (const s of series) {
      ctx.fillStyle = s.color; ctx.fillRect(lx, pad.top + 2, 8, 4);
      ctx.fillStyle = '#cdd6f4'; ctx.textAlign = 'left'; ctx.fillText(s.label, lx + 10, pad.top + 7);
      lx += 60;
    }
  }

  function _drawSingleSeriesChart(container, xArr, yArr, label, color) {
    const canvas = container.querySelector('#msBrChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 40, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH_ = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const xMax = Math.max(...xArr) || 1;
    let yMin = Math.min(...yArr);
    let yMax = Math.max(...yArr);
    if (yMin === yMax) { yMin -= 1; yMax += 1; }
    const yR = yMax - yMin;

    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH_;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) ctx.fillText((yMax - (i / 4) * yR).toFixed(2), pad.left - 3, pad.top + (i / 4) * pH_ + 3);

    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k < xArr.length; k++) {
      const x = pad.left + (xArr[k] / xMax) * pW;
      const y = pad.top + pH_ - ((yArr[k] - yMin) / yR) * pH_;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#cdd6f4'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
    ctx.fillText(label, pad.left + 4, pad.top + 10);
  }

  function _drawSpatialChart(container, result) {
    const canvas = container.querySelector('#msBrChart');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 10, bottom: 22, left: 40, right: 10 };
    const pW = W - pad.left - pad.right;
    const pH_ = H - pad.top - pad.bottom;

    ctx.clearRect(0, 0, W, H);

    const snapshots = result.snapshots;
    if (snapshots.length === 0) return;

    const nSnaps = snapshots.length;
    const zMax = result.height;
    let doMax = 0;
    for (const snap of snapshots) doMax = Math.max(doMax, Math.max(...snap.DO));
    doMax *= 1.1;

    // Grid
    ctx.strokeStyle = '#21262d'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * pH_;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    }
    ctx.fillStyle = '#6c7086'; ctx.font = '8px monospace'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) ctx.fillText((doMax * (1 - i / 4)).toFixed(1), pad.left - 3, pad.top + (i / 4) * pH_ + 3);
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) ctx.fillText((zMax * i / 4).toFixed(2) + 'm', pad.left + (i / 4) * pW, H - 3);

    // Draw profiles at different times
    const colors = ['#89b4fa30', '#89b4fa50', '#89b4fa80', '#89b4faaa', '#89b4fa'];
    const step = Math.max(1, Math.floor(nSnaps / 5));
    let ci = 0;
    for (let s = 0; s < nSnaps; s += step) {
      const snap = snapshots[s];
      ctx.strokeStyle = colors[ci % colors.length]; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < snap.z.length; i++) {
        const x = pad.left + (snap.z[i] / zMax) * pW;
        const y = pad.top + pH_ - (snap.DO[i] / doMax) * pH_;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ci++;
    }

    ctx.fillStyle = '#cdd6f4'; ctx.font = '9px monospace'; ctx.textAlign = 'left';
    ctx.fillText('DO(z) — Gradiente O₂ espacial', pad.left + 4, pad.top + 10);
  }

  // ── Cascade Tab Handler ──

  async function _runCascade(container) {
    const rna = container.querySelector('#msCascadeRNA')?.value?.trim();
    const proteinLevel = parseFloat(container.querySelector('#msCascadeProt')?.value) || 500;
    const tMax = parseFloat(container.querySelector('#msCascadeTmax')?.value) || 24;
    const resDiv = container.querySelector('#msCascadeResults');
    if (!resDiv) return;

    resDiv.innerHTML = '<div class="ms-info">⏳ Ejecutando cascada multi-escala…</div>';

    try {
      const results = await Coupling.runCascade({
        rnaSequence: rna || undefined,
        proteinLevel,
        populationParams: { muMax: 0.6, Ks: 0.5, Yxs: 0.5, X0: 0.1, S0: 10, tMax },
        bioreactorMode: 'fed-batch',
        bioreactorParams: { S0: 20 },
        o2Params: { kLa: 200 },
        phParams: {},
      });

      let html = '';

      // Molecular results
      if (results.molecular) {
        const m = results.molecular;
        html += `
          <div class="ms-sub-header">🧬 Molecular</div>
          <div class="ms-mono ms-highlight">${_esc(m.dotBracket)}</div>
          <div class="ms-stat">ΔG_RBS = ${m.deltaG.toFixed(2)} kcal/mol | Tasa rel. = ${m.rate.toFixed(3)}</div>
        `;
      }
      if (results.cellularParams) {
        html += `<div class="ms-stat">→ k_tln efectivo = ${results.cellularParams.k_tln.toFixed(4)}</div>`;
      }
      if (results.metabolicBurden !== undefined) {
        html += `<div class="ms-stat">→ Carga metabólica = ${(results.metabolicBurden * 100).toFixed(1)}%</div>`;
      }

      // Population results
      if (results.population) {
        const p = results.population;
        html += `
          <div class="ms-sub-header" style="margin-top:8px;">🦠 Población (Monod)</div>
          <div class="ms-stat">X_final = ${p.X[p.X.length - 1].toFixed(3)} g/L | S_final = ${p.S[p.S.length - 1].toFixed(3)} g/L</div>
        `;
      }

      // Bioreactor results
      if (results.dissolvedO2) {
        const d = results.dissolvedO2;
        html += `
          <div class="ms-sub-header" style="margin-top:8px;">🏭 Oxígeno disuelto</div>
          <div class="ms-stat">DO_final = ${d.DO[d.DO.length - 1].toFixed(2)} mg/L</div>
        `;
      }
      if (results.pH) {
        html += `
          <div class="ms-sub-header" style="margin-top:4px;">🧪 pH</div>
          <div class="ms-stat">pH_final = ${results.pH.pH[results.pH.pH.length - 1].toFixed(2)}</div>
        `;
      }

      resDiv.innerHTML = html;
      _log('✓ Cascada multi-escala completada', 'success');

    } catch (err) {
      resDiv.innerHTML = `<div class="ms-stat" style="color:#f38ba8;">Error: ${_esc(err.message)}</div>`;
      _log(`Error cascada: ${err.message}`, 'error');
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectStyles() {
    if (document.getElementById('synbio-ms-css')) return;
    const style = document.createElement('style');
    style.id = 'synbio-ms-css';
    style.textContent = `
/* ═══ Multiscale Engine Panel ═══ */
.ms-panel { font-size: 12px; }
.ms-tabs { display: flex; border-bottom: 1px solid var(--border, #30363d); }
.ms-tab {
  flex: 1; padding: 6px 4px; text-align: center; font-size: 10px;
  font-weight: 600; background: none; border: none; color: var(--fg-dim, #6c7086);
  cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap;
}
.ms-tab:hover { color: var(--fg, #cdd6f4); background: var(--hover, #181825); }
.ms-tab.ms-tab-active { color: #89b4fa; border-bottom-color: #89b4fa; }
.ms-tab-body { display: none; padding: 8px; }
.ms-tab-body.ms-tab-active { display: block; }

.ms-field { margin-bottom: 6px; }
.ms-field label { display: block; font-size: 10px; color: var(--fg-muted, #a6adc8); margin-bottom: 2px; }
.ms-row { display: flex; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; align-items: flex-end; }
.ms-input {
  width: 100%; box-sizing: border-box; background: var(--input-bg, #181825);
  color: var(--fg, #cdd6f4); border: 1px solid var(--border, #45475a);
  border-radius: 4px; padding: 4px 6px; font-size: 11px; font-family: inherit;
}
.ms-input:focus { border-color: var(--accent, #89b4fa); outline: none; }
.ms-textarea { font-family: 'JetBrains Mono', monospace; font-size: 10px; resize: vertical; }

.ms-btn, .ms-btn-primary {
  background: var(--btn-bg, #313244); color: var(--fg, #cdd6f4);
  border: 1px solid var(--border, #45475a); border-radius: 4px;
  padding: 5px 10px; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.ms-btn:hover { background: var(--btn-hover, #45475a); }
.ms-btn-primary { background: #89b4fa; color: #1e1e2e; border: none; font-weight: 600; }
.ms-btn-primary:hover { background: #74c7ec; }
.ms-btn-lg { padding: 8px 14px; font-size: 12px; }

.ms-result-box {
  background: #0d1117; border: 1px solid var(--border, #30363d);
  border-radius: 6px; padding: 6px 8px; margin-top: 6px;
}
.ms-mono { font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #cdd6f4; word-break: break-all; line-height: 1.4; }
.ms-highlight { color: #a6e3a1; }
.ms-stat { font-size: 10px; color: var(--fg-muted, #a6adc8); margin-top: 3px; font-family: monospace; }
.ms-sub-header { font-size: 10px; font-weight: 600; color: var(--fg-dim, #6c7086); text-transform: uppercase; letter-spacing: 0.5px; margin: 4px 0; }
.ms-info { font-size: 11px; color: var(--fg-muted, #a6adc8); background: #181825; border-radius: 4px; padding: 8px; line-height: 1.5; }

.ms-chart {
  width: 100%; border-radius: 6px; background: #0d1117;
  border: 1px solid var(--border, #30363d); margin-top: 4px;
}
    `;
    document.head.appendChild(style);
  }

  _injectStyles();

  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function _esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function _log(msg, level = 'info') {
    if (typeof window.log === 'function') window.log(msg, level);
    else console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](`[Multiscale] ${msg}`);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Sub-modules
    RNA,
    Population,
    Bioreactor,
    CellularScale,
    Coupling,

    // UI
    renderPanel,

    // Direct access
    nussinov: RNA.nussinov,
    mfe: RNA.mfe,
    rbsFoldingEnergy: RNA.rbsFoldingEnergy,
    monod: Population.monod,
    logistic: Population.logistic,
    chemostatSteadyState: Population.chemostatSteadyState,
    quorumSensing: Population.quorumSensing,
    fedBatch: Bioreactor.fedBatch,
    dissolvedOxygen: Bioreactor.dissolvedOxygen,
    spatialO2Gradient: Bioreactor.spatialO2Gradient,
    temperatureEffect: Bioreactor.temperatureEffect,
    runCascade: Coupling.runCascade,
  };
})();
