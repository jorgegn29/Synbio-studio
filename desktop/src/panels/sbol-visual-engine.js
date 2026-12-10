/* ╔══════════════════════════════════════════════════════════════════════════════╗
   ║  SynBio Studio — SBOL Visual 3.0 Engine                                    ║
   ║  Compliant genetic circuit visualization per sbolstandard.org               ║
   ║  Auto-generates diagrams from BioScript code in the editor                  ║
   ║                                                                             ║
   ║  Glyph geometry is sbol-visual-glyphs-core.js (SBOL Visual 2.3).       ║
   ║    • Promoter       → bent arrow, stem foot on the backbone                 ║
   ║    • RBS            → half-ovoid sitting on the backbone                    ║
   ║    • CDS            → pentagon, arrow tip on the backbone                   ║
   ║    • Terminator     → T sitting on the backbone, stem does not cross        ║
   ║    • Operator       → open cup that the backbone crosses                    ║
   ║    • Reporter       → pentagon with dot marker                              ║
   ║    • Origin of Rep  → circle with internal arrow                            ║
   ║    • Insulator      → double square bracket                                 ║
   ║    • Engineered Reg → composite rectangle with dashed outline               ║
   ║    • Riboswitch     → diamond                                               ║
   ║    • Aptamer        → stem-loop hairpin                                     ║
   ║    • PBS            → small horizontal arrow                                ║
   ║    • Recomb Site    → triangle                                              ║
   ║    • 5' Overhang    → left bracket                                          ║
   ║    • 3' Overhang    → right bracket                                         ║
   ║    • Spacer         → dashed segment                                        ║
   ║    • Signature      → wave                                                  ║
   ╚══════════════════════════════════════════════════════════════════════════════╝ */
;(function () {
  'use strict';

  /* ═══════════════════════════════════════════════════════════════════════════
     §0 — CONSTANTS & CONFIG
     ═══════════════════════════════════════════════════════════════════════════ */
  const COLORS = {
    promoter:          '#3fb950',   // green
    rbs:               '#58a6ff',   // blue
    cds:               '#d29922',   // amber
    terminator:        '#f85149',   // red
    operator:          '#bc8cff',   // purple
    reporter:          '#f0883e',   // orange
    origin:            '#79c0ff',   // light-blue
    insulator:         '#da3633',   // deep-red
    engineered_region: '#8b949e',   // gray
    riboswitch:        '#a371f7',   // violet
    aptamer:           '#7ee787',   // lime
    primer_binding:    '#ffa657',   // peach
    recombination:     '#ff7b72',   // salmon
    overhang_5:        '#56d364',   // bright-green
    overhang_3:        '#56d364',
    spacer:            '#484f58',   // dark-gray
    signature:         '#d2a8ff',   // lilac
    backbone:          '#30363d',
    backboneStroke:    '#484f58',
    label:             '#c9d1d9',
    labelDim:          '#8b949e',
    selection:         '#58a6ff',
    hover:             'rgba(88,166,255,0.15)',
    regulation_act:    '#3fb950',
    regulation_rep:    '#f85149',
    regulation_dual:   '#d29922',
    bg:                '#0d1117',
    grid:              'rgba(48,54,61,0.25)',
    arrow:             '#8b949e',
  };

  const LAYOUT = {
    glyphW: 50,
    glyphH: 36,
    glyphGap: 6,
    backboneY: 0,      // relative to glyph center
    backboneThick: 2.5,
    labelFontSize: 10,
    labelOffset: 22,
    circuitGap: 90,
    circuitPadX: 70,
    circuitPadY: 50,
    regulationArcH: 50,
    dirArrowSize: 6,
    svgNS: 'http://www.w3.org/2000/svg',
  };

  /* SO Ontology terms per SBOL Visual 3.0 */
  const SO_TERMS = {
    promoter:          'SO:0000167',
    rbs:               'SO:0000139',
    cds:               'SO:0000316',
    terminator:        'SO:0000141',
    operator:          'SO:0000057',
    reporter:          'SO:0000316',  // subtype of CDS
    origin:            'SO:0000296',
    insulator:         'SO:0000627',
    engineered_region: 'SO:0000804',
    riboswitch:        'SO:0000035',
    aptamer:           'SO:0000031',
    primer_binding:    'SO:0005850',
    recombination:     'SO:0000299',
    overhang_5:        'SO:0001932',
    overhang_3:        'SO:0001933',
    spacer:            'SO:0000175',
    signature:         'SO:0000005',
    gene:              'SO:0000704',
  };

  /* ═══════════════════════════════════════════════════════════════════════════
     §1 — SBOL VISUAL GLYPH LIBRARY
     Geometry: sbol-visual-glyphs-core.js. Each entry draws that glyph.
     Coordinates: x,y = point on the nucleic acid backbone, at the glyph's center.
     ═══════════════════════════════════════════════════════════════════════════ */

  function _glyphLib() {
    const lib = globalThis.SBOLVisualGlyphs;
    if (!lib) throw new Error('SBOLVisualGlyphs must be loaded before sbol-visual-engine.js');
    return lib;
  }

  /* x,y are the backbone anchor (glyph center on the line), not the
     center of a box floating above it. fit:'slot' keeps the forward-strand
     rise inside the historical glyph slot so regulation arcs still clear. */
  function _glyphFrame(x, y, w, h, color, opts) {
    const orientation = (opts && (opts.orientation || opts.direction)) || 'forward';
    return {
      cx: x,
      baseline: y,
      width: w,
      height: h,
      color: color,
      orientation: orientation,
      yDown: true,
      fit: 'slot',
    };
  }

  function paintGlyph(type, ctx, x, y, w, h, color, opts) {
    return _glyphLib().paintCanvas(ctx, type, _glyphFrame(x, y, w, h, color, opts));
  }

  function svgGlyph(type, x, y, w, h, color, opts) {
    return _glyphLib().toSvg(type, _glyphFrame(x, y, w, h, color, opts));
  }

  function _drawEntry(type) {
    return function (ctx, x, y, w, h, color, opts) {
      paintGlyph(type, ctx, x, y, w, h, color, opts);
    };
  }

  function _svgEntry(type) {
    return function (x, y, w, h, color, opts) {
      return svgGlyph(type, x, y, w, h, color, opts);
    };
  }

  const GLYPH_REGISTRY = {
    promoter:          { draw: _drawEntry('promoter'),          svg: _svgEntry('promoter'),          color: COLORS.promoter,          label: 'Promoter',        so: SO_TERMS.promoter },
    rbs:               { draw: _drawEntry('rbs'),               svg: _svgEntry('rbs'),               color: COLORS.rbs,               label: 'RBS',             so: SO_TERMS.rbs },
    cds:               { draw: _drawEntry('cds'),               svg: _svgEntry('cds'),               color: COLORS.cds,               label: 'CDS',             so: SO_TERMS.cds },
    terminator:        { draw: _drawEntry('terminator'),        svg: _svgEntry('terminator'),        color: COLORS.terminator,        label: 'Terminator',      so: SO_TERMS.terminator },
    operator:          { draw: _drawEntry('operator'),          svg: _svgEntry('operator'),          color: COLORS.operator,          label: 'Operator',        so: SO_TERMS.operator },
    reporter:          { draw: _drawEntry('reporter'),          svg: _svgEntry('reporter'),          color: COLORS.reporter,          label: 'Reporter',        so: SO_TERMS.reporter },
    origin:            { draw: _drawEntry('origin'),            svg: _svgEntry('origin'),            color: COLORS.origin,            label: 'Origin of Rep.', so: SO_TERMS.origin },
    insulator:         { draw: _drawEntry('insulator'),         svg: _svgEntry('insulator'),         color: COLORS.insulator,         label: 'Insulator',       so: SO_TERMS.insulator },
    engineered_region: { draw: _drawEntry('engineered_region'), svg: _svgEntry('engineered_region'), color: COLORS.engineered_region, label: 'Eng. Region',     so: SO_TERMS.engineered_region },
    riboswitch:        { draw: _drawEntry('riboswitch'),        svg: _svgEntry('riboswitch'),        color: COLORS.riboswitch,        label: 'Riboswitch',      so: SO_TERMS.riboswitch },
    aptamer:           { draw: _drawEntry('aptamer'),           svg: _svgEntry('aptamer'),           color: COLORS.aptamer,           label: 'Aptamer',         so: SO_TERMS.aptamer },
    primer_binding:    { draw: _drawEntry('primer_binding'),    svg: _svgEntry('primer_binding'),    color: COLORS.primer_binding,    label: 'PBS',             so: SO_TERMS.primer_binding },
    recombination:     { draw: _drawEntry('recombination'),     svg: _svgEntry('recombination'),     color: COLORS.recombination,     label: 'Recomb. Site',    so: SO_TERMS.recombination },
    overhang_5:        { draw: _drawEntry('overhang_5'),        svg: _svgEntry('overhang_5'),        color: COLORS.overhang_5,        label: "5' Overhang",     so: SO_TERMS.overhang_5 },
    overhang_3:        { draw: _drawEntry('overhang_3'),        svg: _svgEntry('overhang_3'),        color: COLORS.overhang_3,        label: "3' Overhang",     so: SO_TERMS.overhang_3 },
    spacer:            { draw: _drawEntry('spacer'),            svg: _svgEntry('spacer'),            color: COLORS.spacer,            label: 'Spacer',          so: SO_TERMS.spacer },
    signature:         { draw: _drawEntry('signature'),         svg: _svgEntry('signature'),         color: COLORS.signature,         label: 'Signature',       so: SO_TERMS.signature },
    gene:              { draw: _drawEntry('gene'),              svg: _svgEntry('gene'),              color: COLORS.cds,               label: 'Gene',            so: SO_TERMS.gene },
  };

  /* ═══════════════════════════════════════════════════════════════════════════
     §2 — BIOSCRIPT ADVANCED PARSER
     Extracts complete circuit topology from BioScript source:
       - circuit/device/pathway blocks with nesting
       - All genetic part types with properties
       - Regulatory connections (activation →, repression ~>, dual ↔)
       - Named parameters, registry IDs
       - Multi-circuit support
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * @param {string} code  BioScript source code
   * @returns {ParsedDesign} Complete parsed design with circuits, connections, metadata
   */
  function parseBioScript(code) {
    if (!code || typeof code !== 'string') return null;

    const design = {
      circuits: [],
      globalMeta: { organism: null, biosafety: null },
    };

    // ── Extract global metadata ──
    const orgM = code.match(/organism\s*:\s*(\S+)/i);
    if (orgM) design.globalMeta.organism = orgM[1];
    const bslM = code.match(/biosafety\s*:\s*(BSL-\d)/i);
    if (bslM) design.globalMeta.biosafety = bslM[1];

    // ── Find all circuit/device/pathway blocks ──
    const blockRe = /\b(circuit|device|pathway|system)\s+(\w+)\s*\{/gi;
    let bm;
    while ((bm = blockRe.exec(code)) !== null) {
      const blockType = bm[1].toLowerCase();
      const blockName = bm[2];
      const startIdx = bm.index + bm[0].length;
      const body = _extractBlock(code, startIdx);
      if (body !== null) {
        const circuit = _parseCircuitBody(body, blockName, blockType);
        design.circuits.push(circuit);
      }
    }

    // ── Fallback: parse top-level parts if no blocks found ──
    if (design.circuits.length === 0) {
      const flat = _parseCircuitBody(code, 'main', 'circuit');
      if (flat.parts.length > 0) {
        design.circuits.push(flat);
      }
    }

    if (design.circuits.length === 0) return null;
    return design;
  }

  /** Extract matching brace body from code starting at openIdx (after '{') */
  function _extractBlock(code, openIdx) {
    let depth = 1;
    let i = openIdx;
    while (i < code.length && depth > 0) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}') depth--;
      i++;
    }
    return depth === 0 ? code.substring(openIdx, i - 1) : null;
  }

  /** Parse body of a circuit/device/pathway block */
  function _parseCircuitBody(body, name, blockType) {
    const circuit = {
      name: name,
      type: blockType,
      parts: [],
      connections: [],
      devices: [],   // nested sub-devices
      meta: {},
    };

    const lines = body.split('\n');
    for (const raw of lines) {
      const line = raw.replace(/\/\/.*$/, '').trim();
      if (!line || line.startsWith('#')) continue;

      // ── Metadata: key: value or key = value ──
      let m;

      // ── Part declarations ──
      // promoter name     or    promoter: registryId
      // promoter name: registryId
      // promoter name = registryId
      m = line.match(/^(promoter|rbs|cds|gene|terminator|operator|reporter|origin|insulator|riboswitch|aptamer|primer_binding|recombination|overhang_5|overhang_3|spacer|signature|engineered_region|coding)\s*[:=]?\s*(\S+)?(?:\s*[:=]\s*(\S+))?/i);
      if (m) {
        const rawType = m[1].toLowerCase();
        let type = rawType;
        if (type === 'coding') type = 'cds';
        if (type === 'gene' && GLYPH_REGISTRY[type]) { /* gene maps to CDS glyph */ }

        const nameOrId = m[2] || type;
        const registryId = m[3] || null;

        circuit.parts.push({
          type:       type,
          name:       nameOrId,
          registryId: registryId,
          direction:  'forward',
          properties: {},
        });
        continue;
      }

      // ── Regulatory connections ──
      // A -> B   (activation)
      // A ~> B   (repression)
      // A <-> B  (dual)
      m = line.match(/^(\w+)\s*(->|~>|<->|<~>|→|⇢|⟶|↛|⊣)\s*(\w+)/);
      if (m) {
        const typeMap = {
          '->': 'activation', '→': 'activation', '⇢': 'activation', '⟶': 'activation',
          '~>': 'repression', '↛': 'repression', '⊣': 'repression',
          '<->': 'dual', '<~>': 'dual',
        };
        circuit.connections.push({
          from: m[1],
          to:   m[3],
          type: typeMap[m[2]] || 'activation',
        });
        continue;
      }

      // ── Nested device/pathway blocks ──
      m = line.match(/^(device|pathway)\s+(\w+)\s*\{?/i);
      if (m) {
        circuit.devices.push({ type: m[1].toLowerCase(), name: m[2] });
        continue;
      }

      // ── Meta properties: organism, biosafety, description, etc. ──
      m = line.match(/^(organism|biosafety|description|version|author)\s*[:=]\s*(.+)/i);
      if (m) {
        circuit.meta[m[1].toLowerCase()] = m[2].trim();
        continue;
      }

      // ── kill_switch / safety patterns ──
      if (/kill_switch|safety_module|auxotroph/i.test(line)) {
        circuit.parts.push({ type: 'engineered_region', name: 'kill_switch', registryId: null, direction: 'forward', properties: {} });
        continue;
      }
    }

    return circuit;
  }


  /* ═══════════════════════════════════════════════════════════════════════════
     §3 — AUTOMATIC LAYOUT ENGINE
     Positions parsed parts on horizontal backbone(s)
     Returns LayoutResult: { circuits: [{ name, y, parts: [{x,y,w,h,type,name}], connections, bbox }] }
     ═══════════════════════════════════════════════════════════════════════════ */

  function layoutDesign(design) {
    if (!design || !design.circuits.length) return null;

    // Use AutoLayout engine if available for 5'→3' ordering + TU detection
    var AL = window.AutoLayout;
    if (AL && AL.autoLayoutDesign) {
      var autoResult = AL.autoLayoutDesign(design);
      if (autoResult && autoResult.circuits && autoResult.circuits.length > 0) {
        // Transform AutoLayout result to SBOLVisual layout format
        var result = { circuits: [], totalWidth: 0, totalHeight: 0 };
        for (var i = 0; i < autoResult.circuits.length; i++) {
          var ac = autoResult.circuits[i];
          // Ensure all parts have glyph references from GLYPH_REGISTRY
          for (var j = 0; j < ac.parts.length; j++) {
            var p = ac.parts[j];
            if (!p.glyph || !p.glyph.draw) {
              p.glyph = GLYPH_REGISTRY[p.type] || GLYPH_REGISTRY['cds'];
              p.color = p.glyph.color;
            }
          }
          result.circuits.push(ac);
          result.totalWidth = Math.max(result.totalWidth, ac.bbox.right + LAYOUT.circuitPadX);
        }
        result.totalHeight = autoResult.bbox.bottom + LAYOUT.circuitPadY;
        return result;
      }
    }

    // Fallback: original linear layout
    const L = LAYOUT;
    var fallbackResult = { circuits: [], totalWidth: 0, totalHeight: 0 };

    let currentY = L.circuitPadY;

    for (const circ of design.circuits) {
      const laid = _layoutCircuit(circ, L.circuitPadX, currentY);
      fallbackResult.circuits.push(laid);
      currentY = laid.bbox.bottom + L.circuitGap;
      fallbackResult.totalWidth = Math.max(fallbackResult.totalWidth, laid.bbox.right + L.circuitPadX);
    }
    fallbackResult.totalHeight = currentY;
    return fallbackResult;
  }

  function _layoutCircuit(circuit, startX, startY) {
    const L = LAYOUT;
    const parts = [];
    let cx = startX;
    const cy = startY;

    for (const p of circuit.parts) {
      const glyph = GLYPH_REGISTRY[p.type] || GLYPH_REGISTRY['cds'];
      parts.push({
        x: cx + L.glyphW * 0.5,
        y: cy,
        w: L.glyphW,
        h: L.glyphH,
        type: p.type,
        name: p.name,
        registryId: p.registryId,
        color: glyph.color,
        direction: p.direction || 'forward',
        glyph: glyph,
      });
      cx += L.glyphW + L.glyphGap;
    }

    const backboneLeft = startX;
    const backboneRight = cx > startX ? cx - L.glyphGap + 10 : startX + 100;

    // Map connections by resolving names to part indices
    const connLayouts = [];
    for (const conn of circuit.connections) {
      const fromPart = parts.find(p => p.name === conn.from);
      const toPart = parts.find(p => p.name === conn.to);
      if (fromPart && toPart) {
        connLayouts.push({
          from: fromPart,
          to: toPart,
          type: conn.type,
        });
      }
    }

    const bbox = {
      left: startX,
      top: cy - L.glyphH - L.regulationArcH,
      right: backboneRight,
      bottom: cy + L.glyphH * 0.5 + L.labelOffset + 12,
    };

    return {
      name: circuit.name,
      type: circuit.type,
      meta: circuit.meta,
      parts: parts,
      connections: connLayouts,
      backboneLeft: backboneLeft,
      backboneRight: backboneRight,
      backboneY: cy,
      bbox: bbox,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §4 — CANVAS 2D RENDERER (High-quality, HiDPI)
     Renders layouted design onto a Canvas element
     ═══════════════════════════════════════════════════════════════════════════ */

  function renderToCanvas(canvas, layout, options) {
    if (!canvas || !layout) return;

    const opts = Object.assign({
      showLabels: true,
      showGrid: true,
      showDirectionArrows: true,
      highlightPart: null,
      theme: 'dark',
      scaleFactor: 1,
    }, options || {});

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const displayW = canvas.clientWidth || canvas.parentElement?.clientWidth || 600;
    const displayH = canvas.clientHeight || canvas.parentElement?.clientHeight || 300;

    canvas.width = displayW * dpr;
    canvas.height = displayH * dpr;
    canvas.style.width = displayW + 'px';
    canvas.style.height = displayH + 'px';
    ctx.setTransform(dpr * opts.scaleFactor, 0, 0, dpr * opts.scaleFactor, 0, 0);

    // Clear
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, displayW / opts.scaleFactor + 10, displayH / opts.scaleFactor + 10);

    // Grid
    if (opts.showGrid) {
      _drawGrid(ctx, displayW / opts.scaleFactor, displayH / opts.scaleFactor);
    }

    // Render each circuit
    for (const circ of layout.circuits) {
      _renderCircuitCanvas(ctx, circ, opts);
    }
  }

  function _drawGrid(ctx, w, h) {
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 0.5;
    const step = 20;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  function _renderCircuitCanvas(ctx, circ, opts) {
    const L = LAYOUT;

    // ── Circuit label (title) ──
    ctx.save();
    ctx.font = 'bold 11px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.fillStyle = COLORS.label;
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${circ.type.toUpperCase()}: ${circ.name}`, circ.backboneLeft, circ.backboneY - L.glyphH * 0.5 - 14);
    // meta
    const meta = [];
    if (circ.meta.organism) meta.push(circ.meta.organism);
    if (circ.meta.biosafety) meta.push(circ.meta.biosafety);
    if (meta.length) {
      ctx.font = '9px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = COLORS.labelDim;
      ctx.fillText(meta.join(' | '), circ.backboneLeft, circ.backboneY - L.glyphH * 0.5 - 3);
    }
    ctx.restore();

    // ── Backbone line ──
    ctx.save();
    ctx.strokeStyle = COLORS.backboneStroke;
    ctx.lineWidth = L.backboneThick;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(circ.backboneLeft - 8, circ.backboneY);
    ctx.lineTo(circ.backboneRight, circ.backboneY);
    ctx.stroke();

    // 5' → 3' direction arrow on backbone
    if (opts.showDirectionArrows) {
      const ax = circ.backboneRight;
      const ay = circ.backboneY;
      const as = L.dirArrowSize;
      ctx.fillStyle = COLORS.backboneStroke;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - as, ay - as * 0.5);
      ctx.lineTo(ax - as, ay + as * 0.5);
      ctx.closePath();
      ctx.fill();

      // Direction labels
      ctx.font = '8px monospace';
      ctx.fillStyle = COLORS.labelDim;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText("5'", circ.backboneLeft - 12, circ.backboneY);
      ctx.textAlign = 'left';
      ctx.fillText("3'", circ.backboneRight + 8, circ.backboneY);
      ctx.textAlign = 'start';
    }
    ctx.restore();

    // ── Regulatory connections (arcs above glyphs) — uses AutoLayout routing if available ──
    var AL = window.AutoLayout;
    if (AL && AL.renderRoutedConnections && circ.connections && circ.connections.length > 0) {
      AL.renderRoutedConnections(ctx, circ.connections, { showLabels: true, scale: 1 });
    } else {
      for (const conn of circ.connections) {
        _drawRegulationArc(ctx, conn);
      }
    }

    // ── Parts (glyphs) ──
    for (const part of circ.parts) {
      const isHighlighted = opts.highlightPart === part.name;

      // Hover glow
      if (isHighlighted) {
        ctx.save();
        ctx.shadowColor = part.color;
        ctx.shadowBlur = 12;
        part.glyph.draw(ctx, part.x, part.y, part.w, part.h, part.color, { orientation: part.direction });
        ctx.restore();
      }

      // Draw the SBOL glyph
      part.glyph.draw(ctx, part.x, part.y, part.w, part.h, part.color, { orientation: part.direction });

      // Label
      if (opts.showLabels) {
        ctx.save();
        ctx.font = `${L.labelFontSize}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = part.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const labelY = part.y + L.labelOffset;
        const displayName = part.name.length > 12 ? part.name.substring(0, 11) + '…' : part.name;
        ctx.fillText(displayName, part.x, labelY);

        // Type label below name
        const typeLabel = (part.glyph.label || part.type).toUpperCase();
        ctx.font = '7px monospace';
        ctx.fillStyle = COLORS.labelDim;
        ctx.fillText(typeLabel, part.x, labelY + L.labelFontSize + 2);
        ctx.restore();
      }
    }
  }

  function _drawRegulationArc(ctx, conn) {
    const from = conn.from;
    const to = conn.to;
    const midX = (from.x + to.x) / 2;
    const arcH = LAYOUT.regulationArcH;
    const above = Math.min(from.y, to.y) - arcH;

    const colors = {
      activation: COLORS.regulation_act,
      repression: COLORS.regulation_rep,
      dual:       COLORS.regulation_dual,
    };
    const color = colors[conn.type] || COLORS.regulation_act;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.setLineDash(conn.type === 'repression' ? [5, 3] : []);

    ctx.beginPath();
    ctx.moveTo(from.x, from.y - LAYOUT.glyphH * 0.5);
    ctx.quadraticCurveTo(midX, above, to.x, to.y - LAYOUT.glyphH * 0.5);
    ctx.stroke();

    // Arrowhead (activation) or flat bar (repression)
    const endX = to.x;
    const endY = to.y - LAYOUT.glyphH * 0.5;

    if (conn.type === 'repression') {
      // Flat bar (inhibition)
      ctx.setLineDash([]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(endX - 5, endY - 5);
      ctx.lineTo(endX + 5, endY - 5);
      ctx.stroke();
    } else {
      // Arrow
      const angle = Math.atan2(endY - above, endX - midX);
      const as = 7;
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - as * Math.cos(angle - 0.4), endY - as * Math.sin(angle - 0.4));
      ctx.lineTo(endX - as * Math.cos(angle + 0.4), endY - as * Math.sin(angle + 0.4));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §5 — SVG RENDERER
     Generates publication-quality SVG document from layout
     ═══════════════════════════════════════════════════════════════════════════ */

  function renderToSVG(layout, options) {
    if (!layout) return '';

    const opts = Object.assign({
      showLabels: true,
      showDirectionArrows: true,
      width: null,
      height: null,
      padding: 20,
    }, options || {});

    const p = opts.padding;
    const W = opts.width || (layout.totalWidth + p * 2);
    const H = opts.height || (layout.totalHeight + p * 2);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" 
  style="font-family:'Segoe UI',system-ui,-apple-system,sans-serif;">
  <defs>
    <marker id="sbol-arrow-act" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
      <polygon points="0,0 8,3 0,6" fill="${COLORS.regulation_act}"/>
    </marker>
    <marker id="sbol-arrow-rep" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
      <line x1="0" y1="0" x2="0" y2="6" stroke="${COLORS.regulation_rep}" stroke-width="2"/>
    </marker>
    <marker id="sbol-arrow-dual" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
      <polygon points="0,0 8,3 0,6" fill="${COLORS.regulation_dual}"/>
    </marker>
  </defs>
  <rect width="100%" height="100%" fill="${COLORS.bg}"/>\n`;

    for (const circ of layout.circuits) {
      svg += _renderCircuitSVG(circ, opts);
    }

    svg += '</svg>';
    return svg;
  }

  function _renderCircuitSVG(circ, opts) {
    const L = LAYOUT;
    let out = `  <g class="sbol-circuit" data-name="${_esc(circ.name)}">\n`;

    // Title
    out += `    <text x="${circ.backboneLeft}" y="${circ.backboneY - L.glyphH * 0.5 - 16}" 
      font-size="11" font-weight="bold" fill="${COLORS.label}">${_esc(circ.type.toUpperCase())}: ${_esc(circ.name)}</text>\n`;

    // Meta
    const meta = [];
    if (circ.meta.organism) meta.push(circ.meta.organism);
    if (circ.meta.biosafety) meta.push(circ.meta.biosafety);
    if (meta.length) {
      out += `    <text x="${circ.backboneLeft}" y="${circ.backboneY - L.glyphH * 0.5 - 4}" 
      font-size="9" fill="${COLORS.labelDim}">${_esc(meta.join(' | '))}</text>\n`;
    }

    // Backbone
    out += `    <line x1="${circ.backboneLeft - 8}" y1="${circ.backboneY}" x2="${circ.backboneRight}" y2="${circ.backboneY}" 
      stroke="${COLORS.backboneStroke}" stroke-width="${L.backboneThick}" stroke-linecap="round"/>\n`;

    // Direction arrows
    if (opts.showDirectionArrows) {
      const ax = circ.backboneRight;
      const ay = circ.backboneY;
      const as = L.dirArrowSize;
      out += `    <polygon points="${ax},${ay} ${ax - as},${ay - as * 0.5} ${ax - as},${ay + as * 0.5}" fill="${COLORS.backboneStroke}"/>\n`;
      out += `    <text x="${circ.backboneLeft - 14}" y="${circ.backboneY + 3}" font-size="8" fill="${COLORS.labelDim}" text-anchor="end" font-family="monospace">5'</text>\n`;
      out += `    <text x="${circ.backboneRight + 10}" y="${circ.backboneY + 3}" font-size="8" fill="${COLORS.labelDim}" font-family="monospace">3'</text>\n`;
    }

    // Regulation arcs
    for (const conn of circ.connections) {
      out += _svgRegulationArc(conn);
    }

    // Parts
    for (const part of circ.parts) {
      out += `    <g class="sbol-part" data-type="${part.type}" data-name="${_esc(part.name)}">\n`;
      out += '      ' + part.glyph.svg(part.x, part.y, part.w, part.h, part.color, { orientation: part.direction }) + '\n';

      if (opts.showLabels) {
        const displayName = part.name.length > 12 ? part.name.substring(0, 11) + '…' : part.name;
        const labelY = part.y + L.labelOffset;
        out += `      <text x="${part.x}" y="${labelY}" text-anchor="middle" font-size="${L.labelFontSize}" fill="${part.color}">${_esc(displayName)}</text>\n`;
        const typeLabel = (part.glyph.label || part.type).toUpperCase();
        out += `      <text x="${part.x}" y="${labelY + L.labelFontSize + 2}" text-anchor="middle" font-size="7" fill="${COLORS.labelDim}" font-family="monospace">${_esc(typeLabel)}</text>\n`;
      }
      out += '    </g>\n';
    }

    out += '  </g>\n';
    return out;
  }

  function _svgRegulationArc(conn) {
    const from = conn.from;
    const to = conn.to;
    const midX = (from.x + to.x) / 2;
    const arcH = LAYOUT.regulationArcH;
    const y1 = from.y - LAYOUT.glyphH * 0.5;
    const y2 = to.y - LAYOUT.glyphH * 0.5;
    const above = Math.min(from.y, to.y) - arcH;

    const colors = {
      activation: COLORS.regulation_act,
      repression: COLORS.regulation_rep,
      dual:       COLORS.regulation_dual,
    };
    const color = colors[conn.type] || COLORS.regulation_act;
    const dash = conn.type === 'repression' ? ' stroke-dasharray="5,3"' : '';
    const marker = conn.type === 'repression' ? 'sbol-arrow-rep' : (conn.type === 'dual' ? 'sbol-arrow-dual' : 'sbol-arrow-act');

    return `    <path d="M${from.x},${y1} Q${midX},${above} ${to.x},${y2}" 
      fill="none" stroke="${color}" stroke-width="1.6"${dash} marker-end="url(#${marker})"/>\n`;
  }

  function _esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §6 — LIVE SIDEBAR MINI-RENDERER
     Lightweight inline SVG for #simCircuitDiagram
     ═══════════════════════════════════════════════════════════════════════════ */

  function renderSidebarDiagram(containerEl, design) {
    if (!containerEl || !design) return;

    const layout = layoutDesign(design);
    if (!layout || !layout.circuits.length) {
      containerEl.innerHTML = `<div style="color:#484f58;text-align:center;padding:12px;font-size:11px;">
        No se detectaron circuitos</div>`;
      return;
    }

    // Compact layout for sidebar
    const pad = 10;
    const W = Math.min(layout.totalWidth + pad * 2, 400);
    const H = Math.min(layout.totalHeight + pad * 2, 160);

    let html = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.totalWidth + pad * 2} ${layout.totalHeight + pad * 2}" 
      width="100%" height="${H}" style="font-family:'Segoe UI',system-ui,sans-serif;background:transparent;">\n`;

    for (const circ of layout.circuits) {
      html += _renderCircuitSVG(circ, { showLabels: true, showDirectionArrows: true });
    }

    html += '</svg>';

    // Circuit info below
    const c = design.circuits[0];
    const partsHtml = c.parts.map(p => {
      const g = GLYPH_REGISTRY[p.type] || GLYPH_REGISTRY['cds'];
      return `<span style="display:inline-flex;align-items:center;gap:2px;padding:1px 5px;border-radius:3px;
        background:rgba(48,54,61,0.5);font-size:9px;color:${g.color};white-space:nowrap;">
        <span style="width:6px;height:6px;border-radius:50%;background:${g.color};display:inline-block;"></span>
        ${_esc(p.name)}</span>`;
    }).join(' ');

    html += `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:3px;padding:2px;">${partsHtml}</div>`;
    html += `<div style="font-size:9px;color:#8b949e;margin-top:4px;">
      Circuito: <span style="color:#e6edf3;font-weight:600;">${_esc(c.name)}</span>
      ${c.meta.organism ? '&nbsp;|&nbsp;' + _esc(c.meta.organism) : ''}
      ${c.meta.biosafety ? '&nbsp;|&nbsp;' + _esc(c.meta.biosafety) : ''}
      &nbsp;|&nbsp; <span style="color:#3fb950;">SBOL Visual 3.0</span>
    </div>`;

    containerEl.innerHTML = html;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §7 — ENHANCED CIRCUIT CANVAS INTEGRATION
     Replaces glyph rendering in existing CircuitCanvas with SBOL Visual 3.0
     ═══════════════════════════════════════════════════════════════════════════ */

  function upgradeCircuitCanvas() {
    if (!window.CircuitCanvas) return;

    // Replace SBOL_GLYPHS on the existing canvas if available
    const existingGlyphs = window.SBOL_GLYPHS;
    if (existingGlyphs) {
      // Patch each glyph with SBOL Visual 3.0 compliant draw functions
      for (const [type, reg] of Object.entries(GLYPH_REGISTRY)) {
        if (existingGlyphs[type]) {
          existingGlyphs[type].draw = function (ctx, x, y, w, h, selected) {
            const lib = globalThis.SBOLVisualGlyphs;
            const baseline = lib ? lib.baselineOfBox(y, h) : y + h;
            reg.draw(ctx, x + w / 2, baseline, w, h, selected ? '#ffffff' : reg.color);
          };
        }
      }
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §8 — EXPORT UTILITIES
     SVG, PNG, SBOL3 data export
     ═══════════════════════════════════════════════════════════════════════════ */

  function exportSVG(layout, filename) {
    const svgStr = renderToSVG(layout, {});
    const blob = new Blob([svgStr], { type: 'image/svg+xml' });
    _download(blob, filename || 'circuit-sbol-visual.svg');
  }

  function exportPNG(layout, filename, scale) {
    const svgStr = renderToSVG(layout, {});
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = function () {
      const s = scale || 2;
      const canvas = document.createElement('canvas');
      canvas.width = img.width * s;
      canvas.height = img.height * s;
      const ctx = canvas.getContext('2d');
      ctx.scale(s, s);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      canvas.toBlob(function (blob) {
        _download(blob, filename || 'circuit-sbol-visual.png');
      }, 'image/png');
    };
    img.src = url;
  }

  function _download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 200);
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §9 — SBOL VISUAL PANEL CONTROLLER
     Full interactive panel for #circuitCanvasContainer or standalone
     ═══════════════════════════════════════════════════════════════════════════ */

  class SBOLVisualPanel {
    constructor(containerId, editorProvider) {
      this.containerId = containerId;
      this.container = null;
      this.svgContainer = null;
      this.toolbar = null;
      this.canvas = null;
      this.editorProvider = editorProvider || (() => null);
      this.currentDesign = null;
      this.currentLayout = null;
      this.renderMode = 'svg';  // 'svg' or 'canvas'
      this.showLabels = true;
      this.showGrid = true;
      this.showDirection = true;
      this.zoom = 1.0;
      this._initialized = false;
    }

    init() {
      if (this._initialized) return;
      this.container = document.getElementById(this.containerId);
      if (!this.container) return;

      this._buildUI();
      this._initialized = true;
    }

    _buildUI() {
      // Create toolbar
      this.toolbar = document.createElement('div');
      this.toolbar.className = 'sbol-vis-toolbar';
      this.toolbar.innerHTML = `
        <div class="sbol-vis-toolbar-left">
          <span class="sbol-vis-title">SBOL VISUAL 3.0</span>
          <span class="sbol-vis-badge">sbolstandard.org</span>
        </div>
        <div class="sbol-vis-toolbar-actions">
          <button class="sbol-vis-btn" data-action="refresh" title="Actualizar desde editor">↻</button>
          <button class="sbol-vis-btn" data-action="zoomin" title="Zoom in">+</button>
          <button class="sbol-vis-btn" data-action="zoomout" title="Zoom out">−</button>
          <button class="sbol-vis-btn" data-action="fit" title="Ajustar">⊞</button>
          <button class="sbol-vis-btn" data-action="labels" title="Toggle labels">Aa</button>
          <button class="sbol-vis-btn" data-action="grid" title="Toggle grid">⊞</button>
          <span class="sbol-vis-sep"></span>
          <button class="sbol-vis-btn sbol-vis-btn-accent" data-action="export-svg" title="Exportar SVG">SVG</button>
          <button class="sbol-vis-btn sbol-vis-btn-accent" data-action="export-png" title="Exportar PNG">PNG</button>
        </div>
      `;

      // SVG render area
      this.svgContainer = document.createElement('div');
      this.svgContainer.className = 'sbol-vis-canvas-area';

      // Canvas fallback (hidden by default)
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'sbol-vis-canvas';
      this.canvas.style.display = 'none';

      // Legend
      this.legend = document.createElement('div');
      this.legend.className = 'sbol-vis-legend';
      this._renderLegend();

      this.container.appendChild(this.toolbar);
      this.container.appendChild(this.svgContainer);
      this.container.appendChild(this.canvas);
      this.container.appendChild(this.legend);

      // Bind toolbar actions
      this.toolbar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;
        this._handleAction(action);
      });
    }

    _renderLegend() {
      const legendParts = [
        { type: 'promoter', label: 'Promoter' },
        { type: 'rbs', label: 'RBS' },
        { type: 'cds', label: 'CDS' },
        { type: 'terminator', label: 'Terminator' },
        { type: 'operator', label: 'Operator' },
        { type: 'reporter', label: 'Reporter' },
        { type: 'origin', label: 'Origin' },
        { type: 'insulator', label: 'Insulator' },
        { type: 'riboswitch', label: 'Riboswitch' },
        { type: 'aptamer', label: 'Aptamer' },
      ];

      let html = '<div class="sbol-vis-legend-title">GLYPH LEGEND (SBOL Visual 3.0)</div><div class="sbol-vis-legend-items">';
      for (const lp of legendParts) {
        const reg = GLYPH_REGISTRY[lp.type];
        if (!reg) continue;
        const miniSvg = reg.svg(14, 12, 22, 20, reg.color);
        html += `<div class="sbol-vis-legend-item">
          <svg width="28" height="24" viewBox="0 0 28 24">${miniSvg}</svg>
          <span style="color:${reg.color}">${lp.label}</span>
        </div>`;
      }
      html += '</div>';
      this.legend.innerHTML = html;
    }

    _handleAction(action) {
      switch (action) {
        case 'refresh':
          this.refreshFromEditor();
          break;
        case 'zoomin':
          this.zoom = Math.min(this.zoom * 1.2, 4);
          this._applyZoom();
          break;
        case 'zoomout':
          this.zoom = Math.max(this.zoom / 1.2, 0.3);
          this._applyZoom();
          break;
        case 'fit':
          this.zoom = 1;
          this._applyZoom();
          break;
        case 'labels':
          this.showLabels = !this.showLabels;
          this.render();
          break;
        case 'grid':
          this.showGrid = !this.showGrid;
          this.render();
          break;
        case 'export-svg':
          if (this.currentLayout) exportSVG(this.currentLayout);
          break;
        case 'export-png':
          if (this.currentLayout) exportPNG(this.currentLayout);
          break;
      }
    }

    _applyZoom() {
      if (this.svgContainer && this.svgContainer.firstChild) {
        this.svgContainer.firstChild.style.transform = `scale(${this.zoom})`;
        this.svgContainer.firstChild.style.transformOrigin = 'top left';
      }
    }

    refreshFromEditor() {
      const code = this.editorProvider();
      if (!code) return;
      this.loadFromCode(code);
    }

    loadFromCode(code) {
      const design = parseBioScript(code);
      if (!design) {
        this.svgContainer.innerHTML = `<div class="sbol-vis-empty">
          <div class="sbol-vis-empty-icon">🧬</div>
          <h3>SBOL Visual 3.0</h3>
          <p>Escribe un circuito BioScript en el editor.<br>
          La visualización se generará automáticamente.</p>
          <code style="font-size:10px;color:#484f58;margin-top:8px;display:block;">
circuit mi_circuito {<br>
&nbsp;&nbsp;promoter: BBa_J23100<br>
&nbsp;&nbsp;rbs: BBa_B0034<br>
&nbsp;&nbsp;gene: GFP<br>
&nbsp;&nbsp;terminator: BBa_B0015<br>
}</code>
        </div>`;
        return;
      }
      this.currentDesign = design;
      this.currentLayout = layoutDesign(design);
      this.render();
    }

    render() {
      if (!this.currentLayout) return;

      const svgStr = renderToSVG(this.currentLayout, {
        showLabels: this.showLabels,
        showDirectionArrows: this.showDirection,
      });

      this.svgContainer.innerHTML = svgStr;
      this._applyZoom();
    }

    destroy() {
      if (this.container) {
        this.container.innerHTML = '';
      }
      this._initialized = false;
    }
  }


  /* ═══════════════════════════════════════════════════════════════════════════
     §10 — AUTO-GENERATION HOOKS
     Wire the engine to the Monaco editor for live updates
     ═══════════════════════════════════════════════════════════════════════════ */

  let _autoUpdateTimer = null;
  let _sbolPanel = null;

  function initAutoGeneration(editorProvider, options) {
    const opts = Object.assign({
      sidebarDiagramId: 'simCircuitDiagram',
      debounceMs: 1200,
    }, options || {});

    function update() {
      const code = editorProvider();
      if (!code) return;

      const design = parseBioScript(code);
      if (!design) return;

      // Update sidebar diagram
      const sidebarEl = document.getElementById(opts.sidebarDiagramId);
      if (sidebarEl) {
        renderSidebarDiagram(sidebarEl, design);
      }

      // Update panel if initialized
      if (_sbolPanel && _sbolPanel._initialized) {
        _sbolPanel.currentDesign = design;
        _sbolPanel.currentLayout = layoutDesign(design);
        _sbolPanel.render();
      }

      // Update SBOL 3.0 code view (bottom panel)
      const sbolPre = document.getElementById('sbolCode');
      if (sbolPre && window.SBOLExport) {
        try {
          const parts = design.circuits.flatMap(c => c.parts);
          const sbolXml = _generateSBOL3FromDesign(design);
          sbolPre.textContent = sbolXml;
        } catch (_) { /* silent */ }
      }
    }

    const debounced = _debounce(update, opts.debounceMs);

    // Hook into editor changes
    const hookInterval = setInterval(() => {
      try {
        const editor = window._monacoEditor || (window.state && window.state.editor);
        if (editor && editor.onDidChangeModelContent) {
          clearInterval(hookInterval);
          editor.onDidChangeModelContent(debounced);
          // Initial render
          update();
        }
      } catch (_) { /* waiting for editor */ }
    }, 800);

    return { update, debounced, dispose: () => clearInterval(hookInterval) };
  }

  function _generateSBOL3FromDesign(design) {
    if (!design || !design.circuits.length) return '<!-- No circuit to export -->';

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"\n';
    xml += '         xmlns:sbol="http://sbols.org/v3#"\n';
    xml += '         xmlns:dcterms="http://purl.org/dc/terms/"\n';
    xml += '         xmlns:prov="http://www.w3.org/ns/prov#"\n';
    xml += '         xmlns:SO="http://identifiers.org/SO:"\n';
    xml += '         xmlns:SBO="http://identifiers.org/biomodels.sbo/SBO:">\n\n';

    for (const circ of design.circuits) {
      const ns = `https://synbio.org/${circ.name}/`;
      xml += `  <!-- Circuit: ${circ.name} -->\n`;
      xml += `  <sbol:Component rdf:about="${ns}${circ.name}">\n`;
      xml += `    <sbol:displayId>${circ.name}</sbol:displayId>\n`;
      xml += `    <sbol:type rdf:resource="http://identifiers.org/SBO:0000251"/>\n`;
      xml += `    <sbol:role rdf:resource="http://identifiers.org/SO:SO:0000804"/>\n`;
      if (circ.meta.organism) {
        xml += `    <dcterms:description>Organism: ${_esc(circ.meta.organism)}</dcterms:description>\n`;
      }

      for (const part of circ.parts) {
        const so = SO_TERMS[part.type] || SO_TERMS.cds;
        xml += `\n    <sbol:hasFeature>\n`;
        xml += `      <sbol:SubComponent rdf:about="${ns}${part.name}">\n`;
        xml += `        <sbol:displayId>${_esc(part.name)}</sbol:displayId>\n`;
        xml += `        <sbol:roleIntegration>http://sbols.org/v3#mergeRoles</sbol:roleIntegration>\n`;
        xml += `        <sbol:instanceOf rdf:resource="${ns}${part.name}_def"/>\n`;
        xml += `      </sbol:SubComponent>\n`;
        xml += `    </sbol:hasFeature>\n`;
      }

      // Ordering constraints
      for (let i = 0; i < circ.parts.length - 1; i++) {
        xml += `\n    <sbol:hasConstraint>\n`;
        xml += `      <sbol:Constraint>\n`;
        xml += `        <sbol:restriction rdf:resource="http://sbols.org/v3#precedes"/>\n`;
        xml += `        <sbol:subject rdf:resource="${ns}${circ.parts[i].name}"/>\n`;
        xml += `        <sbol:object rdf:resource="${ns}${circ.parts[i + 1].name}"/>\n`;
        xml += `      </sbol:Constraint>\n`;
        xml += `    </sbol:hasConstraint>\n`;
      }

      // Interactions from connections
      for (const conn of circ.connections) {
        const intType = conn.type === 'repression' ? 'SBO:0000169' : 'SBO:0000170';
        xml += `\n    <sbol:hasInteraction>\n`;
        xml += `      <sbol:Interaction>\n`;
        xml += `        <sbol:type rdf:resource="http://identifiers.org/biomodels.sbo/${intType}"/>\n`;
        xml += `        <sbol:hasParticipation>\n`;
        xml += `          <sbol:Participation>\n`;
        xml += `            <sbol:role rdf:resource="http://identifiers.org/biomodels.sbo/SBO:0000644"/>\n`;
        xml += `            <sbol:participant rdf:resource="${ns}${conn.from}"/>\n`;
        xml += `          </sbol:Participation>\n`;
        xml += `        </sbol:hasParticipation>\n`;
        xml += `        <sbol:hasParticipation>\n`;
        xml += `          <sbol:Participation>\n`;
        xml += `            <sbol:role rdf:resource="http://identifiers.org/biomodels.sbo/SBO:0000642"/>\n`;
        xml += `            <sbol:participant rdf:resource="${ns}${conn.to}"/>\n`;
        xml += `          </sbol:Participation>\n`;
        xml += `        </sbol:hasParticipation>\n`;
        xml += `      </sbol:Interaction>\n`;
        xml += `    </sbol:hasInteraction>\n`;
      }

      xml += `  </sbol:Component>\n\n`;

      // Component definitions for each part
      for (const part of circ.parts) {
        const so = SO_TERMS[part.type] || SO_TERMS.cds;
        xml += `  <sbol:Component rdf:about="${ns}${part.name}_def">\n`;
        xml += `    <sbol:displayId>${_esc(part.name)}</sbol:displayId>\n`;
        xml += `    <sbol:type rdf:resource="http://identifiers.org/SBO:0000251"/>\n`;
        xml += `    <sbol:role rdf:resource="http://identifiers.org/SO:${so}"/>\n`;
        if (part.registryId) {
          xml += `    <dcterms:description>Registry: ${_esc(part.registryId)}</dcterms:description>\n`;
        }
        xml += `  </sbol:Component>\n\n`;
      }
    }

    xml += '</rdf:RDF>';
    return xml;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §11 — UTILITY
     ═══════════════════════════════════════════════════════════════════════════ */

  function _debounce(fn, ms) {
    let t;
    return function () {
      const ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(ctx, args), ms);
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     §12 — PUBLIC API
     ═══════════════════════════════════════════════════════════════════════════ */

  window.SBOLVisual = {
    // Parser
    parseBioScript,

    // Layout
    layoutDesign,

    // Renderers
    renderToCanvas,
    renderToSVG,
    renderSidebarDiagram,

    // Export
    exportSVG,
    exportPNG,

    // Canvas integration
    upgradeCircuitCanvas,

    // Panel class
    SBOLVisualPanel,

    // Auto-generation
    initAutoGeneration,

    // Glyph registry. Geometry lives in SBOLVisualGlyphs.
    GLYPH_REGISTRY,
    auditGlyphs: function () { return _glyphLib().auditAll(); },
    COLORS,
    LAYOUT,
    SO_TERMS,

    // Helpers
    _generateSBOL3FromDesign,
  };

  // Auto-upgrade existing canvas glyphs
  upgradeCircuitCanvas();

})();
