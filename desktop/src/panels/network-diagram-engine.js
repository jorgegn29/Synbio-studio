/* ============================================================================
   SynBio Studio — Network Interaction Diagram Engine (network-diagram-engine.js)

   Feature 10.3: Professional network visualization for genetic circuits.

   §1  Directed Graph Model       – Build interaction graph from CircuitCanvas
   §2  Force-Directed Layout      – Fruchterman-Reingold algorithm (1991)
   §3  Network Motif Detection    – Feed-forward, feedback, toggle, oscillator
   §4  Real-Time Simulation View  – Animate node/edge colors from ODE results
   §5  Rendering Engine           – Canvas-based graph drawing with WebGL hints
   §6  UI Integration             – Panel, toolbar, legends, export
   §7  CSS Injection
   §8  Public API

   References:
   - Fruchterman & Reingold, "Graph drawing by force-directed placement" (1991)
   - Alon, "Network motifs: theory and experimental approaches" (2007)
   - Milo et al., "Network motifs: simple building blocks of complex networks" (2002)
   - Gardner et al., "Construction of a genetic toggle switch" Nature 403 (2000)
   - Elowitz & Leibler, "A synthetic oscillatory network" Nature 403 (2000)
   - Shen-Orr et al., "Network motifs in the transcriptional regulation network of E. coli" (2002)
   - Barabási & Oltvai, "Network biology" Nature Reviews Genetics (2004)
   ============================================================================ */

window.NetworkDiagram = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — DIRECTED GRAPH MODEL
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Converts CircuitCanvas parts/connections into a typed directed graph
  // suitable for layout algorithms and motif detection.
  //
  // Graph node types follow the Systems Biology Graphical Notation (SBGN):
  //   - gene      (CDS, reporter)
  //   - regulatory (promoter, operator)
  //   - structural (RBS, terminator, origin, insulator)
  //
  // Edge types from biological interaction semantics:
  //   - activation  (positive regulation, green arrow)
  //   - repression  (negative regulation, red flat-head)
  //   - regulation  (unspecified, grey arrow)
  //   - production  (gene → protein, dashed blue)
  // ═══════════════════════════════════════════════════════════════════════════

  /** Classification of biological parts into network-relevant node types */
  const NODE_CATEGORIES = {
    promoter:   'regulatory',
    operator:   'regulatory',
    rbs:        'structural',
    cds:        'gene',
    reporter:   'gene',
    enzyme:     'gene',
    terminator: 'structural',
    origin:     'structural',
    insulator:  'structural',
    enhancer:   'regulatory',
    riboswitch: 'regulatory',
    aptamer:    'regulatory',
    sgrna:      'regulatory',
    toehold:    'regulatory',
    spacer:     'structural',
    scar:       'structural',
    linker:     'structural',
  };

  /** Visual properties per node category */
  const NODE_STYLES = {
    gene:       { shape: 'hexagon',  baseColor: '#d29922', radius: 28, label: 'Gene' },
    regulatory: { shape: 'diamond',  baseColor: '#bc8cff', radius: 24, label: 'Regulatory' },
    structural: { shape: 'circle',   baseColor: '#8b949e', radius: 18, label: 'Structural' },
    protein:    { shape: 'roundrect', baseColor: '#58a6ff', radius: 26, label: 'Protein' },
    metabolite: { shape: 'circle',   baseColor: '#3fb950', radius: 16, label: 'Metabolite' },
  };

  /** Edge visual styles */
  const EDGE_STYLES = {
    activation:  { color: '#3fb950', width: 2.5, head: 'arrow',    dash: [] },
    repression:  { color: '#f85149', width: 2.5, head: 'flathead', dash: [] },
    regulation:  { color: '#8b949e', width: 2.0, head: 'arrow',    dash: [] },
    production:  { color: '#58a6ff', width: 1.5, head: 'arrow',    dash: [6, 4] },
    degradation: { color: '#6e7681', width: 1.0, head: 'none',     dash: [3, 3] },
  };

  function partSearchText(part) {
    const props = part?.properties || {};
    return [part?.name, part?.type, props.registry, props.product, props.notes]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  function semanticPartType(part) {
    const type = String(part?.type || '').toLowerCase();
    if (type === 'cds' || type === 'reporter' || type === 'enzyme') return 'gene';
    if (type === 'promoter' || type === 'enhancer') return 'promoter';
    if (type === 'operator') return 'operator';
    if (type === 'riboswitch' || type === 'aptamer' || type === 'toehold' || type === 'sgrna') return 'post-transcriptional';
    if (type === 'terminator') return 'terminator';
    return type;
  }

  function addGraphEdge(graphRefs, source, target, type, meta = {}) {
    const { nodes, edges, adjacency, reverseAdj, edgeKeys } = graphRefs;
    if (!nodes.has(source) || !nodes.has(target)) return null;
    const edgeType = type || 'regulation';
    const edgeKey = `${source}->${target}:${edgeType}`;
    if (edgeKeys.has(edgeKey)) return null;
    edgeKeys.add(edgeKey);
    const edgeIdx = edges.length;
    edges.push({
      source,
      target,
      type: edgeType,
      style: EDGE_STYLES[edgeType] || EDGE_STYLES.regulation,
      weight: meta.weight || 1.0,
      flux: 0,
      normalizedFlux: 0,
      inferred: Boolean(meta.inferred),
      label: meta.label || '',
    });
    adjacency.get(source)?.push({ target, type: edgeType, edgeIdx });
    reverseAdj.get(target)?.push({ source, type: edgeType, edgeIdx });
    return edgeIdx;
  }

  function inferCircuitRegulatoryEdges(parts, graphRefs, options = {}) {
    const selectedPartIds = new Set((options.selectedPartIds || options.selection || []).map(id => Number(id)));
    const selectedOnly = selectedPartIds.size > 0 && selectedPartIds.size < parts.length;
    const orderedParts = [...parts]
      .filter(part => graphRefs.nodes.has(part.id) && (!selectedOnly || selectedPartIds.has(Number(part.id))))
      .sort((left, right) => (left.x - right.x) || (left.y - right.y));
    const findNextExpressionPart = (startIndex) => {
      for (let index = startIndex + 1; index < orderedParts.length; index++) {
        const candidate = orderedParts[index];
        const semanticType = semanticPartType(candidate);
        if (semanticType === 'terminator') return null;
        if (semanticType === 'gene') return candidate;
      }
      return null;
    };

    orderedParts.forEach((part, index) => {
      const semanticType = semanticPartType(part);
      if (semanticType === 'promoter' || semanticType === 'operator' || semanticType === 'post-transcriptional') {
        const target = findNextExpressionPart(index);
        if (!target) return;
        const edgeType = semanticType === 'operator' ? 'repression' : semanticType === 'promoter' ? 'activation' : 'regulation';
        addGraphEdge(graphRefs, part.id, target.id, edgeType, {
          inferred: true,
          label: semanticType === 'operator' ? 'operador→gen' : 'cassette inferido',
          weight: 0.75,
        });
      }
    });

    const promoterParts = orderedParts.filter(part => semanticPartType(part) === 'promoter');
    const geneParts = orderedParts.filter(part => semanticPartType(part) === 'gene');
    const regulatorRules = [
      { regulator: /\b(laci|lac i|lacl)\b/i, target: /(plac|lac)/i, type: 'repression', label: 'LacI→pLac' },
      { regulator: /\b(tetr|tet r)\b/i, target: /(ptet|tet)/i, type: 'repression', label: 'TetR→pTet' },
      { regulator: /\b(arac|ara c)\b/i, target: /(pbad|ara)/i, type: 'activation', label: 'AraC→pBAD' },
      { regulator: /\b(ci|lambda ci|cI)\b/i, target: /(plambda|lambda|cro)/i, type: 'repression', label: 'CI→pLambda' },
      { regulator: /\b(crispr|cas9|dcas9|sgrna|guide)\b/i, target: /(promoter|p[A-Z0-9_\-]+)/i, type: 'repression', label: 'CRISPRi→promotor' },
      { regulator: /\b(cpc|phycocyanin|rpa)\b/i, target: /(pcpc|cpc|light)/i, type: 'activation', label: 'luz→promotor' },
    ];

    for (const genePart of geneParts) {
      const proteinId = `protein_${genePart.id}`;
      if (!graphRefs.nodes.has(proteinId)) continue;
      const regulatorText = partSearchText(genePart);
      for (const promoterPart of promoterParts) {
        if (promoterPart.id === genePart.id) continue;
        const promoterText = partSearchText(promoterPart);
        const matchedRule = regulatorRules.find(rule => rule.regulator.test(regulatorText) && rule.target.test(promoterText));
        if (!matchedRule) continue;
        addGraphEdge(graphRefs, proteinId, promoterPart.id, matchedRule.type, {
          inferred: true,
          label: matchedRule.label,
          weight: 0.9,
        });
      }
    }
  }

  /**
   * Build directed graph from CircuitCanvas parts and connections.
   *
   * @param {Array} parts - Array of {id, type, name, x, y, width, height, properties}
   * @param {Array} connections - Array of {from: id, to: id, type, label}
   * @returns {{ nodes: Map, edges: Array, adjacency: Map, reverseAdj: Map }}
   */
  function buildGraph(parts = [], connections = [], options = {}) {
    const nodes = new Map();
    const edges = [];
    const adjacency = new Map();     // nodeId → [{target, type, edgeIdx}]
    const reverseAdj = new Map();    // nodeId → [{source, type, edgeIdx}]
    const edgeKeys = new Set();
    const graphRefs = { nodes, edges, adjacency, reverseAdj, edgeKeys };

    // Create nodes from parts
    for (const p of parts) {
      const category = NODE_CATEGORIES[p.type] || 'structural';
      nodes.set(p.id, {
        id: p.id,
        name: p.name || p.type,
        type: p.type,
        category,
        style: NODE_STYLES[category],
        // Layout coordinates (will be set by force-directed algorithm)
        x: 0, y: 0,
        vx: 0, vy: 0,
        fx: null, fy: null,   // Fixed position if pinned
        // Simulation state
        concentration: 0,
        activity: 0,
        expressionLevel: 0,
        // Metadata
        properties: p.properties || {},
      });
      adjacency.set(p.id, []);
      reverseAdj.set(p.id, []);
    }

    // Infer protein nodes from CDS/reporter parts
    // Each gene produces a protein — add implicit production edges
    const proteinNodes = [];
    for (const [id, node] of nodes) {
      if (node.category === 'gene') {
        const protId = `protein_${id}`;
        const protNode = {
          id: protId,
          name: `${node.name} protein`,
          type: 'protein',
          category: 'protein',
          style: NODE_STYLES.protein,
          x: 0, y: 0,
          vx: 0, vy: 0,
          fx: null, fy: null,
          concentration: 0,
          activity: 0,
          expressionLevel: 0,
          properties: { sourceGene: id },
        };
        proteinNodes.push(protNode);
        adjacency.set(protId, []);
        reverseAdj.set(protId, []);
        // Production edge: gene → protein
        const edgeIdx = edges.length;
        edges.push({
          source: id,
          target: protId,
          type: 'production',
          style: EDGE_STYLES.production,
          weight: 1.0,
          flux: 0,
          normalizedFlux: 0,
        });
        edgeKeys.add(`${id}->${protId}:production`);
        adjacency.get(id).push({ target: protId, type: 'production', edgeIdx });
        reverseAdj.get(protId).push({ source: id, type: 'production', edgeIdx });
      }
    }
    for (const pn of proteinNodes) {
      nodes.set(pn.id, pn);
    }

    // Create edges from connections
    for (const c of connections) {
      if (!nodes.has(c.from) || !nodes.has(c.to)) continue;
      const edgeType = c.type || 'regulation';
      const edgeKey = `${c.from}->${c.to}:${edgeType}`;
      if (edgeKeys.has(edgeKey)) continue;
      edgeKeys.add(edgeKey);
      const edgeIdx = edges.length;
      edges.push({
        source: c.from,
        target: c.to,
        type: edgeType,
        style: EDGE_STYLES[edgeType] || EDGE_STYLES.regulation,
        weight: 1.0,
        flux: 0,
        normalizedFlux: 0,
        inferred: false,
        label: c.label || '',
      });
      adjacency.get(c.from).push({ target: c.to, type: edgeType, edgeIdx });
      reverseAdj.get(c.to).push({ source: c.from, type: edgeType, edgeIdx });
    }

    const selection = options.selectedPartIds || options.selection || [];
    const wholeCircuit = Boolean(options.wholeCircuit || (selection.length > 0 && selection.length === parts.length));
    if (options.inferRegulatoryEdges || wholeCircuit) {
      inferCircuitRegulatoryEdges(parts, graphRefs, { ...options, selectedPartIds: selection });
    }

    return { nodes, edges, adjacency, reverseAdj };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — FORCE-DIRECTED LAYOUT (Fruchterman-Reingold 1991)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // The Fruchterman-Reingold algorithm models the graph as a physical system:
  //   - Repulsive force between ALL node pairs (Coulomb-like):
  //       f_rep = k² / d
  //   - Attractive force along edges (Hooke-like):
  //       f_att = d² / k
  //   where k = C × √(area / |V|), C is a constant
  //
  // We extend the basic algorithm with:
  //   - Barnes-Hut approximation (θ = 0.8) for O(n log n) repulsion
  //   - Simulated annealing temperature schedule
  //   - Edge-type aware rest lengths (production edges shorter)
  //   - Gravity toward center to prevent drift
  //   - Multi-level stabilization detection
  //
  // Reference: Fruchterman, T. & Reingold, E. "Graph drawing by
  // force-directed placement" Software Practice and Experience 21(11), 1991
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Quad-tree for Barnes-Hut approximation of n-body repulsion.
   * Reduces complexity from O(n²) to O(n log n).
   */
  class QuadTree {
    constructor(x, y, w, h) {
      this.x = x; this.y = y; this.w = w; this.h = h;
      this.body = null;      // Single node stored here (leaf)
      this.mass = 0;         // Total mass (= number of nodes)
      this.comX = 0;         // Center of mass X
      this.comY = 0;         // Center of mass Y
      this.children = null;  // [NW, NE, SW, SE] when subdivided
    }

    insert(node) {
      if (this.mass === 0) {
        this.body = node;
        this.mass = 1;
        this.comX = node.x;
        this.comY = node.y;
        return;
      }
      // Update center of mass
      const newMass = this.mass + 1;
      this.comX = (this.comX * this.mass + node.x) / newMass;
      this.comY = (this.comY * this.mass + node.y) / newMass;
      this.mass = newMass;

      if (!this.children) {
        this._subdivide();
        if (this.body) {
          this._insertInChild(this.body);
          this.body = null;
        }
      }
      this._insertInChild(node);
    }

    _subdivide() {
      const hw = this.w / 2, hh = this.h / 2;
      this.children = [
        new QuadTree(this.x, this.y, hw, hh),            // NW
        new QuadTree(this.x + hw, this.y, hw, hh),       // NE
        new QuadTree(this.x, this.y + hh, hw, hh),       // SW
        new QuadTree(this.x + hw, this.y + hh, hw, hh),  // SE
      ];
    }

    _insertInChild(node) {
      const mx = this.x + this.w / 2;
      const my = this.y + this.h / 2;
      const idx = (node.x >= mx ? 1 : 0) + (node.y >= my ? 2 : 0);
      this.children[idx].insert(node);
    }

    /**
     * Calculate repulsive force on a target node using Barnes-Hut.
     * θ (theta) = ratio threshold; if s/d < θ, treat subtree as single body.
     *
     * @param {Object} target - Node receiving forces
     * @param {number} k2 - k² repulsion constant
     * @param {number} theta - Opening angle threshold (0.8 typical)
     * @returns {{ fx: number, fy: number }}
     */
    computeForce(target, k2, theta) {
      if (this.mass === 0) return { fx: 0, fy: 0 };

      const dx = this.comX - target.x;
      const dy = this.comY - target.y;
      const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;

      // If this is a leaf with a single body
      if (this.mass === 1 && this.body) {
        if (this.body.id === target.id) return { fx: 0, fy: 0 };
        const force = k2 / dist;
        return { fx: -force * (dx / dist), fy: -force * (dy / dist) };
      }

      // Barnes-Hut criterion: s/d < θ
      const s = Math.max(this.w, this.h);
      if (s / dist < theta) {
        const force = k2 * this.mass / dist;
        return { fx: -force * (dx / dist), fy: -force * (dy / dist) };
      }

      // Otherwise, recurse into children
      let fx = 0, fy = 0;
      if (this.children) {
        for (const child of this.children) {
          const f = child.computeForce(target, k2, theta);
          fx += f.fx;
          fy += f.fy;
        }
      }
      return { fx, fy };
    }
  }

  /**
   * Run Fruchterman-Reingold force-directed layout.
   *
   * @param {Map} nodes - Graph nodes
   * @param {Array} edges - Graph edges
   * @param {Object} opts - { width, height, iterations, theta, cooling }
   * @returns {Map} Updated nodes with x,y positions
   */
  function forceDirectedLayout(nodes, edges, opts = {}) {
    const width      = opts.width      || 600;
    const height     = opts.height     || 500;
    const iterations = opts.iterations || 300;
    const theta      = opts.theta      || 0.8;
    const cooling    = opts.cooling    || 'linear';  // 'linear' | 'quench'

    const nodeArr = [...nodes.values()];
    const N = nodeArr.length;
    if (N === 0) return nodes;

    // Optimal spacing: k = C × √(area / N)
    const area = width * height;
    const C = 0.75;  // Tuning constant
    const k = C * Math.sqrt(area / N);
    const k2 = k * k;

    // Edge rest lengths vary by type
    const REST_LENGTH = {
      production:  k * 0.6,
      activation:  k * 1.2,
      repression:  k * 1.2,
      regulation:  k * 1.0,
      degradation: k * 0.8,
    };

    // Initialize positions in a circular layout (better than random for convergence)
    const cx = width / 2, cy = height / 2;
    const initRadius = Math.min(width, height) * 0.35;
    for (let i = 0; i < N; i++) {
      const angle = (2 * Math.PI * i) / N;
      nodeArr[i].x = cx + initRadius * Math.cos(angle);
      nodeArr[i].y = cy + initRadius * Math.sin(angle);
      nodeArr[i].vx = 0;
      nodeArr[i].vy = 0;
    }

    // Temperature schedule
    let tMax = width / 8;
    const tMin = 0.5;

    // Gravity constant to keep nodes centered
    const gravity = 0.02;

    for (let iter = 0; iter < iterations; iter++) {
      // Temperature (simulated annealing)
      let temperature;
      if (cooling === 'quench') {
        temperature = tMax * Math.pow(tMin / tMax, iter / iterations);
      } else {
        temperature = tMax * (1 - iter / iterations);
      }
      if (temperature < tMin) temperature = tMin;

      // Build quad-tree for Barnes-Hut
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const n of nodeArr) {
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x > maxX) maxX = n.x;
        if (n.y > maxY) maxY = n.y;
      }
      const padding = 50;
      const qt = new QuadTree(
        minX - padding, minY - padding,
        (maxX - minX) + 2 * padding,
        (maxY - minY) + 2 * padding
      );
      for (const n of nodeArr) qt.insert(n);

      // Reset forces
      for (const n of nodeArr) { n.vx = 0; n.vy = 0; }

      // Repulsive forces via Barnes-Hut
      for (const n of nodeArr) {
        const f = qt.computeForce(n, k2, theta);
        n.vx += f.fx;
        n.vy += f.fy;
      }

      // Attractive forces along edges
      for (const edge of edges) {
        const u = nodes.get(edge.source);
        const v = nodes.get(edge.target);
        if (!u || !v) continue;
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
        const restLen = REST_LENGTH[edge.type] || k;
        const displacement = dist - restLen;
        // Spring force: f = displacement / k (FR original uses d²/k)
        const force = displacement * displacement / (k * 3);
        const sign = displacement > 0 ? 1 : -1;
        const fx = sign * force * (dx / dist);
        const fy = sign * force * (dy / dist);
        u.vx += fx;
        u.vy += fy;
        v.vx -= fx;
        v.vy -= fy;
      }

      // Gravity toward center
      for (const n of nodeArr) {
        const dx = cx - n.x;
        const dy = cy - n.y;
        n.vx += dx * gravity;
        n.vy += dy * gravity;
      }

      // Apply forces with temperature limiting
      for (const n of nodeArr) {
        if (n.fx !== null && n.fx !== undefined) { n.x = n.fx; continue; }
        if (n.fy !== null && n.fy !== undefined) { n.y = n.fy; continue; }
        const disp = Math.sqrt(n.vx * n.vx + n.vy * n.vy) + 0.001;
        const scale = Math.min(disp, temperature) / disp;
        n.x += n.vx * scale;
        n.y += n.vy * scale;
        // Clamp to bounds
        const margin = 30;
        n.x = Math.max(margin, Math.min(width - margin, n.x));
        n.y = Math.max(margin, Math.min(height - margin, n.y));
      }
    }

    return nodes;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — NETWORK MOTIF DETECTION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Detect canonical regulatory network motifs as classified by:
  //   Alon, "An Introduction to Systems Biology" (2007)
  //   Milo et al., Science 298, 824-827 (2002)
  //   Shen-Orr et al., Nature Genetics 31, 64-68 (2002)
  //
  // Supported motifs:
  //
  // 1. FEED-FORWARD LOOP (FFL):
  //    X → Y → Z and X → Z (two paths from X to Z)
  //    Coherent Type 1 (C1): both paths same sign (+/+)
  //    Incoherent Type 1 (I1): paths have opposite sign (+/-)
  //    8 possible types total (Mangan & Alon, PNAS 2003)
  //
  // 2. NEGATIVE AUTOREGULATION (NAR):
  //    X ⊣ X (gene represses itself)
  //    Speeds response time (Rosenfeld et al., JMB 2002)
  //
  // 3. POSITIVE AUTOREGULATION (PAR):
  //    X → X (gene activates itself)
  //    Slows response, bimodal expression
  //
  // 4. SINGLE INPUT MODULE (SIM):
  //    X → {Z1, Z2, ..., Zn} (one TF regulates many targets)
  //    Temporal program via different Kd thresholds
  //
  // 5. DENSE OVERLAPPING REGULON (DOR):
  //    {X1, ..., Xm} → {Z1, ..., Zn} (many-to-many regulation)
  //    Combinatorial regulation
  //
  // 6. NEGATIVE FEEDBACK LOOP:
  //    A → B ⊣ A (or longer cycles with odd number of repressions)
  //    Homeostasis, oscillation damping
  //
  // 7. POSITIVE FEEDBACK LOOP:
  //    A → B → A (or cycles with even number of repressions)
  //    Bistability, memory
  //
  // 8. TOGGLE SWITCH (mutual inhibition):
  //    A ⊣ B and B ⊣ A (Gardner, Cantor & Collins, Nature 2000)
  //    Two stable states, hysteresis
  //
  // 9. REPRESSILATOR (3-node negative cycle):
  //    A ⊣ B ⊣ C ⊣ A (Elowitz & Leibler, Nature 2000)
  //    Sustained oscillations
  //
  // ═══════════════════════════════════════════════════════════════════════════

  /** Edge sign: +1 for activation/production, -1 for repression, 0 for other */
  function edgeSign(type) {
    if (type === 'activation' || type === 'production') return +1;
    if (type === 'repression') return -1;
    return 0;
  }

  /**
   * Detect all network motifs in the graph.
   *
   * @param {{ nodes: Map, edges: Array, adjacency: Map, reverseAdj: Map }} graph
   * @returns {Array<{ type: string, subtype: string, nodes: Array, edges: Array, description: string }>}
   */
  function detectMotifs(graph) {
    const { nodes, edges, adjacency, reverseAdj } = graph;
    const motifs = [];
    const nodeIds = [...nodes.keys()];

    // Helper: get edge type between u → v
    function getEdgeType(u, v) {
      const adj = adjacency.get(u) || [];
      for (const e of adj) {
        if (e.target === v) return e.type;
      }
      return null;
    }

    function hasEdge(u, v) {
      return getEdgeType(u, v) !== null;
    }

    // ─────────────────────────────────────────────────────────────
    // 1. AUTOREGULATION (positive and negative)
    // ─────────────────────────────────────────────────────────────
    for (const id of nodeIds) {
      const eType = getEdgeType(id, id);
      if (eType) {
        const sign = edgeSign(eType);
        if (sign === -1) {
          motifs.push({
            type: 'autoregulation',
            subtype: 'negative',
            nodes: [id],
            edges: [{ source: id, target: id, type: eType }],
            description: `NAR: ${nodes.get(id).name} represses itself — speeds response time (Rosenfeld et al. 2002)`,
          });
        } else if (sign === +1) {
          motifs.push({
            type: 'autoregulation',
            subtype: 'positive',
            nodes: [id],
            edges: [{ source: id, target: id, type: eType }],
            description: `PAR: ${nodes.get(id).name} activates itself — bistability, slow response`,
          });
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 2. FEED-FORWARD LOOPS (FFL) — 3-node motif
    //    X → Y → Z and X → Z
    // ─────────────────────────────────────────────────────────────
    for (const x of nodeIds) {
      const xAdj = adjacency.get(x) || [];
      for (const eXY of xAdj) {
        const y = eXY.target;
        if (y === x) continue;
        const yAdj = adjacency.get(y) || [];
        for (const eYZ of yAdj) {
          const z = eYZ.target;
          if (z === x || z === y) continue;
          // Check if X → Z exists (direct edge)
          const eXZ_type = getEdgeType(x, z);
          if (!eXZ_type) continue;

          // Classify FFL type based on edge signs
          const sXY = edgeSign(eXY.type);
          const sYZ = edgeSign(eYZ.type);
          const sXZ = edgeSign(eXZ_type);

          // Coherent: sign(X→Z) = sign(X→Y) × sign(Y→Z)
          const indirectSign = sXY * sYZ;
          const coherent = (sXZ === indirectSign);

          let subtype;
          if (coherent) {
            subtype = sXZ > 0 ? 'coherent-type1' : 'coherent-type2';
          } else {
            subtype = sXZ > 0 ? 'incoherent-type1' : 'incoherent-type2';
          }

          const xName = nodes.get(x).name;
          const yName = nodes.get(y).name;
          const zName = nodes.get(z).name;

          let description;
          if (subtype === 'coherent-type1') {
            description = `C1-FFL: ${xName} → ${yName} → ${zName} (AND gate, sign-sensitive delay) — Mangan & Alon, PNAS 2003`;
          } else if (subtype === 'incoherent-type1') {
            description = `I1-FFL: ${xName} → ${yName} ⊣ ${zName} (pulse generator, fold-change detection) — Goentoro et al. 2009`;
          } else if (subtype === 'coherent-type2') {
            description = `C2-FFL: ${xName} ⊣ ${yName} ⊣ ${zName} with ${xName} ⊣ ${zName}`;
          } else {
            description = `I2-FFL: Mixed sign feed-forward (${xName}, ${yName}, ${zName})`;
          }

          motifs.push({
            type: 'feed-forward-loop',
            subtype,
            nodes: [x, y, z],
            edges: [
              { source: x, target: y, type: eXY.type },
              { source: y, target: z, type: eYZ.type },
              { source: x, target: z, type: eXZ_type },
            ],
            description,
          });
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 3. TOGGLE SWITCH — mutual repression (2-node)
    //    A ⊣ B and B ⊣ A
    //    Gardner, Cantor & Collins, Nature 403, 339-342 (2000)
    // ─────────────────────────────────────────────────────────────
    const checkedPairs = new Set();
    for (const a of nodeIds) {
      const aAdj = adjacency.get(a) || [];
      for (const eAB of aAdj) {
        if (eAB.type !== 'repression') continue;
        const b = eAB.target;
        if (b === a) continue;
        const pairKey = [a, b].sort().join('|');
        if (checkedPairs.has(pairKey)) continue;
        checkedPairs.add(pairKey);

        const eBA_type = getEdgeType(b, a);
        if (eBA_type === 'repression') {
          motifs.push({
            type: 'toggle-switch',
            subtype: 'mutual-inhibition',
            nodes: [a, b],
            edges: [
              { source: a, target: b, type: 'repression' },
              { source: b, target: a, type: 'repression' },
            ],
            description: `Toggle Switch: ${nodes.get(a).name} ⊣ ${nodes.get(b).name} — bistable memory (Gardner et al. Nature 2000)`,
          });
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 4. FEEDBACK LOOPS — cycle detection via DFS
    //    Negative: odd number of repression edges
    //    Positive: even number of repression edges
    // ─────────────────────────────────────────────────────────────
    const cycles = _findAllCycles(nodeIds, adjacency, 6); // Max length 6

    for (const cycle of cycles) {
      if (cycle.length < 2) continue;

      let repressionCount = 0;
      const cycleEdges = [];
      for (let i = 0; i < cycle.length; i++) {
        const u = cycle[i];
        const v = cycle[(i + 1) % cycle.length];
        const eType = getEdgeType(u, v);
        cycleEdges.push({ source: u, target: v, type: eType });
        if (eType === 'repression') repressionCount++;
      }

      const isNegative = repressionCount % 2 === 1;

      // Check for repressilator (3-node all-repression cycle)
      if (cycle.length === 3 && repressionCount === 3) {
        const names = cycle.map(id => nodes.get(id).name);
        motifs.push({
          type: 'repressilator',
          subtype: 'oscillator',
          nodes: [...cycle],
          edges: cycleEdges,
          description: `Repressilator: ${names.join(' ⊣ ')} ⊣ ${names[0]} — sustained oscillations (Elowitz & Leibler, Nature 2000)`,
        });
        continue;
      }

      if (isNegative) {
        motifs.push({
          type: 'negative-feedback',
          subtype: cycle.length === 2 ? 'simple' : 'extended',
          nodes: [...cycle],
          edges: cycleEdges,
          description: `Negative Feedback (${cycle.length}-node): homeostasis, oscillation damping`,
        });
      } else {
        motifs.push({
          type: 'positive-feedback',
          subtype: cycle.length === 2 ? 'simple' : 'extended',
          nodes: [...cycle],
          edges: cycleEdges,
          description: `Positive Feedback (${cycle.length}-node): bistability, irreversible decisions`,
        });
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 5. SINGLE INPUT MODULE (SIM)
    //    One regulator → multiple targets (≥ 3)
    // ─────────────────────────────────────────────────────────────
    for (const x of nodeIds) {
      const xAdj = adjacency.get(x) || [];
      const regulatoryTargets = xAdj.filter(e =>
        e.type === 'activation' || e.type === 'repression'
      );
      if (regulatoryTargets.length >= 3) {
        motifs.push({
          type: 'single-input-module',
          subtype: 'SIM',
          nodes: [x, ...regulatoryTargets.map(e => e.target)],
          edges: regulatoryTargets.map(e => ({
            source: x, target: e.target, type: e.type
          })),
          description: `SIM: ${nodes.get(x).name} regulates ${regulatoryTargets.length} genes — temporal ordering via Kd thresholds (Shen-Orr et al. 2002)`,
        });
      }
    }

    // ─────────────────────────────────────────────────────────────
    // 6. DENSE OVERLAPPING REGULON (DOR)
    //    Multiple regulators → multiple targets (bipartite-like)
    // ─────────────────────────────────────────────────────────────
    _detectDOR(nodeIds, adjacency, nodes, motifs);

    return motifs;
  }

  /**
   * Find all simple cycles up to maxLength using DFS with backtracking.
   * Johnson's algorithm approach adapted for small biological networks.
   */
  function _findAllCycles(nodeIds, adjacency, maxLength) {
    const cycles = [];
    const found = new Set(); // Canonical cycle signatures to avoid duplicates

    for (const start of nodeIds) {
      const path = [start];
      const visited = new Set([start]);

      (function dfs(current, depth) {
        if (depth > maxLength) return;
        const adj = adjacency.get(current) || [];

        for (const edge of adj) {
          const next = edge.target;

          // Found cycle back to start
          if (next === start && depth >= 2) {
            const cycleCopy = [...path];
            // Canonical form: rotate so smallest ID is first
            const minIdx = cycleCopy.indexOf(
              cycleCopy.reduce((min, id) => id < min ? id : min, cycleCopy[0])
            );
            const canonical = [...cycleCopy.slice(minIdx), ...cycleCopy.slice(0, minIdx)];
            const sig = canonical.join(',');
            if (!found.has(sig)) {
              found.add(sig);
              cycles.push(cycleCopy);
            }
            continue;
          }

          if (!visited.has(next) && depth < maxLength) {
            visited.add(next);
            path.push(next);
            dfs(next, depth + 1);
            path.pop();
            visited.delete(next);
          }
        }
      })(start, 1);
    }

    return cycles;
  }

  /**
   * Detect Dense Overlapping Regulons.
   * A DOR exists when ≥2 regulators share ≥2 targets.
   */
  function _detectDOR(nodeIds, adjacency, nodes, motifs) {
    // Build regulator→targets map (only regulatory edges)
    const regTargets = new Map();
    for (const id of nodeIds) {
      const adj = adjacency.get(id) || [];
      const targets = adj
        .filter(e => e.type === 'activation' || e.type === 'repression')
        .map(e => e.target);
      if (targets.length >= 2) {
        regTargets.set(id, new Set(targets));
      }
    }

    const regulators = [...regTargets.keys()];
    const checkedDOR = new Set();

    for (let i = 0; i < regulators.length; i++) {
      for (let j = i + 1; j < regulators.length; j++) {
        const r1 = regulators[i], r2 = regulators[j];
        const key = [r1, r2].sort().join('|');
        if (checkedDOR.has(key)) continue;
        checkedDOR.add(key);

        const shared = [...regTargets.get(r1)].filter(t => regTargets.get(r2).has(t));
        if (shared.length >= 2) {
          const dorEdges = [];
          for (const r of [r1, r2]) {
            const adj = adjacency.get(r) || [];
            for (const e of adj) {
              if (shared.includes(e.target)) {
                dorEdges.push({ source: r, target: e.target, type: e.type });
              }
            }
          }
          motifs.push({
            type: 'dense-overlapping-regulon',
            subtype: 'DOR',
            nodes: [r1, r2, ...shared],
            edges: dorEdges,
            description: `DOR: ${nodes.get(r1).name} & ${nodes.get(r2).name} co-regulate ${shared.length} genes — combinatorial logic`,
          });
        }
      }
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — REAL-TIME SIMULATION ANIMATION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Maps ODE/SSA simulation state onto graph nodes and edges:
  //   - Node color intensity ∝ species concentration / max concentration
  //   - Node size pulses with expression level
  //   - Edge width ∝ reaction flux
  //   - Active edges glow with directional animation (moving dots)
  //
  // Color mapping uses a perceptually uniform palette:
  //   Low expression:  deep blue  (#1a1b3a)
  //   Medium:          teal       (#2dd4bf)
  //   High:            bright     gold (#fbbf24)
  //   Max/saturated:   red-orange (#ef4444)
  //
  // Based on the Viridis colormap principles (van der Walt & Smith, 2015)
  // ═══════════════════════════════════════════════════════════════════════════

  /** Perceptually uniform expression-level colormap (5 stops) */
  const EXPRESSION_COLORMAP = [
    { t: 0.0, r: 26,  g: 27,  b: 58  },  // Deep blue (inactive)
    { t: 0.25, r: 49,  g: 130, b: 189 },  // Steel blue
    { t: 0.5,  r: 45,  g: 212, b: 191 },  // Teal (medium)
    { t: 0.75, r: 251, g: 191, b: 36  },  // Gold (high)
    { t: 1.0,  r: 239, g: 68,  b: 68  },  // Red (saturated/max)
  ];

  /**
   * Interpolate color from expression level (0 → 1).
   * Uses linear interpolation between colormap stops.
   *
   * @param {number} t - Normalized expression level [0, 1]
   * @returns {string} CSS rgb() color string
   */
  function expressionColor(t) {
    t = Math.max(0, Math.min(1, t));
    const map = EXPRESSION_COLORMAP;
    let i = 0;
    while (i < map.length - 2 && map[i + 1].t < t) i++;
    const a = map[i], b = map[i + 1];
    const f = (b.t - a.t) > 0 ? (t - a.t) / (b.t - a.t) : 0;
    const r = Math.round(a.r + (b.r - a.r) * f);
    const g = Math.round(a.g + (b.g - a.g) * f);
    const bl = Math.round(a.b + (b.b - a.b) * f);
    return `rgb(${r},${g},${bl})`;
  }

  /**
   * Map simulation results to graph nodes.
   *
   * Tries multiple strategies to match species to nodes:
   *   1. Exact name match (species ID = node name)
   *   2. Protein product match (gene node → protein_X concentration)
   *   3. Part registry ID match
   *   4. Substring match (flexible)
   *
   * @param {Map} nodes - Graph nodes
   * @param {Object} simState - { speciesIds: [], concentrations: [], time: number }
   * @returns {Map} Updated nodes with concentration/activity values
   */
  function mapSimulationState(nodes, simState) {
    if (!simState || !simState.speciesIds || !simState.concentrations) return nodes;

    const { speciesIds, concentrations } = simState;

    // Find max concentration for normalization
    const maxConc = Math.max(1e-9, ...concentrations.map(Math.abs));

    // Build lookup map
    const speciesMap = new Map();
    for (let i = 0; i < speciesIds.length; i++) {
      speciesMap.set(speciesIds[i].toLowerCase(), concentrations[i]);
    }

    for (const [id, node] of nodes) {
      let conc = null;

      // Strategy 1: exact name match
      const nameLower = node.name.toLowerCase();
      if (speciesMap.has(nameLower)) {
        conc = speciesMap.get(nameLower);
      }

      // Strategy 2: protein product match
      if (conc === null && node.category === 'protein') {
        const geneName = node.name.replace(/ protein$/i, '').toLowerCase();
        if (speciesMap.has(geneName)) {
          conc = speciesMap.get(geneName);
        }
        // Try with _protein suffix
        if (conc === null && speciesMap.has(geneName + '_protein')) {
          conc = speciesMap.get(geneName + '_protein');
        }
      }

      // Strategy 3: registry ID match
      if (conc === null && node.properties && node.properties.registryId) {
        const regId = node.properties.registryId.toLowerCase();
        if (speciesMap.has(regId)) {
          conc = speciesMap.get(regId);
        }
      }

      // Strategy 4: substring match
      if (conc === null) {
        for (const [sid, sconc] of speciesMap) {
          if (sid.includes(nameLower) || nameLower.includes(sid)) {
            conc = sconc;
            break;
          }
        }
      }

      if (conc !== null) {
        node.concentration = conc;
        node.expressionLevel = conc / maxConc;
        node.activity = conc > maxConc * 0.1 ? 1 : 0;
      } else {
        node.expressionLevel = 0;
        node.activity = 0;
      }
    }

    return nodes;
  }

  /**
   * Compute edge fluxes from simulation state.
   * For regulatory edges, flux ∝ regulator concentration × regulation strength.
   */
  function computeEdgeFluxes(edges, nodes) {
    let maxFlux = 0;
    for (const edge of edges) {
      const source = nodes.get(edge.source);
      if (source) {
        edge.flux = source.concentration * edge.weight;
        if (edge.flux > maxFlux) maxFlux = edge.flux;
      }
    }
    // Normalize
    if (maxFlux > 0) {
      for (const edge of edges) {
        edge.normalizedFlux = edge.flux / maxFlux;
      }
    }
    return edges;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — CANVAS RENDERING ENGINE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // High-quality 2D rendering with:
  //   - Shape-coded nodes (hexagon=gene, diamond=regulatory, circle=structural)
  //   - Edge arrowheads and flat-heads for activation/repression
  //   - Glow effects for active nodes (shadow blur)
  //   - Moving dots along active edges (directional flow)
  //   - Motif highlighting with colored convex hulls
  //   - Anti-aliased rendering with devicePixelRatio support
  //   - Smooth pan/zoom with momentum
  // ═══════════════════════════════════════════════════════════════════════════

  class NetworkRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = opts.width || canvas.width;
      this.height = opts.height || canvas.height;
      this.dpr = window.devicePixelRatio || 1;
      this.graph = null;
      this.motifs = [];
      this.highlightedMotif = null;
      this.selectedNode = null;
      this.selectedNodeIds = new Set();
      this.selectedPartIds = new Set();
      this.selectedPartCount = 0;
      this.selectionMode = 'none';
      this.wholeCircuitMode = false;
      this.hoveredNode = null;
      this.pan = { x: 0, y: 0 };
      this.zoom = 1;
      this.animationTime = 0;
      this.animating = false;
      this._frameId = null;
      this._dragNode = null;
      this._panStart = null;
      this._lastMouse = null;

      this._setupCanvas();
      this._bindEvents();
    }

    _setupCanvas() {
      this.canvas.width = this.width * this.dpr;
      this.canvas.height = this.height * this.dpr;
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.scale(this.dpr, this.dpr);
    }

    resize(w, h) {
      this.width = w;
      this.height = h;
      this._setupCanvas();
      this.render();
    }

    setGraph(graph) {
      this.graph = graph;
      this.motifs = detectMotifs(graph);
      this.render();
    }

    setSelectedPartIds(partIds = [], options = {}) {
      this.selectedPartIds = new Set();
      this.selectedNodeIds = new Set();
      const uniquePartKeys = new Set();
      for (const rawId of partIds || []) {
        const numericId = Number(rawId);
        uniquePartKeys.add(Number.isFinite(numericId) ? String(numericId) : String(rawId));
        this.selectedPartIds.add(rawId);
        this.selectedNodeIds.add(rawId);
        this.selectedNodeIds.add(String(rawId));
        if (Number.isFinite(numericId)) {
          this.selectedPartIds.add(numericId);
          this.selectedNodeIds.add(numericId);
          this.selectedNodeIds.add(String(numericId));
          this.selectedNodeIds.add(`protein_${numericId}`);
        } else {
          this.selectedNodeIds.add(`protein_${rawId}`);
        }
      }
      this.selectedPartCount = uniquePartKeys.size;
      this.wholeCircuitMode = Boolean(options.wholeCircuit);
      this.selectionMode = this.wholeCircuitMode
        ? 'circuit'
        : this.selectedPartCount > 1
          ? 'multi'
          : this.selectedPartCount === 1
            ? 'single'
            : 'none';
      if (options.render !== false) this.render();
    }

    _nodeIsSelected(node) {
      if (!node) return false;
      if (this.wholeCircuitMode) return true;
      return this.selectedNodeIds.has(node.id)
        || this.selectedNodeIds.has(String(node.id))
        || (node.properties?.sourceGene != null && (
          this.selectedNodeIds.has(node.properties.sourceGene)
          || this.selectedNodeIds.has(String(node.properties.sourceGene))
        ));
    }

    _edgeIsSelected(edge) {
      if (!edge) return false;
      if (this.wholeCircuitMode) return true;
      const source = this.graph?.nodes.get(edge.source);
      const target = this.graph?.nodes.get(edge.target);
      return this._nodeIsSelected(source) || this._nodeIsSelected(target);
    }

    _edgeActivity(edge) {
      const liveFlux = Number(edge.normalizedFlux || 0);
      if (this.animating && liveFlux > 0.01) return liveFlux;
      if (!this.animating || !this._edgeIsSelected(edge)) return 0;
      const edgeIndex = this.graph?.edges.indexOf(edge) || 0;
      return 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(this.animationTime * 1.7 + edgeIndex * 0.73));
    }

    _bindEvents() {
      this.canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));
      this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
      this.canvas.addEventListener('mouseup', (e) => this._onMouseUp(e));
      this.canvas.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      this.canvas.addEventListener('dblclick', (e) => this._onDblClick(e));
    }

    _screenToWorld(sx, sy) {
      const rect = this.canvas.getBoundingClientRect();
      const cx = sx - rect.left;
      const cy = sy - rect.top;
      return {
        x: (cx - this.pan.x) / this.zoom,
        y: (cy - this.pan.y) / this.zoom,
      };
    }

    _hitTestNode(wx, wy) {
      if (!this.graph) return null;
      for (const [id, node] of this.graph.nodes) {
        const r = (node.style?.radius || 20) + 4;
        const dx = node.x - wx;
        const dy = node.y - wy;
        if (dx * dx + dy * dy < r * r) return node;
      }
      return null;
    }

    _onMouseDown(e) {
      const world = this._screenToWorld(e.clientX, e.clientY);
      const hit = this._hitTestNode(world.x, world.y);
      if (hit) {
        this._dragNode = hit;
        this._dragNode.fx = hit.x;
        this._dragNode.fy = hit.y;
        this.selectedNode = hit;
      } else {
        this._panStart = { x: e.clientX - this.pan.x, y: e.clientY - this.pan.y };
      }
      this.render();
    }

    _onMouseMove(e) {
      if (this._dragNode) {
        const world = this._screenToWorld(e.clientX, e.clientY);
        this._dragNode.x = world.x;
        this._dragNode.y = world.y;
        this._dragNode.fx = world.x;
        this._dragNode.fy = world.y;
        this.render();
        return;
      }
      if (this._panStart) {
        this.pan.x = e.clientX - this._panStart.x;
        this.pan.y = e.clientY - this._panStart.y;
        this.render();
        return;
      }
      // Hover
      const world = this._screenToWorld(e.clientX, e.clientY);
      const hit = this._hitTestNode(world.x, world.y);
      if (hit !== this.hoveredNode) {
        this.hoveredNode = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        this.render();
      }
    }

    _onMouseUp() {
      if (this._dragNode) {
        this._dragNode.fx = null;
        this._dragNode.fy = null;
        this._dragNode = null;
      }
      this._panStart = null;
    }

    _onWheel(e) {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      const world = this._screenToWorld(e.clientX, e.clientY);
      this.zoom *= factor;
      this.zoom = Math.max(0.2, Math.min(5, this.zoom));
      // Zoom toward cursor
      this.pan.x = e.clientX - this.canvas.getBoundingClientRect().left - world.x * this.zoom;
      this.pan.y = e.clientY - this.canvas.getBoundingClientRect().top - world.y * this.zoom;
      this.render();
    }

    _onDblClick(e) {
      const world = this._screenToWorld(e.clientX, e.clientY);
      const hit = this._hitTestNode(world.x, world.y);
      if (hit) {
        // Show node details
        window.dispatchEvent(new CustomEvent('network-node-details', {
          detail: {
            id: hit.id, name: hit.name, type: hit.type,
            category: hit.category,
            concentration: hit.concentration,
            expressionLevel: hit.expressionLevel,
            properties: hit.properties,
          }
        }));
      }
    }

    // ── MAIN RENDER ─────────────────────────────────────────────

    render() {
      const ctx = this.ctx;
      const w = this.width, h = this.height;

      // Clear
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, w, h);

      if (!this.graph) {
        this._drawEmptyState(ctx, w, h);
        return;
      }

      ctx.save();
      ctx.translate(this.pan.x, this.pan.y);
      ctx.scale(this.zoom, this.zoom);

      // Draw motif highlights (convex hulls)
      if (this.highlightedMotif !== null) {
        this._drawMotifHighlight(ctx);
      }

      // Draw edges
      for (const edge of this.graph.edges) {
        this._drawEdge(ctx, edge);
      }

      // Draw nodes
      for (const [, node] of this.graph.nodes) {
        this._drawNode(ctx, node);
      }

      ctx.restore();

      // Draw HUD (legend, motif list)
      this._drawLegend(ctx, w, h);
    }

    _drawEmptyState(ctx, w, h) {
      ctx.fillStyle = '#484f58';
      ctx.font = '14px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Diseña un circuito en el Canvas para ver', w / 2, h / 2 - 18);
      ctx.fillText('el diagrama de interacción de red', w / 2, h / 2 + 4);
      ctx.fillStyle = '#6e7681';
      ctx.font = '12px "Segoe UI", sans-serif';
      ctx.fillText('Los nodos y conexiones se sincronizan automáticamente', w / 2, h / 2 + 30);
    }

    // ── DRAW NODE ──────────────────────────────────────────────

    _drawNode(ctx, node) {
      const r = node.style?.radius || 20;
      const isSelected = (this.selectedNode && this.selectedNode.id === node.id) || this._nodeIsSelected(node);
      const isHovered = this.hoveredNode && this.hoveredNode.id === node.id;

      // Expression-level color (if simulating)
      let fillColor = node.style?.baseColor || '#8b949e';
      if (node.expressionLevel > 0.01) {
        fillColor = expressionColor(node.expressionLevel);
      }

      // Glow effect for active nodes
      if (node.activity > 0 || isSelected) {
        ctx.save();
        ctx.shadowColor = this.wholeCircuitMode ? '#3fb950' : isSelected ? '#58a6ff' : fillColor;
        ctx.shadowBlur = isSelected ? (this.wholeCircuitMode ? 18 : 16) : 10 + node.expressionLevel * 8;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      // Draw shape
      ctx.fillStyle = fillColor;
      ctx.strokeStyle = isHovered ? '#ffffff' : isSelected ? (this.wholeCircuitMode ? '#3fb950' : '#58a6ff') : '#30363d';
      ctx.lineWidth = isSelected ? 2.8 : 1.5;

      const shape = node.style?.shape || 'circle';
      ctx.beginPath();
      switch (shape) {
        case 'hexagon':
          this._pathHexagon(ctx, node.x, node.y, r);
          break;
        case 'diamond':
          this._pathDiamond(ctx, node.x, node.y, r);
          break;
        case 'roundrect':
          this._pathRoundRect(ctx, node.x, node.y, r * 1.3, r * 0.9, 6);
          break;
        default:
          ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
          break;
      }
      ctx.fill();
      ctx.stroke();

      if (node.activity > 0 || isSelected) {
        ctx.restore();
      }

      if (isSelected && this.animating) {
        const pulse = 0.5 + 0.5 * Math.sin(this.animationTime * 2.4 + node.x * 0.012 + node.y * 0.009);
        ctx.save();
        ctx.globalAlpha = 0.25 + pulse * 0.35;
        ctx.strokeStyle = this.wholeCircuitMode ? '#3fb950' : '#58a6ff';
        ctx.lineWidth = 1.5 + pulse * 1.5;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 8 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Expression level ring (animated)
      if (node.expressionLevel > 0.01 && this.animating) {
        const ringAlpha = 0.3 + 0.4 * Math.sin(this.animationTime * 2 + node.x * 0.01);
        ctx.save();
        ctx.globalAlpha = ringAlpha;
        ctx.strokeStyle = expressionColor(node.expressionLevel);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Label
      ctx.fillStyle = '#e6edf3';
      ctx.font = `${Math.max(9, Math.min(12, r * 0.45))}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelText = node.name.length > 12 ? node.name.slice(0, 11) + '…' : node.name;
      ctx.fillText(labelText, node.x, node.y + r + 12);

      // Category indicator (small text above)
      ctx.fillStyle = '#6e7681';
      ctx.font = '8px "Segoe UI", sans-serif';
      ctx.fillText(node.category, node.x, node.y - r - 6);

      // Concentration value (if simulating)
      if (node.expressionLevel > 0.01) {
        ctx.fillStyle = '#e6edf3';
        ctx.font = 'bold 9px "Courier New", monospace';
        ctx.fillText(node.concentration.toFixed(1), node.x, node.y);
      }
    }

    _pathHexagon(ctx, cx, cy, r) {
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const x = cx + r * Math.cos(angle);
        const y = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }

    _pathDiamond(ctx, cx, cy, r) {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.75, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r * 0.75, cy);
      ctx.closePath();
    }

    _pathRoundRect(ctx, cx, cy, hw, hh, radius) {
      const x = cx - hw, y = cy - hh, w = hw * 2, h = hh * 2;
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    }

    // ── DRAW EDGE ──────────────────────────────────────────────

    _drawEdge(ctx, edge) {
      const source = this.graph.nodes.get(edge.source);
      const target = this.graph.nodes.get(edge.target);
      if (!source || !target) return;

      const style = edge.style || EDGE_STYLES.regulation;
      const sr = source.style?.radius || 20;
      const tr = target.style?.radius || 20;
      const isSelectedEdge = this._edgeIsSelected(edge);
      const edgeActivity = this._edgeActivity(edge);

      // Calculate edge endpoints (surface of nodes, not center)
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
      const nx = dx / dist, ny = dy / dist;

      const x1 = source.x + nx * sr;
      const y1 = source.y + ny * sr;
      const x2 = target.x - nx * (tr + 8);
      const y2 = target.y - ny * (tr + 8);

      // Edge color based on flux (if simulating)
      let edgeColor = style.color;
      let edgeWidth = style.width;
      if (edgeActivity > 0.01) {
        const alpha = 0.35 + 0.65 * edgeActivity;
        edgeColor = style.color;
        edgeWidth = style.width + edgeActivity * 3;
        ctx.globalAlpha = alpha;
      } else if (isSelectedEdge) {
        edgeWidth = style.width + 1.2;
        edgeColor = edge.inferred ? '#d2a8ff' : style.color;
      }

      // Draw line
      ctx.save();
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = edgeWidth;
      if (style.dash && style.dash.length > 0) {
        ctx.setLineDash(style.dash);
      } else if (edge.inferred) {
        ctx.setLineDash([4, 4]);
      }
      ctx.beginPath();

      // Curved edges for better readability (quadratic Bezier)
      // Curvature based on parallel edge detection
      const mid = this._computeCurveMidpoint(source, target, edge);
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mid.x, mid.y, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Arrow/flat-head
      if (style.head === 'arrow') {
        this._drawArrowHead(ctx, x2, y2, mid, edgeColor);
      } else if (style.head === 'flathead') {
        this._drawFlatHead(ctx, x2, y2, mid, edgeColor);
      }

      // Animated flow dots (during simulation)
      if (edgeActivity > 0.05) {
        this._drawFlowDots(ctx, x1, y1, mid.x, mid.y, x2, y2, edge, edgeActivity);
      }

      ctx.globalAlpha = 1;
    }

    _computeCurveMidpoint(source, target, edge) {
      const mx = (source.x + target.x) / 2;
      const my = (source.y + target.y) / 2;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      // Perpendicular offset for curve
      const offset = 20;
      // Use edge index for parallel edge separation
      const edgeIdx = this.graph.edges.indexOf(edge);
      const direction = edgeIdx % 2 === 0 ? 1 : -1;
      return {
        x: mx + (-dy / (Math.sqrt(dx * dx + dy * dy) + 0.001)) * offset * direction * 0.3,
        y: my + (dx / (Math.sqrt(dx * dx + dy * dy) + 0.001)) * offset * direction * 0.3,
      };
    }

    _drawArrowHead(ctx, x, y, from, color) {
      const angle = Math.atan2(y - from.y, x - from.x);
      const headLen = 10;
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - headLen * Math.cos(angle - 0.35), y - headLen * Math.sin(angle - 0.35));
      ctx.lineTo(x - headLen * Math.cos(angle + 0.35), y - headLen * Math.sin(angle + 0.35));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawFlatHead(ctx, x, y, from, color) {
      const angle = Math.atan2(y - from.y, x - from.x);
      const headLen = 10;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const px = -Math.sin(angle) * headLen;
      const py = Math.cos(angle) * headLen;
      ctx.moveTo(x + px * 0.5, y + py * 0.5);
      ctx.lineTo(x - px * 0.5, y - py * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    _drawFlowDots(ctx, x1, y1, mx, my, x2, y2, edge, activity = 0) {
      const numDots = 3;
      const speed = 0.8;
      ctx.save();
      ctx.fillStyle = edge.style?.color || '#8b949e';

      for (let i = 0; i < numDots; i++) {
        let t = ((this.animationTime * speed + i / numDots) % 1);
        // Quadratic Bezier interpolation
        const u = 1 - t;
        const px = u * u * x1 + 2 * u * t * mx + t * t * x2;
        const py = u * u * y1 + 2 * u * t * my + t * t * y2;
        const dotR = 2 + activity * 2;
        ctx.globalAlpha = 0.45 + 0.55 * activity;
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ── MOTIF HIGHLIGHT ────────────────────────────────────────

    _drawMotifHighlight(ctx) {
      if (this.highlightedMotif === null || !this.motifs[this.highlightedMotif]) return;
      const motif = this.motifs[this.highlightedMotif];
      const motifColor = MOTIF_COLORS[motif.type] || '#6e768144';

      // Get node positions for this motif
      const points = [];
      for (const nid of motif.nodes) {
        const node = this.graph.nodes.get(nid);
        if (node) points.push({ x: node.x, y: node.y });
      }
      if (points.length < 2) return;

      // Draw convex hull with translucent fill
      const hull = _convexHull(points);
      if (hull.length < 2) return;

      ctx.save();
      ctx.fillStyle = motifColor + '22';
      ctx.strokeStyle = motifColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();

      // Offset hull outward by padding
      const pad = 25;
      const center = hull.reduce((a, p) => ({ x: a.x + p.x / hull.length, y: a.y + p.y / hull.length }), { x: 0, y: 0 });
      const expanded = hull.map(p => {
        const dx = p.x - center.x, dy = p.y - center.y;
        const d = Math.sqrt(dx * dx + dy * dy) + 0.001;
        return { x: p.x + dx / d * pad, y: p.y + dy / d * pad };
      });

      ctx.moveTo(expanded[0].x, expanded[0].y);
      for (let i = 1; i < expanded.length; i++) {
        ctx.lineTo(expanded[i].x, expanded[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Motif label
      ctx.fillStyle = motifColor;
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(motif.type.replace(/-/g, ' ').toUpperCase(), center.x, center.y - Math.max(...hull.map(p => Math.abs(p.y - center.y))) - pad - 6);
      ctx.restore();
    }

    // ── LEGEND ─────────────────────────────────────────────────

    _drawLegend(ctx, w, h) {
      const lx = 10, ly = 10;
      const lw = 165, lh = 18;
      ctx.save();
      ctx.fillStyle = 'rgba(13,17,23,0.85)';
      ctx.strokeStyle = '#30363d';
      ctx.lineWidth = 1;

      // Node legend
      const nodeTypes = [
        { shape: 'hexagon', color: '#d29922', label: 'Gene / CDS' },
        { shape: 'diamond', color: '#bc8cff', label: 'Regulatorio' },
        { shape: 'roundrect', color: '#58a6ff', label: 'Proteína' },
        { shape: 'circle', color: '#8b949e', label: 'Estructural' },
      ];
      const headerH = 22;
      const totalH = headerH + nodeTypes.length * lh + 8;
      _roundRect(ctx, lx, ly, lw, totalH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('NODOS', lx + 8, ly + 15);

      for (let i = 0; i < nodeTypes.length; i++) {
        const nt = nodeTypes[i];
        const yy = ly + headerH + i * lh + 8;
        ctx.fillStyle = nt.color;
        ctx.beginPath();
        ctx.arc(lx + 16, yy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c9d1d9';
        ctx.font = '10px "Segoe UI", sans-serif';
        ctx.fillText(nt.label, lx + 28, yy + 3);
      }

      // Edge legend
      const ely = ly + totalH + 8;
      const edgeTypes = [
        { color: '#3fb950', label: 'Activación', dash: [] },
        { color: '#f85149', label: 'Represión', dash: [] },
        { color: '#58a6ff', label: 'Producción', dash: [4, 3] },
        { color: '#8b949e', label: 'Regulación', dash: [] },
      ];
      const etotalH = headerH + edgeTypes.length * lh + 8;
      ctx.fillStyle = 'rgba(13,17,23,0.85)';
      ctx.strokeStyle = '#30363d';
      _roundRect(ctx, lx, ely, lw, etotalH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.fillText('CONEXIONES', lx + 8, ely + 15);

      for (let i = 0; i < edgeTypes.length; i++) {
        const et = edgeTypes[i];
        const yy = ely + headerH + i * lh + 8;
        ctx.strokeStyle = et.color;
        ctx.lineWidth = 2;
        if (et.dash.length > 0) ctx.setLineDash(et.dash);
        ctx.beginPath();
        ctx.moveTo(lx + 8, yy);
        ctx.lineTo(lx + 26, yy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#c9d1d9';
        ctx.font = '10px "Segoe UI", sans-serif';
        ctx.fillText(et.label, lx + 32, yy + 3);
      }

      // Motif count badge (top-right)
      if (this.motifs.length > 0) {
        this._drawMotifPanel(ctx, w, h);
      }

      if (this.selectionMode !== 'none') {
        this._drawSelectionBadge(ctx, w, h);
      }

      ctx.restore();
    }

    _drawSelectionBadge(ctx, w, h) {
      const label = this.wholeCircuitMode ? 'CIRCUITO COMPLETO' : `${this.selectedPartCount} SELECCIONADAS`;
      const px = Math.max(10, w - 220);
      const py = h - 38;
      const pw = 210;
      ctx.save();
      ctx.fillStyle = this.wholeCircuitMode ? 'rgba(35,134,54,0.18)' : 'rgba(88,166,255,0.16)';
      ctx.strokeStyle = this.wholeCircuitMode ? '#3fb950' : '#58a6ff';
      ctx.lineWidth = 1;
      _roundRect(ctx, px, py, pw, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, px + pw / 2, py + 18);
      ctx.restore();
    }

    _drawMotifPanel(ctx, w, h) {
      const px = w - 220, py = 10;
      const pw = 210;
      const lineH = 18;

      // Group motifs by type
      const groups = {};
      for (const m of this.motifs) {
        groups[m.type] = (groups[m.type] || 0) + 1;
      }
      const entries = Object.entries(groups);
      const ph = 26 + entries.length * lineH + 8;

      ctx.fillStyle = 'rgba(13,17,23,0.90)';
      ctx.strokeStyle = '#30363d';
      ctx.lineWidth = 1;
      _roundRect(ctx, px, py, pw, ph, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`MOTIVOS DE RED (${this.motifs.length})`, px + 8, py + 16);

      for (let i = 0; i < entries.length; i++) {
        const [type, count] = entries[i];
        const yy = py + 26 + i * lineH + 6;
        const color = MOTIF_COLORS[type] || '#8b949e';

        // Color dot
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px + 14, yy, 4, 0, Math.PI * 2);
        ctx.fill();

        // Label
        ctx.fillStyle = '#c9d1d9';
        ctx.font = '10px "Segoe UI", sans-serif';
        const label = MOTIF_LABELS[type] || type.replace(/-/g, ' ');
        ctx.fillText(label, px + 24, yy + 3);

        // Count badge
        ctx.fillStyle = '#484f58';
        ctx.font = 'bold 10px "Courier New", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`×${count}`, px + pw - 10, yy + 3);
        ctx.textAlign = 'left';
      }
    }

    // ── ANIMATION LOOP ─────────────────────────────────────────

    startAnimation() {
      if (this.animating) return;
      this.animating = true;
      const loop = (ts) => {
        this.animationTime = ts * 0.001;
        this.render();
        if (this.animating) {
          this._frameId = requestAnimationFrame(loop);
        }
      };
      this._frameId = requestAnimationFrame(loop);
    }

    stopAnimation() {
      this.animating = false;
      if (this._frameId) {
        cancelAnimationFrame(this._frameId);
        this._frameId = null;
      }
      this.render();
    }

    highlightMotif(index) {
      this.highlightedMotif = index;
      this.render();
    }

    clearHighlight() {
      this.highlightedMotif = null;
      this.render();
    }

    fitView() {
      if (!this.graph || this.graph.nodes.size === 0) return;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [, n] of this.graph.nodes) {
        const r = n.style?.radius || 20;
        if (n.x - r < minX) minX = n.x - r;
        if (n.y - r < minY) minY = n.y - r;
        if (n.x + r > maxX) maxX = n.x + r;
        if (n.y + r > maxY) maxY = n.y + r;
      }
      const margin = 60;
      const gw = maxX - minX + margin * 2;
      const gh = maxY - minY + margin * 2;
      this.zoom = Math.min(this.width / gw, this.height / gh, 2) * 0.9;
      this.pan.x = (this.width - gw * this.zoom) / 2 - (minX - margin) * this.zoom;
      this.pan.y = (this.height - gh * this.zoom) / 2 - (minY - margin) * this.zoom;
      this.render();
    }

    fitSelection() {
      if (!this.graph || this.graph.nodes.size === 0) return this.fitView();
      const selectedNodes = [...this.graph.nodes.values()].filter(node => this._nodeIsSelected(node));
      if (!selectedNodes.length || this.wholeCircuitMode) return this.fitView();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const node of selectedNodes) {
        const radius = node.style?.radius || 20;
        if (node.x - radius < minX) minX = node.x - radius;
        if (node.y - radius < minY) minY = node.y - radius;
        if (node.x + radius > maxX) maxX = node.x + radius;
        if (node.y + radius > maxY) maxY = node.y + radius;
      }
      const margin = 90;
      const graphWidth = maxX - minX + margin * 2;
      const graphHeight = maxY - minY + margin * 2;
      this.zoom = Math.min(this.width / graphWidth, this.height / graphHeight, 2.3) * 0.9;
      this.pan.x = (this.width - graphWidth * this.zoom) / 2 - (minX - margin) * this.zoom;
      this.pan.y = (this.height - graphHeight * this.zoom) / 2 - (minY - margin) * this.zoom;
      this.render();
    }

    destroy() {
      this.stopAnimation();
    }
  }

  // ── Motif visual config ──────────────────────────────────────
  const MOTIF_COLORS = {
    'feed-forward-loop':        '#d29922',
    'autoregulation':           '#bc8cff',
    'toggle-switch':            '#f85149',
    'negative-feedback':        '#f0883e',
    'positive-feedback':        '#3fb950',
    'repressilator':            '#ff7b72',
    'single-input-module':      '#58a6ff',
    'dense-overlapping-regulon':'#79c0ff',
  };

  const MOTIF_LABELS = {
    'feed-forward-loop':        'Feed-Forward Loop',
    'autoregulation':           'Autoregulación',
    'toggle-switch':            'Toggle Switch',
    'negative-feedback':        'Feedback Negativo',
    'positive-feedback':        'Feedback Positivo',
    'repressilator':            'Repressilator',
    'single-input-module':      'Single Input Module',
    'dense-overlapping-regulon':'Dense Overlapping Regulon',
  };

  // ── Geometry utilities ───────────────────────────────────────

  /** Graham scan convex hull */
  function _convexHull(points) {
    if (points.length <= 2) return [...points];
    const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);

    function cross(O, A, B) {
      return (A.x - O.x) * (B.y - O.y) - (A.y - O.y) * (B.x - O.x);
    }

    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
        lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0)
        upper.pop();
      upper.push(pts[i]);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — UI INTEGRATION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // - Creates a togglable panel for the network diagram
  // - Toolbar: re-layout, fit-view, export PNG/SVG, motif cycle
  // - Syncs with CircuitCanvas via 'circuit-canvas-change' event
  // - Connects to SimEngine/SimAdvanced for real-time animation
  // ═══════════════════════════════════════════════════════════════════════════

  let _renderer = null;
  let _currentGraph = null;
  let _panelEl = null;
  let _simSubscription = null;
  let _lastLiveSimulationAt = 0;
  let _lastSelectionDetail = null;
  let _initialized = false;

  /**
   * Initialize the network diagram panel.
   * Called once from app.js or on first toggle.
   */
  function initPanel() {
    if (_initialized) return;
    _initialized = true;

    // Create panel container
    _panelEl = document.createElement('div');
    _panelEl.id = 'network-diagram-panel';
    _panelEl.className = 'network-diagram-panel';
    _panelEl.innerHTML = `
      <div class="nd-header">
        <span class="nd-title">⬡ Red de Interacción</span>
        <div class="nd-toolbar">
          <button class="nd-btn" id="nd-relayout" title="Re-calcular layout (Fruchterman-Reingold)">⟳ Layout</button>
          <button class="nd-btn" id="nd-fit" title="Ajustar vista">⊞ Fit</button>
          <button class="nd-btn" id="nd-motifs" title="Alternar motivo destacado">◎ Motivos</button>
          <button class="nd-btn" id="nd-animate" title="Animar con simulación">▶ Animar</button>
          <button class="nd-btn" id="nd-export" title="Exportar PNG">⬇ PNG</button>
          <button class="nd-btn nd-close" id="nd-close" title="Cerrar panel">✕</button>
        </div>
      </div>
      <div class="nd-canvas-wrap">
        <canvas id="nd-canvas"></canvas>
      </div>
      <div class="nd-motif-detail" id="nd-motif-detail"></div>
      <div class="nd-stats" id="nd-stats"></div>
    `;

    // Append to main area (below or beside the circuit canvas)
    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.querySelector('#circuit-canvas-container')?.parentElement ||
                     document.body;
    mainArea.appendChild(_panelEl);

    // Setup canvas
    const canvasEl = _panelEl.querySelector('#nd-canvas');
    const wrap = _panelEl.querySelector('.nd-canvas-wrap');
    const cw = wrap.clientWidth || 700;
    const ch = wrap.clientHeight || 450;

    _renderer = new NetworkRenderer(canvasEl, { width: cw, height: ch });

    // Toolbar events
    _panelEl.querySelector('#nd-relayout').addEventListener('click', () => _reLayout());
    _panelEl.querySelector('#nd-fit').addEventListener('click', () => _renderer.fitView());
    _panelEl.querySelector('#nd-motifs').addEventListener('click', () => _cycleMotif());
    _panelEl.querySelector('#nd-animate').addEventListener('click', () => _toggleAnimation());
    _panelEl.querySelector('#nd-export').addEventListener('click', () => _exportPNG());
    _panelEl.querySelector('#nd-close').addEventListener('click', () => hidePanel());

    // Listen to circuit canvas changes
    window.addEventListener('circuit-canvas-change', (e) => {
      if (e.detail) {
        _lastSelectionDetail = e.detail;
        _buildFromCircuit(e.detail.parts, e.detail.connections, _selectionOptionsFromDetail(e.detail));
      }
    });

    window.addEventListener('circuit-canvas-selection-change', (e) => {
      if (e.detail) _focusSelectionFromDetail(e.detail);
    });

    // Listen for simulation state updates
    window.addEventListener('simulation-state-update', (e) => {
      if (e.detail && _currentGraph && _renderer) {
        _lastLiveSimulationAt = performance.now();
        mapSimulationState(_currentGraph.nodes, e.detail);
        computeEdgeFluxes(_currentGraph.edges, _currentGraph.nodes);
        _renderer.render();
      }
    });

    // ResizeObserver for responsive canvas
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        const nw = wrap.clientWidth || 700;
        const nh = wrap.clientHeight || 450;
        if (nw > 0 && nh > 0) {
          _renderer.resize(nw, nh);
          _renderer.fitView();
        }
      });
      ro.observe(wrap);
    }

    // Initial build from current circuit (if any)
    const CC = window.CircuitCanvas;
    const instance = _getCircuitCanvasInstance();
    if (instance || CC) {
      try {
        const source = instance || CC;
        const parts = typeof source.getParts === 'function' ? source.getParts() :
                      (source.parts || []);
        const conns = typeof source.getConnections === 'function' ? source.getConnections() :
                      (source.connections || []);
        if (parts.length > 0) {
          const selectionDetail = typeof source.getSelectionDetail === 'function' ? source.getSelectionDetail() : null;
          _buildFromCircuit(parts, conns, _selectionOptionsFromDetail(selectionDetail || {}));
        }
      } catch (e) { /* ignore */ }
    }

    _updateStats();
    if (typeof window._synbioLog === 'function') {
      window._synbioLog('Network Diagram Engine cargado ✓', 'info');
    }
  }

  function _getCircuitCanvasInstance() {
    return window._circuitCanvasInstance || window.CircuitCanvasInstance || window.circuitCanvasInstance || null;
  }

  function _selectionOptionsFromDetail(detail = {}) {
    const selectedPartIds = Array.from(detail?.selectedPartIds || detail?.selection || []);
    const totalParts = typeof detail?.totalParts === 'number'
      ? detail.totalParts
      : Array.isArray(detail?.parts)
        ? detail.parts.length
        : 0;
    const wholeCircuit = Boolean(detail?.wholeCircuit || (selectedPartIds.length > 0 && selectedPartIds.length === totalParts));
    return {
      selectedPartIds,
      selection: selectedPartIds,
      wholeCircuit,
      inferRegulatoryEdges: wholeCircuit || selectedPartIds.length > 1,
      autoAnimate: wholeCircuit,
      fitSelection: selectedPartIds.length > 0,
    };
  }

  function _buildFromCircuit(parts, connections, options = {}) {
    _currentGraph = buildGraph(parts, connections, options);

    // Run force-directed layout
    const wrap = _panelEl?.querySelector('.nd-canvas-wrap');
    const w = wrap?.clientWidth || 700;
    const h = wrap?.clientHeight || 450;
    forceDirectedLayout(_currentGraph.nodes, _currentGraph.edges, {
      width: w, height: h, iterations: 200, theta: 0.8,
    });

    _renderer.setGraph(_currentGraph);
    _renderer.setSelectedPartIds(options.selectedPartIds || [], {
      wholeCircuit: options.wholeCircuit,
      render: false,
    });
    if (options.fitSelection) _renderer.fitSelection();
    else _renderer.fitView();
    if (options.autoAnimate) _setAnimationState(true);
    _updateStats();
  }

  function _focusSelectionFromDetail(detail = {}, options = {}) {
    if (!_renderer) return;
    _lastSelectionDetail = detail;
    const selectionOptions = _selectionOptionsFromDetail(detail);
    const shouldRebuild = Boolean(
      options.forceRebuild
      || selectionOptions.wholeCircuit
      || (selectionOptions.inferRegulatoryEdges && Array.isArray(detail.parts))
    );
    if (shouldRebuild && Array.isArray(detail.parts)) {
      _buildFromCircuit(detail.parts, detail.connections || [], selectionOptions);
      return;
    }
    _renderer.setSelectedPartIds(selectionOptions.selectedPartIds, {
      wholeCircuit: selectionOptions.wholeCircuit,
      render: false,
    });
    if (selectionOptions.fitSelection || options.fitSelection) _renderer.fitSelection();
    else _renderer.render();
    if (selectionOptions.wholeCircuit) _setAnimationState(true);
    _updateStats();
  }

  function _reLayout() {
    if (!_currentGraph) return;
    const wrap = _panelEl?.querySelector('.nd-canvas-wrap');
    const w = wrap?.clientWidth || 700;
    const h = wrap?.clientHeight || 450;

    // Randomize positions slightly to escape local minima
    for (const [, n] of _currentGraph.nodes) {
      n.x += (Math.random() - 0.5) * 40;
      n.y += (Math.random() - 0.5) * 40;
    }

    forceDirectedLayout(_currentGraph.nodes, _currentGraph.edges, {
      width: w, height: h, iterations: 300, theta: 0.8,
    });

    _renderer.setGraph(_currentGraph);
    if (_lastSelectionDetail) {
      const selectionOptions = _selectionOptionsFromDetail(_lastSelectionDetail);
      _renderer.setSelectedPartIds(selectionOptions.selectedPartIds, {
        wholeCircuit: selectionOptions.wholeCircuit,
        render: false,
      });
    }
    _renderer.fitView();
    if (typeof window._synbioLog === 'function') {
      window._synbioLog('Layout recalculado (Fruchterman-Reingold) ✓', 'info');
    }
  }

  let _motifIdx = -1;
  function _cycleMotif() {
    if (!_renderer || !_renderer.motifs.length) {
      if (typeof window._synbioLog === 'function') {
        window._synbioLog('No se detectaron motivos de red', 'warn');
      }
      return;
    }
    _motifIdx = (_motifIdx + 1) % (_renderer.motifs.length + 1);
    if (_motifIdx >= _renderer.motifs.length) {
      _renderer.clearHighlight();
      _updateMotifDetail(null);
    } else {
      _renderer.highlightMotif(_motifIdx);
      _updateMotifDetail(_renderer.motifs[_motifIdx]);
    }
  }

  function _updateMotifDetail(motif) {
    const el = _panelEl?.querySelector('#nd-motif-detail');
    if (!el) return;
    if (!motif) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    const color = MOTIF_COLORS[motif.type] || '#8b949e';
    el.innerHTML = `
      <span style="color:${color};font-weight:bold;">${MOTIF_LABELS[motif.type] || motif.type}</span>
      ${motif.subtype ? `<span style="color:#6e7681;"> (${motif.subtype})</span>` : ''}
      <br><span style="color:#8b949e;font-size:11px;">${motif.description}</span>
    `;
  }

  function _toggleAnimation() {
    if (!_renderer) return;
    _setAnimationState(!_renderer.animating);
  }

  function _setAnimationState(active) {
    if (!_renderer) return;
    const btn = _panelEl?.querySelector('#nd-animate');
    if (active) {
      _renderer.startAnimation();
      if (btn) btn.textContent = '⏸ Pausar';
      _startSimFeed();
    } else {
      _renderer.stopAnimation();
      if (btn) btn.textContent = '▶ Animar';
      _stopSimFeed();
    }
  }

  /**
   * Connect to simulation engine for live data feed.
   * Polls simulation state or hooks into existing events.
   */
  function _startSimFeed() {
    if (_simSubscription) return;
    // Try hooking into SimEngine or SimAdvanced
    const SE = window.SimEngine;
    const SA = window.SimAdvanced;

    // Poll-based approach: read latest simulation results
    _simSubscription = setInterval(() => {
      if (!_currentGraph || !_renderer || !_renderer.animating) return;

      // Try to get current simulation state from various engines
      let simState = null;

      // A recent event-driven Canvas frame is authoritative; never overwrite it.
      if (performance.now() - _lastLiveSimulationAt < 1000) return;

      // From SimAdvanced (SBML-based)
      const advancedResult = SA?.lastResult || SA?._lastSimResult || SA?._lastResults;
      if (advancedResult) {
        const results = advancedResult;
        if (results.speciesIds && results.trajectory && results.trajectory.length > 0) {
          const lastPoint = results.trajectory[results.trajectory.length - 1];
          simState = {
            speciesIds: results.speciesIds,
            concentrations: lastPoint.y || lastPoint,
            time: lastPoint.t || 0,
          };
        }
      }

      // From base SimEngine
      const baseResult = SE?.lastResult || SE?._lastResults;
      if (!simState && baseResult) {
        const results = baseResult;
        if (results.length > 0) {
          const last = results[results.length - 1];
          simState = {
            speciesIds: ['mRNA', 'protein', 'proteinMature'],
            concentrations: [last.mRNA || 0, last.protein || 0, last.proteinMature || 0],
            time: last.t || 0,
          };
        }
      }

      // No silent demo fallback: an idle network remains idle until real data arrives.
      if (!simState) {
        return;
      }

      mapSimulationState(_currentGraph.nodes, simState);
      computeEdgeFluxes(_currentGraph.edges, _currentGraph.nodes);
    }, 50);  // 20 FPS data update
  }

  function _stopSimFeed() {
    if (_simSubscription) {
      clearInterval(_simSubscription);
      _simSubscription = null;
    }
    // Reset node states
    if (_currentGraph) {
      for (const [, node] of _currentGraph.nodes) {
        node.concentration = 0;
        node.expressionLevel = 0;
        node.activity = 0;
      }
      for (const edge of _currentGraph.edges) {
        edge.flux = 0;
        edge.normalizedFlux = 0;
      }
    }
  }

  /**
   * Demo animation: sinusoidal oscillation of node expression levels.
   * Shows the animation capabilities when no live simulation is running.
   * Uses repressilator-like dynamics for realistic gene-circuit behavior.
   */
  function _animateDemo() {
    if (!_currentGraph) return;
    const t = performance.now() * 0.001;

    let idx = 0;
    for (const [, node] of _currentGraph.nodes) {
      if (node.category === 'gene' || node.category === 'protein') {
        // Repressilator-like phase offset (2π/3 between each)
        const phase = (idx * Math.PI * 2) / 3;
        const conc = 0.5 + 0.5 * Math.sin(t * 0.5 + phase);
        node.concentration = conc * 100;
        node.expressionLevel = conc;
        node.activity = conc > 0.3 ? 1 : 0;
        idx++;
      }
    }

    for (const edge of _currentGraph.edges) {
      const source = _currentGraph.nodes.get(edge.source);
      if (source) {
        edge.flux = source.expressionLevel;
        edge.normalizedFlux = source.expressionLevel;
      }
    }
  }

  function _exportPNG() {
    if (!_renderer) return;
    const canvas = _panelEl?.querySelector('#nd-canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'network-diagram.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    if (typeof window._synbioLog === 'function') {
      window._synbioLog('Diagrama de red exportado como PNG ✓', 'success');
    }
  }

  function _updateStats() {
    const el = _panelEl?.querySelector('#nd-stats');
    if (!el) return;
    if (!_currentGraph) {
      el.textContent = 'Sin datos';
      return;
    }
    const nNodes = _currentGraph.nodes.size;
    const nEdges = _currentGraph.edges.length;
    const nMotifs = _renderer ? _renderer.motifs.length : 0;
    const selectionLabel = _renderer?.wholeCircuitMode
      ? 'Circuito'
      : _renderer?.selectedPartCount
        ? String(_renderer.selectedPartCount)
        : '0';

    // Compute graph metrics
    let avgDegree = 0;
    if (nNodes > 0) {
      let totalDeg = 0;
      for (const [id] of _currentGraph.nodes) {
        totalDeg += (_currentGraph.adjacency.get(id)?.length || 0);
      }
      avgDegree = (totalDeg / nNodes).toFixed(1);
    }

    // Density = E / (V × (V-1)) for directed graph
    const density = nNodes > 1 ? (nEdges / (nNodes * (nNodes - 1))).toFixed(3) : '0';

    el.innerHTML = `
      <span class="nd-stat">Nodos: <b>${nNodes}</b></span>
      <span class="nd-stat">Aristas: <b>${nEdges}</b></span>
      <span class="nd-stat">Motivos: <b>${nMotifs}</b></span>
      <span class="nd-stat">Grado medio: <b>${avgDegree}</b></span>
      <span class="nd-stat">Densidad: <b>${density}</b></span>
      <span class="nd-stat">Selección: <b>${selectionLabel}</b></span>
    `;
  }

  function showPanel() {
    if (!_initialized) initPanel();
    if (_panelEl) _panelEl.style.display = 'flex';
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      window._circuitCanvasInstance?.relayout?.({ fit: false });
    });

    // Refresh from current circuit
    const CC = window.CircuitCanvas;
    const instance = _getCircuitCanvasInstance();
    if (instance || CC) {
      try {
        const source = instance || CC;
        const parts = typeof source.getParts === 'function' ? source.getParts() : (source.parts || []);
        const conns = typeof source.getConnections === 'function' ? source.getConnections() : (source.connections || []);
        const selectionDetail = typeof source.getSelectionDetail === 'function' ? source.getSelectionDetail() : _lastSelectionDetail;
        if (parts.length > 0) {
          _buildFromCircuit(parts, conns, _selectionOptionsFromDetail(selectionDetail || {}));
        }
      } catch (e) { /* ignore */ }
    }
  }

  function showForSelection(selectedPartIds = [], detail = {}) {
    showPanel();
    const incomingIds = Array.from(selectedPartIds || []);
    const selectionDetail = {
      ...detail,
      selectedPartIds: incomingIds.length ? incomingIds : Array.from(detail.selectedPartIds || detail.selection || []),
      selection: incomingIds.length ? incomingIds : Array.from(detail.selection || detail.selectedPartIds || []),
    };
    _focusSelectionFromDetail(selectionDetail, { forceRebuild: true, fitSelection: true });
  }

  function hidePanel() {
    if (_panelEl) _panelEl.style.display = 'none';
    if (_renderer) _renderer.stopAnimation();
    _stopSimFeed();
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      window._circuitCanvasInstance?.relayout?.({ fit: false });
    });
  }

  function isVisible() {
    return _panelEl && _panelEl.style.display !== 'none';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ Network Diagram Engine — 10.3 ═══════ */

.network-diagram-panel {
  display: none;
  flex: 0 0 min(360px, 38vh);
  flex-direction: column;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  margin: 8px;
  overflow: hidden;
  min-height: 300px;
  max-height: 380px;
  position: relative;
}

.nd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  user-select: none;
}

.nd-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
}

.nd-toolbar {
  display: flex;
  gap: 4px;
  align-items: center;
}

.nd-btn {
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 11px;
  font-family: "Segoe UI", sans-serif;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.nd-btn:hover {
  background: #30363d;
  border-color: #484f58;
  color: #e6edf3;
}

.nd-btn:active {
  background: #484f58;
}

.nd-close {
  background: transparent;
  border: none;
  color: #8b949e;
  font-size: 14px;
  padding: 3px 6px;
}

.nd-close:hover {
  color: #f85149;
}

.nd-canvas-wrap {
  flex: 1;
  min-height: 280px;
  position: relative;
  background: #0d1117;
}

.nd-canvas-wrap canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.nd-motif-detail {
  display: none;
  padding: 6px 12px;
  background: #161b22;
  border-top: 1px solid #21262d;
  font-size: 12px;
  font-family: "Segoe UI", sans-serif;
  color: #c9d1d9;
  line-height: 1.4;
}

.nd-stats {
  display: flex;
  gap: 12px;
  padding: 4px 12px;
  background: #0d1117;
  border-top: 1px solid #21262d;
  font-size: 10px;
  font-family: "Courier New", monospace;
  color: #6e7681;
  flex-wrap: wrap;
}

.nd-stat b {
  color: #c9d1d9;
}
`;

  (function injectCSS() {
    if (document.getElementById('network-diagram-css')) return;
    const style = document.createElement('style');
    style.id = 'network-diagram-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel control
    init: initPanel,
    show: showPanel,
    showForSelection,
    hide: hidePanel,
    isVisible,

    // Graph operations
    buildGraph,
    forceDirectedLayout,

    // Motif detection
    detectMotifs,

    // Simulation mapping
    mapSimulationState,
    computeEdgeFluxes,
    expressionColor,

    // Renderer access
    getRenderer: () => _renderer,
    getGraph: () => _currentGraph,
    getMotifs: () => _renderer ? _renderer.motifs : [],
    focusSelection: (selectedPartIds = [], detail = {}) => _focusSelectionFromDetail({ ...detail, selectedPartIds, selection: selectedPartIds }),

    // For external trigger (e.g., from toolbar button)
    toggle: () => isVisible() ? hidePanel() : showPanel(),
  };
})();
