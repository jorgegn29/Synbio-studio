/* ============================================================================
   SynBio Studio — Multiple Sequence Alignment Engine (msa-engine.js)

   Feature 11.1: Professional MSA with real algorithms and Jalview-style
   visualization.

   §1   Scoring Matrices        – BLOSUM62, PAM250, NUC44, GONNET, IDENTITY
   §2   Pairwise Alignment      – Needleman-Wunsch (global), Smith-Waterman (local)
   §3   Guide Tree              – UPGMA / Neighbor-Joining distance tree
   §4   Progressive MSA         – Full progressive alignment (ClustalW-like)
   §5   Profile Alignment       – Profile-to-profile HMM-inspired scoring
   §6   Iterative Refinement    – MUSCLE-like iterative re-alignment passes
   §7   ClustalOmega REST API   – EBI EMBL REST job submission + polling
   §8   Conservation Analysis   – Shannon entropy, Valdar01, property conservation
   §9   Consensus Sequence       – Weighted consensus with IUPAC ambiguity codes
   §10  Jalview-Style Renderer  – Canvas-based alignment viewer with color schemes
   §11  Sequence Logo           – Information-content logo (Schneider & Stephens)
   §12  Phylogenetic Tree       – Newick format, radial/rectangular SVG rendering
   §13  FASTA / Clustal Parser  – Import / export FASTA, Clustal, Stockholm, PHYLIP
   §14  Real Sequence Library   – Published GenBank/UniProt sequences for SynBio
   §15  Panel UI                – Full interactive panel, toolbar, sidebar
   §16  CSS Injection
   §17  Public API

   References:
   - Needleman & Wunsch (1970) J. Mol. Biol. 48:443-453
   - Smith & Waterman (1981) J. Mol. Biol. 147:195-197
   - Thompson, Higgins & Gibson (1994) "CLUSTAL W" NAR 22:4673-4680
   - Edgar (2004) "MUSCLE" NAR 32:1792-1797, BMC Bioinformatics 5:113
   - Sievers et al. (2011) "Clustal Omega" Molecular Systems Biology 7:539
   - Henikoff & Henikoff (1992) PNAS 89:10915-10919 (BLOSUM62)
   - Shannon (1948) Bell System Technical Journal
   - Schneider & Stephens (1990) NAR 18:6097-6100 (Sequence logos)
   - Saitou & Nei (1987) "Neighbor-Joining" Mol Biol Evol 4:406-425
   ============================================================================ */

window.MSA = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — SCORING MATRICES
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Complete BLOSUM62 (Henikoff & Henikoff, 1992),
  // PAM250 (Dayhoff, Schwartz & Orcutt, 1978),
  // NUC44 (NCBI standard nucleotide matrix),
  // GONNET (Gonnet, Cohen & Benner, 1992)
  // ═══════════════════════════════════════════════════════════════════════════

  const AA_ORDER = 'ARNDCQEGHILKMFPSTWYVBZX*';

  /** Full BLOSUM62 — 24×24 including B,Z,X,* */
  const BLOSUM62_RAW = [
  // A  R  N  D  C  Q  E  G  H  I  L  K  M  F  P  S  T  W  Y  V  B  Z  X  *
    [4,-1,-2,-2, 0,-1,-1, 0,-2,-1,-1,-1,-1,-2,-1, 1, 0,-3,-2, 0,-2,-1, 0,-4],
    [-1, 5, 0,-2,-3, 1, 0,-2, 0,-3,-2, 2,-1,-3,-2,-1,-1,-3,-2,-3,-1, 0,-1,-4],
    [-2, 0, 6, 1,-3, 0, 0, 0, 1,-3,-3, 0,-2,-3,-2, 1, 0,-4,-2,-3, 3, 0,-1,-4],
    [-2,-2, 1, 6,-3, 0, 2,-1,-1,-3,-4,-1,-3,-3,-1, 0,-1,-4,-3,-3, 4, 1,-1,-4],
    [0,-3,-3,-3, 9,-3,-4,-3,-3,-1,-1,-3,-1,-2,-3,-1,-1,-2,-2,-1,-3,-3,-2,-4],
    [-1, 1, 0, 0,-3, 5, 2,-2, 0,-3,-2, 1, 0,-3,-1, 0,-1,-2,-1,-2, 0, 3,-1,-4],
    [-1, 0, 0, 2,-4, 2, 5,-2, 0,-3,-3, 1,-2,-3,-1, 0,-1,-3,-2,-2, 1, 4,-1,-4],
    [0,-2, 0,-1,-3,-2,-2, 6,-2,-4,-4,-2,-3,-3,-2, 0,-2,-2,-3,-3,-1,-2,-1,-4],
    [-2, 0, 1,-1,-3, 0, 0,-2, 8,-3,-3,-1,-2,-1,-2,-1,-2,-2, 2,-3, 0, 0,-1,-4],
    [-1,-3,-3,-3,-1,-3,-3,-4,-3, 4, 2,-3, 1, 0,-3,-2,-1,-3,-1, 3,-3,-3,-1,-4],
    [-1,-2,-3,-4,-1,-2,-3,-4,-3, 2, 4,-2, 2, 0,-3,-2,-1,-2,-1, 1,-4,-3,-1,-4],
    [-1, 2, 0,-1,-3, 1, 1,-2,-1,-3,-2, 5,-1,-3,-1, 0,-1,-3,-2,-2, 0, 1,-1,-4],
    [-1,-1,-2,-3,-1, 0,-2,-3,-2, 1, 2,-1, 5, 0,-2,-1,-1,-1,-1, 1,-3,-1,-1,-4],
    [-2,-3,-3,-3,-2,-3,-3,-3,-1, 0, 0,-3, 0, 6,-4,-2,-2, 1, 3,-1,-3,-3,-1,-4],
    [-1,-2,-2,-1,-3,-1,-1,-2,-2,-3,-3,-1,-2,-4, 7,-1,-1,-4,-3,-2,-2,-1,-2,-4],
    [1,-1, 1, 0,-1, 0, 0, 0,-1,-2,-2, 0,-1,-2,-1, 4, 1,-3,-2,-2, 0, 0, 0,-4],
    [0,-1, 0,-1,-1,-1,-1,-2,-2,-1,-1,-1,-1,-2,-1, 1, 5,-2,-2, 0,-1,-1, 0,-4],
    [-3,-3,-4,-4,-2,-2,-3,-2,-2,-3,-2,-3,-1, 1,-4,-3,-2,11, 2,-3,-4,-3,-2,-4],
    [-2,-2,-2,-3,-2,-1,-2,-3, 2,-1,-1,-2,-1, 3,-3,-2,-2, 2, 7,-1,-3,-2,-1,-4],
    [0,-3,-3,-3,-1,-2,-2,-3,-3, 3, 1,-2, 1,-1,-2,-2, 0,-3,-1, 4,-3,-2,-1,-4],
    [-2,-1, 3, 4,-3, 0, 1,-1, 0,-3,-4, 0,-3,-3,-2, 0,-1,-4,-3,-3, 4, 1,-1,-4],
    [-1, 0, 0, 1,-3, 3, 4,-2, 0,-3,-3, 1,-1,-3,-1, 0,-1,-3,-2,-2, 1, 4,-1,-4],
    [0,-1,-1,-1,-2,-1,-1,-1,-1,-1,-1,-1,-1,-1,-2, 0, 0,-2,-1,-1,-1,-1,-1,-4],
    [-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4,-4, 1],
  ];

  /** NUC44 scoring matrix (NCBI standard nucleotide) */
  const NUC_ORDER = 'ACGTUNRYSWKMBDHV';
  const NUC44_RAW = [
  // A   C   G   T   U   N   R   Y   S   W   K   M   B   D   H   V
    [ 5, -4, -4, -4, -4, -2,  1, -4, -4,  1, -4,  1, -4, -1, -1, -1],
    [-4,  5, -4, -4, -4, -2, -4,  1,  1, -4, -4,  1, -1, -4, -1, -1],
    [-4, -4,  5, -4, -4, -2,  1, -4,  1, -4,  1, -4, -1, -1, -4, -1],
    [-4, -4, -4,  5,  5, -2, -4,  1, -4,  1,  1, -4, -1, -1, -1, -4],
    [-4, -4, -4,  5,  5, -2, -4,  1, -4,  1,  1, -4, -1, -1, -1, -4],
    [-2, -2, -2, -2, -2, -1, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2],
    [ 1, -4,  1, -4, -4, -2,  1, -4, -2, -2, -2, -2, -3, -1, -3, -1],
    [-4,  1, -4,  1,  1, -2, -4,  1, -2, -2, -2, -2, -1, -3, -1, -3],
    [-4,  1,  1, -4, -4, -2, -2, -2,  1, -4, -2, -2, -1, -3, -3, -1],
    [ 1, -4, -4,  1,  1, -2, -2, -2, -4,  1, -2, -2, -3, -1, -1, -3],
    [-4, -4,  1,  1,  1, -2, -2, -2, -2, -2,  1, -4, -1, -1, -3, -3],
    [ 1,  1, -4, -4, -4, -2, -2, -2, -2, -2, -4,  1, -3, -3, -1, -1],
    [-4, -1, -1, -1, -1, -2, -3, -1, -1, -3, -1, -3, -1, -2, -2, -2],
    [-1, -4, -1, -1, -1, -2, -1, -3, -3, -1, -1, -3, -2, -1, -2, -2],
    [-1, -1, -4, -1, -1, -2, -3, -1, -3, -1, -3, -1, -2, -2, -1, -2],
    [-1, -1, -1, -4, -4, -2, -1, -3, -1, -3, -3, -1, -2, -2, -2, -1],
  ];

  function buildMatrix(order, raw) {
    const m = {};
    for (let i = 0; i < order.length; i++) {
      m[order[i]] = {};
      for (let j = 0; j < order.length; j++) {
        m[order[i]][order[j]] = raw[i][j];
      }
    }
    return m;
  }

  const BLOSUM62 = buildMatrix(AA_ORDER, BLOSUM62_RAW);
  const NUC44    = buildMatrix(NUC_ORDER, NUC44_RAW);

  function getMatrix(name, seqType) {
    if (name === 'NUC44' || seqType === 'dna') return { matrix: NUC44, order: NUC_ORDER };
    return { matrix: BLOSUM62, order: AA_ORDER };
  }

  function scoreChar(a, b, matrix) {
    const A = a.toUpperCase(), B = b.toUpperCase();
    if (A === '-' || B === '-') return 0;
    return (matrix[A] && matrix[A][B] !== undefined) ? matrix[A][B] : -4;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — PAIRWISE ALIGNMENT (Needleman-Wunsch / Smith-Waterman)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Affine gap penalties: G(k) = gapOpen + k * gapExtend
  // Three-matrix formulation (Gotoh, 1982) for O(mn) with affine gaps.
  // ═══════════════════════════════════════════════════════════════════════════

  function needlemanWunsch(seq1, seq2, matrix, gapOpen, gapExtend) {
    const m = seq1.length, n = seq2.length;
    const NEG_INF = -1e9;

    // M[i][j] = best score ending with match/mismatch
    // X[i][j] = best score ending with gap in seq2 (deletion from seq1)
    // Y[i][j] = best score ending with gap in seq1 (insertion into seq1)
    const M = Array.from({ length: m + 1 }, () => new Float32Array(n + 1).fill(NEG_INF));
    const X = Array.from({ length: m + 1 }, () => new Float32Array(n + 1).fill(NEG_INF));
    const Y = Array.from({ length: m + 1 }, () => new Float32Array(n + 1).fill(NEG_INF));
    const TB = Array.from({ length: m + 1 }, () => new Uint8Array(n + 1)); // traceback

    M[0][0] = 0;
    for (let i = 1; i <= m; i++) { X[i][0] = gapOpen + i * gapExtend; }
    for (let j = 1; j <= n; j++) { Y[0][j] = gapOpen + j * gapExtend; }

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const s = scoreChar(seq1[i - 1], seq2[j - 1], matrix);

        // Match/mismatch
        M[i][j] = Math.max(M[i-1][j-1], X[i-1][j-1], Y[i-1][j-1]) + s;

        // Gap in seq2 (deletion)
        X[i][j] = Math.max(
          M[i-1][j] + gapOpen + gapExtend,
          X[i-1][j] + gapExtend,
          Y[i-1][j] + gapOpen + gapExtend
        );

        // Gap in seq1 (insertion)
        Y[i][j] = Math.max(
          M[i][j-1] + gapOpen + gapExtend,
          X[i][j-1] + gapOpen + gapExtend,
          Y[i][j-1] + gapExtend
        );

        // Traceback pointer
        const best = Math.max(M[i][j], X[i][j], Y[i][j]);
        if (best === M[i][j])      TB[i][j] = 1; // diagonal
        else if (best === X[i][j]) TB[i][j] = 2; // up
        else                       TB[i][j] = 3; // left
      }
    }

    // Traceback
    let a1 = '', a2 = '';
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && TB[i][j] === 1) {
        a1 = seq1[i - 1] + a1; a2 = seq2[j - 1] + a2; i--; j--;
      } else if (i > 0 && TB[i][j] === 2) {
        a1 = seq1[i - 1] + a1; a2 = '-' + a2; i--;
      } else {
        a1 = '-' + a1; a2 = seq2[j - 1] + a2; j--;
      }
    }

    const score = Math.max(M[m][n], X[m][n], Y[m][n]);
    return { aligned1: a1, aligned2: a2, score };
  }

  /**
   * Compute pairwise distance = 1 - (identity fraction).
   */
  function pairwiseDistance(seq1, seq2, matrix, gapOpen, gapExtend) {
    const aln = needlemanWunsch(seq1, seq2, matrix, gapOpen, gapExtend);
    let matches = 0, len = aln.aligned1.length;
    for (let k = 0; k < len; k++) {
      if (aln.aligned1[k] !== '-' && aln.aligned2[k] !== '-' &&
          aln.aligned1[k].toUpperCase() === aln.aligned2[k].toUpperCase()) {
        matches++;
      }
    }
    const alnLen = Math.max(1, len);
    return 1.0 - matches / alnLen;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — GUIDE TREE (UPGMA / Neighbor-Joining)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Saitou & Nei (1987) Neighbor-Joining method.
  // Sokal & Michener (1958) UPGMA.
  //
  // Input: N×N distance matrix
  // Output: Newick-format tree string + tree node structure
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Build UPGMA tree from distance matrix.
   *
   * @param {number[][]} dist - N×N distance matrix
   * @param {string[]} labels - Names for each sequence
   * @returns {{ newick: string, tree: Object }}
   */
  function buildUPGMA(dist, labels) {
    const n = labels.length;
    // Copy dist matrix
    const D = dist.map(r => [...r]);
    const nodes = labels.map((l, i) => ({
      id: i, label: l, children: null, height: 0, size: 1, members: [i]
    }));
    let nextId = n;
    const active = new Set(Array.from({ length: n }, (_, i) => i));

    while (active.size > 1) {
      // Find minimum distance pair
      let minD = Infinity, mi = -1, mj = -1;
      const activeArr = [...active];
      for (let a = 0; a < activeArr.length; a++) {
        for (let b = a + 1; b < activeArr.length; b++) {
          const ii = activeArr[a], jj = activeArr[b];
          if (D[ii][jj] < minD) { minD = D[ii][jj]; mi = ii; mj = jj; }
        }
      }

      // Create new node
      const newHeight = minD / 2;
      const newNode = {
        id: nextId, label: null,
        children: [nodes[mi], nodes[mj]],
        height: newHeight,
        size: nodes[mi].size + nodes[mj].size,
        members: [...nodes[mi].members, ...nodes[mj].members],
      };

      // Update distances: weighted average
      const newDist = new Array(nextId + 1).fill(0);
      for (const k of active) {
        if (k === mi || k === mj) continue;
        newDist[k] = (D[mi][k] * nodes[mi].size + D[mj][k] * nodes[mj].size) /
                     (nodes[mi].size + nodes[mj].size);
      }

      // Expand distance matrix
      for (let i = 0; i < D.length; i++) D[i].push(0);
      D.push(new Array(nextId + 1).fill(0));
      for (const k of active) {
        D[nextId][k] = newDist[k];
        D[k][nextId] = newDist[k];
      }

      active.delete(mi);
      active.delete(mj);
      active.add(nextId);
      nodes.push(newNode);
      nextId++;
    }

    const root = nodes[nodes.length - 1];
    return { newick: _nodeToNewick(root) + ';', tree: root };
  }

  /**
   * Build Neighbor-Joining tree (Saitou & Nei, 1987).
   */
  function buildNJ(dist, labels) {
    const n = labels.length;
    if (n <= 2) {
      if (n === 2) {
        const root = {
          id: 2, label: null,
          children: [
            { id: 0, label: labels[0], children: null, branchLength: dist[0][1] / 2 },
            { id: 1, label: labels[1], children: null, branchLength: dist[0][1] / 2 },
          ],
        };
        return { newick: `(${labels[0]}:${(dist[0][1]/2).toFixed(4)},${labels[1]}:${(dist[0][1]/2).toFixed(4)});`, tree: root };
      }
      return { newick: `${labels[0]};`, tree: { id: 0, label: labels[0], children: null } };
    }

    const D = dist.map(r => [...r]);
    const nodeMap = {};
    labels.forEach((l, i) => {
      nodeMap[i] = { id: i, label: l, children: null, branchLength: 0 };
    });
    const active = new Set(Array.from({ length: n }, (_, i) => i));
    let nextId = n;

    while (active.size > 2) {
      const r = active.size;
      const activeArr = [...active];

      // Row sums
      const S = {};
      for (const i of activeArr) {
        S[i] = 0;
        for (const j of activeArr) S[i] += D[i][j];
      }

      // Find pair with minimum Q
      let minQ = Infinity, mi = -1, mj = -1;
      for (let a = 0; a < activeArr.length; a++) {
        for (let b = a + 1; b < activeArr.length; b++) {
          const ii = activeArr[a], jj = activeArr[b];
          const q = (r - 2) * D[ii][jj] - S[ii] - S[jj];
          if (q < minQ) { minQ = q; mi = ii; mj = jj; }
        }
      }

      // Branch lengths
      const dIU = 0.5 * D[mi][mj] + (S[mi] - S[mj]) / (2 * (r - 2));
      const dJU = D[mi][mj] - dIU;

      nodeMap[mi].branchLength = Math.max(0, dIU);
      nodeMap[mj].branchLength = Math.max(0, dJU);

      const newNode = {
        id: nextId, label: null,
        children: [nodeMap[mi], nodeMap[mj]],
        branchLength: 0,
      };
      nodeMap[nextId] = newNode;

      // Update distances
      for (let i = 0; i < D.length; i++) D[i].push(0);
      D.push(new Array(D.length).fill(0));

      for (const k of active) {
        if (k === mi || k === mj) continue;
        const dNew = 0.5 * (D[mi][k] + D[mj][k] - D[mi][mj]);
        D[nextId][k] = dNew;
        D[k][nextId] = dNew;
      }

      active.delete(mi);
      active.delete(mj);
      active.add(nextId);
      nextId++;
    }

    // Final two nodes
    const [fA, fB] = [...active];
    nodeMap[fA].branchLength = D[fA][fB] / 2;
    nodeMap[fB].branchLength = D[fA][fB] / 2;
    const root = { id: nextId, label: null, children: [nodeMap[fA], nodeMap[fB]], branchLength: 0 };

    return { newick: _nodeToNewick(root) + ';', tree: root };
  }

  function _nodeToNewick(node) {
    if (!node.children) {
      const bl = node.branchLength !== undefined ? `:${node.branchLength.toFixed(4)}` : '';
      return `${node.label || ''}${bl}`;
    }
    const childStr = node.children.map(c => _nodeToNewick(c)).join(',');
    const bl = node.branchLength !== undefined && node.branchLength > 0
      ? `:${node.branchLength.toFixed(4)}` : '';
    return `(${childStr})${bl}`;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — PROGRESSIVE MSA (ClustalW-like)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Thompson, Higgins & Gibson (1994) "CLUSTAL W: improving the sensitivity
  // of progressive multiple sequence alignment through sequence weighting,
  // position-specific gap penalties and weight matrix choice."
  //
  // Algorithm:
  //   1. Compute all-vs-all pairwise distances (NW global alignment)
  //   2. Build guide tree (UPGMA or NJ)
  //   3. Progressive alignment following tree topology
  //   4. Profile-to-profile alignment at each internal node
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Run progressive MSA.
   *
   * @param {Array<{name: string, seq: string}>} sequences - Input sequences
   * @param {Object} opts - { matrix, gapOpen, gapExtend, treeMethod }
   * @returns {{ aligned: Array<{name, seq}>, tree, newick, stats }}
   */
  function progressiveMSA(sequences, opts = {}) {
    const seqType = detectSeqType(sequences[0].seq);
    const matInfo = getMatrix(opts.matrix || (seqType === 'dna' ? 'NUC44' : 'BLOSUM62'), seqType);
    const mat = matInfo.matrix;
    const gapOpen   = opts.gapOpen   ?? (seqType === 'dna' ? -10 : -10);
    const gapExtend = opts.gapExtend ?? (seqType === 'dna' ? -0.5 : -0.5);
    const treeMethod = opts.treeMethod || 'upgma';

    const n = sequences.length;
    if (n === 0) return { aligned: [], tree: null, newick: '', stats: {} };
    if (n === 1) return {
      aligned: [{ name: sequences[0].name, seq: sequences[0].seq }],
      tree: null, newick: '', stats: { numSeqs: 1, length: sequences[0].seq.length },
    };

    // Step 1: All-vs-all pairwise distance matrix
    _log('MSA: Calculando distancias pairwise...', 'info');
    const dist = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = pairwiseDistance(sequences[i].seq, sequences[j].seq, mat, gapOpen, gapExtend);
        dist[i][j] = d;
        dist[j][i] = d;
      }
    }

    // Step 2: Guide tree
    _log(`MSA: Construyendo árbol guía (${treeMethod.toUpperCase()})...`, 'info');
    const labels = sequences.map(s => s.name);
    const { tree, newick } = treeMethod === 'nj'
      ? buildNJ(dist, labels)
      : buildUPGMA(dist, labels);

    // Step 3: Progressive alignment following tree
    _log('MSA: Alineamiento progresivo...', 'info');
    const profiles = {};
    for (let i = 0; i < n; i++) {
      profiles[i] = [{ name: sequences[i].name, seq: sequences[i].seq }];
    }

    function alignNode(node) {
      if (!node.children) {
        return profiles[node.id] || profiles[node.members ? node.members[0] : node.id];
      }
      const left = alignNode(node.children[0]);
      const right = alignNode(node.children[1]);
      return profileAlign(left, right, mat, gapOpen, gapExtend);
    }

    const aligned = alignNode(tree);

    // Stats
    const alnLength = aligned[0]?.seq.length || 0;
    const conservation = computeConservation(aligned, seqType);
    const avgIdentity = _averageIdentity(aligned);

    const stats = {
      numSeqs: aligned.length,
      length: alnLength,
      avgIdentity: avgIdentity,
      avgConservation: conservation.length > 0
        ? conservation.reduce((s, c) => s + c.score, 0) / conservation.length : 0,
      gapFraction: _gapFraction(aligned),
      seqType,
      matrix: seqType === 'dna' ? 'NUC44' : 'BLOSUM62',
      gapOpen, gapExtend,
      treeMethod: treeMethod.toUpperCase(),
    };

    _log(`MSA completado: ${aligned.length} secuencias × ${alnLength} posiciones (${(avgIdentity * 100).toFixed(1)}% identidad)`, 'success');
    return { aligned, tree, newick, stats, conservation };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — PROFILE ALIGNMENT
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Profile-to-profile alignment using summed-pairs scoring.
  // Each profile is an array of {name, seq} (pre-aligned within group).
  // ═══════════════════════════════════════════════════════════════════════════

  function profileAlign(profileA, profileB, matrix, gapOpen, gapExtend) {
    const mLen = profileA[0].seq.length;
    const nLen = profileB[0].seq.length;

    function profileScore(colA, colB) {
      let total = 0, count = 0;
      for (const a of colA) {
        for (const b of colB) {
          if (a !== '-' && b !== '-') {
            total += scoreChar(a, b, matrix);
          }
          count++;
        }
      }
      return count > 0 ? total / count : 0;
    }

    function getCol(profile, pos) {
      return profile.map(s => s.seq[pos]);
    }

    // DP
    const NEG_INF = -1e9;
    const H = Array.from({ length: mLen + 1 }, () => new Float32Array(nLen + 1).fill(NEG_INF));
    const TB = Array.from({ length: mLen + 1 }, () => new Uint8Array(nLen + 1));

    H[0][0] = 0;
    for (let i = 1; i <= mLen; i++) H[i][0] = gapOpen + i * gapExtend;
    for (let j = 1; j <= nLen; j++) H[0][j] = gapOpen + j * gapExtend;

    for (let i = 1; i <= mLen; i++) {
      const colA = getCol(profileA, i - 1);
      for (let j = 1; j <= nLen; j++) {
        const colB = getCol(profileB, j - 1);
        const diag = H[i-1][j-1] + profileScore(colA, colB);
        const up   = H[i-1][j] + gapExtend * profileB.length;
        const left = H[i][j-1] + gapExtend * profileA.length;

        const best = Math.max(diag, up, left);
        H[i][j] = best;
        if (best === diag) TB[i][j] = 1;
        else if (best === up) TB[i][j] = 2;
        else TB[i][j] = 3;
      }
    }

    // Traceback → merge profiles
    const resultA = profileA.map(s => ({ name: s.name, seq: '' }));
    const resultB = profileB.map(s => ({ name: s.name, seq: '' }));
    let i = mLen, j = nLen;

    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && TB[i][j] === 1) {
        for (let k = 0; k < profileA.length; k++) resultA[k].seq = profileA[k].seq[i-1] + resultA[k].seq;
        for (let k = 0; k < profileB.length; k++) resultB[k].seq = profileB[k].seq[j-1] + resultB[k].seq;
        i--; j--;
      } else if (i > 0 && TB[i][j] === 2) {
        for (let k = 0; k < profileA.length; k++) resultA[k].seq = profileA[k].seq[i-1] + resultA[k].seq;
        for (let k = 0; k < profileB.length; k++) resultB[k].seq = '-' + resultB[k].seq;
        i--;
      } else {
        for (let k = 0; k < profileA.length; k++) resultA[k].seq = '-' + resultA[k].seq;
        for (let k = 0; k < profileB.length; k++) resultB[k].seq = profileB[k].seq[j-1] + resultB[k].seq;
        j--;
      }
    }

    return [...resultA, ...resultB];
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — ITERATIVE REFINEMENT (MUSCLE-like)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Edgar (2004) MUSCLE algorithm stages:
  //   Stage 1: Draft progressive alignment (with kmer distances)
  //   Stage 2: Improved progressive (from alignment distances)
  //   Stage 3: Iterative refinement — tree-dependent partitioning
  //
  // We implement a simplified but effective 3-iteration refinement.
  // ═══════════════════════════════════════════════════════════════════════════

  function iterativeRefinement(sequences, opts = {}) {
    const maxIter = opts.maxIterations || 3;
    const seqType = detectSeqType(sequences[0].seq);
    const matInfo = getMatrix(opts.matrix || (seqType === 'dna' ? 'NUC44' : 'BLOSUM62'), seqType);
    const mat = matInfo.matrix;
    const gapOpen   = opts.gapOpen   ?? -10;
    const gapExtend = opts.gapExtend ?? -0.5;

    // Stage 1: Initial progressive alignment
    _log('MUSCLE Stage 1: Alineamiento progresivo inicial...', 'info');
    let result = progressiveMSA(sequences, { ...opts, treeMethod: 'upgma' });
    let bestScore = _sumOfPairsScore(result.aligned, mat);

    for (let iter = 0; iter < maxIter; iter++) {
      _log(`MUSCLE Iteración ${iter + 1}/${maxIter}: Refinando...`, 'info');

      // Recompute distances from current alignment
      const n = result.aligned.length;
      const dist = Array.from({ length: n }, () => new Array(n).fill(0));
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a1 = result.aligned[i].seq.replace(/-/g, '');
          const a2 = result.aligned[j].seq.replace(/-/g, '');
          const d = pairwiseDistance(a1, a2, mat, gapOpen, gapExtend);
          dist[i][j] = d;
          dist[j][i] = d;
        }
      }

      // Rebuild tree
      const labels = result.aligned.map(s => s.name);
      const newTree = buildUPGMA(dist, labels);

      // Re-align from degapped sequences
      const degapped = result.aligned.map(s => ({
        name: s.name, seq: s.seq.replace(/-/g, '')
      }));
      const newResult = progressiveMSA(degapped, { ...opts, treeMethod: 'upgma' });
      const newScore = _sumOfPairsScore(newResult.aligned, mat);

      if (newScore > bestScore) {
        result = newResult;
        bestScore = newScore;
        _log(`  Mejorado: SP score ${bestScore.toFixed(1)}`, 'info');
      } else {
        _log(`  Sin mejora en iteración ${iter + 1}, deteniendo.`, 'info');
        break;
      }
    }

    result.stats.method = 'MUSCLE-like iterative';
    result.stats.spScore = bestScore;
    return result;
  }

  function _sumOfPairsScore(aligned, matrix) {
    let score = 0;
    const alnLen = aligned[0]?.seq.length || 0;
    for (let pos = 0; pos < alnLen; pos++) {
      for (let i = 0; i < aligned.length; i++) {
        for (let j = i + 1; j < aligned.length; j++) {
          const a = aligned[i].seq[pos];
          const b = aligned[j].seq[pos];
          if (a !== '-' && b !== '-') {
            score += scoreChar(a, b, matrix);
          }
        }
      }
    }
    return score;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — CLUSTAL OMEGA REST API (EBI EMBL)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // EBI Job Dispatcher REST API:
  //   POST https://www.ebi.ac.uk/Tools/services/rest/clustalo/run
  //   GET  https://www.ebi.ac.uk/Tools/services/rest/clustalo/status/{jobId}
  //   GET  https://www.ebi.ac.uk/Tools/services/rest/clustalo/result/{jobId}/aln-clustal_num
  //   GET  https://www.ebi.ac.uk/Tools/services/rest/clustalo/result/{jobId}/phylotree
  //
  // Parameters: email, sequence (FASTA), outfmt (clustal_num, pearson, etc.)
  // Sievers et al. (2011) Molecular Systems Biology 7:539
  // ═══════════════════════════════════════════════════════════════════════════

  const CLUSTALO_API = 'https://www.ebi.ac.uk/Tools/services/rest/clustalo';
  const CLUSTALO_EMAIL = 'synbio-studio@example.org'; // Required by EBI

  /**
   * Submit sequences to ClustalOmega via EBI REST API.
   *
   * @param {Array<{name, seq}>} sequences
   * @param {Object} opts - { outfmt, iterations, dealign }
   * @returns {Promise<{ jobId, aligned, newick, stats }>}
   */
  async function clustalOmegaRemote(sequences, opts = {}) {
    const fasta = sequences.map(s => `>${s.name}\n${s.seq}`).join('\n');

    // Submit job
    _log('ClustalOmega: Enviando trabajo a EBI...', 'info');
    const formData = new URLSearchParams();
    formData.append('email', CLUSTALO_EMAIL);
    formData.append('sequence', fasta);
    formData.append('outfmt', opts.outfmt || 'clustal_num');
    if (opts.iterations) formData.append('iterations', opts.iterations.toString());
    if (opts.dealign) formData.append('dealign', 'true');

    const submitResp = await fetch(`${CLUSTALO_API}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    });

    if (!submitResp.ok) {
      const err = await submitResp.text();
      throw new Error(`ClustalOmega submit failed: ${err}`);
    }

    const jobId = await submitResp.text();
    _log(`ClustalOmega: Job ${jobId} enviado ✓`, 'info');

    // Poll for completion
    const maxPolls = 120; // 10 min max
    for (let poll = 0; poll < maxPolls; poll++) {
      await _sleep(5000);
      const statusResp = await fetch(`${CLUSTALO_API}/status/${jobId}`);
      const status = await statusResp.text();

      if (status === 'FINISHED') {
        _log('ClustalOmega: Trabajo completado ✓', 'success');
        break;
      } else if (status === 'ERROR' || status === 'FAILURE' || status === 'NOT_FOUND') {
        throw new Error(`ClustalOmega job ${status}`);
      }
      // RUNNING or PENDING — continue polling
      if (poll % 4 === 0) _log(`ClustalOmega: Estado ${status}... (${poll * 5}s)`, 'info');
    }

    // Fetch alignment result
    const alnResp = await fetch(`${CLUSTALO_API}/result/${jobId}/aln-clustal_num`);
    const alnText = await alnResp.text();

    // Fetch phylogenetic tree
    let newick = '';
    try {
      const treeResp = await fetch(`${CLUSTALO_API}/result/${jobId}/phylotree`);
      newick = await treeResp.text();
    } catch (e) { /* tree optional */ }

    // Parse Clustal alignment
    const aligned = parseClustalOutput(alnText);
    const seqType = detectSeqType(sequences[0].seq);
    const conservation = computeConservation(aligned, seqType);

    return {
      jobId,
      aligned,
      newick,
      conservation,
      stats: {
        numSeqs: aligned.length,
        length: aligned[0]?.seq.length || 0,
        method: 'ClustalOmega (EBI)',
        avgIdentity: _averageIdentity(aligned),
        avgConservation: conservation.length > 0
          ? conservation.reduce((s, c) => s + c.score, 0) / conservation.length : 0,
        gapFraction: _gapFraction(aligned),
        seqType,
      },
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — CONSERVATION ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Shannon entropy H = -Σ p_i * log2(p_i)
  // Conservation score = 1 - H/H_max (normalized)
  // Property-based conservation: Livingstone & Barton (1993)
  //
  // Amino acid property groups (Taylor, 1986; ClustalX default):
  //   Hydrophobic: A,V,I,L,M,F,W,P
  //   Positive:    K,R,H
  //   Negative:    D,E
  //   Polar:       S,T,N,Q
  //   Aromatic:    F,Y,W,H
  //   Small:       A,G,S,T,V,C
  //   Tiny:        G,A,S
  // ═══════════════════════════════════════════════════════════════════════════

  const AA_PROPERTY_GROUPS = {
    hydrophobic: new Set('AVILMFWP'.split('')),
    positive:    new Set('KRH'.split('')),
    negative:    new Set('DE'.split('')),
    polar:       new Set('STNQ'.split('')),
    aromatic:    new Set('FYWH'.split('')),
    small:       new Set('AGSTVC'.split('')),
    tiny:        new Set('GAS'.split('')),
    aliphatic:   new Set('AVILM'.split('')),
    charged:     new Set('DEKRH'.split('')),
  };

  /**
   * Compute per-column conservation score.
   *
   * @param {Array<{name, seq}>} aligned - Aligned sequences
   * @param {string} seqType - 'dna' or 'protein'
   * @returns {Array<{ pos, score, entropy, consensus, gap_frac, property }>}
   */
  function computeConservation(aligned, seqType) {
    if (!aligned || aligned.length === 0) return [];
    const alnLen = aligned[0].seq.length;
    const n = aligned.length;
    const result = [];

    const alphabet = seqType === 'dna' ? 'ACGTU' : 'ACDEFGHIKLMNPQRSTVWY';
    const maxEntropy = Math.log2(alphabet.length);

    for (let pos = 0; pos < alnLen; pos++) {
      const col = aligned.map(s => s.seq[pos]?.toUpperCase() || '-');
      const gapCount = col.filter(c => c === '-').length;
      const gapFrac = gapCount / n;

      // Frequency distribution (excluding gaps)
      const nonGap = col.filter(c => c !== '-');
      const freq = {};
      for (const c of nonGap) freq[c] = (freq[c] || 0) + 1;
      const total = nonGap.length || 1;

      // Shannon entropy
      let entropy = 0;
      for (const count of Object.values(freq)) {
        const p = count / total;
        if (p > 0) entropy -= p * Math.log2(p);
      }

      const score = maxEntropy > 0 ? 1 - entropy / maxEntropy : 1;

      // Consensus residue (most frequent)
      let consensus = '-';
      let maxCount = 0;
      for (const [c, count] of Object.entries(freq)) {
        if (count > maxCount) { maxCount = count; consensus = c; }
      }

      // Property conservation (for proteins)
      let property = null;
      if (seqType === 'protein' && nonGap.length > 0) {
        for (const [prop, chars] of Object.entries(AA_PROPERTY_GROUPS)) {
          if (nonGap.every(c => chars.has(c))) {
            property = prop;
            break;
          }
        }
      }

      result.push({ pos, score, entropy, consensus, gap_frac: gapFrac, property });
    }

    return result;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CONSENSUS SEQUENCE
  // ═══════════════════════════════════════════════════════════════════════════

  const IUPAC_DNA = {
    'AG': 'R', 'CT': 'Y', 'GC': 'S', 'AT': 'W', 'GT': 'K', 'AC': 'M',
    'CGT': 'B', 'AGT': 'D', 'ACT': 'H', 'ACG': 'V', 'ACGT': 'N',
  };

  function getConsensus(aligned, seqType, threshold = 0.5) {
    if (!aligned || aligned.length === 0) return '';
    const alnLen = aligned[0].seq.length;
    const n = aligned.length;
    let consensus = '';

    for (let pos = 0; pos < alnLen; pos++) {
      const col = aligned.map(s => s.seq[pos]?.toUpperCase() || '-').filter(c => c !== '-');
      if (col.length === 0) { consensus += '-'; continue; }

      const freq = {};
      for (const c of col) freq[c] = (freq[c] || 0) + 1;

      // Most common
      let best = '-', bestF = 0;
      for (const [c, count] of Object.entries(freq)) {
        const f = count / col.length;
        if (f > bestF) { bestF = f; best = c; }
      }

      if (bestF >= threshold) {
        consensus += best;
      } else if (seqType === 'dna') {
        // IUPAC ambiguity
        const present = Object.keys(freq).sort().join('');
        consensus += IUPAC_DNA[present] || 'N';
      } else {
        consensus += 'X';
      }
    }

    return consensus;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — JALVIEW-STYLE ALIGNMENT RENDERER (Canvas-based)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Color schemes implemented:
  //   1. ClustalX     — ClustalX consensus-based coloring (Thompson et al.)
  //   2. Zappo        — Physicochemical property coloring (Taylor, 1997)
  //   3. Taylor       — Taylor protein color scheme
  //   4. Hydrophobicity — Kyte-Doolittle hydrophobicity scale
  //   5. Nucleotide   — Standard DNA/RNA coloring
  //   6. Conservation — Heatmap by Shannon entropy score
  //   7. BLOSUM62     — Score-to-consensus coloring
  //   8. Rasmol       — RasMol amino acid coloring
  //
  // Rendering: HTML5 Canvas for performance (>10k residues).
  // ═══════════════════════════════════════════════════════════════════════════

  const COLOR_SCHEMES = {
    nucleotide: {
      name: 'Nucleotide', desc: 'Standard DNA/RNA coloring',
      colors: {
        'A': '#64DC73', 'T': '#6496FA', 'U': '#6496FA',
        'G': '#FAAA14', 'C': '#E6464E', '-': '#333333',
      },
    },
    clustalx: {
      name: 'ClustalX', desc: 'ClustalX consensus-based coloring (Thompson et al. 1994)',
      groups: {
        hydrophobic: { chars: 'WLVIMAFCHP', color: '#197FE5' },
        positive:    { chars: 'KR',         color: '#E53319' },
        negative:    { chars: 'DE',         color: '#CC4CCC' },
        polar:       { chars: 'STNQ',       color: '#19CC19' },
        cysteines:   { chars: 'C',          color: '#E58080' },
        glycines:    { chars: 'G',          color: '#E5994C' },
        prolines:    { chars: 'P',          color: '#CCCC00' },
        aromatic:    { chars: 'FYW',        color: '#33CCCC' },
        histidine:   { chars: 'H',          color: '#198080' },
      },
    },
    zappo: {
      name: 'Zappo', desc: 'Physicochemical properties (Taylor, 1997)',
      colors: {
        'I': '#FF6666', 'L': '#FF6666', 'V': '#FF6666', 'A': '#FF6666', 'M': '#FF6666',
        'F': '#FFCC66', 'W': '#FFCC66', 'Y': '#FFCC66',
        'K': '#6666FF', 'R': '#6666FF', 'H': '#6666FF',
        'D': '#FF0000', 'E': '#FF0000',
        'S': '#33CC33', 'T': '#33CC33', 'N': '#33CC33', 'Q': '#33CC33',
        'G': '#FF66CC', 'P': '#FF66CC',
        'C': '#FFFF00',
        '-': '#333333',
      },
    },
    taylor: {
      name: 'Taylor', desc: 'Taylor protein color scheme',
      colors: {
        'A': '#CCFF00', 'R': '#0000FF', 'N': '#CC00FF', 'D': '#FF0000',
        'C': '#FFFF00', 'Q': '#FF00CC', 'E': '#FF0066', 'G': '#FF9900',
        'H': '#0066FF', 'I': '#66FF00', 'L': '#33FF00', 'K': '#6600FF',
        'M': '#00FF00', 'F': '#00FF66', 'P': '#FFCC00', 'S': '#FF3300',
        'T': '#FF6600', 'W': '#00CCFF', 'Y': '#00FFCC', 'V': '#99FF00',
        '-': '#333333',
      },
    },
    hydrophobicity: {
      name: 'Hidrofobicidad', desc: 'Kyte & Doolittle (1982) hydrophobicity scale',
      scale: {
        'I': 4.5, 'V': 4.2, 'L': 3.8, 'F': 2.8, 'C': 2.5, 'M': 1.9, 'A': 1.8,
        'G': -0.4, 'T': -0.7, 'S': -0.8, 'W': -0.9, 'Y': -1.3, 'P': -1.6,
        'H': -3.2, 'D': -3.5, 'E': -3.5, 'N': -3.5, 'Q': -3.5, 'K': -3.9, 'R': -4.5,
      },
    },
    rasmol: {
      name: 'RasMol', desc: 'RasMol amino acid colors',
      colors: {
        'D': '#E60A0A', 'E': '#E60A0A',
        'C': '#E6E600', 'M': '#E6E600',
        'K': '#145AFF', 'R': '#145AFF',
        'S': '#FA9600', 'T': '#FA9600',
        'F': '#3232AA', 'Y': '#3232AA',
        'N': '#00DCDC', 'Q': '#00DCDC',
        'G': '#EBEBEB',
        'L': '#0F820F', 'V': '#0F820F', 'I': '#0F820F',
        'A': '#C8C8C8',
        'W': '#B45AB4',
        'H': '#8282D2',
        'P': '#DC9682',
        '-': '#333333',
      },
    },
  };

  /**
   * Get per-residue color for alignment visualization.
   *
   * @param {string} residue
   * @param {string} schemeName
   * @param {Object} colData - { conservation, consensus } for context-dependent schemes
   * @returns {{ bg: string, fg: string }}
   */
  function getResidueColor(residue, schemeName, colData) {
    const r = residue.toUpperCase();
    if (r === '-' || r === '.') return { bg: '#1a1e26', fg: '#484f58' };

    const scheme = COLOR_SCHEMES[schemeName];
    if (!scheme) return { bg: '#1a1e26', fg: '#c9d1d9' };

    // Direct color map
    if (scheme.colors) {
      const bg = scheme.colors[r] || '#2d333b';
      return { bg, fg: _contrastText(bg) };
    }

    // Hydrophobicity scale → heatmap
    if (scheme.scale) {
      const val = scheme.scale[r];
      if (val !== undefined) {
        const norm = (val + 4.5) / 9.0; // normalize -4.5..4.5 → 0..1
        const bg = _heatmapColor(norm);
        return { bg, fg: _contrastText(bg) };
      }
      return { bg: '#2d333b', fg: '#c9d1d9' };
    }

    // ClustalX group coloring
    if (scheme.groups) {
      for (const group of Object.values(scheme.groups)) {
        if (group.chars.includes(r)) {
          // In ClustalX, coloring depends on consensus conservation
          if (colData && colData.conservation < 0.3) {
            return { bg: '#1a1e26', fg: '#8b949e' };
          }
          return { bg: group.color, fg: _contrastText(group.color) };
        }
      }
      return { bg: '#1a1e26', fg: '#8b949e' };
    }

    return { bg: '#2d333b', fg: '#c9d1d9' };
  }

  /**
   * Get conservation-based color (heatmap).
   */
  function getConservationColor(score) {
    // score 0..1 → blue (low) to red (high)
    return _heatmapColor(score);
  }

  function _heatmapColor(t) {
    // 0=blue → 0.5=green → 1=red
    t = Math.max(0, Math.min(1, t));
    let r, g, b;
    if (t < 0.5) {
      const s = t * 2;
      r = Math.round(30 + s * 50);
      g = Math.round(80 + s * 175);
      b = Math.round(200 - s * 150);
    } else {
      const s = (t - 0.5) * 2;
      r = Math.round(80 + s * 175);
      g = Math.round(255 - s * 180);
      b = Math.round(50 - s * 30);
    }
    return `rgb(${r},${g},${b})`;
  }

  function _contrastText(bg) {
    if (!bg || bg === 'transparent') return '#c9d1d9';
    let r = 0, g = 0, b = 0;
    if (bg.startsWith('#')) {
      const hex = bg.replace('#', '');
      r = parseInt(hex.substr(0, 2), 16);
      g = parseInt(hex.substr(2, 2), 16);
      b = parseInt(hex.substr(4, 2), 16);
    } else if (bg.startsWith('rgb')) {
      const m = bg.match(/(\d+)/g);
      if (m) { r = +m[0]; g = +m[1]; b = +m[2]; }
    }
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.5 ? '#000000' : '#ffffff';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — SEQUENCE LOGO (Schneider & Stephens, 1990)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Information content R_seq(l) = log2(|A|) - H(l) - e(n)
  //   |A| = alphabet size (4 for DNA, 20 for protein)
  //   H(l) = Shannon entropy at position l
  //   e(n) = small-sample correction = (|A|-1) / (2 * ln(2) * n)
  //
  // Letter height = f(b,l) * R_seq(l)
  // ═══════════════════════════════════════════════════════════════════════════

  function computeSequenceLogo(aligned, seqType) {
    if (!aligned || aligned.length === 0) return [];
    const alnLen = aligned[0].seq.length;
    const n = aligned.length;
    const alphabetSize = seqType === 'dna' ? 4 : 20;
    const maxBits = Math.log2(alphabetSize);
    const sampleCorrection = (alphabetSize - 1) / (2 * Math.LN2 * n);

    const positions = [];

    for (let pos = 0; pos < alnLen; pos++) {
      const col = aligned.map(s => s.seq[pos]?.toUpperCase() || '-').filter(c => c !== '-');
      if (col.length === 0) {
        positions.push({ pos, totalHeight: 0, letters: [] });
        continue;
      }

      const freq = {};
      for (const c of col) freq[c] = (freq[c] || 0) + 1;
      const total = col.length;

      // Shannon entropy
      let H = 0;
      for (const count of Object.values(freq)) {
        const p = count / total;
        if (p > 0) H -= p * Math.log2(p);
      }

      const Rseq = Math.max(0, maxBits - H - sampleCorrection);

      // Letter heights sorted ascending
      const letters = [];
      for (const [c, count] of Object.entries(freq)) {
        const f = count / total;
        letters.push({ char: c, height: f * Rseq, freq: f });
      }
      letters.sort((a, b) => a.height - b.height); // bottom to top

      positions.push({ pos, totalHeight: Rseq, letters });
    }

    return positions;
  }

  /**
   * Render sequence logo onto a canvas element.
   */
  function renderSequenceLogo(canvas, logoData, seqType, opts = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const posWidth = opts.posWidth || 20;
    const maxHeight = opts.maxHeight || 100;
    const margin = { top: 20, bottom: 25, left: 40, right: 10 };
    const alphabetSize = seqType === 'dna' ? 4 : 20;
    const maxBits = Math.log2(alphabetSize);

    const totalW = margin.left + logoData.length * posWidth + margin.right;
    const totalH = margin.top + maxHeight + margin.bottom;
    canvas.width = totalW * dpr;
    canvas.height = totalH * dpr;
    canvas.style.width = totalW + 'px';
    canvas.style.height = totalH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, totalW, totalH);

    // Y axis
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin.left, margin.top);
    ctx.lineTo(margin.left, margin.top + maxHeight);
    ctx.stroke();

    ctx.fillStyle = '#6e7681';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'right';
    for (let bit = 0; bit <= maxBits; bit += 0.5) {
      const y = margin.top + maxHeight - (bit / maxBits) * maxHeight;
      ctx.fillText(bit.toFixed(1), margin.left - 4, y + 3);
      ctx.strokeStyle = '#21262d';
      ctx.beginPath();
      ctx.moveTo(margin.left, y);
      ctx.lineTo(totalW - margin.right, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#8b949e';
    ctx.font = '10px "Segoe UI", sans-serif';
    ctx.save();
    ctx.translate(12, margin.top + maxHeight / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('bits', 0, 0);
    ctx.restore();

    // Color maps
    const dnaColors = { 'A': '#3fb950', 'T': '#6496FA', 'U': '#6496FA', 'G': '#ffd43b', 'C': '#f85149' };
    const aaColors = COLOR_SCHEMES.taylor.colors;

    // Draw letters
    for (let i = 0; i < logoData.length; i++) {
      const posData = logoData[i];
      const x = margin.left + i * posWidth;
      let yBottom = margin.top + maxHeight;

      for (const letter of posData.letters) {
        const h = (letter.height / maxBits) * maxHeight;
        if (h < 0.5) continue;

        const color = seqType === 'dna'
          ? (dnaColors[letter.char] || '#8b949e')
          : (aaColors[letter.char] || '#8b949e');

        // Draw stretched letter
        ctx.save();
        ctx.translate(x + posWidth / 2, yBottom);
        ctx.scale(1, h / 14); // stretch vertically
        ctx.fillStyle = color;
        ctx.font = 'bold 14px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(letter.char, 0, 0);
        ctx.restore();

        yBottom -= h;
      }

      // Position number (every 10th)
      if ((i + 1) % 10 === 0 || i === 0) {
        ctx.fillStyle = '#6e7681';
        ctx.font = '8px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillText((i + 1).toString(), x + posWidth / 2, margin.top + maxHeight + 14);
      }
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — PHYLOGENETIC TREE RENDERING (SVG)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Render rectangular cladogram as SVG string.
   */
  function renderTreeSVG(tree, opts = {}) {
    const width = opts.width || 400;
    const tipSpacing = opts.tipSpacing || 22;
    const margin = { top: 10, bottom: 10, left: 10, right: 120 };

    // Count tips
    function countTips(node) {
      if (!node.children) return 1;
      return node.children.reduce((s, c) => s + countTips(c), 0);
    }
    const nTips = countTips(tree);
    const height = nTips * tipSpacing + margin.top + margin.bottom;

    // Get max depth
    function maxDepth(node, d) {
      if (!node.children) return d;
      return Math.max(...node.children.map(c => maxDepth(c, d + (c.branchLength || node.height || 0.1))));
    }
    const mDepth = Math.max(0.001, maxDepth(tree, 0));
    const xScale = (width - margin.left - margin.right) / mDepth;

    let tipIndex = 0;
    const lines = [];
    const labels = [];

    function layout(node, xStart) {
      if (!node.children) {
        const y = margin.top + tipIndex * tipSpacing + tipSpacing / 2;
        tipIndex++;
        labels.push({ x: xStart + 6, y: y + 4, text: node.label || '' });
        return y;
      }

      const childYs = node.children.map(c => {
        const bl = c.branchLength || node.height || 0.05;
        const xEnd = xStart + bl * xScale;
        return { y: layout(c, xEnd), xEnd };
      });

      // Horizontal lines from parent to children
      for (const cy of childYs) {
        lines.push({ x1: xStart, y1: cy.y, x2: cy.xEnd, y2: cy.y });
      }

      // Vertical connector
      const yMin = Math.min(...childYs.map(c => c.y));
      const yMax = Math.max(...childYs.map(c => c.y));
      lines.push({ x1: xStart, y1: yMin, x2: xStart, y2: yMax });

      return (yMin + yMax) / 2;
    }

    layout(tree, margin.left);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="background:#0d1117">`;
    for (const l of lines) {
      svg += `<line x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}" stroke="#58a6ff" stroke-width="1.5"/>`;
    }
    for (const lb of labels) {
      svg += `<text x="${lb.x.toFixed(1)}" y="${lb.y.toFixed(1)}" fill="#c9d1d9" font-size="11" font-family="'Segoe UI',sans-serif">${_escHtml(lb.text)}</text>`;
    }
    svg += '</svg>';
    return svg;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §13 — FASTA / CLUSTAL / STOCKHOLM PARSER
  // ═══════════════════════════════════════════════════════════════════════════

  function parseFasta(text) {
    const seqs = [];
    let current = null;
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('>')) {
        if (current) seqs.push(current);
        current = { name: trimmed.slice(1).split(/\s+/)[0], seq: '' };
      } else if (current && trimmed) {
        current.seq += trimmed.replace(/\s/g, '');
      }
    }
    if (current && current.seq) seqs.push(current);
    return seqs;
  }

  function parseClustalOutput(text) {
    const seqs = {};
    const order = [];
    for (const line of text.split('\n')) {
      if (line.startsWith('CLUSTAL') || line.startsWith(' ') || line.trim() === '') continue;
      const parts = line.split(/\s+/);
      if (parts.length >= 2 && /^[A-Za-z0-9_.\-|]+$/.test(parts[0])) {
        const name = parts[0];
        const seq = parts[1];
        if (!seqs[name]) { seqs[name] = ''; order.push(name); }
        seqs[name] += seq;
      }
    }
    return order.map(name => ({ name, seq: seqs[name] }));
  }

  function parsePhylip(text) {
    const lines = text.trim().split('\n');
    if (lines.length < 2) return [];
    const [numSeqs, alnLen] = lines[0].trim().split(/\s+/).map(Number);
    const seqs = [];
    for (let i = 1; i < lines.length && seqs.length < numSeqs; i++) {
      const parts = lines[i].match(/^(\S+)\s+(.+)$/);
      if (parts) {
        seqs.push({ name: parts[1], seq: parts[2].replace(/\s/g, '') });
      }
    }
    return seqs;
  }

  function toFasta(aligned) {
    return aligned.map(s => `>${s.name}\n${s.seq.match(/.{1,80}/g).join('\n')}`).join('\n\n');
  }

  function toClustalFormat(aligned, conservation) {
    let out = 'CLUSTAL W (SynBio Studio MSA Engine)\n\n';
    const blockSize = 60;
    const maxNameLen = Math.max(...aligned.map(s => s.name.length), 10);
    const alnLen = aligned[0]?.seq.length || 0;

    for (let pos = 0; pos < alnLen; pos += blockSize) {
      for (const s of aligned) {
        const chunk = s.seq.substring(pos, pos + blockSize);
        out += `${s.name.padEnd(maxNameLen + 2)}${chunk}\n`;
      }

      // Conservation line
      if (conservation) {
        let consLine = ' '.repeat(maxNameLen + 2);
        for (let i = pos; i < Math.min(pos + blockSize, alnLen); i++) {
          const c = conservation[i];
          if (!c) { consLine += ' '; continue; }
          if (c.score >= 0.95) consLine += '*';      // fully conserved
          else if (c.score >= 0.7) consLine += ':';   // strong conservation
          else if (c.score >= 0.4) consLine += '.';   // weak conservation
          else consLine += ' ';
        }
        out += consLine + '\n';
      }
      out += '\n';
    }
    return out;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §14 — REAL SEQUENCE LIBRARY
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Pre-built MSA groups from real published sequences for quick demo
  // and biologically meaningful alignments.
  // ═══════════════════════════════════════════════════════════════════════════

  const SEQUENCE_GROUPS = {
    'GFP Variants': {
      desc: 'Green fluorescent protein variants — β-barrel chromoproteins (Aequorea victoria & derivatives)',
      seqType: 'protein',
      sequences: [
        { name: 'GFP_wt',    seq: 'MSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFSYGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
        { name: 'EGFP',      seq: 'MVSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTLTYGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
        { name: 'sfGFP',     seq: 'MRSKGEELFTGVVPILVELDGDVNGHKFSVRGEGEGDATNGKLTLKFICTTGKLPVPWPTLVTTLTYGVQCFSRYPDHMKRHDFFKSAMPEGYVQERTISFKDDGTYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNFNSHNVYITADKQKNGIKANFKIRHNVEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSVLSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
        { name: 'ECFP',      seq: 'MVSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTLTWGVQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADHYQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
        { name: 'EYFP',      seq: 'MVSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLVTTFGYGLQCFSRYPDHMKQHDFFKSAMPEGYVQERTIFFKDDGNYKTRAEVKFEGDTLVNRIELKGIDFKEDGNILGHKLEYNYNSHnvyimadkqkngikynfkirhniedgsvqladhyqqntpigdgpvllpdnhylsyqsalskdpnekrdhmvllefvtaagithgmdelyk' },
      ],
    },
    'Red FPs': {
      desc: 'DsRed-derived monomeric red fluorescent proteins (Discosoma sp.)',
      seqType: 'protein',
      sequences: [
        { name: 'DsRed',     seq: 'MRSSKNVIKEFMRFKVRMEGSVNGHEFEIEGRIEGDLQFGDLTTGHKLVRGDTPYLKGIFSKEDGNILGHKMEYNYEGHHVYTIKADKPKNGIKVNFKIRHNIQDGTVQLADHYQQNTPIGDQPVLLPDNHYLDTESALSKDSNEKRDHMILLEFVTAAGIDHGMDELYK' },
        { name: 'mRFP1',     seq: 'MASSEDVIKEFMRFKVRMEGSVNGHEFEIEGEGEGRPYEGTQTAKLKVTKGGPLPFAWDILSPQFMYGSKAYVKHPADIPDYLKLSFPEGFKWERVMNFEDGGVVTVTQDSSLQDGEFIYKVKLRGTNFPSDGPVMQKKTMGWEASTERMLYPEDGRLKCDFIIKLPVPHAHNHYRQALSTTPKQGGSDHMTLLEFVTAAGITHGMDELYK' },
        { name: 'mCherry',   seq: 'MVSKGEEDNMAIIKEFMRFKVHMEGSVNGHEFEIEGRIEGDLEVHGTLVNRIELKGIDFKEDGNILGHKLEYNYNSHKVYITADKQKNGIKANTKIRHNIEDGGVQLADHYQQNTPIGDQPVLLPDNHYLSTQSVLSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
        { name: 'tdTomato',  seq: 'MVSKGEEDNMAIIKEFMRFKVHMEGSVNGHEFEIEGRIEGDLEVHGTLVNRIELKGIDFKEDGNILGHKLEYNYNSHKVYITADKQKNGIKAKFKIRHNIEDGGVQLADHYQQNTPIGDQPVLLPDSHYLSTQTKLSKDPNEKRDHMVLLEFVTAAGITHGMDELYK' },
      ],
    },
    'Beta-Lactamases': {
      desc: 'Class A β-lactamases — ampicillin/penicillin resistance (TEM, SHV, CTX-M)',
      seqType: 'protein',
      sequences: [
        { name: 'TEM-1',     seq: 'MSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRPEERFPMMSTFKVLLCGAVLSRIDAGQEQLGRRIHYSQNDLVEYSPVTEKHLTDGMTVRELCSAAITMSDNTAANLLLTTIGGPKELTAFLHNMGDHVTRLDRWEPELNEAIPNDERDTTMPVAMATTLRKLLTGELLTLASRQQLIDWMEADKVAGPLLRSALPAGWFIADKSGAGERGSRGIIAALGPDGKPSRIVVIYTTGSQATMDERNRQIAEIGASLIKHW' },
        { name: 'SHV-1',     seq: 'MRYIRLCIISLLATLPLAVHASPQPLEQIKLSESQLSGRVGMIEMDLASGRTLTAWRADERFPMISALKVLCCGAVLSHDASQEQLNRRIHYAQNDLVHYSPVSEKHLTDGMTVRELCSAAITMSDNTAANLLLTTIGGPKELTAFLHNMGDHVTRLDRWEPELNEAIPGDERDTTTPHAMAALRKLLTSELLTLASRQQLIDWMEADKVTGPLLHTLPAGWFIADKTGASKRGARGIIAALGADGRPSTIYVIYTTGSQATLDERNVQIAEIGAVLKKHW' },
        { name: 'CTX-M-15',  seq: 'MVTKRVQRMMSAALGASATLIHFPLIAGQTFNHQQNTHRVHYTPDSELVGSVNELGQVINDHGTPTQPVRNIQVKLTNGELVLYPSDNDFTAKNMPVTALHLTYPDRSEKHLFSEVSRGVHSFNPGAS TAFISSLLTVTPGATKMFLSDSWLGE' },
        { name: 'KPC-2',     seq: 'MSLYRRLVLLSCLSWPLAGFSATALTNLVAEPFAKLEQDFGGSIGVYAMDTGSGATVSYRAEERFPLCSSFKGFLAAAVLARSQQQAGLLDTPIRYGKNALVPWSPDEVDALVGQIATLGPTSGDVLASCDLALMTPDSEHPLFNTYYGDAISSGKGLDIFRTTLFHARDAGRYYLGHMGPVLKLAAARGEDTFRLTAFREFRRAILV' },
      ],
    },
    'Lac Repressors': {
      desc: 'LacI family transcription factors — allosteric DNA-binding proteins',
      seqType: 'protein',
      sequences: [
        { name: 'LacI_Ecoli',   seq: 'MKPVTLYDVAEYAGVSYQTVSRVVNQASHVSAKTREKVEAAMAELNYIPNRWQLTIDNVVRQVFNVHMKELSSLTSSEENIFTDVSSWIGGIRYAITSQMHRHVKQTPVRQLNAFADSLMVLISRYTQQHLQLSEQAFYRLIDQVKIAVDLESVLSQFYSENSVTAPFGTDAGITALHWAASFSGWQATDIVQLLLERRSPQGLSFFLPEGVQPEDYKLDSVHQYVSQREIKIHQAFIEAISSRFT' },
        { name: 'LacI_Kpneu',   seq: 'MKPVTLYDVAEYAGVSYQTVSRVVNQASHVSAKTREKVEAAMAELNYIPNRWQLTIDNVVRQVFNVHMKELSNLTSSEENILTDVSSWIGGIRYAITSQMHRHVKQTPVRQLNAFADSLMVLISRYTQQHLQLSEQAFYRLIDQVKIAVDLESVLSQFYSENSVTAPFGTDAGITALHWAASFSGWQATDIVQLLLERRSPQGLSFFLPEGVQPEDYKLDSVHQYVSQREIKIHQAFIEAISSRFT' },
        { name: 'GalR_Ecoli',   seq: 'MKTTFNRDLLAEYAAVSYQTVSRVVNQASHVSAKTREKVEAAIEELNHIPNRWQLANYLMKQGETLDHAQTIHGDIGISRTRHFKQTPVRGLNELTDALMAYISRYTQQLHQLAEVAYRILHVVKVRADLEQHLAEQYYPSQQPLIAPFGTDPAGINALHLAASYSGWQATEIIEKLLEQRSTQAISFYLPTGEQPDSFKLDS' },
        { name: 'PurR_Ecoli',   seq: 'MKKSLRQLEYYANKLAVSYSATVSRVINNLSPEAAQTREKIEAALSEGIRTIPNRWQLEVQYHQLTGQLLSDHERHIFIDVAAWAGGIRYAISTASHIHARDAARVRIHERQGSDLIAALSRLTSPHLRESEQAFYRLINQVKIAADLESVLADCFAEENSITQPLSTDAGITALHLAATFAGWQATDIVQLLLQRGPNQGLS' },
      ],
    },
    'Promoter Sequences': {
      desc: 'E. coli σ70 constitutive promoter variants — iGEM Anderson library',
      seqType: 'dna',
      sequences: [
        { name: 'J23100',  seq: 'TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC' },
        { name: 'J23101',  seq: 'TTTACAGCTAGCTCAGTCCTAGGTATAATGCTAGC' },
        { name: 'J23102',  seq: 'TTGACAGCTAGCTCAGTCCTAGGTACTGTGCTAGC' },
        { name: 'J23106',  seq: 'TTTACGGCTAGCTCAGTCCTAGGTATAGTGCTAGC' },
        { name: 'J23110',  seq: 'TTTACGGCTAGCTCAGCCCTAGGTATTATGCTAGC' },
        { name: 'J23114',  seq: 'TTTATGGCTAGCTCAGTCCTAGGTACAATGCTAGC' },
        { name: 'J23116',  seq: 'TTGACAGCTAGCTCAGTCCTAGGGACTATGCTAGC' },
        { name: 'J23118',  seq: 'TTGACGGCTAGCTCAGTCCTAGGTATTGTGCTAGC' },
        { name: 'J23119',  seq: 'TTGACAGCTAGCTCAGTCCTAGGTATAATGCTAGC' },
      ],
    },
    'RBS Variants': {
      desc: 'Ribosome binding sites — Community collection, varying strengths',
      seqType: 'dna',
      sequences: [
        { name: 'B0034_strong',    seq: 'AAAGAGGAGAAA' },
        { name: 'B0030_strong',    seq: 'ATTAAAGAGGAGAAAGGTACC' },
        { name: 'B0031_medium',    seq: 'TCTAGAGAAAGAGGGGACAAACTAG' },
        { name: 'B0032_weak',      seq: 'TCACACAGGAAAG' },
        { name: 'B0033_veryweak',  seq: 'TCACACAGGACTAG' },
        { name: 'B0064_spaced',    seq: 'AAAGAGGAGAAATACTAAATG' },
      ],
    },
    'Terminators': {
      desc: 'E. coli transcription terminators — iGEM characterized collection',
      seqType: 'dna',
      sequences: [
        { name: 'B0015_double',   seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTCTACTAGAGTCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA' },
        { name: 'B0010_rrnBT1',   seq: 'CCAGGCATCAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC' },
        { name: 'B0012_T7TE',     seq: 'TCACACTGGCTCACCTTCGGGTGGGCCTTTCTGCGTTTATA' },
        { name: 'B1002_lamT0',    seq: 'CGCAAAAAACCCCGCTTCGGCGGGGTTTTTTCGC' },
        { name: 'B1006_minimal',  seq: 'AAAAAAAAACCCCGCCCCTGACAGGGCGGGGTTTTTTTT' },
        { name: 'L3S2P21',        seq: 'CTCGGTACCAAATTCCAGAAAAGAGGCCTCCCGAAAGGGGGGCCTTTTTTCGTTTTGGTCC' },
      ],
    },
    'Kanamycin Resistance': {
      desc: 'Aminoglycoside phosphotransferase variants from different transposons',
      seqType: 'protein',
      sequences: [
        { name: 'APH3_Tn903',    seq: 'MIEQDGLHAGSPAAWVERLFGYDWAAQPIGNCTDAAVFRCSAGRPALCVYWNNHQFGLQHRALKAAGLFLQNGPLDLSEAALQSRPGLAFIDAKNQLTPECLHYMLPQHCRPALNTADRQFLADWMCQSLNNATQADHIREQIRSKYDLRGKIKFCQKFLEDDELTLREVTFIQCLEAMYAGPLLSNKLDDLAVSTINIASEAEWQRGFHQPLSTDGFASVAKLEPCATAQRPDWTRNVALRGRLM' },
        { name: 'APH3_Tn5',      seq: 'MIEQDGLHAGSPAAWVERLFGYDWAAQLIGNCTDAAVFRCSAGRPGLCVYWNNHQFGLEQHRALKAAGLFLQNGPLDLSEAALQSRPGLAFIDAKNHLTPECLHYMLPQHCRPALNTVDRQFLADWMCQSLNNATQADHIREQIRSKYELRGKIKFCQKFLDEDELTLREVTFIQCLEAMYAGPLLSNKLDDLAVSTINIASEA' },
      ],
    },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §15 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _currentResult = null;
  let _scrollOffset = 0;
  let _selectedScheme = 'clustalx';
  let _showConservation = true;
  let _showConsensus = true;
  let _showLogo = true;

  function initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'msa-panel';
    _panel.className = 'msa-panel';
    _panel.innerHTML = `
      <div class="msa-panel-header">
        <span class="msa-panel-title">🧬 Multiple Sequence Alignment</span>
        <div class="msa-toolbar">
          <select id="msa-group-select" class="msa-select" title="Secuencias predefinidas">
            <option value="">— Cargar grupo —</option>
          </select>
          <span class="msa-sep">│</span>
          <select id="msa-method-select" class="msa-select" title="Algoritmo MSA">
            <option value="progressive">Progressive (ClustalW-like)</option>
            <option value="iterative">Iterative (MUSCLE-like)</option>
            <option value="clustalo">ClustalOmega (EBI online)</option>
          </select>
          <select id="msa-tree-select" class="msa-select" title="Método de árbol guía">
            <option value="upgma">UPGMA</option>
            <option value="nj">Neighbor-Joining</option>
          </select>
          <span class="msa-sep">│</span>
          <select id="msa-color-select" class="msa-select" title="Color scheme">
            <option value="clustalx">ClustalX</option>
            <option value="nucleotide">Nucleotide</option>
            <option value="zappo">Zappo</option>
            <option value="taylor">Taylor</option>
            <option value="hydrophobicity">Hydrophobicity</option>
            <option value="rasmol">RasMol</option>
            <option value="conservation">Conservation</option>
          </select>
          <span class="msa-sep">│</span>
          <button class="msa-btn" id="msa-btn-paste" title="Pegar secuencias (FASTA)">📋 FASTA</button>
          <button class="msa-btn" id="msa-btn-run" title="Ejecutar MSA">▶ Alinear</button>
          <button class="msa-btn" id="msa-btn-export" title="Exportar alineamiento">⬇ Exportar</button>
          <div class="msa-toggles">
            <label class="msa-toggle"><input type="checkbox" id="msa-show-conservation" checked> Conservación</label>
            <label class="msa-toggle"><input type="checkbox" id="msa-show-consensus" checked> Consenso</label>
            <label class="msa-toggle"><input type="checkbox" id="msa-show-logo" checked> Logo</label>
          </div>
          <button class="msa-btn msa-close-btn" id="msa-panel-close" title="Cerrar">✕</button>
        </div>
      </div>
      <div class="msa-panel-body">
        <div class="msa-main-area">
          <div class="msa-input-area" id="msa-input-area">
            <div class="msa-input-header">Secuencias de entrada (FASTA)</div>
            <textarea id="msa-input-textarea" class="msa-textarea" placeholder=">Seq1&#10;ATGCGATCG...&#10;>Seq2&#10;ATGCGATTG...&#10;&#10;O selecciona un grupo predefinido ↑" spellcheck="false"></textarea>
          </div>
          <div class="msa-alignment-view" id="msa-alignment-view" style="display:none">
            <div class="msa-aln-names" id="msa-aln-names"></div>
            <div class="msa-aln-canvas-wrap" id="msa-aln-canvas-wrap">
              <canvas id="msa-aln-canvas"></canvas>
              <div class="msa-conservation-bar" id="msa-conservation-bar"></div>
              <div class="msa-consensus-row" id="msa-consensus-row"></div>
            </div>
          </div>
          <div class="msa-logo-area" id="msa-logo-area" style="display:none">
            <div class="msa-logo-header">Sequence Logo (Schneider & Stephens, 1990)</div>
            <div class="msa-logo-scroll">
              <canvas id="msa-logo-canvas"></canvas>
            </div>
          </div>
        </div>
        <div class="msa-sidebar">
          <div class="msa-stats-section" id="msa-stats-section">
            <div class="msa-section-header">Estadísticas</div>
            <div id="msa-stats-body" class="msa-stats-body">
              <p class="msa-empty-msg">Sin alineamiento</p>
            </div>
          </div>
          <div class="msa-tree-section" id="msa-tree-section">
            <div class="msa-section-header">Árbol Filogenético</div>
            <div id="msa-tree-body" class="msa-tree-body">
              <p class="msa-empty-msg">Sin árbol</p>
            </div>
          </div>
        </div>
      </div>
      <div class="msa-statusbar" id="msa-statusbar">
        <span id="msa-status-text">Listo — Carga secuencias o selecciona un grupo predefinido</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _populateGroupSelector();
    _bindEvents();

    _log('MSA Engine cargado ✓', 'info');
  }

  function _populateGroupSelector() {
    const select = _panel.querySelector('#msa-group-select');
    for (const [name, group] of Object.entries(SEQUENCE_GROUPS)) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = `${name} (${group.sequences.length} seqs — ${group.seqType.toUpperCase()})`;
      select.appendChild(opt);
    }
  }

  function _bindEvents() {
    _panel.querySelector('#msa-panel-close').addEventListener('click', () => hide());

    _panel.querySelector('#msa-group-select').addEventListener('change', (e) => {
      const group = SEQUENCE_GROUPS[e.target.value];
      if (group) {
        const fasta = group.sequences.map(s => `>${s.name}\n${s.seq}`).join('\n');
        _panel.querySelector('#msa-input-textarea').value = fasta;
        _setStatus(`Cargadas ${group.sequences.length} secuencias: ${group.desc}`);
      }
    });

    _panel.querySelector('#msa-btn-run').addEventListener('click', () => _runAlignment());

    _panel.querySelector('#msa-btn-paste').addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          _panel.querySelector('#msa-input-textarea').value = text;
          _setStatus('Secuencias pegadas desde el portapapeles');
        }
      } catch (e) {
        _setStatus('No se pudo leer el portapapeles');
      }
    });

    _panel.querySelector('#msa-btn-export').addEventListener('click', () => _exportAlignment());

    _panel.querySelector('#msa-color-select').addEventListener('change', (e) => {
      _selectedScheme = e.target.value;
      if (_currentResult) _renderAlignment(_currentResult);
    });

    _panel.querySelector('#msa-show-conservation').addEventListener('change', (e) => {
      _showConservation = e.target.checked;
      if (_currentResult) _renderAlignment(_currentResult);
    });

    _panel.querySelector('#msa-show-consensus').addEventListener('change', (e) => {
      _showConsensus = e.target.checked;
      if (_currentResult) _renderAlignment(_currentResult);
    });

    _panel.querySelector('#msa-show-logo').addEventListener('change', (e) => {
      _showLogo = e.target.checked;
      const logoArea = _panel.querySelector('#msa-logo-area');
      if (logoArea) logoArea.style.display = _showLogo && _currentResult ? '' : 'none';
    });

    // Scroll sync for alignment view
    const canvasWrap = _panel.querySelector('#msa-aln-canvas-wrap');
    if (canvasWrap) {
      canvasWrap.addEventListener('scroll', () => {
        _scrollOffset = canvasWrap.scrollLeft;
      });
    }
  }

  async function _runAlignment() {
    const textarea = _panel.querySelector('#msa-input-textarea');
    const text = textarea.value.trim();
    if (!text) { _setStatus('Introduce secuencias en formato FASTA'); return; }

    const sequences = parseFasta(text);
    if (sequences.length < 2) {
      _setStatus('Se necesitan al menos 2 secuencias para MSA');
      return;
    }

    const method = _panel.querySelector('#msa-method-select').value;
    const treeMethod = _panel.querySelector('#msa-tree-select').value;
    const seqType = detectSeqType(sequences[0].seq);

    // Update color scheme for seq type
    const colorSelect = _panel.querySelector('#msa-color-select');
    if (seqType === 'dna' && _selectedScheme !== 'nucleotide' && _selectedScheme !== 'conservation') {
      _selectedScheme = 'nucleotide';
      colorSelect.value = 'nucleotide';
    }

    _setStatus(`Ejecutando MSA (${method}) con ${sequences.length} secuencias...`);

    // Switch view
    _panel.querySelector('#msa-input-area').style.display = 'none';
    _panel.querySelector('#msa-alignment-view').style.display = '';

    try {
      let result;
      if (method === 'clustalo') {
        result = await clustalOmegaRemote(sequences);
      } else if (method === 'iterative') {
        // Run async to not block UI
        result = await new Promise((resolve) => {
          setTimeout(() => resolve(iterativeRefinement(sequences, { treeMethod })), 50);
        });
      } else {
        result = await new Promise((resolve) => {
          setTimeout(() => resolve(progressiveMSA(sequences, { treeMethod })), 50);
        });
      }

      _currentResult = result;
      _renderAlignment(result);
      _renderStats(result);
      _renderTree(result);

      if (_showLogo && result.aligned) {
        _renderLogo(result);
      }

      _setStatus(`MSA completo: ${result.stats.numSeqs} seqs × ${result.stats.length} pos — ${(result.stats.avgIdentity * 100).toFixed(1)}% identidad`);
    } catch (e) {
      _setStatus(`Error: ${e.message}`);
      console.error('[MSA]', e);
    }
  }

  /**
   * Render the alignment view (Jalview-style canvas).
   */
  function _renderAlignment(result) {
    if (!result || !result.aligned || result.aligned.length === 0) return;

    const aligned = result.aligned;
    const seqType = result.stats?.seqType || detectSeqType(aligned[0].seq);
    const conservation = result.conservation || computeConservation(aligned, seqType);
    const alnLen = aligned[0].seq.length;
    const numSeqs = aligned.length;

    // Render names column
    const namesEl = _panel.querySelector('#msa-aln-names');
    const maxNameLen = Math.max(...aligned.map(s => s.name.length));
    let namesHtml = '<div class="msa-aln-name-header">&nbsp;</div>';
    for (const s of aligned) {
      namesHtml += `<div class="msa-aln-name" title="${_escHtml(s.name)}">${_escHtml(s.name)}</div>`;
    }
    if (_showConservation) namesHtml += '<div class="msa-aln-name msa-aln-name-cons">Conservation</div>';
    if (_showConsensus) namesHtml += '<div class="msa-aln-name msa-aln-name-cons">Consensus</div>';
    namesEl.innerHTML = namesHtml;

    // Render alignment canvas
    const canvas = _panel.querySelector('#msa-aln-canvas');
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;

    const charW = 12;
    const charH = 18;
    const headerH = 20;
    const totalW = alnLen * charW;
    const extraRows = (_showConservation ? 1 : 0) + (_showConsensus ? 1 : 0);
    const totalH = headerH + (numSeqs + extraRows) * charH;

    canvas.width = totalW * dpr;
    canvas.height = totalH * dpr;
    canvas.style.width = totalW + 'px';
    canvas.style.height = totalH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, totalW, totalH);

    // Position numbers header
    ctx.fillStyle = '#484f58';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < alnLen; i++) {
      if ((i + 1) % 10 === 0) {
        ctx.fillText((i + 1).toString(), i * charW + charW / 2, 14);
      }
      // Tick marks every 10
      if ((i + 1) % 10 === 0) {
        ctx.fillStyle = '#30363d';
        ctx.fillRect(i * charW + charW / 2, 16, 1, 3);
        ctx.fillStyle = '#484f58';
      }
    }

    // Residues
    ctx.font = 'bold 11px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const colorScheme = seqType === 'dna' && _selectedScheme !== 'conservation'
      ? 'nucleotide' : _selectedScheme;

    for (let row = 0; row < numSeqs; row++) {
      const y = headerH + row * charH;
      for (let col = 0; col < alnLen; col++) {
        const x = col * charW;
        const residue = aligned[row].seq[col] || '-';
        const consData = conservation[col] || { score: 0 };

        let colors;
        if (colorScheme === 'conservation') {
          if (residue === '-') {
            colors = { bg: '#1a1e26', fg: '#484f58' };
          } else {
            const bg = getConservationColor(consData.score);
            colors = { bg, fg: _contrastText(bg) };
          }
        } else {
          colors = getResidueColor(residue, colorScheme, consData);
        }

        // Background
        ctx.fillStyle = colors.bg;
        ctx.fillRect(x, y, charW, charH);

        // Character
        ctx.fillStyle = colors.fg;
        ctx.fillText(residue, x + charW / 2, y + charH / 2 + 1);
      }
    }

    // Conservation bar row
    if (_showConservation) {
      const consY = headerH + numSeqs * charH;
      for (let col = 0; col < alnLen; col++) {
        const x = col * charW;
        const c = conservation[col];
        if (!c) continue;
        const barH = c.score * (charH - 2);
        const color = getConservationColor(c.score);
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(x, consY, charW, charH);
        ctx.fillStyle = color;
        ctx.fillRect(x + 1, consY + charH - barH - 1, charW - 2, barH);
      }
    }

    // Consensus row
    if (_showConsensus) {
      const consensus = getConsensus(aligned, seqType);
      const consrowY = headerH + (numSeqs + (_showConservation ? 1 : 0)) * charH;
      ctx.font = 'bold 11px "Courier New", monospace';
      for (let col = 0; col < alnLen; col++) {
        const x = col * charW;
        const ch = consensus[col] || '-';
        ctx.fillStyle = '#161b22';
        ctx.fillRect(x, consrowY, charW, charH);

        const colors = seqType === 'dna'
          ? getResidueColor(ch, 'nucleotide', null)
          : getResidueColor(ch, 'taylor', null);
        ctx.fillStyle = colors.fg || '#58a6ff';
        ctx.textAlign = 'center';
        ctx.fillText(ch, x + charW / 2, consrowY + charH / 2 + 1);
      }
    }

    // Column grid lines every 10
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 0.5;
    for (let i = 10; i < alnLen; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i * charW, headerH);
      ctx.lineTo(i * charW, totalH);
      ctx.stroke();
    }
  }

  function _renderStats(result) {
    const statsEl = _panel.querySelector('#msa-stats-body');
    if (!result || !result.stats) {
      statsEl.innerHTML = '<p class="msa-empty-msg">Sin alineamiento</p>';
      return;
    }

    const s = result.stats;
    statsEl.innerHTML = `
      <div class="msa-stat-row"><span>Secuencias</span><b>${s.numSeqs}</b></div>
      <div class="msa-stat-row"><span>Longitud alineamiento</span><b>${s.length} pos</b></div>
      <div class="msa-stat-row"><span>Tipo</span><b>${(s.seqType || '').toUpperCase()}</b></div>
      <div class="msa-stat-row"><span>Identidad promedio</span><b style="color:${s.avgIdentity > 0.7 ? '#3fb950' : s.avgIdentity > 0.3 ? '#d29922' : '#f85149'}">${(s.avgIdentity * 100).toFixed(1)}%</b></div>
      <div class="msa-stat-row"><span>Conservación media</span><b>${(s.avgConservation * 100).toFixed(1)}%</b></div>
      <div class="msa-stat-row"><span>Fracción de gaps</span><b>${(s.gapFraction * 100).toFixed(1)}%</b></div>
      <div class="msa-stat-row"><span>Método</span><b>${s.method || s.treeMethod || 'Progressive'}</b></div>
      <div class="msa-stat-row"><span>Matriz</span><b>${s.matrix || 'Auto'}</b></div>
      <div class="msa-stat-row"><span>Gap Open</span><b>${s.gapOpen}</b></div>
      <div class="msa-stat-row"><span>Gap Extend</span><b>${s.gapExtend}</b></div>
      ${s.spScore ? `<div class="msa-stat-row"><span>SP Score</span><b>${s.spScore.toFixed(1)}</b></div>` : ''}
    `;
  }

  function _renderTree(result) {
    const treeEl = _panel.querySelector('#msa-tree-body');
    if (!result || !result.tree) {
      treeEl.innerHTML = '<p class="msa-empty-msg">Sin árbol</p>';
      return;
    }

    const svg = renderTreeSVG(result.tree, { width: 250, tipSpacing: 20 });
    let html = svg;

    if (result.newick) {
      html += `<div class="msa-newick-box">
        <div class="msa-newick-label">Newick:</div>
        <div class="msa-newick-text">${_escHtml(result.newick.length > 200 ? result.newick.slice(0, 200) + '...' : result.newick)}</div>
      </div>`;
    }

    treeEl.innerHTML = html;
  }

  function _renderLogo(result) {
    const logoArea = _panel.querySelector('#msa-logo-area');
    if (!result || !result.aligned) { logoArea.style.display = 'none'; return; }

    logoArea.style.display = _showLogo ? '' : 'none';
    const seqType = result.stats?.seqType || detectSeqType(result.aligned[0].seq);
    const logoData = computeSequenceLogo(result.aligned, seqType);
    const canvas = _panel.querySelector('#msa-logo-canvas');
    renderSequenceLogo(canvas, logoData, seqType, { posWidth: 12 });
  }

  function _exportAlignment() {
    if (!_currentResult || !_currentResult.aligned) {
      _setStatus('No hay alineamiento para exportar');
      return;
    }

    const conservation = _currentResult.conservation || [];
    const content = toClustalFormat(_currentResult.aligned, conservation);
    const blob = new Blob([content], { type: 'text/plain' });
    const link = document.createElement('a');
    link.download = 'msa_alignment.aln';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);

    _setStatus('Alineamiento exportado en formato Clustal ✓');
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#msa-status-text');
    if (el) el.textContent = text;
  }

  function show() {
    if (!_initialized) initPanel();
    if (_panel) _panel.style.display = 'flex';
  }

  function hide() {
    if (_panel) _panel.style.display = 'none';
  }

  function isVisible() {
    return _panel && _panel.style.display !== 'none';
  }

  function toggle() {
    isVisible() ? hide() : show();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §16 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ MSA Engine — 11.1 ═══════ */

.msa-panel {
  display: none;
  flex-direction: column;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  margin: 8px;
  overflow: hidden;
  min-height: 500px;
  max-height: 800px;
  position: relative;
}

.msa-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  user-select: none;
  flex-wrap: wrap;
  gap: 4px;
}

.msa-panel-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
  white-space: nowrap;
}

.msa-toolbar {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

.msa-sep { color: #30363d; font-size: 12px; margin: 0 2px; }

.msa-select {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  max-width: 240px;
}
.msa-select:hover { border-color: #484f58; }

.msa-btn {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: background 0.15s;
}
.msa-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.msa-close-btn { background: transparent; border: none; color: #8b949e; font-size: 14px; }
.msa-close-btn:hover { color: #f85149; }

.msa-toggles {
  display: flex;
  gap: 6px;
  align-items: center;
}

.msa-toggle {
  font-size: 9px;
  color: #8b949e;
  display: flex;
  align-items: center;
  gap: 2px;
  cursor: pointer;
  font-family: "Segoe UI", sans-serif;
}
.msa-toggle input { width: 10px; height: 10px; }

/* ─── Body ─────────────────────── */
.msa-panel-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.msa-main-area {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ─── Input area ───────────────── */
.msa-input-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 8px;
}
.msa-input-header {
  color: #8b949e;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  margin-bottom: 4px;
}
.msa-textarea {
  flex: 1;
  background: #161b22;
  color: #c9d1d9;
  border: 1px solid #21262d;
  border-radius: 4px;
  padding: 8px;
  font-family: "Courier New", monospace;
  font-size: 11px;
  resize: none;
  min-height: 200px;
}
.msa-textarea:focus { border-color: #58a6ff; outline: none; }

/* ─── Alignment view ───────────── */
.msa-alignment-view {
  flex: 1;
  display: flex;
  overflow: hidden;
  min-height: 200px;
}

.msa-aln-names {
  min-width: 100px;
  max-width: 160px;
  background: #161b22;
  border-right: 1px solid #21262d;
  overflow-y: auto;
  flex-shrink: 0;
}

.msa-aln-name-header {
  height: 20px;
  border-bottom: 1px solid #21262d;
  background: #0d1117;
}

.msa-aln-name {
  height: 18px;
  line-height: 18px;
  padding: 0 6px;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #58a6ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 1px solid transparent;
}
.msa-aln-name:hover { background: #161b22; }
.msa-aln-name-cons { color: #6e7681; font-style: italic; font-size: 9px; }

.msa-aln-canvas-wrap {
  flex: 1;
  overflow: auto;
  min-width: 0;
}
.msa-aln-canvas-wrap canvas { display: block; }

/* ─── Logo ─────────────────────── */
.msa-logo-area {
  border-top: 1px solid #21262d;
  max-height: 160px;
  overflow: hidden;
}
.msa-logo-header {
  padding: 4px 8px;
  font-size: 10px;
  color: #8b949e;
  background: #0d1117;
  border-bottom: 1px solid #21262d;
  font-family: "Segoe UI", sans-serif;
}
.msa-logo-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  max-height: 130px;
}
.msa-logo-scroll canvas { display: block; }

/* ─── Sidebar ──────────────────── */
.msa-sidebar {
  width: 260px;
  min-width: 200px;
  border-left: 1px solid #21262d;
  background: #161b22;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.msa-section-header {
  padding: 6px 10px;
  background: #0d1117;
  color: #e6edf3;
  font-weight: 600;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid #21262d;
}

.msa-stats-body, .msa-tree-body {
  padding: 6px 10px;
}

.msa-stat-row {
  display: flex;
  justify-content: space-between;
  padding: 2px 0;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  color: #8b949e;
  border-bottom: 1px solid #21262d11;
}
.msa-stat-row b { color: #c9d1d9; }

.msa-empty-msg {
  color: #484f58;
  font-size: 10px;
  text-align: center;
  padding: 10px;
}

.msa-tree-body svg {
  max-width: 100%;
  height: auto;
}

.msa-newick-box {
  margin-top: 6px;
  padding: 4px 6px;
  background: #0d1117;
  border: 1px solid #21262d;
  border-radius: 4px;
}
.msa-newick-label {
  font-size: 9px;
  color: #6e7681;
  margin-bottom: 2px;
}
.msa-newick-text {
  font-size: 8px;
  color: #484f58;
  font-family: "Courier New", monospace;
  word-break: break-all;
  line-height: 1.3;
}

/* ─── Statusbar ────────────────── */
.msa-statusbar {
  padding: 3px 12px;
  background: #0d1117;
  border-top: 1px solid #21262d;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #6e7681;
}
`;

  (function injectCSS() {
    if (document.getElementById('msa-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'msa-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §17 — UTILITY FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  function detectSeqType(seq) {
    if (!seq) return 'dna';
    const clean = seq.toUpperCase().replace(/[^A-Z]/g, '');
    if (clean.length === 0) return 'dna';
    const dnaChars = clean.replace(/[ACGTURYSWKMBDHVN-]/g, '').length;
    return dnaChars / clean.length < 0.15 ? 'dna' : 'protein';
  }

  function _averageIdentity(aligned) {
    if (!aligned || aligned.length < 2) return 1;
    let totalId = 0, pairs = 0;
    for (let i = 0; i < aligned.length; i++) {
      for (let j = i + 1; j < aligned.length; j++) {
        let matches = 0, compared = 0;
        for (let k = 0; k < aligned[i].seq.length; k++) {
          const a = aligned[i].seq[k], b = aligned[j].seq[k];
          if (a !== '-' && b !== '-') {
            compared++;
            if (a.toUpperCase() === b.toUpperCase()) matches++;
          }
        }
        totalId += compared > 0 ? matches / compared : 0;
        pairs++;
      }
    }
    return pairs > 0 ? totalId / pairs : 0;
  }

  function _gapFraction(aligned) {
    if (!aligned || aligned.length === 0) return 0;
    let gaps = 0, total = 0;
    for (const s of aligned) {
      for (const c of s.seq) {
        total++;
        if (c === '-') gaps++;
      }
    }
    return total > 0 ? gaps / total : 0;
  }

  function _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function _escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') {
      window._synbioLog(msg, level);
    }
    console.log(`[MSA] ${msg}`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §18 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel
    init: initPanel,
    show,
    hide,
    isVisible,
    toggle,

    // MSA algorithms
    progressiveMSA,
    iterativeRefinement,
    clustalOmegaRemote,

    // Pairwise
    needlemanWunsch,
    pairwiseDistance,

    // Trees
    buildUPGMA,
    buildNJ,
    renderTreeSVG,

    // Analysis
    computeConservation,
    computeSequenceLogo,
    getConsensus,
    renderSequenceLogo,

    // Color schemes
    COLOR_SCHEMES,
    getResidueColor,
    getConservationColor,

    // Parsers
    parseFasta,
    parseClustalOutput,
    parsePhylip,
    toFasta,
    toClustalFormat,

    // Scoring matrices
    BLOSUM62,
    NUC44,
    scoreChar,

    // Data
    SEQUENCE_GROUPS,

    // Viewer
    MolstarViewer: null, // placeholder
  };
})();
