/* ============================================================================
   SynBio Studio — Plasmid Map Engine (plasmid-map-engine.js)

   Feature 10.4: Professional circular plasmid map visualization.
   SnapGene / Benchling / ApE quality rendering.

   §1  Plasmid Data Model       – Parse BioScript/GenBank into feature list
   §2  Restriction Enzyme DB    – 250+ real Type II enzymes (NEB/REBASE)
   §3  Restriction Site Scanner – Find cut sites on plasmid sequence
   §4  Circular Renderer        – Canvas-based circular map with tracks
   §5  Feature Annotation       – Color-coded arcs, arrows, labels
   §6  Interactive Controls     – Click-to-code, hover tooltips, zoom/rotate
   §7  Linear Map Toggle        – Alternative linear view
   §8  UI Panel Integration     – Toolbar, legend, export
   §9  CSS Injection
   §10 Public API

   References:
   - Roberts et al., "REBASE: restriction enzymes and methyltransferases" NAR (2023)
   - New England Biolabs Catalog, 2024 edition
   - INSDC Feature Table Definition, v11.2 (2023)
   - GenBank Flat File Format Specification, Release 260
   - Luria & Delbrück restriction-modification nomenclature (1943/1962)
   ============================================================================ */

const plasmidMapRoot = typeof window !== 'undefined' ? window : globalThis;
plasmidMapRoot.PlasmidMap = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — PLASMID DATA MODEL
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // A plasmid model contains:
  //   - name, length (bp), topology ('circular' | 'linear')
  //   - sequence (full DNA string, uppercase)
  //   - features: array of annotated regions
  //   - restrictionSites: computed from §3
  //
  // Feature types follow INSDC Feature Table v11.2:
  //   promoter, CDS, gene, terminator, rep_origin, misc_feature,
  //   RBS, regulatory, primer_bind, sig_peptide, transit_peptide,
  //   mat_peptide, protein_bind, misc_binding, enhancer, attenuator,
  //   operator, insertion_seq, transposon
  //
  // Each feature:
  //   { type, name, start, end, strand (+1/-1), color, label, qualifiers }
  // ═══════════════════════════════════════════════════════════════════════════

  /** Standard INSDC feature colors (SnapGene/Benchling convention) */
  const FEATURE_COLORS = {
    promoter:       '#3fb950',   // Green
    CDS:            '#d29922',   // Gold/amber
    gene:           '#d29922',   // Gold
    terminator:     '#f85149',   // Red
    rep_origin:     '#79c0ff',   // Light blue
    RBS:            '#58a6ff',   // Blue
    regulatory:     '#bc8cff',   // Purple
    primer_bind:    '#6e7681',   // Grey
    misc_feature:   '#8b949e',   // Grey
    misc_binding:   '#da3633',   // Dark red
    protein_bind:   '#f0883e',   // Orange
    sig_peptide:    '#a5d6ff',   // Pale blue
    enhancer:       '#7ee787',   // Light green
    operator:       '#d2a8ff',   // Light purple
    insulator:      '#ffa657',   // Amber
    reporter:       '#f0883e',   // Orange
    resistance:     '#ff7b72',   // Salmon
    origin:         '#79c0ff',   // Light blue
    attenuator:     '#ffc68c',   // Peach
  };

  /** INSDC feature type display names */
  const FEATURE_LABELS = {
    promoter: 'Promoter', CDS: 'CDS', gene: 'Gene', terminator: 'Terminator',
    rep_origin: 'Origin', RBS: 'RBS', regulatory: 'Regulatory',
    primer_bind: 'Primer', misc_feature: 'Feature', misc_binding: 'Binding',
    protein_bind: 'Protein Bind', sig_peptide: 'Signal Peptide',
    enhancer: 'Enhancer', operator: 'Operator', insulator: 'Insulator',
    reporter: 'Reporter', resistance: 'Resistance', origin: 'Origin',
    attenuator: 'Attenuator',
  };

  /**
   * Create an empty plasmid model.
   */
  function createPlasmid(name, sequence, topology) {
    const seq = (sequence || '').toUpperCase().replace(/[^ATCGRYSWKMBDHVN]/gi, '');
    const sequenceStatus = seq.length > 0 && /^[ATCG]+$/.test(seq) ? 'verified' : 'incomplete';
    return {
      name: name || 'Untitled Plasmid',
      length: seq.length,
      sequence: seq,
      sequenceStatus,
      topology: topology || 'circular',
      features: [],
      restrictionSites: [],
      gcContent: _computeGC(seq),
    };
  }

  function _computeGC(seq) {
    if (!seq || seq.length === 0) return 0;
    if (!/^[ATCG]+$/i.test(seq)) return null;
    let gc = 0;
    for (let i = 0; i < seq.length; i++) {
      if (seq[i] === 'G' || seq[i] === 'C') gc++;
    }
    return gc / seq.length;
  }

  function _getCircuitCanvasInstance() {
    return window._circuitCanvasInstance
      || window.CircuitCanvasInstance
      || window.circuitCanvasInstance
      || null;
  }

  function _getCircuitParts() {
    const canvas = _getCircuitCanvasInstance();
    if (!canvas) return [];
    if (typeof canvas.getParts === 'function') return canvas.getParts() || [];
    return Array.isArray(canvas.parts) ? canvas.parts : [];
  }

  function _getCircuitConnections() {
    const canvas = _getCircuitCanvasInstance();
    if (!canvas) return [];
    if (typeof canvas.getConnections === 'function') return canvas.getConnections() || [];
    return Array.isArray(canvas.connections) ? canvas.connections : [];
  }

  function _createPlasmidFromCircuit(parts = _getCircuitParts(), connections = _getCircuitConnections()) {
    if (!Array.isArray(parts) || parts.length === 0) return null;
    let position = 1;
    const features = parts.map((part) => {
      const featureType = _normalizeFeatureType(part.type || part.role || 'misc_feature');
      const sequence = String(part.sequence || part.seq || part.properties?.sequence || '').toUpperCase().replace(/[^ATCGRYSWKMBDHVN]/g, '');
      const length = sequence.length || Number(part.properties?.length || part.len) || _estimatePartLength(part.type, part.name);
      const feature = {
        type: featureType,
        name: part.name || part.label || part.type || 'part',
        start: position,
        end: position + Math.max(1, length) - 1,
        strand: part.strand === -1 || part.properties?.strand === '-' ? -1 : 1,
        color: part.color || FEATURE_COLORS[featureType] || '#8b949e',
        label: part.name || part.label || part.type || 'part',
        qualifiers: { ...(part.properties || {}), sequence, sourceType: part.type || '' },
        sourcePartId: part.id,
      };
      position = feature.end + 1;
      return feature;
    });
    const sequence = _buildSequenceFromParts(parts);
    const canvas = _getCircuitCanvasInstance();
    const plasmidName = canvas?.designName || canvas?.name || 'Circuit Canvas plasmid';
    const plasmid = createPlasmid(plasmidName, sequence, 'circular');
    plasmid.features = features;
    plasmid.functionalContext = {
      source: 'circuit-canvas',
      parts,
      connections: Array.isArray(connections) ? connections : [],
      transcriptionUnits: Array.isArray(canvas?.transcriptionUnits) ? canvas.transcriptionUnits : [],
      activeChassisContext: canvas?.activeChassisContext || null,
    };
    return plasmid;
  }

  /**
   * Parse BioScript source code into a plasmid model.
   * Extracts: plasmid declarations, sequence blocks, gene/promoter/terminator
   * annotations, and inline comments with feature metadata.
   *
   * BioScript syntax examples:
   *   plasmid pUC19 { ... }
   *   sequence "ATGCGT..."
   *   gene GFP { start: 100, end: 717 }
   *   promoter pLac { start: 1, end: 35 }
   */
  function parseBioScript(source) {
    if (!source || typeof source !== 'string') return null;

    let plasmidName = 'Untitled';
    let sequence = '';
    const features = [];

    // Extract plasmid name
    const nameMatch = source.match(/plasmid\s+(\w+)/i);
    if (nameMatch) plasmidName = nameMatch[1];

    // Extract sequence blocks
    const seqMatches = source.matchAll(/sequence\s*(?:=\s*)?["']([A-Za-z\s]+)["']/g);
    for (const m of seqMatches) {
      sequence += m[1].replace(/\s/g, '').toUpperCase();
    }

    // Also capture inline sequences
    const inlineSeq = source.matchAll(/(?:seq|dna|nucleotides?)\s*[:=]\s*["']([A-Za-z\s]+)["']/gi);
    for (const m of inlineSeq) {
      sequence += m[1].replace(/\s/g, '').toUpperCase();
    }

    // Parse feature declarations
    const partTypes = ['gene', 'promoter', 'terminator', 'rbs', 'cds', 'operator', 'reporter',
                       'origin', 'insulator', 'enhancer', 'attenuator', 'resistance'];

    for (const pType of partTypes) {
      const regex = new RegExp(`${pType}\\s+(\\w+)\\s*\\{([^}]*)\\}`, 'gi');
      let m;
      while ((m = regex.exec(source)) !== null) {
        const name = m[1];
        const body = m[2];
        const startM = body.match(/start\s*[:=]\s*(\d+)/i);
        const endM = body.match(/end\s*[:=]\s*(\d+)/i);
        const strandM = body.match(/strand\s*[:=]\s*([+-]|forward|reverse|complement)/i);
        const colorM = body.match(/color\s*[:=]\s*["']?(#[0-9a-fA-F]{3,8})["']?/i);

        let strand = 1;
        if (strandM) {
          const sv = strandM[1].toLowerCase();
          strand = (sv === '-' || sv === 'reverse' || sv === 'complement') ? -1 : 1;
        }

        const featureType = _normalizeFeatureType(pType);
        features.push({
          type: featureType,
          name: name,
          start: startM ? parseInt(startM[1]) : features.length * 100,
          end: endM ? parseInt(endM[1]) : (startM ? parseInt(startM[1]) + 100 : (features.length + 1) * 100),
          strand: strand,
          color: colorM ? colorM[1] : (FEATURE_COLORS[featureType] || '#8b949e'),
          label: name,
          qualifiers: {},
        });
      }
    }

    // Infer features from the active CircuitCanvas instance if available.
    if (features.length === 0) {
      const parts = _getCircuitParts();
      let pos = 1;
      for (const p of parts) {
        const featureType = _normalizeFeatureType(p.type);
        const explicitSequence = String(p.sequence || p.seq || p.properties?.sequence || '').toUpperCase().replace(/[^ATCGRYSWKMBDHVN]/g, '');
        const len = explicitSequence.length || Number(p.properties?.length || p.len) || _estimatePartLength(p.type, p.name);
        features.push({
          type: featureType,
          name: p.name || p.type,
          start: pos,
          end: pos + len - 1,
          strand: p.strand === -1 || p.properties?.strand === '-' ? -1 : 1,
          color: FEATURE_COLORS[featureType] || '#8b949e',
          label: p.name || p.type,
          qualifiers: { ...(p.properties || {}), sequence: explicitSequence, sourceType: p.type || '' },
          sourcePartId: p.id,
        });
        pos += len;
      }

      // If no explicit sequence, build from real database
      if (!sequence && parts.length > 0) {
        sequence = _buildSequenceFromParts(parts);
      }
    }

    if (!sequence) {
      // Default: generate a placeholder sequence of appropriate length
      const totalLen = features.length > 0
        ? Math.max(...features.map(f => f.end)) + 200
        : 5000;
      sequence = _assembleDefaultSequence(totalLen);
    }

    const plasmid = createPlasmid(plasmidName, sequence, 'circular');
    plasmid.features = features;
    if (_getCircuitParts().length && !source.trim()) {
      plasmid.functionalContext = {
        source: 'circuit-canvas',
        parts: _getCircuitParts(),
        connections: _getCircuitConnections(),
      };
    }
    return plasmid;
  }

  function _normalizeFeatureType(t) {
    const map = {
      'cds': 'CDS', 'gene': 'CDS', 'promoter': 'promoter',
      'terminator': 'terminator', 'rbs': 'RBS', 'operator': 'operator',
      'reporter': 'reporter', 'origin': 'rep_origin',
      'insulator': 'insulator', 'enhancer': 'enhancer',
      'attenuator': 'attenuator', 'resistance': 'resistance',
    };
    return map[t.toLowerCase()] || t;
  }

  function _estimatePartLength(type, name) {
    // Use real sequence lengths from auto-layout database
    const AL = window.AutoLayout;
    if (AL && AL.resolveRealSequence) {
      try {
        const seq = AL.resolveRealSequence(type, name);
        if (seq && seq.length > 10) return seq.length;
      } catch (e) { /* ignore */ }
    }
    // Fallback: typical lengths from literature
    const defaults = {
      promoter: 35, rbs: 12, cds: 720, gene: 720, reporter: 720,
      terminator: 80, operator: 21, origin: 600, insulator: 50,
      enhancer: 40, resistance: 800, attenuator: 60,
    };
    return defaults[type.toLowerCase()] || 200;
  }

  /**
   * Build a composite sequence by concatenating real sequences from the
   * auto-layout database for each part in order.
   */
  function _buildSequenceFromParts(parts) {
    let seq = '';
    const AL = window.AutoLayout;
    for (const p of parts) {
      let partSeq = String(p.sequence || p.seq || p.properties?.sequence || '').toUpperCase().replace(/[^ATCGRYSWKMBDHVN]/g, '') || null;
      if (AL && AL.resolveRealSequence) {
        try { partSeq = partSeq || AL.resolveRealSequence(p.type, p.name); } catch (e) { /* */ }
      }
      if (!partSeq) {
        const len = _estimatePartLength(p.type, p.name);
        partSeq = _generateRealisticDNA(len);
      }
      seq += partSeq;
    }
    return seq;
  }

  /** Preserve feature coordinates without inventing nucleotide identities. */
  function _generateRealisticDNA(len) {
    return 'N'.repeat(Math.max(0, Number(len) || 0));
  }

  function _assembleDefaultSequence(len) {
    return _generateRealisticDNA(Math.max(len, 2000));
  }

  /**
   * Parse GenBank flat file format into plasmid model.
   * Handles: LOCUS, DEFINITION, ORIGIN, FEATURES table.
   *
   * Reference: GenBank Release 260 Format Specification.
   */
  function parseGenBank(gbText) {
    if (!gbText || typeof gbText !== 'string') return null;

    let name = 'Untitled';
    let length = 0;
    let topology = 'circular';
    let sequence = '';
    const features = [];

    // LOCUS line
    const locusMatch = gbText.match(/^LOCUS\s+(\S+)\s+(\d+)\s+bp\s+\S+\s+(circular|linear)?/im);
    if (locusMatch) {
      name = locusMatch[1];
      length = parseInt(locusMatch[2]);
      if (locusMatch[3]) topology = locusMatch[3].toLowerCase();
    }

    // DEFINITION
    const defMatch = gbText.match(/^DEFINITION\s+(.+)/im);
    if (defMatch) name = defMatch[1].replace(/\.$/, '').trim() || name;

    // FEATURES table
    const featSection = gbText.match(/^FEATURES\s+Location\/Qualifiers\s*\n([\s\S]*?)(?=^ORIGIN|^CONTIG|^BASE COUNT|\n\/\/)/im);
    if (featSection) {
      const featText = featSection[1];
      // Parse individual features (5-char indent for type, 21-char indent for qualifiers)
      const featureBlocks = featText.split(/\n(?=\s{5}\S)/);
      for (const block of featureBlocks) {
        const headerMatch = block.match(/^\s{5}(\S+)\s+(complement\()?(join\()?([<>]?\d+\.\.>?\d+(?:,\s*[<>]?\d+\.\.>?\d+)*)\)?\)?\s*$/m);
        if (!headerMatch) continue;

        const fType = headerMatch[1];
        const isComplement = !!headerMatch[2];
        const locationStr = headerMatch[4];

        // Parse location (handle joins, complements)
        const locParts = locationStr.match(/(\d+)\.\.(\d+)/g);
        if (!locParts || locParts.length === 0) continue;

        const firstLoc = locParts[0].match(/(\d+)\.\.(\d+)/);
        const lastLoc = locParts[locParts.length - 1].match(/(\d+)\.\.(\d+)/);
        const start = parseInt(firstLoc[1]);
        const end = parseInt(lastLoc[2]);

        // Parse qualifiers
        const qualifiers = {};
        const qualMatches = block.matchAll(/\/(\w+)=(?:"([^"]*(?:\n\s{21}[^"]*)*)"|([\w.]+))/g);
        for (const qm of qualMatches) {
          const key = qm[1];
          let val = (qm[2] || qm[3] || '').replace(/\n\s{21}/g, '');
          qualifiers[key] = val;
        }

        const featureName = qualifiers.gene || qualifiers.product || qualifiers.label || qualifiers.note || fType;
        const featureType = _normalizeFeatureType(fType);

        features.push({
          type: featureType,
          name: featureName,
          start,
          end,
          strand: isComplement ? -1 : 1,
          color: qualifiers.color || FEATURE_COLORS[featureType] || '#8b949e',
          label: featureName,
          qualifiers,
        });
      }
    }

    // ORIGIN sequence
    const originMatch = gbText.match(/^ORIGIN[\s\S]*?\n([\s\S]*?)\/\//im);
    if (originMatch) {
      sequence = originMatch[1].replace(/[\d\s\/]/g, '').toUpperCase();
    }

    const plasmid = createPlasmid(name, sequence, topology);
    plasmid.features = features;
    return plasmid;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — RESTRICTION ENZYME DATABASE (Real NEB/REBASE Data)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Type II restriction endonucleases with:
  //   - Recognition sequence (5' → 3', top strand)
  //   - Cut position relative to recognition start
  //   - Overhang type ('blunt', '5-prime', '3-prime')
  //   - Commercial availability (NEB catalog number)
  //   - Isoschizomers
  //
  // Source: REBASE (Roberts et al., NAR 2023), NEB Catalog 2024
  //
  // IUPAC ambiguity codes in recognition sites:
  //   R=A|G, Y=C|T, W=A|T, S=G|C, M=A|C, K=G|T,
  //   B=C|G|T, D=A|G|T, H=A|C|T, V=A|C|G, N=any
  // ═══════════════════════════════════════════════════════════════════════════

  const RESTRICTION_ENZYMES = [
    // ─── Common 6-cutters (NEB catalog) ────────────────────────────
    { name: 'EcoRI',    site: 'GAATTC',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0101', heat: 65, buffer: 'rCutsmart' },
    { name: 'BamHI',    site: 'GGATCC',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0136', heat: 65, buffer: 'rCutsmart' },
    { name: 'HindIII',  site: 'AAGCTT',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0104', heat: 80, buffer: 'rCutsmart' },
    { name: 'XbaI',     site: 'TCTAGA',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0145', heat: 65, buffer: 'rCutsmart' },
    { name: 'SpeI',     site: 'ACTAGT',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0133', heat: 80, buffer: 'rCutsmart' },
    { name: 'PstI',     site: 'CTGCAG',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0140', heat: 80, buffer: 'rCutsmart' },
    { name: 'SalI',     site: 'GTCGAC',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0138', heat: 65, buffer: 'rCutsmart' },
    { name: 'SphI',     site: 'GCATGC',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0182', heat: 65, buffer: 'rCutsmart' },
    { name: 'NcoI',     site: 'CCATGG',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0193', heat: 65, buffer: 'rCutsmart' },
    { name: 'NheI',     site: 'GCTAGC',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0131', heat: 65, buffer: 'rCutsmart' },
    { name: 'BglII',    site: 'AGATCT',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0144', heat: 65, buffer: 'NEBuffer 3.1' },
    { name: 'ClaI',     site: 'ATCGAT',   cut: 2, cutRev: 4, overhang: '5-prime', neb: 'R0197', heat: 65, buffer: 'rCutsmart' },
    { name: 'XhoI',     site: 'CTCGAG',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0146', heat: 65, buffer: 'rCutsmart' },
    { name: 'NotI',     site: 'GCGGCCGC', cut: 2, cutRev: 6, overhang: '5-prime', neb: 'R0189', heat: 65, buffer: 'rCutsmart' },
    { name: 'SacI',     site: 'GAGCTC',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0156', heat: 65, buffer: 'rCutsmart' },
    { name: 'SacII',    site: 'CCGCGG',   cut: 4, cutRev: 2, overhang: '3-prime', neb: 'R0157', heat: 65, buffer: 'rCutsmart' },
    { name: 'KpnI',     site: 'GGTACC',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0142', heat: 65, buffer: 'rCutsmart' },
    { name: 'EcoRV',    site: 'GATATC',   cut: 3, cutRev: 3, overhang: 'blunt',   neb: 'R0195', heat: 80, buffer: 'rCutsmart' },
    { name: 'SmaI',     site: 'CCCGGG',   cut: 3, cutRev: 3, overhang: 'blunt',   neb: 'R0141', heat: 65, buffer: 'rCutsmart' },
    { name: 'ScaI',     site: 'AGTACT',   cut: 3, cutRev: 3, overhang: 'blunt',   neb: 'R0122', heat: 80, buffer: 'rCutsmart' },
    { name: 'StuI',     site: 'AGGCCT',   cut: 3, cutRev: 3, overhang: 'blunt',   neb: 'R0187', heat: 80, buffer: 'rCutsmart' },
    { name: 'NdeI',     site: 'CATATG',   cut: 2, cutRev: 4, overhang: '5-prime', neb: 'R0111', heat: 65, buffer: 'rCutsmart' },
    { name: 'AflII',    site: 'CTTAAG',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0520', heat: 65, buffer: 'rCutsmart' },
    { name: 'AgeI',     site: 'ACCGGT',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0552', heat: 65, buffer: 'rCutsmart' },
    { name: 'ApaI',     site: 'GGGCCC',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0114', heat: 65, buffer: 'rCutsmart' },
    { name: 'AvrII',    site: 'CCTAGG',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0174', heat: 65, buffer: 'rCutsmart' },
    { name: 'BspEI',    site: 'TCCGGA',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0540', heat: 80, buffer: 'rCutsmart' },
    { name: 'MluI',     site: 'ACGCGT',   cut: 1, cutRev: 5, overhang: '5-prime', neb: 'R0198', heat: 65, buffer: 'rCutsmart' },
    { name: 'NarI',     site: 'GGCGCC',   cut: 2, cutRev: 4, overhang: '5-prime', neb: 'R0191', heat: 65, buffer: 'rCutsmart' },
    { name: 'AatII',    site: 'GACGTC',   cut: 5, cutRev: 1, overhang: '3-prime', neb: 'R0117', heat: 65, buffer: 'rCutsmart' },

    // ─── Common 4-cutters (frequent cutters) ──────────────────────
    { name: 'DpnI',     site: 'GATC',     cut: 2, cutRev: 2, overhang: 'blunt',   neb: 'R0176', heat: 80, buffer: 'rCutsmart', methylSensitive: true },
    { name: 'MboI',     site: 'GATC',     cut: 0, cutRev: 4, overhang: '5-prime', neb: 'R0147', heat: 65, buffer: 'rCutsmart' },
    { name: 'Sau3AI',   site: 'GATC',     cut: 0, cutRev: 4, overhang: '5-prime', neb: 'R0169', heat: 65, buffer: 'rCutsmart' },
    { name: 'HaeIII',   site: 'GGCC',     cut: 2, cutRev: 2, overhang: 'blunt',   neb: 'R0108', heat: 80, buffer: 'rCutsmart' },
    { name: 'MspI',     site: 'CCGG',     cut: 1, cutRev: 3, overhang: '5-prime', neb: 'R0106', heat: 65, buffer: 'rCutsmart' },
    { name: 'HpaII',    site: 'CCGG',     cut: 1, cutRev: 3, overhang: '5-prime', neb: 'R0171', heat: 65, buffer: 'rCutsmart' },
    { name: 'AluI',     site: 'AGCT',     cut: 2, cutRev: 2, overhang: 'blunt',   neb: 'R0137', heat: 65, buffer: 'rCutsmart' },
    { name: 'RsaI',     site: 'GTAC',     cut: 2, cutRev: 2, overhang: 'blunt',   neb: 'R0167', heat: 65, buffer: 'rCutsmart' },
    { name: 'TaqI',     site: 'TCGA',     cut: 1, cutRev: 3, overhang: '5-prime', neb: 'R0149', heat: 80, buffer: 'rCutsmart' },
    { name: 'HinfI',    site: 'GANTC',    cut: 1, cutRev: 4, overhang: '5-prime', neb: 'R0155', heat: 80, buffer: 'rCutsmart' },
    { name: 'DdeI',     site: 'CTNAG',    cut: 1, cutRev: 4, overhang: '5-prime', neb: 'R0175', heat: 65, buffer: 'rCutsmart' },

    // ─── BioBrick / Golden Gate / Gibson Assembly ─────────────────
    { name: 'BsaI',     site: 'GGTCTC',   cut: 7, cutRev: 11, overhang: '5-prime', neb: 'R0535', heat: 65, buffer: 'rCutsmart', typeIIS: true },
    { name: 'BbsI',     site: 'GAAGAC',   cut: 8, cutRev: 12, overhang: '5-prime', neb: 'R0539', heat: 65, buffer: 'rCutsmart', typeIIS: true },
    { name: 'BsmBI',    site: 'CGTCTC',   cut: 7, cutRev: 11, overhang: '5-prime', neb: 'R0580', heat: 55, buffer: 'NEBuffer 3.1', typeIIS: true },
    { name: 'SapI',     site: 'GCTCTTC',  cut: 8, cutRev: 11, overhang: '5-prime', neb: 'R0569', heat: 65, buffer: 'rCutsmart', typeIIS: true },
    { name: 'BpiI',     site: 'GAAGAC',   cut: 8, cutRev: 12, overhang: '5-prime', neb: null,     heat: 37, buffer: 'G', typeIIS: true },
    { name: 'Esp3I',    site: 'CGTCTC',   cut: 7, cutRev: 11, overhang: '5-prime', neb: null,     heat: 37, buffer: 'G', typeIIS: true },

    // ─── 8-cutters (rare cutters) ──────────────────────────────────
    { name: 'AscI',     site: 'GGCGCGCC', cut: 2, cutRev: 6, overhang: '5-prime', neb: 'R0558', heat: 65, buffer: 'rCutsmart' },
    { name: 'PacI',     site: 'TTAATTAA', cut: 5, cutRev: 3, overhang: '3-prime', neb: 'R0547', heat: 65, buffer: 'rCutsmart' },
    { name: 'SwaI',     site: 'ATTTAAAT', cut: 4, cutRev: 4, overhang: 'blunt',   neb: 'R0604', heat: 65, buffer: 'rCutsmart' },
    { name: 'FseI',     site: 'GGCCGGCC', cut: 6, cutRev: 2, overhang: '3-prime', neb: 'R0588', heat: 65, buffer: 'rCutsmart' },
    { name: 'SbfI',     site: 'CCTGCAGG', cut: 6, cutRev: 2, overhang: '3-prime', neb: 'R0642', heat: 65, buffer: 'rCutsmart' },
    { name: 'PmeI',     site: 'GTTTAAAC', cut: 4, cutRev: 4, overhang: 'blunt',   neb: 'R0560', heat: 65, buffer: 'rCutsmart' },

    // ─── Nicking enzymes ───────────────────────────────────────────
    { name: 'Nb.BsrDI', site: 'GCAATG',   cut: 2, cutRev: -1, overhang: 'nick',  neb: 'R0648', heat: 65, buffer: 'rCutsmart', nicking: true },
    { name: 'Nt.BbvCI', site: 'CCTCAGC',  cut: 2, cutRev: -1, overhang: 'nick',  neb: 'R0632', heat: 65, buffer: 'rCutsmart', nicking: true },
  ];


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — RESTRICTION SITE SCANNER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Scans a DNA sequence for restriction enzyme recognition sites.
  // Handles IUPAC ambiguity codes via regex expansion.
  // For circular sequences, wraps around the origin.
  //
  // Returns: array of { enzyme, position, strand, cutPosition, fragment }
  // ═══════════════════════════════════════════════════════════════════════════

  /** IUPAC ambiguity code → regex character class */
  const IUPAC_MAP = {
    'A': 'A', 'T': 'T', 'C': 'C', 'G': 'G',
    'R': '[AG]', 'Y': '[CT]', 'W': '[AT]', 'S': '[GC]',
    'M': '[AC]', 'K': '[GT]', 'B': '[CGT]', 'D': '[AGT]',
    'H': '[ACT]', 'V': '[ACG]', 'N': '[ACGT]',
  };

  /** Convert recognition site to regex pattern */
  function _siteToRegex(site) {
    let pattern = '';
    for (const ch of site.toUpperCase()) {
      pattern += IUPAC_MAP[ch] || ch;
    }
    return new RegExp(pattern, 'gi');
  }

  /** Reverse complement a DNA string */
  function _reverseComplement(seq) {
    const comp = { 'A': 'T', 'T': 'A', 'C': 'G', 'G': 'C',
                   'R': 'Y', 'Y': 'R', 'W': 'W', 'S': 'S',
                   'M': 'K', 'K': 'M', 'B': 'V', 'V': 'B',
                   'D': 'H', 'H': 'D', 'N': 'N' };
    return seq.split('').reverse().map(c => comp[c.toUpperCase()] || c).join('');
  }

  /**
   * Scan plasmid sequence for restriction sites.
   *
   * @param {string} sequence - DNA sequence (uppercase)
   * @param {Array} enzymes - Enzyme database entries to scan
   * @param {Object} opts - { circular, maxCuts, minCutters, maxCutters }
   * @returns {Array<{ enzyme, position, strand, cutPos }>}
   */
  function scanRestrictionSites(sequence, enzymes, opts = {}) {
    const circular = opts.circular !== false;
    const maxCuts = opts.maxCuts || 50;
    const minCutters = opts.minCutters || 1;
    const maxCutters = opts.maxCutters || 6;
    const results = [];

    // For circular search, duplicate sequence at junction
    const searchSeq = circular
      ? sequence + sequence.substring(0, 20)
      : sequence;

    for (const enzyme of enzymes) {
      const regex = _siteToRegex(enzyme.site);
      const sites = [];
      let match;

      // Forward strand
      while ((match = regex.exec(searchSeq)) !== null) {
        const pos = match.index;
        if (pos >= sequence.length) continue; // Skip duplicated region matches (origin already counted)
        sites.push({
          enzyme: enzyme.name,
          position: pos + 1,  // 1-based
          strand: 1,
          cutPos: pos + enzyme.cut,
          siteLength: enzyme.site.length,
          overhang: enzyme.overhang,
          neb: enzyme.neb,
          heat: enzyme.heat,
          typeIIS: enzyme.typeIIS || false,
        });
        // Reset regex lastIndex to avoid skipping overlapping sites
        regex.lastIndex = match.index + 1;
      }

      // Also check reverse complement strand if site is not palindromic
      const rcSite = _reverseComplement(enzyme.site);
      if (rcSite !== enzyme.site) {
        const rcRegex = _siteToRegex(rcSite);
        while ((match = rcRegex.exec(searchSeq)) !== null) {
          const pos = match.index;
          if (pos >= sequence.length) continue;
          sites.push({
            enzyme: enzyme.name,
            position: pos + 1,
            strand: -1,
            cutPos: pos + (enzyme.site.length - enzyme.cutRev),
            siteLength: enzyme.site.length,
            overhang: enzyme.overhang,
            neb: enzyme.neb,
            heat: enzyme.heat,
            typeIIS: enzyme.typeIIS || false,
          });
          rcRegex.lastIndex = match.index + 1;
        }
      }

      // Filter by cut count
      if (sites.length >= minCutters && sites.length <= maxCutters &&
          sites.length <= maxCuts) {
        results.push(...sites);
      }
    }

    // Sort by position
    results.sort((a, b) => a.position - b.position);
    return results;
  }

  /**
   * Compute restriction fragments from cut sites.
   *
   * @param {number} seqLength - Total sequence length
   * @param {Array} sites - Cut sites sorted by position
   * @param {boolean} circular
   * @returns {Array<{ start, end, length, enzymes }>}
   */
  function computeFragments(seqLength, sites, circular) {
    if (sites.length === 0) return [{ start: 1, end: seqLength, length: seqLength, enzymes: [] }];

    // Unique cut positions
    const cuts = [...new Set(sites.map(s => s.cutPos))].sort((a, b) => a - b);

    const fragments = [];
    for (let i = 0; i < cuts.length; i++) {
      const start = cuts[i];
      const end = i < cuts.length - 1 ? cuts[i + 1] : (circular ? cuts[0] + seqLength : seqLength);
      let len = end - start;
      if (len <= 0 && circular) len += seqLength;
      fragments.push({ start, end: end % seqLength || seqLength, length: len, enzymes: [] });
    }

    return fragments;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — CIRCULAR MAP RENDERER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Professional circular plasmid visualization matching SnapGene quality:
  //
  // Track layout (from center outward):
  //   Track 0: Backbone circle (thin grey)
  //   Track 1: Features (colored arcs with directional arrows)
  //   Track 2: Restriction sites (tick marks with labels)
  //   Track 3: GC content plot (optional)
  //   Track 4: Scale ring with bp numbering
  //
  // Rendering details:
  //   - Anti-aliased 2D canvas with devicePixelRatio
  //   - Features rendered as arrow-shaped arcs (strand-aware)
  //   - Smart label placement with collision avoidance
  //   - Restriction sites as radial tick marks with enzyme names
  //   - Interactive: hover for tooltips, click to navigate to code
  //   - Smooth rotation (plasmid can spin via drag)
  //   - Zoom in/out maintaining center
  //
  // Coordinate system:
  //   Angle 0° = 12 o'clock (top), increases clockwise
  //   bp position → angle: θ = (pos / length) × 2π − π/2
  // ═══════════════════════════════════════════════════════════════════════════

  class PlasmidRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = window.devicePixelRatio || 1;
      this.width = opts.width || 700;
      this.height = opts.height || 700;
      this.plasmid = null;

      // Rendering parameters
      this.centerX = this.width / 2;
      this.centerY = this.height / 2;
      this.backboneRadius = Math.min(this.width, this.height) * 0.30;
      this.featureTrackWidth = 22;
      this.restrictionTickLength = 14;
      this.rotationOffset = 0;  // In radians, for user rotation
      this.zoom = 1;

      // Interaction state
      this.hoveredFeature = null;
      this.hoveredSite = null;
      this.selectedFeature = null;
      this.functionalState = null;
      this._dragStart = null;
      this._hitAreas = [];       // For click/hover detection

      // Display options
      this.showRestrictionSites = true;
      this.showGCPlot = true;
      this.showLabels = true;
      this.showBpScale = true;
      this.restrictionFilter = { minCutters: 1, maxCutters: 3 }; // Show only unique/double/triple cutters

      this._setupCanvas();
      this._bindEvents();
    }

    _setupCanvas() {
      this.canvas.width = this.width * this.dpr;
      this.canvas.height = this.height * this.dpr;
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    resize(w, h) {
      this.width = w;
      this.height = h;
      this.centerX = w / 2;
      this.centerY = h / 2;
      this.backboneRadius = Math.min(w, h) * 0.30;
      this._setupCanvas();
      this.render();
    }

    setPlasmid(plasmid) {
      this.plasmid = plasmid;
      if (plasmid && plasmid.sequence && plasmid.sequenceStatus === 'verified') {
        // Scan restriction sites
        plasmid.restrictionSites = scanRestrictionSites(
          plasmid.sequence,
          RESTRICTION_ENZYMES,
          {
            circular: plasmid.topology === 'circular',
            minCutters: this.restrictionFilter.minCutters,
            maxCutters: this.restrictionFilter.maxCutters,
          }
        );
      } else if (plasmid) {
        plasmid.restrictionSites = [];
      }
      this.render();
    }

    setFunctionalState(state) {
      this.functionalState = state || null;
      this.render();
    }

    // ── Coordinate conversions ─────────────────────────────────

    /** Convert bp position (1-based) to angle (radians). 0° = top. */
    _bpToAngle(bp) {
      if (!this.plasmid || this.plasmid.length === 0) return 0;
      return ((bp - 1) / this.plasmid.length) * Math.PI * 2 - Math.PI / 2 + this.rotationOffset;
    }

    /** Convert angle to bp position */
    _angleToBp(angle) {
      if (!this.plasmid || this.plasmid.length === 0) return 1;
      let a = angle + Math.PI / 2 - this.rotationOffset;
      while (a < 0) a += Math.PI * 2;
      while (a >= Math.PI * 2) a -= Math.PI * 2;
      return Math.round((a / (Math.PI * 2)) * this.plasmid.length) + 1;
    }

    /** Polar to cartesian */
    _polarToXY(angle, radius) {
      return {
        x: this.centerX + radius * Math.cos(angle) * this.zoom,
        y: this.centerY + radius * Math.sin(angle) * this.zoom,
      };
    }

    // ── Event handling ─────────────────────────────────────────

    _bindEvents() {
      this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
      this.canvas.addEventListener('mousedown', (e) => this._onMouseDown(e));
      this.canvas.addEventListener('mouseup', (e) => this._onMouseUp(e));
      this.canvas.addEventListener('wheel', (e) => this._onWheel(e), { passive: false });
      this.canvas.addEventListener('click', (e) => this._onClick(e));
      this.canvas.addEventListener('dblclick', (e) => this._onDblClick(e));
    }

    _getMousePos(e) {
      const rect = this.canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    _onMouseDown(e) {
      this._dragStart = { x: e.clientX, y: e.clientY, rotation: this.rotationOffset };
    }

    _onMouseUp(e) {
      this._dragStart = null;
    }

    _onMouseMove(e) {
      // Rotation via drag
      if (this._dragStart) {
        const dx = e.clientX - this._dragStart.x;
        this.rotationOffset = this._dragStart.rotation + dx * 0.005;
        this.render();
        return;
      }

      // Hover detection
      const pos = this._getMousePos(e);
      let hit = null;
      for (const area of this._hitAreas) {
        if (area.type === 'feature') {
          const dist = Math.sqrt((pos.x - this.centerX) ** 2 + (pos.y - this.centerY) ** 2);
          const angle = Math.atan2(pos.y - this.centerY, pos.x - this.centerX);
          const rMin = (area.rMin || 0) * this.zoom;
          const rMax = (area.rMax || 0) * this.zoom;
          if (dist >= rMin && dist <= rMax && _isAngleBetween(angle, area.angleStart, area.angleEnd)) {
            hit = area;
            break;
          }
        } else if (area.type === 'site') {
          const dx = pos.x - area.x;
          const dy = pos.y - area.y;
          if (dx * dx + dy * dy < 64) { // 8px radius
            hit = area;
            break;
          }
        }
      }

      if (hit && hit.type === 'feature') {
        this.hoveredFeature = hit.feature;
        this.hoveredSite = null;
        this.canvas.style.cursor = 'pointer';
      } else if (hit && hit.type === 'site') {
        this.hoveredSite = hit.site;
        this.hoveredFeature = null;
        this.canvas.style.cursor = 'pointer';
      } else {
        this.hoveredFeature = null;
        this.hoveredSite = null;
        this.canvas.style.cursor = this._dragStart ? 'grabbing' : 'default';
      }
      this.render();
      if (hit) this._showTooltip(pos.x, pos.y, hit);
      else this._hideTooltip();
    }

    _onClick(e) {
      const pos = this._getMousePos(e);

      // Check feature click → navigate to code
      for (const area of this._hitAreas) {
        if (area.type === 'feature') {
          const dist = Math.sqrt((pos.x - this.centerX) ** 2 + (pos.y - this.centerY) ** 2);
          const angle = Math.atan2(pos.y - this.centerY, pos.x - this.centerX);
          const rMin = (area.rMin || 0) * this.zoom;
          const rMax = (area.rMax || 0) * this.zoom;
          if (dist >= rMin && dist <= rMax && _isAngleBetween(angle, area.angleStart, area.angleEnd)) {
            this.selectedFeature = area.feature;
            this._navigateToCode(area.feature);
            this.render();
            return;
          }
        }
      }
      this.selectedFeature = null;
      this.render();
    }

    _onDblClick(e) {
      // Double click to zoom into a feature region
      const pos = this._getMousePos(e);
      for (const area of this._hitAreas) {
        if (area.type === 'feature') {
          const dist = Math.sqrt((pos.x - this.centerX) ** 2 + (pos.y - this.centerY) ** 2);
          const angle = Math.atan2(pos.y - this.centerY, pos.x - this.centerX);
          const rMin = (area.rMin || 0) * this.zoom;
          const rMax = (area.rMax || 0) * this.zoom;
          if (dist >= rMin && dist <= rMax && _isAngleBetween(angle, area.angleStart, area.angleEnd)) {
            // Center rotation on this feature and zoom in
            const midBp = (area.feature.start + area.feature.end) / 2;
            this.rotationOffset = -this._bpToAngle(midBp) - Math.PI / 2 + this.rotationOffset;
            this.zoom = Math.min(this.zoom * 1.5, 4);
            this.render();
            return;
          }
        }
      }
    }

    _onWheel(e) {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.93 : 1.07;
      this.zoom = Math.max(0.3, Math.min(5, this.zoom * factor));
      this.render();
    }

    /**
     * Navigate to the corresponding position in the editor.
     * Emits a custom event and tries to directly set cursor position.
     */
    _navigateToCode(feature) {
      // Dispatch event for app.js to handle
      window.dispatchEvent(new CustomEvent('plasmid-navigate-to-code', {
        detail: {
          featureName: feature.name,
          featureType: feature.type,
          start: feature.start,
          end: feature.end,
          strand: feature.strand,
          sourcePartId: feature.sourcePartId,
        }
      }));

      // Direct Monaco navigation
      try {
        const editor = _findMonacoEditor();
        if (editor) {
          const model = editor.getModel();
          if (model) {
            const source = model.getValue();
            // Search for the feature name in the source
            const searchStr = feature.name;
            const idx = source.indexOf(searchStr);
            if (idx !== -1) {
              const pos = model.getPositionAt(idx);
              editor.setPosition(pos);
              editor.revealLineInCenter(pos.lineNumber);
              editor.setSelection({
                startLineNumber: pos.lineNumber,
                startColumn: pos.column,
                endLineNumber: pos.lineNumber,
                endColumn: pos.column + searchStr.length,
              });
              editor.focus();

              if (typeof window._synbioLog === 'function') {
                window._synbioLog(`Navegado a "${feature.name}" (${feature.type}) — Línea ${pos.lineNumber}`, 'info');
              }
            } else {
              // Try searching by type + name pattern
              const patterns = [
                `${feature.type}\\s+${feature.name}`,
                `${feature.name}`,
                `"${feature.name}"`,
              ];
              for (const pat of patterns) {
                const matches = model.findMatches(pat, false, true, false, null, true);
                if (matches.length > 0) {
                  const range = matches[0].range;
                  editor.setPosition({ lineNumber: range.startLineNumber, column: range.startColumn });
                  editor.revealLineInCenter(range.startLineNumber);
                  editor.setSelection(range);
                  editor.focus();
                  if (typeof window._synbioLog === 'function') {
                    window._synbioLog(`Navegado a "${feature.name}" — Línea ${range.startLineNumber}`, 'info');
                  }
                  break;
                }
              }
            }
          }
        }
      } catch (e) { /* Monaco not available */ }
    }

    // ── MAIN RENDER ─────────────────────────────────────────────

    render() {
      const ctx = this.ctx;
      const w = this.width, h = this.height;
      this._hitAreas = [];

      // Clear
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, w, h);

      if (!this.plasmid) {
        this._drawEmptyState(ctx, w, h);
        return;
      }

      // Center info
      this._drawCenterInfo(ctx);

      // Backbone
      this._drawBackbone(ctx);

      // BP scale ring
      if (this.showBpScale) this._drawBpScale(ctx);

      // GC content plot
      if (this.showGCPlot) this._drawGCContentRing(ctx);

      // Features
      this._drawFeatures(ctx);

      // Restriction sites
      if (this.showRestrictionSites) this._drawRestrictionSites(ctx);

      // Selected feature highlight
      if (this.selectedFeature) this._drawSelectedHighlight(ctx);

      // Executed ODE/SSA trajectory playback
      if (this.functionalState) this._drawFunctionalOverlay(ctx);

      // Legend
      this._drawLegend(ctx, w, h);
    }

    _drawFunctionalOverlay(ctx) {
      const state = this.functionalState;
      const features = this.plasmid?.features || [];
      if (!state || !features.length) return;

      const promoter = features.find(feature => feature.type === 'promoter');
      const coding = features.find(feature => ['CDS', 'gene', 'reporter'].includes(feature.type));
      const reporter = features.find(feature => feature.type === 'reporter' || /gfp|rfp|yfp|cfp|mcherry|lux|report/i.test(`${feature.name} ${feature.qualifiers?.sourceType || ''}`))
        || coding;
      const terminator = features.find(feature => feature.type === 'terminator');
      const maxProtein = Math.max(1, Number(state.maxProtein || state.protein || 1));
      const maxFluorescence = Math.max(1, Number(state.maxFluorescence || state.fluorescence || 1));
      const proteinLevel = Math.max(0, Math.min(1, Number(state.protein || 0) / maxProtein));
      const fluorescenceLevel = Math.max(0, Math.min(1, Number(state.fluorescence || 0) / maxFluorescence));
      const time = Math.max(0, Number(state.t || 0));

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      if (reporter && fluorescenceLevel > 0.01) {
        const startAngle = this._bpToAngle(reporter.start);
        const endAngle = this._bpToAngle(reporter.end);
        const radius = (this.backboneRadius + this.featureTrackWidth * 2.05) * this.zoom;
        ctx.strokeStyle = `rgba(63, 185, 80, ${0.18 + fluorescenceLevel * 0.65})`;
        ctx.shadowColor = '#3fb950';
        ctx.shadowBlur = 10 + fluorescenceLevel * 28;
        ctx.lineWidth = (5 + fluorescenceLevel * 10) * this.zoom;
        ctx.beginPath();
        ctx.arc(this.centerX, this.centerY, radius, startAngle, endAngle, false);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      if (promoter && coding) {
        const destination = terminator?.end || coding.end;
        const transcriptionProgress = (time % 24) / 24;
        const transcriptionBp = promoter.start + (destination - promoter.start) * transcriptionProgress;
        const transcriptionAngle = this._bpToAngle(transcriptionBp);
        const transcriptionRadius = (this.backboneRadius + this.featureTrackWidth * 1.45) * this.zoom;
        const rnap = this._polarToXY(transcriptionAngle, transcriptionRadius / this.zoom);
        ctx.fillStyle = '#56d4dd';
        ctx.shadowColor = '#56d4dd';
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(rnap.x, rnap.y, 4.5 + Math.min(4, Number(state.mRNA || 0) * 0.08), 0, Math.PI * 2);
        ctx.fill();

        const translationProgress = (time % 9) / 9;
        const translationBp = coding.start + (coding.end - coding.start) * translationProgress;
        const translationAngle = this._bpToAngle(translationBp);
        const translationRadius = (this.backboneRadius + this.featureTrackWidth * 2.55) * this.zoom;
        const ribosome = this._polarToXY(translationAngle, translationRadius / this.zoom);
        ctx.fillStyle = '#d29922';
        ctx.shadowColor = '#d29922';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(ribosome.x, ribosome.y, 3.5 + proteinLevel * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (reporter && proteinLevel > 0.02) {
        const middleBp = (reporter.start + reporter.end) / 2;
        const reporterAngle = this._bpToAngle(middleBp);
        const anchor = this._polarToXY(reporterAngle, (this.backboneRadius + this.featureTrackWidth * 2.2));
        const particleCount = Math.max(1, Math.round(proteinLevel * 8));
        for (let index = 0; index < particleCount; index++) {
          const phase = time * 0.08 + index * ((Math.PI * 2) / particleCount);
          const orbit = 14 + (index % 3) * 6;
          ctx.fillStyle = `rgba(126, 231, 135, ${0.35 + proteinLevel * 0.55})`;
          ctx.beginPath();
          ctx.arc(anchor.x + Math.cos(phase) * orbit, anchor.y + Math.sin(phase) * orbit, 2.2 + proteinLevel * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#56d4dd';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.fillText(`${String(state.kind || 'ODE').toUpperCase()} · t=${time.toFixed(1)} min`, this.centerX, this.centerY + 58);
      ctx.fillStyle = '#7ee787';
      ctx.font = '10px "Courier New", monospace';
      ctx.fillText(`protein ${Number(state.protein || 0).toFixed(1)} nM · signal ${Number(state.fluorescence || 0).toFixed(0)}`, this.centerX, this.centerY + 73);
      ctx.restore();
    }

    _drawEmptyState(ctx, w, h) {
      ctx.fillStyle = '#484f58';
      ctx.font = '14px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Abre un archivo .bio / .gb o diseña', w / 2, h / 2 - 18);
      ctx.fillText('un circuito para ver el mapa de plásmido', w / 2, h / 2 + 4);
      ctx.fillStyle = '#6e7681';
      ctx.font = '12px "Segoe UI", sans-serif';
      ctx.fillText('Compatible con GenBank y BioScript', w / 2, h / 2 + 30);
    }

    // ── CENTER INFO ────────────────────────────────────────────

    _drawCenterInfo(ctx) {
      const p = this.plasmid;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Plasmid name
      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 16px "Segoe UI", sans-serif';
      const maxNameW = this.backboneRadius * this.zoom * 1.4;
      const name = p.name.length > 20 ? p.name.slice(0, 19) + '…' : p.name;
      ctx.fillText(name, this.centerX, this.centerY - 24);

      // Size
      ctx.fillStyle = '#8b949e';
      ctx.font = '13px "Segoe UI", sans-serif';
      ctx.fillText(`${_formatBp(p.length)}`, this.centerX, this.centerY + 0);

      // Topology
      ctx.fillStyle = '#6e7681';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText(p.topology === 'circular' ? 'circular dsDNA' : 'linear dsDNA', this.centerX, this.centerY + 18);

      // GC%
      ctx.fillStyle = '#58a6ff';
      ctx.font = '10px "Courier New", monospace';
      ctx.fillText(`GC: ${(p.gcContent * 100).toFixed(1)}%`, this.centerX, this.centerY + 36);

      ctx.restore();
    }

    // ── BACKBONE ───────────────────────────────────────────────

    _drawBackbone(ctx) {
      const r = this.backboneRadius * this.zoom;
      ctx.save();
      ctx.strokeStyle = '#30363d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.centerX, this.centerY, r, 0, Math.PI * 2);
      ctx.stroke();

      // Inner thin ring
      ctx.strokeStyle = '#21262d';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(this.centerX, this.centerY, r - 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // ── BP SCALE RING ──────────────────────────────────────────

    _drawBpScale(ctx) {
      if (!this.plasmid || this.plasmid.length === 0) return;
      const r = (this.backboneRadius + this.featureTrackWidth + 30) * this.zoom;
      const len = this.plasmid.length;

      // Determine tick interval
      let majorInterval, minorInterval;
      if (len >= 20000)       { majorInterval = 5000; minorInterval = 1000; }
      else if (len >= 10000)  { majorInterval = 2000; minorInterval = 500; }
      else if (len >= 5000)   { majorInterval = 1000; minorInterval = 200; }
      else if (len >= 2000)   { majorInterval = 500;  minorInterval = 100; }
      else if (len >= 500)    { majorInterval = 100;  minorInterval = 20; }
      else                    { majorInterval = 50;   minorInterval = 10; }

      ctx.save();

      // Minor ticks
      ctx.strokeStyle = '#21262d';
      ctx.lineWidth = 0.5;
      for (let bp = 0; bp < len; bp += minorInterval) {
        if (bp % majorInterval === 0) continue;
        const angle = this._bpToAngle(bp + 1);
        const p1 = this._polarToXY(angle, r - 3);
        const p2 = this._polarToXY(angle, r + 3);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      // Major ticks with labels
      ctx.strokeStyle = '#484f58';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#6e7681';
      ctx.font = '9px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let bp = 0; bp < len; bp += majorInterval) {
        const angle = this._bpToAngle(bp + 1);
        const p1 = this._polarToXY(angle, r - 5);
        const p2 = this._polarToXY(angle, r + 5);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Label
        const labelR = r + 14;
        const lp = this._polarToXY(angle, labelR);
        ctx.save();
        ctx.translate(lp.x, lp.y);
        // Rotate text to follow radial direction
        let textAngle = angle + Math.PI / 2;
        // Keep text readable (not upside down)
        if (angle > Math.PI / 2 - 0.01 && angle < Math.PI * 1.5 + 0.01) {
          textAngle += Math.PI;
        }
        ctx.rotate(textAngle);
        ctx.fillText(_formatBp(bp + 1), 0, 0);
        ctx.restore();
      }

      // Origin marker (position 1)
      const originAngle = this._bpToAngle(1);
      const op = this._polarToXY(originAngle, r - 8);
      ctx.fillStyle = '#f0883e';
      ctx.beginPath();
      ctx.moveTo(op.x, op.y - 4);
      ctx.lineTo(op.x + 3, op.y + 2);
      ctx.lineTo(op.x - 3, op.y + 2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // ── GC CONTENT RING ────────────────────────────────────────

    _drawGCContentRing(ctx) {
      if (!this.plasmid || this.plasmid.length === 0) return;

      const r = (this.backboneRadius - 20) * this.zoom;
      const amplitud = 12 * this.zoom;
      const seq = this.plasmid.sequence;
      const windowSize = Math.max(20, Math.floor(seq.length / 100));
      const avgGC = this.plasmid.gcContent;

      ctx.save();
      ctx.beginPath();

      for (let i = 0; i < seq.length; i += Math.max(1, Math.floor(windowSize / 3))) {
        // Sliding window GC
        let gc = 0;
        for (let j = 0; j < windowSize; j++) {
          const idx = (i + j) % seq.length;
          if (seq[idx] === 'G' || seq[idx] === 'C') gc++;
        }
        const gcFrac = gc / windowSize;
        const deviation = gcFrac - avgGC;
        const angle = this._bpToAngle(i + 1);
        const rr = r + deviation * amplitud * 10;
        const p = this._polarToXY(angle, rr);

        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }

      ctx.closePath();
      ctx.strokeStyle = '#58a6ff44';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Fill with gradient: above avg = blue, below = red
      ctx.fillStyle = 'rgba(88, 166, 255, 0.06)';
      ctx.fill();

      // Average GC reference circle
      ctx.strokeStyle = '#58a6ff22';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.arc(this.centerX, this.centerY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    }

    // ── FEATURES ───────────────────────────────────────────────

    _drawFeatures(ctx) {
      if (!this.plasmid || !this.plasmid.features) return;

      // Assign tracks to avoid overlap
      const tracks = this._assignFeatureTracks(this.plasmid.features);

      for (let i = 0; i < this.plasmid.features.length; i++) {
        const f = this.plasmid.features[i];
        const track = tracks[i];
        this._drawFeatureArc(ctx, f, track);
      }
    }

    /**
     * Assign non-overlapping track indices to features.
     * Uses a greedy interval scheduling approach.
     */
    _assignFeatureTracks(features) {
      const sorted = features.map((f, i) => ({ ...f, idx: i }))
        .sort((a, b) => a.start - b.start);

      const trackEnds = []; // trackEnds[t] = last end position in track t
      const trackAssignment = new Array(features.length).fill(0);

      for (const f of sorted) {
        let assigned = false;
        for (let t = 0; t < trackEnds.length; t++) {
          if (f.start > trackEnds[t]) {
            trackEnds[t] = f.end;
            trackAssignment[f.idx] = t;
            assigned = true;
            break;
          }
        }
        if (!assigned) {
          trackAssignment[f.idx] = trackEnds.length;
          trackEnds.push(f.end);
        }
      }

      return trackAssignment;
    }

    _drawFeatureArc(ctx, feature, trackIdx) {
      const trackOffset = (trackIdx + 1) * (this.featureTrackWidth + 4);
      const r = (this.backboneRadius + 6 + trackOffset) * this.zoom;
      const arcWidth = this.featureTrackWidth * this.zoom * 0.85;

      const startAngle = this._bpToAngle(feature.start);
      const endAngle = this._bpToAngle(feature.end);

      const color = feature.color || FEATURE_COLORS[feature.type] || '#8b949e';
      const isHovered = this.hoveredFeature === feature;
      const isSelected = this.selectedFeature === feature;

      ctx.save();

      // Glow for hovered/selected
      if (isHovered || isSelected) {
        ctx.shadowColor = color;
        ctx.shadowBlur = isSelected ? 14 : 8;
      }

      // Draw arc body
      ctx.fillStyle = color;
      ctx.globalAlpha = isHovered ? 1.0 : 0.85;
      ctx.beginPath();

      if (feature.strand === -1) {
        // Reverse strand: arrow on start side
        this._drawArcArrow(ctx, endAngle, startAngle, r, arcWidth, -1);
      } else {
        // Forward strand: arrow on end side
        this._drawArcArrow(ctx, startAngle, endAngle, r, arcWidth, 1);
      }

      ctx.fill();

      // Border
      ctx.strokeStyle = isSelected ? '#ffffff' : _darkenColor(color, 0.3);
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.stroke();

      ctx.restore();

      // Register hit area
      this._hitAreas.push({
        type: 'feature',
        feature,
        rMin: (this.backboneRadius + 6 + trackOffset - this.featureTrackWidth / 2) * this.zoom,
        rMax: (this.backboneRadius + 6 + trackOffset + this.featureTrackWidth / 2) * this.zoom,
        angleStart: startAngle,
        angleEnd: endAngle,
      });

      // Label
      if (this.showLabels) {
        this._drawFeatureLabel(ctx, feature, r, startAngle, endAngle, color);
      }
    }

    /** Draw an arc segment with an arrowhead end */
    _drawArcArrow(ctx, startAngle, endAngle, r, arcWidth, direction) {
      const hw = arcWidth / 2;
      const arrowAngleSpan = 8 / r; // Arrow head angular span proportional to radius

      // Clamp arrow so it doesn't exceed the arc
      let arcEnd = endAngle;
      let arrowStart;
      if (direction > 0) {
        arrowStart = endAngle - arrowAngleSpan;
        if (_angleDiff(startAngle, arrowStart) < 0) arrowStart = startAngle;
      } else {
        arrowStart = startAngle + arrowAngleSpan;
        if (_angleDiff(arrowStart, endAngle) < 0) arrowStart = endAngle;
        arcEnd = startAngle;
      }

      // Outer arc (body)
      ctx.arc(this.centerX, this.centerY, r + hw * 0.6, startAngle,
              direction > 0 ? arrowStart : endAngle, false);

      // Arrow point
      if (direction > 0) {
        // Forward arrow at end
        const tipPoint = this._polarToXY(endAngle, r);
        const outerArrow = this._polarToXY(arrowStart, r + hw);
        const innerArrow = this._polarToXY(arrowStart, r - hw);
        ctx.lineTo(outerArrow.x, outerArrow.y);
        ctx.lineTo(tipPoint.x, tipPoint.y);
        ctx.lineTo(innerArrow.x, innerArrow.y);
      } else {
        // Reverse arrow at start
        const tipPoint = this._polarToXY(startAngle, r);
        const outerArrow = this._polarToXY(arrowStart, r + hw);
        const innerArrow = this._polarToXY(arrowStart, r - hw);
        ctx.lineTo(tipPoint.x, tipPoint.y);
        ctx.lineTo(outerArrow.x, outerArrow.y);
      }

      // Inner arc (body, reverse direction)
      ctx.arc(this.centerX, this.centerY, r - hw * 0.6,
              direction > 0 ? arrowStart : endAngle,
              startAngle, true);

      ctx.closePath();
    }

    _drawFeatureLabel(ctx, feature, r, startAngle, endAngle, color) {
      const midAngle = (startAngle + endAngle) / 2;
      // Handle wrap-around
      let adjustedMid = midAngle;
      if (Math.abs(endAngle - startAngle) > Math.PI) {
        adjustedMid = midAngle + Math.PI;
      }

      const labelR = r + this.featureTrackWidth * this.zoom * 0.7 + 4;
      const lp = this._polarToXY(adjustedMid, labelR);

      ctx.save();
      ctx.fillStyle = color;
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textBaseline = 'middle';

      // Auto-align based on position (left/right of center)
      ctx.textAlign = lp.x > this.centerX ? 'left' : 'right';

      // Truncate long labels
      const maxLen = 16;
      const label = feature.label.length > maxLen
        ? feature.label.slice(0, maxLen - 1) + '…'
        : feature.label;

      // Draw leader line
      const leaderEnd = this._polarToXY(adjustedMid, r + this.featureTrackWidth * this.zoom * 0.45);
      ctx.strokeStyle = color + '66';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(leaderEnd.x, leaderEnd.y);
      ctx.lineTo(lp.x, lp.y);
      ctx.stroke();

      ctx.fillText(label, lp.x + (lp.x > this.centerX ? 4 : -4), lp.y);

      // Feature size annotation
      ctx.fillStyle = '#6e7681';
      ctx.font = '8px "Courier New", monospace';
      const sizeText = _formatBp(Math.abs(feature.end - feature.start) + 1);
      ctx.fillText(sizeText, lp.x + (lp.x > this.centerX ? 4 : -4), lp.y + 12);

      ctx.restore();
    }

    // ── RESTRICTION SITES ──────────────────────────────────────

    _drawRestrictionSites(ctx) {
      if (!this.plasmid || !this.plasmid.restrictionSites) return;

      const sites = this.plasmid.restrictionSites;
      const r = this.backboneRadius * this.zoom;
      const tickLen = this.restrictionTickLength * this.zoom;

      ctx.save();

      // Group by enzyme for coloring
      const enzymeColors = {};
      const enzymeColorPalette = [
        '#f85149', '#58a6ff', '#3fb950', '#d29922', '#bc8cff',
        '#f0883e', '#79c0ff', '#ff7b72', '#7ee787', '#d2a8ff',
      ];
      let colorIdx = 0;

      for (const site of sites) {
        if (!enzymeColors[site.enzyme]) {
          enzymeColors[site.enzyme] = enzymeColorPalette[colorIdx % enzymeColorPalette.length];
          colorIdx++;
        }

        const angle = this._bpToAngle(site.position);
        const p1 = this._polarToXY(angle, r - 4);
        const p2 = this._polarToXY(angle, r - 4 - tickLen);
        const color = enzymeColors[site.enzyme];

        // Tick mark
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Small dot at cut position
        const dotP = this._polarToXY(angle, r - 4 - tickLen - 3);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(dotP.x, dotP.y, 2, 0, Math.PI * 2);
        ctx.fill();

        // Enzyme label
        const labelR = r - 4 - tickLen - 10;
        const lp = this._polarToXY(angle, labelR);
        ctx.fillStyle = color;
        ctx.font = '8px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Rotate label radially
        ctx.save();
        ctx.translate(lp.x, lp.y);
        let textAngle = angle - Math.PI / 2;
        if (angle > 0 && angle < Math.PI) {
          textAngle += Math.PI;
        }
        ctx.rotate(textAngle);
        ctx.fillText(site.enzyme, 0, 0);
        ctx.restore();

        // Hit area
        this._hitAreas.push({ type: 'site', site, x: dotP.x, y: dotP.y });
      }

      ctx.restore();
    }

    // ── SELECTED HIGHLIGHT ─────────────────────────────────────

    _drawSelectedHighlight(ctx) {
      if (!this.selectedFeature) return;
      const f = this.selectedFeature;
      const startAngle = this._bpToAngle(f.start);
      const endAngle = this._bpToAngle(f.end);

      // Highlight "pie slice" from center
      ctx.save();
      ctx.fillStyle = (f.color || '#58a6ff') + '11';
      ctx.strokeStyle = (f.color || '#58a6ff') + '44';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(this.centerX, this.centerY);
      ctx.arc(this.centerX, this.centerY, (this.backboneRadius + 60) * this.zoom,
              startAngle, endAngle, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // ── LEGEND ─────────────────────────────────────────────────

    _drawLegend(ctx, w, h) {
      if (!this.plasmid || !this.plasmid.features || this.plasmid.features.length === 0) return;

      // Collect unique feature types
      const types = new Map();
      for (const f of this.plasmid.features) {
        if (!types.has(f.type)) {
          types.set(f.type, f.color || FEATURE_COLORS[f.type] || '#8b949e');
        }
      }

      const lx = 10, ly = h - 16 - types.size * 16;
      const lw = 130, lineH = 16;
      const headerH = 20;
      const totalH = headerH + types.size * lineH + 6;

      ctx.save();
      ctx.fillStyle = 'rgba(13,17,23,0.85)';
      ctx.strokeStyle = '#30363d';
      ctx.lineWidth = 1;
      _roundRect(ctx, lx, ly, lw, totalH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6edf3';
      ctx.font = 'bold 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('FEATURES', lx + 8, ly + 14);

      let i = 0;
      for (const [type, color] of types) {
        const yy = ly + headerH + i * lineH + 6;
        ctx.fillStyle = color;
        ctx.fillRect(lx + 8, yy - 4, 10, 10);
        ctx.fillStyle = '#c9d1d9';
        ctx.font = '9px "Segoe UI", sans-serif';
        ctx.fillText(FEATURE_LABELS[type] || type, lx + 24, yy + 4);
        i++;
      }

      // Restriction site count badge (top right)
      if (this.plasmid.restrictionSites && this.plasmid.restrictionSites.length > 0) {
        const uniqueEnzymes = new Set(this.plasmid.restrictionSites.map(s => s.enzyme));
        const badgeText = `${uniqueEnzymes.size} enzimas · ${this.plasmid.restrictionSites.length} sitios`;
        ctx.fillStyle = 'rgba(13,17,23,0.75)';
        ctx.strokeStyle = '#30363d';
        const bw = ctx.measureText(badgeText).width + 16;
        _roundRect(ctx, w - bw - 10, h - 28, bw, 20, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8b949e';
        ctx.font = '9px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, w - bw / 2 - 10, h - 15);
      }

      ctx.restore();
    }

    // ── TOOLTIP ────────────────────────────────────────────────

    _showTooltip(x, y, hitArea) {
      let tooltipEl = document.getElementById('pm-tooltip');
      if (!tooltipEl) {
        tooltipEl = document.createElement('div');
        tooltipEl.id = 'pm-tooltip';
        tooltipEl.className = 'pm-tooltip';
        document.body.appendChild(tooltipEl);
      }

      let html = '';
      if (hitArea.type === 'feature') {
        const f = hitArea.feature;
        html = `
          <div class="pm-tt-header" style="color:${f.color}">${f.label}</div>
          <div class="pm-tt-type">${FEATURE_LABELS[f.type] || f.type}</div>
          <div class="pm-tt-loc">${_formatBp(f.start)}..${_formatBp(f.end)} (${f.strand > 0 ? '+' : '−'} strand)</div>
          <div class="pm-tt-size">${_formatBp(Math.abs(f.end - f.start) + 1)} bp</div>
          ${f.qualifiers?.product ? `<div class="pm-tt-product">${f.qualifiers.product}</div>` : ''}
          <div class="pm-tt-hint">Click: ir al código</div>
        `;
      } else if (hitArea.type === 'site') {
        const s = hitArea.site;
        html = `
          <div class="pm-tt-header" style="color:#f85149">${s.enzyme}</div>
          <div class="pm-tt-loc">Posición: ${_formatBp(s.position)}</div>
          <div class="pm-tt-loc">Corte: ${s.overhang === 'blunt' ? 'Extremo romo' : s.overhang === '5-prime' ? "5' protruyente" : "3' protruyente"}</div>
          ${s.neb ? `<div class="pm-tt-neb">NEB: ${s.neb}</div>` : ''}
          ${s.typeIIS ? '<div class="pm-tt-type2s">Tipo IIS</div>' : ''}
        `;
      }

      tooltipEl.innerHTML = html;
      tooltipEl.style.display = 'block';

      // Position tooltip near cursor, adjusted for viewport
      const rect = this.canvas.getBoundingClientRect();
      let tx = rect.left + x + 16;
      let ty = rect.top + y - 10;
      if (tx + 200 > window.innerWidth) tx = tx - 220;
      if (ty + 120 > window.innerHeight) ty = ty - 120;
      tooltipEl.style.left = tx + 'px';
      tooltipEl.style.top = ty + 'px';
    }

    _hideTooltip() {
      const tooltipEl = document.getElementById('pm-tooltip');
      if (tooltipEl) tooltipEl.style.display = 'none';
    }

    fitView() {
      this.zoom = 1;
      this.rotationOffset = 0;
      this.render();
    }

    destroy() {
      this._hideTooltip();
    }
  }

  // ── Helper functions ─────────────────────────────────────────

  function _formatBp(bp) {
    if (bp >= 1000000) return (bp / 1000000).toFixed(1) + ' Mb';
    if (bp >= 1000) return (bp / 1000).toFixed(1) + ' kb';
    return bp + ' bp';
  }

  function _isAngleBetween(angle, start, end) {
    // Normalize angles to [0, 2π)
    const TWO_PI = Math.PI * 2;
    const norm = (a) => ((a % TWO_PI) + TWO_PI) % TWO_PI;
    const a = norm(angle), s = norm(start), e = norm(end);
    if (s <= e) return a >= s && a <= e;
    return a >= s || a <= e; // Wraps around 0
  }

  function _angleDiff(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function _darkenColor(hex, amount) {
    const c = parseInt(hex.replace('#', ''), 16);
    const r = Math.max(0, ((c >> 16) & 0xFF) * (1 - amount)) | 0;
    const g = Math.max(0, ((c >> 8) & 0xFF) * (1 - amount)) | 0;
    const b = Math.max(0, (c & 0xFF) * (1 - amount)) | 0;
    return `#${(r << 16 | g << 8 | b).toString(16).padStart(6, '0')}`;
  }

  function _roundRect(ctx, x, y, w, h, rad) {
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  /** Find the Monaco editor instance */
  function _findMonacoEditor() {
    // Try through app state
    if (window._appState && window._appState.editor) return window._appState.editor;
    // Try through DOM
    try {
      const editorEls = document.querySelectorAll('.monaco-editor');
      for (const el of editorEls) {
        const ed = el.__monacoEditor || (window.monaco && window.monaco.editor.getEditors && window.monaco.editor.getEditors()[0]);
        if (ed) return ed;
      }
    } catch (e) { /* */ }
    return null;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — LINEAR MAP VIEW (toggle alternative)
  // ═══════════════════════════════════════════════════════════════════════════

  class LinearRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = window.devicePixelRatio || 1;
      this.width = opts.width || 700;
      this.height = opts.height || 120;
      this.plasmid = null;
      this.scrollX = 0;
      this.bpPerPixel = 10;
      this._hitAreas = [];

      this._setupCanvas();
      this._bindEvents();
    }

    _setupCanvas() {
      this.canvas.width = this.width * this.dpr;
      this.canvas.height = this.height * this.dpr;
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    _bindEvents() {
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.shiftKey) {
          // Zoom
          this.bpPerPixel *= e.deltaY > 0 ? 1.15 : 0.87;
          this.bpPerPixel = Math.max(0.5, Math.min(100, this.bpPerPixel));
        } else {
          // Scroll
          this.scrollX += e.deltaY * 0.5;
          this.scrollX = Math.max(0, this.scrollX);
        }
        this.render();
      }, { passive: false });
    }

    setPlasmid(plasmid) {
      this.plasmid = plasmid;
      if (plasmid) {
        this.bpPerPixel = plasmid.length / (this.width * 0.9);
      }
      this.render();
    }

    resize(w, h) {
      this.width = w;
      this.height = h;
      this._setupCanvas();
      this.render();
    }

    render() {
      const ctx = this.ctx;
      const w = this.width, h = this.height;
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, w, h);

      if (!this.plasmid) return;

      const margin = 40;
      const lineY = h / 2;
      const visibleBp = this.width * this.bpPerPixel;

      // Backbone line
      ctx.strokeStyle = '#484f58';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(margin, lineY);
      ctx.lineTo(w - margin, lineY);
      ctx.stroke();

      // Features
      const trackH = 14;
      for (const f of this.plasmid.features) {
        const x1 = margin + (f.start - this.scrollX) / this.bpPerPixel;
        const x2 = margin + (f.end - this.scrollX) / this.bpPerPixel;
        if (x2 < 0 || x1 > w) continue;

        const color = f.color || FEATURE_COLORS[f.type] || '#8b949e';
        const yy = f.strand > 0 ? lineY - trackH - 4 : lineY + 4;

        ctx.fillStyle = color;
        ctx.globalAlpha = 0.85;

        // Arrow shape
        const aw = Math.max(6, (x2 - x1) * 0.1);
        ctx.beginPath();
        if (f.strand > 0) {
          ctx.moveTo(x1, yy);
          ctx.lineTo(x2 - aw, yy);
          ctx.lineTo(x2, yy + trackH / 2);
          ctx.lineTo(x2 - aw, yy + trackH);
          ctx.lineTo(x1, yy + trackH);
        } else {
          ctx.moveTo(x1 + aw, yy);
          ctx.lineTo(x2, yy);
          ctx.lineTo(x2, yy + trackH);
          ctx.lineTo(x1 + aw, yy + trackH);
          ctx.lineTo(x1, yy + trackH / 2);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;

        // Label
        if (x2 - x1 > 30) {
          ctx.fillStyle = '#e6edf3';
          ctx.font = '9px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(f.label.slice(0, 12), (x1 + x2) / 2, yy - 3);
        }
      }

      // Expected verification bands from an assembly-screening plan.
      if (Array.isArray(this.plasmid.expectedBands) && this.plasmid.expectedBands.length) {
        drawExpectedBands(ctx, this.plasmid.expectedBands, {
          width: Math.min(140, w * 0.28),
          height: h - 18,
          originX: w - 150,
        });
      }

      // Restriction sites
      if (this.plasmid.restrictionSites) {
        ctx.strokeStyle = '#f8514966';
        ctx.lineWidth = 1;
        for (const s of this.plasmid.restrictionSites) {
          const x = margin + (s.position - this.scrollX) / this.bpPerPixel;
          if (x < 0 || x > w) continue;
          ctx.beginPath();
          ctx.moveTo(x, lineY - 25);
          ctx.lineTo(x, lineY + 25);
          ctx.stroke();
        }
      }

      // Scale
      ctx.fillStyle = '#6e7681';
      ctx.font = '9px "Courier New", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${_formatBp(Math.round(this.scrollX + 1))} — ${_formatBp(Math.round(this.scrollX + visibleBp))} / ${_formatBp(this.plasmid.length)}`, margin, h - 6);
    }
  }

  function _numericStrength(value, fallback = 0.65) {
    const normalized = String(value ?? '').trim().toLowerCase();
    const direct = Number.parseFloat(normalized);
    if (Number.isFinite(direct)) return direct;
    if (/very.?high|strong|fuerte|alta/.test(normalized)) return 1.1;
    if (/weak|low|debil|débil|baja/.test(normalized)) return 0.32;
    if (/induc|tunable|ajustable/.test(normalized)) return 0.78;
    if (/medium|standard|balanced|media/.test(normalized)) return 0.65;
    return fallback;
  }

  function deriveFunctionalModel(plasmid = _currentPlasmid) {
    if (!plasmid) return null;
    const canvas = _getCircuitCanvasInstance();
    const isCanvasPlasmid = plasmid.functionalContext?.source === 'circuit-canvas';
    if (isCanvasPlasmid && canvas && typeof canvas._computeCircuitAnalytics === 'function' && typeof canvas._buildRuntimeSimulationModel === 'function') {
      try {
        const analytics = canvas._computeCircuitAnalytics();
        const activeHost = typeof canvas._resolveActiveHost === 'function' ? canvas._resolveActiveHost(analytics) : 'E_coli';
        const model = canvas._buildRuntimeSimulationModel(activeHost, analytics);
        if (model) return { ...model, source: 'circuit-canvas', activeHost, analytics };
      } catch (_) {}
    }

    const features = plasmid.features || [];
    const promoters = features.filter(feature => feature.type === 'promoter');
    const rbsParts = features.filter(feature => feature.type === 'RBS');
    const coding = features.filter(feature => ['CDS', 'gene', 'reporter'].includes(feature.type));
    const reporters = features.filter(feature => feature.type === 'reporter' || /gfp|rfp|yfp|cfp|mcherry|lux|report/i.test(feature.name || ''));
    const terminators = features.filter(feature => feature.type === 'terminator');
    const connections = plasmid.functionalContext?.connections || [];
    const activationCount = connections.filter(connection => connection.type === 'activation').length;
    const repressionCount = connections.filter(connection => connection.type === 'repression').length;
    const promoterStrength = promoters.length
      ? promoters.reduce((sum, feature) => sum + _numericStrength(feature.qualifiers?.strength, 0.72), 0) / promoters.length
      : 0.42;
    const rbsStrength = rbsParts.length
      ? rbsParts.reduce((sum, feature) => sum + _numericStrength(feature.qualifiers?.strength, 0.68), 0) / rbsParts.length
      : 0.5;
    const copyNumberFeature = features.find(feature => ['rep_origin', 'origin'].includes(feature.type));
    const copyNumber = Math.max(1, Math.min(80, Number(copyNumberFeature?.qualifiers?.copyNumber || copyNumberFeature?.qualifiers?.copy_number || 15)));
    const burden = Math.min(1, (coding.length * 0.08) + (copyNumber / 200));

    return {
      k_txn: Number(Math.max(0.01, Math.min(0.25, 0.02 + promoterStrength * 0.075 + activationCount * 0.012 - repressionCount * 0.01)).toFixed(4)),
      k_tln: Number(Math.max(0.03, Math.min(0.4, 0.045 + rbsStrength * 0.17 + coding.length * 0.006)).toFixed(4)),
      d_mRNA: Number(Math.max(0.006, Math.min(0.08, 0.018 + burden * 0.012)).toFixed(4)),
      d_protein: Number(Math.max(0.001, Math.min(0.06, 0.0022 + burden * 0.004)).toFixed(4)),
      k_mat: Number((reporters.length ? 0.024 : 0.006).toFixed(4)),
      molToNM: 22,
      flPerNM: reporters.length ? 9 : 1.2,
      source: 'plasmid-features',
      activeHost: plasmid.functionalContext?.activeChassisContext?.name || 'E. coli',
      analytics: {
        promoterCount: promoters.length,
        rbsCount: rbsParts.length,
        codingCount: coding.length,
        reporterCount: reporters.length,
        terminatorCount: terminators.length,
        activationCount,
        repressionCount,
      },
    };
  }

  function validateFunctionalCircuit(plasmid = _currentPlasmid) {
    const features = plasmid?.features || [];
    const hasPromoter = features.some(feature => feature.type === 'promoter');
    const hasCoding = features.some(feature => ['CDS', 'gene', 'reporter'].includes(feature.type));
    const hasTerminator = features.some(feature => feature.type === 'terminator');
    const warnings = [];
    if (!hasPromoter) warnings.push('Falta un promotor para iniciar transcripción.');
    if (!hasCoding) warnings.push('Falta una CDS o reporter que produzca una salida.');
    if (!hasTerminator) warnings.push('Falta un terminador; se simulará una terminación ideal.');
    return {
      runnable: hasPromoter && hasCoding,
      hasPromoter,
      hasCoding,
      hasTerminator,
      warnings,
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — UI PANEL INTEGRATION
  // ═══════════════════════════════════════════════════════════════════════════

  let _circularRenderer = null;
  let _linearRenderer = null;
  let _panelEl = null;
  let _currentPlasmid = null;
  let _viewMode = 'circular'; // 'circular' | 'linear'
  let _initialized = false;
  let _autoSimulationTimer = null;
  let _simulationRunToken = 0;
  const _functionalSimulation = {
    status: 'idle',
    kind: 'ode',
    model: null,
    trajectory: [],
    backend: '',
    message: '',
    error: '',
    playing: false,
    currentTime: 0,
    duration: 0,
    speed: 30,
    startedAtMs: 0,
    startedAtTime: 0,
    animationFrame: null,
    maxProtein: 1,
    maxFluorescence: 1,
  };

  function _trajectoryPointAt(time) {
    const trajectory = _functionalSimulation.trajectory;
    if (!trajectory.length) return null;
    if (time <= Number(trajectory[0].t || 0)) return trajectory[0];
    if (time >= Number(trajectory[trajectory.length - 1].t || 0)) return trajectory[trajectory.length - 1];
    let low = 0;
    let high = trajectory.length - 1;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (Number(trajectory[middle].t || 0) <= time) low = middle;
      else high = middle;
    }
    const left = trajectory[low];
    const right = trajectory[high];
    const leftTime = Number(left.t || 0);
    const rightTime = Number(right.t || leftTime + 1);
    const ratio = Math.max(0, Math.min(1, (time - leftTime) / Math.max(0.0001, rightTime - leftTime)));
    const interpolate = (key) => Number(left[key] || 0) + (Number(right[key] || 0) - Number(left[key] || 0)) * ratio;
    return {
      t: time,
      mRNA: interpolate('mRNA'),
      mRNA_nM: interpolate('mRNA_nM'),
      protein_nM: interpolate('protein_nM'),
      fluorescence: interpolate('fluorescence'),
    };
  }

  function _drawFunctionalChart(currentTime = _functionalSimulation.currentTime) {
    const canvas = _panelEl?.querySelector('#pm-live-chart');
    if (!canvas) return;
    const width = Math.max(320, canvas.clientWidth || 680);
    const height = Math.max(76, canvas.clientHeight || 92);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);
    const trajectory = _functionalSimulation.trajectory;
    if (!trajectory.length) {
      ctx.fillStyle = '#6e7681';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText('Ejecuta ODE o SSA para ver la trayectoria funcional.', 12, height / 2);
      return;
    }
    const padding = { left: 34, right: 10, top: 9, bottom: 18 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const duration = Math.max(1, _functionalSimulation.duration);
    const drawSeries = (key, maxValue, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      trajectory.forEach((point, index) => {
        const x = padding.left + (Number(point.t || 0) / duration) * plotWidth;
        const y = padding.top + plotHeight - (Number(point[key] || 0) / Math.max(1, maxValue)) * plotHeight;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, padding.top + plotHeight);
    ctx.lineTo(padding.left + plotWidth, padding.top + plotHeight);
    ctx.stroke();
    drawSeries('protein_nM', _functionalSimulation.maxProtein, '#7ee787');
    drawSeries('fluorescence', _functionalSimulation.maxFluorescence, '#56d4dd');
    const cursorX = padding.left + (currentTime / duration) * plotWidth;
    ctx.strokeStyle = '#f0f6fc';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cursorX, padding.top);
    ctx.lineTo(cursorX, padding.top + plotHeight);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#8b949e';
    ctx.font = '9px "Courier New", monospace';
    ctx.fillText('0', padding.left - 3, height - 5);
    ctx.textAlign = 'right';
    ctx.fillText(`${duration.toFixed(0)} min`, width - padding.right, height - 5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7ee787';
    ctx.fillText('protein', padding.left + 6, 11);
    ctx.fillStyle = '#56d4dd';
    ctx.fillText('signal', padding.left + 52, 11);
  }

  function _updateFunctionalUI(point = null) {
    if (!_panelEl) return;
    const statusEl = _panelEl.querySelector('#pm-sim-status');
    const noteEl = _panelEl.querySelector('#pm-sim-note');
    const liveDot = _panelEl.querySelector('#pm-live-dot');
    const pauseBtn = _panelEl.querySelector('#pm-sim-pause');
    const resetBtn = _panelEl.querySelector('#pm-sim-reset');
    const odeBtn = _panelEl.querySelector('#pm-sim-ode');
    const ssaBtn = _panelEl.querySelector('#pm-sim-ssa');
    const validation = validateFunctionalCircuit();
    const statusText = _functionalSimulation.status === 'loading'
      ? `Calculando ${_functionalSimulation.kind.toUpperCase()} con el motor de simulación…`
      : _functionalSimulation.status === 'error'
        ? _functionalSimulation.error
        : _functionalSimulation.status === 'ready'
          ? `${_functionalSimulation.playing ? 'Reproduciendo' : 'Pausada'} · ${_functionalSimulation.kind.toUpperCase()} · ${_functionalSimulation.backend}`
          : validation.runnable
            ? 'Circuito listo; se ejecutará automáticamente una trayectoria ODE.'
            : validation.warnings.join(' ');
    if (statusEl) statusEl.textContent = statusText;
    if (noteEl) {
      const model = _functionalSimulation.model;
      noteEl.textContent = model
        ? `Modelo funcional abstracto: k_txn ${model.k_txn}, k_tln ${model.k_tln}, d_mRNA ${model.d_mRNA}, d_protein ${model.d_protein}. ${_currentPlasmid?.sequenceStatus === 'verified' ? 'ADN verificado.' : 'La secuencia contiene posiciones N no verificadas; no interpretes el mapa de restricción como experimental.'} ${_functionalSimulation.message || 'Tiempo biológico simulado; requiere validación wet-lab.'}`
        : 'La animación reproduce una trayectoria ODE/SSA calculada; el reloj muestra tiempo biológico simulado, no medición wet-lab.';
    }
    if (liveDot) liveDot.className = `pm-live-dot ${_functionalSimulation.playing ? 'live' : _functionalSimulation.status}`;
    if (pauseBtn) {
      pauseBtn.disabled = !_functionalSimulation.trajectory.length;
      pauseBtn.textContent = _functionalSimulation.playing ? '⏸' : '▶';
      pauseBtn.title = _functionalSimulation.playing ? 'Pausar reproducción' : 'Continuar reproducción';
    }
    if (resetBtn) resetBtn.disabled = !_functionalSimulation.trajectory.length;
    if (odeBtn) odeBtn.classList.toggle('pm-active', _functionalSimulation.kind === 'ode' && _functionalSimulation.status !== 'idle');
    if (ssaBtn) ssaBtn.classList.toggle('pm-active', _functionalSimulation.kind === 'ssa' && _functionalSimulation.status !== 'idle');

    const current = point || _trajectoryPointAt(_functionalSimulation.currentTime) || {};
    const setText = (selector, value) => {
      const element = _panelEl.querySelector(selector);
      if (element) element.textContent = value;
    };
    setText('#pm-live-time', Number(current.t || 0).toFixed(1));
    setText('#pm-live-mrna', Number(current.mRNA ?? current.mRNA_nM ?? 0).toFixed(1));
    setText('#pm-live-protein', Number(current.protein_nM || 0).toFixed(1));
    setText('#pm-live-signal', Number(current.fluorescence || 0).toFixed(0));
    _drawFunctionalChart(Number(current.t || _functionalSimulation.currentTime || 0));
  }

  function _renderFunctionalFrame(time) {
    const point = _trajectoryPointAt(time);
    if (!point) {
      _circularRenderer?.setFunctionalState(null);
      _updateFunctionalUI();
      return;
    }
    _functionalSimulation.currentTime = Number(point.t || time || 0);
    _circularRenderer?.setFunctionalState({
      kind: _functionalSimulation.kind,
      t: _functionalSimulation.currentTime,
      mRNA: Number(point.mRNA ?? point.mRNA_nM ?? 0),
      protein: Number(point.protein_nM || 0),
      fluorescence: Number(point.fluorescence || 0),
      maxProtein: _functionalSimulation.maxProtein,
      maxFluorescence: _functionalSimulation.maxFluorescence,
    });
    _updateFunctionalUI(point);
  }

  function _functionalAnimationTick(now) {
    if (!_functionalSimulation.playing || !_functionalSimulation.trajectory.length) return;
    const elapsedSeconds = Math.max(0, (now - _functionalSimulation.startedAtMs) / 1000);
    const duration = Math.max(0.001, _functionalSimulation.duration);
    let time = _functionalSimulation.startedAtTime + elapsedSeconds * _functionalSimulation.speed;
    if (time > duration) {
      time %= duration;
      _functionalSimulation.startedAtTime = 0;
      _functionalSimulation.startedAtMs = now - (time / _functionalSimulation.speed) * 1000;
    }
    _renderFunctionalFrame(time);
    _functionalSimulation.animationFrame = requestAnimationFrame(_functionalAnimationTick);
  }

  function _pauseFunctionalPlayback() {
    _functionalSimulation.playing = false;
    if (_functionalSimulation.animationFrame !== null) {
      cancelAnimationFrame(_functionalSimulation.animationFrame);
      _functionalSimulation.animationFrame = null;
    }
    _updateFunctionalUI();
  }

  function _startFunctionalPlayback(restart = true) {
    if (!_functionalSimulation.trajectory.length) return;
    if (_functionalSimulation.animationFrame !== null) cancelAnimationFrame(_functionalSimulation.animationFrame);
    if (restart) _functionalSimulation.currentTime = 0;
    _functionalSimulation.playing = true;
    _functionalSimulation.startedAtTime = _functionalSimulation.currentTime;
    _functionalSimulation.startedAtMs = performance.now();
    _renderFunctionalFrame(_functionalSimulation.currentTime);
    _functionalSimulation.animationFrame = requestAnimationFrame(_functionalAnimationTick);
  }

  async function _runFunctionalSimulation(kind = 'ode', options = {}) {
    const validation = validateFunctionalCircuit();
    const runtime = window.SimulationRuntime;
    const token = ++_simulationRunToken;
    _pauseFunctionalPlayback();
    _functionalSimulation.kind = kind === 'ssa' ? 'ssa' : 'ode';
    _functionalSimulation.model = deriveFunctionalModel();
    _functionalSimulation.error = '';
    _functionalSimulation.message = '';
    if (!validation.runnable) {
      _functionalSimulation.status = 'error';
      _functionalSimulation.error = validation.warnings.join(' ');
      _functionalSimulation.trajectory = [];
      _circularRenderer?.setFunctionalState(null);
      _updateFunctionalUI();
      return null;
    }
    if (!runtime || (_functionalSimulation.kind === 'ssa' ? typeof runtime.runSSA !== 'function' : typeof runtime.runODE !== 'function')) {
      _functionalSimulation.status = 'error';
      _functionalSimulation.error = 'SimulationRuntime no está disponible; no se mostrará una animación inventada.';
      _updateFunctionalUI();
      return null;
    }
    _functionalSimulation.status = 'loading';
    _functionalSimulation.trajectory = [];
    _updateFunctionalUI();
    try {
      const result = _functionalSimulation.kind === 'ssa'
        ? await runtime.runSSA(_functionalSimulation.model, { tMax: 360, nReplicas: 12, maxEvents: 30000, sampleEvery: 2 })
        : await runtime.runODE(_functionalSimulation.model, { tMax: 360, dt: 0.5 });
      if (token !== _simulationRunToken) return null;
      const trajectory = Array.isArray(result?.trajectory) ? result.trajectory.filter(point => Number.isFinite(Number(point?.t))) : [];
      if (!trajectory.length) throw new Error('El motor no devolvió una trayectoria reproducible.');
      _functionalSimulation.status = 'ready';
      _functionalSimulation.trajectory = trajectory;
      _functionalSimulation.backend = result.backend || 'simulation-runtime';
      _functionalSimulation.message = result.message || '';
      _functionalSimulation.duration = Number(trajectory[trajectory.length - 1].t || 0);
      _functionalSimulation.maxProtein = Math.max(1, ...trajectory.map(point => Number(point.protein_nM || 0)));
      _functionalSimulation.maxFluorescence = Math.max(1, ...trajectory.map(point => Number(point.fluorescence || 0)));
      _functionalSimulation.currentTime = 0;
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Mapa plasmídico: ${_functionalSimulation.kind.toUpperCase()} ejecutada en ${_functionalSimulation.backend}; trayectoria viva lista.`, 'success');
      }
      if (options.autoplay !== false && isVisible()) _startFunctionalPlayback(true);
      else {
        _renderFunctionalFrame(0);
        _updateFunctionalUI();
      }
      return result;
    } catch (error) {
      if (token !== _simulationRunToken) return null;
      _functionalSimulation.status = 'error';
      _functionalSimulation.error = error?.message || 'Error ejecutando la simulación funcional.';
      _functionalSimulation.trajectory = [];
      _circularRenderer?.setFunctionalState(null);
      _updateFunctionalUI();
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Mapa plasmídico: ${_functionalSimulation.error}`, 'error');
      }
      return null;
    }
  }

  function _scheduleFunctionalSimulation() {
    if (_autoSimulationTimer) clearTimeout(_autoSimulationTimer);
    if (!isVisible()) return;
    const validation = validateFunctionalCircuit();
    if (!validation.runnable) {
      _functionalSimulation.status = 'idle';
      _functionalSimulation.trajectory = [];
      _pauseFunctionalPlayback();
      _circularRenderer?.setFunctionalState(null);
      _updateFunctionalUI();
      return;
    }
    _autoSimulationTimer = setTimeout(() => {
      _autoSimulationTimer = null;
      void _runFunctionalSimulation('ode', { autoplay: true });
    }, 350);
  }

  function _applyPlasmid(plasmid, options = {}) {
    if (!plasmid) return false;
    _currentPlasmid = plasmid;
    _circularRenderer?.setPlasmid(plasmid);
    _linearRenderer?.setPlasmid(plasmid);
    _updateStats();
    if (options.simulate !== false) _scheduleFunctionalSimulation();
    return true;
  }

  function initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panelEl = document.createElement('div');
    _panelEl.id = 'plasmid-map-panel';
    _panelEl.className = 'plasmid-map-panel';
    _panelEl.innerHTML = `
      <div class="pm-header">
        <span class="pm-title">⊙ Mapa de Plásmido</span>
        <div class="pm-toolbar">
          <button class="pm-btn pm-active" id="pm-view-circular" title="Vista circular">◉ Circular</button>
          <button class="pm-btn" id="pm-view-linear" title="Vista lineal">☰ Lineal</button>
          <span class="pm-sep">│</span>
          <button class="pm-btn" id="pm-restriction-toggle" title="Mostrar/ocultar sitios de restricción">✂ Restricción</button>
          <button class="pm-btn" id="pm-gc-toggle" title="Mostrar/ocultar contenido GC">GC%</button>
          <span class="pm-sep">│</span>
          <button class="pm-btn pm-sim-btn" id="pm-sim-ode" title="Ejecutar y reproducir modelo ODE del circuito">▶ ODE viva</button>
          <button class="pm-btn pm-sim-btn" id="pm-sim-ssa" title="Ejecutar simulación estocástica SSA">⚄ SSA</button>
          <button class="pm-btn" id="pm-sim-pause" title="Pausar o continuar la reproducción" disabled>⏸</button>
          <button class="pm-btn" id="pm-sim-reset" title="Volver al inicio de la trayectoria" disabled>↺</button>
          <select class="pm-speed" id="pm-sim-speed" title="Minutos simulados por segundo real">
            <option value="10">10×</option>
            <option value="30" selected>30×</option>
            <option value="60">60×</option>
            <option value="120">120×</option>
          </select>
          <span class="pm-sep">│</span>
          <button class="pm-btn" id="pm-fit" title="Ajustar vista">⊞ Fit</button>
          <button class="pm-btn" id="pm-export" title="Exportar PNG">⬇ PNG</button>
          <button class="pm-btn" id="pm-import-gb" title="Importar GenBank">📂 GenBank</button>
          <button class="pm-btn pm-close" id="pm-close" title="Cerrar">✕</button>
        </div>
      </div>
      <div class="pm-canvas-wrap" id="pm-canvas-wrap">
        <canvas id="pm-circular-canvas"></canvas>
        <canvas id="pm-linear-canvas" style="display:none"></canvas>
      </div>
      <div class="pm-functional" id="pm-functional">
        <div class="pm-functional-head">
          <div>
            <strong>Función del circuito en tiempo real</strong>
            <span id="pm-sim-status">Preparando modelo desde las partes del plásmido…</span>
          </div>
          <div class="pm-live-dot" id="pm-live-dot"></div>
        </div>
        <div class="pm-functional-body">
          <canvas id="pm-live-chart"></canvas>
          <div class="pm-live-metrics">
            <div><span id="pm-live-time">0.0</span><small>min simulados</small></div>
            <div><span id="pm-live-mrna">0.0</span><small>mRNA</small></div>
            <div><span id="pm-live-protein">0.0</span><small>proteína nM</small></div>
            <div><span id="pm-live-signal">0</span><small>señal</small></div>
          </div>
        </div>
        <div class="pm-functional-note" id="pm-sim-note">La animación reproduce una trayectoria ODE/SSA calculada; el reloj muestra tiempo biológico simulado, no medición wet-lab.</div>
      </div>
      <div class="pm-restriction-summary" id="pm-restriction-summary"></div>
      <div class="pm-stats" id="pm-stats"></div>
    `;

    // Append to main area
    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.querySelector('#circuit-canvas-container')?.parentElement ||
                     document.body;
    mainArea.appendChild(_panelEl);

    // Setup renderers
    const wrap = _panelEl.querySelector('#pm-canvas-wrap');
    const cw = wrap.clientWidth || 700;
    const ch = wrap.clientHeight || 500;

    const circCanvas = _panelEl.querySelector('#pm-circular-canvas');
    const linCanvas = _panelEl.querySelector('#pm-linear-canvas');

    _circularRenderer = new PlasmidRenderer(circCanvas, { width: cw, height: ch });
    _linearRenderer = new LinearRenderer(linCanvas, { width: cw, height: 120 });

    // Toolbar events
    _panelEl.querySelector('#pm-view-circular').addEventListener('click', () => _setView('circular'));
    _panelEl.querySelector('#pm-view-linear').addEventListener('click', () => _setView('linear'));
    _panelEl.querySelector('#pm-restriction-toggle').addEventListener('click', () => {
      _circularRenderer.showRestrictionSites = !_circularRenderer.showRestrictionSites;
      _circularRenderer.render();
    });
    _panelEl.querySelector('#pm-gc-toggle').addEventListener('click', () => {
      _circularRenderer.showGCPlot = !_circularRenderer.showGCPlot;
      _circularRenderer.render();
    });
    _panelEl.querySelector('#pm-sim-ode').addEventListener('click', () => {
      void _runFunctionalSimulation('ode', { autoplay: true, manual: true });
    });
    _panelEl.querySelector('#pm-sim-ssa').addEventListener('click', () => {
      void _runFunctionalSimulation('ssa', { autoplay: true, manual: true });
    });
    _panelEl.querySelector('#pm-sim-pause').addEventListener('click', () => {
      if (_functionalSimulation.playing) _pauseFunctionalPlayback();
      else _startFunctionalPlayback(false);
    });
    _panelEl.querySelector('#pm-sim-reset').addEventListener('click', () => {
      _functionalSimulation.currentTime = 0;
      _functionalSimulation.startedAtTime = 0;
      _functionalSimulation.startedAtMs = performance.now();
      _renderFunctionalFrame(0);
      if (!_functionalSimulation.playing) _startFunctionalPlayback(false);
    });
    _panelEl.querySelector('#pm-sim-speed').addEventListener('change', (event) => {
      _functionalSimulation.speed = Math.max(1, Number(event.target.value) || 30);
      _functionalSimulation.startedAtTime = _functionalSimulation.currentTime;
      _functionalSimulation.startedAtMs = performance.now();
      _updateFunctionalUI();
    });
    _panelEl.querySelector('#pm-fit').addEventListener('click', () => {
      if (_circularRenderer) _circularRenderer.fitView();
    });
    _panelEl.querySelector('#pm-export').addEventListener('click', () => _exportPNG());
    _panelEl.querySelector('#pm-import-gb').addEventListener('click', () => _importGenBank());
    _panelEl.querySelector('#pm-close').addEventListener('click', () => hidePanel());

    // Listen for circuit changes
    window.addEventListener('circuit-canvas-change', (e) => {
      if (e.detail && isVisible()) {
        _buildFromCircuit();
      }
    });

    // Listen for editor content changes (model change)
    window.addEventListener('editor-content-change', (e) => {
      if (e.detail && isVisible()) {
        _buildFromEditor(e.detail.content);
      }
    });

    // ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        const nw = wrap.clientWidth || 700;
        const nh = wrap.clientHeight || 500;
        if (nw > 0 && nh > 0) {
          _circularRenderer.resize(nw, nh);
          _linearRenderer.resize(nw, 120);
        }
      });
      ro.observe(wrap);
    }

    // Initial build: editor first, then the active visual circuit takes priority.
    _buildFromEditorCurrent();
    _buildFromCircuit();
    _updateFunctionalUI();

    if (typeof window._synbioLog === 'function') {
      window._synbioLog('Plasmid Map Engine cargado ✓', 'info');
    }
  }

  function _setView(mode) {
    _viewMode = mode;
    const circ = _panelEl.querySelector('#pm-circular-canvas');
    const lin = _panelEl.querySelector('#pm-linear-canvas');
    const btnCirc = _panelEl.querySelector('#pm-view-circular');
    const btnLin = _panelEl.querySelector('#pm-view-linear');

    if (mode === 'circular') {
      circ.style.display = '';
      lin.style.display = 'none';
      btnCirc.classList.add('pm-active');
      btnLin.classList.remove('pm-active');
      if (_currentPlasmid) _circularRenderer.setPlasmid(_currentPlasmid);
    } else {
      circ.style.display = 'none';
      lin.style.display = '';
      btnLin.classList.add('pm-active');
      btnCirc.classList.remove('pm-active');
      if (_currentPlasmid) _linearRenderer.setPlasmid(_currentPlasmid);
    }
  }

  function _buildFromCircuit() {
    try {
      const parts = _getCircuitParts();
      if (parts.length > 0) {
        const plasmid = _createPlasmidFromCircuit(parts, _getCircuitConnections());
        if (plasmid) _applyPlasmid(plasmid);
      }
    } catch (error) {
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`No se pudo sincronizar el mapa con Circuit Canvas: ${error?.message || error}`, 'error');
      }
    }
  }

  function _buildFromEditorCurrent() {
    const editor = _findMonacoEditor();
    if (editor) {
      const model = editor.getModel();
      if (model) {
        const source = model.getValue();
        if (source && source.trim()) {
          _buildFromEditor(source);
        }
      }
    }
  }

  function _buildFromEditor(source) {
    if (!source) return;

    // Try GenBank format first
    if (source.match(/^LOCUS\s/im)) {
      const plasmid = parseGenBank(source);
      if (plasmid) {
        _applyPlasmid(plasmid);
        return;
      }
    }

    // Try BioScript
    const plasmid = parseBioScript(source);
    if (plasmid && (plasmid.features.length > 0 || plasmid.length > 0)) {
      _applyPlasmid(plasmid);
    }
  }

  function _updateStats() {
    const el = _panelEl?.querySelector('#pm-stats');
    if (!el || !_currentPlasmid) { if (el) el.textContent = ''; return; }

    const p = _currentPlasmid;
    const uniqueEnzymes = p.restrictionSites
      ? new Set(p.restrictionSites.map(s => s.enzyme)).size : 0;

    el.innerHTML = `
      <span class="pm-stat">${p.name}</span>
      <span class="pm-stat">Tamaño: <b>${_formatBp(p.length)}</b></span>
      <span class="pm-stat">Features: <b>${p.features.length}</b></span>
      <span class="pm-stat">GC: <b>${p.gcContent == null ? 'no verificable' : `${(p.gcContent * 100).toFixed(1)}%`}</b></span>
      <span class="pm-stat">Secuencia: <b>${p.sequenceStatus === 'verified' ? 'verificada' : 'incompleta (N)'}</b></span>
      <span class="pm-stat">Enzimas únicas: <b>${uniqueEnzymes}</b></span>
      <span class="pm-stat">Sitios: <b>${p.restrictionSites ? p.restrictionSites.length : 0}</b></span>
    `;

    // Restriction summary panel
    _updateRestrictionSummary();
  }

  function _updateRestrictionSummary() {
    const el = _panelEl?.querySelector('#pm-restriction-summary');
    if (!el || !_currentPlasmid || !_currentPlasmid.restrictionSites) {
      if (el) el.innerHTML = '';
      return;
    }
    if (_currentPlasmid.sequenceStatus !== 'verified') {
      el.innerHTML = '<span class="pm-rs-empty">⚠ Secuencia incompleta: el análisis de restricción queda deshabilitado hasta sustituir las posiciones N.</span>';
      return;
    }

    // Group by enzyme
    const groups = {};
    for (const s of _currentPlasmid.restrictionSites) {
      if (!groups[s.enzyme]) groups[s.enzyme] = [];
      groups[s.enzyme].push(s);
    }

    const entries = Object.entries(groups).sort((a, b) => a[1].length - b[1].length);
    if (entries.length === 0) {
      el.innerHTML = '<span class="pm-rs-empty">No se encontraron sitios de restricción</span>';
      return;
    }

    let html = '<div class="pm-rs-grid">';
    for (const [enzyme, sites] of entries) {
      const cutLabel = sites.length === 1 ? 'corte único' : `${sites.length} cortes`;
      const positions = sites.map(s => _formatBp(s.position)).join(', ');
      const overhang = sites[0].overhang === 'blunt' ? 'Romo' :
                       sites[0].overhang === '5-prime' ? "5'" : "3'";
      html += `<div class="pm-rs-entry">
        <span class="pm-rs-name">${enzyme}</span>
        <span class="pm-rs-count">${cutLabel}</span>
        <span class="pm-rs-positions">${positions}</span>
        <span class="pm-rs-overhang">${overhang}</span>
      </div>`;
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function _exportPNG() {
    const canvas = _viewMode === 'circular'
      ? _panelEl?.querySelector('#pm-circular-canvas')
      : _panelEl?.querySelector('#pm-linear-canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${_currentPlasmid?.name || 'plasmid'}-map.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    if (typeof window._synbioLog === 'function') {
      window._synbioLog('Mapa de plásmido exportado como PNG ✓', 'success');
    }
  }

  async function _importGenBank() {
    try {
      let text = null;

      if (window.synbio?.showOpenDialog && window.synbio?.readFile) {
        const result = await window.synbio.showOpenDialog({
          title: 'Importar GenBank',
          filters: [
            { name: 'GenBank', extensions: ['gb', 'gbk', 'genbank'] },
            { name: 'All Files', extensions: ['*'] },
          ],
          properties: ['openFile'],
        });
        if (!result?.canceled && result.filePaths?.[0]) {
          const fileResult = await window.synbio.readFile(result.filePaths[0]);
          if (fileResult?.success === false) {
            throw new Error(fileResult.error || 'No se pudo leer el archivo');
          }
          text = fileResult?.content ?? (typeof fileResult === 'string' ? fileResult : null);
        }
      } else if (window.SynBioBrowserImport?.requestFiles) {
        const files = await window.SynBioBrowserImport.requestFiles('plasmidGenBankInput', {
          accept: '.gb,.gbk,.genbank,.txt',
          multiple: false,
        });
        if (files?.[0]) {
          text = await files[0].text();
        }
      } else {
        text = prompt('Pega el contenido GenBank:');
      }

      if (!text) return;
      const plasmid = parseGenBank(text);
      if (plasmid) {
        _applyPlasmid(plasmid);
        if (typeof window._synbioLog === 'function') {
          window._synbioLog(`GenBank importado: ${plasmid.name} (${_formatBp(plasmid.length)})`, 'success');
        }
      } else if (typeof window._synbioLog === 'function') {
        window._synbioLog('No se pudo parsear el GenBank', 'error');
      }
    } catch (e) {
      if (typeof window._synbioLog === 'function') {
        window._synbioLog(`Error importando GenBank: ${e.message}`, 'error');
      }
    }
  }

  function focusFeatureByName(featureName) {
    if (!featureName) return null;
    showPanel();

    if (!_currentPlasmid) {
      _buildFromEditorCurrent();
      _buildFromCircuit();
    }
    if (!_currentPlasmid || !_currentPlasmid.features) return null;

    const normalized = String(featureName).trim().toLowerCase();
    const feature = _currentPlasmid.features.find(item => String(item.name || '').toLowerCase() === normalized)
      || _currentPlasmid.features.find(item => String(item.name || '').toLowerCase().includes(normalized));
    if (!feature) return null;

    if (_circularRenderer) {
      _circularRenderer.selectedFeature = feature;
      _circularRenderer.render();
    }
    if (_linearRenderer) {
      _linearRenderer.selectedFeature = feature;
      _linearRenderer.render();
    }
    _setView('circular');
    return feature;
  }

  function showPanel() {
    if (!_initialized) initPanel();
    if (_panelEl) _panelEl.style.display = 'flex';
    // Refresh: the active visual circuit is the authoritative source when present.
    _buildFromEditorCurrent();
    _buildFromCircuit();
    if (_functionalSimulation.trajectory.length) _startFunctionalPlayback(false);
    else _scheduleFunctionalSimulation();
  }

  function hidePanel() {
    _pauseFunctionalPlayback();
    if (_panelEl) _panelEl.style.display = 'none';
  }

  function loadPlasmid(plasmid, options = {}) {
    if (!_initialized) initPanel();
    if (options.show !== false && _panelEl) _panelEl.style.display = 'flex';
    const applied = _applyPlasmid(plasmid, { simulate: options.simulate !== false });
    if (applied && options.show !== false && _functionalSimulation.trajectory.length) {
      _startFunctionalPlayback(false);
    }
    return applied;
  }

  function isVisible() {
    if (!_panelEl) return false;
    if (_panelEl.style.display) return _panelEl.style.display !== 'none';
    return typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(_panelEl).display !== 'none'
      : false;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ Plasmid Map Engine — 10.4 ═══════ */

.plasmid-map-panel {
  display: none;
  flex-direction: column;
  background: #0d1117;
  border: 1px solid #30363d;
  border-radius: 8px;
  margin: 8px;
  overflow: hidden;
  min-height: 400px;
  max-height: 700px;
  position: relative;
}

.pm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: #161b22;
  border-bottom: 1px solid #21262d;
  user-select: none;
}

.pm-title {
  color: #e6edf3;
  font-weight: 600;
  font-size: 13px;
  font-family: "Segoe UI", sans-serif;
}

.pm-toolbar {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

.pm-sep {
  color: #30363d;
  font-size: 12px;
  margin: 0 2px;
}

.pm-btn {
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

.pm-btn:hover {
  background: #30363d;
  border-color: #484f58;
  color: #e6edf3;
}

.pm-btn:active {
  background: #484f58;
}

.pm-btn.pm-active {
  background: #1f6feb33;
  border-color: #58a6ff;
  color: #58a6ff;
}

.pm-btn:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.pm-sim-btn.pm-active {
  background: rgba(63, 185, 80, 0.13);
  border-color: #3fb950;
  color: #7ee787;
}

.pm-speed {
  background: #0d1117;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  padding: 3px 5px;
  font-size: 10px;
  font-family: "Segoe UI", sans-serif;
}

.pm-close {
  background: transparent;
  border: none;
  color: #8b949e;
  font-size: 14px;
  padding: 3px 6px;
}

.pm-close:hover {
  color: #f85149;
}

.pm-canvas-wrap {
  flex: 1;
  min-height: 300px;
  position: relative;
  background: #0d1117;
}

.pm-canvas-wrap canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.pm-functional {
  border-top: 1px solid #21262d;
  border-bottom: 1px solid #21262d;
  background: linear-gradient(180deg, rgba(22, 27, 34, 0.98), rgba(13, 17, 23, 0.98));
  padding: 8px 12px 7px;
}

.pm-functional-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: #e6edf3;
  font-size: 11px;
  margin-bottom: 7px;
}

.pm-functional-head > div:first-child {
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.pm-functional-head span {
  color: #8b949e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pm-live-dot {
  flex: 0 0 auto;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #484f58;
}

.pm-live-dot.loading {
  background: #d29922;
  animation: pm-live-pulse 0.8s ease-in-out infinite;
}

.pm-live-dot.live {
  background: #3fb950;
  box-shadow: 0 0 0 4px rgba(63, 185, 80, 0.12), 0 0 14px rgba(63, 185, 80, 0.75);
  animation: pm-live-pulse 1.4s ease-in-out infinite;
}

.pm-live-dot.error {
  background: #f85149;
}

@keyframes pm-live-pulse {
  0%, 100% { transform: scale(0.85); opacity: 0.65; }
  50% { transform: scale(1.1); opacity: 1; }
}

.pm-functional-body {
  display: grid;
  grid-template-columns: minmax(260px, 1fr) minmax(300px, 0.72fr);
  gap: 12px;
  align-items: stretch;
}

#pm-live-chart {
  display: block;
  width: 100%;
  height: 92px;
  border: 1px solid #21262d;
  border-radius: 6px;
}

.pm-live-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(58px, 1fr));
  gap: 6px;
}

.pm-live-metrics > div {
  min-width: 0;
  border: 1px solid #30363d;
  border-radius: 6px;
  background: rgba(13, 17, 23, 0.72);
  padding: 8px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.pm-live-metrics span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #7ee787;
  font: 700 14px "Courier New", monospace;
}

.pm-live-metrics small {
  margin-top: 3px;
  color: #6e7681;
  font-size: 9px;
}

.pm-functional-note {
  margin-top: 6px;
  color: #6e7681;
  font-size: 9px;
  line-height: 1.4;
}

@media (max-width: 980px) {
  .pm-functional-body {
    grid-template-columns: 1fr;
  }
}

.pm-restriction-summary {
  max-height: 100px;
  overflow-y: auto;
  border-top: 1px solid #21262d;
  background: #161b22;
  padding: 2px 0;
}

.pm-rs-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1px;
  font-size: 10px;
  font-family: "Courier New", monospace;
}

.pm-rs-entry {
  display: flex;
  gap: 8px;
  padding: 2px 12px;
  color: #c9d1d9;
  align-items: center;
}

.pm-rs-entry:hover {
  background: #21262d;
}

.pm-rs-name {
  color: #f85149;
  font-weight: bold;
  min-width: 60px;
}

.pm-rs-count {
  color: #8b949e;
  min-width: 70px;
}

.pm-rs-positions {
  color: #6e7681;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pm-rs-overhang {
  color: #58a6ff;
  min-width: 30px;
  text-align: right;
}

.pm-rs-empty {
  color: #484f58;
  padding: 4px 12px;
  font-size: 10px;
}

.pm-stats {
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

.pm-stat b {
  color: #c9d1d9;
}

/* Tooltip */
.pm-tooltip {
  position: fixed;
  display: none;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 6px;
  padding: 8px 12px;
  max-width: 240px;
  z-index: 10000;
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
  font-family: "Segoe UI", sans-serif;
  font-size: 11px;
  color: #c9d1d9;
  pointer-events: none;
}

.pm-tt-header {
  font-weight: bold;
  font-size: 13px;
  margin-bottom: 2px;
}

.pm-tt-type {
  color: #8b949e;
  font-size: 10px;
  margin-bottom: 4px;
}

.pm-tt-loc {
  color: #6e7681;
  font-family: "Courier New", monospace;
  font-size: 10px;
}

.pm-tt-size {
  color: #58a6ff;
  font-family: "Courier New", monospace;
  font-size: 10px;
}

.pm-tt-product {
  color: #3fb950;
  font-style: italic;
  font-size: 10px;
  margin-top: 2px;
}

.pm-tt-neb {
  color: #bc8cff;
  font-size: 10px;
}

.pm-tt-type2s {
  color: #d29922;
  font-size: 9px;
  font-weight: bold;
}

.pm-tt-hint {
  color: #484f58;
  font-size: 9px;
  margin-top: 4px;
  border-top: 1px solid #21262d;
  padding-top: 3px;
}
`;

  function layoutExpectedBands(bands, opts = {}) {
    const list = Array.isArray(bands) ? bands : [];
    const width = opts.width || 160;
    const height = opts.height || 140;
    const top = 12;
    const bottom = Math.max(top + 8, height - 16);
    const lengths = list.flatMap((band) => band.lengths || []);
    const maxLen = Math.max(1, ...lengths);
    return list.map((band, lane) => ({
      id: band.id,
      enzymes: band.enzymes || [],
      x: 28 + lane * 22,
      bands: (band.lengths || []).map((length) => ({
        length,
        x: (opts.originX || 0) + 28 + lane * 22,
        y: top + (1 - length / maxLen) * (bottom - top),
        w: 16,
        h: 3,
      })),
    }));
  }

  function drawExpectedBands(ctx, bands, opts = {}) {
    const layout = layoutExpectedBands(bands, opts);
    if (!ctx || typeof ctx.fillRect !== 'function') return layout;
    if (typeof ctx.save === 'function') ctx.save();
    const originX = opts.originX || 0;
    const originY = opts.originY || 0;
    if (!opts.originX) {
      ctx.fillStyle = '#161b22';
      ctx.fillRect(0, 0, opts.width || 160, opts.height || 140);
    }
    layout.forEach((lane) => {
      lane.bands.forEach((band) => {
        ctx.fillStyle = '#58a6ff';
        ctx.fillRect(originX ? band.x : band.x, originY + band.y, band.w, band.h);
      });
    });
    if (typeof ctx.restore === 'function') ctx.restore();
    return layout;
  }

  function applyScreeningAnnotations(plasmid, annotations) {
    const notes = annotations || {};
    const features = (notes.features || []).map((feature) => ({
      type: feature.type || 'primer_bind',
      name: feature.label || 'expected',
      label: feature.label || 'expected',
      start: feature.start,
      end: feature.end,
      strand: feature.strand || 1,
      color: feature.color || FEATURE_COLORS[feature.type] || '#3fb950',
      size: feature.size || null,
    }));
    plasmid.features = [...(plasmid.features || []), ...features];
    plasmid.expectedBands = notes.bands || [];
    return plasmid;
  }

  (function injectCSS() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('plasmid-map-css')) return;
    const style = document.createElement('style');
    style.id = 'plasmid-map-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  return {
    // Panel control
    init: initPanel,
    show: showPanel,
    hide: hidePanel,
    isVisible,
    toggle: () => isVisible() ? hidePanel() : showPanel(),

    // Data model
    createPlasmid,
    parseBioScript,
    parseGenBank,
    createFromCircuit: _createPlasmidFromCircuit,

    // Restriction analysis
    scanRestrictionSites,
    computeFragments,
    RESTRICTION_ENZYMES,
    layoutExpectedBands,
    drawExpectedBands,
    applyScreeningAnnotations,

    // Renderers
    getCircularRenderer: () => _circularRenderer,
    getLinearRenderer: () => _linearRenderer,
    getPlasmid: () => _currentPlasmid,
    loadPlasmid,
    focusFeatureByName,
    deriveFunctionalModel,
    validateFunctionalCircuit,
    runFunctionalSimulation: (kind = 'ode', options = {}) => _runFunctionalSimulation(kind, options),
    pauseFunctionalSimulation: _pauseFunctionalPlayback,
    getFunctionalSimulationState: () => ({
      status: _functionalSimulation.status,
      kind: _functionalSimulation.kind,
      model: _functionalSimulation.model,
      backend: _functionalSimulation.backend,
      message: _functionalSimulation.message,
      error: _functionalSimulation.error,
      playing: _functionalSimulation.playing,
      currentTime: _functionalSimulation.currentTime,
      duration: _functionalSimulation.duration,
      trajectoryLength: _functionalSimulation.trajectory.length,
    }),

    // Utilities
    FEATURE_COLORS,
  };
})();
if (typeof module === 'object' && module.exports) module.exports = plasmidMapRoot.PlasmidMap;
