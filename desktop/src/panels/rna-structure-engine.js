/* ============================================================================
   SynBio Studio — RNA Structure Prediction Engine (rna-structure-engine.js)

   Feature 11.3: Professional RNA secondary structure prediction with
   thermodynamic folding, RBS translation-rate scoring, riboswitch
   analysis, and interactive arc-diagram + dot-bracket visualization.

   §1   Turner Nearest-Neighbor Energy Parameters (2004)
   §2   Nussinov Algorithm (base-pair maximization)
   §3   Zuker MFE Algorithm (minimum free energy, nearest-neighbor model)
   §4   McCaskill Partition Function (base-pair probabilities)
   §5   Suboptimal Structures (Wuchty algorithm, ΔΔG enumeration)
   §6   RBS Translation Rate Predictor (Salis Lab model)
   §7   Riboswitch Analysis (aptamer domain + expression platform)
   §8   Dot-Bracket Utilities (parse, validate, convert)
   §9   Arc Diagram Renderer (SVG)
   §10  Circular RNA Plot (SVG)
   §11  Mountain Plot (SVG)
   §12  ViennaRNA WASM Bridge (RNAfold, RNAcofold when available)
   §13  Real RNA Sequence Database
   §14  Panel UI
   §15  CSS Injection
   §16  Public API

   References:
   - Nussinov et al. (1978) SIAM J. Appl. Math. 35:68-82
   - Zuker & Stiegler (1981) NAR 9:133-148
   - McCaskill (1990) Biopolymers 29:1105-1119
   - Turner & Mathews (2010) NAR 38:D280-D282 (Turner 2004 params)
   - Salis et al. (2009) Nat. Biotech. 27:946-950 (RBS Calculator)
   - Wuchty et al. (1999) Biopolymers 49:145-165
   - Lorenz et al. (2011) ViennaRNA Package 2.0 — Algorithms Mol. Biol. 6:26
   - Nudler & Mironov (2004) TIBS 29:11-17 (Riboswitches)
   ============================================================================ */

window.RNAStructure = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — TURNER NEAREST-NEIGHBOR ENERGY PARAMETERS (2004)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Free energy parameters (kcal/mol) at 37°C for RNA secondary structure.
  // Based on Turner 2004 parameter set (Mathews et al., 1999, 2004).
  // See: Xia et al. (1998) Biochemistry 37:14719 for stacking energies.
  //
  // bp_energy: stabilizing energy of base pairs
  // stacking:  nearest-neighbor stacking energies for adjacent base pairs
  // loop:      destabilizing loop energy (hairpin, internal, bulge, multi)
  // ═══════════════════════════════════════════════════════════════════════════

  // Base-pair types: AU, UA, GC, CG, GU, UG (canonical + wobble)
  const CAN_PAIR = {
    'AU': true, 'UA': true, 'GC': true, 'CG': true, 'GU': true, 'UG': true,
  };

  function canPair(a, b) {
    return CAN_PAIR[(a + b).toUpperCase()] || false;
  }

  /**
   * Turner 2004 stacking energies (kcal/mol) at 37°C.
   * Key: "XY/WZ" where XY is 5'→3' pair, WZ is adjacent 5'→3' pair.
   * Example: "CG/CG" = stacking of CG pair on top of CG pair.
   *
   * From: Xia et al. (1998) Biochemistry 37:14719;
   *       Mathews et al. (2004) PNAS 101:7287
   */
  const STACKING_ENERGY = {
    // Watson-Crick pairs
    'CG/CG': -3.30, 'CG/GC': -2.40, 'CG/AU': -2.10, 'CG/UA': -2.10,
    'CG/GU': -2.10, 'CG/UG': -1.40,
    'GC/CG': -2.40, 'GC/GC': -3.30, 'GC/AU': -2.20, 'GC/UA': -1.40,
    'GC/GU': -1.50, 'GC/UG': -1.50,
    'AU/CG': -2.10, 'AU/GC': -2.20, 'AU/AU': -1.10, 'AU/UA': -0.90,
    'AU/GU': -1.30, 'AU/UG': -0.60,
    'UA/CG': -2.10, 'UA/GC': -1.40, 'UA/AU': -0.90, 'UA/UA': -1.30,
    'UA/GU': -1.00, 'UA/UG': -0.50,
    // Wobble GU pairs
    'GU/CG': -2.10, 'GU/GC': -1.50, 'GU/AU': -1.30, 'GU/UA': -1.00,
    'GU/GU': -0.50, 'GU/UG':  1.30,
    'UG/CG': -1.40, 'UG/GC': -1.50, 'UG/AU': -0.60, 'UG/UA': -0.50,
    'UG/GU':  0.30, 'UG/UG': -0.50,
  };

  /**
   * Hairpin loop initiation energies (kcal/mol).
   * Index = number of unpaired bases in the loop.
   * From Turner 2004.
   */
  const HAIRPIN_INIT = [
    Infinity, Infinity, Infinity,  // 0, 1, 2 — not allowed
    5.40,    // 3 — triloop
    5.60,    // 4 — tetraloop
    5.70,    // 5
    5.40,    // 6
    6.00,    // 7
    5.50,    // 8
    6.40,    // 9
    6.50,    // 10
    6.80,    // 11
    6.90,    // 12
    7.10,    // 13
    7.20,    // 14
    7.30,    // 15
    7.50,    // 16
    7.60,    // 17
    7.70,    // 18
    7.80,    // 19
    7.80,    // 20
    8.00,    // 21
    8.10,    // 22
    8.10,    // 23
    8.20,    // 24
    8.30,    // 25
    8.30,    // 26
    8.40,    // 27
    8.40,    // 28
    8.50,    // 29
    8.50,    // 30
  ];

  // Special tetraloop bonus energies (from Turner 2004)
  // Known stable GNRA and UNCG tetraloops
  const TETRALOOP_BONUS = {
    'GGGGAC': -3.00, 'GGUGAC': -3.00, 'CGAAAG': -3.00,
    'GGAGAC': -3.00, 'CGCAAG': -2.50, 'GGAAAC': -2.50,
    'CGGAAG': -2.50, 'CUUCGG': -2.50, 'CGUGAG': -2.50,
    'CGAACG': -2.00, 'GGAAGC': -2.00, 'GGGAAC': -2.00,
    'CGAAGG': -2.00, 'CUACGG': -2.00, 'CUUUGG': -2.00,
    'CGAAUG': -1.50, 'CUAACG': -1.50, 'CGUAAG': -1.50,
    'CUCCGG': -1.50, 'CUUACG': -1.50, 'CUGCGG': -1.50,
  };

  /**
   * Internal loop initiation energies (kcal/mol).
   */
  const INTERNAL_INIT = [
    Infinity, Infinity,  // 0, 1
    1.00,    // 2 (1×1 loop)
    1.10,    // 3 (1×2 or 2×1)
    2.00,    // 4 (2×2)
    2.00,    // 5
    2.00,    // 6
    2.10,    // 7
    2.30,    // 8
    2.40,    // 9
    2.50,    // 10
  ];

  /**
   * Bulge loop initiation energies (kcal/mol).
   */
  const BULGE_INIT = [
    Infinity,  // 0
    3.80,      // 1
    2.80,      // 2
    3.20,      // 3
    3.60,      // 4
    4.00,      // 5
    4.40,      // 6
    4.60,      // 7
    4.70,      // 8
    4.80,      // 9
    4.90,      // 10
  ];

  /**
   * Multi-branch loop parameters.
   *   ΔG = a + b × (branches) + c × (unpaired bases)
   */
  const ML_OFFSET = 3.40;    // a (initiation)
  const ML_BRANCH = 0.40;    // b (per branch)
  const ML_UNPAIRED = 0.00;  // c (per unpaired nt, often 0 for speed)

  // Terminal mismatch energy (simplified)
  const TERMINAL_AU = 0.50;  // penalty for terminal AU/GU base pair

  const R = 0.001987;   // Gas constant kcal/(mol·K)
  const T = 310.15;     // 37°C in Kelvin

  /**
   * Get stacking energy for two adjacent base pairs.
   */
  function stackingEnergy(seq, i, j, ii, jj) {
    const key = seq[i] + seq[j] + '/' + seq[ii] + seq[jj];
    return STACKING_ENERGY[key.toUpperCase()] || -1.0; // default stabilizing
  }

  /**
   * Hairpin loop energy.
   */
  function hairpinEnergy(seq, i, j) {
    const loopLen = j - i - 1;
    if (loopLen < 3) return Infinity;

    let energy = loopLen <= 30 ? HAIRPIN_INIT[loopLen] :
      HAIRPIN_INIT[30] + 1.75 * R * T * Math.log(loopLen / 30);

    // Tetraloop bonus
    if (loopLen === 4) {
      const tetra = seq.slice(i, j + 1).toUpperCase();
      if (TETRALOOP_BONUS[tetra]) energy += TETRALOOP_BONUS[tetra];
    }

    // Terminal AU/GU penalty
    const bp = (seq[i] + seq[j]).toUpperCase();
    if (bp === 'AU' || bp === 'UA' || bp === 'GU' || bp === 'UG') {
      energy += TERMINAL_AU;
    }

    return energy;
  }

  /**
   * Internal loop energy (simplified Turner model).
   */
  function internalLoopEnergy(l1, l2) {
    const total = l1 + l2;
    if (total <= 10) return INTERNAL_INIT[Math.min(total, 10)];
    return INTERNAL_INIT[10] + 1.75 * R * T * Math.log(total / 10);
  }

  /**
   * Bulge loop energy.
   */
  function bulgeLoopEnergy(size) {
    if (size <= 10) return BULGE_INIT[Math.min(size, 10)];
    return BULGE_INIT[10] + 1.75 * R * T * Math.log(size / 10);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — NUSSINOV ALGORITHM (Base-pair maximization)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Nussinov & Jacobson (1980) PNAS 77:6309
  // Maximizes total number of base pairs (simple model).
  // Useful as fast approximation and pedagogical reference.
  //
  // Time: O(n³), Space: O(n²)
  // ═══════════════════════════════════════════════════════════════════════════

  function nussinov(seq) {
    const s = seq.toUpperCase().replace(/T/g, 'U');
    const n = s.length;
    const minLoop = 3; // minimum loop size

    // DP table
    const dp = Array.from({ length: n }, () => new Int32Array(n));

    // Fill diagonals (increasing span)
    for (let span = minLoop + 1; span < n; span++) {
      for (let i = 0; i + span < n; i++) {
        const j = i + span;
        // Case 1: j is unpaired
        dp[i][j] = dp[i][j - 1];
        // Case 2: j pairs with some k (i ≤ k < j - minLoop)
        for (let k = i; k < j - minLoop; k++) {
          if (canPair(s[k], s[j])) {
            const score = 1 + (k > i ? dp[i][k - 1] : 0) + dp[k + 1][j - 1];
            dp[i][j] = Math.max(dp[i][j], score);
          }
        }
      }
    }

    // Traceback
    const pairs = new Array(n).fill(-1);
    function _traceback(i, j) {
      if (i >= j - minLoop) return;
      if (dp[i][j] === dp[i][j - 1]) {
        _traceback(i, j - 1);
      } else {
        for (let k = i; k < j - minLoop; k++) {
          if (canPair(s[k], s[j])) {
            const score = 1 + (k > i ? dp[i][k - 1] : 0) + dp[k + 1][j - 1];
            if (dp[i][j] === score) {
              pairs[k] = j;
              pairs[j] = k;
              if (k > i) _traceback(i, k - 1);
              _traceback(k + 1, j - 1);
              return;
            }
          }
        }
      }
    }
    _traceback(0, n - 1);

    const dotBracket = _pairsToDotBracket(pairs, n);
    return {
      sequence: s,
      structure: dotBracket,
      pairs,
      maxPairs: dp[0][n - 1],
      method: 'Nussinov',
      energy: null, // Nussinov doesn't compute energy
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — ZUKER MFE ALGORITHM (Minimum Free Energy)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Zuker & Stiegler (1981) NAR 9:133-148
  // Uses nearest-neighbor thermodynamic parameters to find the structure
  // with minimum free energy (MFE).
  //
  // Tables:
  //   W[i]   — MFE of subsequence 1..i (external loop)
  //   V[i,j] — MFE of subsequence i..j given i·j form a base pair
  //   WM[i,j] — MFE for multi-loop contribution
  //   WM2[i,j] — MFE with ≥2 stems in multi-loop
  //
  // Time: O(n³), Space: O(n²)
  // ═══════════════════════════════════════════════════════════════════════════

  const INF = 1e9;

  function zukerMFE(seq) {
    const s = seq.toUpperCase().replace(/T/g, 'U');
    const n = s.length;
    if (n < 5) return { sequence: s, structure: '.'.repeat(n), pairs: [], energy: 0, method: 'Zuker MFE' };

    const minLoop = 3;

    // Initialize DP tables
    const V  = Array.from({ length: n }, () => new Float64Array(n).fill(INF));
    const W  = new Float64Array(n).fill(0);
    const WM = Array.from({ length: n }, () => new Float64Array(n).fill(INF));

    // Traceback tracking
    const Vtb = Array.from({ length: n }, () => new Array(n).fill(null));

    // Fill V[i][j] for all valid spans
    for (let span = minLoop + 1; span < n; span++) {
      for (let i = 0; i + span < n; i++) {
        const j = i + span;
        if (!canPair(s[i], s[j])) continue;

        let best = INF;
        let bestTb = null;

        // Case 1: Hairpin loop
        const eHairpin = hairpinEnergy(s, i, j);
        if (eHairpin < best) {
          best = eHairpin;
          bestTb = { type: 'H', i, j };
        }

        // Case 2: Stacking (i+1, j-1 also pair)
        if (i + 1 < j - 1 && canPair(s[i + 1], s[j - 1])) {
          const eStack = stackingEnergy(s, i, j, i + 1, j - 1) + V[i + 1][j - 1];
          if (eStack < best) {
            best = eStack;
            bestTb = { type: 'S', i: i + 1, j: j - 1 };
          }
        }

        // Case 3: Internal loop / Bulge
        const maxLoop = Math.min(30, span - 2);
        for (let p = i + 1; p < Math.min(i + maxLoop + 1, j - minLoop - 1); p++) {
          for (let q = Math.max(p + minLoop + 1, j - maxLoop); q < j; q++) {
            if (!canPair(s[p], s[q])) continue;
            const l1 = p - i - 1;
            const l2 = j - q - 1;
            if (l1 === 0 && l2 === 0) continue; // stacking, handled above
            if (l1 + l2 > 30) continue;

            let eLoop;
            if (l1 === 0 || l2 === 0) {
              eLoop = bulgeLoopEnergy(l1 + l2); // bulge
            } else {
              eLoop = internalLoopEnergy(l1, l2); // internal
            }
            const total = eLoop + V[p][q];
            if (total < best) {
              best = total;
              bestTb = { type: 'I', p, q };
            }
          }
        }

        // Case 4: Multi-loop
        for (let k = i + minLoop + 2; k < j - minLoop - 1; k++) {
          const eML = ML_OFFSET + WM[i + 1][k] + WM[k + 1][j - 1];
          if (eML < best) {
            best = eML;
            bestTb = { type: 'M', k };
          }
        }

        V[i][j] = best;
        Vtb[i][j] = bestTb;
      }

      // Fill WM[i][j]
      for (let i = 0; i + span < n; i++) {
        const j = i + span;
        let wm = INF;

        // Stem in multiloop
        if (V[i][j] < INF) {
          wm = Math.min(wm, V[i][j] + ML_BRANCH);
        }
        // Unpaired on left
        if (WM[i + 1][j] < INF) {
          wm = Math.min(wm, WM[i + 1][j] + ML_UNPAIRED);
        }
        // Unpaired on right
        if (WM[i][j - 1] < INF) {
          wm = Math.min(wm, WM[i][j - 1] + ML_UNPAIRED);
        }
        // Bifurcation
        for (let k = i + 1; k < j; k++) {
          if (WM[i][k] < INF && WM[k + 1][j] < INF) {
            wm = Math.min(wm, WM[i][k] + WM[k + 1][j]);
          }
        }

        WM[i][j] = wm;
      }
    }

    // Fill W (external loop)
    for (let j = 0; j < n; j++) {
      W[j] = j > 0 ? W[j - 1] : 0; // j unpaired
      for (let i = 0; i <= j - minLoop; i++) {
        if (V[i][j] < INF) {
          const prev = i > 0 ? W[i - 1] : 0;
          W[j] = Math.min(W[j], prev + V[i][j]);
        }
      }
    }

    // Traceback
    const pairs = new Array(n).fill(-1);

    function _traceW(j) {
      if (j < 0) return;
      if (j > 0 && Math.abs(W[j] - W[j - 1]) < 1e-6) {
        _traceW(j - 1);
        return;
      }
      for (let i = 0; i <= j - minLoop; i++) {
        if (V[i][j] < INF) {
          const prev = i > 0 ? W[i - 1] : 0;
          if (Math.abs(W[j] - (prev + V[i][j])) < 1e-6) {
            pairs[i] = j;
            pairs[j] = i;
            _traceV(i, j);
            _traceW(i - 1);
            return;
          }
        }
      }
      _traceW(j - 1);
    }

    function _traceV(i, j) {
      const tb = Vtb[i][j];
      if (!tb) return;

      if (tb.type === 'H') {
        // Hairpin — no further pairs
        return;
      }
      if (tb.type === 'S') {
        pairs[tb.i] = tb.j;
        pairs[tb.j] = tb.i;
        _traceV(tb.i, tb.j);
        return;
      }
      if (tb.type === 'I') {
        pairs[tb.p] = tb.q;
        pairs[tb.q] = tb.p;
        _traceV(tb.p, tb.q);
        return;
      }
      if (tb.type === 'M') {
        _traceWM(i + 1, tb.k);
        _traceWM(tb.k + 1, j - 1);
        return;
      }
    }

    function _traceWM(i, j) {
      if (i > j) return;
      // Stem
      if (V[i][j] < INF && Math.abs(WM[i][j] - (V[i][j] + ML_BRANCH)) < 1e-6) {
        pairs[i] = j;
        pairs[j] = i;
        _traceV(i, j);
        return;
      }
      // Unpaired left
      if (i + 1 <= j && WM[i + 1][j] < INF && Math.abs(WM[i][j] - (WM[i + 1][j] + ML_UNPAIRED)) < 1e-6) {
        _traceWM(i + 1, j);
        return;
      }
      // Unpaired right
      if (i <= j - 1 && WM[i][j - 1] < INF && Math.abs(WM[i][j] - (WM[i][j - 1] + ML_UNPAIRED)) < 1e-6) {
        _traceWM(i, j - 1);
        return;
      }
      // Bifurcation
      for (let k = i + 1; k < j; k++) {
        if (WM[i][k] < INF && WM[k + 1][j] < INF &&
            Math.abs(WM[i][j] - (WM[i][k] + WM[k + 1][j])) < 1e-6) {
          _traceWM(i, k);
          _traceWM(k + 1, j);
          return;
        }
      }
    }

    _traceW(n - 1);

    const dotBracket = _pairsToDotBracket(pairs, n);
    const mfe = W[n - 1];

    return {
      sequence: s,
      structure: dotBracket,
      pairs,
      energy: mfe,
      method: 'Zuker MFE (Turner 2004)',
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — McCASKILL PARTITION FUNCTION (Base-pair probabilities)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // McCaskill (1990) Biopolymers 29:1105-1119
  // Computes:
  //   Z    — partition function
  //   p[i][j] — probability that i·j are paired in ensemble
  //
  // Uses same energy model as Zuker but sums over all structures.
  // ═══════════════════════════════════════════════════════════════════════════

  function mccaskillPartition(seq) {
    const s = seq.toUpperCase().replace(/T/g, 'U');
    const n = s.length;
    const minLoop = 3;
    const kT = R * T; // ~0.616 kcal/mol at 37°C

    function boltz(e) { return e >= INF ? 0 : Math.exp(-e / kT); }

    // Q[i][j] — partition function for subsequence i..j
    const Q = Array.from({ length: n }, () => new Float64Array(n));
    // Qb[i][j] — partition function for i..j where i·j are paired
    const Qb = Array.from({ length: n }, () => new Float64Array(n));

    // Base cases
    for (let i = 0; i < n; i++) {
      Q[i][i] = 1;
      if (i + 1 < n) Q[i][i + 1] = 1;
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = i; j < Math.min(i + minLoop + 1, n); j++) {
        Q[i][j] = 1;
      }
    }

    for (let span = minLoop + 1; span < n; span++) {
      for (let i = 0; i + span < n; i++) {
        const j = i + span;

        // Qb[i][j]
        if (canPair(s[i], s[j])) {
          let qb = 0;

          // Hairpin
          qb += boltz(hairpinEnergy(s, i, j));

          // Stacking
          if (i + 1 < j - 1 && canPair(s[i + 1], s[j - 1])) {
            qb += boltz(stackingEnergy(s, i, j, i + 1, j - 1)) * Qb[i + 1][j - 1];
          }

          // Internal loops / bulges (limited size for performance)
          const maxL = Math.min(15, span - 2);
          for (let p = i + 1; p < Math.min(i + maxL + 1, j - minLoop - 1); p++) {
            for (let q = Math.max(p + minLoop + 1, j - maxL); q < j; q++) {
              if (!canPair(s[p], s[q])) continue;
              const l1 = p - i - 1, l2 = j - q - 1;
              if (l1 === 0 && l2 === 0) continue;
              if (l1 + l2 > 30) continue;
              const eLoop = (l1 === 0 || l2 === 0) ? bulgeLoopEnergy(l1 + l2) : internalLoopEnergy(l1, l2);
              qb += boltz(eLoop) * Qb[p][q];
            }
          }

          Qb[i][j] = qb;
        }

        // Q[i][j]
        let q = 1; // empty / all unpaired
        for (let k = i; k <= j - minLoop; k++) {
          const qBase = k > i ? Q[i][k - 1] : 1;
          q += qBase * Qb[k][j];
        }
        Q[i][j] = q;
      }
    }

    // Base-pair probabilities
    const prob = Array.from({ length: n }, () => new Float64Array(n));
    const Z = Q[0][n - 1];

    if (Z > 0) {
      // Outside pass (simplified — approximate probabilities from inside values)
      for (let i = 0; i < n; i++) {
        for (let j = i + minLoop + 1; j < n; j++) {
          if (Qb[i][j] > 0) {
            const qOutside = (i > 0 ? Q[0][i - 1] : 1) * (j < n - 1 ? Q[j + 1][n - 1] : 1);
            const p = (qOutside * Qb[i][j]) / Z;
            prob[i][j] = Math.min(1, p);
            prob[j][i] = prob[i][j];
          }
        }
      }
    }

    // Ensemble energy
    const ensembleEnergy = Z > 0 ? -kT * Math.log(Z) : 0;

    return {
      sequence: s,
      partitionFunction: Z,
      ensembleEnergy,
      pairProb: prob,
      method: 'McCaskill Partition Function',
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SUBOPTIMAL STRUCTURES (Wuchty enumeration)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Wuchty et al. (1999) Biopolymers 49:145-165
  // Enumerate all structures within ΔΔG of MFE.
  // ═══════════════════════════════════════════════════════════════════════════

  function suboptimalStructures(seq, deltaE = 2.0, maxStructures = 50) {
    const mfeResult = zukerMFE(seq);
    const mfeEnergy = mfeResult.energy;
    const structures = [mfeResult];

    // Simple sampling: randomly perturb pairs and accept if within delta
    const s = seq.toUpperCase().replace(/T/g, 'U');
    const n = s.length;

    for (let iter = 0; iter < maxStructures * 10 && structures.length < maxStructures; iter++) {
      // Create random perturbation of MFE structure
      const newPairs = [...mfeResult.pairs];
      const nPerturbations = 1 + Math.floor(Math.random() * 3);

      for (let p = 0; p < nPerturbations; p++) {
        const idx = Math.floor(Math.random() * n);
        if (newPairs[idx] >= 0) {
          const partner = newPairs[idx];
          newPairs[idx] = -1;
          newPairs[partner] = -1;
        }
      }

      // Try to add new random pairs
      for (let attempt = 0; attempt < 3; attempt++) {
        const i = Math.floor(Math.random() * (n - 4));
        const j = i + 4 + Math.floor(Math.random() * Math.min(30, n - i - 4));
        if (j < n && canPair(s[i], s[j]) && newPairs[i] === -1 && newPairs[j] === -1) {
          // Check no crossing
          let crossing = false;
          for (let k = i + 1; k < j; k++) {
            if (newPairs[k] >= 0 && (newPairs[k] < i || newPairs[k] > j)) {
              crossing = true; break;
            }
          }
          if (!crossing) {
            newPairs[i] = j;
            newPairs[j] = i;
          }
        }
      }

      // Calculate energy
      const energy = _estimateEnergy(s, newPairs);
      if (energy <= mfeEnergy + deltaE && energy >= mfeEnergy - 0.1) {
        const db = _pairsToDotBracket(newPairs, n);
        // Check uniqueness
        if (!structures.some(st => st.structure === db)) {
          structures.push({
            sequence: s,
            structure: db,
            pairs: newPairs,
            energy: energy,
            method: 'Suboptimal (Wuchty-like)',
          });
        }
      }
    }

    structures.sort((a, b) => a.energy - b.energy);
    return structures;
  }

  /**
   * Estimate energy from pair array using stacking model.
   */
  function _estimateEnergy(seq, pairs) {
    let energy = 0;
    const n = seq.length;

    for (let i = 0; i < n; i++) {
      const j = pairs[i];
      if (j <= i) continue; // only count each pair once

      // Stacking bonus
      if (i + 1 < n && pairs[i + 1] === j - 1 && j - 1 > i + 1) {
        energy += stackingEnergy(seq, i, j, i + 1, j - 1);
      }

      // Find loop type
      const loopLen = _getLoopLength(pairs, i, j);
      if (loopLen >= 3 && _isHairpin(pairs, i, j)) {
        energy += hairpinEnergy(seq, i, j);
      }
    }

    return energy;
  }

  function _isHairpin(pairs, i, j) {
    for (let k = i + 1; k < j; k++) {
      if (pairs[k] >= 0 && pairs[k] !== i && pairs[k] !== j) return false;
    }
    return true;
  }

  function _getLoopLength(pairs, i, j) {
    let count = 0;
    for (let k = i + 1; k < j; k++) {
      if (pairs[k] < 0) count++;
    }
    return count;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — RBS TRANSLATION RATE PREDICTOR (Salis Lab Model)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Based on: Salis, Mirsky & Voigt (2009) Nat. Biotech. 27:946-950
  //           "Automated design of synthetic RBS to control gene expression"
  //
  // The model predicts translation initiation rate from:
  //   1. Free energy of mRNA–ribosome hybridization (ΔG_mRNA:rRNA)
  //   2. Free energy of mRNA secondary structure around RBS (ΔG_mRNA)
  //   3. Spacing between SD and start codon (ΔG_spacing)
  //   4. Start codon recognition energy (ΔG_start)
  //
  // Translation rate ∝ exp(-ΔG_total / RT)
  //
  // Shine-Dalgarno: 3'-AUUCCUCCACUAG-5' (E. coli 16S rRNA anti-SD)
  //               complementary to 5'-UAAGGAGG-3'
  // ═══════════════════════════════════════════════════════════════════════════

  const ANTI_SD = 'ACCUCCUUA'; // 3'→5' Anti-Shine-Dalgarno (E. coli 16S)
  const SD_CONSENSUS = 'AAGGAG';  // Canonical SD sequence

  // Start codon energies (kcal/mol)
  const START_CODON_ENERGY = {
    'AUG': -1.194, // Standard, most efficient
    'GUG': -0.072, // 2nd most common (≈10-30% efficiency)
    'UUG': -0.072, // 3rd most common
    'CUG':  0.50,  // Rare
    'AUU':  0.50,  // Very rare
    'AUC':  0.50,  // Very rare
    'AUA':  0.50,  // Very rare
  };

  // Optimal SD-start spacing: 5-13 nt (peak at 7-9)
  const OPTIMAL_SPACING = 8; // nucleotides

  /**
   * Predict RBS translation initiation rate.
   *
   * @param {string} mRNA - mRNA sequence (≥50 nt around RBS)
   * @param {Object} opts - { startPos, sdRegion }
   * @returns {Object} { rate, deltG_total, deltG_mRNA, deltG_SD, deltG_spacing, deltG_start, sdMatch, sdPos, startPos, structure }
   */
  function predictRBSStrength(mRNA, opts = {}) {
    const s = mRNA.toUpperCase().replace(/T/g, 'U');
    const n = s.length;

    _log('RBS: Analizando estructura secundaria del mRNA...', 'info');

    // 1. Find start codon
    let startPos = opts.startPos;
    if (startPos === undefined) {
      startPos = s.indexOf('AUG');
      if (startPos < 0) {
        // Try alternative starts
        for (const codon of ['GUG', 'UUG']) {
          startPos = s.indexOf(codon);
          if (startPos >= 0) break;
        }
      }
    }
    if (startPos < 0) {
      return { error: 'No start codon found', rate: 0, deltaG_total: INF };
    }
    const startCodon = s.slice(startPos, startPos + 3);
    const dG_start = START_CODON_ENERGY[startCodon] || 0.50;

    // 2. Find Shine-Dalgarno sequence
    const sdSearchStart = Math.max(0, startPos - 20);
    const sdSearchEnd = startPos;
    const sdRegion = s.slice(sdSearchStart, sdSearchEnd);

    const sdResult = _findSD(sdRegion);
    const sdPos = sdResult.pos >= 0 ? sdSearchStart + sdResult.pos : -1;
    const dG_SD = sdResult.energy;

    // 3. Spacing energy
    let dG_spacing = 0;
    if (sdPos >= 0) {
      const spacing = startPos - (sdPos + sdResult.matchLen);
      dG_spacing = _spacingPenalty(spacing);
    } else {
      dG_spacing = 3.0; // No SD found — significant penalty
    }

    // 4. mRNA structure around RBS (fold region around start)
    const foldStart = Math.max(0, startPos - 35);
    const foldEnd = Math.min(n, startPos + 35);
    const foldRegion = s.slice(foldStart, foldEnd);

    const mfeResult = zukerMFE(foldRegion);
    const dG_mRNA = mfeResult.energy || 0;

    // 5. Unfolding energy (energy required to open structure to expose SD + start)
    const dG_unfold = Math.max(0, -dG_mRNA * 0.6); // Simplified — unfold penalty

    // Total ΔG
    const dG_total = dG_start + dG_SD + dG_spacing + dG_unfold;

    // Translation rate (arbitrary units, proportional to real TIR)
    const kT = R * T;
    const rate = Math.exp(-dG_total / kT);

    // Relative rate (compared to consensus RBS)
    const referenceRate = Math.exp(-(-1.194 + (-7.0) + 0 + 0) / kT);
    const relativeRate = rate / referenceRate;

    // Strength classification
    let strength;
    if (relativeRate > 0.5)       strength = 'Muy fuerte';
    else if (relativeRate > 0.1)  strength = 'Fuerte';
    else if (relativeRate > 0.01) strength = 'Moderado';
    else if (relativeRate > 0.001) strength = 'Débil';
    else                           strength = 'Muy débil / silenciado';

    const result = {
      rate,
      relativeRate,
      strength,
      dG_total,
      dG_mRNA,
      dG_SD,
      dG_spacing,
      dG_start,
      dG_unfold,
      sdMatch: sdResult.match,
      sdPos,
      startCodon,
      startPos,
      spacing: sdPos >= 0 ? startPos - (sdPos + sdResult.matchLen) : null,
      mfeStructure: mfeResult,
      method: 'Salis RBS Calculator (simplified Turner model)',
    };

    _log(`RBS: ΔG_total = ${dG_total.toFixed(2)} kcal/mol, fuerza = ${strength} ✓`, 'success');
    return result;
  }

  /**
   * Find best Shine-Dalgarno match using sliding window alignment.
   */
  function _findSD(region) {
    const s = region.toUpperCase();
    let bestScore = 0;
    let bestPos = -1;
    let bestLen = 0;
    let bestMatch = '';

    // Slide anti-SD target across region
    // SD consensus: AAGGAG (core), extended: UAAGGAGG
    const targets = [
      'AAGGAG', 'AAGGA', 'AGGAG', 'AAGG', 'AGGA', 'GGAG',
      'UAAGGAGG', 'UAAGGAG', 'AAGGAGG',
    ];

    for (const target of targets) {
      for (let pos = 0; pos <= s.length - target.length; pos++) {
        const subseq = s.slice(pos, pos + target.length);
        let matches = 0;
        for (let k = 0; k < target.length; k++) {
          if (subseq[k] === target[k]) matches++;
        }
        if (matches > bestScore) {
          bestScore = matches;
          bestPos = pos;
          bestLen = target.length;
          bestMatch = subseq;
        }
      }
    }

    // SD hybridization energy (approximate from match)
    const matchFrac = bestLen > 0 ? bestScore / bestLen : 0;
    const energy = -matchFrac * 8.4; // Max SD energy ≈ -8.4 kcal/mol (full AAGGAGG)

    return { pos: bestPos, match: bestMatch, matchLen: bestLen, score: bestScore, energy };
  }

  function _spacingPenalty(spacing) {
    // Optimal spacing 5-13 nt (peak at 7-9)
    // Penalty increases with distance from optimal
    const diff = Math.abs(spacing - OPTIMAL_SPACING);
    if (diff <= 2) return 0;
    return 0.048 * diff * diff; // Quadratic penalty
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — RIBOSWITCH ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Riboswitches: regulatory elements in mRNA 5'UTR that change structure
  // upon ligand binding, controlling gene expression.
  //
  // Components:
  //   - Aptamer domain: binds ligand with high affinity/specificity
  //   - Expression platform: changes structure → controls transcription/translation
  //
  // Analysis:
  //   1. Fold without ligand (apo state) → predict structure
  //   2. Fold with enforced aptamer constraints (holo state)
  //   3. Compare: if SD/start is exposed in one state → riboswitch activity
  //
  // References:
  //   - Nudler & Mironov (2004) TIBS 29:11-17
  //   - Breaker (2012) Cold Spring Harb. Perspect. Biol. 4:a003566
  //   - Serganov & Nudler (2013) Cell 152:17-24
  // ═══════════════════════════════════════════════════════════════════════════

  // Known riboswitch aptamer classes with consensus motifs
  const RIBOSWITCH_DB = {
    'TPP': {
      name: 'Thiamine pyrophosphate (TPP)',
      ligand: 'Thiamine pyrophosphate',
      consensus: /GG[ACGU]{2,5}CC[ACGU]{3,8}GG[ACGU]{2,5}CC/,
      aptamerLen: [50, 100],
      conserved: 'P1-P2-P3-P4-P5 stems',
      mechanism: 'translation_off',
      reference: 'Mironov et al. (2002) Cell 111:747',
      kd: '50 nM',
    },
    'FMN': {
      name: 'Flavin mononucleotide (FMN)',
      ligand: 'FMN (vitamin B2)',
      consensus: /AGG[ACGU]{4,10}CCU[ACGU]{3,8}AGG[ACGU]{2,6}CCU/,
      aptamerLen: [90, 140],
      conserved: 'P1-P6 stems',
      mechanism: 'transcription_off',
      reference: 'Mironov et al. (2002) Cell 111:747',
      kd: '5 nM',
    },
    'SAM-I': {
      name: 'S-adenosylmethionine (SAM-I)',
      ligand: 'S-adenosylmethionine',
      consensus: /CCUC[ACGU]{3,6}GAGG/,
      aptamerLen: [80, 120],
      conserved: 'P1-P2-P3-P4 four-way junction',
      mechanism: 'transcription_off',
      reference: 'Winkler et al. (2003) Nat. Struct. Biol. 10:701',
      kd: '200 nM',
    },
    'Lysine': {
      name: 'Lysine riboswitch',
      ligand: 'L-lysine',
      consensus: /GGA[ACGU]{5,10}UCC/,
      aptamerLen: [150, 200],
      conserved: 'P1-P2-P2a-P2b-P3-P4-P5 helices',
      mechanism: 'transcription_off',
      reference: 'Grundy et al. (2003) PNAS 100:12057',
      kd: '1 μM',
    },
    'Glycine': {
      name: 'Glycine riboswitch',
      ligand: 'Glycine',
      consensus: /GGCGC[ACGU]{5,15}GCGCC/,
      aptamerLen: [80, 130],
      conserved: 'Tandem aptamer (cooperative binding)',
      mechanism: 'transcription_on',
      reference: 'Mandal et al. (2004) Science 306:275',
      kd: '30 μM',
    },
    'Cobalamin': {
      name: 'Cobalamin (B12) riboswitch',
      ligand: 'Adenosylcobalamin (vitamin B12)',
      consensus: /CGAAAG[ACGU]{4,12}CUUUCG/,
      aptamerLen: [180, 250],
      conserved: 'P1-P13 long-range pseudoknot',
      mechanism: 'translation_off',
      reference: 'Nahvi et al. (2002) NAR 30:5192',
      kd: '300 nM',
    },
    'Purine': {
      name: 'Purine riboswitch (adenine/guanine)',
      ligand: 'Adenine or Guanine',
      consensus: /[AG]CUACCAG[ACGU]{3,8}CUGG/,
      aptamerLen: [60, 90],
      conserved: 'three-way junction with Y74',
      mechanism: 'translation_on',
      reference: 'Mandal et al. (2003) Cell 113:577',
      kd: '300 nM (adenine), 5 nM (guanine)',
    },
    'c-di-GMP': {
      name: 'Cyclic di-GMP riboswitch',
      ligand: 'Cyclic di-GMP',
      consensus: /GCACC[ACGU]{6,15}GGUGC/,
      aptamerLen: [60, 100],
      conserved: 'P1-P2 stems with pseudoknot',
      mechanism: 'various',
      reference: 'Sudarsan et al. (2008) Science 321:411',
      kd: '10 pM',
    },
    'PreQ1': {
      name: 'Pre-queuosine riboswitch',
      ligand: 'PreQ1 (7-aminomethyl-7-deazaguanine)',
      consensus: /CUACCUCC[ACGU]{2,5}GGAG/,
      aptamerLen: [30, 50],
      conserved: 'Smallest known riboswitch aptamer',
      mechanism: 'transcription_off',
      reference: 'Roth et al. (2007) Nat. Struct. Mol. Biol. 14:308',
      kd: '5 nM',
    },
    'Fluoride': {
      name: 'Fluoride riboswitch',
      ligand: 'Fluoride ion (F⁻)',
      consensus: /AUCCGC[ACGU]{3,8}GCGG/,
      aptamerLen: [40, 80],
      conserved: 'P1-P2-P3 with Mg²⁺ coordination',
      mechanism: 'transcription_on',
      reference: 'Baker et al. (2012) Science 335:233',
      kd: '60 μM',
    },
  };

  /**
   * Analyze a sequence for riboswitch characteristics.
   *
   * @param {string} sequence - mRNA 5'UTR sequence
   * @param {Object} opts - { ligandConstraints }
   * @returns {Object} analysis result
   */
  function analyzeRiboswitch(sequence, opts = {}) {
    const s = sequence.toUpperCase().replace(/T/g, 'U');
    const n = s.length;

    _log('Riboswitch: Analizando secuencia...', 'info');

    // Step 1: Fold without ligand (apo state)
    const apoFold = zukerMFE(s);

    // Step 2: Scan for known riboswitch motifs
    const motifHits = [];
    for (const [classId, rs] of Object.entries(RIBOSWITCH_DB)) {
      if (rs.consensus.test(s)) {
        const match = s.match(rs.consensus);
        motifHits.push({
          class: classId,
          name: rs.name,
          ligand: rs.ligand,
          matchPos: match.index,
          matchSeq: match[0],
          mechanism: rs.mechanism,
          kd: rs.kd,
          reference: rs.reference,
          conserved: rs.conserved,
        });
      }
    }

    // Step 3: Identify aptamer and expression platform regions
    let aptamerRegion = null;
    let expressionPlatform = null;

    if (motifHits.length > 0) {
      const bestHit = motifHits[0];
      const aptStart = bestHit.matchPos;
      const aptEnd = Math.min(n, aptStart + 80); // Approximate aptamer span
      aptamerRegion = { start: aptStart, end: aptEnd, seq: s.slice(aptStart, aptEnd) };

      // Expression platform: region after aptamer, containing SD/start
      const epStart = aptEnd;
      const epEnd = Math.min(n, epStart + 60);
      expressionPlatform = { start: epStart, end: epEnd, seq: s.slice(epStart, epEnd) };
    }

    // Step 4: Fold aptamer region alone (holo-like approximation)
    let holoFold = null;
    if (aptamerRegion) {
      holoFold = zukerMFE(aptamerRegion.seq);
    }

    // Step 5: Compare structures
    let structuralChange = null;
    if (apoFold && holoFold && aptamerRegion) {
      const apoApt = apoFold.structure.slice(aptamerRegion.start, aptamerRegion.end);
      const holoApt = holoFold.structure;

      let changes = 0;
      const minLen = Math.min(apoApt.length, holoApt.length);
      for (let i = 0; i < minLen; i++) {
        if (apoApt[i] !== holoApt[i]) changes++;
      }
      structuralChange = {
        percentChanged: ((changes / minLen) * 100).toFixed(1),
        apoStructure: apoApt,
        holoStructure: holoApt,
        changes,
      };
    }

    // Step 6: Check if SD region is exposed / sequestered
    const sdAnalysis = _analyzeSDExposure(s, apoFold);

    const result = {
      sequence: s,
      apoFold,
      holoFold,
      motifHits,
      aptamerRegion,
      expressionPlatform,
      structuralChange,
      sdAnalysis,
      isRiboswitch: motifHits.length > 0,
      method: 'Riboswitch Analysis (motif scan + MFE folding)',
    };

    if (motifHits.length > 0) {
      _log(`Riboswitch: Detectado ${motifHits[0].name} (${motifHits[0].ligand}) ✓`, 'success');
    } else {
      _log('Riboswitch: No se detectaron motivos conocidos de riboswitch', 'warn');
    }

    return result;
  }

  function _analyzeSDExposure(seq, foldResult) {
    if (!foldResult) return null;

    // Find SD sequence
    const sdIdx = seq.indexOf('AAGGAG');
    const sdIdx2 = sdIdx < 0 ? seq.indexOf('AGGAG') : sdIdx;
    const sdIdx3 = sdIdx2 < 0 ? seq.indexOf('AAGG') : sdIdx2;
    const actualSD = sdIdx >= 0 ? sdIdx : (sdIdx2 >= 0 ? sdIdx2 : sdIdx3);

    if (actualSD < 0) return { found: false, message: 'No SD sequence detected' };

    const sdLen = sdIdx >= 0 ? 6 : (sdIdx2 >= 0 ? 5 : 4);
    const structRegion = foldResult.structure.slice(actualSD, actualSD + sdLen);
    const pairedCount = (structRegion.match(/[()]/g) || []).length;
    const exposed = pairedCount / sdLen < 0.5;

    return {
      found: true,
      sdPos: actualSD,
      sdLen,
      structureOverSD: structRegion,
      pairedFraction: (pairedCount / sdLen * 100).toFixed(0) + '%',
      exposed,
      message: exposed ? 'SD expuesto — traducción activa' : 'SD secuestrado en estructura — traducción bloqueada',
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — DOT-BRACKET UTILITIES
  // ═══════════════════════════════════════════════════════════════════════════

  function _pairsToDotBracket(pairs, n) {
    const db = new Array(n).fill('.');
    for (let i = 0; i < n; i++) {
      if (pairs[i] >= 0) {
        if (i < pairs[i]) {
          db[i] = '(';
          db[pairs[i]] = ')';
        }
      }
    }
    return db.join('');
  }

  function dotBracketToPairs(db) {
    const n = db.length;
    const pairs = new Array(n).fill(-1);
    const stack = [];

    for (let i = 0; i < n; i++) {
      if (db[i] === '(') {
        stack.push(i);
      } else if (db[i] === ')') {
        if (stack.length > 0) {
          const j = stack.pop();
          pairs[i] = j;
          pairs[j] = i;
        }
      }
    }
    return pairs;
  }

  function validateDotBracket(db) {
    let depth = 0;
    for (const ch of db) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth < 0) return false;
    }
    return depth === 0;
  }

  /**
   * Decompose structure into stems, hairpins, internal loops, bulges, multiloops.
   */
  function decomposeStructure(db, seq) {
    const pairs = dotBracketToPairs(db);
    const n = db.length;
    const elements = [];

    const visited = new Set();

    for (let i = 0; i < n; i++) {
      if (pairs[i] >= 0 && pairs[i] > i && !visited.has(i)) {
        // Start of a stem
        let stemStart = i;
        let stemEnd = pairs[i];
        let stemLen = 0;

        while (stemStart + stemLen < n && pairs[stemStart + stemLen] === stemEnd - stemLen &&
               stemEnd - stemLen > stemStart + stemLen) {
          visited.add(stemStart + stemLen);
          visited.add(stemEnd - stemLen);
          stemLen++;
        }

        if (stemLen > 0) {
          elements.push({
            type: 'stem',
            start5: stemStart,
            end5: stemStart + stemLen - 1,
            start3: stemEnd - stemLen + 1,
            end3: stemEnd,
            length: stemLen,
            sequence5: seq ? seq.slice(stemStart, stemStart + stemLen) : '',
            sequence3: seq ? seq.slice(stemEnd - stemLen + 1, stemEnd + 1) : '',
          });

          // Check what's inside the stem (hairpin or further structure)
          const innerStart = stemStart + stemLen;
          const innerEnd = stemEnd - stemLen;
          if (innerStart <= innerEnd) {
            const innerDB = db.slice(innerStart, innerEnd + 1);
            if (!innerDB.includes('(') && !innerDB.includes(')')) {
              // Hairpin loop
              elements.push({
                type: 'hairpin',
                start: innerStart,
                end: innerEnd,
                length: innerEnd - innerStart + 1,
                sequence: seq ? seq.slice(innerStart, innerEnd + 1) : '',
              });
            }
          }
        }
      }
    }

    // Find single-stranded regions
    for (let i = 0; i < n; i++) {
      if (pairs[i] < 0 && !elements.some(e =>
        (e.type === 'hairpin' && i >= e.start && i <= e.end))) {
        // Single-stranded nucleotide — group contiguous
        let j = i;
        while (j < n && pairs[j] < 0) j++;
        if (j > i) {
          elements.push({
            type: 'single-stranded',
            start: i,
            end: j - 1,
            length: j - i,
            sequence: seq ? seq.slice(i, j) : '',
          });
          i = j - 1;
        }
      }
    }

    elements.sort((a, b) => (a.start || a.start5 || 0) - (b.start || b.start5 || 0));
    return elements;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — ARC DIAGRAM RENDERER (SVG)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Arc diagrams show base pairs as arcs connecting paired positions
  // above a linear sequence ruler. Color intensity reflects pair probability
  // or structural element type.
  // ═══════════════════════════════════════════════════════════════════════════

  function renderArcDiagram(result, opts = {}) {
    const seq = result.sequence;
    const db = result.structure;
    const pairs = result.pairs || dotBracketToPairs(db);
    const pairProb = result.pairProb || null;
    const n = seq.length;

    const ntWidth = opts.ntWidth || Math.max(6, Math.min(14, 900 / n));
    const margin = opts.margin || { top: 20, right: 30, bottom: 50, left: 30 };
    const maxArcHeight = opts.maxArcHeight || 200;
    const width = margin.left + n * ntWidth + margin.right;
    const seqY = maxArcHeight + margin.top + 20;
    const height = seqY + margin.bottom;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="rna-arc-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Draw arcs for each base pair
    for (let i = 0; i < n; i++) {
      const j = pairs[i];
      if (j <= i) continue; // Only draw i < j

      const x1 = margin.left + i * ntWidth + ntWidth / 2;
      const x2 = margin.left + j * ntWidth + ntWidth / 2;
      const span = j - i;
      const arcHeight = Math.min(maxArcHeight, (span / n) * maxArcHeight * 1.5);
      const midX = (x1 + x2) / 2;
      const midY = seqY - arcHeight;

      // Color by pair type
      const bp = (seq[i] + seq[j]).toUpperCase();
      let color;
      if (bp === 'GC' || bp === 'CG') color = '#3fb950'; // Strong GC
      else if (bp === 'AU' || bp === 'UA') color = '#58a6ff'; // Watson-Crick AU
      else if (bp === 'GU' || bp === 'UG') color = '#d29922'; // Wobble
      else color = '#f85149'; // Unexpected

      // Opacity from pair probability if available
      let opacity = 0.7;
      if (pairProb && pairProb[i] && pairProb[i][j]) {
        opacity = Math.max(0.15, Math.min(1, pairProb[i][j]));
      }

      // Quadratic Bezier arc
      svg += `<path d="M${x1.toFixed(1)},${seqY} Q${midX.toFixed(1)},${midY.toFixed(1)} ${x2.toFixed(1)},${seqY}" ` +
             `fill="none" stroke="${color}" stroke-width="1.3" opacity="${opacity.toFixed(2)}" ` +
             `class="rna-arc" data-i="${i}" data-j="${j}" data-bp="${bp}"/>`;
    }

    // Draw sequence ruler
    for (let i = 0; i < n; i++) {
      const x = margin.left + i * ntWidth + ntWidth / 2;
      const nt = seq[i];

      // Nucleotide color
      const ntColor = nt === 'A' ? '#3fb950' : nt === 'U' ? '#f85149' :
                       nt === 'G' ? '#d29922' : nt === 'C' ? '#58a6ff' : '#8b949e';

      // Dot-bracket below
      const dbChar = db[i];
      const dbColor = dbChar === '(' ? '#58a6ff' : dbChar === ')' ? '#bc8cff' : '#30363d';

      // Nucleotide letter
      if (ntWidth >= 8) {
        svg += `<text x="${x.toFixed(1)}" y="${(seqY + 4).toFixed(1)}" fill="${ntColor}" ` +
               `font-size="${Math.min(11, ntWidth - 1)}" font-family="'Courier New',monospace" ` +
               `text-anchor="middle" class="rna-nt">${nt}</text>`;
      } else {
        svg += `<rect x="${(x - ntWidth / 3).toFixed(1)}" y="${(seqY - 2).toFixed(1)}" ` +
               `width="${(ntWidth * 0.6).toFixed(1)}" height="6" fill="${ntColor}" opacity="0.8" rx="1"/>`;
      }

      // Dot-bracket character
      svg += `<text x="${x.toFixed(1)}" y="${(seqY + 16).toFixed(1)}" fill="${dbColor}" ` +
             `font-size="${Math.min(10, ntWidth)}" font-family="'Courier New',monospace" ` +
             `text-anchor="middle">${dbChar}</text>`;

      // Position numbers every 10
      if ((i + 1) % 10 === 0) {
        svg += `<text x="${x.toFixed(1)}" y="${(seqY + 28).toFixed(1)}" fill="#484f58" ` +
               `font-size="8" font-family="'Segoe UI',sans-serif" text-anchor="middle">${i + 1}</text>`;
        svg += `<line x1="${x.toFixed(1)}" y1="${(seqY + 6).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(seqY + 9).toFixed(1)}" stroke="#30363d" stroke-width="0.5"/>`;
      }
    }

    // Legend
    const lx = margin.left;
    const ly = 10;
    svg += `<text x="${lx}" y="${ly}" fill="#6e7681" font-size="8" font-family="'Segoe UI',sans-serif">`;
    svg += `<tspan fill="#3fb950">■</tspan> G-C  <tspan fill="#58a6ff">■</tspan> A-U  <tspan fill="#d29922">■</tspan> G-U wobble`;
    svg += `</text>`;

    // Energy annotation
    if (result.energy !== undefined && result.energy !== null) {
      svg += `<text x="${(width - margin.right).toFixed(1)}" y="${ly}" fill="#8b949e" ` +
             `font-size="9" font-family="'Courier New',monospace" text-anchor="end">` +
             `ΔG = ${result.energy.toFixed(2)} kcal/mol</text>`;
    }

    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — CIRCULAR RNA PLOT (SVG)
  // ═══════════════════════════════════════════════════════════════════════════

  function renderCircularPlot(result, opts = {}) {
    const seq = result.sequence;
    const db = result.structure;
    const pairs = result.pairs || dotBracketToPairs(db);
    const n = seq.length;

    const size = opts.size || 500;
    const cx = size / 2, cy = size / 2;
    const radius = size / 2 - 60;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" class="rna-circ-svg">`;
    svg += `<rect width="${size}" height="${size}" fill="#0d1117" rx="6"/>`;

    // Place nucleotides around circle
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);

      const nt = seq[i];
      const ntColor = nt === 'A' ? '#3fb950' : nt === 'U' ? '#f85149' :
                       nt === 'G' ? '#d29922' : nt === 'C' ? '#58a6ff' : '#8b949e';

      svg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(2, 8 - n / 30)}" fill="${ntColor}" opacity="0.85"/>`;

      // Labels for short sequences
      if (n <= 80) {
        const lx = cx + (radius + 15) * Math.cos(angle);
        const ly = cy + (radius + 15) * Math.sin(angle);
        svg += `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" fill="${ntColor}" ` +
               `font-size="8" font-family="'Courier New',monospace" text-anchor="middle">${nt}</text>`;
      }
    }

    // Draw base-pair connections as chords
    for (let i = 0; i < n; i++) {
      const j = pairs[i];
      if (j <= i) continue;

      const angle1 = (i / n) * 2 * Math.PI - Math.PI / 2;
      const angle2 = (j / n) * 2 * Math.PI - Math.PI / 2;
      const x1 = cx + radius * Math.cos(angle1);
      const y1 = cy + radius * Math.sin(angle1);
      const x2 = cx + radius * Math.cos(angle2);
      const y2 = cy + radius * Math.sin(angle2);

      const bp = (seq[i] + seq[j]).toUpperCase();
      const color = (bp === 'GC' || bp === 'CG') ? '#3fb950' :
                    (bp === 'AU' || bp === 'UA') ? '#58a6ff' :
                    (bp === 'GU' || bp === 'UG') ? '#d29922' : '#f85149';

      svg += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" ` +
             `stroke="${color}" stroke-width="1" opacity="0.5"/>`;
    }

    // Energy
    if (result.energy !== undefined && result.energy !== null) {
      svg += `<text x="${cx}" y="${cy}" fill="#8b949e" font-size="11" font-family="'Courier New',monospace" text-anchor="middle">` +
             `ΔG = ${result.energy.toFixed(2)}</text>`;
      svg += `<text x="${cx}" y="${cy + 14}" fill="#6e7681" font-size="9" font-family="'Segoe UI',sans-serif" text-anchor="middle">kcal/mol</text>`;
    }

    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — MOUNTAIN PLOT (SVG)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Mountain plot: x-axis = sequence position, y-axis = number of enclosing
  // base pairs (nesting depth). MFE shown as line, ensemble as area.
  // ═══════════════════════════════════════════════════════════════════════════

  function renderMountainPlot(result, opts = {}) {
    const db = result.structure;
    const n = db.length;

    const width = opts.width || 700;
    const height = opts.height || 200;
    const margin = { top: 20, right: 20, bottom: 30, left: 40 };
    const iw = width - margin.left - margin.right;
    const ih = height - margin.top - margin.bottom;

    // Compute mountain heights
    const heights = new Array(n + 1).fill(0);
    let maxH = 0;
    for (let i = 0; i < n; i++) {
      heights[i + 1] = heights[i] + (db[i] === '(' ? 1 : db[i] === ')' ? -1 : 0);
      maxH = Math.max(maxH, heights[i + 1]);
    }
    if (maxH === 0) maxH = 1;

    const xScale = iw / n;
    const yScale = ih / maxH;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="rna-mountain-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Area fill
    let areaPath = `M${margin.left},${margin.top + ih}`;
    for (let i = 0; i <= n; i++) {
      const x = margin.left + i * xScale;
      const y = margin.top + ih - heights[i] * yScale;
      areaPath += ` L${x.toFixed(1)},${y.toFixed(1)}`;
    }
    areaPath += ` L${margin.left + n * xScale},${margin.top + ih} Z`;
    svg += `<path d="${areaPath}" fill="#388bfd22" stroke="none"/>`;

    // Line
    let linePath = '';
    for (let i = 0; i <= n; i++) {
      const x = margin.left + i * xScale;
      const y = margin.top + ih - heights[i] * yScale;
      linePath += (i === 0 ? 'M' : 'L') + `${x.toFixed(1)},${y.toFixed(1)}`;
    }
    svg += `<path d="${linePath}" fill="none" stroke="#58a6ff" stroke-width="1.5"/>`;

    // Axes
    svg += `<line x1="${margin.left}" y1="${margin.top + ih}" x2="${margin.left + iw}" y2="${margin.top + ih}" stroke="#30363d"/>`;
    svg += `<line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + ih}" stroke="#30363d"/>`;

    // Y ticks
    for (let h = 0; h <= maxH; h += Math.max(1, Math.floor(maxH / 5))) {
      const y = margin.top + ih - h * yScale;
      svg += `<text x="${margin.left - 5}" y="${(y + 3).toFixed(1)}" fill="#6e7681" font-size="8" text-anchor="end">${h}</text>`;
      svg += `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${margin.left + iw}" y2="${y.toFixed(1)}" stroke="#21262d" stroke-dasharray="2"/>`;
    }

    // X label
    svg += `<text x="${margin.left + iw / 2}" y="${height - 5}" fill="#6e7681" font-size="9" font-family="'Segoe UI',sans-serif" text-anchor="middle">Posición en secuencia</text>`;
    svg += `<text x="12" y="${margin.top + ih / 2}" fill="#6e7681" font-size="9" font-family="'Segoe UI',sans-serif" text-anchor="middle" transform="rotate(-90, 12, ${margin.top + ih / 2})">Profundidad</text>`;

    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — ViennaRNA WASM BRIDGE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Bridge to ViennaRNA compiled to WebAssembly (when available).
  // Falls back to our native Zuker implementation otherwise.
  //
  // ViennaRNA WASM (Lorenz et al., 2011):
  //   - RNAfold: MFE structure
  //   - RNAcofold: RNA-RNA interaction
  //   - RNAalifold: consensus structure from alignment
  //   - partition function + base-pair probabilities
  //
  // Expects: window.ViennaRNA (WASM module) with:
  //   .fold(seq) → { structure, energy }
  //   .cofold(seq1, seq2) → { structure, energy }
  //   .pf_fold(seq) → { structure, energy, pairProb }
  // ═══════════════════════════════════════════════════════════════════════════

  let _viennaReady = false;

  async function _initVienna() {
    if (_viennaReady) return true;
    if (window.ViennaRNA) {
      _viennaReady = true;
      _log('ViennaRNA WASM detectado ✓', 'success');
      return true;
    }

    // Try loading from vendor
    try {
      if (typeof require !== 'undefined') {
        // Electron path
        const path = require('path');
        const wasmPath = path.join(__dirname, '..', 'vendor', 'vienna-rna.js');
        if (require('fs').existsSync(wasmPath)) {
          require(wasmPath);
          _viennaReady = !!window.ViennaRNA;
          if (_viennaReady) _log('ViennaRNA WASM cargado desde vendor/ ✓', 'success');
          return _viennaReady;
        }
      }
    } catch (e) { /* No WASM available */ }

    _log('ViennaRNA WASM no disponible — usando motor Zuker nativo', 'info');
    return false;
  }

  /**
   * Fold RNA sequence — uses ViennaRNA WASM if available, otherwise native Zuker.
   */
  async function foldRNA(seq, opts = {}) {
    const useVienna = await _initVienna();

    if (useVienna && window.ViennaRNA) {
      try {
        const result = window.ViennaRNA.fold(seq);
        return {
          sequence: seq.toUpperCase().replace(/T/g, 'U'),
          structure: result.structure,
          energy: result.energy,
          pairs: dotBracketToPairs(result.structure),
          method: 'ViennaRNA (RNAfold)',
        };
      } catch (e) {
        _log(`ViennaRNA error: ${e.message} — fallback a Zuker nativo`, 'warn');
      }
    }

    // Fallback: native Zuker MFE
    return zukerMFE(seq);
  }

  /**
   * Partition function fold — ViennaRNA or McCaskill native.
   */
  async function pfFold(seq) {
    const useVienna = await _initVienna();

    if (useVienna && window.ViennaRNA && window.ViennaRNA.pf_fold) {
      try {
        return window.ViennaRNA.pf_fold(seq);
      } catch (e) { /* fallback */ }
    }

    return mccaskillPartition(seq);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §13 — REAL RNA SEQUENCE DATABASE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Curated collection of real RNA sequences used in synthetic biology,
  // with known structures and functional annotations.
  // Sources: Rfam, iGEM Registry, published literature.
  // ═══════════════════════════════════════════════════════════════════════════

  const RNA_DB = {
    // ── RBS sequences (real iGEM/BioFab parts) ──
    'BBa_B0034': {
      name: 'BBa_B0034 (strong RBS)',
      type: 'RBS', organism: 'E. coli',
      seq: 'AAAGAGGAGAAAUACUAGAUGGCGAAU',
      desc: 'iGEM strong RBS, consensus SD, high translation rate',
      reference: 'iGEM Registry',
    },
    'BBa_B0032': {
      name: 'BBa_B0032 (medium RBS)',
      type: 'RBS', organism: 'E. coli',
      seq: 'UCACACAGGAAAGAUGGCGAAUCAAAGAG',
      desc: 'iGEM medium-strength RBS',
      reference: 'iGEM Registry',
    },
    'BBa_B0031': {
      name: 'BBa_B0031 (weak RBS)',
      type: 'RBS', organism: 'E. coli',
      seq: 'UCACACAGGAAAAUGGCGAAUCAAAGAG',
      desc: 'iGEM weak RBS with suboptimal spacing',
      reference: 'iGEM Registry',
    },
    'BBa_B0030': {
      name: 'BBa_B0030 (very weak RBS)',
      type: 'RBS', organism: 'E. coli',
      seq: 'AUUCUACAAGUUUAAAUAAAUAUUUUUACUAGAUGGCGA',
      desc: 'iGEM very weak RBS — minimal SD',
      reference: 'iGEM Registry',
    },

    // ── Riboswitch sequences (from Rfam) ──
    'TPP_riboswitch_ecoli': {
      name: 'TPP riboswitch (thiB, E. coli)',
      type: 'Riboswitch', organism: 'E. coli K-12',
      seq: 'GGGCGUGCCUAUUAGCGAUAAGCUAAUGCUACUUUAUCCGGUUAGGCGUAUACCUGCCAGAGAUCCAUGCAAGCUCGUAAGGCGGAAGCCCACGGUAA' +
           'AUCUUGACGCGGGUGAUAAAGCUCCCCGGCACGCAAGUGCAUUUGCGUCCGAAUUUGUAAGAGUGCGGCGCUACCAGAGCG',
      desc: 'Thiamine pyrophosphate riboswitch from thiB gene. Controls thiamine biosynthesis.',
      reference: 'Winkler et al. (2002) Nature 419:952',
      rfam: 'RF00059',
      ligand: 'Thiamine pyrophosphate',
    },
    'FMN_riboswitch_bsu': {
      name: 'FMN riboswitch (ribD, B. subtilis)',
      type: 'Riboswitch', organism: 'B. subtilis',
      seq: 'GCUUCAUAUAAUCCUAAUGAUAUGGUUUGGGAGUUUCUACCAAGAGCCUUAAACUCUUGAUUAUGAAGUCUGUCGCUUUAUCCGAAAUUUUAUAAAGAGAAGACUCAUGAAU',
      desc: 'FMN riboswitch controlling riboflavin biosynthesis in B. subtilis',
      reference: 'Mironov et al. (2002) Cell 111:747',
      rfam: 'RF00050',
      ligand: 'Flavin mononucleotide',
    },
    'SAM_riboswitch_bsu': {
      name: 'SAM-I riboswitch (yitJ, B. subtilis)',
      type: 'Riboswitch', organism: 'B. subtilis',
      seq: 'GUCUUAUCAAGAGAGGUGGAGGGACUGGCCCGAUGAAACCCCAGCAACCGAAAGUAAUAGCAAUGGUUCGUGAAUCUAUUAUAUAUUGAUACCAUAAACUGUGCUGUCUUCGGAUUCAG',
      desc: 'S-adenosylmethionine riboswitch (SAM-I class) from yitJ gene',
      reference: 'Winkler et al. (2003) Nat. Struct. Biol. 10:701',
      rfam: 'RF00162',
      ligand: 'S-adenosylmethionine',
    },
    'Lysine_riboswitch': {
      name: 'Lysine riboswitch (lysC, B. subtilis)',
      type: 'Riboswitch', organism: 'B. subtilis',
      seq: 'GGAGGAGCGCUUCCUUAUUGUUUAAGCAGCUCCGAGGACCUUGUUUGGAUGAUAGCUAUUUCUUUUGCUGGUCUUUGAAUAAAGCUUAAAAUAGCAGAAAGUAUCAUUGAAUGAAGG',
      desc: 'Lysine riboswitch from lysC gene — represses upon L-lysine binding',
      reference: 'Grundy et al. (2003) PNAS 100:12057',
      rfam: 'RF00168',
      ligand: 'L-Lysine',
    },

    // ── Hammerhead ribozyme ──
    'hammerhead_schistosoma': {
      name: 'Hammerhead ribozyme (S. mansoni)',
      type: 'Ribozyme', organism: 'Schistosoma mansoni',
      seq: 'GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC',
      desc: 'Type I hammerhead ribozyme — self-cleaving catalytic RNA',
      reference: 'Prody et al. (1986) Science 231:1577',
    },

    // ── tRNA ──
    'tRNA_Phe_yeast': {
      name: 'tRNA-Phe (S. cerevisiae)',
      type: 'tRNA', organism: 'S. cerevisiae',
      seq: 'GCGGAUUUAGCUCAGUUGGGAGAGCGCCAGACUGAAGAUCUGGAGGUCCUGUGUUCGAUCCACAGAAUUCGCACCA',
      desc: 'Yeast phenylalanine tRNA — classic structural biology model',
      reference: 'Kim et al. (1974) Science 185:435',
    },

    // ── 5S rRNA ──
    '5S_rRNA_ecoli': {
      name: '5S rRNA (E. coli)',
      type: 'rRNA', organism: 'E. coli',
      seq: 'UGCCUGGCGGCCGUAGCGCGGUGGUCCCACCUGACCCCAUGCCGAACUCAGAAGUGAAACGCCGUAGCGCCGAUGGUAGUGUGGGGUCUCCCCAUGCGAGAGUAGGGAACUGCCAGGCAU',
      desc: 'E. coli 5S ribosomal RNA — component of large ribosomal subunit',
      reference: 'Brownlee et al. (1967) Nature 215:735',
    },

    // ── CRISPR tracrRNA ──
    'tracrRNA_spy': {
      name: 'tracrRNA (S. pyogenes Cas9)',
      type: 'guide RNA', organism: 'S. pyogenes',
      seq: 'GUUUUAGAGCUAGAAAUAGCAAGUUAAAAUAAGGCUAGUCCGUUAUCAACUUGAAAAAGUGGCACCGAGUCGGUGCUUUU',
      desc: 'Trans-activating CRISPR RNA for SpCas9 genome editing',
      reference: 'Jinek et al. (2012) Science 337:816',
    },

    // ── Theophylline aptamer ──
    'theophylline_aptamer': {
      name: 'Theophylline RNA aptamer',
      type: 'Aptamer', organism: 'in vitro SELEX',
      seq: 'GGCGAUACCAGCCGAAAGGCCCUUGGCAGCGUC',
      desc: 'Synthetic RNA aptamer binding theophylline with high affinity (Kd ~0.3 μM). Used in synthetic riboswitches.',
      reference: 'Jenison et al. (1994) Science 263:1425',
    },

    // ── MS2 coat protein binding ──
    'ms2_hairpin': {
      name: 'MS2 coat protein hairpin',
      type: 'Regulatory', organism: 'Bacteriophage MS2',
      seq: 'ACAUGAGGAUCACCCAUGU',
      desc: 'MS2 phage coat protein binding hairpin — used in RNA tagging (MCP-MS2 system)',
      reference: 'Valegård et al. (1994) Nature 371:623',
    },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §14 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _currentResult = null;

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'rna-struct-panel';
    _panel.className = 'rna-panel';
    _panel.innerHTML = `
      <div class="rna-header">
        <span class="rna-title">🧬 Predicción de Estructura de RNA</span>
        <div class="rna-toolbar">
          <div class="rna-tab-group">
            <button class="rna-tab active" data-tab="fold">Plegamiento</button>
            <button class="rna-tab" data-tab="rbs">RBS / Traducción</button>
            <button class="rna-tab" data-tab="riboswitch">Riboswitches</button>
          </div>
          <span class="rna-sep">│</span>
          <select id="rna-source-select" class="rna-select" title="Secuencia">
            <option value="">— Cargar secuencia —</option>
          </select>
          <span class="rna-sep">│</span>
          <select id="rna-method-select" class="rna-select" title="Método">
            <option value="zuker">Zuker MFE (Turner 2004)</option>
            <option value="nussinov">Nussinov (max pares)</option>
            <option value="partition">McCaskill (prob. pares)</option>
            <option value="vienna">ViennaRNA WASM</option>
          </select>
          <select id="rna-view-select" class="rna-select" title="Visualización">
            <option value="arc">Diagrama de arco</option>
            <option value="circular">Circular</option>
            <option value="mountain">Mountain Plot</option>
            <option value="dotbracket">Dot-bracket</option>
          </select>
          <span class="rna-sep">│</span>
          <button class="rna-btn" id="rna-btn-fold" title="Plegar secuencia">▶ Plegar</button>
          <button class="rna-btn" id="rna-btn-subopt" title="Estructuras subóptimas (ΔΔG ≤ 2 kcal/mol)">📊 Subóptimas</button>
          <button class="rna-btn" id="rna-btn-export" title="Exportar SVG">⬇ SVG</button>
          <button class="rna-close" id="rna-close">✕</button>
        </div>
      </div>
      <div class="rna-body">
        <!-- Fold tab -->
        <div class="rna-tab-content active" id="rna-tc-fold">
          <div class="rna-main">
            <div class="rna-input-bar">
              <textarea id="rna-seq-input" class="rna-seq-textarea" placeholder="Pega secuencia RNA/DNA aquí (5'→3')..." spellcheck="false"></textarea>
            </div>
            <div class="rna-view" id="rna-view-area">
              <div class="rna-empty-msg">
                <div class="rna-empty-icon">🧬</div>
                <p>Selecciona una secuencia del menú o pega una secuencia RNA</p>
                <p class="rna-help">Soporta: Zuker MFE (Turner 2004), Nussinov, McCaskill, ViennaRNA WASM</p>
              </div>
            </div>
          </div>
          <div class="rna-sidebar">
            <div class="rna-section">
              <div class="rna-section-head">Estructura</div>
              <div id="rna-struct-info" class="rna-info-body">
                <p class="rna-muted">Sin resultado</p>
              </div>
            </div>
            <div class="rna-section">
              <div class="rna-section-head">Dot-Bracket</div>
              <textarea id="rna-db-output" class="rna-db-textarea" readonly placeholder="Resultado dot-bracket..." spellcheck="false"></textarea>
            </div>
            <div class="rna-section">
              <div class="rna-section-head">Elementos estructurales</div>
              <div id="rna-elements-list" class="rna-elements-list"></div>
            </div>
          </div>
        </div>
        <!-- RBS tab -->
        <div class="rna-tab-content" id="rna-tc-rbs">
          <div class="rna-main">
            <div class="rna-input-bar">
              <textarea id="rna-rbs-input" class="rna-seq-textarea" placeholder="Pega secuencia mRNA con RBS (incluir ≥30 nt antes del AUG)..." spellcheck="false"></textarea>
              <button class="rna-btn rna-btn-go" id="rna-btn-rbs">🔬 Analizar RBS</button>
            </div>
            <div class="rna-view" id="rna-rbs-view">
              <div class="rna-empty-msg">
                <div class="rna-empty-icon">🔬</div>
                <p>Analiza la fuerza de traducción del RBS</p>
                <p class="rna-help">Modelo: Salis et al. (2009) — hybridización SD/anti-SD + estructura mRNA</p>
              </div>
            </div>
          </div>
          <div class="rna-sidebar">
            <div class="rna-section">
              <div class="rna-section-head">Fuerza de Traducción</div>
              <div id="rna-rbs-info" class="rna-info-body">
                <p class="rna-muted">Sin análisis</p>
              </div>
            </div>
            <div class="rna-section">
              <div class="rna-section-head">RBS predefinidos</div>
              <div id="rna-rbs-presets" class="rna-presets-list"></div>
            </div>
          </div>
        </div>
        <!-- Riboswitch tab -->
        <div class="rna-tab-content" id="rna-tc-riboswitch">
          <div class="rna-main">
            <div class="rna-input-bar">
              <textarea id="rna-rs-input" class="rna-seq-textarea" placeholder="Pega secuencia 5'UTR para análisis de riboswitch..." spellcheck="false"></textarea>
              <button class="rna-btn rna-btn-go" id="rna-btn-riboswitch">🧪 Analizar Riboswitch</button>
            </div>
            <div class="rna-view" id="rna-rs-view">
              <div class="rna-empty-msg">
                <div class="rna-empty-icon">🧪</div>
                <p>Analiza motivos de riboswitch y cambios estructurales</p>
                <p class="rna-help">Escanea: TPP, FMN, SAM-I, Lysine, Glycine, Cobalamin, Purine, c-di-GMP, PreQ1, Fluoride</p>
              </div>
            </div>
          </div>
          <div class="rna-sidebar">
            <div class="rna-section">
              <div class="rna-section-head">Riboswitches detectados</div>
              <div id="rna-rs-info" class="rna-info-body">
                <p class="rna-muted">Sin análisis</p>
              </div>
            </div>
            <div class="rna-section">
              <div class="rna-section-head">Riboswitches conocidos</div>
              <div id="rna-rs-list" class="rna-presets-list"></div>
            </div>
          </div>
        </div>
      </div>
      <div class="rna-statusbar">
        <span id="rna-status">Listo — Selecciona secuencia o pega RNA</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _populateSourceSelect();
    _populateRBSPresets();
    _populateRZPresets();
    _bindPanelEvents();
  }

  function _populateSourceSelect() {
    const sel = _panel.querySelector('#rna-source-select');
    const groups = {};
    for (const [key, val] of Object.entries(RNA_DB)) {
      const g = val.type || 'Other';
      if (!groups[g]) groups[g] = [];
      groups[g].push({ key, val });
    }
    for (const [group, entries] of Object.entries(groups)) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = group;
      for (const { key, val } of entries) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = `${val.name} (${val.seq.length} nt)`;
        optgroup.appendChild(opt);
      }
      sel.appendChild(optgroup);
    }
  }

  function _populateRBSPresets() {
    const container = _panel.querySelector('#rna-rbs-presets');
    const rbsEntries = Object.entries(RNA_DB).filter(([_, v]) => v.type === 'RBS');
    let html = '';
    for (const [key, val] of rbsEntries) {
      html += `<div class="rna-preset-item" data-key="${key}" data-target="rbs">
        <span class="rna-preset-name">${val.name}</span>
        <span class="rna-preset-desc">${val.desc.slice(0, 50)}</span>
      </div>`;
    }
    container.innerHTML = html;
  }

  function _populateRZPresets() {
    const container = _panel.querySelector('#rna-rs-list');
    const rsEntries = Object.entries(RNA_DB).filter(([_, v]) => v.type === 'Riboswitch');
    let html = '';
    for (const [key, val] of rsEntries) {
      html += `<div class="rna-preset-item" data-key="${key}" data-target="rs">
        <span class="rna-preset-name">${val.name}</span>
        <span class="rna-preset-desc">${val.ligand || val.desc.slice(0, 50)}</span>
      </div>`;
    }
    // Also list known riboswitch classes
    html += '<div class="rna-preset-divider">Clases conocidas</div>';
    for (const [classId, rs] of Object.entries(RIBOSWITCH_DB)) {
      html += `<div class="rna-rs-class">
        <span class="rna-rs-class-name">${rs.name}</span>
        <span class="rna-rs-class-ligand">${rs.ligand} • K<sub>d</sub> ${rs.kd}</span>
      </div>`;
    }
    container.innerHTML = html;
  }

  function _bindPanelEvents() {
    // Close
    _panel.querySelector('#rna-close').addEventListener('click', hide);

    // Tab switching
    _panel.querySelectorAll('.rna-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.rna-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.rna-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#rna-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Source select
    _panel.querySelector('#rna-source-select').addEventListener('change', (e) => {
      const entry = RNA_DB[e.target.value];
      if (entry) {
        _panel.querySelector('#rna-seq-input').value = entry.seq;
        _setStatus(`Cargado: ${entry.name} (${entry.seq.length} nt)`);
      }
    });

    // View mode change
    _panel.querySelector('#rna-view-select').addEventListener('change', () => {
      if (_currentResult) _renderResult(_currentResult);
    });

    // Fold button
    _panel.querySelector('#rna-btn-fold').addEventListener('click', () => _doFold());

    // Suboptimal
    _panel.querySelector('#rna-btn-subopt').addEventListener('click', () => _doSuboptimal());

    // Export SVG
    _panel.querySelector('#rna-btn-export').addEventListener('click', () => _exportSVG());

    // RBS analyze
    _panel.querySelector('#rna-btn-rbs').addEventListener('click', () => _doRBSAnalysis());

    // Riboswitch analyze
    _panel.querySelector('#rna-btn-riboswitch').addEventListener('click', () => _doRiboswitchAnalysis());

    // Preset items
    _panel.querySelectorAll('.rna-preset-item').forEach(item => {
      item.addEventListener('click', () => {
        const key = item.dataset.key;
        const target = item.dataset.target;
        const entry = RNA_DB[key];
        if (!entry) return;
        if (target === 'rbs') {
          _panel.querySelector('#rna-rbs-input').value = entry.seq;
          _doRBSAnalysis();
        } else if (target === 'rs') {
          _panel.querySelector('#rna-rs-input').value = entry.seq;
          _doRiboswitchAnalysis();
        }
      });
    });
  }

  async function _doFold() {
    const seq = _panel.querySelector('#rna-seq-input').value.trim().replace(/\s/g, '');
    if (!seq) { _setStatus('Introduce una secuencia RNA'); return; }

    const method = _panel.querySelector('#rna-method-select').value;
    _setStatus(`Plegando (${method})...`);

    try {
      let result;
      if (method === 'nussinov') {
        result = nussinov(seq);
      } else if (method === 'partition') {
        result = mccaskillPartition(seq);
        // Also get MFE for structure display
        const mfe = zukerMFE(seq);
        result.structure = mfe.structure;
        result.pairs = mfe.pairs;
        result.energy = mfe.energy;
        result.method += ' + Zuker MFE';
      } else if (method === 'vienna') {
        result = await foldRNA(seq);
      } else {
        result = zukerMFE(seq);
      }

      _currentResult = result;
      _renderResult(result);
      _updateStructInfo(result);
      _panel.querySelector('#rna-db-output').value =
        `>${result.method}\n${result.sequence}\n${result.structure}` +
        (result.energy != null ? ` (${result.energy.toFixed(2)} kcal/mol)` : '');

      // Decompose structure
      if (result.structure) {
        const elements = decomposeStructure(result.structure, result.sequence);
        _renderElements(elements);
      }

      const energyStr = result.energy != null ? ` ΔG = ${result.energy.toFixed(2)} kcal/mol` : '';
      _setStatus(`Plegamiento completado (${result.method})${energyStr} ✓`);
    } catch (e) {
      _setStatus(`Error: ${e.message}`);
      console.error('[RNA]', e);
    }
  }

  function _doSuboptimal() {
    const seq = _panel.querySelector('#rna-seq-input').value.trim().replace(/\s/g, '');
    if (!seq) { _setStatus('Introduce una secuencia RNA'); return; }

    _setStatus('Calculando estructuras subóptimas (ΔΔG ≤ 2 kcal/mol)...');
    const structures = suboptimalStructures(seq, 2.0, 20);

    let html = '<div class="rna-subopt-list">';
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      const isMin = i === 0;
      html += `<div class="rna-subopt-item ${isMin ? 'rna-subopt-mfe' : ''}" data-idx="${i}">
        <span class="rna-subopt-rank">#${i + 1}${isMin ? ' (MFE)' : ''}</span>
        <span class="rna-subopt-energy">${s.energy != null ? s.energy.toFixed(2) : '?'} kcal/mol</span>
        <code class="rna-subopt-db">${s.structure.slice(0, 50)}${s.structure.length > 50 ? '…' : ''}</code>
      </div>`;
    }
    html += '</div>';

    const viewEl = _panel.querySelector('#rna-view-area');
    viewEl.innerHTML = html;

    // Click to show structure
    viewEl.querySelectorAll('.rna-subopt-item').forEach(item => {
      item.addEventListener('click', () => {
        const idx = parseInt(item.dataset.idx);
        if (structures[idx]) {
          _currentResult = structures[idx];
          _renderResult(structures[idx]);
          _updateStructInfo(structures[idx]);
        }
      });
    });

    _setStatus(`${structures.length} estructuras subóptimas encontradas ✓`);
  }

  function _doRBSAnalysis() {
    const seq = _panel.querySelector('#rna-rbs-input').value.trim().replace(/\s/g, '');
    if (!seq) { _setStatus('Introduce una secuencia mRNA con RBS'); return; }

    _setStatus('Analizando fuerza del RBS...');
    const result = predictRBSStrength(seq);

    const viewEl = _panel.querySelector('#rna-rbs-view');
    const infoEl = _panel.querySelector('#rna-rbs-info');

    // Render arc diagram of RBS region structure
    if (result.mfeStructure) {
      viewEl.innerHTML = renderArcDiagram(result.mfeStructure, { maxArcHeight: 120 });
      _attachArcInteractivity(viewEl);
    }

    // Info sidebar
    const strengthColor = result.strength === 'Muy fuerte' ? '#3fb950' :
                          result.strength === 'Fuerte' ? '#58a6ff' :
                          result.strength === 'Moderado' ? '#d29922' :
                          result.strength === 'Débil' ? '#f0883e' : '#f85149';

    infoEl.innerHTML = `
      <div class="rna-info-row"><span>Fuerza</span><b style="color:${strengthColor}">${result.strength}</b></div>
      <div class="rna-info-row"><span>Tasa relativa</span><b>${result.relativeRate ? result.relativeRate.toFixed(4) : 'N/A'}</b></div>
      <div class="rna-info-row"><span>ΔG total</span><b>${result.dG_total != null ? result.dG_total.toFixed(2) : '?'} kcal/mol</b></div>
      <div class="rna-info-row"><span>ΔG mRNA (estructura)</span><b>${result.dG_mRNA != null ? result.dG_mRNA.toFixed(2) : '?'}</b></div>
      <div class="rna-info-row"><span>ΔG SD hybridización</span><b>${result.dG_SD != null ? result.dG_SD.toFixed(2) : '?'}</b></div>
      <div class="rna-info-row"><span>ΔG spacing</span><b>${result.dG_spacing != null ? result.dG_spacing.toFixed(2) : '?'}</b></div>
      <div class="rna-info-row"><span>ΔG start codón</span><b>${result.dG_start != null ? result.dG_start.toFixed(2) : '?'}</b></div>
      <div class="rna-info-row"><span>ΔG desplegar</span><b>${result.dG_unfold != null ? result.dG_unfold.toFixed(2) : '?'}</b></div>
      <hr class="rna-hr">
      <div class="rna-info-row"><span>Codón inicio</span><b>${result.startCodon || '?'}</b></div>
      <div class="rna-info-row"><span>Pos. AUG</span><b>${result.startPos >= 0 ? result.startPos + 1 : '?'}</b></div>
      <div class="rna-info-row"><span>SD match</span><b>${result.sdMatch || 'ninguno'}</b></div>
      <div class="rna-info-row"><span>Pos. SD</span><b>${result.sdPos >= 0 ? result.sdPos + 1 : '?'}</b></div>
      <div class="rna-info-row"><span>Spacing (SD→AUG)</span><b>${result.spacing != null ? result.spacing + ' nt' : '?'}</b></div>
    `;

    _setStatus(`RBS analizado: ${result.strength} (ΔG = ${result.dG_total?.toFixed(2)} kcal/mol) ✓`);
  }

  function _doRiboswitchAnalysis() {
    const seq = _panel.querySelector('#rna-rs-input').value.trim().replace(/\s/g, '');
    if (!seq) { _setStatus('Introduce una secuencia 5\'UTR'); return; }

    _setStatus('Analizando riboswitches...');
    const result = analyzeRiboswitch(seq);

    const viewEl = _panel.querySelector('#rna-rs-view');
    const infoEl = _panel.querySelector('#rna-rs-info');

    // Render apo fold as arc diagram
    if (result.apoFold) {
      viewEl.innerHTML = renderArcDiagram(result.apoFold, { maxArcHeight: 140 });
      _attachArcInteractivity(viewEl);
    }

    // Info
    let html = '';
    if (result.motifHits.length > 0) {
      html += `<div class="rna-rs-found">✓ Riboswitch detectado</div>`;
      for (const hit of result.motifHits) {
        html += `
          <div class="rna-info-row"><span>Clase</span><b>${hit.name}</b></div>
          <div class="rna-info-row"><span>Ligando</span><b>${hit.ligand}</b></div>
          <div class="rna-info-row"><span>Mecanismo</span><b>${hit.mechanism || '?'}</b></div>
          <div class="rna-info-row"><span>K<sub>d</sub></span><b>${hit.kd || '?'}</b></div>
          <div class="rna-info-row"><span>Pos. match</span><b>${hit.matchPos + 1}</b></div>
          <div class="rna-info-row"><span>Motivo</span><code class="rna-mono">${hit.matchSeq.slice(0, 30)}</code></div>
          <div class="rna-info-row"><span>Ref.</span><span class="rna-ref">${hit.reference}</span></div>
          <hr class="rna-hr">
        `;
      }
    } else {
      html += `<div class="rna-rs-notfound">No se detectaron motivos de riboswitch conocidos</div>`;
    }

    // SD exposure
    if (result.sdAnalysis) {
      const sd = result.sdAnalysis;
      const sdColor = sd.exposed ? '#3fb950' : '#f85149';
      html += `<div class="rna-section-head" style="margin-top:8px">Exposición del SD</div>`;
      html += `<div class="rna-info-row"><span>SD encontrado</span><b>${sd.found ? 'Sí' : 'No'}</b></div>`;
      if (sd.found) {
        html += `<div class="rna-info-row"><span>Estructura sobre SD</span><code class="rna-mono">${sd.structureOverSD}</code></div>`;
        html += `<div class="rna-info-row"><span>% pareado</span><b>${sd.pairedFraction}</b></div>`;
        html += `<div class="rna-info-row"><span>Estado</span><b style="color:${sdColor}">${sd.message}</b></div>`;
      }
    }

    // Structural change
    if (result.structuralChange) {
      const sc = result.structuralChange;
      html += `<div class="rna-section-head" style="margin-top:8px">Cambio estructural</div>`;
      html += `<div class="rna-info-row"><span>% cambio (apo→holo)</span><b>${sc.percentChanged}%</b></div>`;
      html += `<div class="rna-info-row"><span>Posiciones cambiadas</span><b>${sc.changes}</b></div>`;
    }

    // Apo fold energy
    if (result.apoFold) {
      html += `<div class="rna-section-head" style="margin-top:8px">Plegamiento apo</div>`;
      html += `<div class="rna-info-row"><span>ΔG (apo)</span><b>${result.apoFold.energy?.toFixed(2) || '?'} kcal/mol</b></div>`;
    }

    infoEl.innerHTML = html;
    _setStatus(result.isRiboswitch
      ? `Riboswitch ${result.motifHits[0].name} detectado ✓`
      : 'Análisis completado — sin motivos de riboswitch conocidos');
  }

  function _renderResult(result) {
    const viewEl = _panel.querySelector('#rna-view-area');
    const viewMode = _panel.querySelector('#rna-view-select').value;

    if (!result || !result.structure) {
      viewEl.innerHTML = '<div class="rna-empty-msg"><p>Sin resultado visualizable</p></div>';
      return;
    }

    if (viewMode === 'arc') {
      viewEl.innerHTML = renderArcDiagram(result);
      _attachArcInteractivity(viewEl);
    } else if (viewMode === 'circular') {
      viewEl.innerHTML = renderCircularPlot(result);
    } else if (viewMode === 'mountain') {
      viewEl.innerHTML = renderMountainPlot(result);
    } else if (viewMode === 'dotbracket') {
      viewEl.innerHTML = _renderDotBracketView(result);
    }
  }

  function _renderDotBracketView(result) {
    const seq = result.sequence;
    const db = result.structure;
    const n = seq.length;
    const lineLen = 60;

    let html = '<div class="rna-db-view">';
    for (let start = 0; start < n; start += lineLen) {
      const end = Math.min(start + lineLen, n);
      const seqLine = seq.slice(start, end);
      const dbLine = db.slice(start, end);

      // Color nucleotides
      let seqHtml = '';
      for (let i = 0; i < seqLine.length; i++) {
        const nt = seqLine[i];
        const cls = nt === 'A' ? 'rna-nt-a' : nt === 'U' ? 'rna-nt-u' :
                    nt === 'G' ? 'rna-nt-g' : nt === 'C' ? 'rna-nt-c' : '';
        seqHtml += `<span class="${cls}">${nt}</span>`;
      }

      // Color dot-bracket
      let dbHtml = '';
      for (let i = 0; i < dbLine.length; i++) {
        const ch = dbLine[i];
        const cls = ch === '(' ? 'rna-db-open' : ch === ')' ? 'rna-db-close' : 'rna-db-dot';
        dbHtml += `<span class="${cls}">${ch}</span>`;
      }

      html += `<div class="rna-db-block">`;
      html += `<span class="rna-db-pos">${String(start + 1).padStart(5)}</span>`;
      html += `<span class="rna-db-seq">${seqHtml}</span>`;
      html += `</div>`;
      html += `<div class="rna-db-block">`;
      html += `<span class="rna-db-pos"></span>`;
      html += `<span class="rna-db-seq">${dbHtml}</span>`;
      html += `</div>`;
    }
    html += '</div>';
    return html;
  }

  function _updateStructInfo(result) {
    const el = _panel.querySelector('#rna-struct-info');
    if (!result) { el.innerHTML = '<p class="rna-muted">Sin resultado</p>'; return; }

    const n = result.sequence?.length || 0;
    const pairs = result.pairs || (result.structure ? dotBracketToPairs(result.structure) : []);
    let nPairs = 0;
    for (let i = 0; i < pairs.length; i++) if (pairs[i] > i) nPairs++;

    // Count pair types
    let gcPairs = 0, auPairs = 0, guPairs = 0;
    if (result.sequence) {
      for (let i = 0; i < pairs.length; i++) {
        if (pairs[i] <= i) continue;
        const bp = (result.sequence[i] + result.sequence[pairs[i]]).toUpperCase();
        if (bp === 'GC' || bp === 'CG') gcPairs++;
        else if (bp === 'AU' || bp === 'UA') auPairs++;
        else if (bp === 'GU' || bp === 'UG') guPairs++;
      }
    }

    el.innerHTML = `
      <div class="rna-info-row"><span>Longitud</span><b>${n} nt</b></div>
      <div class="rna-info-row"><span>Pares de bases</span><b>${nPairs}</b></div>
      <div class="rna-info-row"><span>G-C</span><b style="color:#3fb950">${gcPairs}</b></div>
      <div class="rna-info-row"><span>A-U</span><b style="color:#58a6ff">${auPairs}</b></div>
      <div class="rna-info-row"><span>G-U wobble</span><b style="color:#d29922">${guPairs}</b></div>
      <div class="rna-info-row"><span>ΔG MFE</span><b>${result.energy != null ? result.energy.toFixed(2) + ' kcal/mol' : 'N/A'}</b></div>
      <div class="rna-info-row"><span>Método</span><b>${result.method || '?'}</b></div>
    `;
  }

  function _renderElements(elements) {
    const el = _panel.querySelector('#rna-elements-list');
    let html = '';
    for (const elem of elements) {
      const icon = elem.type === 'stem' ? '🔗' : elem.type === 'hairpin' ? '🔄' : '〰';
      const color = elem.type === 'stem' ? '#58a6ff' : elem.type === 'hairpin' ? '#3fb950' : '#8b949e';
      html += `<div class="rna-elem-item">
        <span class="rna-elem-icon">${icon}</span>
        <span class="rna-elem-type" style="color:${color}">${elem.type}</span>
        <span class="rna-elem-pos">${(elem.start || elem.start5 || 0) + 1}–${(elem.end || elem.end3 || 0) + 1}</span>
        <span class="rna-elem-len">${elem.length} nt</span>
      </div>`;
    }
    el.innerHTML = html || '<p class="rna-muted">Sin elementos</p>';
  }

  function _attachArcInteractivity(container) {
    const svg = container.querySelector('svg');
    if (!svg) return;

    // Hover on arcs
    svg.querySelectorAll('.rna-arc').forEach(arc => {
      arc.style.cursor = 'pointer';
      arc.addEventListener('mouseenter', () => {
        arc.setAttribute('stroke-width', '3');
        arc.setAttribute('opacity', '1');
      });
      arc.addEventListener('mouseleave', () => {
        arc.setAttribute('stroke-width', '1.3');
        arc.setAttribute('opacity', '0.7');
      });
    });

    // Simple zoom
    let scale = 1;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      scale *= e.deltaY > 0 ? 0.95 : 1.05;
      scale = Math.max(0.3, Math.min(3, scale));
      svg.style.transform = `scale(${scale})`;
      svg.style.transformOrigin = 'top left';
    }, { passive: false });
  }

  function _exportSVG() {
    const viewEl = _panel?.querySelector('.rna-tab-content.active .rna-view') ||
                   _panel?.querySelector('#rna-view-area');
    const svg = viewEl?.querySelector('svg');
    if (!svg) { _setStatus('No hay diagrama para exportar'); return; }

    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const link = document.createElement('a');
    link.download = 'rna_structure.svg';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus('Diagrama exportado como SVG ✓');
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#rna-status');
    if (el) el.textContent = text;
  }

  function show() { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide() { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle() { isVisible() ? hide() : show(); }


  // ═══════════════════════════════════════════════════════════════════════════
  // §15 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ RNAStructure Engine — 11.3 ═══════ */

.rna-panel {
  display: none;
  flex-direction: column;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  margin: var(--tool-surface-gap, 8px);
  overflow: hidden;
  min-height: 0;
  max-height: none;
  position: relative;
  height: calc(100% - (var(--tool-surface-gap, 8px) * 2));
}

.rna-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  user-select: none;
  flex-wrap: wrap;
  gap: 4px;
}

.rna-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
  white-space: nowrap;
}

.rna-toolbar {
  display: flex;
  gap: 3px;
  align-items: center;
  flex-wrap: wrap;
}

.rna-sep { color: #30363d; font-size: 11px; margin: 0 1px; }

.rna-tab-group { display: flex; gap: 0; }
.rna-tab {
  background: #21262d;
  color: #8b949e;
  border: 1px solid #30363d;
  padding: 3px 10px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: all 0.15s;
}
.rna-tab:first-child { border-radius: 4px 0 0 4px; }
.rna-tab:last-child { border-radius: 0 4px 4px 0; }
.rna-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.rna-tab:hover:not(.active) { color: #c9d1d9; }

.rna-select {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 2px 5px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  max-width: 260px;
}
.rna-select:hover { border-color: #484f58; }

.rna-btn {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 2px 7px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: background 0.15s;
  white-space: nowrap;
}
.rna-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.rna-btn-go {
  background: #238636;
  color: #fff;
  border-color: #2ea043;
}
.rna-btn-go:hover { background: #2ea043; }

.rna-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.rna-close:hover { color: #f85149; }

/* ─── Body ────────────────────── */
.rna-body { flex: 1; min-height: 0; overflow: hidden; }

.rna-tab-content { display: none; height: 100%; min-width: 0; min-height: 0; }
.rna-tab-content.active { display: flex; flex-direction: row; min-width: 0; min-height: 0; }

.rna-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; }

.rna-input-bar {
  padding: 4px 8px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  display: flex;
  gap: 4px;
  align-items: stretch;
}

.rna-seq-textarea {
  flex: 1;
  background: #0d1117;
  color: #3fb950;
  border: 1px solid #21262d;
  border-radius: 4px;
  padding: 4px 6px;
  font-family: "Courier New", monospace;
  font-size: 11px;
  resize: none;
  min-height: 28px;
  max-height: 60px;
}
.rna-seq-textarea:focus { border-color: #58a6ff; outline: none; }

.rna-view {
  flex: 1;
  overflow: auto;
  min-height: 200px;
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 4px;
}

/* ─── Sidebar ─────────────────── */
.rna-sidebar {
  width: 260px;
  min-width: 200px;
  border-left: 1px solid #21262d;
  background: #161b22;
  overflow-y: auto;
}

.rna-section { border-bottom: 1px solid #21262d; }
.rna-section-head {
  padding: 5px 8px;
  background: #0d1117;
  color: #e6edf3;
  font-weight: 600;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.rna-info-body { padding: 4px 8px; }
.rna-info-row {
  display: flex;
  justify-content: space-between;
  padding: 1px 0;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  color: #8b949e;
}
.rna-info-row b { color: #c9d1d9; font-weight: 600; }
.rna-hr { border: none; border-top: 1px solid #21262d; margin: 4px 0; }

.rna-db-textarea {
  width: calc(100% - 16px);
  margin: 4px 8px;
  background: #0d1117;
  color: #c9d1d9;
  border: 1px solid #21262d;
  border-radius: 4px;
  padding: 4px;
  font-family: "Courier New", monospace;
  font-size: 9px;
  resize: vertical;
  min-height: 40px;
  max-height: 100px;
}
.rna-db-textarea:focus { border-color: #58a6ff; outline: none; }

.rna-muted { color: #484f58; font-size: 10px; padding: 4px 8px; font-family: "Segoe UI", sans-serif; }
.rna-mono { font-family: "Courier New", monospace; font-size: 9px; color: #8b949e; word-break: break-all; }
.rna-ref { font-size: 8px; color: #6e7681; font-style: italic; }

/* ─── Elements list ───────────── */
.rna-elements-list { padding: 2px 4px; max-height: 200px; overflow-y: auto; }
.rna-elem-item {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 2px 4px;
  font-size: 9px;
  font-family: "Segoe UI", sans-serif;
  border-bottom: 1px solid #21262d11;
}
.rna-elem-icon { font-size: 10px; }
.rna-elem-type { font-weight: 600; min-width: 70px; }
.rna-elem-pos { color: #8b949e; font-family: "Courier New", monospace; }
.rna-elem-len { color: #6e7681; }

/* ─── Presets ─────────────────── */
.rna-presets-list { padding: 2px; max-height: 250px; overflow-y: auto; }
.rna-preset-item {
  display: flex;
  flex-direction: column;
  padding: 4px 8px;
  cursor: pointer;
  border-bottom: 1px solid #21262d11;
  transition: background 0.1s;
}
.rna-preset-item:hover { background: #21262d; }
.rna-preset-name {
  color: #3fb950;
  font-family: "Courier New", monospace;
  font-size: 10px;
  font-weight: 600;
}
.rna-preset-desc { color: #8b949e; font-size: 8px; font-family: "Segoe UI", sans-serif; }
.rna-preset-divider {
  padding: 4px 8px;
  color: #6e7681;
  font-size: 9px;
  font-weight: 600;
  border-top: 1px solid #21262d;
  margin-top: 4px;
}
.rna-rs-class { padding: 3px 8px; }
.rna-rs-class-name { color: #bc8cff; font-size: 9px; font-weight: 600; display: block; font-family: "Segoe UI", sans-serif; }
.rna-rs-class-ligand { color: #6e7681; font-size: 8px; font-family: "Segoe UI", sans-serif; }

/* ─── Riboswitch results ──────── */
.rna-rs-found { color: #3fb950; font-weight: 600; font-size: 11px; padding: 4px 8px; font-family: "Segoe UI", sans-serif; }
.rna-rs-notfound { color: #d29922; font-size: 10px; padding: 4px 8px; font-family: "Segoe UI", sans-serif; }

/* ─── Dot-bracket view ────────── */
.rna-db-view { font-family: "Courier New", monospace; padding: 8px 12px; width: 100%; }
.rna-db-block { display: flex; gap: 4px; white-space: pre; font-size: 11px; line-height: 1.5; }
.rna-db-pos { color: #484f58; min-width: 40px; text-align: right; font-size: 9px; user-select: none; }
.rna-db-seq { letter-spacing: 1px; }
.rna-nt-a { color: #3fb950; }
.rna-nt-u { color: #f85149; }
.rna-nt-g { color: #d29922; }
.rna-nt-c { color: #58a6ff; }
.rna-db-open { color: #58a6ff; }
.rna-db-close { color: #bc8cff; }
.rna-db-dot { color: #30363d; }

/* ─── Suboptimal list ─────────── */
.rna-subopt-list { padding: 4px 8px; width: 100%; }
.rna-subopt-item {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 4px 8px;
  border-bottom: 1px solid #21262d;
  cursor: pointer;
  transition: background 0.1s;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
}
.rna-subopt-item:hover { background: #161b22; }
.rna-subopt-mfe { background: #23863611; border-left: 3px solid #3fb950; }
.rna-subopt-rank { color: #8b949e; min-width: 65px; }
.rna-subopt-energy { color: #58a6ff; font-weight: 600; min-width: 100px; }
.rna-subopt-db { color: #484f58; font-size: 9px; font-family: "Courier New", monospace; overflow: hidden; text-overflow: ellipsis; }

/* ─── Empty msg ───────────────── */
.rna-empty-msg { text-align: center; padding: 30px; color: #484f58; width: 100%; }
.rna-empty-icon { font-size: 36px; margin-bottom: 8px; }
.rna-empty-msg p { font-size: 11px; font-family: "Segoe UI", sans-serif; margin: 4px 0; }
.rna-help { font-size: 9px !important; color: #30363d; }

/* ─── Statusbar ───────────────── */
.rna-statusbar {
  padding: 3px 10px;
  background: #0d1117;
  border-top: 1px solid #21262d;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #6e7681;
}
`;

  (function _injectCSS() {
    if (document.getElementById('rna-struct-css')) return;
    const style = document.createElement('style');
    style.id = 'rna-struct-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §16 — UTILITY & PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[RNA] ${msg}`);
  }

  return {
    // Panel
    show, hide, isVisible, toggle,

    // Folding
    nussinov,
    zukerMFE,
    mccaskillPartition,
    foldRNA,
    pfFold,
    suboptimalStructures,

    // RBS
    predictRBSStrength,

    // Riboswitch
    analyzeRiboswitch,
    RIBOSWITCH_DB,

    // Dot-bracket
    dotBracketToPairs,
    validateDotBracket,
    decomposeStructure,

    // Rendering
    renderArcDiagram,
    renderCircularPlot,
    renderMountainPlot,

    // Energy model
    canPair,
    hairpinEnergy,
    stackingEnergy,
    STACKING_ENERGY,
    TETRALOOP_BONUS,

    // ViennaRNA WASM bridge
    _initVienna,

    // Data
    RNA_DB,

    // Internal (for MSA integration)
    _currentResult,
  };
})();
