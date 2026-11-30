/* ══════════════════════════════════════════════════════════════════════════════
 *  BioMinimap Engine — Genetic Minimap with Restriction Map & Annotated Features
 *  SynBio Studio · Professional-grade biological sequence minimap
 *
 *  Renders a custom canvas-based minimap that replaces the Monaco text minimap
 *  with an annotated view showing:
 *    — Color-coded biological features (promoters, RBS, CDS, terminators, etc.)
 *    — Restriction enzyme cut sites with fragment sizes
 *    — ORF tracks with reading frames
 *    — GC% heat-strip
 *    — Scroll-synchronized viewport indicator
 *    — Click-to-navigate, hover tooltips
 *    — Circular plasmid map toggle
 *
 *  Uses REBASE-sourced enzyme data (40 common Type II) and SBOL Visual 3.0 colors.
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ──────────────────────────────────────────────────────────────────────────
     §1 — RESTRICTION ENZYME DATABASE (REBASE — Roberts et al. 2023)
     40 common Type II restriction endonucleases
     cut = cut offset from 5' end of sense strand
  ────────────────────────────────────────────────────────────────────────── */
  const ENZYMES = {
    EcoRI:   { site: 'GAATTC',   cut: 1, oh: "5'", color: '#ff6b6b' },
    BamHI:   { site: 'GGATCC',   cut: 1, oh: "5'", color: '#ffa94d' },
    HindIII: { site: 'AAGCTT',   cut: 1, oh: "5'", color: '#ffd43b' },
    NotI:    { site: 'GCGGCCGC', cut: 2, oh: "5'", color: '#69db7c' },
    XbaI:    { site: 'TCTAGA',   cut: 1, oh: "5'", color: '#74c0fc' },
    SpeI:    { site: 'ACTAGT',   cut: 1, oh: "5'", color: '#b197fc' },
    PstI:    { site: 'CTGCAG',   cut: 5, oh: "3'", color: '#f783ac' },
    SalI:    { site: 'GTCGAC',   cut: 1, oh: "5'", color: '#66d9e8' },
    NcoI:    { site: 'CCATGG',   cut: 1, oh: "5'", color: '#ffc078' },
    NdeI:    { site: 'CATATG',   cut: 2, oh: "5'", color: '#a9e34b' },
    BsaI:    { site: 'GGTCTC',   cut: 7, oh: "5'", color: '#ff8787' },
    BbsI:    { site: 'GAAGAC',   cut: 8, oh: "5'", color: '#da77f2' },
    BsmBI:   { site: 'CGTCTC',   cut: 7, oh: "5'", color: '#e599f7' },
    SapI:    { site: 'GCTCTTC',  cut: 8, oh: "3'", color: '#63e6be' },
    ApaI:    { site: 'GGGCCC',   cut: 5, oh: "3'", color: '#20c997' },
    KpnI:    { site: 'GGTACC',   cut: 5, oh: "3'", color: '#38d9a9' },
    SacI:    { site: 'GAGCTC',   cut: 5, oh: "3'", color: '#91a7ff' },
    SphI:    { site: 'GCATGC',   cut: 5, oh: "3'", color: '#748ffc' },
    ClaI:    { site: 'ATCGAT',   cut: 2, oh: "5'", color: '#e64980' },
    EcoRV:   { site: 'GATATC',   cut: 3, oh: 'blunt', color: '#868e96' },
    SmaI:    { site: 'CCCGGG',   cut: 3, oh: 'blunt', color: '#adb5bd' },
    XhoI:    { site: 'CTCGAG',   cut: 1, oh: "5'", color: '#f06595' },
    NheI:    { site: 'GCTAGC',   cut: 1, oh: "5'", color: '#4dabf7' },
    BglII:   { site: 'AGATCT',   cut: 1, oh: "5'", color: '#9775fa' },
    MluI:    { site: 'ACGCGT',   cut: 1, oh: "5'", color: '#5c7cfa' },
    AflII:   { site: 'CTTAAG',   cut: 1, oh: "5'", color: '#ff922b' },
    ScaI:    { site: 'AGTACT',   cut: 3, oh: 'blunt', color: '#ced4da' },
    AvrII:   { site: 'CCTAGG',   cut: 1, oh: "5'", color: '#3bc9db' },
    StuI:    { site: 'AGGCCT',   cut: 3, oh: 'blunt', color: '#dee2e6' },
    DraI:    { site: 'TTTAAA',   cut: 3, oh: 'blunt', color: '#e9ecef' },
    PvuII:   { site: 'CAGCTG',   cut: 3, oh: 'blunt', color: '#ffe066' },
    AgeI:    { site: 'ACCGGT',   cut: 1, oh: "5'", color: '#c0eb75' },
    PacI:    { site: 'TTAATTAA', cut: 5, oh: "3'", color: '#22b8cf' },
    AscI:    { site: 'GGCGCGCC', cut: 2, oh: "5'", color: '#15aabf' },
    FseI:    { site: 'GGCCGGCC', cut: 6, oh: "3'", color: '#12b886' },
    DpnI:    { site: 'GATC',     cut: 2, oh: 'blunt', color: '#fa5252' },
    MboI:    { site: 'GATC',     cut: 0, oh: "5'", color: '#fd7e14' },
    AluI:    { site: 'AGCT',     cut: 2, oh: 'blunt', color: '#fab005' },
    HaeIII:  { site: 'GGCC',     cut: 2, oh: 'blunt', color: '#82c91e' },
    TaqI:    { site: 'TCGA',     cut: 1, oh: "5'", color: '#7950f2' },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §2 — FEATURE COLORS (SBOL Visual 3.0 inspired palette)
  ────────────────────────────────────────────────────────────────────────── */
  const FEATURE_COLORS = {
    promoter:      { fill: 'rgba(63,185,80,0.35)',   stroke: '#3fb950', label: 'Promoter' },
    rbs:           { fill: 'rgba(88,166,255,0.30)',   stroke: '#58a6ff', label: 'RBS' },
    gene:          { fill: 'rgba(210,153,34,0.30)',   stroke: '#d29922', label: 'Gene/CDS' },
    cds:           { fill: 'rgba(210,153,34,0.30)',   stroke: '#d29922', label: 'CDS' },
    terminator:    { fill: 'rgba(248,81,73,0.35)',    stroke: '#f85149', label: 'Terminator' },
    operator:      { fill: 'rgba(188,140,255,0.30)',  stroke: '#bc8cff', label: 'Operator' },
    reporter:      { fill: 'rgba(63,185,80,0.25)',    stroke: '#3fb950', label: 'Reporter' },
    origin:        { fill: 'rgba(139,148,158,0.25)',  stroke: '#8b949e', label: 'ori' },
    sequence:      { fill: 'rgba(99,110,123,0.20)',   stroke: '#636e7b', label: 'Sequence' },
    plasmid:       { fill: 'rgba(56,189,248,0.20)',   stroke: '#38bdf8', label: 'Plasmid' },
    protein:       { fill: 'rgba(251,146,60,0.25)',   stroke: '#fb923c', label: 'Protein' },
    pathway:       { fill: 'rgba(168, 85,247,0.20)',  stroke: '#a855f7', label: 'Pathway' },
    circuit:       { fill: 'rgba(34,211,238,0.20)',   stroke: '#22d3ee', label: 'Circuit' },
    device:        { fill: 'rgba(52,211,153,0.20)',   stroke: '#34d399', label: 'Device' },
    biosafety:     { fill: 'rgba(248,113,113,0.20)',  stroke: '#f87171', label: 'Biosafety' },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §3 — IUPAC AMBIGUITY CODES for restriction site matching
  ────────────────────────────────────────────────────────────────────────── */
  const IUPAC = {
    A: 'A', T: 'T', C: 'C', G: 'G', U: 'T',
    R: '[AG]', Y: '[CT]', S: '[GC]', W: '[AT]',
    K: '[GT]', M: '[AC]', B: '[CGT]', D: '[AGT]',
    H: '[ACT]', V: '[ACG]', N: '[ACGT]',
  };

  function siteToRegex(site) {
    return new RegExp(site.split('').map(c => IUPAC[c] || c).join(''), 'gi');
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §4 — RESTRICTION MAP SCANNER
     Scans DNA sequences for all restriction sites in the database.
     Returns array of { enzyme, site, positions[], fragments[], count, overhang }
  ────────────────────────────────────────────────────────────────────────── */
  function scanRestrictionSites(dna, selectedEnzymes) {
    const seq = dna.toUpperCase().replace(/[^ATCG]/g, '');
    if (seq.length < 4) return [];

    const results = [];
    const enzymeNames = selectedEnzymes || Object.keys(ENZYMES);

    for (const name of enzymeNames) {
      const enz = ENZYMES[name];
      if (!enz) continue;
      const regex = siteToRegex(enz.site);
      let match;
      const positions = [];
      while ((match = regex.exec(seq)) !== null) {
        positions.push(match.index);
        regex.lastIndex = match.index + 1;
      }
      if (positions.length > 0) {
        const cuts = [0, ...positions.sort((a, b) => a - b), seq.length];
        const fragments = [];
        for (let i = 1; i < cuts.length; i++) fragments.push(cuts[i] - cuts[i - 1]);
        results.push({
          enzyme: name,
          site: enz.site,
          overhang: enz.oh,
          color: enz.color,
          positions,
          count: positions.length,
          fragments: fragments.sort((a, b) => b - a),
        });
      }
    }
    return results.sort((a, b) => a.count - b.count);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §5 — BIOSCRIPT FEATURE PARSER
     Extracts biological features from BioScript code with line ranges.
     Returns array of { type, name, startLine, endLine, depth }
  ────────────────────────────────────────────────────────────────────────── */
  function parseFeatures(code) {
    const lines = code.split('\n');
    const features = [];
    const stack = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Block-level constructs: circuit, device, pathway, plasmid, struct
      const blockMatch = trimmed.match(/^(circuit|device|pathway|plasmid|struct)\s+(\w+)\s*\{/);
      if (blockMatch) {
        stack.push({
          type: blockMatch[1],
          name: blockMatch[2],
          startLine: i,
          depth: stack.length,
        });
        continue;
      }

      // Gene block
      const geneMatch = trimmed.match(/^gene\s+(\w+)\s*\{/);
      if (geneMatch) {
        stack.push({
          type: 'gene',
          name: geneMatch[1],
          startLine: i,
          depth: stack.length,
        });
        continue;
      }

      // Protein block
      const proteinMatch = trimmed.match(/^protein\s+(\w+)\s*\{/);
      if (proteinMatch) {
        stack.push({
          type: 'protein',
          name: proteinMatch[1],
          startLine: i,
          depth: stack.length,
        });
        continue;
      }

      // Closing brace
      if (trimmed === '}' || trimmed.startsWith('}')) {
        const item = stack.pop();
        if (item) {
          features.push({
            type: item.type,
            name: item.name,
            startLine: item.startLine,
            endLine: i,
            depth: item.depth,
          });
        }
        continue;
      }

      // Inline parts: promoter, rbs, terminator, operator, reporter, origin, biosafety
      const inlineMatch = trimmed.match(
        /^(promoter|rbs|terminator|operator|reporter|origin(?:_of_replication)?|biosafety)\s*:\s*["']?(\w[\w.-]*)["']?/i
      );
      if (inlineMatch) {
        const partType = inlineMatch[1].toLowerCase().replace('origin_of_replication', 'origin');
        features.push({
          type: partType,
          name: inlineMatch[2],
          startLine: i,
          endLine: i,
          depth: stack.length,
        });
        continue;
      }

      // Sequence declarations (inline DNA)
      const seqMatch = trimmed.match(/^sequence\s*:\s*["']([ATCG]{4,})["']/i);
      if (seqMatch) {
        features.push({
          type: 'sequence',
          name: 'DNA (' + seqMatch[1].length + ' bp)',
          startLine: i,
          endLine: i,
          depth: stack.length,
          dna: seqMatch[1],
        });
      }
    }

    return features.sort((a, b) => a.startLine - b.startLine);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §6 — EXTRACT ALL DNA SEQUENCES from code text
     Finds all runs of ≥10 ATCG chars (literal DNA in strings, etc.)
  ────────────────────────────────────────────────────────────────────────── */
  function extractDNA(code) {
    const dnaRegions = [];
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const regex = /[ATCG]{10,}/gi;
      let m;
      while ((m = regex.exec(lines[i])) !== null) {
        dnaRegions.push({ line: i, col: m.index, seq: m[0].toUpperCase(), len: m[0].length });
      }
    }
    return dnaRegions;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §7 — GC% WINDOW CALCULATOR
     Computes GC% in sliding windows for heatmap rendering
  ────────────────────────────────────────────────────────────────────────── */
  function computeGCWindows(seq, windowSize) {
    const ws = windowSize || 50;
    const results = [];
    const s = seq.toUpperCase();
    for (let i = 0; i <= s.length - ws; i += Math.max(1, Math.floor(ws / 2))) {
      const win = s.substring(i, i + ws);
      let gc = 0;
      for (const c of win) {
        if (c === 'G' || c === 'C') gc++;
      }
      results.push({ pos: i, gc: gc / ws });
    }
    return results;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §8 — ORF FINDER (all 3 forward reading frames)
  ────────────────────────────────────────────────────────────────────────── */
  function findORFs(seq, minCodons) {
    const min = (minCodons || 30) * 3;
    const orfs = [];
    const s = seq.toUpperCase();
    const stops = new Set(['TAA', 'TAG', 'TGA']);

    for (let frame = 0; frame < 3; frame++) {
      let start = -1;
      for (let i = frame; i + 2 < s.length; i += 3) {
        const codon = s.substring(i, i + 3);
        if (codon === 'ATG' && start === -1) start = i;
        if (stops.has(codon) && start !== -1) {
          const len = i + 3 - start;
          if (len >= min) {
            orfs.push({ start, end: i + 3, frame, length: len, codons: len / 3 });
          }
          start = -1;
        }
      }
    }
    return orfs;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §9 — MINIMAP CANVAS RENDERER (main rendering engine)
     ════════════════════════════════════════════════════════════════════════ */

  // Internal state
  let _canvas = null;
  let _ctx = null;
  let _tooltip = null;
  let _editor = null;
  let _container = null;
  let _panelEl = null;
  let _headerEl = null;
  let _statsEl = null;
  let _enabled = true;
  let _viewMode = 'linear'; // 'linear' | 'circular'
  let _cachedAnalysis = null;
  let _scrollListenerDispose = null;
  let _contentListenerDispose = null;
  let _cursorListenerDispose = null;
  let _selectedEnzymes = null; // null = top 20 cutters
  let _hoveredItem = null;
  let _animFrame = null;
  let _lastCode = '';

  const PANEL_WIDTH = 140;
  const HEADER_HEIGHT = 32;
  const TRACK_PADDING = 2;
  const MIN_FEATURE_HEIGHT = 4;

  /* ─── Color helpers ─── */
  function gcToColor(gc) {
    // Blue (<30%) → Green (40-60%) → Red (>70%)
    if (gc < 0.3) return `rgba(66,133,244,${0.3 + gc})`;
    if (gc < 0.45) return `rgba(52,168,83,${0.4 + (gc - 0.3) * 2})`;
    if (gc < 0.6) return `rgba(52,168,83,${0.5 + (gc - 0.45)})`;
    if (gc < 0.7) return `rgba(251,188,4,${0.4 + (gc - 0.6) * 3})`;
    return `rgba(234,67,53,${0.5 + (gc - 0.7) * 2})`;
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §10 — ANALYZE CODE
     Combines feature parsing, DNA extraction, restriction mapping,
     GC analysis, and ORF detection into a single analysis object.
  ────────────────────────────────────────────────────────────────────────── */
  function analyzeCode(code) {
    const features = parseFeatures(code);
    const dnaRegions = extractDNA(code);

    // Merge all DNA into a single concatenated sequence for restriction analysis
    const allDNA = dnaRegions.map(r => r.seq).join('');

    const restrictionSites = allDNA.length >= 4
      ? scanRestrictionSites(allDNA, _selectedEnzymes)
      : [];

    const gcWindows = allDNA.length >= 50
      ? computeGCWindows(allDNA, Math.max(20, Math.floor(allDNA.length / 40)))
      : [];

    const orfs = allDNA.length >= 90 ? findORFs(allDNA, 30) : [];

    // Overall stats
    let gcTotal = 0;
    for (const c of allDNA) { if (c === 'G' || c === 'C') gcTotal++; }
    const gcPercent = allDNA.length > 0 ? (gcTotal / allDNA.length * 100) : 0;

    const uniqueCutters = restrictionSites.filter(r => r.count === 1);

    return {
      features,
      dnaRegions,
      allDNA,
      dnaLength: allDNA.length,
      restrictionSites,
      uniqueCutters,
      gcWindows,
      gcPercent,
      orfs,
      totalLines: code.split('\n').length,
    };
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §11 — RENDER LINEAR MINIMAP
     Draws the full vertical minimap with multiple tracks:
       Track 1: Feature annotations (colored blocks)
       Track 2: Restriction sites (tick marks with labels)
       Track 3: GC% heat strip
       Track 4: ORF tracks (3 reading frames)
       Overlay: Viewport indicator (scroll position)
  ────────────────────────────────────────────────────────────────────────── */
  function renderLinear() {
    if (!_canvas || !_ctx || !_cachedAnalysis) return;

    const dpr = window.devicePixelRatio || 1;
    const w = _canvas.clientWidth;
    const h = _canvas.clientHeight;
    _canvas.width = w * dpr;
    _canvas.height = h * dpr;
    _ctx.scale(dpr, dpr);

    // Clear
    _ctx.fillStyle = '#0d1117';
    _ctx.fillRect(0, 0, w, h);

    const analysis = _cachedAnalysis;
    const totalLines = analysis.totalLines || 1;

    // ─── Track layout ───
    const featureTrackW = 52;
    const restrictionTrackW = 36;
    const gcTrackW = 16;
    const orfTrackW = 24;
    const gapX = 2;

    const x0 = TRACK_PADDING;
    const xFeat = x0;
    const xRest = xFeat + featureTrackW + gapX;
    const xGC = xRest + restrictionTrackW + gapX;
    const xORF = xGC + gcTrackW + gapX;

    const yTop = 4;
    const yBot = h - 4;
    const trackH = yBot - yTop;

    function lineToY(line) { return yTop + (line / totalLines) * trackH; }

    // ─── Track 1: Feature annotations ───
    _ctx.font = '8px "Cascadia Code", monospace';
    _ctx.textBaseline = 'middle';

    for (const feat of analysis.features) {
      const fc = FEATURE_COLORS[feat.type] || FEATURE_COLORS.sequence;
      const y1 = lineToY(feat.startLine);
      const y2 = lineToY(feat.endLine + 1);
      const fh = Math.max(MIN_FEATURE_HEIGHT, y2 - y1);

      // Depth indentation
      const indent = Math.min(feat.depth, 3) * 4;

      _ctx.fillStyle = fc.fill;
      _ctx.strokeStyle = fc.stroke;
      _ctx.lineWidth = 1;

      const rx = xFeat + indent;
      const rw = featureTrackW - indent - 2;

      // Rounded rect
      const radius = 2;
      _ctx.beginPath();
      _ctx.moveTo(rx + radius, y1);
      _ctx.lineTo(rx + rw - radius, y1);
      _ctx.arcTo(rx + rw, y1, rx + rw, y1 + radius, radius);
      _ctx.lineTo(rx + rw, y1 + fh - radius);
      _ctx.arcTo(rx + rw, y1 + fh, rx + rw - radius, y1 + fh, radius);
      _ctx.lineTo(rx + radius, y1 + fh);
      _ctx.arcTo(rx, y1 + fh, rx, y1 + fh - radius, radius);
      _ctx.lineTo(rx, y1 + radius);
      _ctx.arcTo(rx, y1, rx + radius, y1, radius);
      _ctx.closePath();
      _ctx.fill();
      _ctx.stroke();

      // Label (only if height allows)
      if (fh >= 9) {
        _ctx.fillStyle = fc.stroke;
        const label = feat.name.length > 7 ? feat.name.substring(0, 6) + '…' : feat.name;
        _ctx.fillText(label, rx + 2, y1 + fh / 2);
      }
    }

    // ─── Track header labels ───
    _ctx.fillStyle = '#484f58';
    _ctx.font = 'bold 7px "Cascadia Code", monospace';
    _ctx.fillText('Features', xFeat, yTop - 1);
    _ctx.fillText('RE', xRest, yTop - 1);
    _ctx.fillText('GC%', xGC, yTop - 1);
    if (analysis.orfs.length > 0) _ctx.fillText('ORF', xORF, yTop - 1);

    // ─── Track 2: Restriction sites ───
    for (const rs of analysis.restrictionSites) {
      if (analysis.dnaLength === 0) break;
      for (const pos of rs.positions) {
        // Map DNA position to line approximation
        const dnaLine = mapDNAPosToLine(pos, analysis);
        const y = lineToY(dnaLine);

        // Tick color based on cut count
        const alpha = rs.count === 1 ? 1.0 : rs.count <= 3 ? 0.7 : 0.4;
        _ctx.strokeStyle = rs.color || '#58a6ff';
        _ctx.globalAlpha = alpha;
        _ctx.lineWidth = rs.count === 1 ? 2 : 1;

        // Draw tick mark
        _ctx.beginPath();
        _ctx.moveTo(xRest, y);
        _ctx.lineTo(xRest + restrictionTrackW - 2, y);
        _ctx.stroke();

        // Enzyme name for unique cutters
        if (rs.count === 1) {
          _ctx.fillStyle = rs.color || '#58a6ff';
          _ctx.font = 'bold 7px "Cascadia Code", monospace';
          _ctx.fillText(rs.enzyme, xRest + 1, y - 4);
        }

        _ctx.globalAlpha = 1.0;
      }
    }

    // ─── Track 3: GC% heat strip ───
    if (analysis.gcWindows.length > 0 && analysis.dnaLength > 0) {
      const stripW = gcTrackW - 2;
      for (const win of analysis.gcWindows) {
        const dnaLine = mapDNAPosToLine(win.pos, analysis);
        const y = lineToY(dnaLine);
        _ctx.fillStyle = gcToColor(win.gc);
        _ctx.fillRect(xGC, y, stripW, Math.max(2, trackH / analysis.gcWindows.length));
      }
    }

    // ─── Track 4: ORF tracks (3 frames) ───
    if (analysis.orfs.length > 0 && analysis.dnaLength > 0) {
      const frameW = 6;
      const frameColors = ['#d29922', '#58a6ff', '#f85149'];

      for (const orf of analysis.orfs) {
        const lineStart = mapDNAPosToLine(orf.start, analysis);
        const lineEnd = mapDNAPosToLine(orf.end, analysis);
        const y1 = lineToY(lineStart);
        const y2 = lineToY(lineEnd);

        _ctx.fillStyle = frameColors[orf.frame] || '#d29922';
        _ctx.globalAlpha = 0.6;
        _ctx.fillRect(xORF + orf.frame * (frameW + 1), y1, frameW, Math.max(2, y2 - y1));
        _ctx.globalAlpha = 1.0;
      }
    }

    // ─── Viewport indicator (scroll sync) ───
    if (_editor) {
      const visRange = _editor.getVisibleRanges();
      if (visRange && visRange.length > 0) {
        const topLine = visRange[0].startLineNumber - 1;
        const botLine = visRange[visRange.length - 1].endLineNumber;
        const vy1 = lineToY(topLine);
        const vy2 = lineToY(botLine);

        _ctx.fillStyle = 'rgba(88,166,255,0.08)';
        _ctx.fillRect(0, vy1, w, vy2 - vy1);

        _ctx.strokeStyle = 'rgba(88,166,255,0.4)';
        _ctx.lineWidth = 1;
        _ctx.strokeRect(0.5, vy1 + 0.5, w - 1, vy2 - vy1 - 1);
      }
    }

    // ─── Separator lines between tracks ───
    _ctx.strokeStyle = 'rgba(48,54,61,0.6)';
    _ctx.lineWidth = 0.5;
    for (const sx of [xRest - 1, xGC - 1, xORF - 1]) {
      _ctx.beginPath();
      _ctx.moveTo(sx, yTop);
      _ctx.lineTo(sx, yBot);
      _ctx.stroke();
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §12 — RENDER CIRCULAR PLASMID MAP
     Draws a circular representation showing features and restriction sites
     around a plasmid ring.
  ────────────────────────────────────────────────────────────────────────── */
  function renderCircular() {
    if (!_canvas || !_ctx || !_cachedAnalysis) return;

    const dpr = window.devicePixelRatio || 1;
    const w = _canvas.clientWidth;
    const h = _canvas.clientHeight;
    _canvas.width = w * dpr;
    _canvas.height = h * dpr;
    _ctx.scale(dpr, dpr);

    _ctx.fillStyle = '#0d1117';
    _ctx.fillRect(0, 0, w, h);

    const analysis = _cachedAnalysis;
    const totalLines = analysis.totalLines || 1;

    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.min(w, h) / 2 - 20;
    const innerR = outerR - 12;

    // ─── Plasmid backbone ring ───
    _ctx.strokeStyle = '#30363d';
    _ctx.lineWidth = 2;
    _ctx.beginPath();
    _ctx.arc(cx, cy, (outerR + innerR) / 2, 0, Math.PI * 2);
    _ctx.stroke();

    function lineToAngle(line) {
      return (line / totalLines) * Math.PI * 2 - Math.PI / 2;
    }

    // ─── Feature arcs ───
    for (const feat of analysis.features) {
      const fc = FEATURE_COLORS[feat.type] || FEATURE_COLORS.sequence;
      const a1 = lineToAngle(feat.startLine);
      const a2 = lineToAngle(feat.endLine + 1);
      const depth = Math.min(feat.depth, 2);
      const r1 = innerR - depth * 8;
      const r2 = outerR + 4 + depth * 4;

      _ctx.fillStyle = fc.fill;
      _ctx.strokeStyle = fc.stroke;
      _ctx.lineWidth = 1;
      _ctx.beginPath();
      _ctx.arc(cx, cy, r2, a1, a2);
      _ctx.arc(cx, cy, r1, a2, a1, true);
      _ctx.closePath();
      _ctx.fill();
      _ctx.stroke();

      // Label
      const aMid = (a1 + a2) / 2;
      const labelR = r2 + 8;
      const lx = cx + Math.cos(aMid) * labelR;
      const ly = cy + Math.sin(aMid) * labelR;
      _ctx.fillStyle = fc.stroke;
      _ctx.font = '7px "Cascadia Code", monospace';
      _ctx.textAlign = Math.cos(aMid) >= 0 ? 'left' : 'right';
      _ctx.textBaseline = 'middle';
      const lbl = feat.name.length > 8 ? feat.name.substring(0, 7) + '…' : feat.name;
      _ctx.fillText(lbl, lx, ly);
    }

    // ─── Restriction site ticks ───
    for (const rs of analysis.restrictionSites) {
      if (analysis.dnaLength === 0) break;
      for (const pos of rs.positions) {
        const dnaLine = mapDNAPosToLine(pos, analysis);
        const angle = lineToAngle(dnaLine);

        _ctx.strokeStyle = rs.count === 1 ? (rs.color || '#58a6ff') : 'rgba(88,166,255,0.4)';
        _ctx.lineWidth = rs.count === 1 ? 2 : 1;
        _ctx.beginPath();
        _ctx.moveTo(cx + Math.cos(angle) * (innerR - 4), cy + Math.sin(angle) * (innerR - 4));
        _ctx.lineTo(cx + Math.cos(angle) * (outerR + 4), cy + Math.sin(angle) * (outerR + 4));
        _ctx.stroke();

        // Label for unique cutters
        if (rs.count === 1) {
          const lr = outerR + 14;
          _ctx.fillStyle = rs.color || '#58a6ff';
          _ctx.font = 'bold 6px "Cascadia Code", monospace';
          _ctx.textAlign = Math.cos(angle) >= 0 ? 'left' : 'right';
          _ctx.fillText(rs.enzyme, cx + Math.cos(angle) * lr, cy + Math.sin(angle) * lr);
        }
      }
    }

    // ─── Center label ───
    _ctx.textAlign = 'center';
    _ctx.textBaseline = 'middle';
    _ctx.fillStyle = '#8b949e';
    _ctx.font = 'bold 9px "Cascadia Code", monospace';
    if (analysis.dnaLength > 0) {
      _ctx.fillText(formatBP(analysis.dnaLength), cx, cy - 5);
      _ctx.font = '7px "Cascadia Code", monospace';
      _ctx.fillText('GC ' + analysis.gcPercent.toFixed(1) + '%', cx, cy + 6);
    } else {
      _ctx.fillText('No DNA', cx, cy);
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §13 — HELPER: Map DNA position to editor line
  ────────────────────────────────────────────────────────────────────────── */
  function mapDNAPosToLine(pos, analysis) {
    // Walk through DNA regions to find which line corresponds to a DNA position
    let acc = 0;
    for (const region of analysis.dnaRegions) {
      if (pos < acc + region.len) {
        return region.line;
      }
      acc += region.len;
    }
    // Fallback: proportional mapping
    if (analysis.dnaLength > 0) {
      return Math.floor((pos / analysis.dnaLength) * analysis.totalLines);
    }
    return 0;
  }

  function formatBP(bp) {
    if (bp >= 1e6) return (bp / 1e6).toFixed(1) + ' Mb';
    if (bp >= 1e3) return (bp / 1e3).toFixed(1) + ' kb';
    return bp + ' bp';
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §14 — UPDATE STATS HEADER
  ────────────────────────────────────────────────────────────────────────── */
  function updateStatsBar() {
    if (!_statsEl || !_cachedAnalysis) return;

    const a = _cachedAnalysis;
    const parts = [];
    if (a.dnaLength > 0) parts.push(formatBP(a.dnaLength));
    if (a.gcPercent > 0) parts.push('GC ' + a.gcPercent.toFixed(1) + '%');
    if (a.uniqueCutters.length > 0) parts.push(a.uniqueCutters.length + ' UC');
    if (a.features.length > 0) parts.push(a.features.length + ' feat');

    _statsEl.textContent = parts.join(' · ') || 'No data';
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §15 — RENDER DISPATCH
  ────────────────────────────────────────────────────────────────────────── */
  function render() {
    if (!_enabled || !_canvas) return;
    if (_animFrame) cancelAnimationFrame(_animFrame);
    _animFrame = requestAnimationFrame(() => {
      if (_viewMode === 'circular') {
        renderCircular();
      } else {
        renderLinear();
      }
      _animFrame = null;
    });
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §16 — FULL REFRESH (re-analyze + re-render)
  ────────────────────────────────────────────────────────────────────────── */
  let _debounceTimer = null;

  function refresh() {
    if (!_editor || !_enabled) return;
    const code = _editor.getValue();
    if (code === _lastCode) {
      render(); // Just re-render (e.g., scroll changed)
      return;
    }
    _lastCode = code;

    if (_debounceTimer) clearTimeout(_debounceTimer);
    _debounceTimer = setTimeout(() => {
      _cachedAnalysis = analyzeCode(code);
      updateStatsBar();
      render();
      _debounceTimer = null;
    }, 300);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §17 — CLICK TO NAVIGATE
     Maps a click Y position on the canvas to an editor line.
  ────────────────────────────────────────────────────────────────────────── */
  function onCanvasClick(e) {
    if (!_editor || !_cachedAnalysis) return;
    const rect = _canvas.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const h = _canvas.clientHeight;
    const yTop = 4;
    const yBot = h - 4;
    const trackH = yBot - yTop;

    if (_viewMode === 'linear') {
      const line = Math.floor(((y - yTop) / trackH) * _cachedAnalysis.totalLines) + 1;
      if (line >= 1 && line <= _cachedAnalysis.totalLines) {
        _editor.revealLineInCenter(line);
        _editor.setPosition({ lineNumber: line, column: 1 });
        _editor.focus();
      }
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §18 — HOVER TOOLTIP
     Shows enzyme name, feature info, or GC% on hover.
  ────────────────────────────────────────────────────────────────────────── */
  function onCanvasMouseMove(e) {
    if (!_cachedAnalysis || !_tooltip) return;
    const rect = _canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const h = _canvas.clientHeight;
    const yTop = 4;
    const yBot = h - 4;
    const trackH = yBot - yTop;
    const totalLines = _cachedAnalysis.totalLines || 1;

    const line = Math.floor(((my - yTop) / trackH) * totalLines);
    if (line < 0 || line >= totalLines) {
      _tooltip.style.display = 'none';
      return;
    }

    const tooltipParts = [];

    // Check features at this line
    for (const feat of _cachedAnalysis.features) {
      if (line >= feat.startLine && line <= feat.endLine) {
        const fc = FEATURE_COLORS[feat.type] || {};
        tooltipParts.push(`<span style="color:${fc.stroke || '#ccc'}">${fc.label || feat.type}</span>: <b>${feat.name}</b>`);
      }
    }

    // Check restriction sites near this line
    for (const rs of _cachedAnalysis.restrictionSites) {
      for (const pos of rs.positions) {
        const dnaLine = mapDNAPosToLine(pos, _cachedAnalysis);
        if (Math.abs(dnaLine - line) <= 1) {
          tooltipParts.push(`<span style="color:${rs.color || '#58a6ff'}">${rs.enzyme}</span> (${rs.site}) ${rs.count === 1 ? '★ unique' : '×' + rs.count}`);
        }
      }
    }

    if (tooltipParts.length === 0) {
      _tooltip.style.display = 'none';
      return;
    }

    _tooltip.innerHTML = tooltipParts.join('<br>');
    _tooltip.style.display = 'block';
    _tooltip.style.left = (rect.left - _tooltip.offsetWidth - 8) + 'px';
    _tooltip.style.top = (e.clientY - 10) + 'px';
  }

  function onCanvasMouseLeave() {
    if (_tooltip) _tooltip.style.display = 'none';
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §19 — SCROLL DRAG on canvas
     Allows dragging the viewport indicator to scroll the editor.
  ────────────────────────────────────────────────────────────────────────── */
  let _dragging = false;

  function onCanvasMouseDown(e) {
    if (_viewMode !== 'linear') return;
    _dragging = true;
    onCanvasClick(e);
  }

  function onDocumentMouseMove(e) {
    if (!_dragging) return;
    onCanvasClick(e);
  }

  function onDocumentMouseUp() {
    _dragging = false;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §20 — PUBLIC API
     ════════════════════════════════════════════════════════════════════════ */

  function init(editor, monacoRef) {
    _editor = editor;

    // Panel container
    _panelEl = document.getElementById('bioMinimapPanel');
    if (!_panelEl) return;

    // Header with view toggle and stats
    _headerEl = _panelEl.querySelector('.bio-minimap-header');
    _statsEl = _panelEl.querySelector('.bio-minimap-stats');

    // Canvas
    _canvas = _panelEl.querySelector('.bio-minimap-canvas');
    if (!_canvas) return;
    _ctx = _canvas.getContext('2d');

    // Tooltip
    _tooltip = document.getElementById('bioMinimapTooltip');

    // Toggle buttons
    const linearBtn = _panelEl.querySelector('[data-view="linear"]');
    const circularBtn = _panelEl.querySelector('[data-view="circular"]');
    if (linearBtn) linearBtn.addEventListener('click', () => setViewMode('linear'));
    if (circularBtn) circularBtn.addEventListener('click', () => setViewMode('circular'));

    // Canvas interactions
    _canvas.addEventListener('mousedown', onCanvasMouseDown);
    _canvas.addEventListener('mousemove', onCanvasMouseMove);
    _canvas.addEventListener('mouseleave', onCanvasMouseLeave);
    document.addEventListener('mousemove', onDocumentMouseMove);
    document.addEventListener('mouseup', onDocumentMouseUp);

    // Editor listeners
    _scrollListenerDispose = editor.onDidScrollChange(() => render());
    _contentListenerDispose = editor.onDidChangeModelContent(() => refresh());
    _cursorListenerDispose = editor.onDidChangeModel(() => {
      _lastCode = '';
      refresh();
    });

    // Resize observer
    const ro = new ResizeObserver(() => render());
    ro.observe(_canvas);

    // Disable Monaco's built-in minimap
    editor.updateOptions({ minimap: { enabled: false } });

    // Initial render
    refresh();

    _enabled = true;
  }

  function dispose() {
    if (_scrollListenerDispose) _scrollListenerDispose.dispose();
    if (_contentListenerDispose) _contentListenerDispose.dispose();
    if (_cursorListenerDispose) _cursorListenerDispose.dispose();
    if (_animFrame) cancelAnimationFrame(_animFrame);
    _scrollListenerDispose = null;
    _contentListenerDispose = null;
    _cursorListenerDispose = null;
    _editor = null;
    _canvas = null;
    _ctx = null;
  }

  function setViewMode(mode) {
    _viewMode = mode;
    // Update toggle buttons
    if (_panelEl) {
      _panelEl.querySelectorAll('.bio-minimap-toggle-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === mode);
      });
    }
    render();
  }

  function setEnabled(flag) {
    _enabled = flag;
    if (_panelEl) _panelEl.style.display = flag ? 'flex' : 'none';
    if (flag && _editor) {
      _editor.updateOptions({ minimap: { enabled: false } });
      refresh();
    } else if (!flag && _editor) {
      _editor.updateOptions({ minimap: { enabled: true, renderCharacters: false, maxColumn: 80 } });
    }
  }

  function setSelectedEnzymes(enzymes) {
    _selectedEnzymes = enzymes;
    _lastCode = ''; // Force re-analysis
    refresh();
  }

  function getAnalysis() {
    return _cachedAnalysis;
  }

  /* ─── Expose API ─── */
  window.BioMinimap = {
    init,
    dispose,
    refresh,
    render,
    setViewMode,
    setEnabled,
    setSelectedEnzymes,
    getAnalysis,

    // Utilities
    ENZYMES,
    FEATURE_COLORS,
    scanRestrictionSites,
    parseFeatures,
    extractDNA,
    computeGCWindows,
    findORFs,
    analyzeCode,
  };

})();
