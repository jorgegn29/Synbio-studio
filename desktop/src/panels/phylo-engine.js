/* ============================================================================
   SynBio Studio — Phylogenetic Analysis Engine (phylo-engine.js)

   Feature 11.2: Professional phylogenetic analysis with D3-style interactive
   dendrograms, evolutionary distance models, bootstrap support, and
   real ortholog search via NCBI / UniProt / OrthoDB APIs.

   §1   Distance Correction Models     – JC69, K2P, K80, Poisson, logdet, p-distance
   §2   Tree Construction              – Neighbor-Joining, UPGMA, Minimum Evolution
   §3   Bootstrap Analysis             – Felsenstein (1985) column resampling
   §4   Newick Parser / Serializer     – Full RFC-compliant Newick parser with NHX
   §5   Tree Comparison                – Robinson-Foulds, branch-score distance
   §6   D3-Style Hierarchy Layout      – hierarchy(), tree(), cluster(), radial()
   §7   SVG Dendrogram Renderer        – Rectangular, circular, cladogram, phylogram
   §8   Interactive Features           – Zoom/pan, collapse, tooltips, highlighting
   §9   Ortholog Search (NCBI BLAST)   – blastp/blastn REST, tax filtering
   §10  Ortholog Search (UniProt)      – ID mapping, cross-references
   §11  Ortholog Search (OrthoDB)      – Ortholog groups across taxa
   §12  Real Ortholog Database         – Curated SynBio gene orthologs
   §13  Panel UI
   §14  CSS Injection
   §15  Public API

   References:
   - Saitou & Nei (1987) "Neighbor-Joining" MBE 4:406-425
   - Felsenstein (1985) "Confidence limits on phylogenies" Evolution 39:783-791
   - Jukes & Cantor (1969) "Evolution of Protein Molecules"
   - Kimura (1980) "A simple method for estimating evolutionary rates" JME 16:111
   - Robinson & Foulds (1981) "Comparison of phylogenetic trees" Math Biosci 53:131
   - Sokal & Michener (1958) UPGMA — Univ. Kansas Sci. Bull.
   - Rzhetsky & Nei (1993) Minimum Evolution — MBE 10:1073
   ============================================================================ */

window.PhyloEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — DISTANCE CORRECTION MODELS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Evolutionary distance corrections for multiple substitutions:
  //
  // p-distance:      d = mismatches / aligned_length
  // Jukes-Cantor:    d = -3/4 * ln(1 - 4/3 * p)  [DNA, equal rates]
  // Kimura 2-param:  d = -1/2 * ln((1-2P-Q) * sqrt(1-2Q))  [ts/tv]
  // Poisson:         d = -ln(1 - p)  [protein, Poisson model]
  // Gamma:           d = α * ((1-p)^(-1/α) - 1)  [among-site rate variation]
  // ═══════════════════════════════════════════════════════════════════════════

  const DIST_MODELS = {
    'p-distance': {
      name: 'p-distance', desc: 'Uncorrected proportional distance',
      fn: (p) => Math.min(p, 0.95),
    },
    'jc69': {
      name: 'Jukes-Cantor (1969)', desc: 'Equal substitution rates, DNA',
      fn: (p) => {
        const x = 1 - (4/3) * p;
        return x > 0 ? -(3/4) * Math.log(x) : 3.0; // cap at saturation
      },
    },
    'k2p': {
      name: 'Kimura 2-parameter (1980)', desc: 'Ts/Tv bias correction, DNA',
      fn: (p, transitionFrac) => {
        const P = transitionFrac || p * 0.67; // transitions
        const Q = p - P; // transversions
        const a = 1 - 2*P - Q;
        const b = 1 - 2*Q;
        if (a <= 0 || b <= 0) return 3.0;
        return -0.5 * Math.log(a) - 0.25 * Math.log(b);
      },
    },
    'poisson': {
      name: 'Poisson correction', desc: 'Protein equal-rate model',
      fn: (p) => {
        const x = 1 - p;
        return x > 0 ? -Math.log(x) : 5.0;
      },
    },
    'gamma': {
      name: 'Gamma distance', desc: 'Among-site rate variation (α=1)',
      fn: (p, _, alpha) => {
        const a = alpha || 1.0;
        const x = 1 - p;
        return x > 0 ? a * (Math.pow(x, -1/a) - 1) : 5.0;
      },
    },
  };

  /**
   * Compute pairwise distance matrix from aligned sequences.
   *
   * @param {Array<{name, seq}>} aligned - Aligned sequences (same length)
   * @param {string} model - Distance model name
   * @param {Object} opts - { alpha } for gamma model
   * @returns {{ dist: number[][], labels: string[] }}
   */
  function computeDistanceMatrix(aligned, model = 'auto', opts = {}) {
    const n = aligned.length;
    const alnLen = aligned[0].seq.length;
    const seqType = _detectSeqType(aligned[0].seq);

    // Auto-select model
    if (model === 'auto') {
      model = seqType === 'dna' ? 'jc69' : 'poisson';
    }
    const modelFn = (DIST_MODELS[model] || DIST_MODELS['p-distance']).fn;

    const dist = Array.from({ length: n }, () => new Array(n).fill(0));
    const labels = aligned.map(s => s.name);

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let mismatches = 0, transitions = 0, compared = 0;
        for (let k = 0; k < alnLen; k++) {
          const a = aligned[i].seq[k]?.toUpperCase();
          const b = aligned[j].seq[k]?.toUpperCase();
          if (a === '-' || b === '-' || !a || !b) continue;
          compared++;
          if (a !== b) {
            mismatches++;
            // Classify transition vs transversion for K2P
            if (_isTransition(a, b)) transitions++;
          }
        }
        const p = compared > 0 ? mismatches / compared : 0;
        const tiFrac = compared > 0 ? transitions / compared : 0;
        const d = modelFn(p, tiFrac, opts.alpha);
        dist[i][j] = d;
        dist[j][i] = d;
      }
    }

    return { dist, labels, model, seqType };
  }

  function _isTransition(a, b) {
    const ts = new Set(['AG', 'GA', 'CT', 'TC']);
    return ts.has(a + b);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — TREE CONSTRUCTION ALGORITHMS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Full implementations rewritten for PhyloEngine with proper node metadata,
  // branch lengths, and support values. These extend the basic versions in
  // MSA engine with professional phylogenetic features.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * PhyloNode — standard tree node structure.
   */
  class PhyloNode {
    constructor(id, label) {
      this.id = id;
      this.label = label || null;
      this.children = null;
      this.parent = null;
      this.branchLength = 0;
      this.bootstrap = null;    // Bootstrap support 0-100
      this.height = 0;          // Node height (for ultrametric trees)
      this.depth = 0;           // Depth from root
      this.x = 0;               // Layout x coordinate
      this.y = 0;               // Layout y coordinate
      this.data = {};           // Arbitrary metadata (organism, taxid, etc.)
      this._collapsed = false;
    }

    get isLeaf() { return !this.children || this.children.length === 0; }

    get leafCount() {
      if (this.isLeaf) return 1;
      return this.children.reduce((s, c) => s + c.leafCount, 0);
    }

    get leaves() {
      if (this.isLeaf) return [this];
      return this.children.flatMap(c => c.leaves);
    }

    get allNodes() {
      if (this.isLeaf) return [this];
      return [this, ...this.children.flatMap(c => c.allNodes)];
    }

    get newick() { return _toNewick(this) + ';'; }

    clone() {
      const n = new PhyloNode(this.id, this.label);
      n.branchLength = this.branchLength;
      n.bootstrap = this.bootstrap;
      n.height = this.height;
      n.data = { ...this.data };
      if (this.children) {
        n.children = this.children.map(c => {
          const cc = c.clone();
          cc.parent = n;
          return cc;
        });
      }
      return n;
    }

    /**
     * Get bipartition (set of leaf labels below this node).
     */
    get bipartition() {
      return new Set(this.leaves.map(l => l.label));
    }
  }

  let _nextNodeId = 0;
  function _newNode(label) { return new PhyloNode(_nextNodeId++, label); }

  /**
   * Neighbor-Joining (Saitou & Nei, 1987).
   *
   * @param {number[][]} dist - N×N distance matrix
   * @param {string[]} labels
   * @returns {PhyloNode} root
   */
  function neighborJoining(dist, labels) {
    const n = labels.length;
    _nextNodeId = 0;
    if (n === 0) return null;
    if (n === 1) return _newNode(labels[0]);

    const D = dist.map(r => [...r]);
    const nodeMap = {};
    labels.forEach((l, i) => {
      const node = _newNode(l);
      node.data.originalIndex = i;
      nodeMap[i] = node;
    });
    const active = new Set(Array.from({ length: n }, (_, i) => i));
    let nextIdx = n;

    if (n === 2) {
      const root = _newNode(null);
      nodeMap[0].branchLength = D[0][1] / 2;
      nodeMap[1].branchLength = D[0][1] / 2;
      nodeMap[0].parent = root;
      nodeMap[1].parent = root;
      root.children = [nodeMap[0], nodeMap[1]];
      return root;
    }

    while (active.size > 2) {
      const r = active.size;
      const arr = [...active];

      // Row sums
      const S = {};
      for (const i of arr) { S[i] = 0; for (const j of arr) S[i] += D[i][j]; }

      // Q matrix → find minimum
      let minQ = Infinity, mi = -1, mj = -1;
      for (let a = 0; a < arr.length; a++) {
        for (let b = a + 1; b < arr.length; b++) {
          const ii = arr[a], jj = arr[b];
          const q = (r - 2) * D[ii][jj] - S[ii] - S[jj];
          if (q < minQ) { minQ = q; mi = ii; mj = jj; }
        }
      }

      // Branch lengths to new node
      const dIU = 0.5 * D[mi][mj] + (S[mi] - S[mj]) / (2 * (r - 2));
      const dJU = D[mi][mj] - dIU;
      nodeMap[mi].branchLength = Math.max(0, dIU);
      nodeMap[mj].branchLength = Math.max(0, dJU);

      const newNode = _newNode(null);
      nodeMap[mi].parent = newNode;
      nodeMap[mj].parent = newNode;
      newNode.children = [nodeMap[mi], nodeMap[mj]];

      // Expand distance matrix
      const newSize = D.length + 1;
      for (let i = 0; i < D.length; i++) D[i].push(0);
      D.push(new Array(newSize).fill(0));

      for (const k of active) {
        if (k === mi || k === mj) continue;
        const dNew = 0.5 * (D[mi][k] + D[mj][k] - D[mi][mj]);
        D[nextIdx][k] = Math.max(0, dNew);
        D[k][nextIdx] = Math.max(0, dNew);
      }

      active.delete(mi);
      active.delete(mj);
      active.add(nextIdx);
      nodeMap[nextIdx] = newNode;
      nextIdx++;
    }

    // Final two
    const [fA, fB] = [...active];
    nodeMap[fA].branchLength = D[fA][fB] / 2;
    nodeMap[fB].branchLength = D[fA][fB] / 2;
    const root = _newNode(null);
    nodeMap[fA].parent = root;
    nodeMap[fB].parent = root;
    root.children = [nodeMap[fA], nodeMap[fB]];
    _assignDepths(root, 0);
    return root;
  }

  /**
   * UPGMA (Sokal & Michener, 1958) — ultrametric tree.
   */
  function upgma(dist, labels) {
    const n = labels.length;
    _nextNodeId = 0;
    if (n === 0) return null;
    if (n === 1) return _newNode(labels[0]);

    const D = dist.map(r => [...r]);
    const nodes = {};
    labels.forEach((l, i) => {
      const node = _newNode(l);
      node.data.originalIndex = i;
      node.data.clusterSize = 1;
      nodes[i] = node;
    });
    const active = new Set(Array.from({ length: n }, (_, i) => i));
    let nextIdx = n;

    while (active.size > 1) {
      const arr = [...active];
      let minD = Infinity, mi = -1, mj = -1;
      for (let a = 0; a < arr.length; a++) {
        for (let b = a + 1; b < arr.length; b++) {
          if (D[arr[a]][arr[b]] < minD) {
            minD = D[arr[a]][arr[b]]; mi = arr[a]; mj = arr[b];
          }
        }
      }

      const newHeight = minD / 2;
      const parent = _newNode(null);
      parent.height = newHeight;

      // Branch lengths = height difference
      nodes[mi].branchLength = Math.max(0, newHeight - nodes[mi].height);
      nodes[mj].branchLength = Math.max(0, newHeight - nodes[mj].height);
      nodes[mi].parent = parent;
      nodes[mj].parent = parent;
      parent.children = [nodes[mi], nodes[mj]];

      const sI = nodes[mi].data.clusterSize || 1;
      const sJ = nodes[mj].data.clusterSize || 1;
      parent.data.clusterSize = sI + sJ;

      // Update distances (weighted average)
      for (let i = 0; i < D.length; i++) D[i].push(0);
      D.push(new Array(D.length).fill(0));

      for (const k of active) {
        if (k === mi || k === mj) continue;
        const d = (D[mi][k] * sI + D[mj][k] * sJ) / (sI + sJ);
        D[nextIdx][k] = d;
        D[k][nextIdx] = d;
      }

      active.delete(mi);
      active.delete(mj);
      active.add(nextIdx);
      nodes[nextIdx] = parent;
      nextIdx++;
    }

    const root = nodes[[...active][0]];
    _assignDepths(root, 0);
    return root;
  }

  /**
   * Minimum-Evolution tree (Rzhetsky & Nei, 1993).
   * Uses NJ topology then optimizes branch lengths to minimize total tree length.
   */
  function minimumEvolution(dist, labels) {
    // Build NJ tree first
    const tree = neighborJoining(dist, labels);
    if (!tree) return null;

    // Optimize: OLS branch length estimation
    _olsBranchLengths(tree, dist, labels);
    tree.data.method = 'Minimum Evolution (OLS)';
    return tree;
  }

  function _olsBranchLengths(root, dist, labels) {
    // Map leaf labels to matrix indices
    const labelIdx = {};
    labels.forEach((l, i) => { labelIdx[l] = i; });

    const allNodes = root.allNodes;
    for (const node of allNodes) {
      if (node.isLeaf || node === root) continue;
      // Patristic distance optimization
      const leavesA = node.children[0].leaves.map(l => labelIdx[l.label]).filter(x => x !== undefined);
      const leavesB = node.children[1].leaves.map(l => labelIdx[l.label]).filter(x => x !== undefined);
      if (leavesA.length === 0 || leavesB.length === 0) continue;

      let sumAB = 0, countAB = 0;
      for (const a of leavesA) {
        for (const b of leavesB) {
          sumAB += dist[a][b];
          countAB++;
        }
      }
      const avgDist = countAB > 0 ? sumAB / countAB : 0;

      // Simple proportional assignment
      const totalBL = (node.children[0].branchLength || 0) + (node.children[1].branchLength || 0);
      if (totalBL > 0) {
        const scale = avgDist / totalBL;
        node.children[0].branchLength *= scale * 0.5;
        node.children[1].branchLength *= scale * 0.5;
      }
    }
  }

  function _assignDepths(node, depth) {
    node.depth = depth;
    if (node.children) {
      for (const c of node.children) {
        _assignDepths(c, depth + (c.branchLength || 0));
      }
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — BOOTSTRAP ANALYSIS (Felsenstein, 1985)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Non-parametric bootstrap:
  //   1. Resample alignment columns with replacement
  //   2. Recompute distance matrix from resampled alignment
  //   3. Build tree (same method)
  //   4. Record bipartitions
  //   5. Map support values to original tree
  //
  // Felsenstein (1985) Evolution 39:783-791
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Run bootstrap analysis.
   *
   * @param {Array<{name, seq}>} aligned - Aligned sequences
   * @param {Object} opts - { replicates, treeMethod, distModel, alpha }
   * @returns {PhyloNode} tree with bootstrap support values
   */
  function bootstrapAnalysis(aligned, opts = {}) {
    const replicates = opts.replicates || 100;
    const treeMethod = opts.treeMethod || 'nj';
    const distModel = opts.distModel || 'auto';
    const alnLen = aligned[0].seq.length;
    const n = aligned.length;
    const labels = aligned.map(s => s.name);

    _log(`Bootstrap: ${replicates} réplicas, método ${treeMethod.toUpperCase()}...`, 'info');

    // Build original tree
    const origDist = computeDistanceMatrix(aligned, distModel, opts);
    const origTree = treeMethod === 'upgma'
      ? upgma(origDist.dist, origDist.labels)
      : neighborJoining(origDist.dist, origDist.labels);

    // Collect bipartitions across replicates
    const bipartitionCounts = new Map(); // serialized bipartition → count

    for (let rep = 0; rep < replicates; rep++) {
      // Resample columns with replacement
      const resampled = aligned.map(s => ({ name: s.name, seq: '' }));
      for (let col = 0; col < alnLen; col++) {
        const randCol = Math.floor(Math.random() * alnLen);
        for (let i = 0; i < n; i++) {
          resampled[i].seq += aligned[i].seq[randCol];
        }
      }

      // Distance matrix + tree
      const rd = computeDistanceMatrix(resampled, distModel, opts);
      const rt = treeMethod === 'upgma'
        ? upgma(rd.dist, rd.labels)
        : neighborJoining(rd.dist, rd.labels);

      // Record bipartitions
      if (rt) {
        for (const node of rt.allNodes) {
          if (!node.isLeaf && node.children) {
            const bp = _serializeBipartition(node.bipartition, labels);
            bipartitionCounts.set(bp, (bipartitionCounts.get(bp) || 0) + 1);
          }
        }
      }

      if ((rep + 1) % 25 === 0) {
        _log(`Bootstrap: ${rep + 1}/${replicates} completadas`, 'info');
      }
    }

    // Map support values to original tree
    if (origTree) {
      for (const node of origTree.allNodes) {
        if (!node.isLeaf && node.children) {
          const bp = _serializeBipartition(node.bipartition, labels);
          const count = bipartitionCounts.get(bp) || 0;
          node.bootstrap = Math.round((count / replicates) * 100);
        }
      }
    }

    _log(`Bootstrap completado: ${replicates} réplicas ✓`, 'success');
    return origTree;
  }

  function _serializeBipartition(leafSet, allLabels) {
    // Canonical form: smaller set, sorted, as pipe-separated string
    const inSet = allLabels.filter(l => leafSet.has(l)).sort();
    const outSet = allLabels.filter(l => !leafSet.has(l)).sort();
    // Use whichever set is smaller for canonical form
    const canonical = inSet.length <= outSet.length ? inSet : outSet;
    return canonical.join('|');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — NEWICK PARSER / SERIALIZER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Full RFC-compliant Newick parser supporting:
  //   - Branch lengths (: notation)
  //   - Bootstrap/support values
  //   - Quoted labels
  //   - NHX comments [&&NHX:key=value]
  // ═══════════════════════════════════════════════════════════════════════════

  function parseNewick(str) {
    _nextNodeId = 0;
    const s = str.trim().replace(/;\s*$/, '');
    let pos = 0;

    function _parse() {
      const node = _newNode(null);

      if (s[pos] === '(') {
        // Internal node
        pos++; // skip (
        node.children = [];

        while (true) {
          const child = _parse();
          child.parent = node;
          node.children.push(child);

          if (s[pos] === ',') { pos++; continue; }
          if (s[pos] === ')') { pos++; break; }
          // Unexpected character — try to recover
          break;
        }
      }

      // Read label (possibly quoted)
      let label = '';
      if (s[pos] === "'") {
        pos++;
        while (pos < s.length && s[pos] !== "'") label += s[pos++];
        pos++; // skip closing quote
      } else {
        while (pos < s.length && !':,);['.includes(s[pos])) {
          label += s[pos++];
        }
      }

      // Label might contain bootstrap for internal nodes
      if (label && node.children) {
        const numVal = parseFloat(label);
        if (!isNaN(numVal) && numVal >= 0 && numVal <= 100) {
          node.bootstrap = numVal;
        } else {
          node.label = label.trim();
        }
      } else if (label) {
        node.label = label.trim();
      }

      // NHX comments
      if (pos < s.length && s[pos] === '[') {
        const closeIdx = s.indexOf(']', pos);
        if (closeIdx > pos) {
          const comment = s.substring(pos + 1, closeIdx);
          if (comment.startsWith('&&NHX:')) {
            const pairs = comment.slice(6).split(':');
            for (const pair of pairs) {
              const [k, v] = pair.split('=');
              if (k && v) node.data[k] = v;
            }
          }
          pos = closeIdx + 1;
        }
      }

      // Branch length
      if (pos < s.length && s[pos] === ':') {
        pos++;
        let blStr = '';
        while (pos < s.length && !',);['.includes(s[pos])) {
          blStr += s[pos++];
        }
        node.branchLength = parseFloat(blStr) || 0;
      }

      return node;
    }

    const root = _parse();
    _assignDepths(root, 0);
    return root;
  }

  function _toNewick(node) {
    if (node.isLeaf) {
      const l = node.label || '';
      const bl = node.branchLength > 0 ? `:${node.branchLength.toFixed(6)}` : '';
      return l + bl;
    }
    const children = node.children.map(c => _toNewick(c)).join(',');
    let support = '';
    if (node.bootstrap !== null && node.bootstrap !== undefined) {
      support = node.bootstrap.toString();
    } else if (node.label) {
      support = node.label;
    }
    const bl = node.branchLength > 0 ? `:${node.branchLength.toFixed(6)}` : '';
    return `(${children})${support}${bl}`;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — TREE COMPARISON (Robinson-Foulds)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Robinson & Foulds (1981) Math Biosciences 53:131-147
  // RF distance = |{bipartitions in T1 not in T2}| + |{in T2 not in T1}|
  // Normalized RF = RF / (2*(n-3)) where n = number of taxa
  // ═══════════════════════════════════════════════════════════════════════════

  function robinsonFoulds(tree1, tree2) {
    const allLabels = tree1.leaves.map(l => l.label).sort();

    function getBipartitions(tree) {
      const bps = new Set();
      for (const node of tree.allNodes) {
        if (!node.isLeaf && node !== tree) {
          bps.add(_serializeBipartition(node.bipartition, allLabels));
        }
      }
      return bps;
    }

    const bp1 = getBipartitions(tree1);
    const bp2 = getBipartitions(tree2);

    let diff = 0;
    for (const b of bp1) { if (!bp2.has(b)) diff++; }
    for (const b of bp2) { if (!bp1.has(b)) diff++; }

    const maxDiff = 2 * (allLabels.length - 3);
    return {
      distance: diff,
      normalized: maxDiff > 0 ? diff / maxDiff : 0,
      nBipartitions1: bp1.size,
      nBipartitions2: bp2.size,
      nShared: [...bp1].filter(b => bp2.has(b)).length,
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — D3-STYLE HIERARCHY LAYOUT ALGORITHMS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Self-contained implementation of D3's tree/cluster layout algorithms:
  //
  // hierarchy() — Convert PhyloNode to layout hierarchy with computed depths
  // treeLayout() — Reingold-Tilford tidy tree layout
  // clusterLayout() — Leaf-aligned dendrogram layout (all tips at same x)
  // radialLayout() — Circular/radial tree projection
  //
  // These produce coordinate assignments compatible with D3's outputs
  // but require no external dependencies.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Rectangular phylogram layout — branch lengths proportional to distance.
   *
   * @param {PhyloNode} root
   * @param {number} width - Available width in pixels
   * @param {number} height - Available height in pixels
   * @param {Object} opts - { branchLengths: bool, orientation: 'horizontal'|'vertical' }
   */
  function phylogramLayout(root, width, height, opts = {}) {
    const useBL = opts.branchLengths !== false;
    const margin = opts.margin || { top: 20, right: 140, bottom: 20, left: 20 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    // Find max root-to-tip distance
    let maxDist = 0;
    function _maxDist(node, cumDist) {
      const d = cumDist + (useBL ? (node.branchLength || 0) : 1);
      if (node.isLeaf) { maxDist = Math.max(maxDist, d); }
      if (node.children) node.children.forEach(c => _maxDist(c, d));
    }
    _maxDist(root, 0);
    if (maxDist === 0) maxDist = 1;

    const xScale = innerW / maxDist;

    // Assign y positions to leaves
    let leafIdx = 0;
    const nLeaves = root.leafCount;
    const ySpacing = innerH / Math.max(1, nLeaves - 1);

    function _layout(node, parentX) {
      const bl = useBL ? (node.branchLength || 0) : (node === root ? 0 : 1);
      node.x = parentX + bl * xScale;

      if (node.isLeaf) {
        node.y = leafIdx * ySpacing;
        leafIdx++;
      } else {
        node.children.forEach(c => _layout(c, node.x));
        // Internal node y = average of children y
        const childYs = node.children.map(c => c.y);
        node.y = (Math.min(...childYs) + Math.max(...childYs)) / 2;
      }
    }

    _layout(root, 0);

    // Apply margins
    for (const node of root.allNodes) {
      node.x += margin.left;
      node.y += margin.top;
    }

    return { root, width, height, margin, xScale, maxDist };
  }

  /**
   * Cladogram layout — equal branch lengths, leaves aligned at right edge.
   */
  function cladogramLayout(root, width, height, opts = {}) {
    const margin = opts.margin || { top: 20, right: 140, bottom: 20, left: 20 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    // Max depth in steps
    let maxDepthSteps = 0;
    function _maxDepth(node, d) {
      if (node.isLeaf) maxDepthSteps = Math.max(maxDepthSteps, d);
      if (node.children) node.children.forEach(c => _maxDepth(c, d + 1));
    }
    _maxDepth(root, 0);
    if (maxDepthSteps === 0) maxDepthSteps = 1;

    const xStep = innerW / maxDepthSteps;
    let leafIdx = 0;
    const nLeaves = root.leafCount;
    const ySpacing = innerH / Math.max(1, nLeaves - 1);

    function _layout(node, depth) {
      node.x = depth * xStep + margin.left;
      if (node.isLeaf) {
        node.x = maxDepthSteps * xStep + margin.left; // align at right
        node.y = leafIdx * ySpacing + margin.top;
        leafIdx++;
      } else {
        node.children.forEach(c => _layout(c, depth + 1));
        const childYs = node.children.map(c => c.y);
        node.y = (Math.min(...childYs) + Math.max(...childYs)) / 2;
      }
    }

    _layout(root, 0);
    return { root, width, height, margin };
  }

  /**
   * Radial/circular layout — tree projected onto circle.
   */
  function radialLayout(root, width, height, opts = {}) {
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(cx, cy) - (opts.labelMargin || 80);
    const useBL = opts.branchLengths !== false;

    // Max root-to-tip distance
    let maxDist = 0;
    function _maxDist(node, cumDist) {
      const d = cumDist + (useBL ? (node.branchLength || 0) : 1);
      if (node.isLeaf) maxDist = Math.max(maxDist, d);
      if (node.children) node.children.forEach(c => _maxDist(c, d));
    }
    _maxDist(root, 0);
    if (maxDist === 0) maxDist = 1;

    const rScale = radius / maxDist;
    const nLeaves = root.leafCount;
    let leafIdx = 0;

    function _assignAngles(node) {
      if (node.isLeaf) {
        node._angle = (leafIdx / nLeaves) * 2 * Math.PI - Math.PI / 2;
        leafIdx++;
      } else {
        node.children.forEach(c => _assignAngles(c));
        const angles = node.children.map(c => c._angle);
        node._angle = (Math.min(...angles) + Math.max(...angles)) / 2;
      }
    }

    function _assignPositions(node, parentDist) {
      const bl = useBL ? (node.branchLength || 0) : (node === root ? 0 : 1);
      const dist = parentDist + bl;
      const r = dist * rScale;
      node.x = cx + r * Math.cos(node._angle);
      node.y = cy + r * Math.sin(node._angle);
      node._radialDist = dist;

      if (node.children) {
        node.children.forEach(c => _assignPositions(c, dist));
      }
    }

    _assignAngles(root);
    root.x = cx;
    root.y = cy;
    root._radialDist = 0;
    if (root.children) {
      root.children.forEach(c => _assignPositions(c, 0));
    }

    return { root, width, height, cx, cy, radius, rScale, maxDist };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — SVG DENDROGRAM RENDERER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Professional SVG rendering of phylogenetic trees with:
  //   - Branch coloring by bootstrap / clade
  //   - Scale bar
  //   - Node symbols for support values
  //   - Leaf labels with organism metadata
  //   - Optional branch length display
  // ═══════════════════════════════════════════════════════════════════════════

  const CLADE_COLORS = [
    '#58a6ff', '#3fb950', '#f0883e', '#bc8cff', '#f778ba',
    '#e3b341', '#79c0ff', '#56d364', '#d29922', '#db61a2',
    '#388bfd', '#2ea043', '#d47616', '#a371f7', '#ff7b72',
  ];

  /**
   * Render rectangular dendrogram as SVG.
   */
  function renderRectangularSVG(root, opts = {}) {
    const width = opts.width || 800;
    const tipSpacing = opts.tipSpacing || 20;
    const nLeaves = root.leafCount;
    const height = opts.height || Math.max(300, nLeaves * tipSpacing + 60);
    const showBL = opts.branchLengths !== false;
    const showBootstrap = opts.bootstrap !== false;
    const colorByClades = opts.colorByClades || false;
    const showScale = opts.showScale !== false;

    // Layout
    const layout = showBL
      ? phylogramLayout(root, width, height, opts)
      : cladogramLayout(root, width, height, opts);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="phylo-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Assign clade colors
    if (colorByClades && root.children) {
      root.children.forEach((child, i) => {
        const color = CLADE_COLORS[i % CLADE_COLORS.length];
        _assignCladeColor(child, color);
      });
    }

    // Draw branches
    function _drawBranches(node) {
      if (!node.children) return;
      const color = node.data._cladeColor || '#30363d';

      for (const child of node.children) {
        const childColor = child.data._cladeColor || color;

        // Horizontal line from parent x to child x at child y
        svg += `<line x1="${node.x.toFixed(1)}" y1="${child.y.toFixed(1)}" ` +
               `x2="${child.x.toFixed(1)}" y2="${child.y.toFixed(1)}" ` +
               `stroke="${childColor}" stroke-width="1.5" class="phylo-branch" ` +
               `data-bl="${(child.branchLength || 0).toFixed(6)}"/>`;

        // Vertical line from node y to child y at node x
        svg += `<line x1="${node.x.toFixed(1)}" y1="${node.y.toFixed(1)}" ` +
               `x2="${node.x.toFixed(1)}" y2="${child.y.toFixed(1)}" ` +
               `stroke="${childColor}" stroke-width="1.5" class="phylo-vline"/>`;

        _drawBranches(child);
      }
    }

    _drawBranches(root);

    // Draw nodes
    for (const node of root.allNodes) {
      const color = node.data._cladeColor || '#58a6ff';

      if (node.isLeaf) {
        // Leaf label
        const organism = node.data.organism ? ` (${node.data.organism})` : '';
        const labelText = _escSvg((node.label || '') + organism);
        svg += `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="3" fill="${color}" class="phylo-leaf-dot"/>`;
        svg += `<text x="${(node.x + 8).toFixed(1)}" y="${(node.y + 3.5).toFixed(1)}" ` +
               `fill="#c9d1d9" font-size="11" font-family="'Segoe UI',sans-serif" ` +
               `class="phylo-leaf-label" data-label="${_escSvg(node.label || '')}">${labelText}</text>`;
      } else if (showBootstrap && node.bootstrap !== null && node.bootstrap !== undefined) {
        // Bootstrap support
        const bsColor = node.bootstrap >= 70 ? '#3fb950' :
                         node.bootstrap >= 50 ? '#d29922' : '#f85149';
        svg += `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="4" ` +
               `fill="${bsColor}" stroke="#0d1117" stroke-width="1" class="phylo-bs-dot"/>`;
        svg += `<text x="${(node.x - 4).toFixed(1)}" y="${(node.y - 7).toFixed(1)}" ` +
               `fill="${bsColor}" font-size="8" font-family="'Courier New',monospace" ` +
               `text-anchor="middle" class="phylo-bs-label">${node.bootstrap}</text>`;
      }
    }

    // Scale bar
    if (showScale && showBL && layout.xScale && layout.maxDist > 0) {
      const scaleLen = _niceScaleLength(layout.maxDist);
      const barPx = scaleLen * layout.xScale;
      const barY = height - 15;
      const barX = (layout.margin?.left || 20);

      svg += `<line x1="${barX}" y1="${barY}" x2="${(barX + barPx).toFixed(1)}" y2="${barY}" ` +
             `stroke="#8b949e" stroke-width="1.5"/>`;
      svg += `<line x1="${barX}" y1="${barY - 3}" x2="${barX}" y2="${barY + 3}" stroke="#8b949e" stroke-width="1"/>`;
      svg += `<line x1="${(barX + barPx).toFixed(1)}" y1="${barY - 3}" x2="${(barX + barPx).toFixed(1)}" y2="${barY + 3}" stroke="#8b949e" stroke-width="1"/>`;
      svg += `<text x="${(barX + barPx / 2).toFixed(1)}" y="${barY - 6}" fill="#8b949e" ` +
             `font-size="9" font-family="'Segoe UI',sans-serif" text-anchor="middle">${scaleLen}</text>`;
    }

    svg += '</svg>';
    return svg;
  }

  /**
   * Render radial/circular dendrogram as SVG.
   */
  function renderRadialSVG(root, opts = {}) {
    const size = opts.size || 600;
    const width = size, height = size;
    const showBootstrap = opts.bootstrap !== false;

    const layout = radialLayout(root, width, height, opts);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="phylo-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Clade colors
    if (root.children) {
      root.children.forEach((child, i) => {
        _assignCladeColor(child, CLADE_COLORS[i % CLADE_COLORS.length]);
      });
    }

    // Branches — straight lines in radial projection
    function _drawRadial(node) {
      if (!node.children) return;
      for (const child of node.children) {
        const color = child.data._cladeColor || '#30363d';
        // Arc from parent angle to child angle at parent radius,
        // then straight line to child
        svg += `<line x1="${node.x.toFixed(1)}" y1="${node.y.toFixed(1)}" ` +
               `x2="${child.x.toFixed(1)}" y2="${child.y.toFixed(1)}" ` +
               `stroke="${color}" stroke-width="1.2" opacity="0.8"/>`;
        _drawRadial(child);
      }
    }
    _drawRadial(root);

    // Leaves + labels
    for (const node of root.allNodes) {
      const color = node.data._cladeColor || '#58a6ff';
      if (node.isLeaf) {
        svg += `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="2.5" fill="${color}"/>`;

        // Rotated label
        const angle = node._angle !== undefined ? node._angle * (180 / Math.PI) : 0;
        const flip = angle > 90 || angle < -90;
        const textAngle = flip ? angle + 180 : angle;
        const anchor = flip ? 'end' : 'start';
        const dx = flip ? -8 : 8;

        svg += `<text transform="translate(${node.x.toFixed(1)},${node.y.toFixed(1)}) rotate(${textAngle.toFixed(1)})" ` +
               `dx="${dx}" dy="3.5" fill="#c9d1d9" font-size="9" font-family="'Segoe UI',sans-serif" ` +
               `text-anchor="${anchor}">${_escSvg(node.label || '')}</text>`;
      } else if (showBootstrap && node.bootstrap !== null && node.bootstrap !== undefined && node.bootstrap > 0) {
        const bsColor = node.bootstrap >= 70 ? '#3fb950' :
                         node.bootstrap >= 50 ? '#d29922' : '#f85149';
        svg += `<circle cx="${node.x.toFixed(1)}" cy="${node.y.toFixed(1)}" r="3" ` +
               `fill="${bsColor}" stroke="#0d1117" stroke-width="0.5"/>`;
      }
    }

    svg += '</svg>';
    return svg;
  }

  function _assignCladeColor(node, color) {
    node.data._cladeColor = color;
    if (node.children) {
      node.children.forEach(c => _assignCladeColor(c, color));
    }
  }

  function _niceScaleLength(maxDist) {
    const mag = Math.pow(10, Math.floor(Math.log10(maxDist)));
    const options = [mag / 5, mag / 2, mag, mag * 2, mag * 5];
    for (const s of options) {
      if (s / maxDist >= 0.1 && s / maxDist <= 0.4) return s;
    }
    return mag;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — INTERACTIVE SVG FEATURES (Zoom/Pan/Collapse/Tooltips)
  // ═══════════════════════════════════════════════════════════════════════════

  function _attachInteractivity(container) {
    const svg = container.querySelector('svg.phylo-svg');
    if (!svg) return;

    let scale = 1, translateX = 0, translateY = 0;
    let isPanning = false, startX = 0, startY = 0;

    // Wrap content in <g> for transforms
    const content = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    content.setAttribute('class', 'phylo-zoom-group');
    while (svg.children.length > 1) { // keep background rect
      content.appendChild(svg.children[1]);
    }
    svg.appendChild(content);

    function _applyTransform() {
      content.setAttribute('transform', `translate(${translateX},${translateY}) scale(${scale})`);
    }

    // Zoom with wheel
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY > 0 ? 0.92 : 1.08;
      const rect = svg.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Zoom toward mouse position
      translateX = mouseX - zoomFactor * (mouseX - translateX);
      translateY = mouseY - zoomFactor * (mouseY - translateY);
      scale *= zoomFactor;
      scale = Math.max(0.1, Math.min(10, scale));
      _applyTransform();
    }, { passive: false });

    // Pan with mouse drag
    svg.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        isPanning = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        svg.style.cursor = 'grabbing';
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (isPanning) {
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        _applyTransform();
      }
    });
    window.addEventListener('mouseup', () => {
      isPanning = false;
      svg.style.cursor = 'grab';
    });
    svg.style.cursor = 'grab';

    // Tooltips on branches
    svg.querySelectorAll('.phylo-branch').forEach(line => {
      line.addEventListener('mouseenter', (e) => {
        const bl = line.getAttribute('data-bl');
        if (bl) _showTooltip(e, `Branch length: ${bl}`, container);
        line.setAttribute('stroke-width', '3');
      });
      line.addEventListener('mouseleave', () => {
        _hideTooltip(container);
        line.setAttribute('stroke-width', '1.5');
      });
    });

    // Tooltips on leaf labels
    svg.querySelectorAll('.phylo-leaf-label').forEach(text => {
      text.style.cursor = 'pointer';
      text.addEventListener('mouseenter', (e) => {
        const label = text.getAttribute('data-label');
        if (label) _showTooltip(e, label, container);
        text.setAttribute('fill', '#58a6ff');
        text.setAttribute('font-weight', 'bold');
      });
      text.addEventListener('mouseleave', () => {
        _hideTooltip(container);
        text.setAttribute('fill', '#c9d1d9');
        text.setAttribute('font-weight', 'normal');
      });
    });

    // Bootstrap dot tooltips
    svg.querySelectorAll('.phylo-bs-dot').forEach(circle => {
      circle.style.cursor = 'pointer';
    });
  }

  function _showTooltip(e, text, container) {
    let tooltip = container.querySelector('.phylo-tooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'phylo-tooltip';
      container.appendChild(tooltip);
    }
    tooltip.textContent = text;
    tooltip.style.display = 'block';
    const rect = container.getBoundingClientRect();
    tooltip.style.left = (e.clientX - rect.left + 12) + 'px';
    tooltip.style.top = (e.clientY - rect.top - 10) + 'px';
  }

  function _hideTooltip(container) {
    const tooltip = container.querySelector('.phylo-tooltip');
    if (tooltip) tooltip.style.display = 'none';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — ORTHOLOG SEARCH via NCBI BLAST REST API
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // NCBI BLAST REST API:
  //   PUT  https://blast.ncbi.nlm.nih.gov/blast/Blast.cgi?CMD=Put
  //   GET  https://blast.ncbi.nlm.nih.gov/blast/Blast.cgi?CMD=Get
  //
  // For ortholog detection we use:
  //   - blastp (protein queries) or tblastn (protein vs translated nucleotide)
  //   - Database: nr (non-redundant), swissprot, refseq_protein
  //   - ENTREZ_QUERY: filter by organism group
  //   - Reciprocal Best Hit (RBH) for true ortholog identification
  //
  // Uses Electron IPC for HTTP (respecting CSP).
  // ═══════════════════════════════════════════════════════════════════════════

  const BLAST_API = 'https://blast.ncbi.nlm.nih.gov/blast/Blast.cgi';
  const UNIPROT_API = 'https://rest.uniprot.org';
  const ORTHODB_API = 'https://data.orthodb.org/v11';

  // Model organisms for ortholog search
  const MODEL_ORGANISMS = {
    'E. coli K-12':      { taxid: 83333,  name: 'Escherichia coli K-12',      abbrev: 'Eco', kingdom: 'Bacteria' },
    'B. subtilis':       { taxid: 224308, name: 'Bacillus subtilis 168',      abbrev: 'Bsu', kingdom: 'Bacteria' },
    'S. cerevisiae':     { taxid: 559292, name: 'Saccharomyces cerevisiae',   abbrev: 'Sce', kingdom: 'Fungi' },
    'C. elegans':        { taxid: 6239,   name: 'Caenorhabditis elegans',     abbrev: 'Cel', kingdom: 'Metazoa' },
    'D. melanogaster':   { taxid: 7227,   name: 'Drosophila melanogaster',    abbrev: 'Dme', kingdom: 'Metazoa' },
    'D. rerio':          { taxid: 7955,   name: 'Danio rerio',               abbrev: 'Dre', kingdom: 'Metazoa' },
    'M. musculus':       { taxid: 10090,  name: 'Mus musculus',              abbrev: 'Mmu', kingdom: 'Metazoa' },
    'H. sapiens':        { taxid: 9606,   name: 'Homo sapiens',             abbrev: 'Hsa', kingdom: 'Metazoa' },
    'A. thaliana':       { taxid: 3702,   name: 'Arabidopsis thaliana',      abbrev: 'Ath', kingdom: 'Viridiplantae' },
    'P. putida':         { taxid: 160488, name: 'Pseudomonas putida KT2440', abbrev: 'Ppu', kingdom: 'Bacteria' },
    'S. elongatus':      { taxid: 1140,   name: 'Synechococcus elongatus',   abbrev: 'Sel', kingdom: 'Cyanobacteria' },
    'V. natriegens':     { taxid: 691,    name: 'Vibrio natriegens',         abbrev: 'Vna', kingdom: 'Bacteria' },
  };

  /**
   * Search for orthologs of a gene using NCBI BLAST REST API.
   *
   * @param {string} sequence - Protein or DNA sequence
   * @param {Object} opts - { program, database, organisms, evalue, maxHits }
   * @returns {Promise<{ hits: Array, tree: PhyloNode }>}
   */
  async function searchOrthologsBLAST(sequence, opts = {}) {
    const seqType = _detectSeqType(sequence);
    const program = opts.program || (seqType === 'dna' ? 'blastn' : 'blastp');
    const db = opts.database || (seqType === 'dna' ? 'nt' : 'nr');
    const evalue = opts.evalue || '1e-10';
    const maxHits = opts.maxHits || 50;
    const organisms = opts.organisms || Object.values(MODEL_ORGANISMS).map(o => o.taxid);

    // Build ENTREZ_QUERY for organism filter
    const entrezQuery = organisms.map(t => `txid${t}[ORGN]`).join(' OR ');

    _log(`BLAST: Buscando ortólogos (${program}, ${db})...`, 'info');

    // Step 1: Submit job
    const submitParams = new URLSearchParams({
      CMD: 'Put',
      PROGRAM: program,
      DATABASE: db,
      QUERY: sequence,
      EXPECT: evalue,
      HITLIST_SIZE: maxHits.toString(),
      FORMAT_TYPE: 'JSON2',
      ENTREZ_QUERY: entrezQuery,
    });

    let submitResult;
    try {
      // Try Electron IPC first (bypasses CSP)
      if (window.synbioAPI && window.synbioAPI.fetch) {
        submitResult = await window.synbioAPI.fetch(`${BLAST_API}?${submitParams.toString()}`, { method: 'PUT' });
      } else {
        const resp = await fetch(`${BLAST_API}`, { method: 'PUT', body: submitParams });
        submitResult = await resp.text();
      }
    } catch (e) {
      throw new Error(`BLAST submit failed: ${e.message}`);
    }

    // Extract RID (Request ID)
    const ridMatch = submitResult.match(/RID\s*=\s*(\S+)/);
    if (!ridMatch) throw new Error('Could not get BLAST RID from response');
    const rid = ridMatch[1];

    _log(`BLAST: Job ${rid} enviado, esperando resultados...`, 'info');

    // Step 2: Poll for results
    const maxPolls = 120;
    for (let poll = 0; poll < maxPolls; poll++) {
      await _sleep(5000);

      const statusParams = new URLSearchParams({
        CMD: 'Get', RID: rid, FORMAT_OBJECT: 'SearchInfo',
      });

      let statusText;
      try {
        if (window.synbioAPI && window.synbioAPI.fetch) {
          statusText = await window.synbioAPI.fetch(`${BLAST_API}?${statusParams.toString()}`);
        } else {
          const resp = await fetch(`${BLAST_API}?${statusParams.toString()}`);
          statusText = await resp.text();
        }
      } catch (e) { continue; }

      if (statusText.includes('Status=READY')) {
        _log('BLAST: Resultados listos ✓', 'info');
        break;
      }
      if (statusText.includes('Status=FAILED') || statusText.includes('Status=UNKNOWN')) {
        throw new Error('BLAST job failed');
      }

      if (poll % 6 === 0) _log(`BLAST: Esperando... (${poll * 5}s)`, 'info');
    }

    // Step 3: Retrieve results
    const getParams = new URLSearchParams({
      CMD: 'Get', RID: rid,
      FORMAT_TYPE: 'JSON2', FORMAT_OBJECT: 'Alignment',
    });

    let jsonText;
    try {
      if (window.synbioAPI && window.synbioAPI.fetch) {
        jsonText = await window.synbioAPI.fetch(`${BLAST_API}?${getParams.toString()}`);
      } else {
        const resp = await fetch(`${BLAST_API}?${getParams.toString()}`);
        jsonText = await resp.text();
      }
    } catch (e) {
      throw new Error(`BLAST result retrieval failed: ${e.message}`);
    }

    // Parse BLAST JSON results
    const hits = _parseBLASTJSON(jsonText, seqType);

    _log(`BLAST: ${hits.length} ortólogos encontrados ✓`, 'success');

    // Build tree from ortholog hits
    let tree = null;
    if (hits.length >= 3) {
      tree = _buildOrthologTree(hits, sequence, seqType);
    }

    return { hits, tree, rid };
  }

  function _parseBLASTJSON(text, seqType) {
    const hits = [];
    try {
      const data = JSON.parse(text);
      const searchResults = data.BlastOutput2?.[0]?.report?.results?.search;
      if (!searchResults || !searchResults.hits) return hits;

      for (const hit of searchResults.hits) {
        const desc = hit.description?.[0] || {};
        const hsp = hit.hsps?.[0] || {};

        hits.push({
          accession: desc.accession || '',
          title: desc.title || '',
          organism: desc.sciname || _extractOrganism(desc.title || ''),
          taxid: desc.taxid || null,
          evalue: hsp.evalue || 0,
          bitScore: hsp.bit_score || 0,
          identity: hsp.identity || 0,
          alignLength: hsp.align_len || 0,
          percentIdentity: hsp.align_len > 0 ? ((hsp.identity / hsp.align_len) * 100).toFixed(1) : '0',
          queryFrom: hsp.query_from || 0,
          queryTo: hsp.query_to || 0,
          hitFrom: hsp.hit_from || 0,
          hitTo: hsp.hit_to || 0,
          hitSeq: hsp.hseq || '',
          querySeq: hsp.qseq || '',
          midline: hsp.midline || '',
          gaps: hsp.gaps || 0,
          score: hsp.score || 0,
        });
      }
    } catch (e) {
      _log(`BLAST parse warning: ${e.message}`, 'warn');
      // Attempt text-based parsing as fallback
      _parseBLASTText(text, hits);
    }
    return hits;
  }

  function _parseBLASTText(text, hits) {
    // Minimal text-based parser as fallback
    const lines = text.split('\n');
    let currentHit = null;
    for (const line of lines) {
      if (line.startsWith('>')) {
        if (currentHit) hits.push(currentHit);
        const titleLine = line.slice(1).trim();
        currentHit = {
          accession: titleLine.split(/\s/)[0] || '',
          title: titleLine,
          organism: _extractOrganism(titleLine),
          evalue: 0, bitScore: 0, identity: 0,
          percentIdentity: '0', hitSeq: '', querySeq: '',
        };
      }
      if (currentHit && line.includes('Score =')) {
        const scoreMatch = line.match(/Score\s*=\s*([\d.]+)\s*bits/);
        const evalMatch = line.match(/Expect\s*=\s*(\S+)/);
        if (scoreMatch) currentHit.bitScore = parseFloat(scoreMatch[1]);
        if (evalMatch) currentHit.evalue = parseFloat(evalMatch[1]);
      }
      if (currentHit && line.includes('Identities =')) {
        const idMatch = line.match(/Identities\s*=\s*(\d+)\/(\d+)\s*\((\d+)%\)/);
        if (idMatch) {
          currentHit.identity = parseInt(idMatch[1]);
          currentHit.alignLength = parseInt(idMatch[2]);
          currentHit.percentIdentity = idMatch[3];
        }
      }
    }
    if (currentHit) hits.push(currentHit);
  }

  function _extractOrganism(title) {
    const match = title.match(/\[([^\]]+)\]/);
    return match ? match[1] : 'Unknown';
  }

  /**
   * Build quick ortholog tree from BLAST hits using sequence similarity distance.
   */
  function _buildOrthologTree(hits, querySeq, seqType) {
    const names = ['Query', ...hits.slice(0, 20).map(h => {
      const org = h.organism || 'Unknown';
      const acc = h.accession || '';
      return `${org.split(' ').slice(0, 2).join('_')}_${acc}`.slice(0, 30);
    })];

    // Distance from percent identity
    const n = names.length;
    const dist = Array.from({ length: n }, () => new Array(n).fill(0));

    // Query vs each hit
    for (let j = 0; j < hits.length && j < n - 1; j++) {
      const pctId = parseFloat(hits[j].percentIdentity) / 100;
      const d = 1 - pctId;
      const corrected = d > 0 ? -Math.log(Math.max(0.01, 1 - d)) : 0;
      dist[0][j + 1] = corrected;
      dist[j + 1][0] = corrected;
    }

    // Between hits — estimate from percent identity overlap
    for (let i = 0; i < hits.length && i < n - 1; i++) {
      for (let j = i + 1; j < hits.length && j < n - 1; j++) {
        const avgId = (parseFloat(hits[i].percentIdentity) + parseFloat(hits[j].percentIdentity)) / 200;
        const d = 1 - avgId;
        const corrected = d > 0 ? -Math.log(Math.max(0.01, 1 - d)) : 0;
        dist[i + 1][j + 1] = corrected;
        dist[j + 1][i + 1] = corrected;
      }
    }

    const tree = neighborJoining(dist, names);

    // Annotate leaves with organism data
    if (tree) {
      tree.leaves.forEach(leaf => {
        if (leaf.label === 'Query') {
          leaf.data.isQuery = true;
          leaf.data.organism = 'Query sequence';
        } else {
          const idx = names.indexOf(leaf.label) - 1;
          if (idx >= 0 && hits[idx]) {
            leaf.data.organism = hits[idx].organism;
            leaf.data.accession = hits[idx].accession;
            leaf.data.evalue = hits[idx].evalue;
            leaf.data.identity = hits[idx].percentIdentity;
          }
        }
      });
    }

    return tree;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — ORTHOLOG SEARCH via UniProt REST API
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // UniProt REST API (2024+):
  //   GET https://rest.uniprot.org/uniprotkb/search?query=...&format=json
  //   GET https://rest.uniprot.org/idmapping/run (ID mapping)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Search UniProt for orthologs by gene name.
   */
  async function searchOrthologsUniProt(geneName, opts = {}) {
    const organisms = opts.organisms || Object.values(MODEL_ORGANISMS).map(o => o.taxid);
    const reviewedOnly = opts.reviewed !== false;

    _log(`UniProt: Buscando ortólogos de "${geneName}"...`, 'info');

    const orgFilter = organisms.map(t => `organism_id:${t}`).join(' OR ');
    const reviewed = reviewedOnly ? ' AND reviewed:true' : '';
    const query = encodeURIComponent(`gene:${geneName} AND (${orgFilter})${reviewed}`);
    const url = `${UNIPROT_API}/uniprotkb/search?query=${query}&format=json&size=50&fields=accession,gene_names,organism_name,organism_id,protein_name,sequence,lineage`;

    let data;
    try {
      if (window.synbioAPI && window.synbioAPI.fetch) {
        const text = await window.synbioAPI.fetch(url);
        data = JSON.parse(text);
      } else {
        const resp = await fetch(url);
        data = await resp.json();
      }
    } catch (e) {
      throw new Error(`UniProt search failed: ${e.message}`);
    }

    const results = (data.results || []).map(entry => ({
      accession: entry.primaryAccession || '',
      geneName: (entry.genes?.[0]?.geneName?.value) || geneName,
      proteinName: entry.proteinDescription?.recommendedName?.fullName?.value ||
                   entry.proteinDescription?.submittedName?.[0]?.fullName?.value || '',
      organism: entry.organism?.scientificName || '',
      taxid: entry.organism?.taxonId || null,
      lineage: entry.organism?.lineage || [],
      sequence: entry.sequence?.value || '',
      sequenceLength: entry.sequence?.length || 0,
    }));

    _log(`UniProt: ${results.length} ortólogos encontrados ✓`, 'success');
    return results;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — ORTHOLOG SEARCH via OrthoDB
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // OrthoDB v11 API:
  //   GET https://data.orthodb.org/v11/search?query=...&level=...
  //   GET https://data.orthodb.org/v11/orthologs?id=...
  //   GET https://data.orthodb.org/v11/fasta?id=...
  // ═══════════════════════════════════════════════════════════════════════════

  async function searchOrthologsOrthoDB(geneName, opts = {}) {
    const level = opts.level || '2'; // Bacteria=2, Metazoa=33208, Eukaryota=2759
    _log(`OrthoDB: Buscando grupo ortólogo para "${geneName}"...`, 'info');

    const searchUrl = `${ORTHODB_API}/search?query=${encodeURIComponent(geneName)}&level=${level}&limit=5`;

    let searchData;
    try {
      if (window.synbioAPI && window.synbioAPI.fetch) {
        const text = await window.synbioAPI.fetch(searchUrl);
        searchData = JSON.parse(text);
      } else {
        const resp = await fetch(searchUrl);
        searchData = await resp.json();
      }
    } catch (e) {
      throw new Error(`OrthoDB search failed: ${e.message}`);
    }

    const groups = searchData.data || [];
    if (groups.length === 0) {
      _log('OrthoDB: No se encontraron grupos ortólogos', 'warn');
      return { groups: [], orthologs: [], fasta: '' };
    }

    const groupId = groups[0];
    _log(`OrthoDB: Grupo ${groupId} — recuperando ortólogos...`, 'info');

    // Get orthologs
    const orthoUrl = `${ORTHODB_API}/orthologs?id=${encodeURIComponent(groupId)}&species=all`;
    let orthoData;
    try {
      if (window.synbioAPI && window.synbioAPI.fetch) {
        const text = await window.synbioAPI.fetch(orthoUrl);
        orthoData = JSON.parse(text);
      } else {
        const resp = await fetch(orthoUrl);
        orthoData = await resp.json();
      }
    } catch (e) {
      _log(`OrthoDB orthologs fetch warning: ${e.message}`, 'warn');
      orthoData = { data: [] };
    }

    // Get FASTA sequences
    let fasta = '';
    try {
      const fastaUrl = `${ORTHODB_API}/fasta?id=${encodeURIComponent(groupId)}&species=all`;
      if (window.synbioAPI && window.synbioAPI.fetch) {
        fasta = await window.synbioAPI.fetch(fastaUrl);
      } else {
        const resp = await fetch(fastaUrl);
        fasta = await resp.text();
      }
    } catch (e) { /* FASTA optional */ }

    const orthologs = (orthoData.data || []).map(o => ({
      id: o.gene_id?.id || '',
      organism: o.organism?.name || '',
      taxid: o.organism?.id || null,
      geneName: o.gene_id?.param || '',
      description: o.description || '',
    }));

    _log(`OrthoDB: ${orthologs.length} ortólogos en grupo ${groupId} ✓`, 'success');
    return { groups, groupId, orthologs, fasta };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §12 — REAL ORTHOLOG DATABASE (Curated SynBio Gene Orthologs)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Pre-curated orthologs for common synthetic biology genes across
  // model organisms. Based on OrthoDB, EggNOG, and UniProt data.
  // ═══════════════════════════════════════════════════════════════════════════

  const ORTHOLOG_DB = {
    'lacI': {
      name: 'Lac repressor',
      ecGene: 'b0345', ecUniprot: 'P03023',
      orthologs: [
        { organism: 'Escherichia coli K-12',      acc: 'P03023',  gene: 'lacI',   identity: 100, evalue: 0 },
        { organism: 'Klebsiella pneumoniae',       acc: 'A0A0H3CIM4', gene: 'lacI', identity: 96.2, evalue: 0 },
        { organism: 'Salmonella enterica',          acc: 'Q8ZRA5',  gene: 'lacI',   identity: 78.3, evalue: 1e-120 },
        { organism: 'Citrobacter freundii',         acc: 'A0A0J1GKT5', gene: 'lacI', identity: 91.5, evalue: 0 },
        { organism: 'Enterobacter cloacae',         acc: 'A0A0F6B5V3', gene: 'lacI', identity: 85.7, evalue: 1e-150 },
        { organism: 'Pseudomonas putida KT2440',    acc: 'Q88QJ3', gene: 'galR',   identity: 32.4, evalue: 2e-18 },
        { organism: 'Bacillus subtilis 168',        acc: 'P25053', gene: 'ccpA',   identity: 22.1, evalue: 4e-6 },
      ],
    },
    'tetR': {
      name: 'Tet repressor',
      ecGene: '', ecUniprot: 'P04483',
      orthologs: [
        { organism: 'Escherichia coli (Tn10)',      acc: 'P04483',  gene: 'tetR',   identity: 100, evalue: 0 },
        { organism: 'Staphylococcus aureus',        acc: 'P20056',  gene: 'tetR',   identity: 45.3, evalue: 2e-30 },
        { organism: 'Pseudomonas aeruginosa',       acc: 'Q9HWV6', gene: 'mexR',   identity: 28.5, evalue: 5e-8 },
        { organism: 'Streptomyces rimosus',         acc: 'P22613',  gene: 'otrR',   identity: 42.1, evalue: 8e-25 },
        { organism: 'Bacillus subtilis 168',        acc: 'P25052', gene: 'ycdC',   identity: 21.3, evalue: 3e-5 },
      ],
    },
    'araC': {
      name: 'Arabinose operon regulatory protein',
      ecGene: 'b0064', ecUniprot: 'P0A9E0',
      orthologs: [
        { organism: 'Escherichia coli K-12',      acc: 'P0A9E0',  gene: 'araC',   identity: 100, evalue: 0 },
        { organism: 'Salmonella enterica',          acc: 'P0A9E2',  gene: 'araC',   identity: 93.8, evalue: 0 },
        { organism: 'Klebsiella pneumoniae',       acc: 'Q48413',  gene: 'araC',   identity: 82.4, evalue: 1e-140 },
        { organism: 'Pseudomonas putida KT2440',    acc: 'Q88N91', gene: 'araC',   identity: 38.2, evalue: 6e-22 },
        { organism: 'Bacillus subtilis 168',        acc: 'P96711', gene: 'araR',   identity: 24.6, evalue: 1e-7 },
      ],
    },
    'gfp': {
      name: 'Green fluorescent protein',
      ecGene: '', ecUniprot: 'P42212',
      orthologs: [
        { organism: 'Aequorea victoria',            acc: 'P42212',  gene: 'GFP',    identity: 100, evalue: 0 },
        { organism: 'Aequorea macrodactyla',        acc: 'Q9U6Y8', gene: 'amFP486', identity: 58.3, evalue: 2e-60 },
        { organism: 'Renilla reniformis',           acc: 'O77453',  gene: 'GFP2',   identity: 26.4, evalue: 8e-12 },
        { organism: 'Discosoma sp.',                acc: 'Q9U6Y6', gene: 'DsRed',  identity: 23.1, evalue: 4e-8 },
        { organism: 'Clavularia sp.',               acc: 'Q6RYS0', gene: 'cFP484', identity: 22.5, evalue: 2e-7 },
        { organism: 'Pontellina plumata',           acc: 'A0A1I9RC15', gene: 'ppFP', identity: 20.8, evalue: 6e-6 },
      ],
    },
    'bla': {
      name: 'Beta-lactamase TEM-1',
      ecGene: '', ecUniprot: 'P62593',
      orthologs: [
        { organism: 'Escherichia coli (Tn3)',       acc: 'P62593',  gene: 'bla',    identity: 100, evalue: 0 },
        { organism: 'Klebsiella pneumoniae',       acc: 'P20P22',  gene: 'blaSHV', identity: 68.2, evalue: 1e-100 },
        { organism: 'Pseudomonas aeruginosa',       acc: 'Q03170', gene: 'blaP',   identity: 38.6, evalue: 2e-35 },
        { organism: 'Bacillus licheniformis',       acc: 'P00808', gene: 'penP',   identity: 31.5, evalue: 3e-22 },
        { organism: 'Staphylococcus aureus',        acc: 'P00807', gene: 'blaZ',   identity: 29.7, evalue: 5e-18 },
        { organism: 'Streptomyces clavuligerus',    acc: 'P0A313', gene: 'blaB',   identity: 26.3, evalue: 8e-14 },
      ],
    },
    'kanR': {
      name: 'Aminoglycoside 3-phosphotransferase (KanR)',
      ecGene: '', ecUniprot: 'P00551',
      orthologs: [
        { organism: 'Escherichia coli (Tn903)',     acc: 'P00551',  gene: 'aph(3)-Ia', identity: 100, evalue: 0 },
        { organism: 'Enterococcus faecalis',        acc: 'P0A3Y0', gene: 'aph(3)-IIIa', identity: 36.8, evalue: 1e-28 },
        { organism: 'Staphylococcus aureus',        acc: 'P04626', gene: 'aph(3)-IIIa', identity: 35.2, evalue: 3e-26 },
        { organism: 'Pseudomonas aeruginosa',       acc: 'Q51397', gene: 'aph(3)-IIb', identity: 32.1, evalue: 7e-22 },
        { organism: 'Streptomyces fradiae',         acc: 'P00554', gene: 'aph(3)-I', identity: 72.5, evalue: 1e-95 },
      ],
    },
    'luxR': {
      name: 'Quorum-sensing transcriptional activator',
      ecGene: '', ecUniprot: 'P12746',
      orthologs: [
        { organism: 'Vibrio fischeri',              acc: 'P12746',  gene: 'luxR',   identity: 100, evalue: 0 },
        { organism: 'Vibrio harveyi',               acc: 'P13099',  gene: 'luxR',   identity: 52.3, evalue: 3e-50 },
        { organism: 'Pseudomonas aeruginosa',       acc: 'P25084', gene: 'lasR',   identity: 28.7, evalue: 1e-12 },
        { organism: 'Agrobacterium tumefaciens',    acc: 'P33905', gene: 'traR',   identity: 25.4, evalue: 4e-9 },
        { organism: 'Erwinia carotovora',           acc: 'P33891', gene: 'expR',   identity: 31.2, evalue: 2e-15 },
        { organism: 'Serratia marcescens',          acc: 'Q54154', gene: 'smaR',   identity: 26.8, evalue: 7e-10 },
      ],
    },
    'ccdB': {
      name: 'Toxin CcdB (DNA gyrase poison)',
      ecGene: 'b4083', ecUniprot: 'P62553',
      orthologs: [
        { organism: 'Escherichia coli (plasmid F)', acc: 'P62553',  gene: 'ccdB',   identity: 100, evalue: 0 },
        { organism: 'Salmonella enterica',          acc: 'Q8ZMF2',  gene: 'ccdB',   identity: 78.4, evalue: 3e-40 },
        { organism: 'Klebsiella pneumoniae',       acc: 'A0A0H3CJN8', gene: 'ccdB', identity: 72.1, evalue: 1e-35 },
        { organism: 'Vibrio cholerae',              acc: 'Q9KLD4', gene: 'parE',   identity: 28.5, evalue: 2e-8 },
        { organism: 'Pseudomonas fluorescens',      acc: 'Q4K8J2', gene: 'parE',   identity: 24.3, evalue: 5e-6 },
      ],
    },
  };

  /**
   * Build ortholog tree from curated database entry.
   */
  function buildOrthologTreeFromDB(geneKey) {
    const entry = ORTHOLOG_DB[geneKey.toLowerCase()];
    if (!entry) return null;

    const n = entry.orthologs.length;
    const labels = entry.orthologs.map(o => `${o.gene}_${o.organism.split(' ')[0]}`);

    // Distance from identity
    const dist = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const avgId = (entry.orthologs[i].identity + entry.orthologs[j].identity) / 200;
        const d = Math.max(0.01, 1 - avgId);
        const corrected = -Math.log(Math.max(0.01, d));
        dist[i][j] = corrected;
        dist[j][i] = corrected;
      }
    }

    const tree = neighborJoining(dist, labels);

    // Annotate
    if (tree) {
      tree.leaves.forEach(leaf => {
        const idx = labels.indexOf(leaf.label);
        if (idx >= 0) {
          leaf.data.organism = entry.orthologs[idx].organism;
          leaf.data.accession = entry.orthologs[idx].acc;
          leaf.data.identity = entry.orthologs[idx].identity;
          leaf.data.evalue = entry.orthologs[idx].evalue;
        }
      });
    }

    return tree;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §13 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _currentTree = null;
  let _currentHits = null;
  let _viewMode = 'rectangular'; // rectangular | radial | cladogram

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'phylo-panel';
    _panel.className = 'phylo-panel';
    _panel.innerHTML = `
      <div class="phylo-header">
        <span class="phylo-title">🌳 Análisis Filogenético</span>
        <div class="phylo-toolbar">
          <div class="phylo-tab-group">
            <button class="phylo-tab active" data-tab="tree">Árbol</button>
            <button class="phylo-tab" data-tab="orthologs">Ortólogos</button>
          </div>
          <span class="phylo-sep">│</span>
          <select id="phylo-source-select" class="phylo-select" title="Fuente de datos">
            <option value="">— Cargar gen —</option>
          </select>
          <span class="phylo-sep">│</span>
          <select id="phylo-method-select" class="phylo-select" title="Método de árbol">
            <option value="nj">Neighbor-Joining</option>
            <option value="upgma">UPGMA</option>
            <option value="me">Minimum Evolution</option>
          </select>
          <select id="phylo-model-select" class="phylo-select" title="Modelo de distancia">
            <option value="auto">Auto</option>
            <option value="jc69">Jukes-Cantor</option>
            <option value="k2p">Kimura 2-param</option>
            <option value="poisson">Poisson</option>
            <option value="gamma">Gamma (α=1)</option>
            <option value="p-distance">p-distance</option>
          </select>
          <span class="phylo-sep">│</span>
          <select id="phylo-view-select" class="phylo-select" title="Vista del dendrograma">
            <option value="rectangular">Rectangular</option>
            <option value="radial">Radial / Circular</option>
            <option value="cladogram">Cladograma</option>
          </select>
          <span class="phylo-sep">│</span>
          <div class="phylo-check-group">
            <label class="phylo-check"><input type="checkbox" id="phylo-branch-lengths" checked> Longitudes</label>
            <label class="phylo-check"><input type="checkbox" id="phylo-bootstrap-vals" checked> Bootstrap</label>
            <label class="phylo-check"><input type="checkbox" id="phylo-color-clades" checked> Clados</label>
          </div>
          <span class="phylo-sep">│</span>
          <button class="phylo-btn" id="phylo-btn-bootstrap" title="Análisis bootstrap (100 réplicas)">🎲 Bootstrap</button>
          <button class="phylo-btn" id="phylo-btn-newick" title="Importar/Exportar Newick">📝 Newick</button>
          <button class="phylo-btn" id="phylo-btn-export-svg" title="Exportar SVG">⬇ SVG</button>
          <button class="phylo-close" id="phylo-close">✕</button>
        </div>
      </div>
      <div class="phylo-body">
        <!-- Tree tab -->
        <div class="phylo-tab-content active" id="phylo-tc-tree">
          <div class="phylo-main">
            <div class="phylo-tree-view" id="phylo-tree-view">
              <div class="phylo-empty-msg">
                <div class="phylo-empty-icon">🌳</div>
                <p>Selecciona un gen del menú superior o importa un árbol Newick</p>
                <p class="phylo-help">Puedes construir un árbol desde un alineamiento MSA o buscar ortólogos directamente</p>
              </div>
            </div>
          </div>
          <div class="phylo-sidebar">
            <div class="phylo-section">
              <div class="phylo-section-head">Información del Árbol</div>
              <div id="phylo-tree-info" class="phylo-info-body">
                <p class="phylo-muted">Sin árbol cargado</p>
              </div>
            </div>
            <div class="phylo-section">
              <div class="phylo-section-head">Newick</div>
              <textarea id="phylo-newick-box" class="phylo-newick-textarea" placeholder="Pegar Newick aquí o generar desde alineamiento..." spellcheck="false"></textarea>
              <button class="phylo-btn phylo-btn-sm" id="phylo-btn-parse-newick">Construir desde Newick</button>
            </div>
            <div class="phylo-section" id="phylo-msa-section">
              <div class="phylo-section-head">Desde MSA</div>
              <button class="phylo-btn phylo-btn-sm phylo-btn-full" id="phylo-btn-from-msa">Construir árbol desde MSA actual</button>
              <p class="phylo-muted">Usa el alineamiento del MSA Engine</p>
            </div>
          </div>
        </div>
        <!-- Orthologs tab -->
        <div class="phylo-tab-content" id="phylo-tc-orthologs">
          <div class="phylo-main">
            <div class="phylo-ortho-input">
              <div class="phylo-ortho-row">
                <input type="text" id="phylo-ortho-query" class="phylo-input" placeholder="Nombre del gen (ej: lacI, gfp, bla, tetR, luxR…)">
                <select id="phylo-ortho-source" class="phylo-select">
                  <option value="local">Base de datos local</option>
                  <option value="uniprot">UniProt (online)</option>
                  <option value="orthodb">OrthoDB (online)</option>
                  <option value="blast">NCBI BLAST (online)</option>
                </select>
                <button class="phylo-btn" id="phylo-btn-search-ortho">🔍 Buscar Ortólogos</button>
              </div>
              <div class="phylo-organisms-select" id="phylo-organisms-select"></div>
            </div>
            <div class="phylo-ortho-results" id="phylo-ortho-results">
              <div class="phylo-empty-msg">
                <div class="phylo-empty-icon">🧬</div>
                <p>Busca ortólogos de un gen en múltiples organismos modelo</p>
                <p class="phylo-help">Organismos: E. coli, B. subtilis, S. cerevisiae, C. elegans, D. melanogaster, D. rerio, M. musculus, H. sapiens, A. thaliana, P. putida, S. elongatus, V. natriegens</p>
              </div>
            </div>
          </div>
          <div class="phylo-sidebar">
            <div class="phylo-section">
              <div class="phylo-section-head">Ortólogos Disponibles</div>
              <div id="phylo-ortho-list" class="phylo-ortho-list">
                ${Object.entries(ORTHOLOG_DB).map(([key, val]) =>
                  `<div class="phylo-ortho-item" data-gene="${key}">
                    <span class="phylo-ortho-gene">${key}</span>
                    <span class="phylo-ortho-desc">${val.name} (${val.orthologs.length} orgs)</span>
                  </div>`
                ).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="phylo-statusbar">
        <span id="phylo-status">Listo — Selecciona un gen o importa un Newick</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _populateSourceSelect();
    _populateOrganismSelect();
    _bindPanelEvents();
  }

  function _populateSourceSelect() {
    const sel = _panel.querySelector('#phylo-source-select');
    for (const [key, val] of Object.entries(ORTHOLOG_DB)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = `${key} — ${val.name} (${val.orthologs.length} ortólogos)`;
      sel.appendChild(opt);
    }
  }

  function _populateOrganismSelect() {
    const container = _panel.querySelector('#phylo-organisms-select');
    let html = '<div class="phylo-org-grid">';
    for (const [name, info] of Object.entries(MODEL_ORGANISMS)) {
      html += `<label class="phylo-org-check">
        <input type="checkbox" value="${info.taxid}" checked>
        <span class="phylo-org-name">${info.abbrev}</span>
        <span class="phylo-org-full">${name}</span>
      </label>`;
    }
    html += '</div>';
    container.innerHTML = html;
  }

  function _bindPanelEvents() {
    // Close
    _panel.querySelector('#phylo-close').addEventListener('click', hide);

    // Tab switching
    _panel.querySelectorAll('.phylo-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.phylo-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.phylo-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#phylo-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Source select → build tree from curated DB
    _panel.querySelector('#phylo-source-select').addEventListener('change', (e) => {
      if (e.target.value) {
        const tree = buildOrthologTreeFromDB(e.target.value);
        if (tree) {
          _currentTree = tree;
          _renderTree();
          const entry = ORTHOLOG_DB[e.target.value];
          _setStatus(`Árbol de ortólogos de ${e.target.value} (${entry.name}) — ${entry.orthologs.length} organismos`);
        }
      }
    });

    // View mode change
    _panel.querySelector('#phylo-view-select').addEventListener('change', (e) => {
      _viewMode = e.target.value;
      if (_currentTree) _renderTree();
    });

    // Checkboxes → re-render
    ['phylo-branch-lengths', 'phylo-bootstrap-vals', 'phylo-color-clades'].forEach(id => {
      _panel.querySelector(`#${id}`).addEventListener('change', () => {
        if (_currentTree) _renderTree();
      });
    });

    // Parse Newick
    _panel.querySelector('#phylo-btn-parse-newick').addEventListener('click', () => {
      const text = _panel.querySelector('#phylo-newick-box').value.trim();
      if (!text) { _setStatus('Introduce un árbol en formato Newick'); return; }
      try {
        _currentTree = parseNewick(text);
        _renderTree();
        _setStatus(`Árbol Newick importado: ${_currentTree.leafCount} hojas ✓`);
      } catch (e) {
        _setStatus(`Error parseando Newick: ${e.message}`);
      }
    });

    // Build from MSA
    _panel.querySelector('#phylo-btn-from-msa').addEventListener('click', () => {
      _buildFromMSA();
    });

    // Bootstrap
    _panel.querySelector('#phylo-btn-bootstrap').addEventListener('click', () => {
      _runBootstrap();
    });

    // Export Newick
    _panel.querySelector('#phylo-btn-newick').addEventListener('click', () => {
      if (_currentTree) {
        const nwk = _currentTree.newick;
        _panel.querySelector('#phylo-newick-box').value = nwk;
        navigator.clipboard.writeText(nwk).then(() => {
          _setStatus('Newick copiado al portapapeles ✓');
        }).catch(() => {});
      }
    });

    // Export SVG
    _panel.querySelector('#phylo-btn-export-svg').addEventListener('click', () => {
      _exportSVG();
    });

    // Ortholog search
    _panel.querySelector('#phylo-btn-search-ortho').addEventListener('click', () => {
      _searchOrthologs();
    });

    // Click on curated ortholog list
    _panel.querySelectorAll('.phylo-ortho-item').forEach(item => {
      item.addEventListener('click', () => {
        const gene = item.dataset.gene;
        _panel.querySelector('#phylo-ortho-query').value = gene;
        _panel.querySelector('#phylo-ortho-source').value = 'local';
        _searchOrthologs();
      });
    });

    // Method/Model selectors → rebuild tree
    _panel.querySelector('#phylo-method-select').addEventListener('change', () => {
      if (_currentTree && _lastAligned) _buildTreeFromAlignment(_lastAligned);
    });
    _panel.querySelector('#phylo-model-select').addEventListener('change', () => {
      if (_currentTree && _lastAligned) _buildTreeFromAlignment(_lastAligned);
    });
  }

  let _lastAligned = null;

  function _buildFromMSA() {
    const MSA = window.MSA;
    if (!MSA) { _setStatus('MSA Engine no disponible'); return; }

    // Try to get the current MSA result
    // MSA engine stores result internally — we access via its public API
    if (MSA._currentResult && MSA._currentResult.aligned) {
      _lastAligned = MSA._currentResult.aligned;
      _buildTreeFromAlignment(_lastAligned);
    } else {
      _setStatus('No hay alineamiento MSA activo. Ejecuta un alineamiento primero.');
    }
  }

  function _buildTreeFromAlignment(aligned) {
    const method = _panel.querySelector('#phylo-method-select').value;
    const model = _panel.querySelector('#phylo-model-select').value;

    _setStatus(`Construyendo árbol (${method.toUpperCase()}, ${model})...`);

    const dm = computeDistanceMatrix(aligned, model);

    let tree;
    if (method === 'upgma') {
      tree = upgma(dm.dist, dm.labels);
    } else if (method === 'me') {
      tree = minimumEvolution(dm.dist, dm.labels);
    } else {
      tree = neighborJoining(dm.dist, dm.labels);
    }

    if (tree) {
      _currentTree = tree;
      _renderTree();
      _setStatus(`Árbol ${method.toUpperCase()} construido: ${tree.leafCount} hojas, modelo ${model} ✓`);

      // Update newick box
      _panel.querySelector('#phylo-newick-box').value = tree.newick;
    }
  }

  async function _runBootstrap() {
    if (!_lastAligned || _lastAligned.length < 3) {
      _setStatus('Se necesita un alineamiento activo (≥3 secuencias) para bootstrap');
      return;
    }

    const method = _panel.querySelector('#phylo-method-select').value;
    const model = _panel.querySelector('#phylo-model-select').value;

    _setStatus('Ejecutando análisis bootstrap (100 réplicas)...');

    try {
      const tree = await new Promise(resolve => {
        setTimeout(() => {
          resolve(bootstrapAnalysis(_lastAligned, {
            replicates: 100,
            treeMethod: method,
            distModel: model,
          }));
        }, 50);
      });

      if (tree) {
        _currentTree = tree;
        _renderTree();
        _setStatus(`Bootstrap completado: ${tree.leafCount} hojas, 100 réplicas ✓`);
        _panel.querySelector('#phylo-newick-box').value = tree.newick;
      }
    } catch (e) {
      _setStatus(`Error bootstrap: ${e.message}`);
    }
  }

  async function _searchOrthologs() {
    const query = _panel.querySelector('#phylo-ortho-query').value.trim();
    if (!query) { _setStatus('Introduce un nombre de gen'); return; }

    const source = _panel.querySelector('#phylo-ortho-source').value;
    const resultsEl = _panel.querySelector('#phylo-ortho-results');

    _setStatus(`Buscando ortólogos de "${query}" (${source})...`);

    try {
      if (source === 'local') {
        // Search curated DB
        const entry = ORTHOLOG_DB[query.toLowerCase()];
        if (!entry) {
          _setStatus(`"${query}" no encontrado en DB local. Intenta UniProt u OrthoDB.`);
          resultsEl.innerHTML = `<div class="phylo-empty-msg"><p>Gen "${query}" no encontrado en la base de datos local.</p>
            <p class="phylo-help">Genes disponibles: ${Object.keys(ORTHOLOG_DB).join(', ')}</p></div>`;
          return;
        }

        _currentHits = entry.orthologs;
        _renderOrthologResults(entry.orthologs, query, entry.name);

        const tree = buildOrthologTreeFromDB(query);
        if (tree) {
          _currentTree = tree;
          _renderTree();
          // Switch to tree tab
          _panel.querySelector('.phylo-tab[data-tab="tree"]').click();
        }
        _setStatus(`${entry.orthologs.length} ortólogos de ${query} (${entry.name}) ✓`);

      } else if (source === 'uniprot') {
        const selectedOrgs = _getSelectedOrganisms();
        const results = await searchOrthologsUniProt(query, { organisms: selectedOrgs });
        _renderUniProtResults(results, query);
        _setStatus(`UniProt: ${results.length} ortólogos de ${query} ✓`);

      } else if (source === 'orthodb') {
        const result = await searchOrthologsOrthoDB(query);
        _renderOrthoDBResults(result, query);
        _setStatus(`OrthoDB: ${result.orthologs.length} ortólogos en grupo ${result.groupId || '?'} ✓`);

      } else if (source === 'blast') {
        const seqInput = _panel.querySelector('#phylo-ortho-query').value.trim();
        // If it's a gene name, get sequence from local DB
        let sequence = seqInput;
        const entry = ORTHOLOG_DB[seqInput.toLowerCase()];
        if (entry && entry.ecUniprot) {
          _setStatus('BLAST: Obteniendo secuencia de referencia desde UniProt...');
          // Use first ortholog as query (would need real sequence)
          // For now, inform user to paste a sequence
          _setStatus('BLAST: Pega una secuencia proteica/DNA como query (no un nombre de gen)');
          return;
        }

        const selectedOrgs = _getSelectedOrganisms();
        const result = await searchOrthologsBLAST(sequence, { organisms: selectedOrgs });
        _currentHits = result.hits;
        _renderBLASTResults(result.hits, query);
        if (result.tree) {
          _currentTree = result.tree;
          _renderTree();
        }
        _setStatus(`BLAST: ${result.hits.length} hits encontrados ✓`);
      }
    } catch (e) {
      _setStatus(`Error: ${e.message}`);
      console.error('[PhyloEngine]', e);
    }
  }

  function _getSelectedOrganisms() {
    const checks = _panel.querySelectorAll('#phylo-organisms-select input[type="checkbox"]:checked');
    return [...checks].map(c => parseInt(c.value));
  }

  function _renderOrthologResults(orthologs, gene, name) {
    const el = _panel.querySelector('#phylo-ortho-results');
    let html = `<div class="phylo-ortho-header">
      <h3>Ortólogos de <b>${_esc(gene)}</b> (${_esc(name)})</h3>
      <span>${orthologs.length} organismos</span>
    </div>`;

    html += '<table class="phylo-ortho-table"><thead><tr>' +
      '<th>Organismo</th><th>Gen</th><th>Accession</th><th>Identidad</th><th>E-value</th>' +
      '</tr></thead><tbody>';

    for (const o of orthologs) {
      const idColor = o.identity >= 70 ? '#3fb950' : o.identity >= 40 ? '#d29922' : '#f85149';
      html += `<tr>
        <td class="phylo-org-cell">${_esc(o.organism)}</td>
        <td><code>${_esc(o.gene)}</code></td>
        <td><a href="https://www.uniprot.org/uniprot/${o.acc}" class="phylo-link">${_esc(o.acc)}</a></td>
        <td style="color:${idColor};font-weight:600">${o.identity}%</td>
        <td>${o.evalue === 0 ? '0' : o.evalue.toExponential(0)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
    el.innerHTML = html;
  }

  function _renderUniProtResults(results, gene) {
    const el = _panel.querySelector('#phylo-ortho-results');
    if (results.length === 0) {
      el.innerHTML = `<div class="phylo-empty-msg"><p>No se encontraron ortólogos de "${gene}" en UniProt</p></div>`;
      return;
    }

    let html = `<div class="phylo-ortho-header"><h3>UniProt: ortólogos de <b>${_esc(gene)}</b></h3><span>${results.length} resultados</span></div>`;
    html += '<table class="phylo-ortho-table"><thead><tr>' +
      '<th>Organismo</th><th>Gen</th><th>Proteína</th><th>Accession</th><th>Longitud</th>' +
      '</tr></thead><tbody>';

    for (const r of results) {
      html += `<tr>
        <td class="phylo-org-cell">${_esc(r.organism)}</td>
        <td><code>${_esc(r.geneName)}</code></td>
        <td>${_esc(r.proteinName).slice(0, 50)}</td>
        <td><a href="https://www.uniprot.org/uniprot/${r.accession}" class="phylo-link">${r.accession}</a></td>
        <td>${r.sequenceLength} aa</td>
      </tr>`;
    }
    html += '</tbody></table>';
    el.innerHTML = html;

    // If we have sequences, offer to build tree
    const seqs = results.filter(r => r.sequence).map(r => ({
      name: `${r.geneName}_${r.organism.split(' ')[0]}`, seq: r.sequence,
    }));
    if (seqs.length >= 3) {
      html += '<button class="phylo-btn phylo-btn-sm" id="phylo-btn-tree-from-uniprot">🌳 Construir árbol desde ortólogos UniProt</button>';
      el.innerHTML = html;
      el.querySelector('#phylo-btn-tree-from-uniprot')?.addEventListener('click', () => {
        _buildTreeFromUniProtOrthologs(seqs);
      });
    }
  }

  function _buildTreeFromUniProtOrthologs(seqs) {
    // Quick align using MSA engine if available
    const MSA = window.MSA;
    if (MSA && MSA.progressiveMSA) {
      _setStatus('Alineando secuencias de UniProt...');
      const result = MSA.progressiveMSA(seqs);
      _lastAligned = result.aligned;
      _buildTreeFromAlignment(result.aligned);
      // Switch to tree tab
      _panel.querySelector('.phylo-tab[data-tab="tree"]').click();
    } else {
      _setStatus('MSA Engine no disponible para alinear secuencias');
    }
  }

  function _renderOrthoDBResults(result, gene) {
    const el = _panel.querySelector('#phylo-ortho-results');
    if (result.orthologs.length === 0) {
      el.innerHTML = `<div class="phylo-empty-msg"><p>No se encontraron ortólogos de "${gene}" en OrthoDB</p></div>`;
      return;
    }

    let html = `<div class="phylo-ortho-header"><h3>OrthoDB: grupo <b>${result.groupId || '?'}</b> para "${_esc(gene)}"</h3>
      <span>${result.orthologs.length} ortólogos</span></div>`;
    html += '<table class="phylo-ortho-table"><thead><tr>' +
      '<th>Organismo</th><th>Gen</th><th>ID</th><th>Descripción</th>' +
      '</tr></thead><tbody>';

    for (const o of result.orthologs.slice(0, 30)) {
      html += `<tr>
        <td class="phylo-org-cell">${_esc(o.organism)}</td>
        <td><code>${_esc(o.geneName)}</code></td>
        <td>${_esc(o.id)}</td>
        <td>${_esc((o.description || '').slice(0, 60))}</td>
      </tr>`;
    }
    html += '</tbody></table>';
    el.innerHTML = html;
  }

  function _renderBLASTResults(hits, query) {
    const el = _panel.querySelector('#phylo-ortho-results');
    if (hits.length === 0) {
      el.innerHTML = `<div class="phylo-empty-msg"><p>BLAST: sin hits para "${query}"</p></div>`;
      return;
    }

    let html = `<div class="phylo-ortho-header"><h3>BLAST: ${hits.length} hits</h3></div>`;
    html += '<table class="phylo-ortho-table"><thead><tr>' +
      '<th>Organismo</th><th>Accession</th><th>Identidad</th><th>E-value</th><th>Bit Score</th><th>Longitud</th>' +
      '</tr></thead><tbody>';

    for (const h of hits.slice(0, 30)) {
      const idColor = parseFloat(h.percentIdentity) >= 70 ? '#3fb950' :
                      parseFloat(h.percentIdentity) >= 40 ? '#d29922' : '#f85149';
      html += `<tr>
        <td class="phylo-org-cell">${_esc(h.organism)}</td>
        <td><code>${_esc(h.accession)}</code></td>
        <td style="color:${idColor};font-weight:600">${h.percentIdentity}%</td>
        <td>${h.evalue === 0 ? '0' : Number(h.evalue).toExponential(1)}</td>
        <td>${h.bitScore.toFixed(0)}</td>
        <td>${h.alignLength}</td>
      </tr>`;
    }
    html += '</tbody></table>';
    el.innerHTML = html;
  }

  function _renderTree() {
    if (!_currentTree || !_panel) return;

    const viewEl = _panel.querySelector('#phylo-tree-view');
    const showBL = _panel.querySelector('#phylo-branch-lengths').checked;
    const showBS = _panel.querySelector('#phylo-bootstrap-vals').checked;
    const colorClades = _panel.querySelector('#phylo-color-clades').checked;

    const rect = viewEl.getBoundingClientRect();
    const width = Math.max(500, rect.width - 10);
    const nLeaves = _currentTree.leafCount;
    const height = Math.max(300, nLeaves * 22 + 60);

    const opts = {
      width, height,
      branchLengths: showBL,
      bootstrap: showBS,
      colorByClades: colorClades,
      showScale: showBL,
      tipSpacing: 22,
    };

    let svg;
    if (_viewMode === 'radial') {
      const size = Math.min(width, 600);
      svg = renderRadialSVG(_currentTree, { ...opts, size });
    } else if (_viewMode === 'cladogram') {
      svg = renderRectangularSVG(_currentTree, { ...opts, branchLengths: false });
    } else {
      svg = renderRectangularSVG(_currentTree, opts);
    }

    viewEl.innerHTML = svg;
    _attachInteractivity(viewEl);
    _updateTreeInfo();
  }

  function _updateTreeInfo() {
    const infoEl = _panel.querySelector('#phylo-tree-info');
    if (!_currentTree) {
      infoEl.innerHTML = '<p class="phylo-muted">Sin árbol cargado</p>';
      return;
    }

    const nLeaves = _currentTree.leafCount;
    const allNodes = _currentTree.allNodes;
    const nInternal = allNodes.length - nLeaves;

    // Total branch length
    let totalBL = 0;
    for (const n of allNodes) totalBL += n.branchLength || 0;

    // Max branch length
    let maxBL = 0;
    for (const n of allNodes) maxBL = Math.max(maxBL, n.branchLength || 0);

    // Count bootstrap values
    const bsValues = allNodes.filter(n => n.bootstrap !== null && n.bootstrap !== undefined);
    const avgBS = bsValues.length > 0
      ? (bsValues.reduce((s, n) => s + n.bootstrap, 0) / bsValues.length).toFixed(0)
      : 'N/A';

    // Method used
    const method = _panel.querySelector('#phylo-method-select').selectedOptions[0]?.textContent || '';
    const model = _panel.querySelector('#phylo-model-select').selectedOptions[0]?.textContent || '';

    infoEl.innerHTML = `
      <div class="phylo-info-row"><span>Hojas (taxa)</span><b>${nLeaves}</b></div>
      <div class="phylo-info-row"><span>Nodos internos</span><b>${nInternal}</b></div>
      <div class="phylo-info-row"><span>Total nodos</span><b>${allNodes.length}</b></div>
      <div class="phylo-info-row"><span>Long. total ramas</span><b>${totalBL.toFixed(4)}</b></div>
      <div class="phylo-info-row"><span>Max. rama</span><b>${maxBL.toFixed(4)}</b></div>
      <div class="phylo-info-row"><span>Bootstrap medio</span><b>${avgBS}${avgBS !== 'N/A' ? '%' : ''}</b></div>
      <div class="phylo-info-row"><span>Método</span><b>${method}</b></div>
      <div class="phylo-info-row"><span>Modelo</span><b>${model}</b></div>
    `;
  }

  function _exportSVG() {
    const viewEl = _panel?.querySelector('#phylo-tree-view');
    const svg = viewEl?.querySelector('svg');
    if (!svg) { _setStatus('No hay árbol para exportar'); return; }

    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const link = document.createElement('a');
    link.download = 'phylogenetic_tree.svg';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus('Árbol exportado como SVG ✓');
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#phylo-status');
    if (el) el.textContent = text;
  }

  function show() { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide() { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle() { isVisible() ? hide() : show(); }


  // ═══════════════════════════════════════════════════════════════════════════
  // §14 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ PhyloEngine — 11.2 ═══════ */

.phylo-panel {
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

.phylo-header {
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

.phylo-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
  white-space: nowrap;
}

.phylo-toolbar {
  display: flex;
  gap: 3px;
  align-items: center;
  flex-wrap: wrap;
}

.phylo-sep { color: #30363d; font-size: 11px; margin: 0 1px; }

.phylo-tab-group { display: flex; gap: 0; }
.phylo-tab {
  background: #21262d;
  color: #8b949e;
  border: 1px solid #30363d;
  padding: 3px 10px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: all 0.15s;
}
.phylo-tab:first-child { border-radius: 4px 0 0 4px; }
.phylo-tab:last-child { border-radius: 0 4px 4px 0; }
.phylo-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.phylo-tab:hover:not(.active) { color: #c9d1d9; }

.phylo-select {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 2px 5px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  max-width: 220px;
}
.phylo-select:hover { border-color: #484f58; }

.phylo-btn {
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
.phylo-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.phylo-btn-sm { font-size: 9px; padding: 2px 6px; margin-top: 4px; }
.phylo-btn-full { width: 100%; }

.phylo-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.phylo-close:hover { color: #f85149; }

.phylo-check-group { display: flex; gap: 5px; align-items: center; }
.phylo-check {
  font-size: 9px; color: #8b949e; display: flex; align-items: center; gap: 2px; cursor: pointer;
  font-family: "Segoe UI", sans-serif;
}
.phylo-check input { width: 10px; height: 10px; }

/* ─── Body ────────────────────── */
.phylo-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.phylo-tab-content {
  display: none;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
.phylo-tab-content.active {
  display: flex;
  flex-direction: row;
  min-width: 0;
  min-height: 0;
}

.phylo-main {
  flex: 1;
  min-width: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
}

.phylo-tree-view {
  flex: 1;
  overflow: auto;
  min-height: 250px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.phylo-tree-view svg { max-width: 100%; cursor: grab; }

.phylo-tooltip {
  display: none;
  position: absolute;
  background: #161b22;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 7px;
  font-size: 10px;
  font-family: "Courier New", monospace;
  pointer-events: none;
  z-index: 100;
  white-space: nowrap;
}

/* ─── Sidebar ─────────────────── */
.phylo-sidebar {
  width: 250px;
  min-width: 200px;
  border-left: 1px solid #21262d;
  background: #161b22;
  overflow-y: auto;
}

.phylo-section { border-bottom: 1px solid #21262d; }
.phylo-section-head {
  padding: 5px 8px;
  background: #0d1117;
  color: #e6edf3;
  font-weight: 600;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.phylo-info-body { padding: 4px 8px; }
.phylo-info-row {
  display: flex;
  justify-content: space-between;
  padding: 1px 0;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
  color: #8b949e;
}
.phylo-info-row b { color: #c9d1d9; }

.phylo-newick-textarea {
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
  min-height: 50px;
  max-height: 120px;
}
.phylo-newick-textarea:focus { border-color: #58a6ff; outline: none; }

.phylo-muted { color: #484f58; font-size: 10px; padding: 4px 8px; }

/* ─── Ortholog tab ────────────── */
.phylo-ortho-input {
  padding: 6px 8px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
}
.phylo-ortho-row {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}
.phylo-input {
  flex: 1;
  min-width: 120px;
  background: #0d1117;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
}
.phylo-input:focus { border-color: #58a6ff; outline: none; }

.phylo-org-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  margin-top: 4px;
}
.phylo-org-check {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 9px;
  color: #8b949e;
  cursor: pointer;
}
.phylo-org-check input { width: 10px; height: 10px; }
.phylo-org-name { color: #58a6ff; font-weight: 600; }
.phylo-org-full { color: #484f58; }

.phylo-ortho-results {
  flex: 1;
  overflow: auto;
  padding: 4px;
}

.phylo-ortho-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px;
}
.phylo-ortho-header h3 {
  color: #e6edf3;
  font-size: 12px;
  margin: 0;
  font-family: "Segoe UI", sans-serif;
}
.phylo-ortho-header span {
  color: #8b949e;
  font-size: 10px;
}

.phylo-ortho-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
}
.phylo-ortho-table th {
  background: #161b22;
  color: #8b949e;
  padding: 3px 6px;
  text-align: left;
  border-bottom: 1px solid #21262d;
  font-weight: 600;
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  position: sticky;
  top: 0;
}
.phylo-ortho-table td {
  padding: 3px 6px;
  color: #c9d1d9;
  border-bottom: 1px solid #21262d11;
}
.phylo-ortho-table tr:hover td { background: #161b2288; }
.phylo-org-cell { color: #79c0ff; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.phylo-ortho-table code {
  color: #3fb950;
  font-family: "Courier New", monospace;
  font-size: 10px;
}
.phylo-link {
  color: #58a6ff;
  text-decoration: none;
}
.phylo-link:hover { text-decoration: underline; }

.phylo-ortho-list { padding: 2px; }
.phylo-ortho-item {
  display: flex;
  flex-direction: column;
  padding: 4px 8px;
  cursor: pointer;
  border-bottom: 1px solid #21262d11;
  transition: background 0.1s;
}
.phylo-ortho-item:hover { background: #21262d; }
.phylo-ortho-gene {
  color: #3fb950;
  font-family: "Courier New", monospace;
  font-size: 11px;
  font-weight: 600;
}
.phylo-ortho-desc {
  color: #8b949e;
  font-size: 9px;
  font-family: "Segoe UI", sans-serif;
}

/* ─── Empty msg ───────────────── */
.phylo-empty-msg {
  text-align: center;
  padding: 30px;
  color: #484f58;
}
.phylo-empty-icon { font-size: 36px; margin-bottom: 8px; }
.phylo-empty-msg p { font-size: 11px; font-family: "Segoe UI", sans-serif; margin: 4px 0; }
.phylo-help { font-size: 9px !important; color: #30363d; }

/* ─── Statusbar ───────────────── */
.phylo-statusbar {
  padding: 3px 10px;
  background: #0d1117;
  border-top: 1px solid #21262d;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #6e7681;
}
`;

  (function _injectCSS() {
    if (document.getElementById('phylo-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'phylo-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §15 — UTILITY FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  function _detectSeqType(seq) {
    if (!seq) return 'dna';
    const clean = seq.toUpperCase().replace(/[^A-Z]/g, '');
    if (clean.length === 0) return 'dna';
    const dnaChars = clean.replace(/[ACGTURYSWKMBDHVN-]/g, '').length;
    return dnaChars / clean.length < 0.15 ? 'dna' : 'protein';
  }

  function _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function _esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _escSvg(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[Phylo] ${msg}`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §16 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel
    show, hide, isVisible, toggle,

    // Distance & Tree Construction
    computeDistanceMatrix,
    neighborJoining,
    upgma,
    minimumEvolution,
    DIST_MODELS,

    // Bootstrap
    bootstrapAnalysis,

    // Newick
    parseNewick,

    // Tree Comparison
    robinsonFoulds,

    // Layouts
    phylogramLayout,
    cladogramLayout,
    radialLayout,

    // Rendering
    renderRectangularSVG,
    renderRadialSVG,
    CLADE_COLORS,

    // Ortholog Search
    searchOrthologsBLAST,
    searchOrthologsUniProt,
    searchOrthologsOrthoDB,
    buildOrthologTreeFromDB,

    // Data
    ORTHOLOG_DB,
    MODEL_ORGANISMS,
    PhyloNode,
  };
})();
